import {
  AlertTriangle,
  Award,
  BarChart3,
  Check,
  ClipboardList,
  Eye,
  EyeOff,
  FileText,
  LayoutGrid,
  Lock,
  Minus,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Settings as SettingsIcon,
  Table2,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { TCLogoMark } from './BrandMark';
import {
  type AdminLogFilter,
  type AdminTab,
  type AdminUser,
  type BlockedSlot,
  type Booking,
  type Court,
  type CustomerRecord,
  type GraphRange,
  EVENING_HOURS,
  HOURS,
  MORNING_HOURS,
  type PromoVoucherClaim,
  type QueueFilter,
  type Settings,
  STAMP_GOAL,
  type StorageMode,
} from '../types';
import {
  addDaysISO,
  compressQrImage,
  formatCompactHourRange,
  formatCompactSpanRange,
  formatDisplayDate,
  formatExactDateTime,
  formatHourRange,
  formatShortHour,
  getFirstName,
  getTodayISO,
  isSafeRasterDataUrl,
  MONTH_NAMES,
  normalizePHMobile,
  parseLocalISO,
  SHORT_DAYS,
  SHORT_MONTHS,
  VALIDATION_LIMITS,
} from '../lib/validation';

const VALID_HOUR_SET = new Set<number>(HOURS);
const BLOCK_REASON_PRESETS = ['Maintenance', 'Private Event', 'Tournament', 'Weather'];

interface AdminViewProps {
  currentAdmin: AdminUser;
  storageMode: StorageMode | null;
  tab: AdminTab;
  courts: Court[];
  settings: Settings;
  bookings: Booking[];
  blockedSlots: BlockedSlot[];
  admins: AdminUser[];
  customers: CustomerRecord[];
  promoClaims: PromoVoucherClaim[];
  busyId: string | null;
  busyClaimId: string | null;
  busyStampCustomerId: string | null;
  qrLoading?: boolean;
  onTabChange: (tab: AdminTab) => void;
  onRefreshAdmin: () => Promise<void>;
  onOpenWalkIn: () => void;
  onInspectBooking: (booking: Booking) => void;
  onEditBooking: (booking: Booking) => void;
  onApproveBooking: (booking: Booking) => void;
  onRejectBooking: (booking: Booking) => void;
  onDecidePromoClaim: (claim: PromoVoucherClaim, decision: 'Accepted' | 'Rejected') => Promise<void>;
  onAdjustCustomerStamps: (
    customerId: string,
    payload: { delta?: number; stamps?: number },
  ) => Promise<void>;
  onSaveSettings: (settings: Settings) => Promise<boolean>;
  onUpdateCourt: (
    court: Court,
    patch: Partial<Pick<Court, 'name' | 'type' | 'rate' | 'active'>>,
  ) => Promise<void>;
  onAddCourt: () => Promise<void>;
  onRemoveCourt: (courtId: string) => Promise<void>;
  onAddBlock: (params: { date: string; courtId: string; hour: number; reason: string }) => Promise<void>;
  onAddBlocksBatch: (params: {
    date: string;
    courtId: string;
    hours: number[];
    reason: string;
  }) => Promise<boolean>;
  onRemoveBlock: (blockId: string) => Promise<void>;
  onRemoveBlocksBatch: (ids: string[], summaryLabel?: string) => Promise<void>;
  onUpdateOwnCredentials: (payload: {
    currentPassword: string;
    newPassword?: string;
    username?: string;
    email?: string;
  }) => Promise<boolean>;
  onAddAdminAccount: (payload: {
    username: string;
    email: string;
    name: string;
    password: string;
    role: 'owner' | 'staff';
  }) => Promise<boolean>;
  onRemoveAdminAccount: (adminId: string) => Promise<void>;
  onAddCustomer: (payload: { name: string; phone: string; email: string }) => Promise<boolean>;
  onRemoveCustomer: (customerId: string) => Promise<void>;
  onLockAndExit: () => void;
}

export function AdminView({
  currentAdmin,
  storageMode,
  tab,
  courts,
  settings,
  bookings,
  blockedSlots,
  admins,
  customers,
  promoClaims,
  busyId,
  busyClaimId,
  busyStampCustomerId,
  qrLoading = false,
  onTabChange,
  onRefreshAdmin,
  onOpenWalkIn,
  onInspectBooking,
  onEditBooking,
  onApproveBooking,
  onRejectBooking,
  onDecidePromoClaim,
  onAdjustCustomerStamps,
  onSaveSettings,
  onUpdateCourt,
  onAddCourt,
  onRemoveCourt,
  onAddBlock,
  onAddBlocksBatch,
  onRemoveBlock,
  onRemoveBlocksBatch,
  onUpdateOwnCredentials,
  onAddAdminAccount,
  onRemoveAdminAccount,
  onAddCustomer,
  onRemoveCustomer,
  onLockAndExit,
}: AdminViewProps) {
  const [today, setToday] = useState(getTodayISO);
  const [queueFilter, setQueueFilter] = useState<QueueFilter>('Verifying');
  const [queueSearch, setQueueSearch] = useState('');
  const [logFilter, setLogFilter] = useState<AdminLogFilter>('all');
  const [logSearch, setLogSearch] = useState('');
  const [stampSearch, setStampSearch] = useState('');
  const [stampFilter, setStampFilter] = useState<'all' | 'gold10' | 'pending'>('all');
  const [refreshing, setRefreshing] = useState(false);
  const [setupBusyMap, setSetupBusyMap] = useState<Record<string, boolean>>({});
  const [selectedDate, setSelectedDate] = useState(today);
  const [calYear, setCalYear] = useState(new Date().getFullYear());
  const [calMonth, setCalMonth] = useState(new Date().getMonth());
  const [graphRange, setGraphRange] = useState<GraphRange>('day');
  const [perfViewMode, setPerfViewMode] = useState<'graph' | 'table'>('graph');
  const [tableCourtId, setTableCourtId] = useState<string>(courts[0]?.id || '');
  const [activePointIdx, setActivePointIdx] = useState<number | null>(null);

  const isSetupBusy = (key: string) => Boolean(setupBusyMap[key]);

  const runSetupTask = async <T,>(key: string, fn: () => Promise<T>): Promise<T | undefined> => {
    if (setupBusyMap[key]) return undefined;
    setSetupBusyMap((prev) => ({ ...prev, [key]: true }));
    try {
      return await fn();
    } finally {
      setSetupBusyMap((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  // Setup local form state
  const [sysFee, setSysFee] = useState(String(settings.systemFee));
  const [gcashName, setGcashName] = useState(settings.gcashName || 'THE COURTSIDE ARENA');
  const [gcash, setGcash] = useState(settings.gcashNumber);
  const [gcashQrData, setGcashQrData] = useState(settings.gcashQrData || '');
  const [gcashQrBusy, setGcashQrBusy] = useState(false);
  const [gcashQrError, setGcashQrError] = useState<string | null>(null);
  const [maribankName, setMaribankName] = useState(settings.maribankName || 'THE COURTSIDE ARENA');
  const [maribank, setMaribank] = useState(settings.maribankNumber);
  const [maribankQrData, setMaribankQrData] = useState(settings.maribankQrData || '');
  const [maribankQrBusy, setMaribankQrBusy] = useState(false);
  const [maribankQrError, setMaribankQrError] = useState<string | null>(null);
  const [blkCalYear, setBlkCalYear] = useState(new Date().getFullYear());
  const [blkCalMonth, setBlkCalMonth] = useState(new Date().getMonth());
  const [blkDate, setBlkDate] = useState(today);
  const [blkCourt, setBlkCourt] = useState(courts[0]?.id || '');
  const [blkSelectedHours, setBlkSelectedHours] = useState<number[]>([]);
  const [blkReason, setBlkReason] = useState('');
  const [blkUnlocked, setBlkUnlocked] = useState(false);
  const [blkModalOpen, setBlkModalOpen] = useState(false);
  const resolvedBlkCourt = courts.some((c) => c.id === blkCourt) ? blkCourt : courts[0]?.id || '';

  useEffect(() => {
    if (tab !== 'setup' || !blkUnlocked) {
      setBlkModalOpen(false);
      setBlkSelectedHours([]);
    }
  }, [tab, blkUnlocked]);

  useEffect(() => {
    if (!blkModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !setupBusyMap['add-block-batch']) {
        setBlkModalOpen(false);
        setBlkSelectedHours([]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [blkModalOpen, setupBusyMap]);

  useEffect(() => {
    const id = window.setInterval(() => {
      const next = getTodayISO();
      setToday((prev) => (prev === next ? prev : next));
      setBlkDate((prev) => (prev < next ? next : prev));
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Own credentials state
  const [myUsername, setMyUsername] = useState(currentAdmin.username);
  const [myEmail, setMyEmail] = useState(currentAdmin.email);
  const [myCurrPw, setMyCurrPw] = useState('');
  const [myNewPw, setMyNewPw] = useState('');

  // Add admin form state
  const [staffUsername, setStaffUsername] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [showStaffPassword, setShowStaffPassword] = useState(false);
  const [staffRole, setStaffRole] = useState<'staff' | 'owner'>('staff');

  // Add customer form state
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [confirmRemoveCustomerId, setConfirmRemoveCustomerId] = useState<string | null>(null);

  const buildPaymentSnapshot = (s: Settings) => ({
    sysFee: String(s.systemFee),
    gcashName: s.gcashName || 'THE COURTSIDE ARENA',
    gcash: s.gcashNumber,
    gcashQrData: s.gcashQrData || '',
    maribankName: s.maribankName || 'THE COURTSIDE ARENA',
    maribank: s.maribankNumber,
    maribankQrData: s.maribankQrData || '',
  });

  const lastSyncedPaymentRef = useRef(buildPaymentSnapshot(settings));

  const hasUnsavedPaymentChanges =
    sysFee !== lastSyncedPaymentRef.current.sysFee ||
    gcashName !== lastSyncedPaymentRef.current.gcashName ||
    gcash !== lastSyncedPaymentRef.current.gcash ||
    gcashQrData !== lastSyncedPaymentRef.current.gcashQrData ||
    maribankName !== lastSyncedPaymentRef.current.maribankName ||
    maribank !== lastSyncedPaymentRef.current.maribank ||
    maribankQrData !== lastSyncedPaymentRef.current.maribankQrData;

  const hasUnsavedPaymentRef = useRef(false);
  hasUnsavedPaymentRef.current = hasUnsavedPaymentChanges;

  useEffect(() => {
    setMyUsername(currentAdmin.username);
    setMyEmail(currentAdmin.email);
  }, [currentAdmin.username, currentAdmin.email]);

  useEffect(() => {
    const nextSnap = buildPaymentSnapshot(settings);
    if (hasUnsavedPaymentRef.current) {
      return;
    }
    lastSyncedPaymentRef.current = nextSnap;
    setSysFee(nextSnap.sysFee);
    setGcashName(nextSnap.gcashName);
    setGcash(nextSnap.gcash);
    setGcashQrData(nextSnap.gcashQrData);
    setMaribankName(nextSnap.maribankName);
    setMaribank(nextSnap.maribank);
    setMaribankQrData(nextSnap.maribankQrData);
  }, [settings]);

  const handleDiscardPaymentDraft = () => {
    const cleanSnap = buildPaymentSnapshot(settings);
    lastSyncedPaymentRef.current = cleanSnap;
    setSysFee(cleanSnap.sysFee);
    setGcashName(cleanSnap.gcashName);
    setGcash(cleanSnap.gcash);
    setGcashQrData(cleanSnap.gcashQrData);
    setGcashQrError(null);
    setMaribankName(cleanSnap.maribankName);
    setMaribank(cleanSnap.maribank);
    setMaribankQrData(cleanSnap.maribankQrData);
    setMaribankQrError(null);
  };

  const handleQrFileChange = async (
    target: 'gcash' | 'maribank',
    e: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (target === 'gcash') {
      setGcashQrError(null);
      setGcashQrBusy(true);
    } else {
      setMaribankQrError(null);
      setMaribankQrBusy(true);
    }
    try {
      const optimized = await compressQrImage(file);
      if (target === 'gcash') {
        setGcashQrData(optimized);
      } else {
        setMaribankQrData(optimized);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not process QR image.';
      if (target === 'gcash') {
        setGcashQrError(msg);
      } else {
        setMaribankQrError(msg);
      }
    } finally {
      if (target === 'gcash') {
        setGcashQrBusy(false);
      } else {
        setMaribankQrBusy(false);
      }
    }
  };

  useEffect(() => {
    if (courts.length > 0 && !courts.some((c) => c.id === blkCourt)) {
      setBlkCourt(courts[0].id);
    }
  }, [courts, blkCourt]);

  const {
    pendingAll,
    pendingClaims,
    goldCustomersCount,
    totalRedeemedVouchers,
    activeCourtsCount,
    totalDayCapacity,
    todaySlotsCount,
    utilPct,
    monthBookings,
    monthConfirmedRev,
    monthTargetPct,
    pendingPct,
  } = useMemo(() => {
    const nextPendingAll = bookings.filter((b) => b.status === 'Verifying');
    const nextPendingClaims = promoClaims.filter((c) => c.status === 'Pending');
    const nextGoldCount = customers.filter((c) => (c.stamps ?? 0) >= STAMP_GOAL).length;
    const nextTotalRedeemed = customers.reduce((sum, c) => sum + (c.totalRedeemed ?? 0), 0);

    const nextActiveCourtsCount = courts.filter((c) => c.active).length;
    const nextTotalDayCapacity = Math.max(1, nextActiveCourtsCount * HOURS.length);

    const nextTodayActive = bookings.filter((b) => b.date === today && b.status !== 'Cancelled');
    const nextTodaySlotsCount = nextTodayActive.reduce((s, b) => s + b.slots.length, 0);
    const nextUtilPct = Math.min(100, Math.round((nextTodaySlotsCount / nextTotalDayCapacity) * 100));

    const thisMonthPrefix = today.slice(0, 7);
    const nextMonthBookings = bookings.filter(
      (b) => b.date.startsWith(thisMonthPrefix) && b.status !== 'Cancelled',
    );
    const nextMonthConfirmedRev = nextMonthBookings
      .filter((b) => b.status === 'Confirmed')
      .reduce((s, b) => s + b.total, 0);
    const nextMonthTargetPct = Math.min(100, Math.round((nextMonthBookings.length / 40) * 100));
    const nextPendingPct = bookings.length
      ? Math.min(100, Math.round((nextPendingAll.length / bookings.length) * 100))
      : 0;

    return {
      pendingAll: nextPendingAll,
      pendingClaims: nextPendingClaims,
      goldCustomersCount: nextGoldCount,
      totalRedeemedVouchers: nextTotalRedeemed,
      activeCourtsCount: nextActiveCourtsCount,
      totalDayCapacity: nextTotalDayCapacity,
      todaySlotsCount: nextTodaySlotsCount,
      utilPct: nextUtilPct,
      monthBookings: nextMonthBookings,
      monthConfirmedRev: nextMonthConfirmedRev,
      monthTargetPct: nextMonthTargetPct,
      pendingPct: nextPendingPct,
    };
  }, [bookings, promoClaims, customers, courts, today]);

  // Queue Filtering
  const queueItems = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    return bookings.filter((b) => {
      if (queueFilter !== 'all' && b.status !== queueFilter) return false;
      if (q) {
        const hay = `${b.id} ${b.playerName} ${b.phone} ${b.email || ''} ${b.notes || ''} ${b.slots
          .map((s) => s.courtName)
          .join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [bookings, queueFilter, queueSearch]);

  const filteredPendingClaims = useMemo(() => {
    const q = queueSearch.trim().toLowerCase();
    if (!q) return pendingClaims;
    return pendingClaims.filter((c) =>
      `${c.code} ${c.customerName} ${c.customerPhone} ${c.customerEmail}`.toLowerCase().includes(q),
    );
  }, [pendingClaims, queueSearch]);

  const filteredStampCustomers = useMemo(() => {
    const pendingCustomerIds = new Set(pendingClaims.map((p) => p.customerId));
    const q = stampSearch.trim().toLowerCase();
    return [...customers]
      .sort((a, b) => (b.stamps ?? 0) - (a.stamps ?? 0) || a.name.localeCompare(b.name))
      .filter((c) => {
        const hasPending = pendingCustomerIds.has(c.id);
        if (stampFilter === 'gold10' && (c.stamps ?? 0) < STAMP_GOAL) return false;
        if (stampFilter === 'pending' && !hasPending) return false;
        if (q) {
          const hay = `${c.name} ${c.phone} ${c.email || ''} ${c.activeVoucherCode || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });
  }, [customers, pendingClaims, stampFilter, stampSearch]);

  const handleManualRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefreshAdmin();
    } finally {
      setRefreshing(false);
    }
  };

  // Calendar Grid Calculations (Monday-start)
  const firstDayMon = (new Date(calYear, calMonth, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
  const shiftCalMonth = (delta: number) => {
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

  const activeCourtIds = useMemo(
    () => new Set(courts.filter((c) => c.active).map((c) => c.id)),
    [courts],
  );

  const countRangeOccupancy = useCallback(
    (dates: string[], onlyCourtId?: string) => {
      const dateSet = new Set(dates);
      const matchingActiveCourts = onlyCourtId
        ? activeCourtIds.has(onlyCourtId)
          ? 1
          : 0
        : activeCourtIds.size;
      const capacity = matchingActiveCourts * HOURS.length * dates.length;
      const occupiedKeys = new Set<string>();
      const bookedKeys = new Set<string>();
      const blockedKeys = new Set<string>();

      bookings.forEach((b) => {
        if (b.status === 'Cancelled' || !dateSet.has(b.date)) return;
        b.slots.forEach((s) => {
          if (!activeCourtIds.has(s.courtId) || !VALID_HOUR_SET.has(s.hour)) return;
          if (onlyCourtId && s.courtId !== onlyCourtId) return;
          const key = `${b.date}::${s.courtId}::${s.hour}`;
          bookedKeys.add(key);
          occupiedKeys.add(key);
        });
      });

      blockedSlots.forEach((bl) => {
        if (
          !dateSet.has(bl.date) ||
          !activeCourtIds.has(bl.courtId) ||
          !VALID_HOUR_SET.has(bl.hour)
        ) {
          return;
        }
        if (onlyCourtId && bl.courtId !== onlyCourtId) return;
        const key = `${bl.date}::${bl.courtId}::${bl.hour}`;
        blockedKeys.add(key);
        occupiedKeys.add(key);
      });

      const bookedCount = bookedKeys.size;
      const blockedCount = blockedKeys.size;
      const emptySlots = Math.max(0, capacity - occupiedKeys.size);
      return { capacity, bookedCount, blockedCount, occupiedCount: occupiedKeys.size, emptySlots };
    },
    [activeCourtIds, bookings, blockedSlots],
  );

  const { selConfirmedSlots, selPendingSlots, selBookedTotal, selDayOccupancy, selPct } =
    useMemo(() => {
      const selBookings = bookings.filter((b) => b.date === selectedDate);
      const confirmed = selBookings
        .filter((b) => b.status === 'Confirmed')
        .reduce((s, b) => s + b.slots.length, 0);
      const pending = selBookings
        .filter((b) => b.status === 'Verifying')
        .reduce((s, b) => s + b.slots.length, 0);
      const occupancy = countRangeOccupancy([selectedDate]);
      const pct = Math.min(100, Math.round((occupancy.occupiedCount / totalDayCapacity) * 100));
      return {
        selConfirmedSlots: confirmed,
        selPendingSlots: pending,
        selBookedTotal: confirmed + pending,
        selDayOccupancy: occupancy,
        selPct: pct,
      };
    }, [bookings, selectedDate, countRangeOccupancy, totalDayCapacity]);

  const { resolvedTableCourt, tableCourtOccupancy, tableBookingByHour, tableBlockByHour } =
    useMemo(() => {
      const resolved = courts.find((c) => c.id === tableCourtId) || courts[0] || null;
      const occupancy = resolved
        ? countRangeOccupancy([selectedDate], resolved.id)
        : { capacity: 0, bookedCount: 0, blockedCount: 0, occupiedCount: 0, emptySlots: 0 };

      const bookingByHour = new Map<number, Booking>();
      const blockByHour = new Map<number, BlockedSlot>();
      if (resolved && resolved.active) {
        bookings.forEach((b) => {
          if (b.date !== selectedDate || b.status === 'Cancelled') return;
          b.slots.forEach((s) => {
            if (s.courtId === resolved.id) {
              bookingByHour.set(s.hour, b);
            }
          });
        });
        blockedSlots.forEach((bl) => {
          if (bl.date === selectedDate && bl.courtId === resolved.id) {
            blockByHour.set(bl.hour, bl);
          }
        });
      }
      return {
        resolvedTableCourt: resolved,
        tableCourtOccupancy: occupancy,
        tableBookingByHour: bookingByHour,
        tableBlockByHour: blockByHour,
      };
    }, [courts, tableCourtId, selectedDate, bookings, blockedSlots, countRangeOccupancy]);

  // Block Time Slots (Maintenance / Event) Calendar & Court Box-Grid Data
  const blkFirstDayMon = (new Date(blkCalYear, blkCalMonth, 1).getDay() + 6) % 7;
  const blkDaysInMonth = new Date(blkCalYear, blkCalMonth + 1, 0).getDate();
  const shiftBlkCalMonth = (delta: number) => {
    let m = blkCalMonth + delta;
    let y = blkCalYear;
    if (m < 0) {
      m = 11;
      y -= 1;
    } else if (m > 11) {
      m = 0;
      y += 1;
    }
    setBlkCalMonth(m);
    setBlkCalYear(y);
  };

  const {
    blkDateCounts,
    blkDateFirstCourt,
    resolvedBlkCourtObj,
    blkBookingByHour,
    blkBlockByHour,
    blkOpenHours,
    blkDateTotalBlocked,
    groupedBlockedRanges,
  } = useMemo(() => {
    const dateCounts = new Map<string, number>();
    const dateFirstCourt = new Map<string, string>();
    for (const bl of blockedSlots) {
      dateCounts.set(bl.date, (dateCounts.get(bl.date) || 0) + 1);
      if (!dateFirstCourt.has(bl.date)) {
        dateFirstCourt.set(bl.date, bl.courtId);
      }
    }

    const courtObj = courts.find((c) => c.id === resolvedBlkCourt) || courts[0] || null;
    const bookingByHour = new Map<number, Booking>();
    const blockByHour = new Map<number, BlockedSlot>();

    if (courtObj) {
      for (const b of bookings) {
        if (b.date !== blkDate || b.status === 'Cancelled') continue;
        for (const s of b.slots) {
          if (s.courtId === courtObj.id) {
            bookingByHour.set(s.hour, b);
          }
        }
      }
      for (const bl of blockedSlots) {
        if (bl.date === blkDate && bl.courtId === courtObj.id) {
          blockByHour.set(bl.hour, bl);
        }
      }
    }

    const openHours = courtObj
      ? HOURS.filter((h) => !blockByHour.has(h) && !bookingByHour.has(h))
      : [];

    const sortedBlocks = [...blockedSlots].sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        a.courtId.localeCompare(b.courtId) ||
        a.hour - b.hour,
    );

    const groups: Array<{
      key: string;
      date: string;
      courtId: string;
      startHour: number;
      endHour: number;
      reason: string;
      reasonKey: string;
      ids: string[];
    }> = [];

    for (const bl of sortedBlocks) {
      const reasonText = (bl.reason || 'Maintenance').trim() || 'Maintenance';
      const reasonKey = reasonText.toLowerCase();
      const prev = groups[groups.length - 1];
      if (
        prev &&
        prev.date === bl.date &&
        prev.courtId === bl.courtId &&
        prev.reasonKey === reasonKey &&
        (bl.hour === prev.endHour || bl.hour === prev.endHour - 1)
      ) {
        if (bl.hour === prev.endHour) {
          prev.endHour = bl.hour + 1;
        }
        prev.ids.push(bl.id);
      } else {
        groups.push({
          key: `${bl.date}::${bl.courtId}::${bl.hour}::${bl.id}`,
          date: bl.date,
          courtId: bl.courtId,
          startHour: bl.hour,
          endHour: bl.hour + 1,
          reason: reasonText,
          reasonKey,
          ids: [bl.id],
        });
      }
    }

    return {
      blkDateCounts: dateCounts,
      blkDateFirstCourt: dateFirstCourt,
      resolvedBlkCourtObj: courtObj,
      blkBookingByHour: bookingByHour,
      blkBlockByHour: blockByHour,
      blkOpenHours: openHours,
      blkDateTotalBlocked: dateCounts.get(blkDate) || 0,
      groupedBlockedRanges: groups,
    };
  }, [blockedSlots, bookings, courts, blkDate, resolvedBlkCourt]);

  const activeBlkSelectedHours = useMemo(
    () => blkSelectedHours.filter((h) => !blkBlockByHour.has(h) && !blkBookingByHour.has(h)),
    [blkSelectedHours, blkBlockByHour, blkBookingByHour],
  );
  const activeBlkSelectedSet = useMemo(
    () => new Set<number>(activeBlkSelectedHours),
    [activeBlkSelectedHours],
  );

  const toggleBlkHour = (hour: number) => {
    setBlkSelectedHours((prev) =>
      prev.includes(hour) ? prev.filter((h) => h !== hour) : [...prev, hour].sort((a, b) => a - b),
    );
  };

  const openBlockDayPopup = (iso: string, preferredCourtId?: string) => {
    const dt = parseLocalISO(iso);
    setBlkCalYear(dt.getFullYear());
    setBlkCalMonth(dt.getMonth());
    setBlkDate(iso);
    if (preferredCourtId) {
      setBlkCourt(preferredCourtId);
    } else {
      const hasBlockOnCurrentCourt = blockedSlots.some(
        (bl) => bl.date === iso && bl.courtId === resolvedBlkCourt,
      );
      if (!hasBlockOnCurrentCourt) {
        const firstCourtForDay = blkDateFirstCourt.get(iso);
        if (firstCourtForDay) {
          setBlkCourt(firstCourtForDay);
        }
      }
    }
    setBlkSelectedHours([]);
    setBlkUnlocked(true);
    setBlkModalOpen(true);
  };

  const formatCompactBoxRange = formatCompactHourRange;

  // Graph Data
  const { graphPoints, graphSubtitle, graphOccupancy, graphTotal } = useMemo(() => {
    const points: Array<{ label: string; confirmed: number; pending: number; total: number }> = [];
    let subtitle = '';
    const rangeDates: string[] = [];

    if (graphRange === 'day') {
      subtitle = `Hourly booked slots · ${formatDisplayDate(selectedDate)}`;
      rangeDates.push(selectedDate);
      const buckets = [
        { label: '5–8A', hrs: [5, 6, 7] },
        { label: '4–6P', hrs: [16, 17] },
        { label: '6–8P', hrs: [18, 19] },
        { label: '8–10P', hrs: [20, 21] },
        { label: '10–12A', hrs: [22, 23] },
      ];
      const dayBooks = bookings.filter((b) => b.date === selectedDate && b.status !== 'Cancelled');
      buckets.forEach((bk) => {
        let conf = 0;
        let pend = 0;
        dayBooks.forEach((b) => {
          const count = b.slots.filter((s) => bk.hrs.includes(s.hour)).length;
          if (b.status === 'Confirmed') conf += count;
          else if (b.status === 'Verifying') pend += count;
        });
        points.push({ label: bk.label, confirmed: conf, pending: pend, total: conf + pend });
      });
    } else if (graphRange === 'week') {
      subtitle = `7-day performance ending ${formatDisplayDate(selectedDate)}`;
      for (let i = -6; i <= 0; i++) {
        const iso = addDaysISO(selectedDate, i);
        rangeDates.push(iso);
        const dt = parseLocalISO(iso);
        const dayBooks = bookings.filter((b) => b.date === iso && b.status !== 'Cancelled');
        const conf = dayBooks
          .filter((b) => b.status === 'Confirmed')
          .reduce((s, b) => s + b.slots.length, 0);
        const pend = dayBooks
          .filter((b) => b.status === 'Verifying')
          .reduce((s, b) => s + b.slots.length, 0);
        points.push({
          label: `${SHORT_DAYS[dt.getDay()]} ${dt.getDate()}`,
          confirmed: conf,
          pending: pend,
          total: conf + pend,
        });
      }
    } else {
      const dt = parseLocalISO(selectedDate);
      const y = dt.getFullYear();
      const m = dt.getMonth();
      const prefix = `${y}-${String(m + 1).padStart(2, '0')}`;
      const totalDaysInRangeMonth = new Date(y, m + 1, 0).getDate();
      for (let d = 1; d <= totalDaysInRangeMonth; d++) {
        rangeDates.push(`${prefix}-${String(d).padStart(2, '0')}`);
      }
      subtitle = `Weekly totals · ${MONTH_NAMES[m]} ${y}`;
      const weeks = [
        { label: 'Wk 1', start: 1, end: 7 },
        { label: 'Wk 2', start: 8, end: 14 },
        { label: 'Wk 3', start: 15, end: 21 },
        { label: 'Wk 4', start: 22, end: 31 },
      ];
      const mBooks = bookings.filter((b) => b.date.startsWith(prefix) && b.status !== 'Cancelled');
      weeks.forEach((wk) => {
        let conf = 0;
        let pend = 0;
        mBooks.forEach((b) => {
          const dNum = Number(b.date.split('-')[2]);
          if (dNum >= wk.start && dNum <= wk.end) {
            if (b.status === 'Confirmed') conf += b.slots.length;
            else if (b.status === 'Verifying') pend += b.slots.length;
          }
        });
        points.push({ label: wk.label, confirmed: conf, pending: pend, total: conf + pend });
      });
    }

    const occupancy = countRangeOccupancy(rangeDates);
    const total = points.reduce((s, p) => s + p.total, 0);
    return {
      graphPoints: points,
      graphSubtitle: subtitle,
      graphOccupancy: occupancy,
      graphTotal: total,
    };
  }, [graphRange, selectedDate, bookings, countRangeOccupancy]);

  let resolvedIdx = activePointIdx;
  if (resolvedIdx === null || resolvedIdx >= graphPoints.length) {
    let bestIdx = Math.max(0, graphPoints.length - 1);
    let bestVal = -1;
    graphPoints.forEach((p, idx) => {
      if (p.total >= bestVal) {
        bestVal = p.total;
        bestIdx = idx;
      }
    });
    resolvedIdx = bestIdx;
  }

  const maxVal = Math.max(4, ...graphPoints.map((p) => Math.max(p.confirmed, p.pending, p.total)));
  const W = 460;
  const H = 216;
  const padL = 30;
  const padR = 22;
  const padT = 50;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const stepX = graphPoints.length > 1 ? plotW / (graphPoints.length - 1) : 0;
  const toX = (i: number) => padL + i * stepX;
  const toY = (v: number) => padT + plotH - (v / maxVal) * plotH;

  const smoothPath = (vals: number[]) => {
    if (!vals.length) return '';
    let d = `M ${toX(0)} ${toY(vals[0])}`;
    for (let i = 0; i < vals.length - 1; i++) {
      const x0 = toX(i);
      const y0 = toY(vals[i]);
      const x1 = toX(i + 1);
      const y1 = toY(vals[i + 1]);
      const cx = (x0 + x1) / 2;
      d += ` C ${cx} ${y0}, ${cx} ${y1}, ${x1} ${y1}`;
    }
    return d;
  };

  const confPath = smoothPath(graphPoints.map((p) => p.confirmed));
  const pendPath = smoothPath(graphPoints.map((p) => p.pending));
  const confArea =
    graphPoints.length > 0
      ? `${confPath} L ${toX(graphPoints.length - 1)} ${padT + plotH} L ${toX(0)} ${padT + plotH} Z`
      : '';
  const hi = graphPoints[resolvedIdx];
  const hiX = toX(resolvedIdx);
  // Clamp tooltip position safely so it never clips off narrow phone edges
  const hiPctX = Math.min(72, Math.max(28, (hiX / W) * 100));
  const yTicks = [0, Math.round(maxVal / 2), maxVal];

  // Revenue Split
  const { confirmedBookings, totalConfirmedRev, courtTotals, maxCourtRev } = useMemo(() => {
    const confirmed = bookings.filter((b) => b.status === 'Confirmed');
    const totalRev = confirmed.reduce((s, b) => s + b.total, 0);
    const totals = courts.map((c) => {
      const rev = confirmed.reduce(
        (sum, b) =>
          sum + b.slots.filter((s) => s.courtId === c.id).reduce((s2, x) => s2 + x.rate, 0),
        0,
      );
      return { court: c, rev };
    });
    return {
      confirmedBookings: confirmed,
      totalConfirmedRev: totalRev,
      courtTotals: totals,
      maxCourtRev: Math.max(150, ...totals.map((x) => x.rev)),
    };
  }, [bookings, courts]);

  // Full Booking Log Filter
  const logFiltered = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return bookings.filter((b) => {
      if (logFilter === 'Walk-In' && !b.isWalkIn) return false;
      if (logFilter !== 'all' && logFilter !== 'Walk-In' && b.status !== logFilter) return false;
      if (
        q &&
        !`${b.id} ${b.playerName} ${b.phone} ${b.email || ''} ${b.notes || ''}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [bookings, logFilter, logSearch]);

  return (
    <section id="phase-admin" className="min-h-screen flex flex-col bg-cream-50">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-forest-800 text-cream-50 border-b border-forest-900 shadow-sm">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-13 sm:h-16 py-1 sm:py-2 flex items-center justify-between lg:grid lg:grid-cols-[1fr_auto_1fr] gap-2 sm:gap-3 animate-portal-header">
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <TCLogoMark className="h-7 sm:h-9 w-auto" label="The Courtside" />
            <span className="font-sans text-xs sm:text-sm font-bold text-cream-200/95 tracking-wide whitespace-nowrap">
              Admin
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-1 bg-forest-900/75 p-1 rounded-full border border-white/10 lg:justify-self-center">
            <button
              type="button"
              onClick={() => onTabChange('overview')}
              className={`px-4 py-1.5 rounded-full text-xs font-bold transition inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'overview'
                  ? 'bg-cream-50 text-forest-950 shadow-sm'
                  : 'text-cream-100/80 hover:text-cream-50'
              }`}
            >
              {tab === 'overview' && (
                <span className="w-1.5 h-1.5 rounded-full bg-tangerine-500 shrink-0" aria-hidden="true" />
              )}
              <span>Overview</span>
            </button>
            <button
              type="button"
              onClick={() => onTabChange('bookings')}
              className={`px-4 py-1.5 rounded-full text-xs font-bold transition inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'bookings'
                  ? 'bg-cream-50 text-forest-950 shadow-sm'
                  : 'text-cream-100/80 hover:text-cream-50'
              }`}
            >
              {tab === 'bookings' && (
                <span className="w-1.5 h-1.5 rounded-full bg-tangerine-500 shrink-0" aria-hidden="true" />
              )}
              <span>All Bookings</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums ${
                  pendingAll.length > 0
                    ? 'bg-tangerine-500 text-white'
                    : 'bg-forest-800 text-cream-50'
                }`}
              >
                {pendingAll.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onTabChange('stamps')}
              className={`px-4 py-1.5 rounded-full text-xs font-bold transition inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'stamps'
                  ? 'bg-cream-50 text-forest-950 shadow-sm'
                  : 'text-cream-100/80 hover:text-cream-50'
              }`}
            >
              {tab === 'stamps' && (
                <span className="w-1.5 h-1.5 rounded-full bg-gold-500 shrink-0" aria-hidden="true" />
              )}
              <span>Stamps</span>
              {pendingClaims.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-gold-400 text-forest-950 text-[10px] font-extrabold tabular-nums">
                  {pendingClaims.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => onTabChange('setup')}
              className={`px-4 py-1.5 rounded-full text-xs font-bold transition inline-flex items-center gap-1.5 cursor-pointer ${
                tab === 'setup'
                  ? 'bg-cream-50 text-forest-950 shadow-sm'
                  : 'text-cream-100/80 hover:text-cream-50'
              }`}
            >
              {tab === 'setup' && (
                <span className="w-1.5 h-1.5 rounded-full bg-tangerine-500 shrink-0" aria-hidden="true" />
              )}
              <span>Setup</span>
            </button>
          </nav>

          <div className="flex items-center justify-end gap-1 sm:gap-2 shrink-0 lg:justify-self-end">
            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={refreshing}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-60 text-cream-50 flex items-center justify-center transition cursor-pointer shrink-0"
              title="Refresh bookings & stamps"
              aria-label="Refresh admin data"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onOpenWalkIn}
              disabled={courts.length === 0}
              className="h-8 sm:h-9 px-2 sm:px-3.5 rounded-full bg-cream-200 hover:bg-cream-100 disabled:opacity-50 text-forest-950 text-[11px] sm:text-xs font-extrabold transition cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Walk-In</span>
            </button>
            <button
              type="button"
              onClick={onLockAndExit}
              className="h-8 w-8 sm:h-9 sm:w-auto sm:px-3.5 rounded-full bg-white/10 hover:bg-white/20 text-cream-50 text-xs font-bold transition inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              aria-label="Lock and exit admin"
            >
              <Lock className="w-3.5 h-3.5" />
              <span className="hidden sm:inline whitespace-nowrap">Lock &amp; Exit</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 pt-3 sm:pt-5 pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:pb-10 animate-portal-content">
        {/* TAB 1: OVERVIEW (Mobile shows KPIs & Chart FIRST, Queue below; Desktop keeps Left Queue + Right Workspace) */}
        {tab === 'overview' && (
          <div className="grid lg:grid-cols-12 gap-3 sm:gap-5 items-start">
            {/* QUEUE SIDEBAR */}
            <aside className="order-2 lg:order-1 lg:col-span-4 glass-white rounded-2xl sm:rounded-3xl p-3 sm:p-5 space-y-2.5 sm:space-y-3.5 lg:sticky lg:top-20">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display font-bold text-base sm:text-lg text-forest-950">Booking Queue</h2>
                  <p className="text-[10.5px] sm:text-[11px] text-forest-800/65">
                    Full customer details · Auto-refreshes live
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {pendingClaims.length > 0 && (
                    <span className="px-2 py-0.5 sm:py-1 rounded-full bg-gold-400 text-forest-950 text-[9.5px] sm:text-[10px] font-extrabold tabular-nums">
                      {pendingClaims.length} Gold
                    </span>
                  )}
                  <span
                    className={`px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[10px] sm:text-[11px] font-extrabold tabular-nums ${
                      pendingAll.length > 0
                        ? 'bg-tangerine-50 border border-tangerine-200 text-tangerine-700'
                        : 'bg-cream-100 text-forest-800/70'
                    }`}
                  >
                    {pendingAll.length} Pending
                  </span>
                </div>
              </div>

              <div className="relative">
                <Search className="w-4 h-4 text-forest-800/40 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={queueSearch}
                  onChange={(e) => setQueueSearch(e.target.value)}
                  placeholder="Search name, mobile, email, ref, code..."
                  className="tap-target sm:min-h-0 w-full bg-cream-50 border border-forest-800/12 rounded-xl pl-9 pr-3 py-1.5 sm:py-2 text-base sm:text-xs font-medium text-forest-950 placeholder:text-forest-800/45 focus:outline-none focus:border-forest-800"
                />
              </div>

              <div className="grid grid-cols-3 gap-1 bg-cream-100 p-0.5 sm:p-1 rounded-full">
                {(
                  [
                    ['Verifying', 'Pending'],
                    ['Confirmed', 'Booked'],
                    ['all', 'All'],
                  ] as Array<[QueueFilter, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setQueueFilter(key)}
                    className={`min-h-[32px] sm:min-h-0 py-1 sm:py-1.5 rounded-full text-[11px] font-bold transition cursor-pointer ${
                      queueFilter === key
                        ? 'bg-forest-800 text-cream-50 shadow-sm'
                        : 'text-forest-900/70 hover:text-forest-950'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="space-y-2.5 lg:max-h-[calc(100vh-17.5rem)] lg:min-h-[420px] lg:overflow-y-auto lg:pr-1">
                {/* GOLD PROMO VOUCHER CLAIM BOXES */}
                {filteredPendingClaims.map((claim) => (
                  <div
                    key={claim.id}
                    className="rounded-2xl bg-gold-50 border-2 border-gold-400 p-3.5 shadow-sm space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-gold-700">
                        <Award className="w-3.5 h-3.5 text-gold-600" />
                        <span>Promo Voucher Claim</span>
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-gold-400 text-forest-950 text-[10px] font-extrabold tabular-nums">
                        {claim.stampsAtClaim}/{STAMP_GOAL} Gold
                      </span>
                    </div>

                    <div className="space-y-0.5">
                      <p className="text-sm font-extrabold text-forest-950 truncate">
                        {claim.customerName}
                      </p>
                      <p className="text-[11px] font-semibold text-forest-900/80 tabular-nums break-all">
                        {claim.customerPhone}
                        {claim.customerEmail ? ` · ${claim.customerEmail}` : ''}
                      </p>
                    </div>

                    <div className="bg-white/90 border border-gold-400/60 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-gold-700">
                        Code
                      </span>
                      <span className="font-mono font-extrabold text-xs text-forest-950 select-all">
                        {claim.code}
                      </span>
                    </div>

                    <p className="text-[10px] font-semibold text-forest-800/70 tabular-nums">
                      Passed {formatExactDateTime(claim.submittedAt)}
                    </p>

                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-gold-400/40">
                      <span className="text-[10px] font-extrabold uppercase tracking-wide text-gold-700">
                        Verify Eligibility
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busyClaimId === claim.id}
                          onClick={() => onDecidePromoClaim(claim, 'Rejected')}
                          className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-clay-100 disabled:opacity-50 text-clay-600 border border-clay-500/30 text-[11px] font-extrabold transition cursor-pointer"
                        >
                          ✕ Reject
                        </button>
                        <button
                          type="button"
                          disabled={busyClaimId === claim.id}
                          onClick={() => onDecidePromoClaim(claim, 'Accepted')}
                          className="px-2.5 py-1.5 rounded-lg bg-gold-500 hover:bg-gold-600 disabled:opacity-50 text-forest-950 text-[11px] font-extrabold transition cursor-pointer"
                        >
                          ✓ Accept
                        </button>
                      </div>
                    </div>
                  </div>
                ))}

                {queueItems.length === 0 && filteredPendingClaims.length === 0 ? (
                  <div className="bg-cream-50 border border-forest-800/8 rounded-2xl p-5 text-center text-xs font-semibold text-forest-800/60">
                    No bookings in this queue.
                  </div>
                ) : (
                  queueItems.map((b) => {
                    const initials = b.playerName
                      .split(' ')
                      .filter(Boolean)
                      .map((w) => w[0])
                      .slice(0, 2)
                      .join('')
                      .toUpperCase();
                    const cardTint =
                      b.status === 'Verifying'
                        ? 'bg-amberwarm-100/55 border-amberwarm-600/25'
                        : b.status === 'Confirmed'
                          ? 'bg-sage-100/55 border-sage-500/20'
                          : 'bg-cream-100/70 border-forest-800/10 opacity-75';
                    const slotSummary = b.slots.length
                      ? b.slots.map((s) => `${s.courtName} (${formatShortHour(s.hour)})`).join(', ')
                      : 'No slots';

                    return (
                      <div
                        key={b.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => onInspectBooking(b)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onInspectBooking(b);
                          }
                        }}
                        className={`rounded-2xl border p-3 transition hover:shadow-card cursor-pointer space-y-2 ${cardTint}`}
                      >
                        <div className="flex items-start gap-2.5">
                          <div className="w-9 h-9 rounded-full bg-forest-800 text-cream-50 font-display font-bold text-xs flex items-center justify-center shrink-0">
                            {initials || 'P'}
                          </div>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center justify-between gap-1">
                              <p className="text-xs font-extrabold text-forest-950 truncate">
                                {b.playerName}
                              </p>
                              <span className="font-display font-extrabold text-xs text-forest-950 shrink-0 tabular-nums">
                                ₱{b.total}
                              </span>
                            </div>
                            <p className="text-[11px] font-semibold text-forest-900/80 tabular-nums break-all">
                              {b.phone}
                              {b.email ? ` · ${b.email}` : ''}
                            </p>
                            <p className="text-[11px] font-bold text-forest-800/90 leading-snug">
                              Play: {formatDisplayDate(b.date)} · {slotSummary}
                            </p>
                            <p className="text-[11px] font-semibold text-forest-800/65 tabular-nums">
                              Booked {formatExactDateTime(b.createdAt)}
                            </p>
                            <p className="text-[10.5px] font-mono text-forest-800/60 truncate">
                              {b.id} · {b.paymentMethod}
                              {b.notes ? ` · Note: ${b.notes}` : ''}
                            </p>
                          </div>
                          <div
                            className={`w-9 h-9 rounded-xl border overflow-hidden shrink-0 flex items-center justify-center shadow-sm ${
                              b.receiptData || b.hasReceipt
                                ? 'bg-sage-100/70 border-sage-500/30'
                                : 'bg-white border-forest-800/15'
                            }`}
                            title={
                              b.receiptData || b.hasReceipt
                                ? 'Receipt attached — click to view'
                                : 'No receipt attached'
                            }
                          >
                            {b.receiptData ? (
                              <img
                                src={b.receiptData}
                                alt="Receipt thumbnail"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <FileText
                                className={`w-4 h-4 ${
                                  b.hasReceipt ? 'text-sage-600' : 'text-forest-800/45'
                                }`}
                              />
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-forest-800/8">
                          <span
                            className={`text-[10px] font-extrabold uppercase tracking-wide ${
                              b.status === 'Verifying'
                                ? 'text-tangerine-600'
                                : b.status === 'Confirmed'
                                  ? 'text-sage-600'
                                  : 'text-clay-600'
                            }`}
                          >
                            {b.status}
                            {b.stampAwarded ? ' · +1 Stamp' : ''}
                          </span>
                          <div
                            className="flex items-center gap-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => onEditBooking(b)}
                              className="px-2 py-1.5 rounded-lg bg-white hover:bg-cream-100 text-forest-900 border border-forest-800/15 text-[11px] font-bold transition inline-flex items-center gap-1 cursor-pointer"
                              aria-label={`Edit booking ${b.id}`}
                            >
                              <Pencil className="w-3 h-3" />
                              Edit
                            </button>
                            {b.status === 'Verifying' ? (
                              <>
                                <button
                                  type="button"
                                  disabled={busyId === b.id}
                                  onClick={() => onRejectBooking(b)}
                                  className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-clay-100 text-clay-600 border border-clay-500/25 text-[11px] font-extrabold transition cursor-pointer"
                                >
                                  ✕ Reject
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === b.id}
                                  onClick={() => onApproveBooking(b)}
                                  className="px-2.5 py-1.5 rounded-lg bg-forest-800 hover:bg-forest-900 text-cream-50 text-[11px] font-extrabold transition cursor-pointer"
                                >
                                  ✓ Approve
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onInspectBooking(b)}
                                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-cream-100 text-forest-900 border border-forest-800/12 text-[11px] font-bold transition cursor-pointer"
                              >
                                Details →
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </aside>

            {/* RIGHT WORKSPACE (Shown FIRST on phones) */}
            <div className="order-1 lg:order-2 lg:col-span-8 space-y-3 sm:space-y-5">
              {/* Top KPI Strip */}
              <div className="grid sm:grid-cols-3 gap-2.5 sm:gap-4 items-stretch">
                <div className="glass-white rounded-2xl sm:rounded-3xl p-3 sm:p-5 flex flex-col justify-between gap-2.5">
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-extrabold text-xl sm:text-2xl xl:text-3xl text-forest-950 leading-none tabular-nums">
                        {todaySlotsCount}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-sage-100 text-sage-600 text-[10px] font-extrabold tabular-nums shrink-0">
                        {utilPct}%
                      </span>
                    </div>
                    <p className="text-[11px] sm:text-xs font-bold text-forest-800/75">Reserved Today</p>
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10.5px] sm:text-[11px] text-forest-800/60 font-semibold tabular-nums">
                      <span>Court Utilization</span>
                      <span>
                        {todaySlotsCount} / {totalDayCapacity} hrs
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-cream-200 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-forest-800"
                        style={{ width: `${utilPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="glass-white rounded-2xl sm:rounded-3xl p-3 sm:p-5 flex flex-col justify-between gap-2.5">
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-extrabold text-xl sm:text-2xl xl:text-3xl text-forest-950 leading-none tabular-nums">
                        {monthBookings.length}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-forest-100 text-forest-800 text-[10px] font-extrabold tabular-nums shrink-0">
                        ₱{monthConfirmedRev.toLocaleString()}
                      </span>
                    </div>
                    <p className="text-[11px] sm:text-xs font-bold text-forest-800/75">This Month</p>
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10.5px] sm:text-[11px] text-forest-800/60 font-semibold tabular-nums">
                      <span>Monthly Pace</span>
                      <span>{monthTargetPct}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-cream-200 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-sage-500"
                        style={{ width: `${monthTargetPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="glass-white rounded-2xl sm:rounded-3xl p-3 sm:p-5 flex flex-col justify-between gap-2.5">
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-extrabold text-xl sm:text-2xl xl:text-3xl text-tangerine-600 leading-none tabular-nums">
                        {pendingAll.length}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                          pendingAll.length
                            ? 'bg-tangerine-50 border border-tangerine-200 text-tangerine-700'
                            : 'bg-cream-100 text-forest-800/65'
                        }`}
                      >
                        {pendingAll.length ? 'Action' : 'Clear'}
                      </span>
                    </div>
                    <p className="text-[11px] sm:text-xs font-bold text-forest-800/75">Need Verification</p>
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10.5px] sm:text-[11px] text-forest-800/60 font-semibold tabular-nums">
                      <span>Pending Queue Share</span>
                      <span>{pendingPct}%</span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-cream-200 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-tangerine-500"
                        style={{ width: `${pendingPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Calendar beside Performance Graph */}
              <div className="grid md:grid-cols-12 gap-3 sm:gap-4 items-stretch">
                <div className="md:col-span-6 xl:col-span-5 glass-white rounded-2xl sm:rounded-3xl p-3 sm:p-5 flex flex-col justify-between space-y-2.5 sm:space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-display font-bold text-sm sm:text-base text-forest-950">
                        Booking Calendar
                      </h3>
                      <p className="text-[10.5px] sm:text-[11px] text-forest-800/60">Tap a day to update view</p>
                    </div>
                    <div className="flex items-center gap-0.5 sm:gap-1 bg-cream-100 rounded-full px-1 sm:px-1.5 py-0.5 sm:py-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => shiftCalMonth(-1)}
                        className="w-6 h-6 xl:w-7 xl:h-7 rounded-full hover:bg-cream-200 text-forest-900 flex items-center justify-center text-xs font-bold cursor-pointer"
                        aria-label="Previous month"
                      >
                        &lt;
                      </button>
                      <span className="text-[11px] font-extrabold text-forest-950 px-1 whitespace-nowrap">
                        {SHORT_MONTHS[calMonth]} {calYear}
                      </span>
                      <button
                        type="button"
                        onClick={() => shiftCalMonth(1)}
                        className="w-6 h-6 xl:w-7 xl:h-7 rounded-full hover:bg-cream-200 text-forest-900 flex items-center justify-center text-xs font-bold cursor-pointer"
                        aria-label="Next month"
                      >
                        &gt;
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-7 text-center text-[10px] font-extrabold uppercase text-forest-800/50">
                    <span>Mo</span>
                    <span>Tu</span>
                    <span>We</span>
                    <span>Th</span>
                    <span>Fr</span>
                    <span>Sa</span>
                    <span>Su</span>
                  </div>

                  <div className="grid grid-cols-7 gap-1 text-center">
                    {Array.from({ length: firstDayMon }).map((_, i) => (
                      <div key={`apad-${i}`} />
                    ))}
                    {Array.from({ length: daysInMonth }).map((_, idx) => {
                      const d = idx + 1;
                      const iso = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(
                        d,
                      ).padStart(2, '0')}`;
                      const dayBooks = bookings.filter(
                        (b) => b.date === iso && b.status !== 'Cancelled',
                      );
                      const hasPending = dayBooks.some((b) => b.status === 'Verifying');
                      const isSel = iso === selectedDate;
                      const isTod = iso === today;

                      return (
                        <button
                          key={iso}
                          type="button"
                          onClick={() => {
                            setSelectedDate(iso);
                            setActivePointIdx(null);
                          }}
                          className={`aspect-square w-full max-w-9 max-h-9 mx-auto rounded-full text-xs sm:text-[11px] font-bold transition relative flex items-center justify-center cursor-pointer tabular-nums ${
                            isSel
                              ? 'bg-forest-800 text-cream-50 shadow-sm'
                              : dayBooks.length > 0
                                ? 'bg-sage-100 text-forest-950 hover:bg-forest-100'
                                : 'text-forest-900/75 hover:bg-cream-100'
                          } ${isTod && !isSel ? 'ring-1 ring-forest-800' : ''}`}
                        >
                          <span>{d}</span>
                          {hasPending && !isSel && (
                            <span className="w-1.5 h-1.5 rounded-full bg-tangerine-500 absolute -top-0.5 -right-0.5" />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className="bg-cream-50 border border-forest-800/10 rounded-2xl p-3 space-y-1.5">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="font-extrabold text-forest-950">
                        {formatDisplayDate(selectedDate)}
                      </span>
                      <span className="font-bold text-forest-800">
                        {selBookedTotal} / {totalDayCapacity} slots
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-cream-200 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-forest-800"
                        style={{ width: `${selPct}%` }}
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-semibold text-forest-800/75 tabular-nums">
                      <span>
                        Confirmed: <strong className="text-sage-600">{selConfirmedSlots}</strong>
                      </span>
                      <span>
                        Pending: <strong className="text-tangerine-600">{selPendingSlots}</strong>
                      </span>
                      <span>
                        Empty: <strong className="text-emerald-700">{selDayOccupancy.emptySlots}</strong>
                      </span>
                      {selDayOccupancy.blockedCount > 0 && (
                        <span>
                          Blocked: <strong className="text-slate-600">{selDayOccupancy.blockedCount}</strong>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Performance Graph / Court Schedule Table Toggle Card */}
                <div className="md:col-span-6 xl:col-span-7 glass-white rounded-2xl sm:rounded-3xl p-3 sm:p-5 flex flex-col justify-between space-y-2.5 sm:space-y-3 overflow-hidden">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display font-bold text-sm sm:text-base text-forest-950">
                          Booking Performance
                        </h3>
                        <div
                          role="group"
                          aria-label="Booking performance view mode"
                          className="inline-flex items-center gap-0.5 bg-cream-100 border border-forest-800/12 p-0.5 rounded-full shrink-0"
                        >
                          <button
                            type="button"
                            onClick={() => setPerfViewMode('graph')}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold transition cursor-pointer ${
                              perfViewMode === 'graph'
                                ? 'bg-forest-800 text-cream-50 shadow-sm'
                                : 'text-forest-900/70 hover:text-forest-950'
                            }`}
                          >
                            <BarChart3 className="w-3 h-3" />
                            <span>Graph</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPerfViewMode('table');
                              if (!courts.some((c) => c.id === tableCourtId) && courts[0]) {
                                setTableCourtId(courts[0].id);
                              }
                            }}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold transition cursor-pointer ${
                              perfViewMode === 'table'
                                ? 'bg-forest-800 text-cream-50 shadow-sm'
                                : 'text-forest-900/70 hover:text-forest-950'
                            }`}
                          >
                            <Table2 className="w-3 h-3" />
                            <span>Table</span>
                          </button>
                        </div>
                      </div>
                      <p className="text-[10.5px] sm:text-[11px] text-forest-800/65">
                        {perfViewMode === 'graph'
                          ? graphSubtitle
                          : `${resolvedTableCourt ? resolvedTableCourt.name : 'Court'} daily schedule · ${formatDisplayDate(selectedDate)}`}
                      </p>
                    </div>

                    {perfViewMode === 'graph' ? (
                      <div className="flex items-center gap-1 bg-cream-100 p-1 rounded-full shrink-0">
                        {(['day', 'week', 'month'] as GraphRange[]).map((range) => (
                          <button
                            key={range}
                            type="button"
                            onClick={() => {
                              setGraphRange(range);
                              setActivePointIdx(null);
                            }}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold capitalize transition cursor-pointer ${
                              graphRange === range
                                ? 'bg-forest-800 text-cream-50 shadow-sm'
                                : 'text-forest-900/70 hover:text-forest-950'
                            }`}
                          >
                            {range}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="flex items-center gap-1 bg-cream-100 p-1 rounded-full shrink-0 max-w-full overflow-x-auto">
                        {courts.map((c) => {
                          const isCourtSelected = resolvedTableCourt?.id === c.id;
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => setTableCourtId(c.id)}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition whitespace-nowrap shrink-0 cursor-pointer ${
                                isCourtSelected
                                  ? 'bg-forest-800 text-cream-50 shadow-sm'
                                  : 'text-forest-900/70 hover:text-forest-950'
                              }`}
                            >
                              {c.name}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {perfViewMode === 'graph' ? (
                    <>
                      {hi && (
                        <div className="sm:hidden flex items-center justify-between gap-2 bg-cream-50 border border-forest-800/10 rounded-xl px-3 py-1.5 tabular-nums">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-forest-800/65">
                            {hi.label}
                          </span>
                          <span className="font-display font-extrabold text-xs text-forest-950">
                            {hi.confirmed} Confirmed{' '}
                            <span className="text-tangerine-600 font-sans text-[11px]">
                              · {hi.pending} Pend
                            </span>
                          </span>
                        </div>
                      )}

                      <div className="relative w-full aspect-[460/220] sm:aspect-auto sm:h-64 select-none overflow-hidden">
                        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-full">
                          <defs>
                            <linearGradient id="confFill" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="0%" stopColor="#0EA5E9" stopOpacity="0.24" />
                              <stop offset="100%" stopColor="#072B5C" stopOpacity="0.02" />
                            </linearGradient>
                          </defs>

                          {yTicks.map((v) => (
                            <g key={v}>
                              <line
                                x1={padL}
                                y1={toY(v)}
                                x2={W - padR}
                                y2={toY(v)}
                                stroke="#072B5C"
                                strokeOpacity="0.09"
                                strokeDasharray="3 3"
                              />
                              <text
                                x={padL - 8}
                                y={toY(v) + 3.5}
                                textAnchor="end"
                                fontSize="10.5"
                                fill="#041E42"
                                opacity="0.58"
                                fontWeight="600"
                              >
                                {v}
                              </text>
                            </g>
                          ))}

                          <path d={confArea} fill="url(#confFill)" />
                          <path
                            d={pendPath}
                            fill="none"
                            stroke="#D45D00"
                            strokeWidth="2"
                            strokeDasharray="4 3"
                            strokeLinecap="round"
                          />
                          <path
                            d={confPath}
                            fill="none"
                            stroke="#072B5C"
                            strokeWidth="2.6"
                            strokeLinecap="round"
                          />

                          <line
                            x1={hiX}
                            y1={padT}
                            x2={hiX}
                            y2={padT + plotH}
                            stroke="#0EA5E9"
                            strokeOpacity="0.38"
                            strokeWidth="1.5"
                          />

                          {graphPoints.map((p, i) => (
                            <g
                              key={p.label}
                              onClick={() => setActivePointIdx(i)}
                              className="cursor-pointer"
                            >
                              <circle
                                cx={toX(i)}
                                cy={toY(p.confirmed)}
                                r={i === resolvedIdx ? 5.5 : 3.5}
                                fill={i === resolvedIdx ? '#072B5C' : '#F4F8FC'}
                                stroke="#072B5C"
                                strokeWidth="2"
                              />
                              <circle cx={toX(i)} cy={toY(p.confirmed)} r="16" fill="transparent" />
                              <text
                                x={toX(i)}
                                y={H - 7}
                                textAnchor="middle"
                                fontSize="11"
                                fill="#041E42"
                                opacity={i === resolvedIdx ? 1 : 0.62}
                                fontWeight={i === resolvedIdx ? '800' : '600'}
                              >
                                {p.label}
                              </text>
                            </g>
                          ))}
                        </svg>

                        {hi && (
                          <div
                            className="hidden sm:block pointer-events-none absolute top-0.5 bg-white/95 border border-forest-800/12 rounded-2xl px-3 py-1.5 shadow-card max-w-[195px]"
                            style={{ left: `${hiPctX}%`, transform: 'translateX(-50%)' }}
                          >
                            <p className="text-[10px] font-extrabold uppercase tracking-wider text-forest-800/60">
                              {hi.label}
                            </p>
                            <p className="font-display font-extrabold text-sm text-forest-950 leading-tight whitespace-nowrap tabular-nums">
                              {hi.confirmed} Confirmed{' '}
                              <span className="text-tangerine-600 font-sans text-[11px]">
                                · {hi.pending} Pend
                              </span>
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-forest-800/65 pt-1 border-t border-forest-800/8">
                        <div className="flex items-center gap-3">
                          <span className="inline-flex items-center gap-1.5 font-semibold">
                            <span className="w-2.5 h-2.5 rounded-full bg-forest-800" />
                            Confirmed Slots
                          </span>
                          <span className="inline-flex items-center gap-1.5 font-semibold">
                            <span className="w-2.5 h-2.5 rounded-full bg-tangerine-500" />
                            Pending
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 tabular-nums">
                          <span className="font-extrabold text-forest-950">
                            {graphTotal} booked slot{graphTotal === 1 ? '' : 's'}
                          </span>
                          <span className="text-forest-800/30" aria-hidden="true">·</span>
                          <span className="font-extrabold text-emerald-700">
                            {graphOccupancy.emptySlots} empty slot{graphOccupancy.emptySlots === 1 ? '' : 's'}
                          </span>
                          {graphOccupancy.blockedCount > 0 && (
                            <>
                              <span className="text-forest-800/30" aria-hidden="true">·</span>
                              <span className="font-bold text-slate-600">
                                {graphOccupancy.blockedCount} blocked
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="sm:h-64 flex flex-col justify-between gap-2 overflow-y-auto">
                        {!resolvedTableCourt ? (
                          <div className="h-full min-h-[160px] bg-cream-50 border border-forest-800/10 rounded-2xl p-6 flex items-center justify-center text-center text-xs font-semibold text-forest-800/65">
                            No courts configured yet.
                          </div>
                        ) : !resolvedTableCourt.active ? (
                          <div className="h-full min-h-[160px] bg-slate-100 border border-slate-300 rounded-2xl p-6 flex flex-col items-center justify-center text-center space-y-1">
                            <p className="font-display font-bold text-sm text-slate-800">
                              {resolvedTableCourt.name} is currently closed
                            </p>
                            <p className="text-xs font-semibold text-slate-600">
                              Reactivate this court in Venue Settings to open its slots.
                            </p>
                          </div>
                        ) : (
                          ([
                            {
                              title: 'Morning · 5 AM – 8 AM',
                              hours: MORNING_HOURS,
                              gridClass: 'grid-cols-3',
                            },
                            {
                              title: 'Afternoon & Evening · 4 PM – 12 AM',
                              hours: EVENING_HOURS,
                              gridClass: 'grid-cols-2 sm:grid-cols-4',
                            },
                          ] as const).map((session, sIdx) => (
                            <div key={session.title} className="space-y-1.5">
                              {sIdx > 0 && (
                                <div className="flex items-center gap-2 text-[9.5px] font-bold uppercase tracking-wider text-forest-800/45 leading-none pb-0.5">
                                  <span className="flex-1 h-px bg-forest-800/12" />
                                  <span>Closed 8 AM – 4 PM</span>
                                  <span className="flex-1 h-px bg-forest-800/12" />
                                </div>
                              )}
                              <div className="flex items-center justify-between gap-2 px-0.5 leading-none">
                                <span className="text-[10px] font-extrabold uppercase tracking-wider text-forest-800/70">
                                  {session.title}
                                </span>
                                <span className="text-[10px] font-semibold text-forest-800/50 tabular-nums">
                                  {resolvedTableCourt.name} · ₱{resolvedTableCourt.rate}/hr
                                </span>
                              </div>
                              <div className={`grid ${session.gridClass} gap-1.5`}>
                                {session.hours.map((hr) => {
                                  const booking = tableBookingByHour.get(hr);
                                  const block = tableBlockByHour.get(hr);
                                  const timeLabel = formatCompactBoxRange(hr);

                                  if (booking) {
                                    const isConfirmed = booking.status === 'Confirmed';
                                    const firstName = isConfirmed
                                      ? getFirstName(booking.playerName)
                                      : '';
                                    return (
                                      <button
                                        key={`box-${hr}`}
                                        type="button"
                                        onClick={() => onInspectBooking(booking)}
                                        title={`${formatHourRange(hr)} · ${isConfirmed ? 'Booked' : 'Verifying'} by ${booking.playerName}${booking.isWalkIn ? ' (Walk-In)' : ''}`}
                                        className={`h-[54px] min-w-0 overflow-hidden rounded-xl border px-1.5 flex flex-col items-center justify-center text-center transition cursor-pointer ${
                                          isConfirmed
                                            ? `bg-red-100 hover:bg-red-200/80 border-red-300 text-red-950 ${
                                                firstName ? 'py-1 gap-[2px]' : 'py-1.5 gap-1'
                                              }`
                                            : 'bg-amber-100 hover:bg-amber-200/80 border-amber-300 text-amber-950 py-1.5 gap-1'
                                        }`}
                                      >
                                        <span
                                          className={`font-bold tabular-nums leading-none whitespace-nowrap ${
                                            isConfirmed && firstName ? 'text-[10px]' : 'text-[10.5px]'
                                          }`}
                                        >
                                          {timeLabel}
                                        </span>
                                        <span
                                          className={`font-extrabold uppercase tracking-wide px-1.5 rounded-md leading-none ${
                                            isConfirmed
                                              ? `bg-red-600 text-white ${
                                                  firstName ? 'text-[8.5px] py-[2px]' : 'text-[9.5px] py-0.5'
                                                }`
                                              : 'bg-amber-600 text-white text-[9.5px] py-0.5'
                                          }`}
                                        >
                                          {isConfirmed ? 'Booked' : 'Verifying'}
                                        </span>
                                        {isConfirmed && firstName && (
                                          <span className="text-[9px] font-semibold text-red-900/80 leading-none truncate max-w-full">
                                            {firstName}
                                          </span>
                                        )}
                                      </button>
                                    );
                                  }

                                  if (block) {
                                    const reason = block.reason || 'Maintenance';
                                    return (
                                      <div
                                        key={`box-${hr}`}
                                        title={`${formatHourRange(hr)} · Blocked: ${reason}`}
                                        className="h-[54px] rounded-xl border border-slate-300 bg-slate-200/80 text-slate-800 px-1.5 py-1.5 flex flex-col items-center justify-center gap-1 text-center"
                                      >
                                        <span className="text-[10.5px] font-bold tabular-nums leading-none whitespace-nowrap text-slate-700">
                                          {timeLabel}
                                        </span>
                                        <span className="text-[9.5px] font-extrabold uppercase tracking-wide px-1.5 py-0.5 rounded-md leading-none bg-slate-600 text-white">
                                          Blocked
                                        </span>
                                      </div>
                                    );
                                  }

                                  return (
                                    <div
                                      key={`box-${hr}`}
                                      title={`${formatHourRange(hr)} · Empty (${resolvedTableCourt.name} · ₱${resolvedTableCourt.rate}/hr)`}
                                      className="h-[54px] rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-950 px-1.5 py-1.5 flex flex-col items-center justify-center gap-1 text-center"
                                    >
                                      <span className="text-[10.5px] font-bold tabular-nums leading-none whitespace-nowrap text-emerald-900">
                                        {timeLabel}
                                      </span>
                                      <span className="text-[9.5px] font-extrabold uppercase tracking-wide px-1.5 py-0.5 rounded-md leading-none bg-emerald-600 text-white">
                                        Empty
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-forest-800/65 pt-1 border-t border-forest-800/8">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="inline-flex items-center gap-1.5 font-semibold">
                            <span className="w-2.5 h-2.5 rounded-full bg-red-600" />
                            Booked
                          </span>
                          <span className="inline-flex items-center gap-1.5 font-semibold">
                            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                            Verifying
                          </span>
                          <span className="inline-flex items-center gap-1.5 font-semibold">
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-600" />
                            Empty
                          </span>
                          <span className="inline-flex items-center gap-1.5 font-semibold">
                            <span className="w-2.5 h-2.5 rounded-full bg-slate-500" />
                            Blocked
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 tabular-nums">
                          <span className="font-extrabold text-forest-950">
                            {tableCourtOccupancy.bookedCount} booked slot{tableCourtOccupancy.bookedCount === 1 ? '' : 's'}
                          </span>
                          <span className="text-forest-800/30" aria-hidden="true">·</span>
                          <span className="font-extrabold text-emerald-700">
                            {tableCourtOccupancy.emptySlots} empty slot{tableCourtOccupancy.emptySlots === 1 ? '' : 's'}
                          </span>
                          {tableCourtOccupancy.blockedCount > 0 && (
                            <>
                              <span className="text-forest-800/30" aria-hidden="true">·</span>
                              <span className="font-bold text-slate-600">
                                {tableCourtOccupancy.blockedCount} blocked
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Revenue Split & Total Confirmed */}
              <div className="grid sm:grid-cols-12 gap-3 sm:gap-4">
                <div className="sm:col-span-7 glass-white rounded-2xl sm:rounded-3xl p-3 sm:p-5 space-y-2.5 sm:space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display font-bold text-sm sm:text-base text-forest-950">
                      Court Revenue Split
                    </h3>
                    <span className="text-[10.5px] sm:text-[11px] font-bold text-sage-600">Confirmed only</span>
                  </div>
                  <div className="space-y-2.5 sm:space-y-3">
                    {courtTotals.map(({ court, rev }) => {
                      const pct = Math.round((rev / maxCourtRev) * 100);
                      return (
                        <div key={court.id} className="space-y-1">
                          <div className="flex justify-between text-xs tabular-nums">
                            <span className="font-bold text-forest-950">
                              {court.name}{' '}
                              <span className="font-normal text-forest-800/60">
                                (₱{court.rate}/hr)
                              </span>
                            </span>
                            <span className="font-extrabold text-forest-800">
                              ₱{rev.toLocaleString()}
                            </span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-cream-200 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-forest-800"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="sm:col-span-5 bg-forest-900 text-cream-50 rounded-2xl sm:rounded-3xl p-3 sm:p-5 shadow-card flex flex-col justify-between space-y-2.5 sm:space-y-4">
                  <div>
                    <p className="text-[10px] sm:text-[11px] uppercase tracking-wider text-cream-200/70 font-bold">
                      Total Confirmed Revenue
                    </p>
                    <p className="font-display font-extrabold text-xl sm:text-3xl text-cream-50 mt-1 tabular-nums">
                      ₱{totalConfirmedRev.toLocaleString()}
                    </p>
                    <p className="text-[11px] sm:text-xs text-cream-200/75 mt-1">
                      {confirmedBookings.length} confirmed across {courts.length} court
                      {courts.length === 1 ? '' : 's'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => onTabChange('setup')}
                      className="min-h-[34px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[11px] font-bold text-cream-50 transition cursor-pointer"
                    >
                      Rates &amp; Blocks
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: ALL BOOKINGS LOG */}
        {tab === 'bookings' && (
          <div className="space-y-3 sm:space-y-4">
            <div className="bg-white border border-forest-800/10 rounded-2xl sm:rounded-3xl p-3 sm:p-4 shadow-card flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['all', 'All'],
                    ['Verifying', 'Pending'],
                    ['Confirmed', 'Confirmed'],
                    ['Walk-In', 'Walk-Ins'],
                    ['Cancelled', 'Cancelled'],
                  ] as Array<[AdminLogFilter, string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setLogFilter(key)}
                    className={`min-h-[32px] sm:min-h-0 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full text-[11px] sm:text-xs font-bold transition cursor-pointer ${
                      logFilter === key
                        ? 'bg-forest-800 text-cream-50'
                        : 'bg-cream-100 text-forest-900/75 hover:bg-cream-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Search ref, player, phone..."
                className="tap-target sm:min-h-0 bg-cream-50 border border-forest-800/15 rounded-xl px-3 py-1.5 sm:py-2 text-base sm:text-xs font-medium text-forest-950 focus:outline-none focus:border-forest-800 w-full md:w-64"
              />
            </div>

            {logFiltered.length === 0 ? (
              <div className="bg-white border border-forest-800/10 rounded-2xl sm:rounded-3xl p-6 sm:p-8 text-center text-xs font-semibold text-forest-800/60">
                No matching bookings found.
              </div>
            ) : (
              <div className="space-y-2.5 sm:space-y-3">
                {logFiltered.map((b) => {
                  const badge =
                    b.status === 'Confirmed'
                      ? 'bg-sage-100 text-sage-600'
                      : b.status === 'Verifying'
                        ? 'bg-amberwarm-100 text-amberwarm-600'
                        : 'bg-clay-100 text-clay-600';

                  return (
                    <div
                      key={b.id}
                      className="bg-white border border-forest-800/10 rounded-2xl sm:rounded-3xl p-3 sm:p-4 shadow-card flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-4"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-extrabold text-xs text-forest-950">
                            {b.id}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${badge}`}
                          >
                            {b.status}
                          </span>
                          {b.isWalkIn && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-cream-200 text-forest-900">
                              Walk-In
                            </span>
                          )}
                          {b.stampAwarded && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-gold-100 text-gold-700">
                              +1 Stamp
                            </span>
                          )}
                          <span className="text-xs font-semibold text-forest-800/70">
                            · Play: {formatDisplayDate(b.date)}
                          </span>
                        </div>
                        <p className="text-sm font-extrabold text-forest-950 break-words">
                          {b.playerName}{' '}
                          <span className="text-xs font-normal text-forest-800/70 tabular-nums">
                            ({b.phone}{b.email ? ` · ${b.email}` : ''})
                          </span>
                        </p>
                        <p className="text-xs font-medium text-forest-800/80">
                          {b.slots.map((s) => `${s.courtName}: ${formatHourRange(s.hour)}`).join(' | ')}
                        </p>
                        <p className="text-[11px] font-semibold text-forest-800/65 tabular-nums">
                          Booked {formatExactDateTime(b.createdAt)} · {b.paymentMethod}
                          {b.notes ? ` · Note: ${b.notes}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
                        <span className="font-display font-extrabold text-base sm:text-lg text-forest-950 mr-1 tabular-nums">
                          ₱{b.total}
                        </span>
                        <button
                          type="button"
                          onClick={() => onEditBooking(b)}
                          className="min-h-[34px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 rounded-xl bg-white hover:bg-cream-100 border border-forest-800/15 text-[11px] sm:text-xs font-extrabold text-forest-950 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => onInspectBooking(b)}
                          className="min-h-[34px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 rounded-xl bg-cream-100 hover:bg-cream-200 text-[11px] sm:text-xs font-extrabold text-forest-950 cursor-pointer"
                        >
                          Receipt
                        </button>
                        {b.status !== 'Confirmed' && (
                          <button
                            type="button"
                            disabled={busyId === b.id}
                            onClick={() => onApproveBooking(b)}
                            className="min-h-[34px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 rounded-xl bg-forest-800 hover:bg-forest-900 text-cream-50 text-[11px] sm:text-xs font-extrabold cursor-pointer"
                          >
                            Approve
                          </button>
                        )}
                        {b.status !== 'Cancelled' && (
                          <button
                            type="button"
                            disabled={busyId === b.id}
                            onClick={() => onRejectBooking(b)}
                            className="min-h-[34px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 rounded-xl bg-clay-100 hover:bg-clay-500 hover:text-white text-clay-600 text-[11px] sm:text-xs font-extrabold transition cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: CUSTOMER STAMPS & PROMO VOUCHER LOG */}
        {tab === 'stamps' && (
          <div className="space-y-3 sm:space-y-5">
            {/* Compact KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5">
              <div className="bg-white border border-forest-800/10 rounded-2xl sm:rounded-3xl p-3 sm:p-4 shadow-card">
                <p className="text-[10.5px] sm:text-[11px] font-bold uppercase tracking-wider text-forest-800/60">
                  Customers Logged
                </p>
                <p className="font-display font-extrabold text-xl sm:text-3xl text-forest-950 mt-1 tabular-nums">
                  {customers.length}
                </p>
              </div>
              <div className="bg-gold-50 border border-gold-400/70 rounded-2xl sm:rounded-3xl p-3 sm:p-4 shadow-card">
                <p className="text-[10.5px] sm:text-[11px] font-bold uppercase tracking-wider text-gold-700">
                  10/10 Gold Eligible
                </p>
                <p className="font-display font-extrabold text-xl sm:text-3xl text-forest-950 mt-1 tabular-nums">
                  {goldCustomersCount}
                </p>
              </div>
              <div className="bg-white border border-forest-800/10 rounded-2xl sm:rounded-3xl p-3 sm:p-4 shadow-card">
                <p className="text-[10.5px] sm:text-[11px] font-bold uppercase tracking-wider text-gold-700">
                  Pending Claims
                </p>
                <p className="font-display font-extrabold text-xl sm:text-3xl text-gold-600 mt-1 tabular-nums">
                  {pendingClaims.length}
                </p>
              </div>
              <div className="bg-white border border-forest-800/10 rounded-2xl sm:rounded-3xl p-3 sm:p-4 shadow-card">
                <p className="text-[10.5px] sm:text-[11px] font-bold uppercase tracking-wider text-forest-800/60">
                  Vouchers Redeemed
                </p>
                <p className="font-display font-extrabold text-xl sm:text-3xl text-sage-600 mt-1 tabular-nums">
                  {totalRedeemedVouchers}
                </p>
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div className="bg-white border border-forest-800/10 rounded-2xl sm:rounded-3xl p-3 sm:p-4 shadow-card flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ['all', `All (${customers.length})`],
                    ['gold10', `10/10 Gold (${goldCustomersCount})`],
                    ['pending', `Pending (${pendingClaims.length})`],
                  ] as Array<['all' | 'gold10' | 'pending', string]>
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setStampFilter(key)}
                    className={`min-h-[32px] sm:min-h-0 px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-full text-[11px] sm:text-xs font-bold transition cursor-pointer ${
                      stampFilter === key
                        ? key === 'all'
                          ? 'bg-forest-800 text-cream-50'
                          : 'bg-gold-500 text-forest-950'
                        : 'bg-cream-100 text-forest-900/75 hover:bg-cream-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="relative w-full md:w-72">
                <Search className="w-4 h-4 text-forest-800/40 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={stampSearch}
                  onChange={(e) => setStampSearch(e.target.value)}
                  placeholder="Search customer, phone, or code..."
                  className="tap-target sm:min-h-0 w-full bg-cream-50 border border-forest-800/15 rounded-xl pl-9 pr-3 py-1.5 sm:py-2 text-base sm:text-xs font-medium text-forest-950 focus:outline-none focus:border-forest-800"
                />
              </div>
            </div>

            {/* Customer Stamp Records List */}
            {filteredStampCustomers.length === 0 ? (
              <div className="bg-white border border-forest-800/10 rounded-2xl sm:rounded-3xl p-6 sm:p-8 text-center text-xs font-semibold text-forest-800/60 shadow-card">
                No customer stamp records match this filter.
              </div>
            ) : (
              <div className="space-y-2.5 sm:space-y-3.5">
                {filteredStampCustomers.map((c) => {
                  const stamps = Math.min(STAMP_GOAL, Math.max(0, c.stamps ?? 0));
                  const isGold = stamps >= STAMP_GOAL;
                  const pendingClaim = pendingClaims.find((p) => p.customerId === c.id) || null;
                  const isBusy =
                    busyStampCustomerId === c.id ||
                    Boolean(pendingClaim && busyClaimId === pendingClaim.id);

                  return (
                    <div
                      key={c.id}
                      className={`rounded-2xl sm:rounded-3xl p-3 sm:p-5 shadow-card space-y-2.5 sm:space-y-3.5 border transition ${
                        isGold
                          ? 'bg-gold-50 border-2 border-gold-400'
                          : 'bg-white border-forest-800/10'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                            <h3 className="font-display font-bold text-[15px] sm:text-lg text-forest-950 truncate">
                              {c.name}
                            </h3>
                            <span
                              className={`px-2 sm:px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-extrabold tabular-nums ${
                                isGold
                                  ? 'bg-gold-400 text-forest-950'
                                  : 'bg-forest-100 text-forest-800'
                              }`}
                            >
                              {stamps} / {STAMP_GOAL} Stamps
                            </span>
                            {(c.totalRedeemed ?? 0) > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-sage-100 text-sage-600 text-[9.5px] sm:text-[10px] font-extrabold tabular-nums">
                                {c.totalRedeemed} Redeemed
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] sm:text-xs text-forest-800/75 tabular-nums break-all mt-0.5">
                            {c.phone}
                            {c.email ? ` · ${c.email}` : ''}
                            {c.activeVoucherCode ? (
                              <>
                                {' · '}
                                <span className="font-mono font-extrabold text-gold-700">
                                  {c.activeVoucherCode}
                                </span>
                              </>
                            ) : null}
                          </p>
                        </div>

                        {/* Manual Stamp Controls */}
                        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isBusy || stamps <= 0}
                            onClick={() => onAdjustCustomerStamps(c.id, { delta: -1 })}
                            className="min-h-[34px] sm:min-h-0 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl bg-cream-100 hover:bg-cream-200 disabled:opacity-40 text-forest-950 text-[11px] sm:text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                            aria-label={`Remove 1 stamp from ${c.name}`}
                          >
                            <Minus className="w-3.5 h-3.5" />
                            <span>1</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy || stamps >= STAMP_GOAL}
                            onClick={() => onAdjustCustomerStamps(c.id, { delta: 1 })}
                            className="min-h-[34px] sm:min-h-0 px-3 sm:px-3.5 py-1 sm:py-1.5 rounded-xl bg-forest-800 hover:bg-forest-900 disabled:opacity-40 text-cream-50 text-[11px] sm:text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                            aria-label={`Add 1 stamp to ${c.name}`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>1 Stamp</span>
                          </button>
                        </div>
                      </div>

                      {/* 10 Clickable Stamp Circles (True circles on all screen widths) */}
                      <div className="grid grid-cols-5 sm:grid-cols-10 gap-2 justify-items-center">
                        {Array.from({ length: STAMP_GOAL }).map((_, idx) => {
                          const num = idx + 1;
                          const filled = idx < stamps;
                          const targetCount = num === stamps ? num - 1 : num;
                          return (
                            <button
                              key={num}
                              type="button"
                              disabled={isBusy}
                              onClick={() => onAdjustCustomerStamps(c.id, { stamps: targetCount })}
                              title={`Set ${c.name}'s stamps to ${targetCount}`}
                              className={`w-9 h-9 sm:w-10 sm:h-10 lg:w-11 lg:h-11 rounded-full flex items-center justify-center border-2 font-display font-extrabold text-xs lg:text-sm transition cursor-pointer disabled:opacity-50 tabular-nums shrink-0 ${
                                isGold
                                  ? 'bg-gold-400 border-gold-600 text-forest-950 shadow-sm hover:bg-gold-500'
                                  : filled
                                    ? 'bg-forest-800 border-forest-900 text-cream-50 shadow-sm hover:bg-forest-900'
                                    : 'bg-cream-50 border-forest-800/20 text-forest-800/45 hover:border-forest-800/45 hover:bg-cream-100'
                              }`}
                            >
                              {filled ? <Check className="w-4 h-4 stroke-[2.8]" /> : num}
                            </button>
                          );
                        })}
                      </div>

                      {/* Pending Gold Claim Inline Action Bar */}
                      {pendingClaim && (
                        <div className="bg-white/95 border border-gold-400 rounded-2xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <div className="min-w-0">
                            <p className="text-xs font-extrabold text-gold-700 inline-flex items-center gap-1.5">
                              <Award className="w-4 h-4 shrink-0" />
                              <span>
                                Customer Passed Promo Code{' '}
                                <span className="font-mono text-forest-950">{pendingClaim.code}</span>
                              </span>
                            </p>
                            <p className="text-[11px] text-forest-800/70 tabular-nums">
                              Submitted {formatExactDateTime(pendingClaim.submittedAt)}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busyClaimId === pendingClaim.id}
                              onClick={() => onDecidePromoClaim(pendingClaim, 'Rejected')}
                              className="min-h-[36px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-clay-100 hover:bg-clay-500 hover:text-white disabled:opacity-50 text-clay-600 text-[11px] sm:text-xs font-extrabold transition cursor-pointer"
                            >
                              ✕ Reject
                            </button>
                            <button
                              type="button"
                              disabled={busyClaimId === pendingClaim.id}
                              onClick={() => onDecidePromoClaim(pendingClaim, 'Accepted')}
                              className="min-h-[36px] sm:min-h-0 px-3 sm:px-3.5 py-1.5 rounded-xl bg-gold-500 hover:bg-gold-600 disabled:opacity-50 text-forest-950 text-[11px] sm:text-xs font-extrabold transition cursor-pointer"
                            >
                              ✓ Accept &amp; Reset to 0
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Promo Voucher Claim History Log */}
            <div className="bg-white border border-forest-800/10 rounded-2xl sm:rounded-3xl p-3 sm:p-5 shadow-card space-y-2.5 sm:space-y-3.5">
              <div>
                <h2 className="font-display font-bold text-base sm:text-lg text-forest-950">
                  Promo Voucher Claim History
                </h2>
                <p className="text-[11px] sm:text-xs text-forest-800/65">
                  Tracks every 10-stamp promo code passed by customers and admin confirmation status.
                </p>
              </div>
              {promoClaims.length === 0 ? (
                <p className="text-xs text-forest-800/55">No promo voucher claims submitted yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {promoClaims.map((claim) => {
                    const isPending = claim.status === 'Pending';
                    const isAccepted = claim.status === 'Accepted';
                    return (
                      <div
                        key={claim.id}
                        className={`rounded-2xl p-3.5 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          isPending
                            ? 'bg-gold-50 border-2 border-gold-400'
                            : 'bg-cream-50 border-forest-800/10'
                        }`}
                      >
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-extrabold text-xs text-forest-950">
                              {claim.code}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                                isPending
                                  ? 'bg-gold-400 text-forest-950'
                                  : isAccepted
                                    ? 'bg-sage-100 text-sage-600'
                                    : 'bg-clay-100 text-clay-600'
                              }`}
                            >
                              {isPending
                                ? 'Pending Review'
                                : isAccepted
                                  ? 'Accepted · Reset to 0'
                                  : 'Rejected · 10 Stamps Kept'}
                            </span>
                          </div>
                          <p className="text-xs font-extrabold text-forest-950">
                            {claim.customerName}{' '}
                            <span className="font-normal text-forest-800/70 tabular-nums">
                              ({claim.customerPhone}
                              {claim.customerEmail ? ` · ${claim.customerEmail}` : ''})
                            </span>
                          </p>
                          <p className="text-[11px] text-forest-800/65 tabular-nums">
                            Passed {formatExactDateTime(claim.submittedAt)}
                            {claim.resolvedAt
                              ? ` · Resolved ${formatExactDateTime(claim.resolvedAt)}`
                              : ''}
                          </p>
                        </div>

                        {isPending && (
                          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={busyClaimId === claim.id}
                              onClick={() => onDecidePromoClaim(claim, 'Rejected')}
                              className="min-h-[36px] sm:min-h-0 px-3 py-1.5 rounded-xl bg-white hover:bg-clay-100 disabled:opacity-50 text-clay-600 border border-clay-500/30 text-[11px] sm:text-xs font-extrabold cursor-pointer"
                            >
                              ✕ Reject
                            </button>
                            <button
                              type="button"
                              disabled={busyClaimId === claim.id}
                              onClick={() => onDecidePromoClaim(claim, 'Accepted')}
                              className="min-h-[36px] sm:min-h-0 px-3.5 py-1.5 rounded-xl bg-gold-500 hover:bg-gold-600 disabled:opacity-50 text-forest-950 text-[11px] sm:text-xs font-extrabold cursor-pointer"
                            >
                              ✓ Accept
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: SETUP */}
        {tab === 'setup' && (
          <div className="space-y-3 sm:space-y-5">
            {storageMode === 'vercel-ephemeral-tmp' && (
              <div
                role="alert"
                className="bg-amberwarm-100/95 border border-amberwarm-600/35 rounded-2xl sm:rounded-3xl p-3.5 sm:p-4 shadow-sm flex items-start gap-3"
              >
                <div className="w-8 h-8 rounded-xl bg-amberwarm-600/15 text-amberwarm-600 flex items-center justify-center shrink-0 mt-0.5">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div className="min-w-0 space-y-1">
                  <p className="font-display font-bold text-sm sm:text-base text-forest-950 leading-snug">
                    Temporary Storage Active — Changes Will Reset on Refresh
                  </p>
                  <p className="text-[11.5px] sm:text-xs text-forest-900/85 leading-relaxed">
                    This Vercel deployment is not yet receiving your Upstash Redis REST credentials,
                    so QR uploads, settings, admin accounts, and bookings are stored only in
                    temporary serverless memory. In your Vercel dashboard, open{' '}
                    <strong>Storage</strong> to verify your Upstash for Redis database is connected
                    to <strong>Production</strong>, then open <strong>Deployments</strong> and click{' '}
                    <strong>Redeploy</strong> so the database variables take effect.
                  </p>
                </div>
              </div>
            )}

            {/* Signed-in Admin Account & Credentials */}
            <div className="bg-white border border-forest-800/10 rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 shadow-card space-y-3 sm:space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3">
                <div className="min-w-0">
                  <h2 className="font-display font-bold text-base sm:text-lg text-forest-950">
                    Admin Account &amp; Credentials
                  </h2>
                  <p className="text-[11px] sm:text-xs text-forest-800/70 break-all">
                    Signed in as <strong>{currentAdmin.name}</strong> ({currentAdmin.username} /{' '}
                    <strong>{currentAdmin.email}</strong>) ·{' '}
                    <span className="uppercase font-extrabold text-sage-600">
                      {currentAdmin.role}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onLockAndExit}
                  className="tap-target sm:min-h-0 px-4 py-2 rounded-xl bg-cream-200 hover:bg-cream-300 text-forest-950 text-xs font-extrabold cursor-pointer shrink-0"
                >
                  Sign Out
                </button>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3 items-end pt-2 border-t border-forest-800/8">
                <div>
                  <label className="block text-[11px] font-bold text-forest-900 mb-1">
                    Username
                  </label>
                  <input
                    type="text"
                    value={myUsername}
                    onChange={(e) => setMyUsername(e.target.value)}
                    placeholder="admin"
                    className="tap-target sm:min-h-0 sm:h-[38px] w-full bg-cream-50 border border-forest-800/15 rounded-xl px-3 py-2 text-base sm:text-xs font-semibold text-forest-950"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-forest-900 mb-1">Email</label>
                  <input
                    type="email"
                    value={myEmail}
                    onChange={(e) => setMyEmail(e.target.value)}
                    placeholder="admin@jrcc.com"
                    className="tap-target sm:min-h-0 sm:h-[38px] w-full bg-cream-50 border border-forest-800/15 rounded-xl px-3 py-2 text-base sm:text-xs font-semibold text-forest-950"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-forest-900 mb-1">
                    Current Password *
                  </label>
                  <input
                    type="password"
                    value={myCurrPw}
                    onChange={(e) => setMyCurrPw(e.target.value)}
                    placeholder="Required"
                    className="tap-target sm:min-h-0 sm:h-[38px] w-full bg-cream-50 border border-forest-800/15 rounded-xl px-3 py-2 text-base sm:text-xs font-semibold text-forest-950"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-forest-900 mb-1">
                    New Password (optional)
                  </label>
                  <input
                    type="password"
                    value={myNewPw}
                    onChange={(e) => setMyNewPw(e.target.value)}
                    placeholder="Min. 6 chars"
                    className="tap-target sm:min-h-0 sm:h-[38px] w-full bg-cream-50 border border-forest-800/15 rounded-xl px-3 py-2 text-base sm:text-xs font-semibold text-forest-950"
                  />
                </div>
                <button
                  type="button"
                  disabled={!myCurrPw || isSetupBusy('creds')}
                  onClick={() =>
                    runSetupTask('creds', async () => {
                      const ok = await onUpdateOwnCredentials({
                        currentPassword: myCurrPw,
                        username: myUsername.trim(),
                        email: myEmail.trim(),
                        ...(myNewPw ? { newPassword: myNewPw } : {}),
                      });
                      if (ok) {
                        setMyCurrPw('');
                        setMyNewPw('');
                      }
                    })
                  }
                  className="tap-target sm:min-h-0 sm:h-[38px] py-2 px-4 rounded-xl bg-forest-800 hover:bg-forest-900 disabled:opacity-50 text-cream-50 text-xs font-extrabold cursor-pointer whitespace-nowrap"
                >
                  {isSetupBusy('creds') ? 'Updating...' : 'Update Login'}
                </button>
              </div>
            </div>

            {/* Payment Settings */}
            <div className="bg-white border border-forest-800/10 rounded-2xl sm:rounded-3xl p-3 sm:p-5 shadow-card space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h2 className="font-display font-bold text-base sm:text-lg text-forest-950">
                    Payment Accounts &amp; System Fee
                  </h2>
                  <p className="text-[11px] sm:text-xs text-forest-800/65">
                    Edit GCash and MariBank account names, numbers, and QR pictures. Updates checkout immediately.
                  </p>
                </div>
                <div className="w-full sm:w-48 shrink-0">
                  <label className="block text-[11px] sm:text-xs font-bold text-forest-900 mb-1">
                    System Usage Fee (₱)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="10"
                    value={sysFee}
                    onChange={(e) => setSysFee(e.target.value)}
                    className="min-h-[40px] sm:min-h-0 sm:h-[38px] w-full bg-cream-50 border border-forest-800/15 rounded-xl px-3 py-2 text-base sm:text-sm font-bold text-forest-950 tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
                {/* GCash Payment Account Editor */}
                <div className="bg-cream-50/75 border border-forest-800/10 rounded-2xl p-3.5 sm:p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display font-bold text-sm sm:text-base text-blue-700">
                      GCash Account
                    </span>
                    <span
                      className={`text-[10.5px] font-extrabold ${
                        isSafeRasterDataUrl(gcashQrData)
                          ? 'text-sage-600'
                          : qrLoading
                            ? 'text-blue-600'
                            : 'text-forest-800/55'
                      }`}
                    >
                      {isSafeRasterDataUrl(gcashQrData)
                        ? 'QR Active'
                        : qrLoading
                          ? 'Loading QR...'
                          : 'No QR Uploaded'}
                    </span>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-forest-900 mb-1">
                        Account Name
                      </label>
                      <input
                        type="text"
                        maxLength={VALIDATION_LIMITS.accountNameMax}
                        value={gcashName}
                        onChange={(e) => setGcashName(e.target.value)}
                        placeholder="THE COURTSIDE ARENA"
                        className="min-h-[38px] sm:h-[38px] w-full bg-white border border-forest-800/15 rounded-xl px-3 py-1.5 text-sm font-bold text-forest-950"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-forest-900 mb-1">
                        Official GCash Number
                      </label>
                      <input
                        type="text"
                        maxLength={32}
                        value={gcash}
                        onChange={(e) => setGcash(e.target.value)}
                        placeholder="0917 884 2910"
                        className="min-h-[38px] sm:h-[38px] w-full bg-white border border-forest-800/15 rounded-xl px-3 py-1.5 text-sm font-bold text-forest-950 font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="pt-1 flex items-center gap-3.5">
                    <div className="w-24 h-24 rounded-xl bg-white border border-forest-800/15 flex items-center justify-center p-1.5 overflow-hidden shrink-0">
                      {isSafeRasterDataUrl(gcashQrData) ? (
                        <img
                          src={gcashQrData}
                          alt="GCash QR Preview"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain rounded-md"
                        />
                      ) : qrLoading ? (
                        <div className="flex flex-col items-center justify-center text-blue-600/70 gap-1 animate-pulse">
                          <QrCode className="w-6 h-6" />
                          <span className="text-[9.5px] font-bold">Loading QR...</span>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center justify-center text-forest-800/40 gap-1">
                          <QrCode className="w-6 h-6" />
                          <span className="text-[9.5px] font-bold">No QR</span>
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-2">
                      <p className="text-[11px] font-semibold text-forest-800/70 leading-snug">
                        Upload your official GCash QR picture (PNG, JPG, or WebP).
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          className={`min-h-[34px] px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 transition whitespace-nowrap ${
                            gcashQrBusy || qrLoading
                              ? 'opacity-50 pointer-events-none cursor-not-allowed'
                              : 'cursor-pointer'
                          }`}
                        >
                          <Upload className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {gcashQrBusy
                              ? 'Optimizing...'
                              : qrLoading
                                ? 'Loading...'
                                : isSafeRasterDataUrl(gcashQrData)
                                  ? 'Replace QR'
                                  : 'Upload QR'}
                          </span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            disabled={gcashQrBusy || qrLoading}
                            onChange={(e) => {
                              void handleQrFileChange('gcash', e);
                            }}
                            className="hidden"
                          />
                        </label>
                        {isSafeRasterDataUrl(gcashQrData) && (
                          <button
                            type="button"
                            disabled={gcashQrBusy || qrLoading}
                            onClick={() => {
                              setGcashQrData('');
                              setGcashQrError(null);
                            }}
                            className="min-h-[34px] px-2.5 py-1.5 rounded-xl bg-white hover:bg-clay-100 border border-forest-800/15 hover:border-clay-500/30 disabled:opacity-50 text-clay-600 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap"
                          >
                            <Trash2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                      {gcashQrError && (
                        <p className="text-[11px] font-bold text-clay-600">{gcashQrError}</p>
                      )}
                    </div>
                  </div>
                </div>

                {/* MariBank Payment Account Editor */}
                <div className="bg-cream-50/75 border border-forest-800/10 rounded-2xl p-3.5 sm:p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display font-bold text-sm sm:text-base text-tangerine-600">
                      MariBank Account
                    </span>
                    <span
                      className={`text-[10.5px] font-extrabold ${
                        isSafeRasterDataUrl(maribankQrData)
                          ? 'text-sage-600'
                          : qrLoading
                            ? 'text-tangerine-600'
                            : 'text-forest-800/55'
                      }`}
                    >
                      {isSafeRasterDataUrl(maribankQrData)
                        ? 'QR Active'
                        : qrLoading
                          ? 'Loading QR...'
                          : 'No QR Uploaded'}
                    </span>
                  </div>

                  <div className="grid sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-forest-900 mb-1">
                        Account Name
                      </label>
                      <input
                        type="text"
                        maxLength={VALIDATION_LIMITS.accountNameMax}
                        value={maribankName}
                        onChange={(e) => setMaribankName(e.target.value)}
                        placeholder="THE COURTSIDE ARENA"
                        className="min-h-[38px] sm:h-[38px] w-full bg-white border border-forest-800/15 rounded-xl px-3 py-1.5 text-sm font-bold text-forest-950"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-forest-900 mb-1">
                        Official MariBank Number
                      </label>
                      <input
                        type="text"
                        maxLength={32}
                        value={maribank}
                        onChange={(e) => setMaribank(e.target.value)}
                        placeholder="0918 552 7419"
                        className="min-h-[38px] sm:h-[38px] w-full bg-white border border-forest-800/15 rounded-xl px-3 py-1.5 text-sm font-bold text-forest-950 font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="pt-1 flex items-center gap-3.5">
                    <div className="w-24 h-24 rounded-xl bg-white border border-forest-800/15 flex items-center justify-center p-1.5 overflow-hidden shrink-0">
                      {isSafeRasterDataUrl(maribankQrData) ? (
                        <img
                          src={maribankQrData}
                          alt="MariBank QR Preview"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain rounded-md"
                        />
                      ) : qrLoading ? (
                        <div className="flex flex-col items-center justify-center text-tangerine-600/75 gap-1 animate-pulse">
                          <QrCode className="w-6 h-6" />
                          <span className="text-[9.5px] font-bold">Loading QR...</span>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center justify-center text-forest-800/40 gap-1">
                          <QrCode className="w-6 h-6" />
                          <span className="text-[9.5px] font-bold">No QR</span>
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-2">
                      <p className="text-[11px] font-semibold text-forest-800/70 leading-snug">
                        Upload your official MariBank QR picture (PNG, JPG, or WebP).
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <label
                          className={`min-h-[34px] px-3 py-1.5 rounded-xl bg-tangerine-500 hover:bg-tangerine-600 text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 transition whitespace-nowrap ${
                            maribankQrBusy || qrLoading
                              ? 'opacity-50 pointer-events-none cursor-not-allowed'
                              : 'cursor-pointer'
                          }`}
                        >
                          <Upload className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {maribankQrBusy
                              ? 'Optimizing...'
                              : qrLoading
                                ? 'Loading...'
                                : isSafeRasterDataUrl(maribankQrData)
                                  ? 'Replace QR'
                                  : 'Upload QR'}
                          </span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            disabled={maribankQrBusy || qrLoading}
                            onChange={(e) => {
                              void handleQrFileChange('maribank', e);
                            }}
                            className="hidden"
                          />
                        </label>
                        {isSafeRasterDataUrl(maribankQrData) && (
                          <button
                            type="button"
                            disabled={maribankQrBusy || qrLoading}
                            onClick={() => {
                              setMaribankQrData('');
                              setMaribankQrError(null);
                            }}
                            className="min-h-[34px] px-2.5 py-1.5 rounded-xl bg-white hover:bg-clay-100 border border-forest-800/15 hover:border-clay-500/30 disabled:opacity-50 text-clay-600 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition whitespace-nowrap"
                          >
                            <Trash2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                      {maribankQrError && (
                        <p className="text-[11px] font-bold text-clay-600">{maribankQrError}</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1 border-t border-forest-800/8">
                <div className="min-w-0">
                  {hasUnsavedPaymentChanges ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amberwarm-100 border border-amberwarm-600/25 text-amberwarm-600 text-[11px] font-extrabold">
                      <span className="w-1.5 h-1.5 rounded-full bg-amberwarm-600 shrink-0" aria-hidden="true" />
                      <span>Unsaved changes — click Save Payment Details</span>
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold text-forest-800/55">
                      All payment details &amp; QR pictures are saved.
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 ml-auto shrink-0">
                  {hasUnsavedPaymentChanges && (
                    <button
                      type="button"
                      disabled={isSetupBusy('settings')}
                      onClick={handleDiscardPaymentDraft}
                      className="min-h-[38px] sm:min-h-0 sm:h-[38px] px-3 py-2 rounded-xl bg-cream-100 hover:bg-cream-200 border border-forest-800/12 disabled:opacity-50 text-forest-900 text-xs font-bold transition cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      <span>Discard</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isSetupBusy('settings') || gcashQrBusy || maribankQrBusy || qrLoading}
                    onClick={() =>
                      runSetupTask('settings', async () => {
                        const payload: Settings = {
                          systemFee: Math.round(Math.max(0, Number(sysFee) || 0)),
                          gcashName: gcashName.trim() || 'THE COURTSIDE ARENA',
                          gcashNumber: gcash.trim(),
                          gcashQrData,
                          maribankName: maribankName.trim() || 'THE COURTSIDE ARENA',
                          maribankNumber: maribank.trim(),
                          maribankQrData,
                        };
                        const ok = await onSaveSettings(payload);
                        if (ok) {
                          const savedSnap = buildPaymentSnapshot(payload);
                          lastSyncedPaymentRef.current = savedSnap;
                          setSysFee(savedSnap.sysFee);
                          setGcashName(savedSnap.gcashName);
                          setGcash(savedSnap.gcash);
                          setGcashQrData(savedSnap.gcashQrData);
                          setMaribankName(savedSnap.maribankName);
                          setMaribank(savedSnap.maribank);
                          setMaribankQrData(savedSnap.maribankQrData);
                        }
                      })
                    }
                    className={`min-h-[38px] sm:min-h-0 sm:h-[38px] px-4 py-2 rounded-xl disabled:opacity-50 text-xs font-extrabold transition cursor-pointer ${
                      hasUnsavedPaymentChanges
                        ? 'bg-tangerine-500 hover:bg-tangerine-600 text-white shadow-tangerine'
                        : 'bg-forest-800 hover:bg-forest-900 text-cream-50'
                    }`}
                  >
                    {isSetupBusy('settings')
                      ? 'Saving...'
                      : qrLoading
                        ? 'Loading QR...'
                        : 'Save Payment Details'}
                  </button>
                </div>
              </div>
            </div>

            {/* Courts & Hourly Rates */}
            <div className="bg-white border border-forest-800/10 rounded-2xl sm:rounded-3xl p-3 sm:p-5 shadow-card space-y-3 sm:space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display font-bold text-base sm:text-lg text-forest-950">
                    Courts &amp; Hourly Rates
                  </h2>
                  <p className="text-[11px] sm:text-xs text-forest-800/65">
                    Standard setup: 2 Indoor Pro Courts at ₱150/hr.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isSetupBusy('add-court')}
                  onClick={() => runSetupTask('add-court', onAddCourt)}
                  className="min-h-[36px] sm:min-h-0 px-3 sm:px-3.5 py-1.5 rounded-xl bg-cream-200 hover:bg-cream-300 disabled:opacity-50 text-forest-950 text-xs font-extrabold transition cursor-pointer"
                >
                  {isSetupBusy('add-court') ? 'Adding...' : '+ Add Court'}
                </button>
              </div>
              <div className="grid md:grid-cols-2 gap-3.5">
                {courts.map((c) => (
                  <div
                    key={c.id}
                    className="bg-cream-50 border border-forest-800/10 rounded-2xl p-3.5 sm:p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display font-bold text-base text-forest-950">
                        {c.name}
                      </span>
                      <label className="inline-flex items-center gap-2 text-xs font-extrabold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={c.active}
                          disabled={isSetupBusy(`court-${c.id}`)}
                          onChange={(e) =>
                            runSetupTask(`court-${c.id}`, () =>
                              onUpdateCourt(c, { active: e.target.checked }),
                            )
                          }
                          className="accent-forest-800 w-4 h-4"
                        />
                        <span className={c.active ? 'text-sage-600' : 'text-clay-600'}>
                          {c.active ? 'Active' : 'Closed'}
                        </span>
                      </label>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      <div>
                        <label className="block text-forest-800/65 font-semibold mb-1">Type</label>
                        <input
                          key={`${c.id}-type-${c.type}`}
                          type="text"
                          disabled={isSetupBusy(`court-${c.id}`)}
                          defaultValue={c.type}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') e.currentTarget.blur();
                          }}
                          onBlur={(e) => {
                            const nextType = e.target.value.trim();
                            if (!nextType) {
                              e.target.value = c.type;
                              return;
                            }
                            if (nextType !== c.type) {
                              void runSetupTask(`court-${c.id}`, () =>
                                onUpdateCourt(c, { type: nextType }),
                              );
                            }
                          }}
                          className="tap-target sm:min-h-0 sm:h-[36px] w-full bg-white border border-forest-800/15 rounded-xl px-2.5 py-1.5 text-base sm:text-xs font-semibold text-forest-950 disabled:opacity-60"
                        />
                      </div>
                      <div>
                        <label className="block text-forest-800/65 font-semibold mb-1">
                          Rate (₱/hr)
                        </label>
                        <input
                          key={`${c.id}-rate-${c.rate}`}
                          type="number"
                          min="0"
                          step="10"
                          disabled={isSetupBusy(`court-${c.id}`)}
                          defaultValue={c.rate}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') e.currentTarget.blur();
                          }}
                          onBlur={(e) => {
                            const raw = e.target.value.trim();
                            const val = Math.round(Number(raw));
                            if (!raw || !Number.isFinite(val) || val < 0) {
                              e.target.value = String(c.rate);
                              return;
                            }
                            if (val !== c.rate) {
                              void runSetupTask(`court-${c.id}`, () =>
                                onUpdateCourt(c, { rate: val }),
                              );
                            }
                          }}
                          className="tap-target sm:min-h-0 sm:h-[36px] w-full bg-white border border-forest-800/15 rounded-xl px-2.5 py-1.5 text-base sm:text-xs font-bold text-forest-950 disabled:opacity-60"
                        />
                      </div>
                    </div>
                    {courts.length > 1 && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={isSetupBusy(`rm-court-${c.id}`)}
                          onClick={() => runSetupTask(`rm-court-${c.id}`, () => onRemoveCourt(c.id))}
                          className="text-[11px] font-bold text-clay-600 hover:underline disabled:opacity-50 cursor-pointer"
                        >
                          Remove Court
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Maintenance / Event Slot Blocker (Compact Calendar + Lock Guard + Time-Slot Popup) */}
            <div className="bg-white border border-forest-800/10 rounded-2xl sm:rounded-3xl p-3 sm:p-5 shadow-card space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display font-bold text-base sm:text-lg text-forest-950">
                      Block Time Slots (Maintenance / Event)
                    </h2>
                    <span className="px-2 py-0.5 rounded-full bg-cream-100 border border-forest-800/10 text-[10.5px] font-extrabold text-forest-900 tabular-nums shrink-0">
                      {groupedBlockedRanges.length === 0
                        ? '0 active'
                        : `${groupedBlockedRanges.length} active · ${blockedSlots.length} hr${blockedSlots.length === 1 ? '' : 's'}`}
                    </span>
                  </div>
                  <p className="text-[11px] sm:text-xs text-forest-800/65 mt-0.5">
                    {blkUnlocked
                      ? 'Unlocked — tap any date or active blocked schedule to edit time slots.'
                      : 'Locked for open dates. Tap Unlock for new dates, or tap any blocked schedule to view & edit.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setBlkUnlocked((prev) => {
                      const next = !prev;
                      if (!next) {
                        setBlkModalOpen(false);
                        setBlkSelectedHours([]);
                      }
                      return next;
                    });
                  }}
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer shrink-0 whitespace-nowrap ${
                    blkUnlocked
                      ? 'bg-forest-800 hover:bg-forest-900 text-cream-50 shadow-sm'
                      : 'bg-cream-100 hover:bg-cream-200 border border-forest-800/15 text-forest-950'
                  }`}
                >
                  {blkUnlocked ? (
                    <>
                      <Unlock className="w-3.5 h-3.5 text-tangerine-400 shrink-0" />
                      <span>Unlocked · Lock</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5 text-clay-600 shrink-0" />
                      <span>Locked · Unlock</span>
                    </>
                  )}
                </button>
              </div>

              {/* Compact Calendar on Top */}
              <div
                className={`max-w-md mx-auto w-full rounded-2xl border p-3 sm:p-3.5 space-y-2 transition ${
                  blkUnlocked
                    ? 'bg-cream-50/85 border-forest-800/15'
                    : 'bg-cream-50/55 border-forest-800/8'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-display font-bold text-xs sm:text-sm text-forest-950">
                      {blkUnlocked ? 'Select Date' : 'Schedule Calendar'}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-extrabold uppercase tracking-wider ${
                        blkUnlocked
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-slate-200/80 text-slate-700'
                      }`}
                    >
                      {blkUnlocked ? 'Editable' : 'Locked'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={!blkUnlocked && (blkDateCounts.get(today) || 0) === 0}
                      onClick={() => openBlockDayPopup(today)}
                      className="px-2 py-0.5 rounded-full bg-white hover:bg-cream-200 disabled:opacity-45 disabled:cursor-not-allowed border border-forest-800/12 text-[10.5px] font-extrabold text-forest-900 cursor-pointer transition"
                    >
                      Today
                    </button>
                    <div className="flex items-center gap-0.5 bg-white border border-forest-800/10 rounded-full px-1 py-0.5">
                      <button
                        type="button"
                        onClick={() => shiftBlkCalMonth(-1)}
                        className="w-6 h-6 rounded-full hover:bg-cream-200 text-forest-900 flex items-center justify-center text-xs font-bold cursor-pointer"
                        aria-label="Previous month"
                      >
                        &lt;
                      </button>
                      <span className="text-[11px] font-extrabold text-forest-950 px-1 whitespace-nowrap">
                        {SHORT_MONTHS[blkCalMonth]} {blkCalYear}
                      </span>
                      <button
                        type="button"
                        onClick={() => shiftBlkCalMonth(1)}
                        className="w-6 h-6 rounded-full hover:bg-cream-200 text-forest-900 flex items-center justify-center text-xs font-bold cursor-pointer"
                        aria-label="Next month"
                      >
                        &gt;
                      </button>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-7 text-center text-[10px] font-extrabold uppercase text-forest-800/50">
                  <span>Mo</span>
                  <span>Tu</span>
                  <span>We</span>
                  <span>Th</span>
                  <span>Fr</span>
                  <span>Sa</span>
                  <span>Su</span>
                </div>

                <div className="grid grid-cols-7 gap-1 text-center">
                  {Array.from({ length: blkFirstDayMon }).map((_, i) => (
                    <div key={`bpad-${i}`} />
                  ))}
                  {Array.from({ length: blkDaysInMonth }).map((_, idx) => {
                    const d = idx + 1;
                    const iso = `${blkCalYear}-${String(blkCalMonth + 1).padStart(2, '0')}-${String(
                      d,
                    ).padStart(2, '0')}`;
                    const dayBlockCount = blkDateCounts.get(iso) || 0;
                    const canTapDay = blkUnlocked || dayBlockCount > 0;
                    const isSel = iso === blkDate && blkModalOpen;
                    const isTod = iso === today;

                    return (
                      <button
                        key={`bcal-${iso}`}
                        type="button"
                        disabled={!canTapDay}
                        title={
                          dayBlockCount > 0
                            ? `${formatDisplayDate(iso)} · ${dayBlockCount} blocked hr${dayBlockCount === 1 ? '' : 's'} — tap to view or edit`
                            : blkUnlocked
                              ? `${formatDisplayDate(iso)} — tap to block time slots`
                              : 'Unlock schedule blocking to select this date'
                        }
                        onClick={() => {
                          if (!canTapDay) return;
                          openBlockDayPopup(iso);
                        }}
                        className={`aspect-square w-full max-w-8 max-h-8 mx-auto rounded-full text-[11px] font-bold transition relative flex items-center justify-center tabular-nums ${
                          isSel
                            ? 'bg-forest-800 text-cream-50 shadow-sm cursor-pointer'
                            : dayBlockCount > 0
                              ? 'bg-slate-200 text-slate-900 hover:bg-slate-300/85 cursor-pointer'
                              : !blkUnlocked
                                ? 'text-forest-900/45 cursor-not-allowed'
                                : 'text-forest-900/80 hover:bg-white cursor-pointer'
                        } ${isTod && !isSel ? 'ring-1 ring-forest-800/70' : ''}`}
                      >
                        <span>{d}</span>
                        {dayBlockCount > 0 && !isSel && (
                          <span className="w-1.5 h-1.5 rounded-full bg-clay-500 absolute -top-0.5 -right-0.5" />
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-forest-800/8 text-[10.5px] font-semibold text-forest-800/65">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-clay-500 inline-block" />
                    Day has blocked slots
                  </span>
                  <span className="tabular-nums">
                    {blkUnlocked
                      ? 'Tap a day to edit hours'
                      : 'Tap blocked day to edit · Unlock for new'}
                  </span>
                </div>
              </div>

              {/* Compact Active Blocked Schedules List Below (Continuous Ranges Merged) */}
              <div className="pt-2 border-t border-forest-800/8 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[10.5px] font-extrabold uppercase tracking-wider text-forest-800/60">
                    Active Blocked Schedules ({groupedBlockedRanges.length})
                  </p>
                  {groupedBlockedRanges.length > 0 && (
                    <span className="text-[10px] font-semibold text-forest-800/50">
                      {blkUnlocked
                        ? 'Tap schedule to alter · × removes full range'
                        : 'Tap schedule to view/edit · Unlock to quick-remove'}
                    </span>
                  )}
                </div>
                <div className="max-h-36 overflow-y-auto pr-0.5">
                  <div className="flex flex-wrap gap-1.5">
                    {groupedBlockedRanges.length === 0 ? (
                      <span className="text-xs text-forest-800/55">No blocked slots currently.</span>
                    ) : (
                      groupedBlockedRanges.map((group) => {
                        const c = courts.find((x) => x.id === group.courtId);
                        const courtLabel = c?.name || group.courtId;
                        const rangeLabel = formatCompactSpanRange(group.startHour, group.endHour);
                        const groupBusyKey = `rm-block-group-${group.key}`;
                        const removingGroup = isSetupBusy(groupBusyKey);
                        return (
                          <span
                            key={group.key}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-cream-100 border border-forest-800/12 text-[11px] font-bold text-forest-950 max-w-full hover:border-forest-800/25 transition"
                          >
                            <button
                              type="button"
                              disabled={removingGroup}
                              onClick={() => openBlockDayPopup(group.date, group.courtId)}
                              title={`Tap to view or alter ${courtLabel} blocks on ${formatDisplayDate(group.date)}`}
                              className="text-left break-words min-w-0 hover:underline cursor-pointer disabled:opacity-50"
                            >
                              {formatDisplayDate(group.date)} · {courtLabel} · {rangeLabel} (
                              {group.reason})
                            </button>
                            <button
                              type="button"
                              disabled={!blkUnlocked || removingGroup}
                              onClick={() => {
                                if (!blkUnlocked) return;
                                runSetupTask(groupBusyKey, () =>
                                  group.ids.length === 1
                                    ? onRemoveBlock(group.ids[0])
                                    : onRemoveBlocksBatch(
                                        group.ids,
                                        `${courtLabel} · ${rangeLabel}`,
                                      ),
                                );
                              }}
                              title={
                                blkUnlocked
                                  ? `Unblock ${rangeLabel} (${group.ids.length} hr${group.ids.length === 1 ? '' : 's'})`
                                  : 'Unlock above to quick-remove this range'
                              }
                              className="text-clay-600 hover:text-clay-500 disabled:opacity-35 disabled:cursor-not-allowed shrink-0 cursor-pointer"
                              aria-label={`Remove blocked schedule ${rangeLabel}`}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </span>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Block Time Slots Selection Popup Modal (Triggered on Date Tap when Unlocked) */}
            {blkModalOpen && blkUnlocked && (
              <div
                className="fixed inset-0 z-50 bg-forest-950/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
                onClick={() => {
                  if (!isSetupBusy('add-block-batch')) {
                    setBlkModalOpen(false);
                    setBlkSelectedHours([]);
                  }
                }}
              >
                <div
                  className="bg-cream-50 border border-forest-800/15 rounded-t-3xl sm:rounded-3xl max-w-xl w-full max-h-[90dvh] overflow-y-auto shadow-float pb-safe animate-fade-in"
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Sticky Popup Header */}
                  <div className="sticky top-0 z-10 bg-forest-800 text-cream-50 px-4 sm:px-5 py-3 sm:py-3.5 flex items-center justify-between gap-2 border-b border-forest-900">
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-tangerine-400 block">
                        Block Time Slots · {formatDisplayDate(blkDate)}
                      </span>
                      <h3 className="font-display font-bold text-sm sm:text-base text-cream-50 truncate">
                        {resolvedBlkCourtObj ? resolvedBlkCourtObj.name : 'Select Court'} ·{' '}
                        {blkDateTotalBlocked > 0
                          ? `${blkDateTotalBlocked} blocked on this day`
                          : 'All slots open'}
                      </h3>
                    </div>
                    <button
                      type="button"
                      disabled={isSetupBusy('add-block-batch')}
                      onClick={() => {
                        setBlkModalOpen(false);
                        setBlkSelectedHours([]);
                      }}
                      className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-40 text-cream-50 flex items-center justify-center shrink-0 cursor-pointer"
                      aria-label="Close block time slots popup"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Popup Body: Court Switcher + Uniform Box Grid + Reason & Batch Apply */}
                  <div className="p-3.5 sm:p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1 bg-white border border-forest-800/10 p-1 rounded-full max-w-full overflow-x-auto">
                        {courts.map((c) => {
                          const isCourtSelected = resolvedBlkCourtObj?.id === c.id;
                          return (
                            <button
                              key={`blkc-${c.id}`}
                              type="button"
                              onClick={() => {
                                setBlkCourt(c.id);
                                setBlkSelectedHours([]);
                              }}
                              className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition whitespace-nowrap shrink-0 cursor-pointer ${
                                isCourtSelected
                                  ? 'bg-forest-800 text-cream-50 shadow-sm'
                                  : 'text-forest-900/70 hover:text-forest-950'
                              }`}
                            >
                              {c.name}
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {blkOpenHours.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setBlkSelectedHours(
                                activeBlkSelectedHours.length === blkOpenHours.length
                                  ? []
                                  : [...blkOpenHours],
                              )
                            }
                            className="px-2.5 py-1 rounded-full bg-white hover:bg-cream-200 border border-forest-800/12 text-[10.5px] font-extrabold text-forest-900 cursor-pointer transition"
                          >
                            {activeBlkSelectedHours.length === blkOpenHours.length
                              ? 'Unselect All'
                              : `Select Open (${blkOpenHours.length})`}
                          </button>
                        )}
                        {activeBlkSelectedHours.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setBlkSelectedHours([])}
                            className="px-2 py-1 rounded-full text-[10.5px] font-extrabold text-clay-600 hover:bg-clay-100/70 cursor-pointer transition"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                    </div>

                    {!resolvedBlkCourtObj ? (
                      <div className="min-h-[150px] bg-white border border-forest-800/10 rounded-2xl p-6 flex items-center justify-center text-center text-xs font-semibold text-forest-800/65">
                        No courts configured yet.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {([
                          {
                            title: 'Morning · 5 AM – 8 AM',
                            hours: MORNING_HOURS,
                            gridClass: 'grid-cols-3',
                          },
                          {
                            title: 'Afternoon & Evening · 4 PM – 12 AM',
                            hours: EVENING_HOURS,
                            gridClass: 'grid-cols-2 sm:grid-cols-4',
                          },
                        ] as const).map((session, sIdx) => (
                          <div key={`blk-sess-${session.title}`} className="space-y-1.5">
                            {sIdx > 0 && (
                              <div className="flex items-center gap-2 text-[9.5px] font-bold uppercase tracking-wider text-forest-800/45 leading-none pb-0.5">
                                <span className="flex-1 h-px bg-forest-800/12" />
                                <span>Closed 8 AM – 4 PM</span>
                                <span className="flex-1 h-px bg-forest-800/12" />
                              </div>
                            )}
                            <div className="flex items-center justify-between gap-2 px-0.5 leading-none">
                              <span className="text-[10px] font-extrabold uppercase tracking-wider text-forest-800/70">
                                {session.title}
                              </span>
                              <span className="text-[10px] font-semibold text-forest-800/50 tabular-nums">
                                {resolvedBlkCourtObj.name}
                              </span>
                            </div>
                            <div className={`grid ${session.gridClass} gap-1.5`}>
                              {session.hours.map((hr) => {
                                const block = blkBlockByHour.get(hr);
                                const booking = blkBookingByHour.get(hr);
                                const isSelected = activeBlkSelectedSet.has(hr);
                                const timeLabel = formatCompactBoxRange(hr);

                                if (block) {
                                  const unblocking = isSetupBusy(`rm-block-${block.id}`);
                                  const reason = block.reason || 'Maintenance';
                                  return (
                                    <button
                                      key={`blk-box-${hr}`}
                                      type="button"
                                      disabled={unblocking}
                                      onClick={() =>
                                        runSetupTask(`rm-block-${block.id}`, () =>
                                          onRemoveBlock(block.id),
                                        )
                                      }
                                      title={`${formatHourRange(hr)} · Blocked (${reason}) — Tap to unblock`}
                                      className="h-[54px] rounded-xl border border-slate-300 bg-slate-200/85 hover:bg-slate-300/85 disabled:opacity-50 text-slate-800 px-1.5 py-1.5 flex flex-col items-center justify-center gap-1 text-center transition cursor-pointer"
                                    >
                                      <span className="text-[10.5px] font-bold tabular-nums leading-none whitespace-nowrap text-slate-700">
                                        {timeLabel}
                                      </span>
                                      <span className="text-[9.5px] font-extrabold uppercase tracking-wide px-1.5 py-0.5 rounded-md leading-none bg-slate-600 text-white">
                                        {unblocking ? 'Removing...' : 'Blocked'}
                                      </span>
                                    </button>
                                  );
                                }

                                if (booking) {
                                  const isConfirmed = booking.status === 'Confirmed';
                                  return (
                                    <div
                                      key={`blk-box-${hr}`}
                                      title={`${formatHourRange(hr)} · ${isConfirmed ? 'Booked' : 'Verifying'} by ${booking.playerName} — manage in All Bookings first`}
                                      className={`h-[54px] rounded-xl border px-1.5 py-1.5 flex flex-col items-center justify-center gap-1 text-center opacity-85 ${
                                        isConfirmed
                                          ? 'bg-red-100 border-red-300 text-red-950'
                                          : 'bg-amber-100 border-amber-300 text-amber-950'
                                      }`}
                                    >
                                      <span className="text-[10.5px] font-bold tabular-nums leading-none whitespace-nowrap">
                                        {timeLabel}
                                      </span>
                                      <span
                                        className={`text-[9.5px] font-extrabold uppercase tracking-wide px-1.5 py-0.5 rounded-md leading-none ${
                                          isConfirmed
                                            ? 'bg-red-600 text-white'
                                            : 'bg-amber-600 text-white'
                                        }`}
                                      >
                                        {isConfirmed ? 'Booked' : 'Verifying'}
                                      </span>
                                    </div>
                                  );
                                }

                                return (
                                  <button
                                    key={`blk-box-${hr}`}
                                    type="button"
                                    onClick={() => toggleBlkHour(hr)}
                                    title={
                                      isSelected
                                        ? `${formatHourRange(hr)} · Selected to block — tap to deselect`
                                        : `${formatHourRange(hr)} · Open — tap to select for blocking`
                                    }
                                    className={`h-[54px] rounded-xl border px-1.5 py-1.5 flex flex-col items-center justify-center gap-1 text-center transition cursor-pointer ${
                                      isSelected
                                        ? 'bg-clay-600 hover:bg-clay-500 border-clay-700 text-white shadow-sm'
                                        : 'bg-emerald-50 hover:bg-emerald-100/80 border-emerald-200 text-emerald-950'
                                    }`}
                                  >
                                    <span className="text-[10.5px] font-bold tabular-nums leading-none whitespace-nowrap">
                                      {timeLabel}
                                    </span>
                                    <span
                                      className={`inline-flex items-center gap-0.5 text-[9.5px] font-extrabold uppercase tracking-wide px-1.5 py-0.5 rounded-md leading-none ${
                                        isSelected
                                          ? 'bg-white/20 text-white'
                                          : 'bg-emerald-600 text-white'
                                      }`}
                                    >
                                      {isSelected && <Check className="w-2.5 h-2.5" />}
                                      <span>{isSelected ? 'Selected' : 'Open'}</span>
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Legend + Reason & Batch Apply */}
                    <div className="pt-2.5 border-t border-forest-800/10 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2.5 text-[10.5px] font-semibold text-forest-800/65">
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600 inline-block" />
                          Open
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded-sm bg-clay-600 inline-block" />
                          Selected
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded-sm bg-slate-600 inline-block" />
                          Blocked (tap to unblock)
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded-sm bg-red-600 inline-block" />
                          Booked
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {BLOCK_REASON_PRESETS.map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => setBlkReason(preset)}
                            className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold border transition cursor-pointer ${
                              blkReason.trim().toLowerCase() === preset.toLowerCase()
                                ? 'bg-forest-800 border-forest-800 text-cream-50'
                                : 'bg-white border-forest-800/12 text-forest-900/75 hover:text-forest-950 hover:bg-cream-100'
                            }`}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <input
                          type="text"
                          maxLength={80}
                          value={blkReason}
                          onChange={(e) => setBlkReason(e.target.value)}
                          placeholder="Reason (e.g. Maintenance, Private Event)"
                          className="min-h-[38px] sm:min-h-0 sm:h-[38px] flex-1 bg-white border border-forest-800/15 rounded-xl px-3 py-1.5 text-base sm:text-xs font-semibold text-forest-950"
                        />
                        <button
                          type="button"
                          disabled={
                            !blkDate ||
                            !resolvedBlkCourtObj ||
                            activeBlkSelectedHours.length === 0 ||
                            isSetupBusy('add-block-batch')
                          }
                          onClick={() =>
                            runSetupTask('add-block-batch', async () => {
                              if (!resolvedBlkCourtObj || activeBlkSelectedHours.length === 0) {
                                return;
                              }
                              const ok = await onAddBlocksBatch({
                                date: blkDate,
                                courtId: resolvedBlkCourtObj.id,
                                hours: activeBlkSelectedHours,
                                reason: blkReason.trim() || 'Maintenance',
                              });
                              if (ok) {
                                setBlkSelectedHours([]);
                                setBlkReason('');
                              }
                            })
                          }
                          className="min-h-[38px] sm:min-h-0 sm:h-[38px] py-2 px-4 rounded-xl bg-clay-500 hover:bg-clay-600 disabled:opacity-45 text-white text-xs font-extrabold transition cursor-pointer whitespace-nowrap shrink-0 tabular-nums"
                        >
                          {isSetupBusy('add-block-batch')
                            ? 'Blocking...'
                            : activeBlkSelectedHours.length > 0
                              ? `Block ${activeBlkSelectedHours.length} Selected Slot${activeBlkSelectedHours.length === 1 ? '' : 's'}`
                              : 'Select Open Slots Above'}
                        </button>
                      </div>

                      <button
                        type="button"
                        disabled={isSetupBusy('add-block-batch')}
                        onClick={() => {
                          setBlkModalOpen(false);
                          setBlkSelectedHours([]);
                        }}
                        className="w-full py-2 rounded-xl bg-cream-200 hover:bg-cream-300 disabled:opacity-50 text-forest-950 text-xs font-extrabold transition cursor-pointer"
                      >
                        Done
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Admin Accounts (Add / Remove) */}
            <div className="bg-white border border-forest-800/10 rounded-2xl sm:rounded-3xl p-3 sm:p-5 shadow-card space-y-3 sm:space-y-4">
              <div>
                <h2 className="font-display font-bold text-base sm:text-lg text-forest-950">
                  Admin Accounts (Add / Remove)
                </h2>
                <p className="text-[11px] sm:text-xs text-forest-800/65">
                  Add or remove admin usernames and emails with password access to this dashboard.
                </p>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-6 gap-2.5 sm:gap-3 items-end">
                <input
                  type="text"
                  value={staffUsername}
                  onChange={(e) => setStaffUsername(e.target.value)}
                  placeholder="Username (no spaces)"
                  autoComplete="off"
                  className="tap-target sm:min-h-0 sm:h-[38px] bg-cream-50 border border-forest-800/15 rounded-xl px-3 py-2 text-base sm:text-xs font-semibold text-forest-950"
                />
                <input
                  type="email"
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  placeholder="Email address"
                  autoComplete="off"
                  className="tap-target sm:min-h-0 sm:h-[38px] bg-cream-50 border border-forest-800/15 rounded-xl px-3 py-2 text-base sm:text-xs font-semibold text-forest-950"
                />
                <input
                  type="text"
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder="Display Name"
                  autoComplete="off"
                  className="tap-target sm:min-h-0 sm:h-[38px] bg-cream-50 border border-forest-800/15 rounded-xl px-3 py-2 text-base sm:text-xs font-semibold text-forest-950"
                />
                <div className="relative">
                  <input
                    type={showStaffPassword ? 'text' : 'password'}
                    value={staffPassword}
                    onChange={(e) => setStaffPassword(e.target.value)}
                    placeholder="Password (6+)"
                    autoComplete="new-password"
                    className="tap-target sm:min-h-0 sm:h-[38px] w-full bg-cream-50 border border-forest-800/15 rounded-xl pl-3 pr-9 py-2 text-base sm:text-xs font-semibold text-forest-950"
                  />
                  <button
                    type="button"
                    onClick={() => setShowStaffPassword((v) => !v)}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center text-forest-800/50 hover:text-forest-900 cursor-pointer"
                    aria-label={showStaffPassword ? 'Hide password' : 'Show password'}
                  >
                    {showStaffPassword ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
                <select
                  value={currentAdmin.role === 'owner' ? staffRole : 'staff'}
                  onChange={(e) => setStaffRole(e.target.value === 'owner' ? 'owner' : 'staff')}
                  disabled={currentAdmin.role !== 'owner'}
                  className="tap-target sm:min-h-0 sm:h-[38px] bg-cream-50 border border-forest-800/15 rounded-xl px-3 py-2 text-base sm:text-xs font-semibold text-forest-950 disabled:opacity-60"
                >
                  <option value="staff">Staff</option>
                  {currentAdmin.role === 'owner' && <option value="owner">Owner</option>}
                </select>
                <button
                  type="button"
                  disabled={
                    isSetupBusy('add-admin') ||
                    !staffUsername.trim() ||
                    !staffEmail.trim() ||
                    !staffName.trim() ||
                    staffPassword.length < 6
                  }
                  onClick={() =>
                    runSetupTask('add-admin', async () => {
                      const ok = await onAddAdminAccount({
                        username: staffUsername.trim(),
                        email: staffEmail.trim(),
                        name: staffName.trim(),
                        password: staffPassword,
                        role: currentAdmin.role === 'owner' ? staffRole : 'staff',
                      });
                      if (ok) {
                        setStaffUsername('');
                        setStaffEmail('');
                        setStaffName('');
                        setStaffPassword('');
                        setShowStaffPassword(false);
                        setStaffRole('staff');
                      }
                    })
                  }
                  className="tap-target sm:min-h-0 sm:h-[38px] py-2 px-4 rounded-xl bg-forest-800 hover:bg-forest-900 disabled:opacity-50 text-cream-50 text-xs font-extrabold cursor-pointer whitespace-nowrap"
                >
                  {isSetupBusy('add-admin') ? 'Adding...' : '+ Add Admin'}
                </button>
              </div>
              {staffUsername.trim().length > 0 &&
                !/^[a-z0-9._-]{3,40}$/.test(
                  staffUsername.trim().toLowerCase().replace(/^@+/, ''),
                ) && (
                  <p className="text-[11px] font-semibold text-clay-600">
                    Username must be 3–40 characters using only letters, numbers, dots (.),
                    underscores (_), or hyphens (-) with no spaces.
                  </p>
                )}
              {admins.length > 0 && (
                <div className="space-y-2">
                  {admins.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-center justify-between gap-3 bg-cream-50 border border-forest-800/10 rounded-2xl px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-extrabold text-forest-950 truncate">
                          {a.name}{' '}
                          <span className="font-semibold uppercase text-[10px] text-sage-600 ml-1">
                            {a.role}
                          </span>
                        </p>
                        <p className="text-forest-800/70 break-all">
                          @{a.username} · {a.email}
                        </p>
                      </div>
                      {a.id !== currentAdmin.id ? (
                        a.role === 'owner' && currentAdmin.role !== 'owner' ? (
                          <span className="text-[11px] font-bold text-forest-800/45 shrink-0">
                            Protected
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={isSetupBusy(`rm-admin-${a.id}`)}
                            onClick={() =>
                              runSetupTask(`rm-admin-${a.id}`, () => onRemoveAdminAccount(a.id))
                            }
                            className="min-h-[36px] sm:min-h-0 px-2.5 py-1 rounded-lg bg-clay-100 hover:bg-clay-500 hover:text-white disabled:opacity-50 text-clay-600 text-[11px] font-extrabold shrink-0 cursor-pointer transition inline-flex items-center gap-1"
                            aria-label={`Remove ${a.name}`}
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        )
                      ) : (
                        <span className="text-[11px] font-bold text-forest-800/50 shrink-0">
                          You
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Customer Directory (Add / Remove) */}
            <div className="bg-white border border-forest-800/10 rounded-2xl sm:rounded-3xl p-3 sm:p-5 shadow-card space-y-3 sm:space-y-4">
              <div>
                <h2 className="font-display font-bold text-base sm:text-lg text-forest-950">
                  Customer Directory (Add / Remove)
                </h2>
                <p className="text-[11px] sm:text-xs text-forest-800/65">
                  Every registered player and online booking account appears here. Removing a
                  customer also deletes their online bookings and revokes portal access.
                </p>
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 items-end">
                <input
                  type="text"
                  value={custName}
                  onChange={(e) => setCustName(e.target.value)}
                  placeholder="Full Name"
                  className="tap-target sm:min-h-0 sm:h-[38px] bg-cream-50 border border-forest-800/15 rounded-xl px-3 py-2 text-base sm:text-xs font-semibold text-forest-950"
                />
                <input
                  type="tel"
                  value={custPhone}
                  onChange={(e) => setCustPhone(e.target.value)}
                  placeholder="09171234567"
                  className="tap-target sm:min-h-0 sm:h-[38px] bg-cream-50 border border-forest-800/15 rounded-xl px-3 py-2 text-base sm:text-xs font-semibold text-forest-950"
                />
                <input
                  type="email"
                  value={custEmail}
                  onChange={(e) => setCustEmail(e.target.value)}
                  placeholder="Email (optional)"
                  className="tap-target sm:min-h-0 sm:h-[38px] bg-cream-50 border border-forest-800/15 rounded-xl px-3 py-2 text-base sm:text-xs font-semibold text-forest-950"
                />
                <button
                  type="button"
                  disabled={isSetupBusy('add-cust') || !custName.trim() || !custPhone.trim()}
                  onClick={() =>
                    runSetupTask('add-cust', async () => {
                      const ok = await onAddCustomer({
                        name: custName.trim(),
                        phone: custPhone.trim(),
                        email: custEmail.trim(),
                      });
                      if (ok) {
                        setCustName('');
                        setCustPhone('');
                        setCustEmail('');
                      }
                    })
                  }
                  className="tap-target sm:min-h-0 sm:h-[38px] py-2 px-4 rounded-xl bg-forest-800 hover:bg-forest-900 disabled:opacity-50 text-cream-50 text-xs font-extrabold cursor-pointer whitespace-nowrap"
                >
                  {isSetupBusy('add-cust') ? 'Adding...' : '+ Add Customer'}
                </button>
              </div>
              {customers.length === 0 ? (
                <p className="text-xs text-forest-800/55">No customers recorded yet.</p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-0.5">
                  {customers.map((c) => {
                    const normalizedCustName = c.name.trim().replace(/\s+/g, ' ').toLowerCase();
                    const normalizedCustPhone = c.normalizedPhone || normalizePHMobile(c.phone);
                    const linkedBookingCount = bookings.filter(
                      (b) =>
                        !b.isWalkIn &&
                        normalizePHMobile(b.phone) === normalizedCustPhone &&
                        b.playerName.trim().replace(/\s+/g, ' ').toLowerCase() ===
                          normalizedCustName,
                    ).length;
                    const isConfirming = confirmRemoveCustomerId === c.id;
                    const isRemoving = isSetupBusy(`rm-cust-${c.id}`);

                    return (
                      <div
                        key={c.id}
                        className="bg-cream-50 border border-forest-800/10 rounded-2xl px-3.5 py-2.5 text-xs space-y-2"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-extrabold text-forest-950 truncate">{c.name}</p>
                            <p className="text-forest-800/70 break-all">
                              {c.phone}
                              {c.email ? ` · ${c.email}` : ''}
                              {' · '}
                              <span className="font-semibold text-forest-900/80">
                                {linkedBookingCount} booking{linkedBookingCount === 1 ? '' : 's'}
                              </span>
                            </p>
                          </div>
                          {!isConfirming && (
                            <button
                              type="button"
                              disabled={isRemoving}
                              onClick={() => setConfirmRemoveCustomerId(c.id)}
                              className="min-h-[36px] sm:min-h-0 px-2.5 py-1 rounded-lg bg-clay-100 hover:bg-clay-500 hover:text-white disabled:opacity-50 text-clay-600 text-[11px] font-extrabold shrink-0 cursor-pointer transition inline-flex items-center gap-1"
                              aria-label={`Remove ${c.name}`}
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          )}
                        </div>

                        {isConfirming && (
                          <div className="pt-2 border-t border-clay-200/80 flex flex-wrap items-center justify-between gap-2">
                            <p className="text-[11px] font-bold text-clay-600">
                              {linkedBookingCount > 0
                                ? `Delete account and ${linkedBookingCount} booking${linkedBookingCount === 1 ? '' : 's'}?`
                                : 'Remove this customer and revoke portal access?'}
                            </p>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isRemoving}
                                onClick={() => setConfirmRemoveCustomerId(null)}
                                className="min-h-[32px] sm:min-h-0 px-2.5 py-1 rounded-lg bg-white border border-forest-800/15 hover:bg-cream-100 disabled:opacity-50 text-forest-900 text-[11px] font-bold cursor-pointer transition"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={isRemoving}
                                onClick={() =>
                                  runSetupTask(`rm-cust-${c.id}`, async () => {
                                    await onRemoveCustomer(c.id);
                                    setConfirmRemoveCustomerId((prev) =>
                                      prev === c.id ? null : prev,
                                    );
                                  })
                                }
                                className="min-h-[32px] sm:min-h-0 px-2.5 py-1 rounded-lg bg-clay-600 hover:bg-clay-700 disabled:opacity-50 text-white text-[11px] font-extrabold cursor-pointer transition inline-flex items-center gap-1"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>{isRemoving ? 'Removing...' : 'Confirm Remove'}</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Mobile Admin Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-forest-800 border-t border-forest-900 pb-safe">
        <div className="grid grid-cols-4 h-14">
          <button
            type="button"
            onClick={() => onTabChange('overview')}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-bold cursor-pointer ${
              tab === 'overview' ? 'text-cream-50' : 'text-cream-100/55'
            }`}
          >
            {tab === 'overview' && (
              <span className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2.5px] rounded-b-full bg-tangerine-400" aria-hidden="true" />
            )}
            <LayoutGrid className="w-[18px] h-[18px]" />
            <span>Overview</span>
          </button>
          <button
            type="button"
            onClick={() => onTabChange('bookings')}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-bold cursor-pointer ${
              tab === 'bookings' ? 'text-cream-50' : 'text-cream-100/55'
            }`}
          >
            {tab === 'bookings' && (
              <span className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2.5px] rounded-b-full bg-tangerine-400" aria-hidden="true" />
            )}
            <span className="relative inline-flex">
              <ClipboardList className="w-[18px] h-[18px]" />
              {pendingAll.length > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-tangerine-500 text-white text-[9.5px] font-extrabold flex items-center justify-center tabular-nums">
                  {pendingAll.length}
                </span>
              )}
            </span>
            <span>Bookings</span>
          </button>
          <button
            type="button"
            onClick={() => onTabChange('stamps')}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-bold cursor-pointer ${
              tab === 'stamps' ? 'text-gold-400' : 'text-cream-100/55'
            }`}
          >
            {tab === 'stamps' && (
              <span className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2.5px] rounded-b-full bg-gold-400" aria-hidden="true" />
            )}
            <span className="relative inline-flex">
              <Award className="w-[18px] h-[18px]" />
              {pendingClaims.length > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-gold-400 text-forest-950 text-[9.5px] font-extrabold flex items-center justify-center tabular-nums">
                  {pendingClaims.length}
                </span>
              )}
            </span>
            <span>Stamps</span>
          </button>
          <button
            type="button"
            onClick={() => onTabChange('setup')}
            className={`relative flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-bold cursor-pointer ${
              tab === 'setup' ? 'text-cream-50' : 'text-cream-100/55'
            }`}
          >
            {tab === 'setup' && (
              <span className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2.5px] rounded-b-full bg-tangerine-400" aria-hidden="true" />
            )}
            <SettingsIcon className="w-[18px] h-[18px]" />
            <span>Setup</span>
          </button>
        </div>
      </nav>
    </section>
  );
}
