export type Phase = 'lobby' | 'admin-login' | 'customer' | 'admin';
export type CustomerTab = 'book' | 'bookings';
export type AdminTab = 'overview' | 'bookings' | 'stamps' | 'setup';
export type TimeFilter = 'all' | 'morning' | 'afternoon' | 'evening';
export type HistoryFilter = 'upcoming' | 'past' | 'all';
export type QueueFilter = 'Verifying' | 'Confirmed' | 'all';
export type AdminLogFilter = 'all' | 'Verifying' | 'Confirmed' | 'Walk-In' | 'Cancelled';
export type GraphRange = 'day' | 'week' | 'month';
export type WalletMethod = 'GCash' | 'MariBank';
export type PromoClaimStatus = 'Pending' | 'Accepted' | 'Rejected';
export type StorageMode = 'upstash-redis' | 'vercel-ephemeral-tmp' | 'local-file';

export interface Court {
  id: string;
  name: string;
  type: string;
  rate: number;
  active: boolean;
  sortOrder: number;
  updatedAt?: string;
}

export interface Settings {
  systemFee: number;
  gcashName: string;
  gcashNumber: string;
  gcashQrData: string;
  hasGcashQr?: boolean;
  maribankName: string;
  maribankNumber: string;
  maribankQrData: string;
  hasMaribankQr?: boolean;
  updatedAt?: string;
}

export interface BlockedSlot {
  id: string;
  date: string;
  courtId: string;
  hour: number;
  reason: string;
  createdAt?: string;
}

export interface SlotAvailability {
  id: string;
  date: string;
  courtId: string;
  courtName: string;
  hour: number;
  status: 'Verifying' | 'Confirmed';
}

export interface BookingSlot {
  courtId: string;
  courtName: string;
  hour: number;
  rate: number;
}

export interface Booking {
  id: string;
  playerName: string;
  phone: string;
  email: string;
  notes: string;
  date: string;
  slots: BookingSlot[];
  subtotal: number;
  systemFee: number;
  total: number;
  paymentMethod: string;
  status: 'Verifying' | 'Confirmed' | 'Cancelled';
  isWalkIn: boolean;
  receiptData: string;
  hasReceipt?: boolean;
  stampAwarded?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminUser {
  id: string;
  username: string;
  email: string;
  name: string;
  role: 'owner' | 'staff';
  createdAt?: string;
}

export interface PromoVoucherClaim {
  id: string;
  code: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  stampsAtClaim: number;
  status: PromoClaimStatus;
  submittedAt: string;
  resolvedAt?: string;
}

export interface CustomerRecord {
  id: string;
  name: string;
  phone: string;
  normalizedPhone?: string;
  email: string;
  stamps: number;
  totalRedeemed: number;
  activeVoucherCode?: string;
  activeVoucherCreatedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface CustomerStampSummary {
  stamps: number;
  totalRedeemed: number;
  activeVoucherCode: string | null;
  activeVoucherCreatedAt: string | null;
  pendingClaim: PromoVoucherClaim | null;
  latestResolvedClaim: PromoVoucherClaim | null;
  voucherHistory: PromoVoucherClaim[];
}

export interface SelectedSlotDraft {
  courtId: string;
  hour: number;
}

export interface CustomerIdentity {
  name: string;
  phone: string;
  email?: string;
}

export const STAMP_GOAL = 10;

export const MORNING_HOURS = [5, 6, 7] as const;
export const EVENING_HOURS = [16, 17, 18, 19, 20, 21, 22, 23] as const;
export const HOURS = [...MORNING_HOURS, ...EVENING_HOURS] as const;

export const DEFAULT_SETTINGS: Settings = {
  systemFee: 50,
  gcashName: 'THE COURTSIDE ARENA',
  gcashNumber: '0917 884 2910',
  gcashQrData: '',
  maribankName: 'THE COURTSIDE ARENA',
  maribankNumber: '0918 552 7419',
  maribankQrData: '',
};

export const DEFAULT_COURTS: Court[] = [
  { id: 'c1', name: 'Court #1', type: 'Indoor Pro Cushion', rate: 150, active: true, sortOrder: 1 },
  { id: 'c2', name: 'Court #2', type: 'Indoor Pro Cushion', rate: 150, active: true, sortOrder: 2 },
];
