import {
  ArrowLeft,
  Award,
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Gift,
  Info,
  LogOut,
  RefreshCw,
  Search,
  Ticket,
  UserPlus,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { TCLogoMark } from './BrandMark';
import {
  type BlockedSlot,
  type Booking,
  type Court,
  type CustomerIdentity,
  type CustomerStampSummary,
  type CustomerTab,
  HOURS,
  type HistoryFilter,
  type PromoVoucherClaim,
  type SelectedSlotDraft,
  type Settings,
  type SlotAvailability,
  STAMP_GOAL,
  type TimeFilter,
} from '../types';
import {
  addDaysISO,
  formatDisplayDate,
  formatExactDateTime,
  formatHourRange,
  formatShortHour,
  getTodayISO,
  isBookingActive,
  isBookingCompleted,
  normalizePHMobile,
} from '../lib/validation';

interface CustomerViewProps {
  savedCustomer: CustomerIdentity | null;
  stampSummary: CustomerStampSummary | null;
  passingVoucher: boolean;
  tab: CustomerTab;
  courts: Court[];
  settings: Settings;
  selectedDate: string;
  dateBlocks: BlockedSlot[];
  dateLocks: SlotAvailability[];
  userBookings: Booking[];
  bookingsLoading: boolean;
  refreshingSchedule: boolean;
  lookupError: string | null;
  pendingRegistration: { name: string; phone: string } | null;
  registeringCustomer: boolean;
  selectedSlots: SelectedSlotDraft[];
  onTabChange: (tab: CustomerTab) => void;
  onDateChange: (iso: string) => void;
  onOpenCalendar: () => void;
  onToggleSlot: (courtId: string, hour: number) => void;
  onClearSlots: () => void;
  onOpenCheckout: () => void;
  onOpenVenueInfo: () => void;
  onOpenPromoPopup: () => void;
  onPassVoucherToAdmin: () => Promise<void>;
  onRefreshSchedule: () => Promise<void>;
  onBackToLobby: () => void;
  onLookupBookings: (name: string, phone: string) => Promise<void>;
  onRegisterCustomer: (name: string, phone: string) => Promise<void>;
  onDismissPendingRegistration: () => void;
  onLogoutCustomer: () => void;
  onOpenBookingPass: (booking: Booking) => void;
  onNotify: (msg: string) => void;
}

export function CustomerView({
  savedCustomer,
  stampSummary,
  passingVoucher,
  tab,
  courts,
  settings,
  selectedDate,
  dateBlocks,
  dateLocks,
  userBookings,
  bookingsLoading,
  refreshingSchedule,
  lookupError,
  pendingRegistration,
  registeringCustomer,
  selectedSlots,
  onTabChange,
  onDateChange,
  onOpenCalendar,
  onToggleSlot,
  onClearSlots,
  onOpenCheckout,
  onOpenVenueInfo,
  onOpenPromoPopup,
  onPassVoucherToAdmin,
  onRefreshSchedule,
  onBackToLobby,
  onLookupBookings,
  onRegisterCustomer,
  onDismissPendingRegistration,
  onLogoutCustomer,
  onOpenBookingPass,
  onNotify,
}: CustomerViewProps) {
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('all');
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('upcoming');
  const [mobileCourtId, setMobileCourtId] = useState<string>(courts[0]?.id || '');
  const [lookupName, setLookupName] = useState(savedCustomer?.name || '');
  const [lookupPhone, setLookupPhone] = useState(savedCustomer?.phone || '');
  const [isPhone, setIsPhone] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 639px)').matches : false,
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const update = () => setIsPhone(mq.matches);
    update();
    if (mq.addEventListener) {
      mq.addEventListener('change', update);
      return () => mq.removeEventListener('change', update);
    }
    mq.addListener(update);
    return () => mq.removeListener(update);
  }, []);

  useEffect(() => {
    if (!courts.length) return;
    if (!mobileCourtId || !courts.some((c) => c.id === mobileCourtId)) {
      setMobileCourtId(courts[0].id);
    }
  }, [courts, mobileCourtId]);

  useEffect(() => {
    if (savedCustomer) {
      setLookupName(savedCustomer.name);
      setLookupPhone(savedCustomer.phone);
    } else {
      setLookupName('');
      setLookupPhone('');
    }
  }, [savedCustomer]);

  const [clock, setClock] = useState(() => ({
    today: getTodayISO(),
    nowHour: new Date().getHours(),
  }));

  useEffect(() => {
    const id = window.setInterval(() => {
      const nextToday = getTodayISO();
      const nextHour = new Date().getHours();
      setClock((prev) =>
        prev.today === nextToday && prev.nowHour === nextHour
          ? prev
          : { today: nextToday, nowHour: nextHour },
      );
    }, 60000);
    return () => window.clearInterval(id);
  }, []);

  const { today, nowHour } = clock;
  const activeCount = userBookings.filter((b) => isBookingActive(b, today, nowHour)).length;
  const completedCount = userBookings.filter((b) => isBookingCompleted(b, today, nowHour)).length;
  const voucherHistory: PromoVoucherClaim[] = stampSummary?.voucherHistory ?? [];

  const getSlotStatus = (court: Court, hour: number) => {
    if (!court.active) return { status: 'Closed' as const, label: 'Closed' };
    const blk = dateBlocks.find((b) => b.courtId === court.id && b.hour === hour);
    if (blk) return { status: 'Blocked' as const, label: blk.reason || 'Blocked' };
    const lock = dateLocks.find((l) => l.courtId === court.id && l.hour === hour);
    if (lock) {
      return {
        status: lock.status,
        label: lock.status === 'Verifying' ? 'Verifying' : 'Reserved',
      };
    }
    return { status: 'Available' as const, label: `₱${court.rate}` };
  };

  const handleShiftDay = (delta: number) => {
    const next = addDaysISO(selectedDate, delta);
    if (next < today) {
      onNotify('Past dates cannot be booked.');
      return;
    }
    onDateChange(next);
  };

  const handleLookupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const digits = normalizePHMobile(lookupPhone);
    if (!lookupName.trim() || digits.length !== 10 || !digits.startsWith('9')) {
      onNotify('Enter your full name and 10-digit PH mobile number (e.g. 9171234567).');
      return;
    }
    await onLookupBookings(lookupName.trim(), digits);
  };

  const activeMobileCourtId = courts.some((c) => c.id === mobileCourtId)
    ? mobileCourtId
    : courts[0]?.id || '';
  const visibleCourts = isPhone ? courts.filter((c) => c.id === activeMobileCourtId) : courts;
  const colCount = Math.max(1, visibleCourts.length);
  const gridTemplate = isPhone
    ? `56px repeat(${colCount}, minmax(0, 1fr))`
    : `88px repeat(${colCount}, minmax(180px, 1fr))`;

  const filteredHours = HOURS.filter((h) => {
    if (timeFilter === 'morning') return h >= 5 && h < 8;
    if (timeFilter === 'afternoon') return h >= 16 && h < 18;
    if (timeFilter === 'evening') return h >= 18 && h <= 23;
    return true;
  });

  const subtotal = selectedSlots.reduce((sum, s) => {
    const c = courts.find((x) => x.id === s.courtId);
    return sum + (c?.rate ?? 150);
  }, 0);

  const filteredBookings = userBookings.filter((b) => {
    if (historyFilter === 'upcoming') return isBookingActive(b, today, nowHour);
    if (historyFilter === 'past') {
      return b.status === 'Cancelled' || isBookingCompleted(b, today, nowHour);
    }
    return true;
  });

  type HistoryFeedItem =
    | { kind: 'booking'; sortKey: string; booking: Booking }
    | { kind: 'voucher'; sortKey: string; claim: PromoVoucherClaim };

  const historyItems: HistoryFeedItem[] = [
    ...filteredBookings.map(
      (booking): HistoryFeedItem => ({
        kind: 'booking',
        sortKey: booking.createdAt || `${booking.date}T00:00:00.000Z`,
        booking,
      }),
    ),
    ...(historyFilter === 'past' || historyFilter === 'all'
      ? voucherHistory.map(
          (claim): HistoryFeedItem => ({
            kind: 'voucher',
            sortKey: claim.resolvedAt || claim.submittedAt || '',
            claim,
          }),
        )
      : []),
  ].sort((a, b) => b.sortKey.localeCompare(a.sortKey));

  const pastTotalCount =
    userBookings.filter((b) => b.status === 'Cancelled' || isBookingCompleted(b, today, nowHour))
      .length + voucherHistory.length;

  return (
    <section
      id="phase-customer"
      className="min-h-screen desktop-fit-screen flex flex-col bg-cream-50"
    >
      {/* Header */}
      <header className="sticky top-0 lg:static shrink-0 z-40 bg-forest-800 text-cream-50 border-b border-forest-900 shadow-sm">
        <div className="desktop-16-9-rail px-3 sm:px-6 h-13 sm:h-15 flex items-center justify-between sm:grid sm:grid-cols-[1fr_auto_1fr] gap-2 sm:gap-4 animate-portal-header">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToLobby}
              className="h-9 px-2.5 sm:px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-[11.5px] sm:text-xs font-bold text-cream-100 transition cursor-pointer inline-flex items-center gap-1.5 shrink-0"
              aria-label="Back to Lobby"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Lobby</span>
            </button>
            <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
              <TCLogoMark className="h-7 sm:h-9 w-auto shrink-0" label="The Courtside" />
              <span className="font-sans text-xs sm:text-sm font-bold text-cream-100/95 tracking-wide whitespace-nowrap">
                Booking
              </span>
            </div>
          </div>

          <nav className="hidden sm:flex items-center gap-1 bg-forest-900/70 p-1 rounded-xl border border-white/10 shrink-0 justify-self-center">
            <button
              type="button"
              onClick={() => onTabChange('book')}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap cursor-pointer inline-flex items-center gap-1.5 ${
                tab === 'book'
                  ? 'bg-cream-50 text-forest-950 shadow-sm'
                  : 'text-cream-100/80 hover:text-cream-50'
              }`}
            >
              {tab === 'book' && (
                <span className="w-1.5 h-1.5 rounded-full bg-tangerine-500 shrink-0" aria-hidden="true" />
              )}
              <span>Book a Court</span>
            </button>
            <button
              type="button"
              onClick={() => onTabChange('bookings')}
              className={`px-4 py-1.5 rounded-lg text-xs font-bold transition inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                tab === 'bookings'
                  ? 'bg-cream-50 text-forest-950 shadow-sm'
                  : 'text-cream-100/80 hover:text-cream-50'
              }`}
            >
              {tab === 'bookings' && (
                <span className="w-1.5 h-1.5 rounded-full bg-tangerine-500 shrink-0" aria-hidden="true" />
              )}
              <span>My Schedule &amp; History</span>
              {activeCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-tangerine-500 text-white text-[10px] font-extrabold tabular-nums">
                  {activeCount}
                </span>
              )}
            </button>
          </nav>

          <div className="flex items-center justify-end sm:justify-self-end shrink-0">
            <button
              type="button"
              onClick={onOpenVenueInfo}
              className="w-9 h-9 sm:w-auto sm:px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-cream-100 transition cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0"
              title="Club Info & Rules"
              aria-label="Club Info & Rules"
            >
              <Info className="w-4 h-4 shrink-0" />
              <span className="hidden md:inline text-xs font-bold whitespace-nowrap">Club Info</span>
            </button>
          </div>
        </div>
      </header>

      <main
        className={`flex-1 min-h-0 flex flex-col desktop-16-9-rail w-full px-3 sm:px-6 pt-3 sm:pt-4 lg:py-3.5 lg:overflow-hidden animate-portal-content ${
          tab === 'book' && selectedSlots.length > 0
            ? 'pb-[calc(9.5rem+env(safe-area-inset-bottom,0px))] sm:pb-24 lg:pb-3.5'
            : 'pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] sm:pb-12 lg:pb-3.5'
        }`}
      >
        {tab === 'book' ? (
          <div className="flex-1 min-h-0 flex flex-col gap-2.5 sm:gap-3">
            {/* Control Bar */}
            <div className="glass-white rounded-2xl sm:rounded-3xl p-2.5 sm:p-4 lg:px-4 lg:py-3 shadow-card space-y-2 sm:space-y-3 lg:space-y-2.5 shrink-0">
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center justify-between gap-2 sm:gap-3">
                <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={onOpenCalendar}
                    className="h-10 sm:h-11 w-full sm:w-auto sm:order-2 inline-flex items-center justify-between sm:justify-start gap-2 px-2.5 sm:px-3.5 rounded-xl bg-cream-50 hover:bg-cream-200/70 border border-forest-800/15 transition cursor-pointer group min-w-0"
                    title="Pick any date from calendar"
                  >
                    <span className="font-display font-bold text-sm sm:text-xl text-forest-950 truncate">
                      {selectedDate === today
                        ? `Today, ${formatDisplayDate(selectedDate).split(', ')[1]}`
                        : formatDisplayDate(selectedDate)}
                    </span>
                    <span className="w-6 h-6 sm:w-8 sm:h-8 rounded-lg bg-forest-800 text-cream-50 flex items-center justify-center shrink-0">
                      <Calendar className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </span>
                  </button>

                  <div className="flex items-center gap-1.5 sm:order-1">
                    <button
                      type="button"
                      onClick={() => onDateChange(today)}
                      className="h-9 sm:h-10 flex-1 sm:flex-initial px-2.5 sm:px-3.5 rounded-xl border-2 border-forest-800 text-forest-900 hover:bg-forest-800 hover:text-cream-50 text-[11px] sm:text-xs font-extrabold transition cursor-pointer whitespace-nowrap"
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => handleShiftDay(-1)}
                      className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-cream-100 hover:bg-cream-200 text-forest-900 flex items-center justify-center transition cursor-pointer shrink-0"
                      aria-label="Previous Day"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleShiftDay(1)}
                      className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-cream-100 hover:bg-cream-200 text-forest-900 flex items-center justify-center transition cursor-pointer shrink-0"
                      aria-label="Next Day"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] font-bold text-forest-900/80">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-md bg-sage-100 border border-sage-500" />
                    Available
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-md bg-forest-800 ring-1 ring-tangerine-500" />
                    Selected
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-md bg-amberwarm-100 border border-amberwarm-600/40" />
                    Verifying
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded-md bg-cream-200 border border-forest-800/15" />
                    Reserved
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-forest-800/10">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 max-w-full">
                  {(
                    [
                      ['all', 'All Hours'],
                      ['morning', 'Morning (5AM–8AM)'],
                      ['afternoon', 'Afternoon (4PM–6PM)'],
                      ['evening', 'Evening (6PM–12AM)'],
                    ] as Array<[TimeFilter, string]>
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setTimeFilter(key)}
                      className={`min-h-[36px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-bold transition whitespace-nowrap shrink-0 cursor-pointer ${
                        timeFilter === key
                          ? 'bg-forest-800 text-cream-50 shadow-sm'
                          : 'bg-cream-100 text-forest-900/80 hover:bg-cream-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {courts.length > 0 && (
                  <div className="flex sm:hidden items-center gap-1 bg-cream-100 p-1 rounded-xl w-full overflow-x-auto no-scrollbar">
                    {courts.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setMobileCourtId(c.id)}
                        className={`min-h-[34px] min-w-[84px] flex-1 px-2 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer truncate ${
                          c.id === activeMobileCourtId
                            ? 'bg-forest-800 text-cream-50 shadow-sm'
                            : 'text-forest-900/75'
                        }`}
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Scheduler Table */}
            <div className="glass-white rounded-2xl sm:rounded-3xl shadow-card overflow-hidden flex-1 min-h-0 flex flex-col">
              <div className="flex-1 min-h-0 overflow-x-auto lg:overflow-y-auto">
                <div className="min-w-full w-fit">
                <div
                  className="sticky top-0 z-20 grid bg-forest-800 text-cream-50 border-b border-forest-900"
                  style={{ gridTemplateColumns: gridTemplate }}
                >
                <div className="py-2 sm:py-2.5 px-2 sm:px-3 text-[10.5px] sm:text-[11px] font-extrabold uppercase tracking-wider text-cream-200/80 flex items-center">
                  Time
                </div>
                {visibleCourts.map((c) => (
                  <div key={c.id} className="py-2.5 sm:py-3 px-2.5 sm:px-4 border-l border-white/10 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-sm sm:text-base text-cream-50 truncate">
                        {c.name}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 tabular-nums ${
                          c.active ? 'bg-cream-200/20 text-cream-100' : 'bg-clay-500/40 text-cream-50'
                        }`}
                      >
                        {c.active ? `₱${c.rate}/hr` : 'Closed'}
                      </span>
                    </div>
                    <p className="text-[10.5px] sm:text-[11px] text-cream-200/75 truncate">{c.type}</p>
                  </div>
                ))}
              </div>

              <div className="divide-y divide-forest-800/8 relative">
                {filteredHours.map((hour, idx) => {
                  const isCurrentHour = selectedDate === today && hour === nowHour;
                  const isPastToday = selectedDate < today || (selectedDate === today && hour < nowHour);
                  const showMorningBanner = timeFilter === 'all' && idx === 0 && hour < 12;
                  const showEveningDivider =
                    idx > 0 && hour - filteredHours[idx - 1] > 1;

                  return (
                    <div key={hour}>
                      {showMorningBanner && (
                        <div className="bg-cream-100/90 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-forest-800/75 border-b border-forest-800/8">
                          Morning Session · 5:00 AM – 8:00 AM
                        </div>
                      )}
                      {showEveningDivider && (
                        <div className="bg-cream-100/90 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-wider text-forest-800/75 border-y border-forest-800/10 flex flex-wrap items-center justify-between gap-2">
                          <span>Afternoon &amp; Evening · 4:00 PM – 12:00 AM</span>
                          <span className="font-semibold normal-case tracking-normal text-forest-800/55">
                            Closed 8:00 AM – 4:00 PM
                          </span>
                        </div>
                      )}
                    <div
                      className={`grid items-center relative ${
                        isCurrentHour ? 'bg-forest-100/40' : ''
                      }`}
                      style={{ gridTemplateColumns: gridTemplate }}
                    >
                      {isCurrentHour && (
                        <div className="absolute left-0 right-0 top-0 h-[2px] bg-tangerine-500 z-10 pointer-events-none" />
                      )}
                      <div className="px-2 sm:px-3 py-2 sm:py-2.5 lg:py-2 text-[11px] sm:text-xs font-extrabold text-forest-900/75 whitespace-nowrap flex flex-col tabular-nums">
                        <span>{formatShortHour(hour)}</span>
                        {isCurrentHour && (
                          <span className="text-[9.5px] font-extrabold text-tangerine-600 uppercase">
                            Now
                          </span>
                        )}
                      </div>

                      {visibleCourts.map((court) => {
                        const info = getSlotStatus(court, hour);
                        const isSelected = selectedSlots.some(
                          (s) => s.courtId === court.id && s.hour === hour,
                        );

                        if (isPastToday && info.status === 'Available') {
                          return (
                            <div key={court.id} className="p-1.5 border-l border-forest-800/8 min-w-0">
                              <div className="h-12 lg:h-11 rounded-xl sm:rounded-2xl bg-cream-100/60 border border-forest-800/6 px-2.5 sm:px-3 flex items-center justify-between gap-2 text-xs text-forest-800/45 font-semibold">
                                <span>Elapsed</span>
                                <span className="text-[10.5px]">Passed</span>
                              </div>
                            </div>
                          );
                        }

                        if (info.status === 'Available') {
                          return (
                            <div key={court.id} className="p-1.5 border-l border-forest-800/8 min-w-0">
                              <button
                                type="button"
                                onClick={() => onToggleSlot(court.id, hour)}
                                className={`w-full h-12 lg:h-11 rounded-xl sm:rounded-2xl px-2.5 sm:px-3.5 text-left transition flex items-center justify-between gap-2 cursor-pointer ${
                                  isSelected
                                    ? 'bg-forest-800 text-cream-50 shadow-card ring-2 ring-tangerine-500/85'
                                    : 'bg-sage-100/80 hover:bg-sage-100 border border-sage-500/30 text-forest-950'
                                }`}
                              >
                                <div className="min-w-0">
                                  <p
                                    className={`text-[10.5px] sm:text-[11px] font-bold truncate tabular-nums ${
                                      isSelected ? 'text-cream-200/85' : 'text-sage-600'
                                    }`}
                                  >
                                    {formatHourRange(hour)}
                                  </p>
                                  <p className="text-xs sm:text-[13px] font-extrabold leading-tight truncate">
                                    {isSelected ? 'Selected ✓' : 'Available'}
                                  </p>
                                </div>
                                <span
                                  className={`px-2 py-0.5 rounded-lg text-[11px] sm:text-xs font-extrabold shrink-0 tabular-nums ${
                                    isSelected
                                      ? 'bg-tangerine-500 text-white shadow-sm'
                                      : 'bg-white/90 text-forest-900'
                                  }`}
                                >
                                  ₱{court.rate}
                                </span>
                              </button>
                            </div>
                          );
                        }

                        if (info.status === 'Verifying') {
                          return (
                            <div key={court.id} className="p-1.5 border-l border-forest-800/8 min-w-0">
                              <div className="h-12 lg:h-11 rounded-xl sm:rounded-2xl bg-amberwarm-100 border border-amberwarm-600/30 px-2.5 sm:px-3.5 flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-[10.5px] sm:text-[11px] font-bold text-amberwarm-600 truncate tabular-nums">
                                    {formatHourRange(hour)}
                                  </p>
                                  <p className="text-xs font-extrabold text-forest-950 truncate">
                                    Verifying
                                  </p>
                                </div>
                                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-white/80 text-amberwarm-600 shrink-0">
                                  Held
                                </span>
                              </div>
                            </div>
                          );
                        }

                        return (
                          <div key={court.id} className="p-1.5 border-l border-forest-800/8 min-w-0">
                            <div className="h-12 lg:h-11 rounded-xl sm:rounded-2xl bg-cream-200/65 border border-forest-800/10 px-2.5 sm:px-3.5 flex items-center justify-between gap-2 text-forest-900/55">
                              <div className="min-w-0">
                                <p className="text-[10.5px] sm:text-[11px] font-semibold truncate tabular-nums">
                                  {formatHourRange(hour)}
                                </p>
                                <p className="text-xs font-extrabold truncate">{info.label}</p>
                              </div>
                              <span className="text-[10px] font-bold uppercase shrink-0">
                                {info.status === 'Blocked'
                                  ? 'Blocked'
                                  : info.status === 'Closed'
                                    ? 'Closed'
                                    : 'Booked'}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    </div>
                  );
                })}
                </div>
                </div>
              </div>
            </div>

            {/* Docked Desktop Checkout Bar inside 16:9 workspace (mobile uses floating bar below) */}
            {selectedSlots.length > 0 && (
              <div className="hidden lg:flex shrink-0 bg-forest-900/95 backdrop-blur-md text-cream-50 border border-white/15 rounded-2xl px-5 py-2.5 shadow-card items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="px-2.5 py-1 rounded-lg bg-tangerine-500 text-white text-xs font-extrabold shrink-0 tabular-nums">
                    {selectedSlots.length} Slot{selectedSlots.length > 1 ? 's' : ''}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs text-cream-100/80 font-medium truncate">
                      {formatDisplayDate(selectedDate)}
                    </p>
                    <p className="font-display font-bold text-base text-cream-50 leading-tight tabular-nums truncate">
                      ₱{subtotal}{' '}
                      <span className="font-sans text-[11px] font-normal text-cream-200/75">
                        + ₱{settings.systemFee} fee
                      </span>
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={onClearSlots}
                    className="h-10 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-cream-100 transition cursor-pointer whitespace-nowrap"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={onOpenCheckout}
                    className="h-10 px-5 rounded-xl bg-tangerine-500 hover:bg-tangerine-600 text-white text-sm font-extrabold shadow-tangerine transition cursor-pointer whitespace-nowrap"
                  >
                    Book Now
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* TAB 2: MY SCHEDULE & HISTORY (16:9 Split Desktop Workspace + Instant Refresh) */
          <div className="flex-1 min-h-0 flex flex-col gap-3 lg:gap-3.5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 sm:gap-3 shrink-0">
              <div className="min-w-0">
                <span className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-sage-600 block truncate">
                  {savedCustomer
                    ? `${savedCustomer.name} · +63 ${savedCustomer.phone}`
                    : 'No Password Required'}
                </span>
                <h1 className="font-display font-extrabold text-lg sm:text-2xl text-forest-950 mt-0.5 leading-tight">
                  My Schedule &amp; History
                </h1>
              </div>

              {savedCustomer && (
                <div className="flex flex-wrap items-center justify-between sm:justify-end gap-1.5 sm:gap-2 w-full sm:w-auto">
                  <div className="flex items-center gap-0.5 sm:gap-1 bg-cream-200/70 p-0.5 sm:p-1 rounded-xl">
                    {(
                      [
                        ['upcoming', 'Upcoming', activeCount],
                        ['past', 'Past', pastTotalCount],
                        ['all', 'All', userBookings.length + voucherHistory.length],
                      ] as Array<[HistoryFilter, string, number]>
                    ).map(([key, label, count]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setHistoryFilter(key)}
                        className={`min-h-[32px] sm:min-h-0 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg text-[10.5px] sm:text-xs font-bold transition cursor-pointer whitespace-nowrap inline-flex items-center gap-1 ${
                          historyFilter === key
                            ? 'bg-forest-800 text-cream-50 shadow-sm'
                            : 'text-forest-900/75 hover:text-forest-950'
                        }`}
                      >
                        <span>{label}</span>
                        {count > 0 && (
                          <span
                            className={`text-[10px] font-extrabold tabular-nums ${
                              historyFilter === key ? 'text-cream-200/90' : 'text-forest-800/55'
                            }`}
                          >
                            ({count})
                          </span>
                        )}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        void onRefreshSchedule();
                      }}
                      disabled={refreshingSchedule || bookingsLoading}
                      className="min-h-[34px] sm:min-h-0 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl bg-white border border-forest-800/15 hover:bg-cream-100 disabled:opacity-60 text-[10.5px] sm:text-xs font-bold text-forest-900 cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
                      title="Refresh booking updates, stamps, and voucher status"
                      aria-label="Refresh schedule and rewards"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 shrink-0 ${
                          refreshingSchedule ? 'animate-spin text-tangerine-500' : ''
                        }`}
                      />
                      <span>{refreshingSchedule ? 'Refreshing...' : 'Refresh'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onLogoutCustomer}
                      className="min-h-[34px] sm:min-h-0 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl bg-forest-800 hover:bg-forest-900 text-[10.5px] sm:text-xs font-bold text-cream-50 shadow-sm cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition"
                      title="Log out of your player account"
                      aria-label="Log out of player account"
                    >
                      <LogOut className="w-3.5 h-3.5 shrink-0" />
                      <span>Log Out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {!savedCustomer ? (
              <div className="flex-1 min-h-0 flex items-center justify-center py-2">
                <form
                  onSubmit={handleLookupSubmit}
                  className="glass-white rounded-2xl sm:rounded-3xl p-4 sm:p-7 max-w-md w-full mx-auto space-y-3 sm:space-y-4"
                >
                  <div className="space-y-1 text-center">
                    <h2 className="font-display font-bold text-base sm:text-xl text-forest-950">
                      Check Your Booking Status
                    </h2>
                    <p className="text-[11px] sm:text-xs text-forest-800/70">
                      Enter the full name and mobile number you used when booking.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-forest-900 mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      autoComplete="name"
                      value={lookupName}
                      onChange={(e) => {
                        setLookupName(e.target.value);
                        if (pendingRegistration) onDismissPendingRegistration();
                      }}
                      placeholder="e.g. Juan Dela Cruz"
                      className="tap-target w-full bg-cream-50 border border-forest-800/15 rounded-xl px-3 py-2 text-base sm:text-sm text-forest-950 focus:outline-none focus:border-forest-800"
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
                        value={lookupPhone}
                        onChange={(e) => {
                          setLookupPhone(e.target.value);
                          if (pendingRegistration) onDismissPendingRegistration();
                        }}
                        placeholder="9171234567"
                        className="tap-target w-full bg-cream-50 border border-forest-800/15 rounded-r-xl px-3 py-2 text-base sm:text-sm text-forest-950 focus:outline-none focus:border-forest-800"
                      />
                    </div>
                  </div>

                  {lookupError && (
                    <p className="text-xs font-bold text-clay-600 bg-clay-100 px-3 py-2 rounded-xl text-center">
                      {lookupError}
                    </p>
                  )}

                  {pendingRegistration ? (
                    <div className="bg-amber-50 border border-amber-300/80 rounded-2xl p-3.5 sm:p-4 space-y-3">
                      <div className="space-y-1">
                        <p className="text-xs font-extrabold text-amber-950 flex items-center gap-1.5">
                          <UserPlus className="w-4 h-4 text-amber-700 shrink-0" />
                          <span>Account Not Registered Yet</span>
                        </p>
                        <p className="text-[11.5px] sm:text-xs text-amber-900/90 leading-relaxed">
                          We couldn&apos;t find{' '}
                          <strong className="text-amber-950">{pendingRegistration.name}</strong>{' '}
                          (+63 {pendingRegistration.phone}) in our Customer Directory. Would you
                          like to register this name and mobile number?
                        </p>
                      </div>
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <button
                          type="button"
                          disabled={registeringCustomer}
                          onClick={() => {
                            void onRegisterCustomer(
                              pendingRegistration.name,
                              pendingRegistration.phone,
                            );
                          }}
                          className="tap-target sm:min-h-0 flex-1 py-2.5 px-3.5 rounded-xl bg-tangerine-500 hover:bg-tangerine-600 disabled:opacity-60 text-white text-xs font-extrabold shadow-sm transition cursor-pointer inline-flex items-center justify-center gap-1.5"
                        >
                          <UserPlus className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {registeringCustomer ? 'Registering...' : 'Register & Continue'}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={registeringCustomer}
                          onClick={onDismissPendingRegistration}
                          className="tap-target sm:min-h-0 py-2.5 px-3.5 rounded-xl bg-white hover:bg-cream-100 border border-forest-800/15 disabled:opacity-60 text-forest-900 text-xs font-bold transition cursor-pointer"
                        >
                          Edit Details
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="submit"
                      disabled={bookingsLoading}
                      className="tap-target w-full py-2.5 sm:py-3 rounded-xl bg-forest-800 hover:bg-forest-900 disabled:opacity-60 text-cream-50 text-xs sm:text-sm font-extrabold shadow transition cursor-pointer inline-flex items-center justify-center gap-2"
                    >
                      <Search className="w-4 h-4" />
                      <span>{bookingsLoading ? 'Checking...' : 'Find My Bookings'}</span>
                    </button>
                  )}
                </form>
              </div>
            ) : (
              <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4 lg:gap-5 items-start lg:items-stretch">
                {/* LEFT PANE: Anchored Player Profile & 10-Circle Stamp Record */}
                <div className="lg:col-span-5 lg:h-full lg:overflow-y-auto lg:pr-0.5">
                  {(() => {
                    const stamps = Math.min(STAMP_GOAL, Math.max(0, stampSummary?.stamps ?? 0));
                    const isGoldComplete = stamps >= STAMP_GOAL;
                    const pendingClaim = stampSummary?.pendingClaim ?? null;
                    const wasRejected =
                      isGoldComplete &&
                      !pendingClaim &&
                      stampSummary?.latestResolvedClaim?.status === 'Rejected' &&
                      stampSummary?.latestResolvedClaim?.code === stampSummary?.activeVoucherCode;

                    return (
                      <div
                        className={`rounded-2xl sm:rounded-3xl p-3 sm:p-5 shadow-card space-y-3 sm:space-y-4 border transition ${
                          isGoldComplete
                            ? 'bg-gold-50 border-2 border-gold-400'
                            : 'glass-white border-forest-800/10'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2 sm:gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="text-[10.5px] sm:text-[11px] font-extrabold uppercase tracking-wider text-forest-800/60">
                              Player Profile &amp; Stamp Record
                            </p>
                            <h2 className="font-display font-bold text-base sm:text-xl text-forest-950 truncate">
                              {savedCustomer.name}
                            </h2>
                            <p className="text-[11.5px] sm:text-xs font-semibold text-forest-800/75 tabular-nums break-all">
                              +63 {savedCustomer.phone}
                              {savedCustomer.email ? ` · ${savedCustomer.email}` : ''}
                            </p>
                          </div>

                          <div className="text-right shrink-0">
                            <div
                              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full text-[11px] sm:text-xs font-extrabold tabular-nums ${
                                isGoldComplete
                                  ? 'bg-gold-400 text-forest-950'
                                  : 'bg-forest-100 text-forest-800'
                              }`}
                            >
                              <Award className="w-3.5 h-3.5" />
                              <span>
                                {stamps} / {STAMP_GOAL} Stamps
                              </span>
                            </div>
                            {(stampSummary?.totalRedeemed ?? 0) > 0 && (
                              <p className="text-[10.5px] sm:text-[11px] font-bold text-forest-800/65 mt-1 tabular-nums">
                                {stampSummary?.totalRedeemed} voucher
                                {stampSummary?.totalRedeemed === 1 ? '' : 's'} redeemed
                              </p>
                            )}
                          </div>
                        </div>

                        {/* 10 Visible Stamp Circles (5x2 inside desktop split pane for generous spacing) */}
                        <div className="grid grid-cols-5 sm:grid-cols-10 lg:grid-cols-5 gap-2 sm:gap-2.5 justify-items-center">
                          {Array.from({ length: STAMP_GOAL }).map((_, idx) => {
                            const num = idx + 1;
                            const filled = idx < stamps;
                            return (
                              <div
                                key={num}
                                className="flex flex-col items-center"
                                aria-label={`Stamp ${num} ${filled ? 'earned' : 'empty'}`}
                              >
                                <div
                                  className={`w-9 h-9 sm:w-10 sm:h-10 lg:w-11 lg:h-11 rounded-full flex items-center justify-center border-2 font-display font-extrabold text-xs lg:text-sm transition tabular-nums ${
                                    isGoldComplete
                                      ? 'bg-gold-400 border-gold-600 text-forest-950 shadow-sm'
                                      : filled
                                        ? 'bg-forest-800 border-forest-900 text-cream-50 shadow-sm'
                                        : 'bg-cream-50 border-forest-800/20 text-forest-800/40'
                                  }`}
                                >
                                  {filled ? <Check className="w-4 h-4 stroke-[2.8]" /> : num}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {isGoldComplete && stampSummary?.activeVoucherCode ? (
                          <div className="bg-white/90 border border-gold-400/70 rounded-2xl p-3 sm:p-3.5 space-y-2.5">
                            <div className="space-y-0.5 min-w-0">
                              <p className="text-[11.5px] sm:text-xs font-extrabold text-gold-700 inline-flex items-center gap-1.5">
                                <Gift className="w-4 h-4 shrink-0" />
                                <span>
                                  {pendingClaim
                                    ? 'Voucher Passed — Waiting for Admin Confirmation'
                                    : 'Gold Promo Voucher Unlocked!'}
                                </span>
                              </p>
                              <p className="text-[11.5px] sm:text-xs text-forest-900 font-semibold break-all">
                                Code:{' '}
                                <span className="font-mono font-extrabold text-forest-950">
                                  {stampSummary.activeVoucherCode}
                                </span>
                              </p>
                              <p className="text-[11px] text-forest-900/85 leading-snug bg-gold-50/90 border border-gold-400/50 rounded-xl px-2.5 py-2 flex items-start gap-1.5 mt-1.5">
                                <Camera className="w-3.5 h-3.5 text-gold-700 shrink-0 mt-0.5" />
                                <span>
                                  <strong className="text-forest-950">How to use:</strong>{' '}
                                  Screenshot your Golden Voucher before passing to admin, then
                                  upload it in the{' '}
                                  <strong className="text-forest-950">
                                    Checkout receipt upload field
                                  </strong>{' '}
                                  on your future booking.
                                </span>
                              </p>
                              {wasRejected && (
                                <p className="text-[11px] font-semibold text-clay-600">
                                  Previous submission was not confirmed yet. Your 10 stamps remain
                                  intact — you can pass it again.
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-2 w-full">
                              <button
                                type="button"
                                onClick={onOpenPromoPopup}
                                className="min-h-[36px] sm:min-h-0 flex-1 px-3 py-1.5 sm:py-2 rounded-xl bg-cream-100 hover:bg-cream-200 text-forest-950 text-[11px] sm:text-xs font-extrabold cursor-pointer whitespace-nowrap"
                              >
                                View Voucher
                              </button>
                              {!pendingClaim && (
                                <button
                                  type="button"
                                  disabled={passingVoucher}
                                  onClick={onPassVoucherToAdmin}
                                  className="min-h-[36px] sm:min-h-0 flex-1 px-3 py-1.5 sm:py-2 rounded-xl bg-gold-500 hover:bg-gold-600 disabled:opacity-60 text-forest-950 text-[11px] sm:text-xs font-extrabold uppercase tracking-wide shadow-sm cursor-pointer whitespace-nowrap"
                                >
                                  {passingVoucher ? 'Passing...' : 'PASS TO ADMIN'}
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                          <p className="text-xs text-forest-800/70 leading-relaxed">
                            Earn <strong className="text-forest-950">1 stamp</strong> for every
                            admin-approved booking. Collect{' '}
                            <strong className="text-forest-950">
                              {STAMP_GOAL - stamps} more stamp
                              {STAMP_GOAL - stamps === 1 ? '' : 's'}
                            </strong>{' '}
                            to turn all 10 circles gold and unlock a Promo Voucher.
                          </p>
                        )}

                        {/* Compact Player Summary Footer */}
                        <div className="pt-2.5 border-t border-forest-800/10 grid grid-cols-3 gap-2 text-center">
                          <div>
                            <p className="font-display font-extrabold text-base text-forest-950 tabular-nums leading-none">
                              {activeCount}
                            </p>
                            <p className="text-[10.5px] font-semibold text-forest-800/65 mt-1">
                              Upcoming
                            </p>
                          </div>
                          <div className="border-x border-forest-800/10">
                            <p className="font-display font-extrabold text-base text-forest-950 tabular-nums leading-none">
                              {completedCount}
                            </p>
                            <p className="text-[10.5px] font-semibold text-forest-800/65 mt-1">
                              Completed
                            </p>
                          </div>
                          <div>
                            <p className="font-display font-extrabold text-base text-gold-700 tabular-nums leading-none">
                              {stampSummary?.totalRedeemed ?? 0}
                            </p>
                            <p className="text-[10.5px] font-semibold text-forest-800/65 mt-1">
                              Vouchers
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* RIGHT PANE: Internally Scrollable Schedule & History Feed */}
                <div className="lg:col-span-7 flex flex-col min-h-0 lg:h-full">
                  <div className="flex-1 min-h-0 lg:overflow-y-auto lg:pr-1 space-y-2.5 sm:space-y-3">
                    {bookingsLoading ? (
                      <div className="space-y-2.5 sm:space-y-3">
                        <div className="bg-white rounded-2xl sm:rounded-3xl p-5 sm:p-6 h-24 sm:h-28 animate-pulse border border-forest-800/8" />
                        <div className="bg-white rounded-2xl sm:rounded-3xl p-5 sm:p-6 h-24 sm:h-28 animate-pulse border border-forest-800/8" />
                      </div>
                    ) : historyItems.length === 0 ? (
                      <div className="bg-white border border-forest-800/10 rounded-2xl sm:rounded-3xl p-6 sm:p-10 text-center space-y-2 shadow-card">
                        <p className="font-display font-bold text-base sm:text-lg text-forest-950">
                          {historyFilter === 'upcoming'
                            ? 'No upcoming bookings right now'
                            : historyFilter === 'past'
                              ? 'No past bookings or redeemed vouchers yet'
                              : 'No bookings or voucher records found'}
                        </p>
                        <p className="text-[11px] sm:text-xs text-forest-800/65 max-w-sm mx-auto">
                          {historyFilter === 'upcoming'
                            ? 'Finished sessions automatically move to your Past history once your final booked hour ends.'
                            : `Completed games and redeemed Golden Vouchers for ${savedCustomer.name} (+63 ${savedCustomer.phone}) are saved here automatically.`}
                        </p>
                        {historyFilter === 'upcoming' && (
                          <div className="pt-1">
                            <button
                              type="button"
                              onClick={() => onTabChange('book')}
                              className="px-4 py-2 rounded-xl bg-tangerine-500 hover:bg-tangerine-600 text-white text-xs font-extrabold shadow-sm transition cursor-pointer"
                            >
                              Book a Court
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      historyItems.map((item) => {
                        if (item.kind === 'voucher') {
                          const claim = item.claim;
                          const isAccepted = claim.status === 'Accepted';
                          return (
                            <div
                              key={`voucher-${claim.id}`}
                              className={`rounded-2xl sm:rounded-3xl p-3 sm:p-4 space-y-2 border shadow-card ${
                                isAccepted
                                  ? 'bg-gold-50/85 border-gold-400/60'
                                  : 'glass-white border-forest-800/10'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
                                  <span className="inline-flex items-center gap-1.5 font-mono font-extrabold text-xs sm:text-sm text-forest-950 break-all">
                                    <Gift
                                      className={`w-4 h-4 shrink-0 ${
                                        isAccepted ? 'text-gold-600' : 'text-forest-800/60'
                                      }`}
                                    />
                                    <span>{claim.code}</span>
                                  </span>
                                  <span
                                    className={`px-2 sm:px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-extrabold ${
                                      isAccepted
                                        ? 'bg-gold-400 text-forest-950'
                                        : 'bg-clay-100 text-clay-600'
                                    }`}
                                  >
                                    {isAccepted ? 'Voucher Redeemed' : 'Voucher Not Confirmed'}
                                  </span>
                                </div>
                                <span className="text-[11px] sm:text-xs font-bold text-gold-700 tabular-nums">
                                  {claim.stampsAtClaim} / {STAMP_GOAL} Gold Stamps
                                </span>
                              </div>

                              <p className="text-[10.5px] sm:text-[11px] font-semibold text-forest-800/70 tabular-nums">
                                {isAccepted ? 'Redeemed' : 'Reviewed'}{' '}
                                {formatExactDateTime(claim.resolvedAt || claim.submittedAt)}
                                {' · '}Submitted {formatExactDateTime(claim.submittedAt)}
                              </p>

                              <div className="pt-2 border-t border-gold-400/30 flex flex-wrap items-center justify-between gap-1.5 text-[11px] sm:text-xs">
                                <span className="font-display font-bold text-forest-950">
                                  Golden Promo Voucher
                                </span>
                                <span className="font-semibold text-forest-800/75">
                                  {isAccepted
                                    ? 'Confirmed by admin · Archived in history'
                                    : 'Not confirmed · 10 stamps remained intact'}
                                </span>
                              </div>
                            </div>
                          );
                        }

                        const b = item.booking;
                        const completed = isBookingCompleted(b, today, nowHour);
                        const displayStatus =
                          b.status === 'Cancelled'
                            ? 'Cancelled'
                            : completed
                              ? b.status === 'Confirmed'
                                ? 'Completed'
                                : 'Expired'
                              : b.status;

                        const badge =
                          displayStatus === 'Confirmed'
                            ? 'bg-sage-100 text-sage-600'
                            : displayStatus === 'Verifying'
                              ? 'bg-amberwarm-100 text-amberwarm-600'
                              : displayStatus === 'Completed'
                                ? 'bg-forest-100 text-forest-800'
                                : displayStatus === 'Expired'
                                  ? 'bg-cream-200 text-forest-800/75'
                                  : 'bg-clay-100 text-clay-600';

                        const footerNote =
                          displayStatus === 'Verifying'
                            ? 'Waiting for owner approval'
                            : displayStatus === 'Confirmed'
                              ? 'Confirmed — ready for check-in'
                              : displayStatus === 'Completed'
                                ? 'Session completed · Archived in history'
                                : displayStatus === 'Expired'
                                  ? 'Play window passed · Archived in history'
                                  : 'Booking cancelled';

                        return (
                          <div
                            key={b.id}
                            className="glass-white rounded-2xl sm:rounded-3xl p-3 sm:p-4 space-y-2 sm:space-y-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
                              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                                <span className="font-mono font-extrabold text-xs sm:text-sm text-forest-950">
                                  {b.id}
                                </span>
                                <span
                                  className={`px-2 sm:px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-extrabold ${badge}`}
                                >
                                  {displayStatus}
                                </span>
                                {b.stampAwarded && (
                                  <span className="px-2 py-0.5 rounded-full bg-gold-100 text-gold-700 text-[9.5px] sm:text-[10px] font-extrabold">
                                    +1 Stamp
                                  </span>
                                )}
                              </div>
                              <span className="text-[11px] sm:text-xs font-bold text-forest-800/75">
                                Play: {formatDisplayDate(b.date)} · {b.paymentMethod}
                              </span>
                            </div>

                            <p className="text-[10.5px] sm:text-[11px] font-semibold text-forest-800/65 tabular-nums">
                              Booked {formatExactDateTime(b.createdAt)}
                            </p>

                            <div className="flex flex-wrap gap-1.5 sm:gap-2">
                              {b.slots.map((s) => (
                                <span
                                  key={`${b.id}-${s.courtId}-${s.hour}`}
                                  className="px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl bg-cream-50 border border-forest-800/10 text-[11px] sm:text-xs font-bold text-forest-950 tabular-nums"
                                >
                                  {s.courtName} · {formatHourRange(s.hour)} (₱{s.rate})
                                </span>
                              ))}
                            </div>

                            <div className="pt-2 border-t border-forest-800/8 flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs">
                              <span className="font-display font-extrabold text-sm sm:text-base text-forest-950 tabular-nums">
                                Total: ₱{b.total}
                              </span>
                              {displayStatus === 'Confirmed' ? (
                                <div className="flex flex-wrap items-center justify-end gap-2">
                                  <span className="font-semibold text-forest-800/70">
                                    {footerNote}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => onOpenBookingPass(b)}
                                    className="min-h-[36px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-forest-800 hover:bg-forest-900 text-cream-50 text-[11px] sm:text-xs font-extrabold shadow-sm transition cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                                  >
                                    <Ticket className="w-3.5 h-3.5 shrink-0" />
                                    <span>Court Pass</span>
                                  </button>
                                </div>
                              ) : (
                                <span className="font-semibold text-forest-800/70">
                                  {footerNote}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {tab === 'book' && selectedSlots.length > 0 && (
        <div className="lg:hidden fixed bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] sm:bottom-5 left-0 right-0 z-30 px-3 sm:px-4 pointer-events-none">
          <div className="max-w-xl mx-auto bg-forest-900/95 backdrop-blur-md text-cream-50 border border-white/15 rounded-2xl p-2.5 sm:px-5 sm:py-3 shadow-float flex items-center justify-between gap-2.5 sm:gap-3 pointer-events-auto">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <span className="px-2 py-0.5 rounded-md bg-tangerine-500 text-white text-[10.5px] sm:text-[11px] font-extrabold shrink-0 tabular-nums">
                  {selectedSlots.length} Slot{selectedSlots.length > 1 ? 's' : ''}
                </span>
                <span className="text-[11px] sm:text-xs text-cream-100/80 font-medium truncate">
                  {formatDisplayDate(selectedDate)}
                </span>
              </div>
              <p className="font-display font-bold text-[15px] sm:text-lg text-cream-50 mt-0.5 tabular-nums truncate">
                ₱{subtotal}{' '}
                <span className="font-sans text-[11px] font-normal text-cream-200/75">
                  + ₱{settings.systemFee} fee
                </span>
              </p>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={onClearSlots}
                className="min-h-[38px] sm:min-h-[44px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-cream-100 transition cursor-pointer"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={onOpenCheckout}
                className="min-h-[38px] sm:min-h-[44px] px-3.5 sm:px-5 rounded-xl bg-tangerine-500 hover:bg-tangerine-600 text-white text-xs sm:text-sm font-extrabold shadow-tangerine transition cursor-pointer whitespace-nowrap"
              >
                Book Now
              </button>
            </div>
          </div>
        </div>
      )}

      <nav className="sm:hidden fixed bottom-0 left-0 right-0 z-40 bg-forest-800 border-t border-forest-900 pb-safe">
        <div className="grid grid-cols-2 h-14">
          <button
            type="button"
            onClick={() => onTabChange('book')}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold cursor-pointer ${
              tab === 'book' ? 'text-cream-50' : 'text-cream-100/55'
            }`}
          >
            {tab === 'book' && (
              <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2.5px] rounded-b-full bg-tangerine-400" aria-hidden="true" />
            )}
            <Calendar className="w-[18px] h-[18px]" />
            <span>Book Court</span>
          </button>
          <button
            type="button"
            onClick={() => onTabChange('bookings')}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold cursor-pointer ${
              tab === 'bookings' ? 'text-cream-50' : 'text-cream-100/55'
            }`}
          >
            {tab === 'bookings' && (
              <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2.5px] rounded-b-full bg-tangerine-400" aria-hidden="true" />
            )}
            <span className="relative inline-flex items-center justify-center">
              <ClipboardList className="w-[18px] h-[18px]" />
              {activeCount > 0 && (
                <span className="absolute -top-1.5 -right-3.5 min-w-[16px] h-4 px-1 rounded-full bg-tangerine-500 text-white text-[9.5px] font-extrabold leading-none flex items-center justify-center tabular-nums">
                  {activeCount}
                </span>
              )}
            </span>
            <span>My Schedule</span>
          </button>
        </div>
      </nav>
    </section>
  );
}
