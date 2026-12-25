import type {
  AdminUser,
  BlockedSlot,
  Booking,
  BookingSlot,
  Court,
  CustomerRecord,
  CustomerStampSummary,
  PromoVoucherClaim,
  Settings,
  SlotAvailability,
  StorageMode,
} from '../types';

import { normalizePHMobile } from './validation';

const CUSTOMER_PROFILE_KEY = 'jrcc_customer_profile';
const LEGACY_ADMIN_TOKEN_KEY = 'jrcc_admin_token';
const SYNC_CHANNEL_NAME = 'courtside_sync_v1';

// Keep optional Bearer token in JS module memory only; persistent refresh sessions use the server HttpOnly cookie.
let inMemoryAdminToken: string | null = null;

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export function getSavedAdminToken(): string | null {
  try {
    sessionStorage.removeItem(LEGACY_ADMIN_TOKEN_KEY);
  } catch {}
  return inMemoryAdminToken;
}

export function setSavedAdminToken(token: string | null): void {
  inMemoryAdminToken = token;
  try {
    sessionStorage.removeItem(LEGACY_ADMIN_TOKEN_KEY);
  } catch {}
}

export function getSavedCustomerProfile(): { name: string; phone: string; email: string } | null {
  try {
    const raw = localStorage.getItem(CUSTOMER_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.name === 'string' && typeof parsed.phone === 'string') {
      const normalized = normalizePHMobile(parsed.phone);
      if (parsed.name.trim() && normalized.length === 10 && normalized.startsWith('9')) {
        return {
          name: parsed.name.trim(),
          phone: normalized,
          email: typeof parsed.email === 'string' ? parsed.email.trim() : '',
        };
      }
    }
  } catch {}
  return null;
}

export function saveCustomerProfile(profile: { name: string; phone: string; email: string } | null): void {
  try {
    if (profile) localStorage.setItem(CUSTOMER_PROFILE_KEY, JSON.stringify(profile));
    else localStorage.removeItem(CUSTOMER_PROFILE_KEY);
  } catch {}
}

// ---------- Cross-Tab Instant Signalling ----------
let sharedBroadcastChannel: BroadcastChannel | null = null;

function getBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
  if (!sharedBroadcastChannel) {
    try {
      sharedBroadcastChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
    } catch {
      return null;
    }
  }
  return sharedBroadcastChannel;
}

export function broadcastCourtsideSync(): void {
  try {
    const channel = getBroadcastChannel();
    channel?.postMessage({ type: 'sync', ts: Date.now() });
  } catch {}
}

export function subscribeCourtsideSync(onSignal: () => void): () => void {
  const channel = getBroadcastChannel();
  if (!channel) return () => {};
  const handler = (event: MessageEvent) => {
    if (event.data && event.data.type === 'sync') {
      onSignal();
    }
  };
  channel.addEventListener('message', handler);
  return () => {
    channel.removeEventListener('message', handler);
  };
}

async function apiFetch<T>(url: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'CourtsideSPA',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  let res: Response;
  try {
    res = await fetch(url, {
      ...options,
      credentials: 'include',
      cache: 'no-store',
      headers,
    });
  } catch {
    throw new ApiError('Unable to reach server. Check your internet connection and try again.', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 413) {
      throw new ApiError('Upload is too large. Please try a smaller screenshot.', 413);
    }
    throw new ApiError(data?.error || 'Request failed. Please try again.', res.status);
  }
  return data as T;
}

// ---------- Lightweight Sync Version Signal ----------
export function fetchSyncVersionApi() {
  return apiFetch<{ version: number; storage: StorageMode }>('/api/sync');
}

// ---------- Public Venue ----------
export function fetchPublicVenue(date: string, today: string) {
  return apiFetch<{
    courts: Court[];
    settings: Settings;
    blockedSlots: BlockedSlot[];
    locks: SlotAvailability[];
    version: number;
  }>(`/api/venue?date=${encodeURIComponent(date)}&today=${encodeURIComponent(today)}`);
}

export function fetchPaymentQrApi() {
  return apiFetch<{
    gcashQrData: string;
    maribankQrData: string;
    updatedAt: string;
  }>('/api/venue/qr');
}

// ---------- Customer Bookings (Name + Phone, optional Email, no password) ----------
export function submitCustomerBookingApi(payload: {
  playerName: string;
  phone: string;
  email: string;
  notes: string;
  date: string;
  slots: BookingSlot[];
  paymentMethod: string;
  receiptData: string;
}) {
  return apiFetch<{ booking: Booking }>('/api/bookings', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function lookupCustomerBookingsApi(name: string, phone: string) {
  return apiFetch<{
    registered: boolean;
    bookings: Booking[];
    stampSummary: CustomerStampSummary | null;
    customerProfile?: { name: string; phone: string; email: string } | null;
  }>('/api/customer/bookings', {
    method: 'POST',
    body: JSON.stringify({ name, phone }),
  });
}

export function registerCustomerApi(name: string, phone: string, email = '') {
  return apiFetch<{
    registered: true;
    bookings: Booking[];
    stampSummary: CustomerStampSummary;
    customerProfile: { name: string; phone: string; email: string };
  }>('/api/customer/register', {
    method: 'POST',
    body: JSON.stringify({ name, phone, email }),
  });
}

export function passVoucherToAdminApi(payload: { name: string; phone: string; code: string }) {
  return apiFetch<{ claim: PromoVoucherClaim; stampSummary: CustomerStampSummary }>(
    '/api/customer/vouchers/pass',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

// ---------- Admin Auth ----------
export function adminLoginApi(identifier: string, password: string) {
  return apiFetch<{ token: string; admin: AdminUser }>('/api/admin/login', {
    method: 'POST',
    body: JSON.stringify({ identifier, password }),
  });
}

export function adminLogoutApi(token?: string | null) {
  return apiFetch<{ ok: boolean }>('/api/admin/logout', { method: 'POST' }, token);
}

export function fetchAdminMeApi(token?: string | null) {
  return apiFetch<{ admin: AdminUser; storage?: StorageMode }>('/api/admin/me', {}, token);
}

// ---------- Protected Admin Routes ----------
export function fetchAdminOverviewApi(token?: string | null) {
  return apiFetch<{
    courts: Court[];
    settings: Settings;
    blockedSlots: BlockedSlot[];
    bookings: Booking[];
    admins: AdminUser[];
    customers: CustomerRecord[];
    promoClaims: PromoVoucherClaim[];
    version: number;
    storage: StorageMode;
  }>('/api/admin/overview', {}, token);
}

export function fetchBookingReceiptApi(bookingId: string, token?: string | null) {
  return apiFetch<{ receiptData: string }>(
    `/api/admin/bookings/${encodeURIComponent(bookingId)}/receipt`,
    {},
    token,
  );
}

export function updateBookingStatusApi(
  token: string | null | undefined,
  bookingId: string,
  status: 'Confirmed' | 'Cancelled' | 'Verifying',
) {
  return apiFetch<{ booking: Booking; stampAwarded?: boolean }>(
    `/api/admin/bookings/${encodeURIComponent(bookingId)}/status`,
    { method: 'POST', body: JSON.stringify({ status }) },
    token,
  );
}

export function updateBookingApi(
  token: string | null | undefined,
  bookingId: string,
  payload: {
    playerName?: string;
    phone?: string;
    email?: string;
    notes?: string;
    date?: string;
    slots?: Array<{ courtId: string; hour: number }>;
    paymentMethod?: string;
  },
) {
  return apiFetch<{ booking: Booking }>(
    `/api/admin/bookings/${encodeURIComponent(bookingId)}`,
    { method: 'PATCH', body: JSON.stringify(payload) },
    token,
  );
}

export function createWalkInApi(
  token: string | null | undefined,
  payload: {
    playerName: string;
    phone?: string;
    notes?: string;
    date: string;
    slots: Array<{ courtId: string; hour: number }>;
    method: string;
  },
) {
  return apiFetch<{ booking: Booking; stampAwarded?: boolean; customerStamps?: number | null }>(
    '/api/admin/walkin',
    { method: 'POST', body: JSON.stringify(payload) },
    token,
  );
}

export function saveSettingsApi(token: string | null | undefined, settings: Settings) {
  return apiFetch<{ settings: Settings }>(
    '/api/admin/settings',
    { method: 'PUT', body: JSON.stringify(settings) },
    token,
  );
}

export function addCourtApi(token: string | null | undefined) {
  return apiFetch<{ court: Court }>('/api/admin/courts', { method: 'POST' }, token);
}

export function updateCourtApi(
  token: string | null | undefined,
  courtId: string,
  patch: Partial<Pick<Court, 'name' | 'type' | 'rate' | 'active'>>,
) {
  return apiFetch<{ court: Court }>(
    `/api/admin/courts/${encodeURIComponent(courtId)}`,
    { method: 'PATCH', body: JSON.stringify(patch) },
    token,
  );
}

export function removeCourtApi(token: string | null | undefined, courtId: string) {
  return apiFetch<{ ok: boolean }>(
    `/api/admin/courts/${encodeURIComponent(courtId)}`,
    { method: 'DELETE' },
    token,
  );
}

export function addBlockApi(
  token: string | null | undefined,
  payload: { date: string; courtId: string; hour: number; reason: string },
) {
  return apiFetch<{ block: BlockedSlot }>(
    '/api/admin/blocks',
    { method: 'POST', body: JSON.stringify(payload) },
    token,
  );
}

export function addBlocksBatchApi(
  token: string | null | undefined,
  payload: { date: string; courtId: string; hours: number[]; reason: string },
) {
  return apiFetch<{ blocks: BlockedSlot[]; skippedCount: number }>(
    '/api/admin/blocks/batch',
    { method: 'POST', body: JSON.stringify(payload) },
    token,
  );
}

export function removeBlockApi(token: string | null | undefined, blockId: string) {
  return apiFetch<{ ok: boolean }>(
    `/api/admin/blocks/${encodeURIComponent(blockId)}`,
    { method: 'DELETE' },
    token,
  );
}

export function removeBlocksBatchApi(token: string | null | undefined, ids: string[]) {
  return apiFetch<{ ok: boolean; removedCount: number }>(
    '/api/admin/blocks/remove-batch',
    { method: 'POST', body: JSON.stringify({ ids }) },
    token,
  );
}

export function addAdminApi(
  token: string | null | undefined,
  payload: { username: string; email: string; name: string; password: string; role: 'owner' | 'staff' },
) {
  return apiFetch<{ admin: AdminUser }>(
    '/api/admin/admins',
    { method: 'POST', body: JSON.stringify(payload) },
    token,
  );
}

export function removeAdminApi(token: string | null | undefined, adminId: string) {
  return apiFetch<{ ok: boolean }>(
    `/api/admin/admins/${encodeURIComponent(adminId)}`,
    { method: 'DELETE' },
    token,
  );
}

export function updateAdminCredentialsApi(
  token: string | null | undefined,
  payload: { currentPassword: string; newPassword?: string; username?: string; email?: string },
) {
  return apiFetch<{ admin: AdminUser }>(
    '/api/admin/password',
    { method: 'PATCH', body: JSON.stringify(payload) },
    token,
  );
}

export function addCustomerApi(
  token: string | null | undefined,
  payload: { name: string; phone: string; email: string },
) {
  return apiFetch<{ customer: CustomerRecord }>(
    '/api/admin/customers',
    { method: 'POST', body: JSON.stringify(payload) },
    token,
  );
}

export function removeCustomerApi(token: string | null | undefined, customerId: string) {
  return apiFetch<{ ok: boolean; deletedBookingsCount?: number }>(
    `/api/admin/customers/${encodeURIComponent(customerId)}`,
    { method: 'DELETE' },
    token,
  );
}

export function updateCustomerStampsApi(
  token: string | null | undefined,
  customerId: string,
  payload: { delta?: number; stamps?: number },
) {
  return apiFetch<{ customer: CustomerRecord }>(
    `/api/admin/customers/${encodeURIComponent(customerId)}/stamps`,
    { method: 'PATCH', body: JSON.stringify(payload) },
    token,
  );
}

export function decidePromoClaimApi(
  token: string | null | undefined,
  claimId: string,
  decision: 'Accepted' | 'Rejected',
) {
  return apiFetch<{ claim: PromoVoucherClaim; customer: CustomerRecord | null }>(
    `/api/admin/vouchers/${encodeURIComponent(claimId)}/decision`,
    { method: 'POST', body: JSON.stringify({ decision }) },
    token,
  );
}
