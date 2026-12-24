import {
  ArrowLeft,
  ArrowRight,
  Award,
  Camera,
  Check,
  Copy,
  Download,
  QrCode,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  type Booking,
  type BookingSlot,
  type Court,
  type CustomerIdentity,
  type CustomerStampSummary,
  type SelectedSlotDraft,
  type Settings,
  STAMP_GOAL,
  type WalletMethod,
} from '../types';
import { downloadConfirmedBookingPassPng } from '../lib/bookingPassImage';
import {
  compressReceiptImage,
  formatDisplayDate,
  formatExactDateTime,
  formatHourRange,
  formatPHMobile,
  getTodayISO,
  isSafeRasterDataUrl,
  MONTH_NAMES,
  normalizePHMobile,
  parseLocalISO,
  VALIDATION_LIMITS,
} from '../lib/validation';

/* ---------- Calendar Date Picker Modal ---------- */
interface CalendarModalProps {
  open: boolean;
  selectedDate: string;
  onSelectDate: (iso: string) => void;
  onClose: () => void;
}

export function CalendarModal({ open, selectedDate, onSelectDate, onClose }: CalendarModalProps) {
  const [calYear, setCalYear] = useState(() => parseLocalISO(selectedDate).getFullYear());
  const [calMonth, setCalMonth] = useState(() => parseLocalISO(selectedDate).getMonth());

  useEffect(() => {
    if (open) {
      const dt = parseLocalISO(selectedDate);
      setCalYear(dt.getFullYear());
      setCalMonth(dt.getMonth());
    }
  }, [open, selectedDate]);

  if (!open) return null;

  const today = getTodayISO();
  const firstDay = new Date(calYear, calMonth, 1).getDay();
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();

  const shiftMonth = (delta: number) => {
    let m = calMonth + delta;
    let y = calYear;
    if (m < 0) {
      m = 11;
      y -= 1;
    } else if (m > 11) {
      m = 0;
      y += 1;
    }
    setCalMonth(m);
    setCalYear(y);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-forest-950/60 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        className="glass-white rounded-2xl sm:rounded-3xl max-w-sm w-full max-h-[90dvh] overflow-y-auto p-3.5 sm:p-6 shadow-float space-y-3 sm:space-y-4 animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-tangerine-500 text-white text-xs font-extrabold flex items-center justify-center shadow-sm">
              1
            </span>
            <h3 className="font-display font-bold text-sm sm:text-base uppercase tracking-wide text-forest-950">
              Select Date
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-cream-100 hover:bg-cream-200 text-forest-900 flex items-center justify-center cursor-pointer"
            aria-label="Close calendar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-between bg-cream-100/80 rounded-2xl px-2 sm:px-2.5 py-1.5 sm:py-2">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white hover:bg-cream-200 text-forest-900 flex items-center justify-center shadow-sm transition cursor-pointer"
            aria-label="Previous month"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <span className="font-display font-extrabold text-xs sm:text-sm uppercase tracking-wider text-forest-950">
            {MONTH_NAMES[calMonth]} {calYear}
          </span>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white hover:bg-cream-200 text-forest-900 flex items-center justify-center shadow-sm transition cursor-pointer"
            aria-label="Next month"
          >
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-7 text-center text-[10.5px] font-extrabold uppercase tracking-wider text-forest-800/55">
          <span>Sun</span>
          <span>Mon</span>
          <span>Tue</span>
          <span>Wed</span>
          <span>Thu</span>
          <span>Fri</span>
          <span>Sat</span>
        </div>

        <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center">
          {Array.from({ length: firstDay }).map((_, i) => (
            <div key={`pad-${i}`} />
          ))}
          {Array.from({ length: daysInMonth }).map((_, idx) => {
            const d = idx + 1;
            const iso = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            const isPast = iso < today;
            const isSelected = iso === selectedDate;
            const isToday = iso === today;

            return (
              <button
                key={iso}
                type="button"
                disabled={isPast}
                onClick={() => {
                  onSelectDate(iso);
                  onClose();
                }}
                className={`h-9 sm:h-10 rounded-xl text-xs font-extrabold transition flex flex-col items-center justify-center tabular-nums ${
                  isSelected
                    ? 'bg-forest-800 text-cream-50 shadow-card'
                    : isPast
                      ? 'text-forest-800/25 cursor-not-allowed'
                      : 'bg-cream-50 hover:bg-cream-200 text-forest-950 border border-forest-800/10 cursor-pointer'
                }`}
              >
                <span>{d}</span>
                {isToday && !isSelected && (
                  <span className="w-1.5 h-1.5 rounded-full bg-tangerine-500 mt-0.5" />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-forest-800/10 text-[11px] text-forest-800/70">
          <span>Past dates are disabled</span>
          <button
            type="button"
            onClick={() => {
              onSelectDate(today);
              onClose();
            }}
            className="font-extrabold text-tangerine-600 hover:text-tangerine-700 hover:underline cursor-pointer"
          >
            Jump to Today
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- 3-Step Checkout Modal (Name + Number Required, Email Optional, No Password) ---------- */
interface CheckoutModalProps {
  open: boolean;
  savedCustomer: CustomerIdentity | null;
  selectedDate: string;
  selectedSlots: SelectedSlotDraft[];
  courts: Court[];
  settings: Settings;
  qrLoading?: boolean;
  onSubmitBooking: (payload: {
    playerName: string;
    phone: string;
    email: string;
    notes: string;
    slots: BookingSlot[];
    paymentMethod: WalletMethod;
    receiptData: string;
  }) => Promise<void>;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

export function CheckoutModal({
  open,
  savedCustomer,
  selectedDate,
  selectedSlots,
  courts,
  settings,
  qrLoading = false,
  onSubmitBooking,
  onNotify,
  onClose,
}: CheckoutModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [playerName, setPlayerName] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [notes, setNotes] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [wallet, setWallet] = useState<WalletMethod>('GCash');
  const [receiptData, setReceiptData] = useState('');
  const [receiptName, setReceiptName] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [holdSeconds, setHoldSeconds] = useState(600);
  const [qrZoomOpen, setQrZoomOpen] = useState(false);
  const [qrLoadFailed, setQrLoadFailed] = useState(false);
  const onCloseRef = useRef(onClose);
  const onNotifyRef = useRef(onNotify);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    onCloseRef.current = onClose;
    onNotifyRef.current = onNotify;
  }, [onClose, onNotify]);

  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (!justOpened) return;
    setStep(1);
    setPlayerName(savedCustomer?.name || '');
    setPhoneInput(savedCustomer?.phone || '');
    setEmailInput(savedCustomer?.email || '');
    setNotes('');
    setAgreed(false);
    setReceiptData('');
    setReceiptName('');
    setError(null);
    setHoldSeconds(600);
    setQrZoomOpen(false);
    setQrLoadFailed(false);
  }, [open, savedCustomer]);

  useEffect(() => {
    setQrLoadFailed(false);
  }, [wallet, settings.gcashQrData, settings.maribankQrData]);

  useEffect(() => {
    if (!qrZoomOpen) return;
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        setQrZoomOpen(false);
      }
    };
    window.addEventListener('keydown', onEscape, true);
    return () => window.removeEventListener('keydown', onEscape, true);
  }, [qrZoomOpen]);

  useEffect(() => {
    if (!open || step === 1) return;
    const id = window.setInterval(() => {
      setHoldSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, step]);

  useEffect(() => {
    if (!open || step === 1 || holdSeconds > 0) return;
    setQrZoomOpen(false);
    onNotifyRef.current('10-minute hold expired. Please select your slots again.');
    onCloseRef.current();
  }, [open, step, holdSeconds]);

  if (!open || selectedSlots.length === 0) return null;

  const sortedSlots: BookingSlot[] = [...selectedSlots]
    .sort((a, b) => a.courtId.localeCompare(b.courtId) || a.hour - b.hour)
    .map((s) => {
      const c = courts.find((x) => x.id === s.courtId);
      return {
        courtId: s.courtId,
        courtName: c?.name || 'Court',
        hour: s.hour,
        rate: c?.rate ?? 150,
      };
    });

  const subtotal = sortedSlots.reduce((sum, s) => sum + s.rate, 0);
  const fee = Number(settings.systemFee) || 0;
  const total = subtotal + fee;
  const timerText = `${String(Math.floor(holdSeconds / 60)).padStart(2, '0')}:${String(
    holdSeconds % 60,
  ).padStart(2, '0')}`;

  const walletName =
    wallet === 'GCash'
      ? settings.gcashName || 'THE COURTSIDE ARENA'
      : settings.maribankName || 'THE COURTSIDE ARENA';
  const walletNumber = wallet === 'GCash' ? settings.gcashNumber : settings.maribankNumber;
  const rawWalletQr = wallet === 'GCash' ? settings.gcashQrData : settings.maribankQrData;
  const activeWalletQr = isSafeRasterDataUrl(rawWalletQr) ? rawWalletQr : '';

  const handleGoStep2 = () => {
    setError(null);
    const digits = normalizePHMobile(phoneInput);
    if (!playerName.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (digits.length !== 10 || !digits.startsWith('9')) {
      setError('Enter a valid 10-digit PH mobile number (e.g. 9171234567).');
      return;
    }
    if (emailInput.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailInput.trim())) {
      setError('Please enter a valid email address or leave it blank.');
      return;
    }
    setHoldSeconds(600);
    setStep(2);
  };

  const handleGoStep3 = () => {
    if (!agreed) {
      setError('Please check the confirmation box to continue.');
      return;
    }
    setError(null);
    setStep(3);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setCompressing(true);
    try {
      const compressed = await compressReceiptImage(file);
      setReceiptData(compressed);
      setReceiptName(file.name);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process image.');
    } finally {
      setCompressing(false);
      e.target.value = '';
    }
  };

  const handleCopyNumber = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(walletNumber);
      } else {
        const tmp = document.createElement('textarea');
        tmp.value = walletNumber;
        tmp.style.position = 'fixed';
        tmp.style.opacity = '0';
        document.body.appendChild(tmp);
        tmp.select();
        document.execCommand('copy');
        document.body.removeChild(tmp);
      }
      onNotify(`Copied ${wallet} number: ${walletNumber}`);
    } catch {
      onNotify(`${wallet}: ${walletNumber}`);
    }
  };

  const handleDownloadQr = () => {
    if (!activeWalletQr) return;
    const extMatch = /^data:image\/(png|jpeg|jpg|webp);base64,/.exec(activeWalletQr);
    const ext = extMatch?.[1] === 'jpeg' ? 'jpg' : extMatch?.[1] || 'png';
    const link = document.createElement('a');
    link.href = activeWalletQr;
    link.download = `the-courtside-${wallet.toLowerCase()}-qr.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    onNotify(`Saved ${wallet} QR code image.`);
  };

  const handleFinalSubmit = async () => {
    if (!receiptData) {
      setError('Please upload your official GCash or MariBank payment screenshot.');
      return;
    }
    const digits = normalizePHMobile(phoneInput);
    setError(null);
    setSubmitting(true);
    try {
      await onSubmitBooking({
        playerName: playerName.trim().slice(0, VALIDATION_LIMITS.playerNameMax),
        phone: formatPHMobile(digits),
        email: emailInput.trim().slice(0, VALIDATION_LIMITS.emailMax),
        notes: notes.trim().slice(0, VALIDATION_LIMITS.notesMax),
        slots: sortedSlots,
        paymentMethod: wallet,
        receiptData,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit booking.');
    } finally {
      setSubmitting(false);
    }
  };

  const stepMeta = {
    1: ['Step 1 of 3 · Guest Details', 'Confirm Slots & Contact'],
    2: ['Step 2 of 3 · 10-Minute Slot Hold', 'Review Total & Policy'],
    3: ['Step 3 of 3 · QR Payment', 'Scan & Upload Receipt'],
  }[step];

  return (
    <div
      className="fixed inset-0 z-50 bg-forest-950/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="bg-cream-50 border border-forest-800/15 rounded-t-3xl sm:rounded-3xl max-w-lg w-full max-h-[92dvh] overflow-y-auto shadow-float pb-safe"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden bg-forest-800 pt-2.5 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-cream-200/40" />
        </div>

        <div className="sticky top-0 bg-forest-800 text-cream-50 px-3.5 sm:px-5 py-2.5 sm:py-4 flex items-center justify-between gap-2 z-10 border-b border-forest-900">
          <div className="min-w-0">
            <span className="text-[9.5px] sm:text-[11px] font-bold uppercase tracking-[0.12em] text-tangerine-400 block truncate">
              {stepMeta[0]}
            </span>
            <h3 className="font-display font-bold text-[15px] sm:text-lg text-cream-50 truncate">
              {stepMeta[1]}
            </h3>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              if (!submitting) onClose();
            }}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-40 text-cream-50 flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="Close checkout"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {step === 1 && (
          <div className="p-3.5 sm:p-5 space-y-3 sm:space-y-4">
            <div className="bg-white border border-forest-800/10 rounded-2xl p-3 sm:p-4 space-y-1.5 sm:space-y-2 shadow-sm">
              <div className="flex items-center justify-between gap-2 text-[11px] sm:text-xs text-forest-800/70">
                <span>Reservation Date</span>
                <span className="font-extrabold text-forest-950">
                  {formatDisplayDate(selectedDate)}
                </span>
              </div>
              <div className="divide-y divide-forest-800/8">
                {sortedSlots.map((s) => (
                  <div
                    key={`${s.courtId}-${s.hour}`}
                    className="py-1.5 sm:py-2 flex items-center justify-between gap-2 text-[11px] sm:text-xs"
                  >
                    <span className="font-bold text-forest-950 min-w-0 truncate">
                      {s.courtName} · {formatHourRange(s.hour)}
                    </span>
                    <span className="font-extrabold text-forest-800 tabular-nums shrink-0">₱{s.rate}</span>
                  </div>
                ))}
              </div>
              <div className="pt-2 border-t border-forest-800/10 flex items-center justify-between text-xs sm:text-sm font-extrabold text-forest-950 tabular-nums">
                <span>Court Subtotal</span>
                <span>₱{subtotal}</span>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-forest-900 mb-1">Full Name *</label>
                <input
                  type="text"
                  autoComplete="name"
                  value={playerName}
                  maxLength={VALIDATION_LIMITS.playerNameMax}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="e.g. Juan Dela Cruz"
                  className="tap-target w-full bg-white border border-forest-800/15 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-forest-950 focus:outline-none focus:border-forest-800"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-forest-900 mb-1">
                  Mobile Number (+63) *
                </label>
                <div className="flex">
                  <span className="inline-flex items-center px-3 rounded-l-xl bg-cream-200/70 border border-r-0 border-forest-800/15 text-xs text-forest-900 font-extrabold">
                    +63
                  </span>
                  <input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel-national"
                    maxLength={16}
                    value={phoneInput}
                    onChange={(e) => setPhoneInput(e.target.value)}
                    placeholder="9171234567"
                    className="tap-target w-full bg-white border border-forest-800/15 rounded-r-xl px-3.5 py-2.5 text-base sm:text-sm text-forest-950 focus:outline-none focus:border-forest-800"
                  />
                </div>
                <p className="text-[11px] text-forest-800/65 mt-1">
                  Use this same name and number anytime to check your booking status and logs (no password needed).
                </p>
              </div>
              <div>
                <label className="block text-xs font-bold text-forest-900 mb-1">
                  Email Address (Optional)
                </label>
                <input
                  type="email"
                  autoComplete="email"
                  value={emailInput}
                  maxLength={VALIDATION_LIMITS.emailMax}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="e.g. juan@email.com"
                  className="tap-target w-full bg-white border border-forest-800/15 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-forest-950 focus:outline-none focus:border-forest-800"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-forest-900 mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  maxLength={VALIDATION_LIMITS.notesMax}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Need 2 paddle rentals"
                  className="tap-target w-full bg-white border border-forest-800/15 rounded-xl px-3.5 py-2.5 text-base sm:text-sm text-forest-950 focus:outline-none focus:border-forest-800"
                />
              </div>
            </div>

            {error && (
              <p className="text-xs font-bold text-clay-600 bg-clay-100 px-3 py-2 rounded-xl">
                {error}
              </p>
            )}

            <button
              type="button"
              onClick={handleGoStep2}
              className="tap-target w-full py-3.5 rounded-xl bg-tangerine-500 hover:bg-tangerine-600 text-white font-extrabold text-sm shadow-tangerine transition cursor-pointer"
            >
              Hold Slots for 10 Minutes →
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="p-3.5 sm:p-5 space-y-3 sm:space-y-4">
            <div className="bg-amberwarm-100 border border-amberwarm-600/25 rounded-2xl p-3 sm:p-3.5 flex items-center justify-between gap-2.5">
              <div>
                <p className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-amberwarm-600">
                  Temporary Slot Hold
                </p>
                <p className="text-[11px] sm:text-xs text-forest-900/80 mt-0.5">
                  Complete payment before the timer runs out.
                </p>
              </div>
              <span className="font-display font-extrabold text-xl sm:text-2xl text-forest-950 tabular-nums shrink-0">
                {timerText}
              </span>
            </div>

            <div className="bg-white border border-forest-800/10 rounded-2xl p-3.5 sm:p-4 space-y-1.5 sm:space-y-2 text-xs sm:text-sm shadow-sm tabular-nums">
              <div className="flex justify-between text-forest-900/80">
                <span>Court Rental Subtotal</span>
                <span className="font-bold text-forest-950">₱{subtotal}</span>
              </div>
              <div className="flex justify-between text-forest-900/80">
                <span>System Usage Fee</span>
                <span className="font-bold text-forest-950">₱{fee}</span>
              </div>
              <div className="pt-2 border-t border-forest-800/10 flex justify-between text-sm sm:text-base font-extrabold">
                <span className="text-forest-950">Total Amount Due</span>
                <span className="text-forest-800">₱{total}</span>
              </div>
            </div>

            <div className="bg-cream-100/80 border border-forest-800/10 rounded-2xl p-3 sm:p-3.5 text-[11px] sm:text-xs text-forest-900/80 space-y-1">
              <p className="font-extrabold text-forest-950">Booking &amp; Verification Policy:</p>
              <p>• Free rescheduling at least 24 hours before your scheduled time.</p>
              <p>• Bookings require a valid GCash or MariBank payment screenshot for owner verification.</p>
            </div>

            <label className="flex items-start gap-2.5 text-[11.5px] sm:text-xs text-forest-900 cursor-pointer min-h-[40px] py-1">
              <input
                type="checkbox"
                checked={agreed}
                onChange={(e) => setAgreed(e.target.checked)}
                className="mt-0.5 accent-forest-800 w-4 h-4 sm:w-5 sm:h-5 shrink-0"
              />
              <span>I confirm my selected schedule and agree to The Courtside&apos;s booking policy.</span>
            </label>

            {error && (
              <p className="text-xs font-bold text-clay-600 bg-clay-100 px-3 py-2 rounded-xl">
                {error}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep(1);
                }}
                className="tap-target py-2.5 sm:py-3 rounded-xl bg-cream-200 hover:bg-cream-300 text-forest-950 text-xs font-extrabold transition cursor-pointer"
              >
                ← Back
              </button>
              <button
                type="button"
                onClick={handleGoStep3}
                className="tap-target py-2.5 sm:py-3 rounded-xl bg-tangerine-500 hover:bg-tangerine-600 text-white text-xs font-extrabold shadow-tangerine transition cursor-pointer"
              >
                Pay via QR →
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="p-3.5 sm:p-5 space-y-3 sm:space-y-4">
            <div className="flex items-center justify-between bg-white px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl border border-forest-800/10">
              <span className="text-[11px] sm:text-xs font-semibold text-forest-800/75">Hold Time Remaining</span>
              <span className="font-display font-extrabold text-sm sm:text-base text-amberwarm-600 tabular-nums">
                {timerText}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 sm:gap-2 bg-cream-200/70 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setWallet('GCash')}
                className={`min-h-[40px] sm:min-h-[44px] rounded-lg text-xs font-extrabold transition cursor-pointer ${
                  wallet === 'GCash'
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-forest-900/75 hover:text-forest-950'
                }`}
              >
                GCash QR
              </button>
              <button
                type="button"
                onClick={() => setWallet('MariBank')}
                className={`min-h-[40px] sm:min-h-[44px] rounded-lg text-xs font-extrabold transition cursor-pointer ${
                  wallet === 'MariBank'
                    ? 'bg-tangerine-500 text-white shadow-sm'
                    : 'text-forest-900/75 hover:text-forest-950'
                }`}
              >
                MariBank QR
              </button>
            </div>

            <div className="bg-white border border-forest-800/12 rounded-2xl p-3.5 sm:p-4 text-center space-y-2.5 shadow-sm">
              <p
                className={`font-display font-extrabold text-xs sm:text-sm ${
                  wallet === 'GCash' ? 'text-blue-700' : 'text-tangerine-600'
                }`}
              >
                {activeWalletQr && !qrLoadFailed
                  ? `SCAN TO PAY VIA ${wallet.toUpperCase()}`
                  : `PAY VIA ${wallet.toUpperCase()}`}
              </p>

              {qrLoading && !activeWalletQr ? (
                <div className="w-40 h-40 sm:w-44 sm:h-44 mx-auto bg-cream-100 border border-forest-800/12 rounded-2xl flex flex-col items-center justify-center gap-2 animate-pulse">
                  <span className="text-[11px] font-bold text-forest-800/60">Loading QR...</span>
                </div>
              ) : activeWalletQr && !qrLoadFailed ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => setQrZoomOpen(true)}
                    className="w-40 h-40 sm:w-44 sm:h-44 mx-auto bg-white border border-forest-800/15 hover:border-forest-800/35 rounded-2xl flex items-center justify-center p-2 shadow-sm transition cursor-pointer group"
                    title={`Tap to enlarge ${wallet} QR code`}
                    aria-label={`Enlarge ${wallet} QR code`}
                  >
                    <img
                      src={activeWalletQr}
                      alt={`${wallet} QR Code for ${walletName}`}
                      referrerPolicy="no-referrer"
                      onError={() => setQrLoadFailed(true)}
                      className="w-full h-full object-contain rounded-lg group-hover:scale-[1.02] transition-transform"
                    />
                  </button>
                  <div className="flex items-center justify-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setQrZoomOpen(true)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cream-100 hover:bg-cream-200 text-[11px] font-bold text-forest-900 cursor-pointer transition"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                      <span>Tap to Enlarge</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadQr}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cream-100 hover:bg-cream-200 text-[11px] font-bold text-forest-900 cursor-pointer transition"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download QR</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="max-w-xs mx-auto bg-cream-50 border border-dashed border-forest-800/20 rounded-2xl px-4 py-4 space-y-1.5">
                  <QrCode className="w-7 h-7 mx-auto text-forest-800/45" />
                  <p className="text-xs font-extrabold text-forest-950">
                    No {wallet} QR uploaded yet
                  </p>
                  <p className="text-[11px] text-forest-800/70 leading-snug">
                    Send your payment directly using the official account name and number below.
                  </p>
                </div>
              )}

              <div className="space-y-1 pt-0.5">
                <p className="text-[11.5px] sm:text-xs font-extrabold text-forest-950 uppercase tracking-wide">
                  {walletName}
                </p>
                <div className="flex items-center justify-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-sm sm:text-base text-forest-950 tabular-nums">
                    {walletNumber}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyNumber}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-cream-200 hover:bg-cream-300 text-[10.5px] sm:text-[11px] font-extrabold text-forest-950 cursor-pointer"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </button>
                </div>
                <p className="text-[11px] sm:text-xs text-forest-800/70">
                  Exact Amount: <strong className="text-forest-950 tabular-nums">₱{total}</strong>
                </p>
              </div>
            </div>

            <div className="space-y-1.5 sm:space-y-2">
              <label className="block text-xs font-bold text-forest-900">
                Upload Official Payment Screenshot *
              </label>
              <label className="tap-target flex items-center justify-center gap-2 w-full cursor-pointer bg-white hover:bg-cream-100 border-2 border-dashed border-forest-800/20 rounded-2xl p-3 sm:p-4 text-center text-[11px] sm:text-xs font-semibold text-forest-900 transition">
                <Upload className="w-4 h-4 shrink-0 text-forest-800/70" />
                <span>
                  {compressing
                    ? 'Optimizing screenshot...'
                    : receiptData
                      ? 'Change uploaded receipt image'
                      : 'Tap to select your GCash / MariBank receipt image'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              {receiptData && (
                <div className="bg-sage-100 border border-sage-500/30 rounded-xl p-2.5 flex items-center gap-3">
                  <img
                    src={receiptData}
                    alt="Receipt preview"
                    className="w-11 h-11 rounded-lg object-cover border border-forest-800/15 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-forest-950 truncate">{receiptName}</p>
                    <p className="text-[11px] font-semibold text-sage-600 inline-flex items-center gap-1">
                      <Check className="w-3 h-3" />
                      <span>Ready for verification</span>
                    </p>
                  </div>
                </div>
              )}
            </div>

            {error && (
              <p className="text-xs font-bold text-clay-600 bg-clay-100 px-3 py-2 rounded-xl">
                {error}
              </p>
            )}

            <button
              type="button"
              disabled={submitting || compressing}
              onClick={handleFinalSubmit}
              className="tap-target w-full py-3.5 rounded-xl bg-tangerine-500 hover:bg-tangerine-600 disabled:opacity-60 text-white font-extrabold text-sm shadow-tangerine transition cursor-pointer"
            >
              {submitting ? 'Submitting Booking...' : 'Submit Booking for Approval'}
            </button>
          </div>
        )}
      </div>

      {/* Enlarged QR Code Zoom Lightbox */}
      {qrZoomOpen && activeWalletQr && !qrLoadFailed && (
        <div
          className="fixed inset-0 z-[60] bg-forest-950/85 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in"
          onClick={(e) => {
            e.stopPropagation();
            setQrZoomOpen(false);
          }}
        >
          <div
            className="bg-white border border-forest-800/15 rounded-3xl max-w-sm w-full p-5 shadow-float text-center space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`font-display font-extrabold text-base ${
                  wallet === 'GCash' ? 'text-blue-700' : 'text-tangerine-600'
                }`}
              >
                {wallet} QR Code
              </span>
              <button
                type="button"
                onClick={() => setQrZoomOpen(false)}
                className="w-8 h-8 rounded-full bg-cream-100 hover:bg-cream-200 text-forest-900 flex items-center justify-center cursor-pointer"
                aria-label="Close enlarged QR view"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-white border border-forest-800/10 rounded-2xl p-3">
              <img
                src={activeWalletQr}
                alt={`Enlarged ${wallet} QR Code for ${walletName}`}
                referrerPolicy="no-referrer"
                onError={() => {
                  setQrLoadFailed(true);
                  setQrZoomOpen(false);
                }}
                className="w-full max-h-[55dvh] object-contain mx-auto rounded-lg"
              />
            </div>

            <div className="space-y-1">
              <p className="text-xs font-extrabold text-forest-950 uppercase tracking-wide">
                {walletName}
              </p>
              <div className="flex items-center justify-center gap-2 flex-wrap">
                <span className="font-mono font-bold text-sm text-forest-950 tabular-nums">
                  {walletNumber}
                </span>
                <button
                  type="button"
                  onClick={handleCopyNumber}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-cream-100 hover:bg-cream-200 text-[11px] font-bold text-forest-900 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  <span>Copy</span>
                </button>
              </div>
              <p className="text-xs text-forest-800/75 tabular-nums">
                Amount Due: <strong className="text-forest-950">₱{total}</strong>
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={handleDownloadQr}
                className="tap-target py-2.5 rounded-xl bg-forest-800 hover:bg-forest-900 text-cream-50 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download QR</span>
              </button>
              <button
                type="button"
                onClick={() => setQrZoomOpen(false)}
                className="tap-target py-2.5 rounded-xl bg-cream-200 hover:bg-cream-300 text-forest-950 text-xs font-extrabold cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- Venue Info Modal ---------- */
export function VenueModal({
  open,
  rateLabel,
  courtCount,
  onClose,
}: {
  open: boolean;
  rateLabel: string;
  courtCount: number;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-forest-950/65 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4"
      onClick={onClose}
    >
      <div
        className="glass-white rounded-2xl sm:rounded-3xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-4 sm:p-6 shadow-float space-y-3 sm:space-y-4 animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display font-bold text-lg sm:text-xl text-forest-950">The Courtside Info</h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-cream-200 hover:bg-cream-300 text-forest-950 flex items-center justify-center cursor-pointer"
            aria-label="Close club info"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="space-y-2 sm:space-y-2.5 text-xs sm:text-sm text-forest-900/85">
          <p>
            <strong className="text-forest-950">Contact Number:</strong>{' '}
            <a href="tel:+639952663262" className="hover:underline tabular-nums">
              +639952663262
            </a>
          </p>
          <p>
            <strong className="text-forest-950">Location:</strong> Diversion Rd. Colon Prk. 6,
            Maasim, Sarangani Prov.
          </p>
          <p>
            <strong className="text-forest-950">Hours:</strong> Bookable Daily, 5:00 AM – 8:00 AM &amp; 4:00 PM – 12:00 AM
          </p>
          <p>
            <strong className="text-forest-950">Courts:</strong> {courtCount} Outdoor Courts (
            {rateLabel}/hr)
          </p>
          <p>
            <strong className="text-forest-950">Payment:</strong> GCash &amp; MariBank QR with
            screenshot verification
          </p>
          <p>
            <strong className="text-forest-950">Footwear:</strong> Non-marking court shoes required
            on all playing surfaces
          </p>
          <p>
            <strong className="text-forest-950">Check-In:</strong> Arrive 10 minutes early and show
            your booking reference
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="tap-target w-full py-2.5 rounded-xl bg-forest-800 hover:bg-forest-900 text-cream-50 text-xs font-extrabold cursor-pointer"
        >
          Got It
        </button>
      </div>
    </div>
  );
}

/* ---------- Gold 10-Stamp Promo Voucher Modal ---------- */
interface PromoVoucherModalProps {
  open: boolean;
  customerName: string;
  customerPhone: string;
  stampSummary: CustomerStampSummary | null;
  passing: boolean;
  onPassToAdmin: () => Promise<void>;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

export function PromoVoucherModal({
  open,
  customerName,
  customerPhone,
  stampSummary,
  passing,
  onPassToAdmin,
  onNotify,
  onClose,
}: PromoVoucherModalProps) {
  if (
    !open ||
    !stampSummary ||
    stampSummary.stamps < STAMP_GOAL ||
    !stampSummary.activeVoucherCode
  ) {
    return null;
  }

  const code = stampSummary.activeVoucherCode;
  const pendingClaim = stampSummary.pendingClaim;
  const wasRejectedForThisCode =
    !pendingClaim &&
    stampSummary.latestResolvedClaim?.status === 'Rejected' &&
    stampSummary.latestResolvedClaim.code === code;

  const handleCopyCode = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(code);
      } else {
        const tmp = document.createElement('textarea');
        tmp.value = code;
        tmp.style.position = 'fixed';
        tmp.style.opacity = '0';
        document.body.appendChild(tmp);
        tmp.select();
        document.execCommand('copy');
        document.body.removeChild(tmp);
      }
      onNotify(`Copied promo code: ${code}`);
    } catch {
      onNotify(`Promo Code: ${code}`);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-forest-950/70 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4"
      onClick={() => {
        if (!passing) onClose();
      }}
    >
      <div
        className="bg-cream-50 border-2 border-gold-400 rounded-2xl sm:rounded-3xl max-w-md w-full max-h-[90dvh] overflow-y-auto shadow-float animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Gold Celebratory Header */}
        <div className="bg-gradient-to-br from-gold-500 via-gold-400 to-gold-600 text-forest-950 px-3.5 sm:px-5 py-3.5 sm:py-5 relative">
          <button
            type="button"
            disabled={passing}
            onClick={() => {
              if (!passing) onClose();
            }}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-forest-950/15 hover:bg-forest-950/25 disabled:opacity-40 text-forest-950 flex items-center justify-center absolute top-3 right-3 sm:top-4 sm:right-4 cursor-pointer"
            aria-label="Close promo voucher popup"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2.5 sm:gap-3 pr-9 min-w-0">
            <div className="w-9 h-9 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-forest-950 text-gold-400 flex items-center justify-center shrink-0 shadow-sm">
              <Award className="w-4 h-4 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0">
              <span className="text-[9.5px] sm:text-[11px] font-extrabold uppercase tracking-wider text-forest-950/80 block">
                10 / 10 Gold Stamps Completed
              </span>
              <h3 className="font-display font-extrabold text-base sm:text-xl leading-tight text-forest-950">
                Promo Voucher Unlocked!
              </h3>
            </div>
          </div>
        </div>

        <div className="p-3.5 sm:p-6 space-y-3 sm:space-y-4">
          <p className="text-xs sm:text-sm text-forest-900/90 leading-relaxed">
            Congratulations, <strong className="text-forest-950">{customerName}</strong>! You have
            completed all 10 stamps at The Courtside and earned a Promo Voucher. Click{' '}
            <strong className="text-forest-950">PASS TO ADMIN</strong> below to send your unique
            code to the admin for confirmation.
          </p>

          {/* Unique Promo Code Box */}
          <div className="bg-gold-50 border-2 border-gold-400/70 rounded-2xl p-3 sm:p-4 text-center space-y-1.5 sm:space-y-2">
            <span className="text-[9.5px] sm:text-[10px] font-extrabold uppercase tracking-widest text-gold-700 block">
              Unique Promo Voucher Code
            </span>
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <span className="font-mono font-extrabold text-sm sm:text-xl tracking-wider text-forest-950 select-all break-all">
                {code}
              </span>
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-lg bg-white hover:bg-gold-100 border border-gold-400/60 text-[10.5px] sm:text-[11px] font-extrabold text-forest-950 cursor-pointer"
              >
                <Copy className="w-3 h-3" />
                <span>Copy</span>
              </button>
            </div>
            <p className="text-[10.5px] sm:text-[11px] text-forest-800/70 tabular-nums">
              {customerName} · +63 {customerPhone}
              {stampSummary.activeVoucherCreatedAt
                ? ` · Issued ${formatExactDateTime(stampSummary.activeVoucherCreatedAt)}`
                : ''}
            </p>
          </div>

          {/* How to Use Golden Voucher Instruction */}
          <div className="bg-cream-100/90 border border-gold-400/60 rounded-2xl p-3 sm:p-3.5 text-[11px] sm:text-xs text-forest-900 space-y-1.5">
            <p className="font-extrabold text-forest-950 inline-flex items-center gap-1.5">
              <Camera className="w-3.5 h-3.5 text-gold-700 shrink-0" />
              <span>How to Use Your Golden Voucher</span>
            </p>
            <ol className="list-decimal list-inside space-y-1 text-forest-900/85 leading-relaxed">
              <li>
                <strong className="text-forest-950">Take a screenshot</strong> of this Golden
                Voucher (with your unique code visible) before passing it to admin.
              </li>
              <li>
                On your future booking,{' '}
                <strong className="text-forest-950">
                  upload the screenshot in the Checkout receipt upload field
                </strong>{' '}
                to redeem your voucher.
              </li>
            </ol>
          </div>

          {pendingClaim ? (
            <div className="bg-gold-100/80 border border-gold-500/40 rounded-2xl p-3 text-xs text-forest-950 space-y-1">
              <p className="font-extrabold inline-flex items-center gap-1.5 text-gold-700">
                <Check className="w-4 h-4" />
                <span>Passed to Admin — Waiting for Confirmation</span>
              </p>
              <p className="text-forest-800/80 tabular-nums">
                Submitted {formatExactDateTime(pendingClaim.submittedAt)}. Once the admin accepts
                your promo voucher, your stamp record resets to 0 to start your next cycle.
              </p>
            </div>
          ) : (
            <>
              {wasRejectedForThisCode && (
                <div className="bg-clay-100 border border-clay-500/30 rounded-2xl p-3 text-xs text-clay-600 font-semibold">
                  Your previous submission was not confirmed yet. All 10 of your gold stamps are
                  still active — you may pass your code to the admin again for review.
                </div>
              )}
              <button
                type="button"
                disabled={passing}
                onClick={onPassToAdmin}
                className="tap-target w-full py-3 sm:py-3.5 rounded-xl bg-gold-500 hover:bg-gold-600 disabled:opacity-60 text-forest-950 font-extrabold text-xs sm:text-sm tracking-wide uppercase shadow-card transition cursor-pointer"
              >
                {passing ? 'Passing to Admin...' : 'PASS TO ADMIN'}
              </button>
            </>
          )}

          <button
            type="button"
            disabled={passing}
            onClick={() => {
              if (!passing) onClose();
            }}
            className="tap-target w-full py-2.5 rounded-xl bg-cream-200 hover:bg-cream-300 disabled:opacity-50 text-forest-950 text-xs font-extrabold cursor-pointer"
          >
            {pendingClaim ? 'Done' : 'Close for Now'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Confirmed Booking Court Pass Preview & Download Modal ---------- */
interface BookingPassModalProps {
  booking: Booking | null;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

export function BookingPassModal({ booking, onNotify, onClose }: BookingPassModalProps) {
  const [downloading, setDownloading] = useState(false);

  if (!booking || booking.status !== 'Confirmed') return null;

  const sortedSlots = [...booking.slots].sort(
    (a, b) => a.courtName.localeCompare(b.courtName) || a.hour - b.hour,
  );

  const handleDownloadPng = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      await downloadConfirmedBookingPassPng(booking);
      onNotify(`Saved confirmed booking pass (${booking.id}).`);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : 'Unable to save booking pass image. Please try again.',
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-forest-950/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={() => {
        if (!downloading) onClose();
      }}
    >
      <div
        className="bg-cream-50 border border-forest-800/15 rounded-t-3xl sm:rounded-3xl max-w-md w-full max-h-[92dvh] flex flex-col overflow-hidden shadow-float animate-fade-in"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="booking-pass-modal-title"
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden bg-forest-800 pt-2.5 flex justify-center shrink-0">
          <div className="w-10 h-1 rounded-full bg-cream-200/40" />
        </div>

        {/* Navy Venue Header */}
        <div className="bg-forest-800 text-cream-50 px-4 sm:px-5 py-3.5 sm:py-4 flex items-start justify-between gap-3 border-b-4 border-tangerine-500 shrink-0">
          <div className="min-w-0">
            <p className="font-display font-extrabold text-lg sm:text-xl tracking-tight text-cream-50 leading-tight">
              THE COURTSIDE
            </p>
            <h3
              id="booking-pass-modal-title"
              className="text-xs font-bold text-cream-200/95 mt-0.5"
            >
              Official Confirmed Booking Pass
            </h3>
            <p className="text-[11px] text-cream-200/75 mt-0.5 truncate">
              Diversion Rd. Colon Prk. 6, Maasim, Sarangani Prov.
            </p>
          </div>
          <button
            type="button"
            disabled={downloading}
            onClick={() => {
              if (!downloading) onClose();
            }}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-40 text-cream-50 flex items-center justify-center shrink-0 cursor-pointer transition"
            aria-label="Close booking pass preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Pass Preview Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4 bg-white">
          {/* Confirmed Verification Strip */}
          <div className="bg-sage-100 border border-sage-500/35 rounded-2xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-[11.5px] sm:text-xs font-extrabold text-sage-600">
              <span className="w-5 h-5 rounded-full bg-sage-600 text-white inline-flex items-center justify-center shrink-0">
                <Check className="w-3 h-3 stroke-[3]" />
              </span>
              <span>CONFIRMED · READY FOR CHECK-IN</span>
            </span>
            <span className="font-mono font-extrabold text-xs sm:text-sm text-forest-950 tabular-nums">
              {booking.id}
            </span>
          </div>

          {/* Player & Play Date */}
          <div className="grid grid-cols-2 gap-3 pb-3.5 border-b border-forest-800/10">
            <div className="min-w-0">
              <p className="text-[10.5px] font-bold text-forest-800/60">Player</p>
              <p className="font-bold text-sm sm:text-[15px] text-forest-950 leading-snug break-words mt-0.5">
                {booking.playerName}
              </p>
              <p className="font-mono text-xs font-semibold text-forest-800/75 tabular-nums mt-0.5">
                {booking.phone}
              </p>
            </div>
            <div className="text-right min-w-0">
              <p className="text-[10.5px] font-bold text-forest-800/60">Play Date</p>
              <p className="font-display font-extrabold text-sm sm:text-[15px] text-forest-950 leading-snug mt-0.5">
                {formatDisplayDate(booking.date)}
              </p>
              <p className="text-xs font-semibold text-forest-800/70 tabular-nums mt-0.5">
                {sortedSlots.length} hour{sortedSlots.length === 1 ? '' : 's'} reserved
              </p>
            </div>
          </div>

          {/* Reserved Schedule Slots */}
          <div className="space-y-2">
            <p className="text-[10.5px] font-bold text-forest-800/60">
              Reserved Courts &amp; Schedule
            </p>
            <div className="space-y-1.5">
              {sortedSlots.map((slot) => (
                <div
                  key={`${booking.id}-${slot.courtId}-${slot.hour}`}
                  className="bg-cream-50 border border-forest-800/10 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs sm:text-[13px]"
                >
                  <div className="min-w-0 truncate">
                    <span className="font-extrabold text-forest-950">{slot.courtName}</span>
                    <span className="text-forest-800/70 font-semibold">
                      {' · '}
                      {formatHourRange(slot.hour)}
                    </span>
                  </div>
                  <span className="font-mono font-extrabold text-forest-800 tabular-nums shrink-0">
                    ₱{slot.rate}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {booking.notes?.trim() && (
            <div className="bg-tangerine-50 border border-tangerine-200 rounded-xl px-3.5 py-2 text-xs text-forest-950">
              <span className="font-bold">Notes: </span>
              <span>{booking.notes.trim()}</span>
            </div>
          )}

          {/* Perforated Payment Breakdown */}
          <div className="pt-3.5 border-t border-dashed border-forest-800/20 space-y-1.5 text-xs tabular-nums">
            <div className="flex items-center justify-between text-forest-800/75">
              <span>Payment Method</span>
              <span className="font-bold text-forest-950">{booking.paymentMethod}</span>
            </div>
            <div className="flex items-center justify-between text-forest-800/75">
              <span>Court Subtotal</span>
              <span className="font-mono font-bold text-forest-950">₱{booking.subtotal}</span>
            </div>
            {Number(booking.systemFee) > 0 && (
              <div className="flex items-center justify-between text-forest-800/75">
                <span>System Usage Fee</span>
                <span className="font-mono font-bold text-forest-950">₱{booking.systemFee}</span>
              </div>
            )}
            <div className="pt-2 border-t border-forest-800/10 flex items-baseline justify-between">
              <span className="font-display font-extrabold text-sm text-forest-950">
                Total Paid
              </span>
              <span className="font-display font-extrabold text-lg text-forest-800">
                ₱{booking.total}
              </span>
            </div>
          </div>

          {/* Check-in Guidance */}
          <div className="bg-cream-50 border border-forest-800/10 rounded-xl px-3.5 py-2.5 text-[11px] text-forest-800/80 space-y-0.5">
            <p className="font-bold text-forest-950">
              Show this confirmed pass to the court admin upon arrival.
            </p>
            <p className="tabular-nums">
              Arrive 10 mins early · Booked {formatExactDateTime(booking.createdAt)}
            </p>
          </div>
        </div>

        {/* Fixed Thumb-Zone Bottom Action Bar */}
        <div className="shrink-0 bg-cream-50 border-t border-forest-800/10 px-4 sm:px-5 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] flex items-center gap-2">
          <button
            type="button"
            disabled={downloading}
            onClick={onClose}
            className="tap-target px-4 py-2.5 rounded-xl bg-cream-200 hover:bg-cream-300 disabled:opacity-50 text-forest-950 text-xs font-extrabold transition cursor-pointer whitespace-nowrap shrink-0"
          >
            Close
          </button>
          <button
            type="button"
            disabled={downloading}
            onClick={() => {
              void handleDownloadPng();
            }}
            className="tap-target flex-1 px-4 py-2.5 rounded-xl bg-tangerine-500 hover:bg-tangerine-600 disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold shadow-tangerine transition cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <Download className="w-4 h-4 shrink-0" />
            <span>{downloading ? 'Saving PNG...' : 'Download Pass (PNG)'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

