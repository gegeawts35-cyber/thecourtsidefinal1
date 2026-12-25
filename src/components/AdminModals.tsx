import { Check, Pencil, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  type BlockedSlot,
  type Booking,
  type Court,
  EVENING_HOURS,
  MORNING_HOURS,
} from '../types';
import {
  formatCompactHourRange,
  formatDisplayDate,
  formatExactDateTime,
  formatHourRange,
  getTodayISO,
} from '../lib/validation';

const MAX_SLOTS_PER_BOOKING = 16;

const WALK_IN_PAYMENT_METHODS = [
  'Cash (Front Desk)',
  'GCash (In-Person)',
  'MariBank (In-Person)',
];

const EDIT_PAYMENT_METHODS = [
  'GCash',
  'MariBank',
  'Cash (Front Desk)',
  'GCash (In-Person)',
  'MariBank (In-Person)',
];

interface SlotKeyItem {
  courtId: string;
  hour: number;
}

function slotKey(courtId: string, hour: number): string {
  return `${courtId}::${hour}`;
}

interface CourtSlotPickerProps {
  courts: Court[];
  date: string;
  allBlocks: BlockedSlot[];
  allBookings: Booking[];
  selectedSlots: SlotKeyItem[];
  excludeBookingId?: string;
  skipConflictCheck?: boolean;
  onToggleSlot: (courtId: string, hour: number) => void;
  onClear: () => void;
}

function CourtSlotPicker({
  courts,
  date,
  allBlocks,
  allBookings,
  selectedSlots,
  excludeBookingId,
  skipConflictCheck = false,
  onToggleSlot,
  onClear,
}: CourtSlotPickerProps) {
  const selectedSet = useMemo(
    () => new Set(selectedSlots.map((s) => slotKey(s.courtId, s.hour))),
    [selectedSlots],
  );

  const blockMap = useMemo(() => {
    const map = new Map<string, BlockedSlot>();
    for (const block of allBlocks) {
      if (block.date === date) {
        map.set(slotKey(block.courtId, block.hour), block);
      }
    }
    return map;
  }, [allBlocks, date]);

  const conflictMap = useMemo(() => {
    const map = new Map<string, Booking>();
    if (skipConflictCheck) return map;
    for (const b of allBookings) {
      if (b.status === 'Cancelled' || b.date !== date) continue;
      if (excludeBookingId && b.id === excludeBookingId) continue;
      for (const s of b.slots) {
        map.set(slotKey(s.courtId, s.hour), b);
      }
    }
    return map;
  }, [allBookings, date, excludeBookingId, skipConflictCheck]);

  const activeCourts = courts.filter((c) => c.active);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-forest-800/75">
          <span className="font-bold text-forest-900">
            Select Time Slots ({selectedSlots.length}/{MAX_SLOTS_PER_BOOKING})
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-white border border-forest-800/20 inline-block" />
            Open
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-forest-800 inline-block" />
            Selected
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-sm bg-cream-200 border border-forest-800/15 inline-block" />
            Taken / Blocked
          </span>
        </div>
        {selectedSlots.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="text-[11px] font-extrabold text-clay-600 hover:underline cursor-pointer"
          >
            Clear selection
          </button>
        )}
      </div>

      {activeCourts.length === 0 ? (
        <div className="bg-white border border-forest-800/10 rounded-xl p-4 text-center text-xs font-semibold text-forest-800/65">
          No active courts available. Enable a court in Venue Settings first.
        </div>
      ) : (
        <div className="space-y-2.5 max-h-[38dvh] overflow-y-auto pr-0.5">
          {activeCourts.map((court) => (
            <div
              key={court.id}
              className="bg-white border border-forest-800/12 rounded-2xl p-2.5 sm:p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-forest-950 truncate">{court.name}</p>
                  <p className="text-[10.5px] font-semibold text-forest-800/65">{court.type}</p>
                </div>
                <span className="text-xs font-extrabold text-sage-600 tabular-nums shrink-0">
                  ₱{court.rate}/hr
                </span>
              </div>

              {([
                ['Morning · 5 AM – 8 AM', MORNING_HOURS],
                ['Afternoon & Evening · 4 PM – 12 AM', EVENING_HOURS],
              ] as const).map(([sessionLabel, sessionHours]) => (
                <div key={sessionLabel} className="space-y-1">
                  <p className="text-[9.5px] font-extrabold uppercase tracking-wider text-forest-800/60">
                    {sessionLabel}
                  </p>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                    {sessionHours.map((h) => {
                      const key = slotKey(court.id, h);
                      const isSelected = selectedSet.has(key);
                      const block = blockMap.get(key);
                      const conflict = conflictMap.get(key);
                      const unavailable = Boolean(!isSelected && (block || conflict));
                      const firstName = conflict ? conflict.playerName.split(' ')[0] : '';

                      return (
                        <button
                          key={key}
                          type="button"
                          disabled={unavailable}
                          title={
                            block
                              ? `Blocked: ${block.reason}`
                              : conflict
                                ? `${conflict.status} by ${conflict.playerName}`
                                : `${court.name} · ${formatHourRange(h)} (₱${court.rate})`
                          }
                          onClick={() => onToggleSlot(court.id, h)}
                          className={`px-2 py-1.5 rounded-xl border text-left transition flex flex-col justify-center min-h-[42px] ${
                            isSelected
                              ? 'bg-forest-800 border-forest-900 text-cream-50 shadow-sm cursor-pointer'
                              : unavailable
                                ? 'bg-cream-100 border-forest-800/8 text-forest-800/45 cursor-not-allowed'
                                : 'bg-cream-50/70 hover:bg-sage-100/70 border-forest-800/15 text-forest-950 cursor-pointer'
                          }`}
                        >
                          <span className="flex items-center justify-between gap-1 text-[10.5px] sm:text-[11px] font-extrabold tabular-nums leading-tight whitespace-nowrap">
                            <span>{formatCompactHourRange(h)}</span>
                            {isSelected && <Check className="w-3 h-3 shrink-0" />}
                          </span>
                          <span
                            className={`text-[9.5px] font-semibold truncate leading-tight mt-0.5 ${
                              isSelected
                                ? 'text-cream-100/90'
                                : unavailable
                                  ? 'text-forest-800/45'
                                  : 'text-forest-800/60'
                            }`}
                          >
                            {isSelected
                              ? `₱${court.rate}`
                              : block
                                ? 'Blocked'
                                : conflict
                                  ? firstName || 'Booked'
                                  : 'Open'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- Receipt Inspector & Quick Edit Modal ---------- */
interface InspectorModalProps {
  booking: Booking | null;
  courts: Court[];
  allBlocks: BlockedSlot[];
  allBookings: Booking[];
  initialEditMode?: boolean;
  receiptLoading?: boolean;
  receiptError?: string | null;
  onRetryReceipt?: () => void;
  busy: boolean;
  onApprove: (booking: Booking) => void;
  onReject: (booking: Booking) => void;
  onUpdateBooking: (
    bookingId: string,
    payload: {
      playerName: string;
      phone: string;
      email: string;
      notes: string;
      date: string;
      slots: Array<{ courtId: string; hour: number }>;
      paymentMethod: string;
    },
  ) => Promise<void>;
  onClose: () => void;
}

export function InspectorModal({
  booking,
  courts,
  allBlocks,
  allBookings,
  initialEditMode = false,
  receiptLoading = false,
  receiptError = null,
  onRetryReceipt,
  busy,
  onApprove,
  onReject,
  onUpdateBooking,
  onClose,
}: InspectorModalProps) {
  const [editMode, setEditMode] = useState(false);
  const [playerName, setPlayerName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [paymentMethod, setPaymentMethod] = useState('GCash');
  const [selectedSlots, setSelectedSlots] = useState<SlotKeyItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!booking) {
      setEditMode(false);
      setError(null);
      return;
    }
    setPlayerName(booking.playerName);
    setPhone(booking.phone);
    setEmail(booking.email || '');
    setNotes(booking.notes || '');
    setDate(booking.date);
    setPaymentMethod(booking.paymentMethod);
    setSelectedSlots(booking.slots.map((s) => ({ courtId: s.courtId, hour: s.hour })));
    setEditMode(Boolean(initialEditMode));
    setError(null);
  }, [booking?.id, initialEditMode]);

  const courtMap = useMemo(() => new Map(courts.map((c) => [c.id, c])), [courts]);

  const estimatedSubtotal = useMemo(
    () =>
      selectedSlots.reduce((sum, s) => {
        const court = courtMap.get(s.courtId);
        return sum + (court ? court.rate : 0);
      }, 0),
    [selectedSlots, courtMap],
  );

  if (!booking) return null;

  const systemFee = booking.isWalkIn ? 0 : Math.max(0, Number(booking.systemFee) || 0);
  const estimatedTotal = estimatedSubtotal + systemFee;
  const isBusy = busy || saving;

  const paymentOptions = EDIT_PAYMENT_METHODS.includes(paymentMethod)
    ? EDIT_PAYMENT_METHODS
    : [paymentMethod, ...EDIT_PAYMENT_METHODS];

  const enterEditMode = () => {
    setPlayerName(booking.playerName);
    setPhone(booking.phone);
    setEmail(booking.email || '');
    setNotes(booking.notes || '');
    setDate(booking.date);
    setPaymentMethod(booking.paymentMethod);
    setSelectedSlots(booking.slots.map((s) => ({ courtId: s.courtId, hour: s.hour })));
    setError(null);
    setEditMode(true);
  };

  const handleDateChange = (nextDate: string) => {
    setDate(nextDate);
    setError(null);
    if (booking.status === 'Cancelled') return;
    setSelectedSlots((prev) =>
      prev.filter((s) => {
        const blocked = allBlocks.some(
          (b) => b.date === nextDate && b.courtId === s.courtId && b.hour === s.hour,
        );
        if (blocked) return false;
        const taken = allBookings.some(
          (b) =>
            b.id !== booking.id &&
            b.status !== 'Cancelled' &&
            b.date === nextDate &&
            b.slots.some((bs) => bs.courtId === s.courtId && bs.hour === s.hour),
        );
        return !taken;
      }),
    );
  };

  const handleToggleSlot = (courtId: string, hour: number) => {
    setError(null);
    setSelectedSlots((prev) => {
      const exists = prev.some((s) => s.courtId === courtId && s.hour === hour);
      if (exists) {
        return prev.filter((s) => !(s.courtId === courtId && s.hour === hour));
      }
      if (prev.length >= MAX_SLOTS_PER_BOOKING) {
        setError(`Maximum of ${MAX_SLOTS_PER_BOOKING} time slots per booking.`);
        return prev;
      }
      return [...prev, { courtId, hour }].sort(
        (a, b) => a.courtId.localeCompare(b.courtId) || a.hour - b.hour,
      );
    });
  };

  const handleSaveChanges = async () => {
    setError(null);
    if (!playerName.trim()) {
      setError('Player name cannot be empty.');
      return;
    }
    if (!date) {
      setError('Please pick a valid play date.');
      return;
    }
    if (selectedSlots.length === 0) {
      setError('Select at least one court and time slot.');
      return;
    }
    setSaving(true);
    try {
      await onUpdateBooking(booking.id, {
        playerName: playerName.trim(),
        phone: phone.trim(),
        email: email.trim(),
        notes: notes.trim(),
        date,
        slots: selectedSlots,
        paymentMethod,
      });
      setEditMode(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update booking.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-forest-950/75 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4"
      onClick={() => {
        if (!isBusy) onClose();
      }}
    >
      <div
        className={`bg-cream-50 border border-forest-800/15 rounded-2xl sm:rounded-3xl ${
          editMode ? 'max-w-2xl' : 'max-w-md'
        } w-full max-h-[92dvh] overflow-y-auto p-3.5 sm:p-6 shadow-float space-y-3 sm:space-y-4 animate-fade-in`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0">
            <span className="font-mono text-[11px] sm:text-xs font-extrabold text-sage-600 block">
              {booking.id} · {editMode ? 'Quick Edit Mode' : booking.paymentMethod}
            </span>
            <h3 className="font-display font-bold text-base sm:text-xl text-forest-950 break-words tabular-nums">
              {editMode
                ? `Edit ${booking.playerName}`
                : `${booking.playerName} (₱${booking.total})`}
            </h3>
            {!editMode && (
              <>
                <p className="text-[11px] sm:text-xs text-forest-800/75 tabular-nums">
                  {booking.phone}
                </p>
                <p className="text-[10.5px] sm:text-[11px] font-semibold text-forest-800/65 tabular-nums">
                  Booked {formatExactDateTime(booking.createdAt)}
                </p>
              </>
            )}
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              if (!isBusy) onClose();
            }}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-cream-200 hover:bg-cream-300 disabled:opacity-40 text-forest-950 flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="Close inspector"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!editMode ? (
          <>
            <div className="bg-white border border-forest-800/10 rounded-2xl p-2 sm:p-3 text-center">
              {booking.receiptData ? (
                <img
                  src={booking.receiptData}
                  alt="Customer payment receipt"
                  className="max-h-52 sm:max-h-72 mx-auto rounded-xl border border-forest-800/10 object-contain"
                />
              ) : receiptLoading ? (
                <div className="py-6 sm:py-8 space-y-2">
                  <div className="w-7 h-7 mx-auto rounded-full border-2 border-forest-800/20 border-t-forest-800 animate-spin" />
                  <p className="text-xs font-bold text-forest-800/65">Loading payment receipt…</p>
                </div>
              ) : receiptError ? (
                <div className="py-5 sm:py-6 space-y-2">
                  <p className="text-xs font-bold text-clay-600">{receiptError}</p>
                  {onRetryReceipt && (
                    <button
                      type="button"
                      onClick={onRetryReceipt}
                      className="px-3 py-1.5 rounded-lg bg-cream-200 hover:bg-cream-300 text-forest-950 text-[11px] font-extrabold cursor-pointer"
                    >
                      Retry Loading Receipt
                    </button>
                  )}
                </div>
              ) : (
                <div className="py-5 sm:py-6 text-xs font-bold text-forest-800/60">
                  {booking.isWalkIn
                    ? 'Walk-In Front Desk Payment (No screenshot required)'
                    : 'No image receipt attached'}
                </div>
              )}
            </div>

            <div className="bg-white border border-forest-800/10 rounded-2xl p-3 sm:p-3.5 text-[11.5px] sm:text-xs text-forest-900 space-y-1 sm:space-y-1.5">
              <p>
                <strong>Play Date:</strong> {formatDisplayDate(booking.date)}
              </p>
              <p>
                <strong>Booked At:</strong> {formatExactDateTime(booking.createdAt)}
              </p>
              <p>
                <strong>Slots ({booking.slots.length} hr{booking.slots.length === 1 ? '' : 's'}):</strong>{' '}
                {booking.slots.map((s) => `${s.courtName} (${formatHourRange(s.hour)})`).join(', ')}
              </p>
              <p>
                <strong>Email:</strong> {booking.email || 'None'}
              </p>
              <p>
                <strong>Notes:</strong> {booking.notes || 'None'}
              </p>
              <p>
                <strong>Status:</strong> {booking.status}
                {booking.stampAwarded ? ' · +1 Stamp Awarded' : ''}
              </p>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={enterEditMode}
                className="tap-target w-full py-2.5 rounded-xl bg-white hover:bg-cream-100 disabled:opacity-50 text-forest-950 border border-forest-800/15 text-xs font-extrabold transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit Booking Details & Slots
              </button>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={isBusy || booking.status === 'Cancelled'}
                  onClick={() => onReject(booking)}
                  className="tap-target py-2.5 rounded-xl bg-clay-100 hover:bg-clay-500 hover:text-white disabled:opacity-50 text-clay-600 text-xs font-extrabold transition cursor-pointer"
                >
                  Reject / Cancel
                </button>
                <button
                  type="button"
                  disabled={isBusy || booking.status === 'Confirmed'}
                  onClick={() => onApprove(booking)}
                  className="tap-target py-2.5 rounded-xl bg-forest-800 hover:bg-forest-900 disabled:opacity-50 text-cream-50 text-xs font-extrabold transition cursor-pointer"
                >
                  Approve Payment
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold text-forest-900 mb-1">Player Name *</label>
                <input
                  type="text"
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  placeholder="Player full name"
                  className="tap-target w-full bg-white border border-forest-800/15 rounded-xl px-3 py-2 text-base sm:text-sm text-forest-950"
                />
              </div>
              <div>
                <label className="block font-bold text-forest-900 mb-1">
                  {booking.isWalkIn ? 'Mobile / Contact' : 'Mobile Number *'}
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder={booking.isWalkIn ? 'Front Desk or 09XXXXXXXXX' : '+63 9XX XXX XXXX'}
                  className="tap-target w-full bg-white border border-forest-800/15 rounded-xl px-3 py-2 text-base sm:text-sm text-forest-950"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-bold text-forest-900 mb-1">Play Date *</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => handleDateChange(e.target.value)}
                  className="tap-target w-full bg-white border border-forest-800/15 rounded-xl px-3 py-2 text-base sm:text-sm text-forest-950"
                />
              </div>
              <div>
                <label className="block font-bold text-forest-900 mb-1">Payment Method</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  className="tap-target w-full bg-white border border-forest-800/15 rounded-xl px-3 py-2.5 text-base sm:text-sm text-forest-950"
                >
                  {paymentOptions.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {!booking.isWalkIn && (
                <div>
                  <label className="block font-bold text-forest-900 mb-1">Email (optional)</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="player@email.com"
                    className="tap-target w-full bg-white border border-forest-800/15 rounded-xl px-3 py-2 text-base sm:text-sm text-forest-950"
                  />
                </div>
              )}
              <div className={booking.isWalkIn ? 'sm:col-span-2' : ''}>
                <label className="block font-bold text-forest-900 mb-1">Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional admin or player notes"
                  className="tap-target w-full bg-white border border-forest-800/15 rounded-xl px-3 py-2 text-base sm:text-sm text-forest-950"
                />
              </div>
            </div>

            <CourtSlotPicker
              courts={courts}
              date={date}
              allBlocks={allBlocks}
              allBookings={allBookings}
              selectedSlots={selectedSlots}
              excludeBookingId={booking.id}
              skipConflictCheck={booking.status === 'Cancelled'}
              onToggleSlot={handleToggleSlot}
              onClear={() => setSelectedSlots([])}
            />

            {error && (
              <p className="text-xs font-bold text-clay-600 bg-clay-100 px-3 py-2 rounded-xl">
                {error}
              </p>
            )}

            <div className="bg-white border border-forest-800/12 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="space-y-0.5 tabular-nums">
                <p className="text-[11px] font-bold text-forest-800/70">
                  {selectedSlots.length} hr{selectedSlots.length === 1 ? '' : 's'} selected
                  {systemFee > 0 ? ` · +₱${systemFee} system fee` : ''}
                </p>
                <p className="font-display font-extrabold text-base text-forest-950">
                  Updated Total: ₱{estimatedTotal}
                </p>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setError(null);
                    setEditMode(false);
                  }}
                  className="tap-target px-4 py-2 rounded-xl bg-cream-200 hover:bg-cream-300 disabled:opacity-50 text-forest-950 text-xs font-extrabold cursor-pointer"
                >
                  Cancel Edit
                </button>
                <button
                  type="button"
                  disabled={saving || selectedSlots.length === 0}
                  onClick={handleSaveChanges}
                  className="tap-target px-4 py-2 rounded-xl bg-forest-800 hover:bg-forest-900 disabled:opacity-50 text-cream-50 text-xs font-extrabold cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- Multi-Hour Walk-In Booking Modal ---------- */
interface WalkInModalProps {
  open: boolean;
  courts: Court[];
  allBlocks: BlockedSlot[];
  allBookings: Booking[];
  onSaveWalkIn: (params: {
    playerName: string;
    phone?: string;
    notes?: string;
    date: string;
    slots: Array<{ courtId: string; hour: number }>;
    method: string;
  }) => Promise<void>;
  onClose: () => void;
}

export function WalkInModal({
  open,
  courts,
  allBlocks,
  allBookings,
  onSaveWalkIn,
  onClose,
}: WalkInModalProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [selectedSlots, setSelectedSlots] = useState<SlotKeyItem[]>([]);
  const [method, setMethod] = useState(WALK_IN_PAYMENT_METHODS[0]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const prevOpenRef = useRef(false);

  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (!justOpened) return;
    setName('');
    setPhone('');
    setNotes('');
    setDate(getTodayISO());
    setSelectedSlots([]);
    setMethod(WALK_IN_PAYMENT_METHODS[0]);
    setError(null);
  }, [open]);

  const courtMap = useMemo(() => new Map(courts.map((c) => [c.id, c])), [courts]);

  const subtotal = useMemo(
    () =>
      selectedSlots.reduce((sum, s) => {
        const court = courtMap.get(s.courtId);
        return sum + (court ? court.rate : 0);
      }, 0),
    [selectedSlots, courtMap],
  );

  if (!open) return null;

  const handleDateChange = (nextDate: string) => {
    setDate(nextDate);
    setError(null);
    setSelectedSlots((prev) =>
      prev.filter((s) => {
        const blocked = allBlocks.some(
          (b) => b.date === nextDate && b.courtId === s.courtId && b.hour === s.hour,
        );
        if (blocked) return false;
        const taken = allBookings.some(
          (b) =>
            b.status !== 'Cancelled' &&
            b.date === nextDate &&
            b.slots.some((bs) => bs.courtId === s.courtId && bs.hour === s.hour),
        );
        return !taken;
      }),
    );
  };

  const handleToggleSlot = (courtId: string, hour: number) => {
    setError(null);
    setSelectedSlots((prev) => {
      const exists = prev.some((s) => s.courtId === courtId && s.hour === hour);
      if (exists) {
        return prev.filter((s) => !(s.courtId === courtId && s.hour === hour));
      }
      if (prev.length >= MAX_SLOTS_PER_BOOKING) {
        setError(`Maximum of ${MAX_SLOTS_PER_BOOKING} time slots per walk-in booking.`);
        return prev;
      }
      return [...prev, { courtId, hour }].sort(
        (a, b) => a.courtId.localeCompare(b.courtId) || a.hour - b.hour,
      );
    });
  };

  const handleSubmit = async () => {
    setError(null);
    if (!name.trim() || !date) {
      setError('Please enter the player name and play date.');
      return;
    }
    if (selectedSlots.length === 0) {
      setError('Tap one or more open time slots to book.');
      return;
    }
    setSaving(true);
    try {
      await onSaveWalkIn({
        playerName: name.trim(),
        phone: phone.trim() || undefined,
        notes: notes.trim() || undefined,
        date,
        slots: selectedSlots,
        method,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save walk-in booking.');
    } finally {
      setSaving(false);
    }
  };

  const slotSummary = selectedSlots
    .map((s) => {
      const c = courtMap.get(s.courtId);
      return `${c?.name || s.courtId} (${formatCompactHourRange(s.hour)})`;
    })
    .join(', ');

  return (
    <div
      className="fixed inset-0 z-50 bg-forest-950/65 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-4"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        className="bg-cream-50 border border-forest-800/15 rounded-2xl sm:rounded-3xl max-w-2xl w-full max-h-[92dvh] overflow-y-auto p-3.5 sm:p-6 shadow-float space-y-3 sm:space-y-4 animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-base sm:text-lg text-forest-950">
              Add Walk-In Booking
            </h3>
            <p className="text-[11px] font-semibold text-forest-800/70">
              Tap multiple hours or courts to record a single walk-in reservation.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              if (!saving) onClose();
            }}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-cream-200 hover:bg-cream-300 disabled:opacity-40 text-forest-950 flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="Close walk-in modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5 sm:space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block font-bold text-forest-900 mb-1">Player Name *</label>
              <input
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Marco Reyes"
                className="tap-target w-full bg-white border border-forest-800/15 rounded-xl px-3 py-2 text-base sm:text-sm text-forest-950"
              />
            </div>
            <div>
              <label className="block font-bold text-forest-900 mb-1">
                Mobile / Contact (optional)
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="09XXXXXXXXX or Front Desk"
                className="tap-target w-full bg-white border border-forest-800/15 rounded-xl px-3 py-2 text-base sm:text-sm text-forest-950"
              />
              <p className="text-[10.5px] font-semibold text-forest-800/65 mt-1">
                Enter a 10-digit PH mobile (09XXXXXXXXX) to auto-register &amp; award +1 stamp.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="block font-bold text-forest-900 mb-1">Play Date *</label>
              <input
                type="date"
                value={date}
                onChange={(e) => handleDateChange(e.target.value)}
                className="tap-target w-full bg-white border border-forest-800/15 rounded-xl px-3 py-2 text-base sm:text-sm text-forest-950"
              />
            </div>
            <div>
              <label className="block font-bold text-forest-900 mb-1">Payment Method</label>
              <select
                value={method}
                onChange={(e) => setMethod(e.target.value)}
                className="tap-target w-full bg-white border border-forest-800/15 rounded-xl px-3 py-2.5 text-base sm:text-sm text-forest-950"
              >
                {WALK_IN_PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-bold text-forest-900 mb-1">Notes (optional)</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Paid in cash"
                className="tap-target w-full bg-white border border-forest-800/15 rounded-xl px-3 py-2 text-base sm:text-sm text-forest-950"
              />
            </div>
          </div>

          <CourtSlotPicker
            courts={courts}
            date={date}
            allBlocks={allBlocks}
            allBookings={allBookings}
            selectedSlots={selectedSlots}
            onToggleSlot={handleToggleSlot}
            onClear={() => setSelectedSlots([])}
          />
        </div>

        {error && (
          <p className="text-xs font-bold text-clay-600 bg-clay-100 px-3 py-2 rounded-xl">{error}</p>
        )}

        <div className="bg-white border border-forest-800/12 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="min-w-0 space-y-0.5 tabular-nums">
            <p className="font-display font-extrabold text-base text-forest-950">
              {selectedSlots.length} hr{selectedSlots.length === 1 ? '' : 's'} · ₱{subtotal}
            </p>
            <p className="text-[11px] font-semibold text-forest-800/70 truncate">
              {selectedSlots.length > 0 ? slotSummary : 'No time slots selected yet'}
            </p>
          </div>
          <div className="flex justify-end gap-2 shrink-0">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="tap-target px-4 py-2 rounded-xl bg-cream-200 hover:bg-cream-300 disabled:opacity-50 text-forest-950 text-xs font-extrabold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || selectedSlots.length === 0}
              onClick={handleSubmit}
              className="tap-target px-4 py-2 rounded-xl bg-forest-800 hover:bg-forest-900 disabled:opacity-50 text-cream-50 text-xs font-extrabold cursor-pointer"
            >
              {saving
                ? 'Saving...'
                : selectedSlots.length > 0
                  ? `Confirm ${selectedSlots.length} hr${selectedSlots.length === 1 ? '' : 's'} (₱${subtotal})`
                  : 'Confirm Walk-In'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
