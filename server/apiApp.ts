import crypto from 'node:crypto';
import zlib from 'node:zlib';
import express, {
  type Express,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from 'express';
import {
  type AdminAccountRecord,
  type BlockedSlotRecord,
  type BookingRecord,
  type BookingSlotRecord,
  type CourtRecord,
  type CustomerRecord,
  type PromoVoucherClaimRecord,
  type SessionInfo,
  type StoreData,
  MAX_SLOTS,
  SESSION_TTL_MS,
  SESSION_TTL_SEC,
  VALID_HOURS,
  clearLocalSessionsForAdmin,
  clearLoginRateLimit,
  deleteAdminSession,
  deleteBookingReceipts,
  formatPHMobile,
  getStorageMode,
  getSyncVersion,
  hashPassword,
  isLoginRateLimited,
  isValidISODate,
  loadAdminAuthContext,
  loadAdminOverviewStore,
  loadAdminsOnly,
  loadBookingReceiptFast,
  loadCustomerPortalStore,
  loadPaymentQrCodes,
  loadPublicVenueStore,
  loadStore,
  normalizeName,
  normalizePHMobile,
  recordFailedLogin,
  saveAdminSession,
  saveDomainKeys,
  saveStore,
  validateQrDataUri,
  validateReceiptDataUri,
  verifyPassword,
} from './storage.js';

const ADMIN_COOKIE_NAME = 'courtside_admin_session';

type AuthedRequest = Request & {
  adminSession?: SessionInfo;
  adminAccount?: AdminAccountRecord;
  adminToken?: string;
  adminAuthViaCookie?: boolean;
};

type CustomerPortalSlice = Pick<StoreData, 'bookings' | 'customers' | 'promoClaims'>;

function asyncHandler(
  fn: (req: AuthedRequest, res: Response, next: NextFunction) => Promise<void>,
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req as AuthedRequest, res, next)).catch(next);
  };
}

function sanitizeAdmin(a: AdminAccountRecord) {
  return {
    id: a.id,
    username: a.username,
    email: a.email,
    name: a.name,
    role: a.role,
    createdAt: a.createdAt,
  };
}

function buildPublicLocks(bookings: BookingRecord[], dateFilter?: string) {
  const locks: Array<{
    id: string;
    date: string;
    courtId: string;
    courtName: string;
    hour: number;
    status: 'Verifying' | 'Confirmed';
  }> = [];
  for (const b of bookings) {
    if (b.status === 'Cancelled') continue;
    if (dateFilter && b.date !== dateFilter) continue;
    for (const s of b.slots) {
      locks.push({
        id: `${b.date}_${s.courtId}_${s.hour}`,
        date: b.date,
        courtId: s.courtId,
        courtName: s.courtName,
        hour: s.hour,
        status: b.status === 'Confirmed' ? 'Confirmed' : 'Verifying',
      });
    }
  }
  return locks;
}

function hasSlotConflict(
  store: Pick<StoreData, 'courts' | 'blockedSlots' | 'bookings'>,
  date: string,
  courtId: string,
  hour: number,
  excludeBookingId?: string,
): string | null {
  const court = store.courts.find((c) => c.id === courtId);
  if (!court || !court.active) return 'Selected court is closed.';
  if (
    store.blockedSlots.some(
      (bl) => bl.date === date && bl.courtId === courtId && bl.hour === hour,
    )
  ) {
    return 'Selected slot is blocked for maintenance.';
  }
  for (const b of store.bookings) {
    if (b.status === 'Cancelled' || b.id === excludeBookingId) continue;
    if (b.date === date && b.slots.some((s) => s.courtId === courtId && s.hour === hour)) {
      return `Slot ${hour}:00 on ${court.name} is already ${b.status.toLowerCase()}.`;
    }
  }
  return null;
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function isHttpsRequest(req: Request): boolean {
  const xfProto = String(req.headers['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return req.secure || xfProto === 'https' || process.env.VERCEL === '1';
}

function setAdminSessionCookie(req: Request, res: Response, token: string): void {
  const https = isHttpsRequest(req);
  const attrs = [
    `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/api',
    `Max-Age=${SESSION_TTL_SEC}`,
    https ? 'Secure' : '',
    https ? 'SameSite=None' : 'SameSite=Lax',
    https ? 'Partitioned' : '',
  ].filter(Boolean);
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearAdminSessionCookie(req: Request, res: Response): void {
  const https = isHttpsRequest(req);
  const attrs = [
    `${ADMIN_COOKIE_NAME}=`,
    'HttpOnly',
    'Path=/api',
    'Max-Age=0',
    https ? 'Secure' : '',
    https ? 'SameSite=None' : 'SameSite=Lax',
    https ? 'Partitioned' : '',
  ].filter(Boolean);
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function extractAuth(req: Request): { token: string | null; viaCookie: boolean } {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return { token: bearer, viaCookie: false };
  }
  const cookies = parseCookies(req);
  const cookieToken = cookies[ADMIN_COOKIE_NAME];
  if (cookieToken && cookieToken.trim()) {
    return { token: cookieToken.trim(), viaCookie: true };
  }
  return { token: null, viaCookie: false };
}

function isSameOriginOrCustomHeader(req: Request): boolean {
  const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.trim()) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (expectedHost && originHost !== expectedHost) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }
  return req.headers['x-requested-with'] === 'CourtsideSPA';
}

function makeRefId(store: StoreData, prefix = 'JRCC'): string {
  for (let attempt = 0; attempt < 10; attempt++) {
    const rand = Math.floor(1000 + Math.random() * 9000);
    const tail = crypto.randomBytes(2).toString('hex').toUpperCase().slice(0, 3);
    const id = `${prefix}-${rand}${tail}`;
    if (!store.bookings.some((b) => b.id === id)) return id;
  }
  return `${prefix}-${Date.now().toString(36).toUpperCase()}`;
}

function makePromoCode(store: Pick<StoreData, 'customers' | 'promoClaims'>): string {
  const existingCodes = new Set<string>([
    ...store.customers.map((c) => c.activeVoucherCode || '').filter(Boolean),
    ...store.promoClaims.map((p) => p.code),
  ]);
  for (let attempt = 0; attempt < 12; attempt++) {
    const timePart = Date.now().toString(36).slice(-4).toUpperCase();
    const randPart = crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 4);
    const code = `JRCC-GOLD-${timePart}-${randPart}`;
    if (!existingCodes.has(code)) return code;
  }
  return `JRCC-GOLD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function syncCustomerMilestone(
  store: Pick<StoreData, 'customers' | 'promoClaims'>,
  customer: CustomerRecord,
): boolean {
  let changed = false;
  const clamped = Math.max(0, Math.min(10, Math.floor(Number(customer.stamps) || 0)));
  if (customer.stamps !== clamped) {
    customer.stamps = clamped;
    changed = true;
  }
  if (customer.stamps >= 10) {
    if (!customer.activeVoucherCode) {
      customer.activeVoucherCode = makePromoCode(store);
      customer.activeVoucherCreatedAt = new Date().toISOString();
      changed = true;
    }
  } else {
    if (customer.activeVoucherCode || customer.activeVoucherCreatedAt) {
      delete customer.activeVoucherCode;
      delete customer.activeVoucherCreatedAt;
      changed = true;
    }
    const beforeLen = store.promoClaims.length;
    store.promoClaims = store.promoClaims.filter(
      (p) => !(p.customerId === customer.id && p.status === 'Pending'),
    );
    if (store.promoClaims.length !== beforeLen) changed = true;
  }
  return changed;
}

function findIsolatedCustomer(
  store: Pick<StoreData, 'customers'>,
  name: string,
  digits: string,
): CustomerRecord | undefined {
  const targetName = normalizeName(name);
  return store.customers.find(
    (c) => c.normalizedPhone === digits && normalizeName(c.name) === targetName,
  );
}

function upsertCustomer(
  store: Pick<StoreData, 'customers'>,
  name: string,
  digits: string,
  email: string,
): CustomerRecord {
  const now = new Date().toISOString();
  const formatted = formatPHMobile(digits);
  const existing = findIsolatedCustomer(store, name, digits);
  if (existing) {
    existing.name = name;
    existing.phone = formatted;
    if (email) existing.email = email;
    existing.updatedAt = now;
    return existing;
  }
  const created: CustomerRecord = {
    id: `cust_${crypto.randomBytes(6).toString('hex')}`,
    name,
    phone: formatted,
    normalizedPhone: digits,
    email,
    stamps: 0,
    totalRedeemed: 0,
    createdAt: now,
    updatedAt: now,
  };
  store.customers.unshift(created);
  return created;
}

async function buildCustomerStampSummary(store: CustomerPortalSlice, name: string, digits: string) {
  const customer = findIsolatedCustomer(store, name, digits);
  if (!customer) {
    return {
      stamps: 0,
      totalRedeemed: 0,
      activeVoucherCode: null,
      activeVoucherCreatedAt: null,
      pendingClaim: null,
      latestResolvedClaim: null,
      voucherHistory: [],
    };
  }
  if (syncCustomerMilestone(store, customer)) {
    await saveDomainKeys(
      { customers: store.customers, promoClaims: store.promoClaims },
      ['customers', 'promoClaims'],
    );
  }
  const claims = store.promoClaims.filter((p) => p.customerId === customer.id);
  const pendingClaim = claims.find((p) => p.status === 'Pending') || null;
  const voucherHistory = claims
    .filter((p) => p.status !== 'Pending')
    .sort((a, b) =>
      String(b.resolvedAt || b.submittedAt || '').localeCompare(
        String(a.resolvedAt || a.submittedAt || ''),
      ),
    );
  const latestResolvedClaim = voucherHistory[0] || null;
  return {
    stamps: customer.stamps,
    totalRedeemed: customer.totalRedeemed || 0,
    activeVoucherCode: customer.activeVoucherCode || null,
    activeVoucherCreatedAt: customer.activeVoucherCreatedAt || null,
    pendingClaim,
    latestResolvedClaim,
    voucherHistory,
  };
}

function validateRequestedSlots(
  store: StoreData,
  date: string,
  rawSlots: unknown[],
  options?: { excludeBookingId?: string; skipConflictCheck?: boolean },
): { slots: BookingSlotRecord[]; error?: string; status?: number } {
  if (rawSlots.length < 1 || rawSlots.length > MAX_SLOTS) {
    return { slots: [], error: 'Select between 1 and 16 slots.', status: 400 };
  }
  const seenKeys = new Set<string>();
  const validatedSlots: BookingSlotRecord[] = [];

  for (const raw of rawSlots) {
    const s = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : null;
    const courtId = String(s?.courtId || '');
    const hour = Number(s?.hour);
    if (!courtId || !VALID_HOURS.has(hour)) {
      return { slots: [], error: 'Invalid court or time slot hour.', status: 400 };
    }
    const key = `${courtId}_${hour}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const court = store.courts.find((c) => c.id === courtId);
    if (!court) {
      return { slots: [], error: 'Selected court does not exist.', status: 400 };
    }

    if (!options?.skipConflictCheck) {
      const conflict = hasSlotConflict(store, date, courtId, hour, options?.excludeBookingId);
      if (conflict) {
        return { slots: [], error: conflict, status: 409 };
      }
    }

    validatedSlots.push({
      courtId: court.id,
      courtName: court.name,
      hour,
      rate: court.rate,
    });
  }

  if (validatedSlots.length === 0) {
    return { slots: [], error: 'Select at least one valid slot.', status: 400 };
  }

  validatedSlots.sort((a, b) => a.courtId.localeCompare(b.courtId) || a.hour - b.hour);
  return { slots: validatedSlots };
}

export function createApiApp(): Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1.5mb' }));

  // Never allow Vercel Edge or browser proxies to cache dynamic API responses
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    // Compress JSON responses >= 1KB when running directly in Node (Vercel handles compression at the edge)
    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    if (process.env.VERCEL !== '1' && /\bgzip\b/i.test(acceptEncoding)) {
      const originalJson = res.json.bind(res);
      res.json = ((body: unknown) => {
        const serialized = JSON.stringify(body);
        if (Buffer.byteLength(serialized, 'utf8') < 1024) {
          return originalJson(body);
        }
        try {
          const compressed = zlib.gzipSync(serialized, { level: zlib.constants.Z_BEST_SPEED });
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Content-Encoding', 'gzip');
          res.setHeader('Vary', 'Accept-Encoding');
          res.setHeader('Content-Length', String(compressed.length));
          return res.send(compressed);
        } catch {
          return originalJson(body);
        }
      }) as Response['json'];
    }

    next();
  });

  const requireAdmin = asyncHandler(async (req, res, next) => {
    const { token, viaCookie } = extractAuth(req);
    if (!token) {
      res.status(401).json({ error: 'Admin sign-in required.' });
      return;
    }
    const isMutating =
      req.method === 'POST' ||
      req.method === 'PUT' ||
      req.method === 'PATCH' ||
      req.method === 'DELETE';
    if (viaCookie && isMutating && !isSameOriginOrCustomHeader(req)) {
      res.status(403).json({ error: 'Cross-origin request blocked.' });
      return;
    }
    const { session, admins } = await loadAdminAuthContext(token);
    if (!session || session.expiresAt < Date.now()) {
      await deleteAdminSession(token);
      if (viaCookie) clearAdminSessionCookie(req, res);
      res.status(401).json({ error: 'Admin session expired. Please sign in again.' });
      return;
    }
    const account = admins.find((a) => a.id === session.adminId);
    if (!account) {
      await deleteAdminSession(token);
      if (viaCookie) clearAdminSessionCookie(req, res);
      res.status(401).json({ error: 'Admin account no longer active.' });
      return;
    }
    req.adminSession = session;
    req.adminAccount = account;
    req.adminToken = token;
    req.adminAuthViaCookie = viaCookie;
    next();
  });

  // ---------- Lightweight Sync Signal & Health (No secrets) ----------
  app.get(
    '/api/sync',
    asyncHandler(async (_req, res) => {
      const version = await getSyncVersion();
      res.json({ version, storage: getStorageMode() });
    }),
  );

  app.get(
    '/api/health',
    asyncHandler(async (_req, res) => {
      const version = await getSyncVersion();
      res.json({ ok: true, storage: getStorageMode(), version });
    }),
  );

  // ---------- Public Venue & Non-PII Availability (Lightweight — QR loads on demand) ----------
  app.get(
    '/api/venue',
    asyncHandler(async (req, res) => {
      const dateParam =
        typeof req.query.date === 'string' && isValidISODate(req.query.date)
          ? req.query.date
          : undefined;
      const today =
        typeof req.query.today === 'string' && isValidISODate(req.query.today)
          ? req.query.today
          : undefined;

      const store = await loadPublicVenueStore();
      const courts = [...store.courts].sort((a, b) => a.sortOrder - b.sortOrder);
      const blockedSlots = dateParam
        ? store.blockedSlots.filter((b) => b.date === dateParam || (today && b.date === today))
        : store.blockedSlots;
      const locks = buildPublicLocks(store.bookings);

      res.json({
        courts,
        settings: store.settings,
        blockedSlots,
        locks: dateParam
          ? locks.filter((l) => l.date === dateParam || (today && l.date === today))
          : locks,
        version: store.version,
      });
    }),
  );

  // ---------- On-Demand Payment QR Images (Checkout & Venue Settings) ----------
  app.get(
    '/api/venue/qr',
    asyncHandler(async (_req, res) => {
      const qr = await loadPaymentQrCodes();
      res.json(qr);
    }),
  );

  // ---------- Public Customer Booking Creation ----------
  app.post(
    '/api/bookings',
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const playerName = String(body.playerName || '').trim().slice(0, 100);
      const phoneDigits = normalizePHMobile(String(body.phone || ''));
      const email = String(body.email || '').trim().slice(0, 120);
      const notes = String(body.notes || '').trim().slice(0, 300);
      const date = String(body.date || '');
      const paymentMethod = body.paymentMethod === 'MariBank' ? 'MariBank' : 'GCash';
      const receiptData = validateReceiptDataUri(body.receiptData);
      const rawSlots = Array.isArray(body.slots) ? body.slots : [];

      if (!playerName) {
        res.status(400).json({ error: 'Full name is required.' });
        return;
      }
      if (phoneDigits.length !== 10 || !phoneDigits.startsWith('9')) {
        res
          .status(400)
          .json({ error: 'Enter a valid 10-digit PH mobile number (e.g. 9171234567).' });
        return;
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res
          .status(400)
          .json({ error: 'Enter a valid optional email address or leave it blank.' });
        return;
      }
      if (!isValidISODate(date)) {
        res.status(400).json({ error: 'Invalid booking date.' });
        return;
      }
      if (!receiptData) {
        res.status(400).json({ error: 'Please upload a valid PNG, JPG, or WebP payment screenshot.' });
        return;
      }

      const { data: store } = await loadAdminOverviewStore();
      const slotCheck = validateRequestedSlots(store, date, rawSlots);
      if (slotCheck.error) {
        res.status(slotCheck.status || 400).json({ error: slotCheck.error });
        return;
      }

      const subtotal = slotCheck.slots.reduce((sum, s) => sum + s.rate, 0);
      const systemFee = Math.max(0, Number(store.settings.systemFee) || 0);
      const now = new Date().toISOString();

      const booking: BookingRecord = {
        id: makeRefId(store, 'JRCC'),
        playerName,
        phone: formatPHMobile(phoneDigits),
        normalizedPhone: phoneDigits,
        email,
        notes,
        date,
        slots: slotCheck.slots,
        subtotal,
        systemFee,
        total: subtotal + systemFee,
        paymentMethod,
        status: 'Verifying',
        isWalkIn: false,
        receiptData,
        hasReceipt: true,
        createdAt: now,
        updatedAt: now,
      };

      store.bookings.unshift(booking);
      upsertCustomer(store, playerName, phoneDigits, email);
      await saveStore(store, ['bookings', 'customers'], { [booking.id]: receiptData });

      res.status(201).json({
        booking: {
          id: booking.id,
          playerName: booking.playerName,
          phone: booking.phone,
          email: booking.email,
          notes: booking.notes,
          date: booking.date,
          slots: booking.slots,
          subtotal: booking.subtotal,
          systemFee: booking.systemFee,
          total: booking.total,
          paymentMethod: booking.paymentMethod,
          status: booking.status,
          isWalkIn: booking.isWalkIn,
          receiptData: '',
          createdAt: booking.createdAt,
          updatedAt: booking.updatedAt,
        },
      });
    }),
  );

  // ---------- Customer Booking Lookup (Name + Mobile Number) ----------
  app.post(
    '/api/customer/bookings',
    asyncHandler(async (req, res) => {
      const rawName = normalizeName(String(req.body?.name || ''));
      const digits = normalizePHMobile(String(req.body?.phone || ''));

      if (!rawName || digits.length !== 10 || !digits.startsWith('9')) {
        res
          .status(400)
          .json({ error: 'Enter both your full name and a valid 10-digit PH mobile number.' });
        return;
      }

      const store = await loadCustomerPortalStore();
      const matchedCustomer = findIsolatedCustomer(store, rawName, digits);
      if (!matchedCustomer) {
        res.json({
          registered: false,
          bookings: [],
          stampSummary: null,
          customerProfile: null,
        });
        return;
      }

      const matches = store.bookings
        .filter(
          (b) => b.normalizedPhone === digits && normalizeName(b.playerName) === rawName,
        )
        .map((b) => ({
          id: b.id,
          playerName: b.playerName,
          phone: b.phone,
          email: b.email,
          notes: b.notes,
          date: b.date,
          slots: b.slots,
          subtotal: b.subtotal,
          systemFee: b.systemFee,
          total: b.total,
          paymentMethod: b.paymentMethod,
          status: b.status,
          isWalkIn: b.isWalkIn,
          stampAwarded: Boolean(b.stampAwarded),
          receiptData: '',
          createdAt: b.createdAt,
          updatedAt: b.updatedAt,
        }));

      const stampSummary = await buildCustomerStampSummary(store, matchedCustomer.name, digits);
      res.json({
        registered: true,
        bookings: matches,
        stampSummary,
        customerProfile: {
          name: matchedCustomer.name,
          phone: matchedCustomer.normalizedPhone,
          email: matchedCustomer.email || '',
        },
      });
    }),
  );

  // ---------- Customer Self-Registration into Customer Directory ----------
  app.post(
    '/api/customer/register',
    asyncHandler(async (req, res) => {
      const name = String(req.body?.name || '').trim().slice(0, 100);
      const digits = normalizePHMobile(String(req.body?.phone || ''));
      const email = String(req.body?.email || '').trim().slice(0, 120);

      if (!name || digits.length !== 10 || !digits.startsWith('9')) {
        res
          .status(400)
          .json({ error: 'Enter your full name and a valid 10-digit PH mobile number.' });
        return;
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Enter a valid email address or leave it blank.' });
        return;
      }

      const store = await loadCustomerPortalStore();
      const customer = upsertCustomer(store, name, digits, email);
      await saveDomainKeys({ customers: store.customers }, ['customers']);

      const targetName = normalizeName(customer.name);
      const matches = store.bookings
        .filter(
          (b) =>
            b.normalizedPhone === digits &&
            normalizeName(b.playerName) === targetName,
        )
        .map((b) => ({
          id: b.id,
          playerName: b.playerName,
          phone: b.phone,
          email: b.email,
          notes: b.notes,
          date: b.date,
          slots: b.slots,
          subtotal: b.subtotal,
          systemFee: b.systemFee,
          total: b.total,
          paymentMethod: b.paymentMethod,
          status: b.status,
          isWalkIn: b.isWalkIn,
          stampAwarded: Boolean(b.stampAwarded),
          receiptData: '',
          createdAt: b.createdAt,
          updatedAt: b.updatedAt,
        }));

      const stampSummary = await buildCustomerStampSummary(store, customer.name, digits);
      res.status(201).json({
        registered: true,
        bookings: matches,
        stampSummary,
        customerProfile: {
          name: customer.name,
          phone: customer.normalizedPhone,
          email: customer.email || '',
        },
      });
    }),
  );

  // ---------- Customer Pass 10-Stamp Gold Promo Voucher to Admin ----------
  app.post(
    '/api/customer/vouchers/pass',
    asyncHandler(async (req, res) => {
      const rawName = String(req.body?.name || '').trim();
      const digits = normalizePHMobile(String(req.body?.phone || ''));
      const code = String(req.body?.code || '').trim().toUpperCase();

      if (!rawName || digits.length !== 10 || !digits.startsWith('9') || !code) {
        res
          .status(400)
          .json({ error: 'Name, valid 10-digit PH mobile number, and promo code are required.' });
        return;
      }

      const store = await loadCustomerPortalStore();
      const customer = findIsolatedCustomer(store, rawName, digits);
      if (!customer) {
        res.status(404).json({ error: 'Customer profile not found.' });
        return;
      }
      syncCustomerMilestone(store, customer);
      if (customer.stamps < 10 || !customer.activeVoucherCode) {
        res.status(400).json({ error: 'You need 10 stamps before passing a promo voucher.' });
        return;
      }
      if (customer.activeVoucherCode !== code) {
        res.status(400).json({ error: 'Promo code does not match your active 10-stamp reward.' });
        return;
      }

      const existingPending = store.promoClaims.find(
        (p) => p.customerId === customer.id && p.code === code && p.status === 'Pending',
      );
      if (existingPending) {
        res.json({
          claim: existingPending,
          stampSummary: await buildCustomerStampSummary(store, customer.name, digits),
        });
        return;
      }

      const claim: PromoVoucherClaimRecord = {
        id: `clm_${crypto.randomBytes(6).toString('hex')}`,
        code,
        customerId: customer.id,
        customerName: customer.name,
        customerPhone: customer.phone,
        customerEmail: customer.email || '',
        stampsAtClaim: customer.stamps,
        status: 'Pending',
        submittedAt: new Date().toISOString(),
      };
      store.promoClaims.unshift(claim);
      await saveDomainKeys(
        { promoClaims: store.promoClaims, customers: store.customers },
        ['promoClaims', 'customers'],
      );

      res.status(201).json({
        claim,
        stampSummary: await buildCustomerStampSummary(store, customer.name, digits),
      });
    }),
  );

  // ---------- Admin Auth Routes ----------
  app.post(
    '/api/admin/login',
    asyncHandler(async (req, res) => {
      const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
      const identifier = String(req.body?.identifier || '').trim().toLowerCase();
      const usernameIdentifier = identifier.replace(/^@+/, '');
      const password = String(req.body?.password || '');

      if (!identifier || !password) {
        res.status(400).json({ error: 'Enter your email/username and password.' });
        return;
      }

      const [rateLimited, admins] = await Promise.all([
        isLoginRateLimited(clientIp),
        loadAdminsOnly(),
      ]);
      if (rateLimited) {
        res
          .status(429)
          .json({ error: 'Too many failed login attempts. Please try again in 15 minutes.' });
        return;
      }

      const account = admins.find(
        (a) =>
          a.email.toLowerCase() === identifier ||
          a.username.toLowerCase() === usernameIdentifier,
      );
      if (!account || !verifyPassword(password, account.passwordSalt, account.passwordHash)) {
        await recordFailedLogin(clientIp);
        res.status(401).json({ error: 'Invalid email/username or password.' });
        return;
      }

      const token = crypto.randomBytes(32).toString('hex');
      await Promise.all([
        clearLoginRateLimit(clientIp),
        saveAdminSession(token, {
          adminId: account.id,
          email: account.email,
          username: account.username,
          name: account.name,
          role: account.role,
          expiresAt: Date.now() + SESSION_TTL_MS,
        }),
      ]);

      setAdminSessionCookie(req, res, token);
      res.json({ token, admin: sanitizeAdmin(account) });
    }),
  );

  app.post(
    '/api/admin/logout',
    asyncHandler(async (req, res) => {
      const { token, viaCookie } = extractAuth(req);
      if (viaCookie && !isSameOriginOrCustomHeader(req)) {
        res.status(403).json({ error: 'Cross-origin request blocked.' });
        return;
      }
      if (token) await deleteAdminSession(token);
      clearAdminSessionCookie(req, res);
      res.json({ ok: true });
    }),
  );

  app.get(
    '/api/admin/me',
    requireAdmin,
    asyncHandler(async (req, res) => {
      res.json({ admin: sanitizeAdmin(req.adminAccount!), storage: getStorageMode() });
    }),
  );

  // ---------- Protected Admin Data & Operations ----------
  app.get(
    '/api/admin/overview',
    requireAdmin,
    asyncHandler(async (_req, res) => {
      // Keep overview lightweight: no payment receipts (loaded on demand) and no QR images (loaded on Venue Settings).
      const { data: store, version } = await loadAdminOverviewStore();
      const lightweightBookings = store.bookings.map((b) => ({
        ...b,
        hasReceipt: Boolean(b.hasReceipt || b.receiptData),
        receiptData: '',
      }));
      res.json({
        courts: [...store.courts].sort((a, b) => a.sortOrder - b.sortOrder),
        settings: store.settings,
        blockedSlots: store.blockedSlots,
        bookings: lightweightBookings,
        admins: store.admins.map(sanitizeAdmin),
        customers: store.customers,
        promoClaims: store.promoClaims,
        version,
        storage: getStorageMode(),
      });
    }),
  );

  app.get(
    '/api/admin/bookings/:id/receipt',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const { found, receiptData } = await loadBookingReceiptFast(req.params.id);
      if (!found) {
        res.status(404).json({ error: 'Booking not found.' });
        return;
      }
      res.json({ receiptData });
    }),
  );

  app.post(
    '/api/admin/bookings/:id/status',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const store = await loadStore({ includeReceipts: false, includeQr: false });
      const booking = store.bookings.find((b) => b.id === req.params.id);
      if (!booking) {
        res.status(404).json({ error: 'Booking not found.' });
        return;
      }
      const status = String(req.body?.status || '');
      if (status !== 'Confirmed' && status !== 'Cancelled' && status !== 'Verifying') {
        res.status(400).json({ error: 'Invalid status.' });
        return;
      }
      if (booking.status === 'Cancelled' && status !== 'Cancelled') {
        for (const s of booking.slots) {
          const conflict = hasSlotConflict(store, booking.date, s.courtId, s.hour, booking.id);
          if (conflict) {
            res.status(409).json({ error: `Cannot re-approve: ${conflict}` });
            return;
          }
        }
      }
      booking.status = status;
      booking.updatedAt = new Date().toISOString();

      let stampAwardedNow = false;
      if (
        status === 'Confirmed' &&
        !booking.stampAwarded &&
        booking.normalizedPhone &&
        booking.normalizedPhone.length === 10
      ) {
        const customer = upsertCustomer(
          store,
          booking.playerName,
          booking.normalizedPhone,
          booking.email || '',
        );
        if (customer.stamps < 10) {
          booking.stampAwarded = true;
          customer.stamps += 1;
          stampAwardedNow = true;
        }
        syncCustomerMilestone(store, customer);
        customer.updatedAt = booking.updatedAt;
      }

      await saveStore(store, ['bookings', 'customers', 'promoClaims']);
      res.json({ booking, stampAwarded: stampAwardedNow });
    }),
  );

  // ---------- Admin Quick Edit Booking ----------
  app.patch(
    '/api/admin/bookings/:id',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const store = await loadStore({ includeReceipts: false, includeQr: false });
      const booking = store.bookings.find((b) => b.id === req.params.id);
      if (!booking) {
        res.status(404).json({ error: 'Booking not found.' });
        return;
      }

      const body = req.body || {};
      const nextName =
        typeof body.playerName === 'string'
          ? body.playerName.trim().slice(0, 100)
          : booking.playerName;
      if (!nextName) {
        res.status(400).json({ error: 'Player name cannot be empty.' });
        return;
      }

      const nextDate = typeof body.date === 'string' ? body.date.trim() : booking.date;
      if (!isValidISODate(nextDate)) {
        res.status(400).json({ error: 'Enter a valid booking date.' });
        return;
      }

      const nextNotes =
        typeof body.notes === 'string' ? body.notes.trim().slice(0, 300) : booking.notes;
      const nextMethod =
        typeof body.paymentMethod === 'string' && body.paymentMethod.trim()
          ? body.paymentMethod.trim().slice(0, 40)
          : booking.paymentMethod;

      let nextEmail = booking.email || '';
      if (typeof body.email === 'string') {
        const trimmedEmail = body.email.trim().slice(0, 120);
        if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
          res.status(400).json({ error: 'Enter a valid email address or leave it blank.' });
          return;
        }
        nextEmail = trimmedEmail;
      }

      let nextPhone = booking.phone;
      let nextNormalizedPhone = booking.normalizedPhone || '';
      if (typeof body.phone === 'string') {
        const trimmedPhone = body.phone.trim().slice(0, 32);
        const digits = normalizePHMobile(trimmedPhone);
        if (digits.length === 10 && digits.startsWith('9')) {
          nextPhone = formatPHMobile(digits);
          nextNormalizedPhone = digits;
        } else if (booking.isWalkIn) {
          nextPhone = trimmedPhone || 'Front Desk';
          nextNormalizedPhone = '';
        } else {
          res.status(400).json({
            error: 'Enter a valid 10-digit PH mobile number for online bookings.',
          });
          return;
        }
      }

      const rawSlots = Array.isArray(body.slots)
        ? body.slots
        : booking.slots.map((s) => ({ courtId: s.courtId, hour: s.hour }));
      const slotCheck = validateRequestedSlots(store, nextDate, rawSlots, {
        excludeBookingId: booking.id,
        skipConflictCheck: booking.status === 'Cancelled',
      });
      if (slotCheck.error) {
        res.status(slotCheck.status || 400).json({ error: slotCheck.error });
        return;
      }

      const subtotal = slotCheck.slots.reduce((sum, s) => sum + s.rate, 0);
      const systemFee = booking.isWalkIn ? 0 : Math.max(0, Number(booking.systemFee) || 0);

      booking.playerName = nextName;
      booking.phone = nextPhone;
      booking.normalizedPhone = nextNormalizedPhone;
      booking.email = nextEmail;
      booking.notes = nextNotes;
      booking.date = nextDate;
      booking.slots = slotCheck.slots;
      booking.subtotal = subtotal;
      booking.systemFee = systemFee;
      booking.total = subtotal + systemFee;
      booking.paymentMethod = nextMethod;
      booking.updatedAt = new Date().toISOString();

      const dirtyKeys: Array<'bookings' | 'customers'> = ['bookings'];
      if (
        booking.normalizedPhone &&
        booking.normalizedPhone.length === 10 &&
        booking.normalizedPhone.startsWith('9')
      ) {
        upsertCustomer(store, booking.playerName, booking.normalizedPhone, booking.email || '');
        dirtyKeys.push('customers');
      }

      await saveStore(store, dirtyKeys);
      res.json({ booking });
    }),
  );

  // ---------- Admin Multi-Hour Walk-In Booking ----------
  app.post(
    '/api/admin/walkin',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const body = req.body || {};
      const playerName = String(body.playerName || '').trim().slice(0, 100);
      const rawPhone = String(body.phone || '').trim().slice(0, 32);
      const notes = (String(body.notes || '').trim() || 'Walk-in reservation').slice(0, 300);
      const date = String(body.date || '');
      const method = (String(body.method || 'Cash (Front Desk)').trim() || 'Cash (Front Desk)').slice(
        0,
        40,
      );

      if (!playerName || !isValidISODate(date)) {
        res.status(400).json({ error: 'Please enter player name and a valid play date.' });
        return;
      }

      // Support multi-slot array AND legacy single courtId/hour payload
      const rawSlots = Array.isArray(body.slots)
        ? body.slots
        : body.courtId !== undefined && body.hour !== undefined
          ? [{ courtId: body.courtId, hour: body.hour }]
          : [];

      const store = await loadStore({ includeReceipts: false, includeQr: false });
      const slotCheck = validateRequestedSlots(store, date, rawSlots);
      if (slotCheck.error) {
        res.status(slotCheck.status || 400).json({ error: slotCheck.error });
        return;
      }

      const phoneDigits = normalizePHMobile(rawPhone);
      const hasValidPHMobile = phoneDigits.length === 10 && phoneDigits.startsWith('9');
      const formattedPhone = hasValidPHMobile
        ? formatPHMobile(phoneDigits)
        : rawPhone || 'Front Desk';

      const subtotal = slotCheck.slots.reduce((sum, s) => sum + s.rate, 0);
      const now = new Date().toISOString();

      const booking: BookingRecord = {
        id: makeRefId(store, 'WALK'),
        playerName,
        phone: formattedPhone,
        normalizedPhone: hasValidPHMobile ? phoneDigits : '',
        email: '',
        notes,
        date,
        slots: slotCheck.slots,
        subtotal,
        systemFee: 0,
        total: subtotal,
        paymentMethod: method,
        status: 'Confirmed',
        isWalkIn: true,
        stampAwarded: false,
        receiptData: '',
        hasReceipt: false,
        createdAt: now,
        updatedAt: now,
      };
      store.bookings.unshift(booking);

      let stampAwardedNow = false;
      let customerStamps: number | null = null;
      const dirtyKeys: Array<'bookings' | 'customers' | 'promoClaims'> = ['bookings'];

      if (hasValidPHMobile) {
        const customer = upsertCustomer(store, playerName, phoneDigits, '');
        if (customer.stamps < 10) {
          booking.stampAwarded = true;
          customer.stamps += 1;
          stampAwardedNow = true;
        }
        syncCustomerMilestone(store, customer);
        customer.updatedAt = now;
        customerStamps = customer.stamps;
        dirtyKeys.push('customers', 'promoClaims');
      }

      await saveStore(store, dirtyKeys);
      res.status(201).json({ booking, stampAwarded: stampAwardedNow, customerStamps });
    }),
  );

  app.put(
    '/api/admin/settings',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const systemFee = Math.round(Math.max(0, Math.min(10000, Number(req.body?.systemFee) || 0)));
      const gcashName = (String(req.body?.gcashName || '').trim() || 'THE COURTSIDE ARENA').slice(
        0,
        80,
      );
      const gcashNumber = String(req.body?.gcashNumber || '').trim().slice(0, 32);
      const maribankName = (
        String(req.body?.maribankName || '').trim() || 'THE COURTSIDE ARENA'
      ).slice(0, 80);
      const maribankNumber = String(req.body?.maribankNumber || '').trim().slice(0, 32);
      if (gcashNumber.length < 4 || maribankNumber.length < 4) {
        res.status(400).json({ error: 'Enter valid GCash and MariBank numbers.' });
        return;
      }
      const gcashQrData = validateQrDataUri(req.body?.gcashQrData);
      if (gcashQrData === null) {
        res
          .status(400)
          .json({ error: 'Invalid GCash QR image. Upload a PNG, JPG, or WebP image.' });
        return;
      }
      const maribankQrData = validateQrDataUri(req.body?.maribankQrData);
      if (maribankQrData === null) {
        res
          .status(400)
          .json({ error: 'Invalid MariBank QR image. Upload a PNG, JPG, or WebP image.' });
        return;
      }

      const nextSettings = {
        systemFee,
        gcashName,
        gcashNumber,
        gcashQrData,
        hasGcashQr: Boolean(gcashQrData),
        maribankName,
        maribankNumber,
        maribankQrData,
        hasMaribankQr: Boolean(maribankQrData),
        updatedAt: new Date().toISOString(),
      };
      await saveDomainKeys({ settings: nextSettings }, ['settings']);
      res.json({ settings: nextSettings });
    }),
  );

  app.post(
    '/api/admin/courts',
    requireAdmin,
    asyncHandler(async (_req, res) => {
      const store = await loadStore({ includeReceipts: false, includeQr: false });
      const existingNames = new Set(store.courts.map((c) => c.name.trim().toLowerCase()));
      let num = store.courts.length + 1;
      while (existingNames.has(`court #${num}`)) {
        num += 1;
      }
      const nextSort = store.courts.reduce((max, c) => Math.max(max, c.sortOrder || 0), 0) + 1;
      const court: CourtRecord = {
        id: `c_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
        name: `Court #${num}`,
        type: 'Indoor Pro Cushion',
        rate: 150,
        active: true,
        sortOrder: nextSort,
        updatedAt: new Date().toISOString(),
      };
      store.courts.push(court);
      await saveStore(store, ['courts']);
      res.status(201).json({ court });
    }),
  );

  app.patch(
    '/api/admin/courts/:id',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const store = await loadStore({ includeReceipts: false, includeQr: false });
      const court = store.courts.find((c) => c.id === req.params.id);
      if (!court) {
        res.status(404).json({ error: 'Court not found.' });
        return;
      }
      if (typeof req.body?.name === 'string' && req.body.name.trim()) {
        court.name = req.body.name.trim().slice(0, 60);
      }
      if (typeof req.body?.type === 'string' && req.body.type.trim()) {
        court.type = req.body.type.trim().slice(0, 80);
      }
      if (typeof req.body?.rate === 'number' && Number.isFinite(req.body.rate)) {
        court.rate = Math.max(0, Math.min(50000, Math.round(req.body.rate)));
      }
      if (typeof req.body?.active === 'boolean') {
        court.active = req.body.active;
      }
      court.updatedAt = new Date().toISOString();
      await saveStore(store, ['courts']);
      res.json({ court });
    }),
  );

  app.delete(
    '/api/admin/courts/:id',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const store = await loadStore({ includeReceipts: false, includeQr: false });
      if (!store.courts.some((c) => c.id === req.params.id)) {
        res.status(404).json({ error: 'Court not found.' });
        return;
      }
      if (store.courts.length <= 1) {
        res.status(400).json({ error: 'At least one court must remain.' });
        return;
      }
      store.courts = store.courts.filter((c) => c.id !== req.params.id);
      store.blockedSlots = store.blockedSlots.filter((b) => b.courtId !== req.params.id);
      await saveStore(store, ['courts', 'blockedSlots']);
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/admin/blocks',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const store = await loadStore({ includeReceipts: false, includeQr: false });
      const date = String(req.body?.date || '');
      const courtId = String(req.body?.courtId || '');
      const hour = Number(req.body?.hour);
      const reason = (String(req.body?.reason || '').trim() || 'Maintenance').slice(0, 80);
      if (
        !isValidISODate(date) ||
        !VALID_HOURS.has(hour) ||
        !store.courts.some((c) => c.id === courtId)
      ) {
        res.status(400).json({ error: 'Invalid blocked slot details.' });
        return;
      }
      if (
        store.blockedSlots.some((b) => b.date === date && b.courtId === courtId && b.hour === hour)
      ) {
        res.status(409).json({ error: 'That time slot is already blocked.' });
        return;
      }
      const block: BlockedSlotRecord = {
        id: `blk_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
        date,
        courtId,
        hour,
        reason,
        createdAt: new Date().toISOString(),
      };
      store.blockedSlots.push(block);
      await saveStore(store, ['blockedSlots']);
      res.status(201).json({ block });
    }),
  );

  app.post(
    '/api/admin/blocks/batch',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const store = await loadStore({ includeReceipts: false, includeQr: false });
      const date = String(req.body?.date || '');
      const courtId = String(req.body?.courtId || '');
      const rawHours: unknown[] = Array.isArray(req.body?.hours) ? req.body.hours : [];
      const reason = (String(req.body?.reason || '').trim() || 'Maintenance').slice(0, 80);

      if (!isValidISODate(date) || !store.courts.some((c) => c.id === courtId)) {
        res.status(400).json({ error: 'Invalid date or court for blocked slots.' });
        return;
      }

      const uniqueHours: number[] = [];
      const seenHours = new Set<number>();
      for (const rawHour of rawHours) {
        const hour = Number(rawHour);
        if (!Number.isInteger(hour) || !VALID_HOURS.has(hour)) {
          res.status(400).json({ error: 'One or more selected hours are invalid.' });
          return;
        }
        if (!seenHours.has(hour)) {
          seenHours.add(hour);
          uniqueHours.push(hour);
        }
      }

      if (uniqueHours.length === 0 || uniqueHours.length > MAX_SLOTS) {
        res.status(400).json({ error: 'Select at least one valid time slot to block.' });
        return;
      }

      uniqueHours.sort((a, b) => a - b);
      const now = new Date().toISOString();
      const createdBlocks: BlockedSlotRecord[] = [];
      let skippedCount = 0;

      for (const hour of uniqueHours) {
        const alreadyBlocked = store.blockedSlots.some(
          (b) => b.date === date && b.courtId === courtId && b.hour === hour,
        );
        if (alreadyBlocked) {
          skippedCount += 1;
          continue;
        }
        const block: BlockedSlotRecord = {
          id: `blk_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
          date,
          courtId,
          hour,
          reason,
          createdAt: now,
        };
        store.blockedSlots.push(block);
        createdBlocks.push(block);
      }

      if (createdBlocks.length === 0) {
        res.status(409).json({ error: 'All selected time slots are already blocked.' });
        return;
      }

      await saveStore(store, ['blockedSlots']);
      res.status(201).json({ blocks: createdBlocks, skippedCount });
    }),
  );

  app.post(
    '/api/admin/blocks/remove-batch',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const rawIds: unknown[] = Array.isArray(req.body?.ids) ? req.body.ids : [];
      const uniqueIds: string[] = [];
      const seen = new Set<string>();

      for (const rawId of rawIds) {
        if (typeof rawId !== 'string') {
          res.status(400).json({ error: 'Invalid blocked slot ID list.' });
          return;
        }
        const trimmed = rawId.trim();
        if (!trimmed || trimmed.length > 80) {
          res.status(400).json({ error: 'Invalid blocked slot ID.' });
          return;
        }
        if (!seen.has(trimmed)) {
          seen.add(trimmed);
          uniqueIds.push(trimmed);
        }
      }

      if (uniqueIds.length === 0 || uniqueIds.length > 48) {
        res.status(400).json({ error: 'Provide between 1 and 48 blocked slot IDs to remove.' });
        return;
      }

      const store = await loadStore({ includeReceipts: false, includeQr: false });
      const idSet = new Set(uniqueIds);
      const beforeCount = store.blockedSlots.length;
      store.blockedSlots = store.blockedSlots.filter((b) => !idSet.has(b.id));
      const removedCount = beforeCount - store.blockedSlots.length;

      if (removedCount === 0) {
        res.status(404).json({ error: 'No matching blocked slots found.' });
        return;
      }

      await saveStore(store, ['blockedSlots']);
      res.json({ ok: true, removedCount });
    }),
  );

  app.delete(
    '/api/admin/blocks/:id',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const store = await loadStore({ includeReceipts: false, includeQr: false });
      const exists = store.blockedSlots.some((b) => b.id === req.params.id);
      if (!exists) {
        res.status(404).json({ error: 'Blocked slot not found.' });
        return;
      }
      store.blockedSlots = store.blockedSlots.filter((b) => b.id !== req.params.id);
      await saveStore(store, ['blockedSlots']);
      res.json({ ok: true });
    }),
  );

  // ---------- Admin Management ----------
  app.post(
    '/api/admin/admins',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const session = req.adminSession!;
      const rawUsername = String(req.body?.username || '')
        .trim()
        .toLowerCase()
        .replace(/^@+/, '');
      const email = String(req.body?.email || '').trim().toLowerCase();
      const name = String(req.body?.name || '').trim().slice(0, 100);
      const password = String(req.body?.password || '');
      const requestedRole = req.body?.role === 'owner' ? 'owner' : 'staff';

      if (requestedRole === 'owner' && session.role !== 'owner') {
        res.status(403).json({ error: 'Only an owner account can create another owner admin.' });
        return;
      }

      if (!/^[a-z0-9._-]{3,40}$/.test(rawUsername)) {
        res.status(400).json({
          error:
            'Username must be 3–40 characters using only letters, numbers, dots (.), underscores (_), or hyphens (-) with no spaces.',
        });
        return;
      }
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Enter a valid email address.' });
        return;
      }
      if (!name) {
        res.status(400).json({ error: 'Enter a display name.' });
        return;
      }
      if (password.length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters.' });
        return;
      }

      const store = await loadStore({ includeReceipts: false, includeQr: false });
      if (
        store.admins.some(
          (a) => a.username.toLowerCase() === rawUsername || a.email.toLowerCase() === email,
        )
      ) {
        res.status(409).json({ error: 'An admin with that username or email already exists.' });
        return;
      }

      const cred = hashPassword(password);
      const admin: AdminAccountRecord = {
        id: `adm_${crypto.randomBytes(6).toString('hex')}`,
        username: rawUsername,
        email,
        name,
        role: requestedRole,
        passwordSalt: cred.salt,
        passwordHash: cred.hash,
        createdAt: new Date().toISOString(),
      };
      store.admins.push(admin);
      await saveStore(store, ['admins']);
      res.status(201).json({ admin: sanitizeAdmin(admin) });
    }),
  );

  app.delete(
    '/api/admin/admins/:id',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const session = req.adminSession!;
      const store = await loadStore({ includeReceipts: false, includeQr: false });
      const target = store.admins.find((a) => a.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'Admin account not found.' });
        return;
      }
      if (target.id === session.adminId) {
        res.status(400).json({ error: 'You cannot remove the account you are signed in with.' });
        return;
      }
      if (target.role === 'owner' && session.role !== 'owner') {
        res.status(403).json({ error: 'Only an owner account can remove another owner admin.' });
        return;
      }
      if (target.role === 'owner' && store.admins.filter((a) => a.role === 'owner').length <= 1) {
        res.status(400).json({ error: 'At least one owner account must remain.' });
        return;
      }
      store.admins = store.admins.filter((a) => a.id !== req.params.id);
      clearLocalSessionsForAdmin(target.id);
      await saveStore(store, ['admins']);
      res.json({ ok: true });
    }),
  );

  app.patch(
    '/api/admin/password',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const session = req.adminSession!;
      const store = await loadStore({ includeReceipts: false, includeQr: false });
      const acc = store.admins.find((a) => a.id === session.adminId);
      if (!acc) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }
      const currentPassword = String(req.body?.currentPassword || '');
      const newPassword = String(req.body?.newPassword || '');
      const hasUsernameInput =
        typeof req.body?.username === 'string' && req.body.username.trim().length > 0;
      const newUsername = hasUsernameInput
        ? req.body.username.trim().toLowerCase().replace(/^@+/, '')
        : '';
      const newEmail =
        typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';

      if (!verifyPassword(currentPassword, acc.passwordSalt, acc.passwordHash)) {
        res.status(400).json({ error: 'Current password is incorrect.' });
        return;
      }
      if (hasUsernameInput && !/^[a-z0-9._-]{3,40}$/.test(newUsername)) {
        res.status(400).json({
          error:
            'Username must be 3–40 characters using only letters, numbers, dots (.), underscores (_), or hyphens (-) with no spaces.',
        });
        return;
      }
      if (newEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
        res.status(400).json({ error: 'Enter a valid email address.' });
        return;
      }
      if (
        newEmail &&
        store.admins.some((a) => a.id !== acc.id && a.email.toLowerCase() === newEmail)
      ) {
        res.status(409).json({ error: 'That email is already used by another admin.' });
        return;
      }
      if (
        newUsername &&
        store.admins.some((a) => a.id !== acc.id && a.username.toLowerCase() === newUsername)
      ) {
        res.status(409).json({ error: 'That username is already used by another admin.' });
        return;
      }
      if (newPassword && newPassword.length < 6) {
        res.status(400).json({ error: 'New password must be at least 6 characters.' });
        return;
      }
      if (newEmail) {
        acc.email = newEmail;
        session.email = newEmail;
      }
      if (newUsername) {
        acc.username = newUsername;
        session.username = newUsername;
      }
      if (newPassword) {
        const cred = hashPassword(newPassword);
        acc.passwordSalt = cred.salt;
        acc.passwordHash = cred.hash;
      }
      await saveStore(store, ['admins']);
      if (req.adminToken) {
        await saveAdminSession(req.adminToken, session);
      }
      res.json({ admin: sanitizeAdmin(acc) });
    }),
  );

  // ---------- Customer Directory Management ----------
  app.post(
    '/api/admin/customers',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const name = String(req.body?.name || '').trim().slice(0, 100);
      const digits = normalizePHMobile(String(req.body?.phone || ''));
      const email = String(req.body?.email || '').trim().slice(0, 120);
      if (!name || digits.length !== 10 || !digits.startsWith('9')) {
        res
          .status(400)
          .json({ error: 'Enter a customer name and valid 10-digit PH mobile number.' });
        return;
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Enter a valid email address or leave it blank.' });
        return;
      }
      const store = await loadStore({ includeReceipts: false, includeQr: false });
      const customer = upsertCustomer(store, name, digits, email);
      await saveStore(store, ['customers']);
      res.status(201).json({ customer });
    }),
  );

  app.delete(
    '/api/admin/customers/:id',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const store = await loadStore({ includeReceipts: false, includeQr: false });
      const target = store.customers.find((c) => c.id === req.params.id);
      if (!target) {
        res.status(404).json({ error: 'Customer not found.' });
        return;
      }

      const targetName = normalizeName(target.name);
      const targetPhone = target.normalizedPhone || normalizePHMobile(target.phone || '');
      const deletedBookingIds: string[] = [];

      store.bookings = store.bookings.filter((b) => {
        const bookingPhone = b.normalizedPhone || normalizePHMobile(b.phone || '');
        const isTargetBooking =
          !b.isWalkIn && bookingPhone === targetPhone && normalizeName(b.playerName) === targetName;
        if (isTargetBooking) {
          deletedBookingIds.push(b.id);
          return false;
        }
        return true;
      });

      store.customers = store.customers.filter((c) => c.id !== req.params.id);
      store.promoClaims = store.promoClaims.filter((p) => p.customerId !== req.params.id);

      await deleteBookingReceipts(deletedBookingIds);
      await saveStore(store, ['customers', 'bookings', 'promoClaims']);
      res.json({ ok: true, deletedBookingsCount: deletedBookingIds.length });
    }),
  );

  // ---------- Admin Manual Stamp Control & Promo Voucher Decisions ----------
  app.patch(
    '/api/admin/customers/:id/stamps',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const store = await loadStore({ includeReceipts: false, includeQr: false });
      const customer = store.customers.find((c) => c.id === req.params.id);
      if (!customer) {
        res.status(404).json({ error: 'Customer not found.' });
        return;
      }
      if (typeof req.body?.stamps === 'number' && Number.isFinite(req.body.stamps)) {
        customer.stamps = Math.max(0, Math.min(10, Math.floor(req.body.stamps)));
      } else if (typeof req.body?.delta === 'number' && Number.isFinite(req.body.delta)) {
        customer.stamps = Math.max(
          0,
          Math.min(10, Math.floor((customer.stamps || 0) + req.body.delta)),
        );
      } else {
        res.status(400).json({ error: 'Provide a valid stamp count or delta.' });
        return;
      }
      syncCustomerMilestone(store, customer);
      customer.updatedAt = new Date().toISOString();
      await saveStore(store, ['customers', 'promoClaims']);
      res.json({ customer });
    }),
  );

  app.post(
    '/api/admin/vouchers/:id/decision',
    requireAdmin,
    asyncHandler(async (req, res) => {
      const store = await loadStore({ includeReceipts: false, includeQr: false });
      const claim = store.promoClaims.find((p) => p.id === req.params.id);
      if (!claim) {
        res.status(404).json({ error: 'Promo voucher claim not found.' });
        return;
      }
      if (claim.status !== 'Pending') {
        res
          .status(409)
          .json({ error: `Promo voucher claim was already ${claim.status.toLowerCase()}.` });
        return;
      }
      const decision = String(req.body?.decision || '');
      if (decision !== 'Accepted' && decision !== 'Rejected') {
        res.status(400).json({ error: 'Decision must be Accepted or Rejected.' });
        return;
      }

      const now = new Date().toISOString();
      claim.status = decision;
      claim.resolvedAt = now;

      const customer = store.customers.find((c) => c.id === claim.customerId);
      if (customer) {
        if (decision === 'Accepted') {
          customer.stamps = 0;
          customer.totalRedeemed = (customer.totalRedeemed || 0) + 1;
          delete customer.activeVoucherCode;
          delete customer.activeVoucherCreatedAt;
          store.promoClaims = store.promoClaims.filter(
            (p) => !(p.customerId === customer.id && p.status === 'Pending' && p.id !== claim.id),
          );
          customer.updatedAt = now;
        } else {
          syncCustomerMilestone(store, customer);
          customer.updatedAt = now;
        }
      }

      await saveStore(store, ['promoClaims', 'customers']);
      res.json({ claim, customer: customer || null });
    }),
  );

  // Return clean JSON 404 for unknown API routes and JSON errors for bad payloads
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api/')) {
      const errObj =
        typeof err === 'object' && err !== null
          ? (err as { status?: unknown; type?: unknown })
          : null;
      const status = typeof errObj?.status === 'number' ? errObj.status : 500;
      if (status === 413 || errObj?.type === 'entity.too.large') {
        res.status(413).json({
          error: 'Uploaded image is too large. Please choose a smaller screenshot.',
        });
        return;
      }
      if (status >= 400 && status < 500) {
        res.status(status).json({ error: 'Invalid request payload.' });
        return;
      }
      console.error('[API Error]', err instanceof Error ? err.message : 'Unexpected error');
      res.status(500).json({ error: 'Internal server error. Please try again.' });
      return;
    }
    next(err);
  });

  return app;
}
