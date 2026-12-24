import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import dotenv from 'dotenv';
import { Redis } from '@upstash/redis';

const IS_VERCEL = process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);

if (!IS_VERCEL) {
  dotenv.config();
}

export const DATA_DIR = IS_VERCEL
  ? path.join(os.tmpdir(), 'courtside-data')
  : path.resolve(process.cwd(), 'data');
export const DATA_FILE = path.join(DATA_DIR, 'store.json');

export const OWNER_EMAIL = (process.env.ADMIN_EMAIL || 'admin@jrcc.com').trim().toLowerCase();
export const OWNER_USERNAME = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
export const OWNER_PASSWORD = process.env.ADMIN_PASSWORD || 'jrcc2026';

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const VALID_HOURS = new Set([5, 6, 7, 16, 17, 18, 19, 20, 21, 22, 23]);
export const MAX_SLOTS = 16;
export const RECEIPT_MAX_LEN = 250000;
export const QR_IMAGE_MAX_LEN = 320000;
export const SAFE_RASTER_DATA_URI_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;

export const SESSION_TTL_SEC = 12 * 60 * 60;
export const SESSION_TTL_MS = SESSION_TTL_SEC * 1000;
export const LOGIN_WINDOW_SEC = 15 * 60;
export const LOGIN_WINDOW_MS = LOGIN_WINDOW_SEC * 1000;
export const MAX_LOGIN_ATTEMPTS = 15;

export interface CourtRecord {
  id: string;
  name: string;
  type: string;
  rate: number;
  active: boolean;
  sortOrder: number;
  updatedAt: string;
}

export interface SettingsRecord {
  systemFee: number;
  gcashName: string;
  gcashNumber: string;
  gcashQrData: string;
  hasGcashQr?: boolean;
  maribankName: string;
  maribankNumber: string;
  maribankQrData: string;
  hasMaribankQr?: boolean;
  updatedAt: string;
}

export interface BlockedSlotRecord {
  id: string;
  date: string;
  courtId: string;
  hour: number;
  reason: string;
  createdAt: string;
}

export interface BookingSlotRecord {
  courtId: string;
  courtName: string;
  hour: number;
  rate: number;
}

export interface BookingRecord {
  id: string;
  playerName: string;
  phone: string;
  normalizedPhone: string;
  email: string;
  notes: string;
  date: string;
  slots: BookingSlotRecord[];
  subtotal: number;
  systemFee: number;
  total: number;
  paymentMethod: string;
  status: 'Verifying' | 'Confirmed' | 'Cancelled';
  isWalkIn: boolean;
  receiptData: string;
  hasReceipt?: boolean;
  stampAwarded?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminAccountRecord {
  id: string;
  username: string;
  email: string;
  name: string;
  role: 'owner' | 'staff';
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
}

export interface PromoVoucherClaimRecord {
  id: string;
  code: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  stampsAtClaim: number;
  status: 'Pending' | 'Accepted' | 'Rejected';
  submittedAt: string;
  resolvedAt?: string;
}

export interface CustomerRecord {
  id: string;
  name: string;
  phone: string;
  normalizedPhone: string;
  email: string;
  stamps: number;
  totalRedeemed: number;
  activeVoucherCode?: string;
  activeVoucherCreatedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoreData {
  settings: SettingsRecord;
  courts: CourtRecord[];
  blockedSlots: BlockedSlotRecord[];
  bookings: BookingRecord[];
  admins: AdminAccountRecord[];
  customers: CustomerRecord[];
  promoClaims: PromoVoucherClaimRecord[];
}

export type StoreDomainKey =
  | 'settings'
  | 'courts'
  | 'blockedSlots'
  | 'bookings'
  | 'admins'
  | 'customers'
  | 'promoClaims';

export interface SessionInfo {
  adminId: string;
  email: string;
  username: string;
  name: string;
  role: 'owner' | 'staff';
  expiresAt: number;
}

// ---------- Validation & Crypto Helpers ----------

export function validateQrDataUri(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === '') return '';
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.length > QR_IMAGE_MAX_LEN) return null;
  if (!SAFE_RASTER_DATA_URI_RE.test(trimmed)) return null;
  return trimmed;
}

export function validateReceiptDataUri(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > RECEIPT_MAX_LEN) return null;
  if (!SAFE_RASTER_DATA_URI_RE.test(trimmed)) return null;
  return trimmed;
}

export function isValidISODate(iso: string): boolean {
  if (!DATE_RE.test(iso)) return false;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function hashPassword(password: string, salt?: string): { salt: string; hash: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { salt: actualSalt, hash };
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  if (
    typeof password !== 'string' ||
    typeof salt !== 'string' ||
    typeof expectedHash !== 'string' ||
    !salt ||
    !expectedHash ||
    expectedHash.length % 2 !== 0 ||
    !/^[0-9a-f]+$/i.test(expectedHash)
  ) {
    return false;
  }
  try {
    const computed = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (computed.length !== expected.length) return false;
    return crypto.timingSafeEqual(computed, expected);
  } catch {
    return false;
  }
}

export function normalizePHMobile(raw: string): string {
  let digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('63') && digits.length >= 12) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length >= 11) digits = digits.slice(1);
  return digits;
}

export function formatPHMobile(digits: string): string {
  return `+63 ${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
}

export function normalizeName(raw: string): string {
  return String(raw || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function createInitialStore(): StoreData {
  const now = new Date().toISOString();
  const ownerCred = hashPassword(OWNER_PASSWORD);
  return {
    settings: {
      systemFee: 50,
      gcashName: 'THE COURTSIDE ARENA',
      gcashNumber: '0917 884 2910',
      gcashQrData: '',
      maribankName: 'THE COURTSIDE ARENA',
      maribankNumber: '0918 552 7419',
      maribankQrData: '',
      updatedAt: now,
    },
    courts: [
      {
        id: 'c1',
        name: 'Court #1',
        type: 'Indoor Pro Cushion',
        rate: 150,
        active: true,
        sortOrder: 1,
        updatedAt: now,
      },
      {
        id: 'c2',
        name: 'Court #2',
        type: 'Indoor Pro Cushion',
        rate: 150,
        active: true,
        sortOrder: 2,
        updatedAt: now,
      },
    ],
    blockedSlots: [],
    bookings: [],
    admins: [
      {
        id: 'owner',
        username: OWNER_USERNAME,
        email: OWNER_EMAIL,
        name: 'Club Owner',
        role: 'owner',
        passwordSalt: ownerCred.salt,
        passwordHash: ownerCred.hash,
        createdAt: now,
      },
    ],
    customers: [],
    promoClaims: [],
  };
}

function normalizeSettings(rawSettings: unknown): { settings: SettingsRecord; migrated: boolean } {
  const defaultSettings = createInitialStore().settings;
  if (!rawSettings || typeof rawSettings !== 'object') {
    return { settings: defaultSettings, migrated: true };
  }
  const obj = rawSettings as Record<string, unknown>;
  const legacyMaya =
    typeof obj.mayaNumber === 'string' && obj.mayaNumber.trim()
      ? obj.mayaNumber.trim().slice(0, 32)
      : '';
  const rawMariNumber =
    typeof obj.maribankNumber === 'string' && obj.maribankNumber.trim()
      ? obj.maribankNumber.trim().slice(0, 32)
      : '';
  const migrated =
    'mayaNumber' in obj || !('maribankNumber' in obj) || !('gcashName' in obj);

  return {
    migrated,
    settings: {
      systemFee:
        typeof obj.systemFee === 'number' && Number.isFinite(obj.systemFee) && obj.systemFee >= 0
          ? Math.round(obj.systemFee)
          : defaultSettings.systemFee,
      gcashName:
        typeof obj.gcashName === 'string' && obj.gcashName.trim()
          ? obj.gcashName.trim().slice(0, 80)
          : defaultSettings.gcashName,
      gcashNumber:
        typeof obj.gcashNumber === 'string' && obj.gcashNumber.trim()
          ? obj.gcashNumber.trim().slice(0, 32)
          : defaultSettings.gcashNumber,
      gcashQrData: validateQrDataUri(obj.gcashQrData) ?? '',
      maribankName:
        typeof obj.maribankName === 'string' && obj.maribankName.trim()
          ? obj.maribankName.trim().slice(0, 80)
          : defaultSettings.maribankName,
      maribankNumber: rawMariNumber || legacyMaya || defaultSettings.maribankNumber,
      maribankQrData: validateQrDataUri(obj.maribankQrData) ?? '',
      updatedAt:
        typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
          ? obj.updatedAt
          : defaultSettings.updatedAt,
    },
  };
}

let verifiedOwnerEnvFingerprint: string | null = null;

function reconcileBookingsIntoCustomers(
  bookings: BookingRecord[],
  customers: CustomerRecord[],
): boolean {
  let dirty = false;

  for (const b of bookings) {
    if (!b.isWalkIn && !b.normalizedPhone && b.phone) {
      const d = normalizePHMobile(b.phone);
      if (d.length === 10) {
        b.normalizedPhone = d;
      }
    }
  }

  for (const c of customers) {
    if (!c.normalizedPhone && c.phone) {
      const d = normalizePHMobile(c.phone);
      if (d.length === 10) {
        c.normalizedPhone = d;
        dirty = true;
      }
    }
  }

  // Ensure every online booking account is represented in the Customer Directory
  // so no unlisted or orphan test accounts can hide outside Admin monitoring.
  const directoryKeys = new Set<string>(
    customers
      .filter((c) => c.normalizedPhone && normalizeName(c.name))
      .map((c) => `${c.normalizedPhone}|${normalizeName(c.name)}`),
  );

  for (const b of bookings) {
    if (b.isWalkIn) continue;
    const trimmedName = String(b.playerName || '').trim().slice(0, 100);
    const digits = b.normalizedPhone || normalizePHMobile(b.phone || '');
    if (!trimmedName || digits.length !== 10 || !digits.startsWith('9')) continue;
    const key = `${digits}|${normalizeName(trimmedName)}`;
    if (directoryKeys.has(key)) continue;

    const matchingBookings = bookings.filter(
      (other) =>
        !other.isWalkIn &&
        (other.normalizedPhone || normalizePHMobile(other.phone || '')) === digits &&
        normalizeName(other.playerName) === normalizeName(trimmedName),
    );
    const earnedStamps = Math.min(
      10,
      matchingBookings.filter((other) => Boolean(other.stampAwarded)).length,
    );
    const emailFromBooking =
      matchingBookings.find((other) => typeof other.email === 'string' && other.email.trim())
        ?.email || '';
    const earliestCreated =
      matchingBookings
        .map((other) => other.createdAt)
        .filter(Boolean)
        .sort()[0] || new Date().toISOString();
    const latestUpdated =
      matchingBookings
        .map((other) => other.updatedAt || other.createdAt)
        .filter(Boolean)
        .sort()
        .slice(-1)[0] || earliestCreated;

    customers.unshift({
      id: `cus_${crypto.randomBytes(6).toString('hex')}`,
      name: trimmedName,
      phone: formatPHMobile(digits),
      normalizedPhone: digits,
      email: emailFromBooking,
      stamps: earnedStamps,
      totalRedeemed: 0,
      createdAt: earliestCreated,
      updatedAt: latestUpdated,
    });
    directoryKeys.add(key);
    dirty = true;
  }

  for (const c of customers) {
    if (typeof c.stamps !== 'number' || !Number.isFinite(c.stamps)) {
      c.stamps = 0;
      dirty = true;
    }
    const clamped = Math.max(0, Math.min(10, Math.floor(c.stamps)));
    if (clamped !== c.stamps) {
      c.stamps = clamped;
      dirty = true;
    }
    if (typeof c.totalRedeemed !== 'number' || !Number.isFinite(c.totalRedeemed)) {
      c.totalRedeemed = 0;
      dirty = true;
    }
    if (c.stamps >= 10 && !c.activeVoucherCode) {
      c.activeVoucherCode = `JRCC-GOLD-${Date.now().toString(36).slice(-4).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      c.activeVoucherCreatedAt = new Date().toISOString();
      dirty = true;
    }
  }

  return dirty;
}

function normalizeAdminsList(rawAdmins: unknown): {
  admins: AdminAccountRecord[];
  dirty: boolean;
} {
  let dirty = false;
  const admins: AdminAccountRecord[] =
    Array.isArray(rawAdmins) && rawAdmins.length > 0
      ? (rawAdmins as AdminAccountRecord[])
      : createInitialStore().admins;
  if (!Array.isArray(rawAdmins) || rawAdmins.length === 0) dirty = true;

  for (const a of admins) {
    if (typeof a.username === 'string') {
      const normUser = a.username.trim().toLowerCase().replace(/^@+/, '');
      if (normUser && normUser !== a.username) {
        a.username = normUser;
        dirty = true;
      }
    }
    if (typeof a.email === 'string') {
      const normEmail = a.email.trim().toLowerCase();
      if (normEmail && normEmail !== a.email) {
        a.email = normEmail;
        dirty = true;
      }
    }
  }

  // Keep owner account present and synced with explicit env vars
  let ownerAccount = admins.find((a) => a.id === 'owner') || admins.find((a) => a.role === 'owner');
  if (!ownerAccount) {
    const cred = hashPassword(OWNER_PASSWORD);
    ownerAccount = {
      id: 'owner',
      username: OWNER_USERNAME,
      email: OWNER_EMAIL,
      name: 'Club Owner',
      role: 'owner',
      passwordSalt: cred.salt,
      passwordHash: cred.hash,
      createdAt: new Date().toISOString(),
    };
    admins.unshift(ownerAccount);
    dirty = true;
  } else if (process.env.ADMIN_EMAIL || process.env.ADMIN_USERNAME || process.env.ADMIN_PASSWORD) {
    let changed = false;
    if (process.env.ADMIN_EMAIL && ownerAccount.email !== OWNER_EMAIL) {
      ownerAccount.email = OWNER_EMAIL;
      changed = true;
    }
    if (process.env.ADMIN_USERNAME && ownerAccount.username !== OWNER_USERNAME) {
      ownerAccount.username = OWNER_USERNAME;
      changed = true;
    }
    if (process.env.ADMIN_PASSWORD) {
      // Avoid running CPU-heavy scryptSync on every request when the owner password hash
      // and env secret have not changed since our last check on this warm instance.
      const fingerprint = crypto
        .createHash('sha256')
        .update(`${OWNER_PASSWORD}|${ownerAccount.passwordSalt}|${ownerAccount.passwordHash}`)
        .digest('hex');
      if (verifiedOwnerEnvFingerprint !== fingerprint) {
        if (!verifyPassword(OWNER_PASSWORD, ownerAccount.passwordSalt, ownerAccount.passwordHash)) {
          const cred = hashPassword(OWNER_PASSWORD);
          ownerAccount.passwordSalt = cred.salt;
          ownerAccount.passwordHash = cred.hash;
          changed = true;
        }
        verifiedOwnerEnvFingerprint = crypto
          .createHash('sha256')
          .update(`${OWNER_PASSWORD}|${ownerAccount.passwordSalt}|${ownerAccount.passwordHash}`)
          .digest('hex');
      }
    }
    if (changed) dirty = true;
  }

  return { admins, dirty };
}

function normalizeStore(
  raw: Partial<StoreData> | null | undefined,
  options?: { skipSettings?: boolean },
): {
  data: StoreData;
  dirtyKeys: StoreDomainKey[];
} {
  const dirty = new Set<StoreDomainKey>();
  const initial = createInitialStore();
  const parsed: StoreData = {
    settings: initial.settings,
    courts: Array.isArray(raw?.courts) && raw.courts.length > 0 ? raw.courts : initial.courts,
    blockedSlots: Array.isArray(raw?.blockedSlots) ? raw.blockedSlots : [],
    bookings: Array.isArray(raw?.bookings) ? raw.bookings : [],
    admins: initial.admins,
    customers: Array.isArray(raw?.customers) ? raw.customers : [],
    promoClaims: Array.isArray(raw?.promoClaims) ? raw.promoClaims : [],
  };

  if (!Array.isArray(raw?.courts) || raw.courts.length === 0) dirty.add('courts');
  if (!Array.isArray(raw?.blockedSlots)) dirty.add('blockedSlots');
  if (!Array.isArray(raw?.bookings)) dirty.add('bookings');
  if (!Array.isArray(raw?.customers)) dirty.add('customers');
  if (!Array.isArray(raw?.promoClaims)) dirty.add('promoClaims');

  if (!options?.skipSettings) {
    const normSettings = normalizeSettings(raw?.settings);
    parsed.settings = normSettings.settings;
    if (normSettings.migrated) dirty.add('settings');
  }

  for (const b of parsed.bookings) {
    if (!b.isWalkIn && !b.normalizedPhone && b.phone) {
      const d = normalizePHMobile(b.phone);
      if (d.length === 10) {
        b.normalizedPhone = d;
        dirty.add('bookings');
      }
    }
  }

  if (reconcileBookingsIntoCustomers(parsed.bookings, parsed.customers)) {
    dirty.add('customers');
  }

  const normAdmins = normalizeAdminsList(raw?.admins);
  parsed.admins = normAdmins.admins;
  if (normAdmins.dirty) dirty.add('admins');

  return { data: parsed, dirtyKeys: Array.from(dirty) };
}

// ---------- Upstash Redis Client & Key Layout ----------

const KEY_PREFIX =
  (process.env.REDIS_KEY_PREFIX || 'courtside').trim().replace(/[^a-zA-Z0-9_-]/g, '') || 'courtside';

const REDIS_KEYS: Record<StoreDomainKey, string> = {
  settings: `${KEY_PREFIX}:v1:settings`,
  courts: `${KEY_PREFIX}:v1:courts`,
  blockedSlots: `${KEY_PREFIX}:v1:blockedSlots`,
  bookings: `${KEY_PREFIX}:v1:bookings`,
  admins: `${KEY_PREFIX}:v1:admins`,
  customers: `${KEY_PREFIX}:v1:customers`,
  promoClaims: `${KEY_PREFIX}:v1:promoClaims`,
};

const QR_REDIS_KEYS = {
  gcash: `${KEY_PREFIX}:v1:qr:gcash`,
  maribank: `${KEY_PREFIX}:v1:qr:maribank`,
} as const;

const VERSION_REDIS_KEY = `${KEY_PREFIX}:v1:version`;

function receiptRedisKey(bookingId: string): string {
  return `${KEY_PREFIX}:v1:receipt:${bookingId}`;
}

function tokenHash(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function sessionRedisKey(token: string): string {
  return `${KEY_PREFIX}:v1:session:${tokenHash(token)}`;
}

function rateLimitRedisKey(ip: string): string {
  return `${KEY_PREFIX}:v1:ratelimit:${tokenHash(ip || 'unknown').slice(0, 24)}`;
}

function cleanEnvValue(raw: string | undefined): string {
  const trimmed = String(raw || '').trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function resolveRedisCredentials(
  env: NodeJS.ProcessEnv,
): { url: string; token: string } | null {
  const directPairs: Array<[string, string]> = [
    ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'],
    ['KV_REST_API_URL', 'KV_REST_API_TOKEN'],
    ['REDIS_REST_API_URL', 'REDIS_REST_API_TOKEN'],
  ];

  for (const [urlKey, tokenKey] of directPairs) {
    const url = cleanEnvValue(env[urlKey]).replace(/\/+$/, '');
    const token = cleanEnvValue(env[tokenKey]);
    if (url && token && /^https?:\/\//i.test(url)) {
      return { url, token };
    }
  }

  // Auto-discover custom-prefixed Vercel Storage Marketplace Upstash Redis variables
  // (e.g. STORAGE_KV_REST_API_URL / UPSTASH_KV_REST_API_URL / COURTSIDE_UPSTASH_REDIS_REST_URL)
  const suffixPairs: Array<[RegExp, string]> = [
    [/^(.+)_UPSTASH_REDIS_REST_URL$/, '_UPSTASH_REDIS_REST_TOKEN'],
    [/^(.+)_KV_REST_API_URL$/, '_KV_REST_API_TOKEN'],
    [/^(.+)_REDIS_REST_URL$/, '_REDIS_REST_TOKEN'],
    [/^(.+)_REST_API_URL$/, '_REST_API_TOKEN'],
  ];

  const envKeys = Object.keys(env).sort();
  for (const [urlPattern, tokenSuffix] of suffixPairs) {
    for (const key of envKeys) {
      const match = urlPattern.exec(key);
      if (!match) continue;
      const prefix = match[1];
      const tokenKey = `${prefix}${tokenSuffix}`;
      if (tokenKey.includes('READ_ONLY')) continue;
      const url = cleanEnvValue(env[key]).replace(/\/+$/, '');
      const token = cleanEnvValue(env[tokenKey]);
      if (url && token && /^https?:\/\//i.test(url)) {
        return { url, token };
      }
    }
  }

  return null;
}

const resolvedRedis = resolveRedisCredentials(process.env);

const redisClient: Redis | null = resolvedRedis
  ? new Redis({
      url: resolvedRedis.url,
      token: resolvedRedis.token,
    })
  : null;

export function getStorageMode(): 'upstash-redis' | 'vercel-ephemeral-tmp' | 'local-file' {
  if (redisClient) return 'upstash-redis';
  return IS_VERCEL ? 'vercel-ephemeral-tmp' : 'local-file';
}

// ---------- Local JSON File Fallback ----------

let localSyncVersion = 1;
const localSessions = new Map<string, SessionInfo>();
const localLoginAttempts = new Map<string, { count: number; resetAt: number }>();

function pruneLocalMaps(): void {
  const now = Date.now();
  for (const [tok, info] of localSessions.entries()) {
    if (info.expiresAt < now) localSessions.delete(tok);
  }
  for (const [key, entry] of localLoginAttempts.entries()) {
    if (entry.resetAt < now) localLoginAttempts.delete(key);
  }
}

function readLocalFileStore(): StoreData {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    const initial = createInitialStore();
    writeLocalFileStore(initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    const { data, dirtyKeys } = normalizeStore(parsed);
    if (dirtyKeys.length > 0) {
      writeLocalFileStore(data);
    }
    return data;
  } catch {
    const fresh = createInitialStore();
    writeLocalFileStore(fresh);
    return fresh;
  }
}

function writeLocalFileStore(data: StoreData): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpFile = `${DATA_FILE}.${process.pid}.${Date.now()}.${crypto.randomBytes(3).toString('hex')}.tmp`;
  try {
    fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmpFile, DATA_FILE);
    localSyncVersion += 1;
  } catch (err) {
    try {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    } catch {}
    throw err;
  }
}

// ---------- Unified Async Store Operations ----------

async function persistRedisKeys(
  data: Partial<StoreData>,
  dirtyKeys: StoreDomainKey[],
  receiptWrites?: Record<string, string>,
): Promise<void> {
  if (!redisClient) return;
  const pipe = redisClient.pipeline();
  let ops = 0;
  let shouldWriteSettingsQr = false;

  for (const key of dirtyKeys) {
    if (key === 'bookings') {
      if (!data.bookings) continue;
      // Keep the bookings index lightweight in Redis; screenshots live under courtside:v1:receipt:<id>
      const compactBookings = data.bookings.map((b) => ({
        ...b,
        hasReceipt: Boolean(b.hasReceipt || b.receiptData),
        receiptData: '',
      }));
      pipe.set(REDIS_KEYS.bookings, compactBookings);
      ops += 1;
    } else if (key === 'settings') {
      if (!data.settings) continue;
      // Keep settings JSON lightweight (<1KB); store GCash & MariBank QR photos in dedicated Redis keys
      const compactSettings: SettingsRecord = {
        ...data.settings,
        gcashQrData: '',
        hasGcashQr: Boolean(data.settings.gcashQrData),
        maribankQrData: '',
        hasMaribankQr: Boolean(data.settings.maribankQrData),
      };
      pipe.set(REDIS_KEYS.settings, compactSettings);
      shouldWriteSettingsQr = true;
      ops += 1;
    } else {
      const value = data[key];
      if (value === undefined) continue;
      pipe.set(REDIS_KEYS[key], value);
      ops += 1;
    }
  }

  const parallelWrites: Promise<unknown>[] = [];

  if (shouldWriteSettingsQr && data.settings) {
    // Write each QR image in its own lightweight HTTP request in parallel so two QR photos never exceed REST size limits
    parallelWrites.push(
      data.settings.gcashQrData
        ? redisClient.set(QR_REDIS_KEYS.gcash, data.settings.gcashQrData)
        : redisClient.del(QR_REDIS_KEYS.gcash),
    );
    parallelWrites.push(
      data.settings.maribankQrData
        ? redisClient.set(QR_REDIS_KEYS.maribank, data.settings.maribankQrData)
        : redisClient.del(QR_REDIS_KEYS.maribank),
    );
  }

  if (receiptWrites) {
    for (const [bookingId, receiptData] of Object.entries(receiptWrites)) {
      if (receiptData) {
        parallelWrites.push(redisClient.set(receiptRedisKey(bookingId), receiptData));
        ops += 1;
      }
    }
  }

  if (ops > 0) {
    pipe.incr(VERSION_REDIS_KEY);
    parallelWrites.push(pipe.exec());
  }

  if (parallelWrites.length > 0) {
    await Promise.all(parallelWrites);
  }
}

function parseVersionValue(raw: number | string | null | undefined): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export async function getSyncVersion(): Promise<number> {
  if (!redisClient) {
    return localSyncVersion;
  }
  const raw = await redisClient.get<number | string>(VERSION_REDIS_KEY);
  return parseVersionValue(raw);
}

export async function getBookingReceipt(bookingId: string): Promise<string | null> {
  if (!bookingId) return null;
  if (!redisClient) {
    const store = readLocalFileStore();
    const found = store.bookings.find((b) => b.id === bookingId);
    return found?.receiptData || null;
  }
  const raw = await redisClient.get<string>(receiptRedisKey(bookingId));
  return typeof raw === 'string' && raw.length > 0 ? raw : null;
}

export async function loadBookingReceiptFast(
  bookingId: string,
): Promise<{ found: boolean; receiptData: string }> {
  if (!bookingId) return { found: false, receiptData: '' };
  if (!redisClient) {
    const store = readLocalFileStore();
    const found = store.bookings.find((b) => b.id === bookingId);
    if (!found) return { found: false, receiptData: '' };
    return { found: true, receiptData: found.receiptData || '' };
  }
  const [rawBookings, rawReceipt] = await redisClient.mget<
    [BookingRecord[] | null, string | null]
  >(REDIS_KEYS.bookings, receiptRedisKey(bookingId));
  const bookings = Array.isArray(rawBookings) ? rawBookings : [];
  const booking = bookings.find((b) => b.id === bookingId);
  if (!booking) return { found: false, receiptData: '' };
  const receiptData =
    (typeof rawReceipt === 'string' && rawReceipt.length > 0 ? rawReceipt : '') ||
    booking.receiptData ||
    '';
  return { found: true, receiptData };
}

export async function loadPaymentQrCodes(): Promise<{
  gcashQrData: string;
  maribankQrData: string;
  updatedAt: string;
}> {
  if (!redisClient) {
    const store = readLocalFileStore();
    return {
      gcashQrData: store.settings.gcashQrData || '',
      maribankQrData: store.settings.maribankQrData || '',
      updatedAt: store.settings.updatedAt || '',
    };
  }
  const [rawSettings, gcashQr, maribankQr] = await redisClient.mget<
    [SettingsRecord | null, string | null, string | null]
  >(REDIS_KEYS.settings, QR_REDIS_KEYS.gcash, QR_REDIS_KEYS.maribank);

  const { merged } = mergeHydratedSettings(rawSettings, gcashQr, maribankQr);
  return {
    gcashQrData: merged?.gcashQrData || '',
    maribankQrData: merged?.maribankQrData || '',
    updatedAt: merged?.updatedAt || rawSettings?.updatedAt || '',
  };
}

export async function loadAdminAuthContext(
  token: string,
): Promise<{ session: SessionInfo | null; admins: AdminAccountRecord[] }> {
  if (!redisClient) {
    pruneLocalMaps();
    const info = localSessions.get(token) || null;
    if (info && info.expiresAt < Date.now()) {
      localSessions.delete(token);
      return { session: null, admins: readLocalFileStore().admins };
    }
    return { session: info, admins: readLocalFileStore().admins };
  }

  const [rawSession, rawAdmins] = await redisClient.mget<
    [SessionInfo | null, AdminAccountRecord[] | null]
  >(sessionRedisKey(token), REDIS_KEYS.admins);

  const { admins, dirty } = normalizeAdminsList(rawAdmins);
  if (dirty) {
    await persistRedisKeys({ admins }, ['admins']);
  }

  if (!rawSession || typeof rawSession.expiresAt !== 'number' || rawSession.expiresAt < Date.now()) {
    if (rawSession) {
      await redisClient.del(sessionRedisKey(token));
    }
    return { session: null, admins };
  }

  return { session: rawSession, admins };
}

export async function deleteBookingReceipts(bookingIds: string[]): Promise<void> {
  if (!redisClient || bookingIds.length === 0) return;
  const CHUNK_SIZE = 50;
  for (let i = 0; i < bookingIds.length; i += CHUNK_SIZE) {
    const keys = bookingIds.slice(i, i + CHUNK_SIZE).map((id) => receiptRedisKey(id));
    if (keys.length > 0) {
      await redisClient.del(...keys);
    }
  }
}

async function hydrateReceiptsFromRedis(bookings: BookingRecord[]): Promise<void> {
  if (!redisClient) return;
  const targets = bookings.filter((b) => !b.receiptData && (b.hasReceipt || !b.isWalkIn));
  if (targets.length === 0) return;

  const CHUNK_SIZE = 20;
  for (let i = 0; i < targets.length; i += CHUNK_SIZE) {
    const chunk = targets.slice(i, i + CHUNK_SIZE);
    const keys = chunk.map((b) => receiptRedisKey(b.id));
    const values = await redisClient.mget<(string | null)[]>(...keys);
    chunk.forEach((b, idx) => {
      const val = values[idx];
      if (typeof val === 'string' && val.length > 0) {
        b.receiptData = val;
        b.hasReceipt = true;
      }
    });
  }
}

function mergeHydratedSettings(
  rawSettings: SettingsRecord | null,
  gcashQr: string | null,
  maribankQr: string | null,
): { merged: SettingsRecord | undefined; needsQrMigration: boolean } {
  if (!rawSettings) {
    if (!gcashQr && !maribankQr) {
      return { merged: undefined, needsQrMigration: false };
    }
    return {
      merged: {
        ...createInitialStore().settings,
        gcashQrData: typeof gcashQr === 'string' ? gcashQr : '',
        maribankQrData: typeof maribankQr === 'string' ? maribankQr : '',
      },
      needsQrMigration: false,
    };
  }
  const inlineGcash = typeof rawSettings.gcashQrData === 'string' ? rawSettings.gcashQrData : '';
  const inlineMaribank =
    typeof rawSettings.maribankQrData === 'string' ? rawSettings.maribankQrData : '';
  const resolvedGcash = typeof gcashQr === 'string' && gcashQr.length > 0 ? gcashQr : inlineGcash;
  const resolvedMaribank =
    typeof maribankQr === 'string' && maribankQr.length > 0 ? maribankQr : inlineMaribank;
  const needsQrMigration = Boolean(inlineGcash || inlineMaribank);

  return {
    merged: {
      ...rawSettings,
      gcashQrData: resolvedGcash,
      maribankQrData: resolvedMaribank,
    },
    needsQrMigration,
  };
}

export async function loadAdminsOnly(): Promise<AdminAccountRecord[]> {
  if (!redisClient) {
    return readLocalFileStore().admins;
  }
  const rawAdmins = await redisClient.get<AdminAccountRecord[] | null>(REDIS_KEYS.admins);
  const { admins, dirty } = normalizeAdminsList(rawAdmins);
  if (dirty) {
    await persistRedisKeys({ admins }, ['admins']);
  }
  return admins;
}

export async function loadCustomerPortalStore(): Promise<
  Pick<StoreData, 'bookings' | 'customers' | 'promoClaims'>
> {
  if (!redisClient) {
    const data = readLocalFileStore();
    return {
      bookings: data.bookings,
      customers: data.customers,
      promoClaims: data.promoClaims,
    };
  }

  const [rawBookings, rawCustomers, rawPromoClaims] = await redisClient.mget<
    [BookingRecord[] | null, CustomerRecord[] | null, PromoVoucherClaimRecord[] | null]
  >(REDIS_KEYS.bookings, REDIS_KEYS.customers, REDIS_KEYS.promoClaims);

  const dirtyKeys: StoreDomainKey[] = [];
  const bookings = Array.isArray(rawBookings) ? rawBookings : [];
  const customers = Array.isArray(rawCustomers) ? rawCustomers : [];
  const promoClaims = Array.isArray(rawPromoClaims) ? rawPromoClaims : [];
  if (!Array.isArray(rawBookings)) dirtyKeys.push('bookings');
  if (!Array.isArray(rawCustomers)) dirtyKeys.push('customers');
  if (!Array.isArray(rawPromoClaims)) dirtyKeys.push('promoClaims');

  for (const b of bookings) {
    if (!b.isWalkIn && !b.normalizedPhone && b.phone) {
      const d = normalizePHMobile(b.phone);
      if (d.length === 10) {
        b.normalizedPhone = d;
        if (!dirtyKeys.includes('bookings')) dirtyKeys.push('bookings');
      }
    }
  }

  if (reconcileBookingsIntoCustomers(bookings, customers) && !dirtyKeys.includes('customers')) {
    dirtyKeys.push('customers');
  }

  if (dirtyKeys.length > 0) {
    await persistRedisKeys({ bookings, customers, promoClaims }, dirtyKeys);
  }

  return { bookings, customers, promoClaims };
}

export async function loadStore(options?: {
  includeReceipts?: boolean;
  includeQr?: boolean;
}): Promise<StoreData> {
  if (!redisClient) {
    return readLocalFileStore();
  }

  const includeQr = options?.includeQr !== false;

  if (!includeQr) {
    const [courts, blockedSlots, bookings, admins, customers, promoClaims] = await redisClient.mget<
      [
        CourtRecord[] | null,
        BlockedSlotRecord[] | null,
        BookingRecord[] | null,
        AdminAccountRecord[] | null,
        CustomerRecord[] | null,
        PromoVoucherClaimRecord[] | null,
      ]
    >(
      REDIS_KEYS.courts,
      REDIS_KEYS.blockedSlots,
      REDIS_KEYS.bookings,
      REDIS_KEYS.admins,
      REDIS_KEYS.customers,
      REDIS_KEYS.promoClaims,
    );

    const { data, dirtyKeys } = normalizeStore(
      {
        courts: courts ?? undefined,
        blockedSlots: blockedSlots ?? undefined,
        bookings: bookings ?? undefined,
        admins: admins ?? undefined,
        customers: customers ?? undefined,
        promoClaims: promoClaims ?? undefined,
      },
      { skipSettings: true },
    );

    // Migrate any inline receipts that might have been stored directly inside bookings
    const migratedReceipts: Record<string, string> = {};
    for (const b of data.bookings) {
      if (b.receiptData) {
        migratedReceipts[b.id] = b.receiptData;
        b.hasReceipt = true;
        if (!dirtyKeys.includes('bookings')) dirtyKeys.push('bookings');
      }
    }

    const safeDirtyKeys = dirtyKeys.filter((k) => k !== 'settings');
    if (safeDirtyKeys.length > 0 || Object.keys(migratedReceipts).length > 0) {
      await persistRedisKeys(data, safeDirtyKeys, migratedReceipts);
    }

    if (options?.includeReceipts) {
      await hydrateReceiptsFromRedis(data.bookings);
    }

    return data;
  }

  const [
    settings,
    courts,
    blockedSlots,
    bookings,
    admins,
    customers,
    promoClaims,
    gcashQr,
    maribankQr,
  ] = await redisClient.mget<
    [
      SettingsRecord | null,
      CourtRecord[] | null,
      BlockedSlotRecord[] | null,
      BookingRecord[] | null,
      AdminAccountRecord[] | null,
      CustomerRecord[] | null,
      PromoVoucherClaimRecord[] | null,
      string | null,
      string | null,
    ]
  >(
    REDIS_KEYS.settings,
    REDIS_KEYS.courts,
    REDIS_KEYS.blockedSlots,
    REDIS_KEYS.bookings,
    REDIS_KEYS.admins,
    REDIS_KEYS.customers,
    REDIS_KEYS.promoClaims,
    QR_REDIS_KEYS.gcash,
    QR_REDIS_KEYS.maribank,
  );

  const { merged: mergedSettings, needsQrMigration } = mergeHydratedSettings(
    settings,
    gcashQr,
    maribankQr,
  );

  const { data, dirtyKeys } = normalizeStore({
    settings: mergedSettings,
    courts: courts ?? undefined,
    blockedSlots: blockedSlots ?? undefined,
    bookings: bookings ?? undefined,
    admins: admins ?? undefined,
    customers: customers ?? undefined,
    promoClaims: promoClaims ?? undefined,
  });

  if (needsQrMigration && !dirtyKeys.includes('settings')) {
    dirtyKeys.push('settings');
  }

  // Migrate any inline receipts that might have been stored directly inside bookings
  const migratedReceipts: Record<string, string> = {};
  for (const b of data.bookings) {
    if (b.receiptData) {
      migratedReceipts[b.id] = b.receiptData;
      b.hasReceipt = true;
      if (!dirtyKeys.includes('bookings')) dirtyKeys.push('bookings');
    }
  }

  if (dirtyKeys.length > 0 || Object.keys(migratedReceipts).length > 0) {
    await persistRedisKeys(data, dirtyKeys, migratedReceipts);
  }

  if (options?.includeReceipts) {
    await hydrateReceiptsFromRedis(data.bookings);
  }

  return data;
}

export async function loadPublicVenueStore(): Promise<
  Pick<StoreData, 'settings' | 'courts' | 'blockedSlots' | 'bookings'> & { version: number }
> {
  if (!redisClient) {
    const data = readLocalFileStore();
    return {
      settings: {
        ...data.settings,
        gcashQrData: '',
        hasGcashQr: Boolean(data.settings.gcashQrData),
        maribankQrData: '',
        hasMaribankQr: Boolean(data.settings.maribankQrData),
      },
      courts: data.courts,
      blockedSlots: data.blockedSlots,
      bookings: data.bookings,
      version: localSyncVersion,
    };
  }

  const [settings, courts, blockedSlots, bookings, rawVersion] = await redisClient.mget<
    [
      SettingsRecord | null,
      CourtRecord[] | null,
      BlockedSlotRecord[] | null,
      BookingRecord[] | null,
      number | string | null,
    ]
  >(
    REDIS_KEYS.settings,
    REDIS_KEYS.courts,
    REDIS_KEYS.blockedSlots,
    REDIS_KEYS.bookings,
    VERSION_REDIS_KEY,
  );

  if (!settings || !Array.isArray(courts) || courts.length === 0) {
    const full = await loadStore({ includeReceipts: false, includeQr: true });
    return {
      settings: {
        ...full.settings,
        gcashQrData: '',
        hasGcashQr: Boolean(full.settings.gcashQrData),
        maribankQrData: '',
        hasMaribankQr: Boolean(full.settings.maribankQrData),
      },
      courts: full.courts,
      blockedSlots: full.blockedSlots,
      bookings: full.bookings,
      version: parseVersionValue(rawVersion),
    };
  }

  const inlineGcash = typeof settings.gcashQrData === 'string' ? settings.gcashQrData : '';
  const inlineMaribank = typeof settings.maribankQrData === 'string' ? settings.maribankQrData : '';
  const normSettings = normalizeSettings(settings);

  if (normSettings.migrated || inlineGcash || inlineMaribank) {
    const compactSettings: SettingsRecord = {
      ...normSettings.settings,
      gcashQrData: '',
      hasGcashQr: Boolean(inlineGcash || settings.hasGcashQr),
      maribankQrData: '',
      hasMaribankQr: Boolean(inlineMaribank || settings.hasMaribankQr),
    };
    const migWrites: Promise<unknown>[] = [redisClient.set(REDIS_KEYS.settings, compactSettings)];
    if (inlineGcash) migWrites.push(redisClient.set(QR_REDIS_KEYS.gcash, inlineGcash));
    if (inlineMaribank) migWrites.push(redisClient.set(QR_REDIS_KEYS.maribank, inlineMaribank));
    await Promise.all(migWrites);
    return {
      settings: compactSettings,
      courts,
      blockedSlots: Array.isArray(blockedSlots) ? blockedSlots : [],
      bookings: Array.isArray(bookings) ? bookings : [],
      version: parseVersionValue(rawVersion),
    };
  }

  return {
    settings: {
      ...normSettings.settings,
      gcashQrData: '',
      hasGcashQr: settings.hasGcashQr,
      maribankQrData: '',
      hasMaribankQr: settings.hasMaribankQr,
    },
    courts,
    blockedSlots: Array.isArray(blockedSlots) ? blockedSlots : [],
    bookings: Array.isArray(bookings) ? bookings : [],
    version: parseVersionValue(rawVersion),
  };
}

export async function loadAdminOverviewStore(): Promise<{ data: StoreData; version: number }> {
  if (!redisClient) {
    const data = readLocalFileStore();
    return {
      data: {
        ...data,
        settings: {
          ...data.settings,
          gcashQrData: '',
          hasGcashQr: Boolean(data.settings.gcashQrData),
          maribankQrData: '',
          hasMaribankQr: Boolean(data.settings.maribankQrData),
        },
      },
      version: localSyncVersion,
    };
  }

  const [
    settings,
    courts,
    blockedSlots,
    bookings,
    admins,
    customers,
    promoClaims,
    rawVersion,
  ] = await redisClient.mget<
    [
      SettingsRecord | null,
      CourtRecord[] | null,
      BlockedSlotRecord[] | null,
      BookingRecord[] | null,
      AdminAccountRecord[] | null,
      CustomerRecord[] | null,
      PromoVoucherClaimRecord[] | null,
      number | string | null,
    ]
  >(
    REDIS_KEYS.settings,
    REDIS_KEYS.courts,
    REDIS_KEYS.blockedSlots,
    REDIS_KEYS.bookings,
    REDIS_KEYS.admins,
    REDIS_KEYS.customers,
    REDIS_KEYS.promoClaims,
    VERSION_REDIS_KEY,
  );

  const inlineGcash = typeof settings?.gcashQrData === 'string' ? settings.gcashQrData : '';
  const inlineMaribank = typeof settings?.maribankQrData === 'string' ? settings.maribankQrData : '';

  const { data, dirtyKeys } = normalizeStore({
    settings: settings ?? undefined,
    courts: courts ?? undefined,
    blockedSlots: blockedSlots ?? undefined,
    bookings: bookings ?? undefined,
    admins: admins ?? undefined,
    customers: customers ?? undefined,
    promoClaims: promoClaims ?? undefined,
  });

  const migratedReceipts: Record<string, string> = {};
  for (const b of data.bookings) {
    if (b.receiptData) {
      migratedReceipts[b.id] = b.receiptData;
      b.hasReceipt = true;
      if (!dirtyKeys.includes('bookings')) dirtyKeys.push('bookings');
    }
  }

  // Never clobber separate QR keys when persisting non-QR dirty keys; only migrate settings if legacy inline QR exists
  const safeDirtyKeys = dirtyKeys.filter(
    (k) => k !== 'settings' || Boolean(inlineGcash || inlineMaribank || !settings),
  );
  if (safeDirtyKeys.length > 0 || Object.keys(migratedReceipts).length > 0) {
    await persistRedisKeys(data, safeDirtyKeys, migratedReceipts);
  }

  data.settings = {
    ...data.settings,
    gcashQrData: '',
    hasGcashQr: inlineGcash ? true : settings?.hasGcashQr,
    maribankQrData: '',
    hasMaribankQr: inlineMaribank ? true : settings?.hasMaribankQr,
  };

  return { data, version: parseVersionValue(rawVersion) };
}

export async function saveDomainKeys(
  partial: Partial<StoreData>,
  dirtyKeys: StoreDomainKey[],
  receiptWrites?: Record<string, string>,
): Promise<void> {
  if (!redisClient) {
    const full = readLocalFileStore();
    for (const key of dirtyKeys) {
      if (partial[key] !== undefined) {
        (full as unknown as Record<string, unknown>)[key] = partial[key];
      }
    }
    writeLocalFileStore(full);
    return;
  }
  await persistRedisKeys(partial, dirtyKeys, receiptWrites);
}

export async function saveStore(
  data: StoreData,
  dirtyKeys?: StoreDomainKey[],
  receiptWrites?: Record<string, string>,
): Promise<void> {
  if (!redisClient) {
    writeLocalFileStore(data);
    return;
  }

  const keysToWrite: StoreDomainKey[] =
    dirtyKeys && dirtyKeys.length > 0
      ? dirtyKeys
      : ['settings', 'courts', 'blockedSlots', 'bookings', 'admins', 'customers', 'promoClaims'];

  await persistRedisKeys(data, keysToWrite, receiptWrites);
}

// ---------- Serverless-Safe Admin Sessions & Login Rate Limit ----------

export async function saveAdminSession(token: string, info: SessionInfo): Promise<void> {
  if (!redisClient) {
    pruneLocalMaps();
    localSessions.set(token, info);
    return;
  }
  await redisClient.set(sessionRedisKey(token), info, { ex: SESSION_TTL_SEC });
}

export async function getAdminSession(token: string): Promise<SessionInfo | null> {
  if (!redisClient) {
    pruneLocalMaps();
    const info = localSessions.get(token);
    if (!info) return null;
    if (info.expiresAt < Date.now()) {
      localSessions.delete(token);
      return null;
    }
    return info;
  }
  const info = await redisClient.get<SessionInfo>(sessionRedisKey(token));
  if (!info || typeof info.expiresAt !== 'number' || info.expiresAt < Date.now()) {
    if (info) await redisClient.del(sessionRedisKey(token));
    return null;
  }
  return info;
}

export async function deleteAdminSession(token: string): Promise<void> {
  if (!redisClient) {
    localSessions.delete(token);
    return;
  }
  await redisClient.del(sessionRedisKey(token));
}

export function clearLocalSessionsForAdmin(adminId: string): void {
  for (const [tok, s] of localSessions.entries()) {
    if (s.adminId === adminId) localSessions.delete(tok);
  }
}

export async function isLoginRateLimited(clientIp: string): Promise<boolean> {
  if (!redisClient) {
    pruneLocalMaps();
    const entry = localLoginAttempts.get(clientIp);
    return Boolean(entry && entry.count >= MAX_LOGIN_ATTEMPTS && entry.resetAt > Date.now());
  }
  const count = await redisClient.get<number>(rateLimitRedisKey(clientIp));
  return typeof count === 'number' && count >= MAX_LOGIN_ATTEMPTS;
}

export async function recordFailedLogin(clientIp: string): Promise<void> {
  if (!redisClient) {
    pruneLocalMaps();
    const now = Date.now();
    const prev = localLoginAttempts.get(clientIp);
    localLoginAttempts.set(clientIp, {
      count: prev && prev.resetAt > now ? prev.count + 1 : 1,
      resetAt: prev && prev.resetAt > now ? prev.resetAt : now + LOGIN_WINDOW_MS,
    });
    return;
  }
  const key = rateLimitRedisKey(clientIp);
  const nextCount = await redisClient.incr(key);
  if (nextCount === 1) {
    await redisClient.expire(key, LOGIN_WINDOW_SEC);
  }
}

export async function clearLoginRateLimit(clientIp: string): Promise<void> {
  if (!redisClient) {
    localLoginAttempts.delete(clientIp);
    return;
  }
  await redisClient.del(rateLimitRedisKey(clientIp));
}
