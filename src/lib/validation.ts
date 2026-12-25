import type { Booking, Court } from '../types';

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
export const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];
export const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const VALIDATION_LIMITS = {
  courtNameMax: 60,
  courtTypeMax: 80,
  reasonMax: 80,
  playerNameMax: 100,
  phoneMax: 32,
  emailMax: 120,
  notesMax: 300,
  accountNameMax: 80,
  maxSlots: 16,
  receiptMaxLength: 220000,
  qrMaxLength: 320000,
} as const;

const SAFE_RASTER_DATA_URI_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/;

export function isSafeRasterDataUrl(value?: string | null): boolean {
  if (!value || typeof value !== 'string') return false;
  return value.length <= VALIDATION_LIMITS.qrMaxLength && SAFE_RASTER_DATA_URI_RE.test(value);
}

/**
 * Formats the displayed Rate / Hour across courts:
 * - Same rate (e.g. both ₱150) => "₱150"
 * - Different rates (e.g. ₱150 and ₱220) => "₱150–₱220"
 */
export function formatRateRange(courts: Court[]): string {
  const pool = courts.filter((c) => c.active);
  const source = pool.length > 0 ? pool : courts;
  if (source.length === 0) return '₱150';
  const rates = source.map((c) => Number(c.rate) || 0);
  const min = Math.min(...rates);
  const max = Math.max(...rates);
  if (min === max) return `₱${min}`;
  return `₱${min}–₱${max}`;
}

export function toLocalISO(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodayISO(): string {
  return toLocalISO(new Date());
}

export function parseLocalISO(iso: string): Date {
  const match = typeof iso === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim()) : null;
  if (!match) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const dt = new Date(y, m - 1, d);
  if (Number.isNaN(dt.getTime())) {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }
  return dt;
}

export function addDaysISO(iso: string, delta: number): string {
  const base = parseLocalISO(iso);
  const dt = new Date(base.getFullYear(), base.getMonth(), base.getDate() + delta);
  return toLocalISO(dt);
}

export function formatDisplayDate(iso: string): string {
  const dt = parseLocalISO(iso);
  return `${SHORT_DAYS[dt.getDay()]}, ${SHORT_MONTHS[dt.getMonth()]} ${dt.getDate()}`;
}

export function formatShortHour(h: number): string {
  const normalized = ((h % 24) + 24) % 24;
  const suffix = normalized >= 12 ? 'PM' : 'AM';
  const h12 = normalized % 12 === 0 ? 12 : normalized % 12;
  return `${h12} ${suffix}`;
}

export function formatHourRange(h: number): string {
  return `${formatShortHour(h)} – ${formatShortHour(h + 1)}`;
}

export function formatCompactSpanRange(startHour: number, endHour: number): string {
  const startNorm = ((startHour % 24) + 24) % 24;
  const endNorm = ((endHour % 24) + 24) % 24;
  const sfx = (n: number) => (n >= 12 ? 'PM' : 'AM');
  const h12 = (n: number) => (n % 12 === 0 ? 12 : n % 12);
  if (sfx(startNorm) === sfx(endNorm)) {
    return `${h12(startNorm)}–${h12(endNorm)} ${sfx(endNorm)}`;
  }
  return `${h12(startNorm)} ${sfx(startNorm)}–${h12(endNorm)} ${sfx(endNorm)}`;
}

export function formatCompactHourRange(h: number): string {
  return formatCompactSpanRange(h, h + 1);
}

export function formatMiniHourRange(h: number): string {
  const startNorm = ((h % 24) + 24) % 24;
  const endNorm = (((h + 1) % 24) + 24) % 24;
  const h12 = (n: number) => (n % 12 === 0 ? 12 : n % 12);
  const endSfx = endNorm >= 12 ? 'P' : 'A';
  return `${h12(startNorm)}–${h12(endNorm)}${endSfx}`;
}

export function getFirstName(fullName?: string | null): string {
  const cleaned = String(fullName || '').trim();
  if (!cleaned) return '';
  return cleaned.split(/\s+/)[0] || '';
}

export function getBookingEndHour(booking: Pick<Booking, 'slots'>): number {
  if (!booking.slots || booking.slots.length === 0) return 24;
  return Math.max(...booking.slots.map((s) => s.hour)) + 1;
}

export function isBookingCompleted(
  booking: Pick<Booking, 'date' | 'slots' | 'status'>,
  todayISO: string,
  nowHour: number,
): boolean {
  if (booking.status === 'Cancelled') return false;
  if (booking.date < todayISO) return true;
  if (booking.date === todayISO && nowHour >= getBookingEndHour(booking)) return true;
  return false;
}

export function isBookingActive(
  booking: Pick<Booking, 'date' | 'slots' | 'status'>,
  todayISO: string,
  nowHour: number,
): boolean {
  return booking.status !== 'Cancelled' && !isBookingCompleted(booking, todayISO, nowHour);
}

export function formatTimestampLabel(iso?: string | null): string {
  if (!iso) return 'Just now';
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    const today = getTodayISO();
    const dayIso = toLocalISO(dt);
    const timeStr = dt.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
    if (dayIso === today) return `Today, ${timeStr}`;
    return `${SHORT_MONTHS[dt.getMonth()]} ${dt.getDate()}, ${timeStr}`;
  } catch {
    return 'Recent';
  }
}

export function formatExactDateTime(iso?: string | null): string {
  if (!iso) return 'Just now';
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return iso;
    const dayName = SHORT_DAYS[dt.getDay()];
    const monthName = SHORT_MONTHS[dt.getMonth()];
    const dayNum = dt.getDate();
    const year = dt.getFullYear();
    const timeStr = dt.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
    return `${dayName}, ${monthName} ${dayNum}, ${year} · ${timeStr}`;
  } catch {
    return 'Recent';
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

export async function compressReceiptImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please select a valid image file (JPG, PNG, or WebP).');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode the selected image.'));
    el.src = dataUrl;
  });

  if (!img.width || !img.height) {
    throw new Error('Selected image appears empty or corrupted.');
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image compression is not supported in this browser.');

  const attempts = [
    { maxWidth: 880, maxHeight: 1400, quality: 0.72 },
    { maxWidth: 720, maxHeight: 1150, quality: 0.62 },
    { maxWidth: 560, maxHeight: 920, quality: 0.52 },
    { maxWidth: 440, maxHeight: 740, quality: 0.45 },
    { maxWidth: 360, maxHeight: 620, quality: 0.38 },
  ];

  for (const { maxWidth, maxHeight, quality } of attempts) {
    const scale = Math.min(1, maxWidth / img.width, maxHeight / img.height);
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    canvas.width = width;
    canvas.height = height;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const compressed = canvas.toDataURL('image/jpeg', quality);
    if (compressed.length <= VALIDATION_LIMITS.receiptMaxLength - 15000) {
      return compressed;
    }
  }

  throw new Error('Receipt image is too large to compress. Please try a smaller screenshot.');
}

export async function compressQrImage(file: File): Promise<string> {
  if (
    !file.type.startsWith('image/') ||
    file.type === 'image/svg+xml' ||
    !/^image\/(png|jpeg|jpg|webp)$/.test(file.type)
  ) {
    throw new Error('Please upload a PNG, JPG, or WebP QR code image.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected QR image.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode the selected QR image.'));
    el.src = dataUrl;
  });

  if (!img.width || !img.height) {
    throw new Error('Selected QR image appears empty or corrupted.');
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Image optimization is not supported in this browser.');

  const maxTargetLen = Math.min(240000, VALIDATION_LIMITS.qrMaxLength - 15000);

  // Prefer crisp lossless PNG first for sharp QR modules
  for (const maxSide of [760, 620, 500]) {
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    canvas.width = width;
    canvas.height = height;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const pngData = canvas.toDataURL('image/png');
    if (pngData.length <= maxTargetLen) {
      return pngData;
    }
  }

  // Fallback to high-clarity JPEG for photographic QR uploads
  const jpegAttempts = [
    { maxSide: 760, quality: 0.92 },
    { maxSide: 680, quality: 0.86 },
    { maxSide: 600, quality: 0.8 },
    { maxSide: 520, quality: 0.74 },
  ];

  for (const { maxSide, quality } of jpegAttempts) {
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    canvas.width = width;
    canvas.height = height;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const jpegData = canvas.toDataURL('image/jpeg', quality);
    if (jpegData.length <= maxTargetLen) {
      return jpegData;
    }
  }

  throw new Error('QR image is too large to process. Please crop closer to the QR code and try again.');
}
