import { useCallback, useEffect, useRef, useState } from 'react';
import { AdminLoginView } from './components/AdminLoginView';
import { InspectorModal, WalkInModal } from './components/AdminModals';
import { AdminView } from './components/AdminView';
import {
  BookingPassModal,
  CalendarModal,
  CheckoutModal,
  PromoVoucherModal,
  VenueModal,
} from './components/CustomerModals';
import { CustomerView } from './components/CustomerView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LobbyView } from './components/LobbyView';
import { Toast } from './components/Toast';
import {
  addAdminApi,
  addBlockApi,
  addCourtApi,
  addCustomerApi,
  adminLoginApi,
  adminLogoutApi,
  ApiError,
  broadcastCourtsideSync,
  createWalkInApi,
  decidePromoClaimApi,
  fetchAdminMeApi,
  fetchAdminOverviewApi,
  fetchBookingReceiptApi,
  fetchPublicVenue,
  fetchSyncVersionApi,
  getSavedAdminToken,
  getSavedCustomerProfile,
  lookupCustomerBookingsApi,
  passVoucherToAdminApi,
  registerCustomerApi,
  removeAdminApi,
  removeBlockApi,
  removeCourtApi,
  removeCustomerApi,
  saveCustomerProfile,
  saveSettingsApi,
  setSavedAdminToken,
  submitCustomerBookingApi,
  subscribeCourtsideSync,
  updateAdminCredentialsApi,
  updateBookingApi,
  updateBookingStatusApi,
  updateCourtApi,
  updateCustomerStampsApi,
} from './lib/apiClient';
import {
  formatRateRange,
  getTodayISO,
  isBookingActive,
  normalizePHMobile,
} from './lib/validation';
import {
  type AdminTab,
  type AdminUser,
  type BlockedSlot,
  type Booking,
  type BookingSlot,
  type Court,
  type CustomerIdentity,
  type CustomerRecord,
  type CustomerStampSummary,
  type CustomerTab,
  DEFAULT_SETTINGS,
  type Phase,
  type PromoVoucherClaim,
  type SelectedSlotDraft,
  type Settings,
  type SlotAvailability,
  STAMP_GOAL,
  type StorageMode,
  type WalletMethod,
} from './types';

function JRCCApp() {
  const [phase, setPhase] = useState<Phase>('lobby');
  const phaseRef = useRef<Phase>(phase);
  phaseRef.current = phase;
  const [portalLeaving, setPortalLeaving] = useState(false);
  const [customerTab, setCustomerTab] = useState<CustomerTab>('book');
  const [adminTab, setAdminTab] = useState<AdminTab>('overview');
  const portalTransitionTimerRef = useRef<number | null>(null);
  const portalPhaseRef = useRef<Phase>(phase);
  portalPhaseRef.current = phase;

  useEffect(() => {
    return () => {
      if (portalTransitionTimerRef.current !== null) {
        window.clearTimeout(portalTransitionTimerRef.current);
        portalTransitionTimerRef.current = null;
      }
    };
  }, []);

  const navigatePortal = useCallback((nextPhase: Phase, onBeforeCommit?: () => void) => {
    if (portalTransitionTimerRef.current !== null) {
      window.clearTimeout(portalTransitionTimerRef.current);
      portalTransitionTimerRef.current = null;
    }
    if (portalPhaseRef.current === nextPhase) {
      setPortalLeaving(false);
      onBeforeCommit?.();
      window.scrollTo(0, 0);
      return;
    }
    setPortalLeaving(true);
    portalTransitionTimerRef.current = window.setTimeout(() => {
      portalTransitionTimerRef.current = null;
      onBeforeCommit?.();
      setPhase(nextPhase);
      setPortalLeaving(false);
      window.scrollTo(0, 0);
    }, 150);
  }, []);

  // Admin auth state (Email/Username + Password via Express API)
  const [adminToken, setAdminToken] = useState<string | null>(() => getSavedAdminToken());
  const [currentAdmin, setCurrentAdmin] = useState<AdminUser | null>(null);
  const [storageMode, setStorageMode] = useState<StorageMode | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Customer identity (Name + Mobile Number, optional Email, no password)
  const [savedCustomer, setSavedCustomer] = useState<CustomerIdentity | null>(() =>
    getSavedCustomerProfile(),
  );
  const [userBookings, setUserBookings] = useState<Booking[]>([]);
  const [stampSummary, setStampSummary] = useState<CustomerStampSummary | null>(null);
  const [userBookingsLoading, setUserBookingsLoading] = useState(false);
  const [refreshingCustomer, setRefreshingCustomer] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [pendingCustomerRegistration, setPendingCustomerRegistration] = useState<{
    name: string;
    phone: string;
  } | null>(null);
  const [registeringCustomer, setRegisteringCustomer] = useState(false);

  // Public venue state
  const [courts, setCourts] = useState<Court[]>([]);
  const [courtsLoaded, setCourtsLoaded] = useState(false);
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [todayISO, setTodayISO] = useState(() => getTodayISO());
  const [nowHour, setNowHour] = useState(() => new Date().getHours());
  const [selectedDate, setSelectedDate] = useState(() => getTodayISO());
  const [allPublicBlocks, setAllPublicBlocks] = useState<BlockedSlot[]>([]);
  const [allPublicLocks, setAllPublicLocks] = useState<SlotAvailability[]>([]);

  // Admin workspace state
  const [adminBookings, setAdminBookings] = useState<Booking[]>([]);
  const [allBlocks, setAllBlocks] = useState<BlockedSlot[]>([]);
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [promoClaims, setPromoClaims] = useState<PromoVoucherClaim[]>([]);

  // UI & Modals
  const [selectedSlots, setSelectedSlots] = useState<SelectedSlotDraft[]>([]);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [venueInfoOpen, setVenueInfoOpen] = useState(false);
  const [promoModalOpen, setPromoModalOpen] = useState(false);
  const [bookingPassBooking, setBookingPassBooking] = useState<Booking | null>(null);
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [inspectedBooking, setInspectedBooking] = useState<Booking | null>(null);
  const [inspectorInitialEdit, setInspectorInitialEdit] = useState(false);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [busyBookingId, setBusyBookingId] = useState<string | null>(null);
  const [busyClaimId, setBusyClaimId] = useState<string | null>(null);
  const [busyStampCustomerId, setBusyStampCustomerId] = useState<string | null>(null);
  const [passingVoucher, setPassingVoucher] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  const venueReqIdRef = useRef(0);
  const customerLookupReqIdRef = useRef(0);
  const adminOverviewReqIdRef = useRef(0);
  const receiptReqIdRef = useRef(0);
  const receiptCacheRef = useRef<Map<string, string>>(new Map());
  const lastServerVersionRef = useRef<number>(0);
  const syncInFlightRef = useRef<boolean>(false);
  const dismissedVoucherCodeRef = useRef<string | null>(null);
  const activeVoucherCodeRef = useRef<string | null>(null);
  const lastCustomerFetchRef = useRef(0);
  const lastAdminFetchRef = useRef(0);

  activeVoucherCodeRef.current = stampSummary?.activeVoucherCode ?? null;

  const setAdminViewPreference = useCallback((active: boolean) => {
    try {
      if (active) sessionStorage.setItem('jrcc_admin_active_view', '1');
      else sessionStorage.removeItem('jrcc_admin_active_view');
    } catch {}
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(null), 3400);
  }, []);

  useEffect(() => {
    const clockId = window.setInterval(() => {
      const nextToday = getTodayISO();
      const nextHour = new Date().getHours();
      setTodayISO((prev) => (prev === nextToday ? prev : nextToday));
      setNowHour((prev) => (prev === nextHour ? prev : nextHour));
    }, 60000);
    return () => {
      window.clearInterval(clockId);
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  useEffect(() => {
    if (selectedDate < todayISO) {
      setSelectedDate(todayISO);
      setSelectedSlots([]);
    }
  }, [selectedDate, todayISO]);

  const refreshPublicVenue = useCallback(async (dateToLoad: string, silent = false) => {
    const reqId = ++venueReqIdRef.current;
    try {
      const data = await fetchPublicVenue(dateToLoad, todayISO);
      if (reqId !== venueReqIdRef.current) return;
      if (typeof data.version === 'number' && data.version > lastServerVersionRef.current) {
        lastServerVersionRef.current = data.version;
      }
      setCourts(data.courts);
      setSettings(data.settings);
      setAllPublicBlocks(data.blockedSlots);
      setAllPublicLocks(data.locks);
      setCourtsLoaded(true);
    } catch (err) {
      if (reqId !== venueReqIdRef.current) return;
      setCourtsLoaded(true);
      if (!silent && err instanceof Error) {
        showToast(err.message);
      }
    }
  }, [todayISO, showToast]);

  const refreshAdminOverview = useCallback(async (token?: string | null) => {
    const reqId = ++adminOverviewReqIdRef.current;
    const data = await fetchAdminOverviewApi(token);
    if (reqId !== adminOverviewReqIdRef.current) return;
    lastAdminFetchRef.current = Date.now();
    if (data.storage) {
      setStorageMode(data.storage);
    }
    if (typeof data.version === 'number' && data.version > lastServerVersionRef.current) {
      lastServerVersionRef.current = data.version;
    }
    const hydratedBookings = data.bookings.map((b) => {
      const cached = receiptCacheRef.current.get(b.id);
      return cached ? { ...b, receiptData: cached, hasReceipt: true } : b;
    });
    setCourts(data.courts);
    setCourtsLoaded(true);
    setSettings(data.settings);
    setAllBlocks(data.blockedSlots);
    setAdminBookings(hydratedBookings);
    setAdmins(data.admins);
    setCustomers(data.customers);
    setPromoClaims(data.promoClaims || []);
    setInspectedBooking((prev) =>
      prev ? hydratedBookings.find((b) => b.id === prev.id) || null : null,
    );
  }, []);

  const loadBookingReceipt = useCallback(
    async (booking: Booking, token?: string | null) => {
      if (booking.isWalkIn) {
        setReceiptLoading(false);
        setReceiptError(null);
        return;
      }
      const cached = booking.receiptData || receiptCacheRef.current.get(booking.id);
      if (cached) {
        setReceiptLoading(false);
        setReceiptError(null);
        setInspectedBooking((prev) =>
          prev && prev.id === booking.id ? { ...prev, receiptData: cached, hasReceipt: true } : prev,
        );
        return;
      }
      if (booking.hasReceipt === false) {
        setReceiptLoading(false);
        setReceiptError(null);
        return;
      }
      const reqId = ++receiptReqIdRef.current;
      setReceiptLoading(true);
      setReceiptError(null);
      try {
        const { receiptData } = await fetchBookingReceiptApi(booking.id, token);
        if (reqId !== receiptReqIdRef.current) return;
        if (receiptData) {
          receiptCacheRef.current.set(booking.id, receiptData);
        }
        setAdminBookings((prev) =>
          prev.map((b) =>
            b.id === booking.id
              ? { ...b, receiptData: receiptData || '', hasReceipt: Boolean(receiptData) }
              : b,
          ),
        );
        setInspectedBooking((prev) =>
          prev && prev.id === booking.id
            ? { ...prev, receiptData: receiptData || '', hasReceipt: Boolean(receiptData) }
            : prev,
        );
      } catch (err) {
        if (reqId !== receiptReqIdRef.current) return;
        setReceiptError(err instanceof Error ? err.message : 'Unable to load payment receipt.');
      } finally {
        if (reqId === receiptReqIdRef.current) {
          setReceiptLoading(false);
        }
      }
    },
    [],
  );

  const refreshCustomerBookings = useCallback(
    async (
      identity: CustomerIdentity | null,
      silent = false,
    ): Promise<{ ok: boolean; error?: string }> => {
      const reqId = ++customerLookupReqIdRef.current;
      if (!identity?.name || !identity?.phone) {
        setUserBookings([]);
        setStampSummary(null);
        setPromoModalOpen(false);
        setLookupError(null);
        setUserBookingsLoading(false);
        return { ok: true };
      }
      if (!silent) setUserBookingsLoading(true);
      setLookupError(null);
      try {
        const {
          registered,
          bookings,
          stampSummary: nextSummary,
          customerProfile,
        } = await lookupCustomerBookingsApi(identity.name, identity.phone);
        if (reqId !== customerLookupReqIdRef.current) return { ok: true };
        lastCustomerFetchRef.current = Date.now();
        if (!registered || !customerProfile) {
          saveCustomerProfile(null);
          setSavedCustomer(null);
          setUserBookings([]);
          setStampSummary(null);
          setPromoModalOpen(false);
          setBookingPassBooking(null);
          setPendingCustomerRegistration(null);
          dismissedVoucherCodeRef.current = null;
          setLookupError(null);
          if (phaseRef.current === 'customer') {
            showToast(
              'Your player profile is no longer registered. Please check your details or register again.',
            );
          }
          return { ok: true };
        }
        setUserBookings(bookings);
        setStampSummary(nextSummary);
        return { ok: true };
      } catch (err) {
        if (reqId !== customerLookupReqIdRef.current) return { ok: true };
        const message = err instanceof Error ? err.message : 'Unable to fetch bookings.';
        if (!silent) {
          setLookupError(message);
        }
        return { ok: false, error: message };
      } finally {
        if (reqId === customerLookupReqIdRef.current) {
          setUserBookingsLoading(false);
        }
      }
    },
    [showToast],
  );

  // Restore persistent HttpOnly cookie admin session on mount / browser refresh
  useEffect(() => {
    let active = true;
    const token = getSavedAdminToken();
    fetchAdminMeApi(token)
      .then(({ admin, storage }) => {
        if (!active) return;
        setCurrentAdmin(admin);
        if (storage) setStorageMode(storage);
        if (token) setAdminToken(token);
        let shouldRestoreAdminView = false;
        try {
          shouldRestoreAdminView = sessionStorage.getItem('jrcc_admin_active_view') === '1';
        } catch {}
        if (shouldRestoreAdminView) {
          setPhase('admin');
        }
      })
      .catch(() => {
        if (!active) return;
        setSavedAdminToken(null);
        setAdminToken(null);
        setCurrentAdmin(null);
        setAdminViewPreference(false);
      });
    return () => {
      active = false;
    };
  }, [setAdminViewPreference]);

  // Load saved customer booking history when entering Lobby or My Schedule
  useEffect(() => {
    if (!savedCustomer) return;
    if (phase !== 'lobby' && !(phase === 'customer' && customerTab === 'bookings')) return;
    if (Date.now() - lastCustomerFetchRef.current >= 1500) {
      refreshCustomerBookings(savedCustomer, lastCustomerFetchRef.current > 0);
    }
  }, [savedCustomer, phase, customerTab, refreshCustomerBookings]);

  // Auto-open Gold Promo Voucher popup only when an un-passed 10/10 voucher is active;
  // automatically close the popup once the voucher is redeemed/completed or stamps reset.
  useEffect(() => {
    const hasActiveGoldVoucher = Boolean(
      savedCustomer &&
        stampSummary &&
        stampSummary.stamps >= STAMP_GOAL &&
        stampSummary.activeVoucherCode,
    );
    if (!hasActiveGoldVoucher) {
      setPromoModalOpen(false);
      return;
    }
    if (phase !== 'customer' || customerTab !== 'bookings') return;
    if (
      stampSummary?.activeVoucherCode &&
      !stampSummary.pendingClaim &&
      dismissedVoucherCodeRef.current !== stampSummary.activeVoucherCode
    ) {
      setPromoModalOpen(true);
    }
  }, [phase, customerTab, savedCustomer, stampSummary]);

  // Keep open Court Pass preview synced with live booking updates; close if no longer Confirmed
  useEffect(() => {
    if (!bookingPassBooking) return;
    const latest = userBookings.find((b) => b.id === bookingPassBooking.id);
    if (!latest || latest.status !== 'Confirmed') {
      setBookingPassBooking(null);
    } else if (latest !== bookingPassBooking) {
      setBookingPassBooking(latest);
    }
  }, [userBookings, bookingPassBooking]);

  // Fetch public venue whenever the selected date changes or when returning to public views
  useEffect(() => {
    if (phase === 'admin') return;
    refreshPublicVenue(selectedDate, false);
  }, [selectedDate, phase, refreshPublicVenue]);

  // Prune any selected slot that becomes elapsed, closed, blocked, or booked while browsing
  useEffect(() => {
    if (checkoutOpen || selectedSlots.length === 0) return;
    setSelectedSlots((prev) => {
      const next = prev.filter((slot) => {
        if (selectedDate < todayISO || (selectedDate === todayISO && slot.hour < nowHour)) {
          return false;
        }
        const court = courts.find((c) => c.id === slot.courtId);
        if (!court || !court.active) return false;
        if (
          allPublicBlocks.some(
            (b) => b.date === selectedDate && b.courtId === slot.courtId && b.hour === slot.hour,
          )
        ) {
          return false;
        }
        if (
          allPublicLocks.some(
            (l) => l.date === selectedDate && l.courtId === slot.courtId && l.hour === slot.hour,
          )
        ) {
          return false;
        }
        return true;
      });
      return next.length === prev.length ? prev : next;
    });
  }, [courts, allPublicBlocks, allPublicLocks, selectedDate, todayISO, nowHour, checkoutOpen, selectedSlots.length]);

  const handleAdminSessionExpired = useCallback(
    (msg: string) => {
      adminOverviewReqIdRef.current += 1;
      lastAdminFetchRef.current = 0;
      setAdminViewPreference(false);
      showToast(msg);
      setSavedAdminToken(null);
      setAdminToken(null);
      setCurrentAdmin(null);
      setAdminBookings([]);
      setAllBlocks([]);
      setAdmins([]);
      setCustomers([]);
      setPromoClaims([]);
      setInspectedBooking(null);
      setInspectorInitialEdit(false);
      setWalkInOpen(false);
      setPhase('admin-login');
    },
    [showToast, setAdminViewPreference],
  );

  const handleAdminMutationError = useCallback(
    (err: unknown, fallback: string) => {
      if (err instanceof ApiError && err.status === 401) {
        handleAdminSessionExpired(err.message || 'Admin session expired. Please sign in again.');
        return;
      }
      showToast(err instanceof Error ? err.message : fallback);
    },
    [handleAdminSessionExpired, showToast],
  );

  // Load admin overview immediately when entering admin phase
  useEffect(() => {
    if (phase !== 'admin' || !currentAdmin) return;
    if (Date.now() - lastAdminFetchRef.current >= 1500) {
      refreshAdminOverview(adminToken).catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          handleAdminSessionExpired(err.message || 'Admin session expired.');
        } else {
          showToast(err instanceof Error ? err.message : 'Unable to refresh admin data.');
        }
      });
    }
  }, [phase, currentAdmin, adminToken, refreshAdminOverview, handleAdminSessionExpired, showToast]);

  // Fetch individual payment receipt on demand whenever InspectorModal opens
  useEffect(() => {
    if (!inspectedBooking) {
      setReceiptLoading(false);
      setReceiptError(null);
      return;
    }
    if (!inspectedBooking.receiptData && !inspectedBooking.isWalkIn && inspectedBooking.hasReceipt !== false) {
      void loadBookingReceipt(inspectedBooking, adminToken);
    } else {
      setReceiptLoading(false);
      setReceiptError(null);
    }
  }, [inspectedBooking?.id, adminToken, loadBookingReceipt]);

  // Unified Smart Signalling Engine:
  // - Checks lightweight /api/sync (~40B) every 5s ONLY when tab is visible & online
  // - Pauses completely when tab is hidden to save Vercel invocations & Upstash Redis reads
  // - Wakes immediately on tab focus, visibility return, reconnect, or cross-tab broadcast
  useEffect(() => {
    let active = true;

    const runSmartSync = async (forceRefresh = false) => {
      if (!active || syncInFlightRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      syncInFlightRef.current = true;
      try {
        const { version, storage } = await fetchSyncVersionApi();
        if (!active) return;
        if (storage) setStorageMode(storage);

        const hasChanged =
          forceRefresh ||
          lastServerVersionRef.current === 0 ||
          version !== lastServerVersionRef.current;

        if (!hasChanged) return;
        lastServerVersionRef.current = version;

        if (phase === 'admin' && currentAdmin) {
          await refreshAdminOverview(adminToken).catch((err) => {
            if (err instanceof ApiError && err.status === 401) {
              handleAdminSessionExpired(err.message);
            }
          });
        } else {
          const tasks: Promise<unknown>[] = [refreshPublicVenue(selectedDate, true)];
          if (
            savedCustomer &&
            (phase === 'lobby' || (phase === 'customer' && customerTab === 'bookings'))
          ) {
            tasks.push(refreshCustomerBookings(savedCustomer, true));
          }
          await Promise.all(tasks);
        }
      } catch {
        // Silent retry on next visible tick
      } finally {
        syncInFlightRef.current = false;
      }
    };

    const intervalId = window.setInterval(() => {
      void runSmartSync(false);
    }, 5000);

    const handleWakeUp = () => {
      if (document.visibilityState === 'visible') {
        void runSmartSync(false);
      }
    };
    const handleOnline = () => {
      void runSmartSync(true);
    };

    document.addEventListener('visibilitychange', handleWakeUp);
    window.addEventListener('focus', handleWakeUp);
    window.addEventListener('online', handleOnline);
    const unsubscribeBroadcast = subscribeCourtsideSync(() => {
      void runSmartSync(true);
    });

    return () => {
      active = false;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleWakeUp);
      window.removeEventListener('focus', handleWakeUp);
      window.removeEventListener('online', handleOnline);
      unsubscribeBroadcast();
    };
  }, [
    phase,
    customerTab,
    selectedDate,
    savedCustomer,
    currentAdmin,
    adminToken,
    refreshPublicVenue,
    refreshCustomerBookings,
    refreshAdminOverview,
    handleAdminSessionExpired,
  ]);

  // Close modals on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCalendarOpen(false);
        setCheckoutOpen(false);
        setVenueInfoOpen(false);
        setPromoModalOpen((wasOpen) => {
          if (wasOpen && activeVoucherCodeRef.current) {
            dismissedVoucherCodeRef.current = activeVoucherCodeRef.current;
          }
          return false;
        });
        setBookingPassBooking(null);
        setWalkInOpen(false);
        setInspectorInitialEdit(false);
        setInspectedBooking(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleAdminLogin = async (identifier: string, password: string) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const { token, admin } = await adminLoginApi(identifier, password);
      try {
        await refreshAdminOverview(token);
      } catch (overviewErr) {
        await adminLogoutApi(token).catch(() => {});
        throw overviewErr;
      }
      setSavedAdminToken(token);
      setAdminToken(token);
      setCurrentAdmin(admin);
      setAdminViewPreference(true);
      navigatePortal('admin', () => {
        setAdminTab('overview');
      });
      showToast(`Signed in as ${admin.name}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid credentials.';
      setAuthError(msg);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleAdminLogout = async () => {
    adminOverviewReqIdRef.current += 1;
    lastAdminFetchRef.current = Date.now();
    const tokenToRevoke = adminToken;
    setAdminViewPreference(false);
    setSavedAdminToken(null);
    const clearAdminState = () => {
      lastAdminFetchRef.current = 0;
      setAdminToken(null);
      setCurrentAdmin(null);
      setAdminBookings([]);
      setAllBlocks([]);
      setAdmins([]);
      setCustomers([]);
      setPromoClaims([]);
      setInspectedBooking(null);
      setInspectorInitialEdit(false);
      setWalkInOpen(false);
      receiptCacheRef.current.clear();
    };
    if (phase === 'admin') {
      navigatePortal('lobby', clearAdminState);
    } else {
      clearAdminState();
    }
    await adminLogoutApi(tokenToRevoke).catch(() => {});
    await refreshPublicVenue(selectedDate);
    showToast('Signed out of Admin.');
  };

  const handleToggleSlot = (courtId: string, hour: number) => {
    setSelectedSlots((prev) => {
      const exists = prev.some((s) => s.courtId === courtId && s.hour === hour);
      if (exists) return prev.filter((s) => !(s.courtId === courtId && s.hour === hour));
      if (prev.length >= 16) {
        showToast('You can reserve up to 16 slots per booking.');
        return prev;
      }
      return [...prev, { courtId, hour }];
    });
  };

  const handleSubmitBooking = async (payload: {
    playerName: string;
    phone: string;
    email: string;
    notes: string;
    slots: BookingSlot[];
    paymentMethod: WalletMethod;
    receiptData: string;
  }) => {
    const normalizedPhone = normalizePHMobile(payload.phone);
    let booking: Booking;
    try {
      const res = await submitCustomerBookingApi({
        playerName: payload.playerName,
        phone: normalizedPhone,
        email: payload.email,
        notes: payload.notes,
        date: selectedDate,
        slots: payload.slots,
        paymentMethod: payload.paymentMethod,
        receiptData: payload.receiptData,
      });
      booking = res.booking;
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        void refreshPublicVenue(selectedDate, true);
      }
      throw err;
    }
    const nextCustomer: CustomerIdentity = {
      name: payload.playerName.trim(),
      phone: normalizedPhone,
      email: payload.email.trim(),
    };
    const isDifferentPlayer =
      !savedCustomer ||
      savedCustomer.phone !== nextCustomer.phone ||
      savedCustomer.name.trim().toLowerCase() !== nextCustomer.name.trim().toLowerCase();
    if (isDifferentPlayer) {
      setUserBookings([booking]);
      setStampSummary(null);
      setPromoModalOpen(false);
      setBookingPassBooking(null);
      dismissedVoucherCodeRef.current = null;
    } else {
      setUserBookings((prev) => [booking, ...prev.filter((b) => b.id !== booking.id)]);
    }
    saveCustomerProfile({
      name: nextCustomer.name,
      phone: nextCustomer.phone,
      email: nextCustomer.email || '',
    });
    // Mark fetch timestamp before updating savedCustomer/customerTab so the mount effect
    // does not fire a competing silent lookup that supersedes this explicit refresh.
    lastCustomerFetchRef.current = Date.now();
    setSavedCustomer(nextCustomer);
    setPendingCustomerRegistration(null);
    setSelectedSlots([]);
    setCheckoutOpen(false);
    setCustomerTab('bookings');
    await Promise.all([
      refreshPublicVenue(selectedDate),
      refreshCustomerBookings(nextCustomer, true),
    ]);
    broadcastCourtsideSync();
    showToast(`Booking ${booking.id} submitted for owner verification!`);
  };

  const handleLookupBookings = async (name: string, phone: string) => {
    const normalizedPhone = normalizePHMobile(phone);
    if (!name.trim() || normalizedPhone.length !== 10 || !normalizedPhone.startsWith('9')) {
      setLookupError('Enter your full name and valid 10-digit PH mobile number.');
      return;
    }
    const reqId = ++customerLookupReqIdRef.current;
    // Immediately clear any prior player's data so schedules never bleed across players
    setUserBookings([]);
    setStampSummary(null);
    setPromoModalOpen(false);
    setPendingCustomerRegistration(null);
    dismissedVoucherCodeRef.current = null;
    setUserBookingsLoading(true);
    setLookupError(null);
    try {
      const {
        registered,
        bookings,
        stampSummary: nextSummary,
        customerProfile,
      } = await lookupCustomerBookingsApi(name.trim(), normalizedPhone);
      if (reqId !== customerLookupReqIdRef.current) return;
      if (!registered || !customerProfile) {
        saveCustomerProfile(null);
        setSavedCustomer(null);
        setUserBookings([]);
        setStampSummary(null);
        setPendingCustomerRegistration({ name: name.trim(), phone: normalizedPhone });
        return;
      }
      const nextIdentity: CustomerIdentity = {
        name: customerProfile.name,
        phone: normalizedPhone,
        email: customerProfile.email || '',
      };
      saveCustomerProfile({
        name: nextIdentity.name,
        phone: nextIdentity.phone,
        email: nextIdentity.email || '',
      });
      lastCustomerFetchRef.current = Date.now();
      setSavedCustomer(nextIdentity);
      setUserBookings(bookings);
      setStampSummary(nextSummary);
      if (bookings.length === 0) {
        showToast('Profile loaded. No bookings found yet under that name and mobile number.');
      } else {
        showToast(`Loaded ${bookings.length} booking${bookings.length === 1 ? '' : 's'}.`);
      }
    } catch (err) {
      if (reqId !== customerLookupReqIdRef.current) return;
      setLookupError(err instanceof Error ? err.message : 'Unable to search bookings.');
    } finally {
      if (reqId === customerLookupReqIdRef.current) {
        setUserBookingsLoading(false);
      }
    }
  };

  const handleRegisterCustomer = async (name: string, phone: string) => {
    const normalizedPhone = normalizePHMobile(phone);
    const trimmedName = name.trim();
    if (!trimmedName || normalizedPhone.length !== 10 || !normalizedPhone.startsWith('9')) {
      setLookupError('Enter your full name and valid 10-digit PH mobile number.');
      return;
    }
    const reqId = ++customerLookupReqIdRef.current;
    setRegisteringCustomer(true);
    setLookupError(null);
    try {
      const { bookings, stampSummary: nextSummary, customerProfile } = await registerCustomerApi(
        trimmedName,
        normalizedPhone,
      );
      if (reqId !== customerLookupReqIdRef.current) return;
      const nextIdentity: CustomerIdentity = {
        name: customerProfile.name,
        phone: customerProfile.phone,
        email: customerProfile.email || '',
      };
      saveCustomerProfile({
        name: nextIdentity.name,
        phone: nextIdentity.phone,
        email: nextIdentity.email || '',
      });
      lastCustomerFetchRef.current = Date.now();
      setPendingCustomerRegistration(null);
      setSavedCustomer(nextIdentity);
      setUserBookings(bookings);
      setStampSummary(nextSummary);
      broadcastCourtsideSync();
      showToast(`Registered ${nextIdentity.name}. You can now track bookings & stamps here.`);
    } catch (err) {
      if (reqId !== customerLookupReqIdRef.current) return;
      setLookupError(err instanceof Error ? err.message : 'Unable to register right now.');
    } finally {
      if (reqId === customerLookupReqIdRef.current) {
        setRegisteringCustomer(false);
      }
    }
  };

  const handleCustomerLogout = () => {
    const prevName = savedCustomer?.name;
    customerLookupReqIdRef.current += 1;
    lastCustomerFetchRef.current = 0;
    saveCustomerProfile(null);
    setSavedCustomer(null);
    setUserBookings([]);
    setStampSummary(null);
    setPromoModalOpen(false);
    setBookingPassBooking(null);
    setPendingCustomerRegistration(null);
    setUserBookingsLoading(false);
    dismissedVoucherCodeRef.current = null;
    setLookupError(null);
    showToast(prevName ? `Logged out of ${prevName}.` : 'Logged out of your player account.');
  };

  const handlePassVoucherToAdmin = async () => {
    if (!savedCustomer || !stampSummary?.activeVoucherCode) return;
    const submittedCode = stampSummary.activeVoucherCode;
    setPassingVoucher(true);
    try {
      const { stampSummary: nextSummary } = await passVoucherToAdminApi({
        name: savedCustomer.name,
        phone: savedCustomer.phone,
        code: submittedCode,
      });
      dismissedVoucherCodeRef.current = submittedCode;
      setStampSummary(nextSummary);
      setPromoModalOpen(false);
      broadcastCourtsideSync();
      showToast('Promo voucher passed to admin — awaiting confirmation.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not pass promo voucher to admin.');
    } finally {
      setPassingVoucher(false);
    }
  };

  const handleRefreshCustomer = useCallback(async () => {
    if (!savedCustomer || refreshingCustomer) return;
    setRefreshingCustomer(true);
    try {
      const [customerResult] = await Promise.all([
        refreshCustomerBookings(savedCustomer, true),
        refreshPublicVenue(selectedDate, true),
      ]);
      if (customerResult.ok) {
        showToast('Schedule & rewards updated.');
      } else {
        showToast(customerResult.error || 'Could not refresh your schedule.');
      }
    } finally {
      setRefreshingCustomer(false);
    }
  }, [
    savedCustomer,
    refreshingCustomer,
    refreshCustomerBookings,
    refreshPublicVenue,
    selectedDate,
    showToast,
  ]);

  const handleApproveBooking = async (booking: Booking) => {
    if (!currentAdmin) return;
    setBusyBookingId(booking.id);
    try {
      const { stampAwarded } = await updateBookingStatusApi(adminToken, booking.id, 'Confirmed');
      lastCustomerFetchRef.current = 0;
      await Promise.all([refreshAdminOverview(adminToken), refreshPublicVenue(selectedDate)]);
      broadcastCourtsideSync();
      setInspectedBooking(null);
      showToast(
        stampAwarded
          ? `Booking ${booking.id} approved and confirmed (+1 stamp awarded).`
          : `Booking ${booking.id} approved and confirmed.`,
      );
    } catch (err) {
      handleAdminMutationError(err, 'Could not approve booking.');
    } finally {
      setBusyBookingId(null);
    }
  };

  const handleRejectBooking = async (booking: Booking) => {
    if (!currentAdmin) return;
    setBusyBookingId(booking.id);
    try {
      await updateBookingStatusApi(adminToken, booking.id, 'Cancelled');
      lastCustomerFetchRef.current = 0;
      await Promise.all([refreshAdminOverview(adminToken), refreshPublicVenue(selectedDate)]);
      broadcastCourtsideSync();
      setInspectedBooking(null);
      showToast(`Booking ${booking.id} cancelled — slots released.`);
    } catch (err) {
      handleAdminMutationError(err, 'Could not cancel booking.');
    } finally {
      setBusyBookingId(null);
    }
  };

  const handleUpdateBooking = async (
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
  ) => {
    if (!currentAdmin) return;
    setBusyBookingId(bookingId);
    try {
      const { booking } = await updateBookingApi(adminToken, bookingId, payload);
      lastCustomerFetchRef.current = 0;
      await Promise.all([refreshAdminOverview(adminToken), refreshPublicVenue(selectedDate)]);
      broadcastCourtsideSync();
      setInspectorInitialEdit(false);
      showToast(
        `Booking ${booking.id} updated (${booking.slots.length} hr${booking.slots.length === 1 ? '' : 's'} · ₱${booking.total}).`,
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        handleAdminSessionExpired(err.message || 'Admin session expired.');
        return;
      }
      throw err;
    } finally {
      setBusyBookingId(null);
    }
  };

  const handleDecidePromoClaim = async (
    claim: PromoVoucherClaim,
    decision: 'Accepted' | 'Rejected',
  ) => {
    if (!currentAdmin) return;
    setBusyClaimId(claim.id);
    try {
      await decidePromoClaimApi(adminToken, claim.id, decision);
      lastCustomerFetchRef.current = 0;
      await refreshAdminOverview(adminToken);
      broadcastCourtsideSync();
      showToast(
        decision === 'Accepted'
          ? `Promo voucher ${claim.code} accepted — ${claim.customerName}'s stamps reset to 0.`
          : `Promo voucher ${claim.code} rejected — ${claim.customerName}'s 10 stamps kept intact.`,
      );
    } catch (err) {
      handleAdminMutationError(err, 'Could not update promo voucher claim.');
    } finally {
      setBusyClaimId(null);
    }
  };

  const handleAdjustCustomerStamps = async (
    customerId: string,
    payload: { delta?: number; stamps?: number },
  ) => {
    if (!currentAdmin) return;
    setBusyStampCustomerId(customerId);
    try {
      const { customer } = await updateCustomerStampsApi(adminToken, customerId, payload);
      lastCustomerFetchRef.current = 0;
      await refreshAdminOverview(adminToken);
      broadcastCourtsideSync();
      showToast(`${customer.name} now has ${customer.stamps}/${STAMP_GOAL} stamps.`);
    } catch (err) {
      handleAdminMutationError(err, 'Could not update customer stamps.');
    } finally {
      setBusyStampCustomerId(null);
    }
  };

  const handleRefreshAdmin = async () => {
    if (!currentAdmin) return;
    try {
      await refreshAdminOverview(adminToken);
      showToast('Bookings and stamp records refreshed.');
    } catch (err) {
      handleAdminMutationError(err, 'Could not refresh admin data.');
    }
  };

  const todayBlocks = allPublicBlocks.filter((b) => b.date === todayISO);
  const todayLocks = allPublicLocks.filter((l) => l.date === todayISO);
  const dateBlocks = allPublicBlocks.filter((b) => b.date === selectedDate);
  const dateLocks = allPublicLocks.filter((l) => l.date === selectedDate);
  const myActiveCount = userBookings.filter((b) =>
    isBookingActive(b, todayISO, nowHour),
  ).length;
  const activeCourts = courts.filter((c) => c.active);
  const rateLabel = formatRateRange(courts);

  return (
    <div
      className="min-h-screen bg-cream-50 text-forest-900"
      data-portal-leaving={portalLeaving ? 'true' : undefined}
    >
      {phase === 'lobby' && (
        <LobbyView
          courts={courts}
          courtsLoaded={courtsLoaded}
          todayBlocks={todayBlocks}
          todayLocks={todayLocks}
          myActiveCount={myActiveCount}
          onEnterBook={() => {
            navigatePortal('customer', () => {
              setCustomerTab('book');
            });
          }}
          onEnterSchedule={() => {
            navigatePortal('customer', () => {
              setCustomerTab('bookings');
            });
          }}
          onOpenVenueInfo={() => setVenueInfoOpen(true)}
          onOpenAdminLogin={() => {
            setAuthError(null);
            if (currentAdmin) {
              navigatePortal('admin', () => {
                setAdminViewPreference(true);
                setAdminTab('overview');
              });
            } else {
              navigatePortal('admin-login');
            }
          }}
        />
      )}

      {phase === 'admin-login' && (
        <AdminLoginView
          activeCourtsCount={courtsLoaded ? activeCourts.length : 2}
          todayBookingsCount={todayLocks.length}
          pendingCount={todayLocks.filter((l) => l.status === 'Verifying').length}
          authLoading={authLoading}
          errorMessage={authError}
          onLoginSubmit={handleAdminLogin}
          onBackToLobby={() => {
            navigatePortal('lobby');
          }}
        />
      )}

      {phase === 'customer' && (
        <CustomerView
          savedCustomer={savedCustomer}
          stampSummary={stampSummary}
          passingVoucher={passingVoucher}
          tab={customerTab}
          courts={courts}
          settings={settings}
          selectedDate={selectedDate}
          dateBlocks={dateBlocks}
          dateLocks={dateLocks}
          userBookings={userBookings}
          bookingsLoading={userBookingsLoading}
          refreshingSchedule={refreshingCustomer}
          lookupError={lookupError}
          pendingRegistration={pendingCustomerRegistration}
          registeringCustomer={registeringCustomer}
          selectedSlots={selectedSlots}
          onTabChange={setCustomerTab}
          onDateChange={(iso) => {
            setSelectedDate(iso);
            setSelectedSlots([]);
          }}
          onOpenCalendar={() => setCalendarOpen(true)}
          onToggleSlot={handleToggleSlot}
          onClearSlots={() => setSelectedSlots([])}
          onOpenCheckout={() => setCheckoutOpen(true)}
          onOpenVenueInfo={() => setVenueInfoOpen(true)}
          onOpenPromoPopup={() => setPromoModalOpen(true)}
          onPassVoucherToAdmin={handlePassVoucherToAdmin}
          onRefreshSchedule={handleRefreshCustomer}
          onBackToLobby={() => {
            navigatePortal('lobby');
          }}
          onLookupBookings={handleLookupBookings}
          onRegisterCustomer={handleRegisterCustomer}
          onDismissPendingRegistration={() => setPendingCustomerRegistration(null)}
          onLogoutCustomer={handleCustomerLogout}
          onOpenBookingPass={(booking) => setBookingPassBooking(booking)}
          onNotify={showToast}
        />
      )}

      {phase === 'admin' && currentAdmin && (
        <AdminView
          currentAdmin={currentAdmin}
          storageMode={storageMode}
          tab={adminTab}
          courts={courts}
          settings={settings}
          bookings={adminBookings}
          blockedSlots={allBlocks}
          admins={admins}
          customers={customers}
          promoClaims={promoClaims}
          busyId={busyBookingId}
          busyClaimId={busyClaimId}
          busyStampCustomerId={busyStampCustomerId}
          onTabChange={setAdminTab}
          onRefreshAdmin={handleRefreshAdmin}
          onOpenWalkIn={() => setWalkInOpen(true)}
          onInspectBooking={(b) => {
            setInspectorInitialEdit(false);
            setInspectedBooking(b);
          }}
          onEditBooking={(b) => {
            setInspectorInitialEdit(true);
            setInspectedBooking(b);
          }}
          onApproveBooking={handleApproveBooking}
          onRejectBooking={handleRejectBooking}
          onDecidePromoClaim={handleDecidePromoClaim}
          onAdjustCustomerStamps={handleAdjustCustomerStamps}
          onSaveSettings={async (next) => {
            try {
              const { settings: saved } = await saveSettingsApi(adminToken, next);
              setSettings(saved);
              lastServerVersionRef.current += 1;
              broadcastCourtsideSync();
              showToast('Payment accounts & QR codes updated.');
              return true;
            } catch (err) {
              handleAdminMutationError(err, 'Failed to save settings.');
              return false;
            }
          }}
          onUpdateCourt={async (court, patch) => {
            try {
              await updateCourtApi(adminToken, court.id, patch);
              await Promise.all([refreshAdminOverview(adminToken), refreshPublicVenue(selectedDate)]);
              broadcastCourtsideSync();
              showToast(`${court.name} updated.`);
            } catch (err) {
              handleAdminMutationError(err, 'Failed to update court.');
            }
          }}
          onAddCourt={async () => {
            try {
              const { court } = await addCourtApi(adminToken);
              await Promise.all([refreshAdminOverview(adminToken), refreshPublicVenue(selectedDate)]);
              broadcastCourtsideSync();
              showToast(`${court.name} added at ₱${court.rate}/hr.`);
            } catch (err) {
              handleAdminMutationError(err, 'Failed to add court.');
            }
          }}
          onRemoveCourt={async (courtId) => {
            try {
              await removeCourtApi(adminToken, courtId);
              setSelectedSlots((prev) => prev.filter((s) => s.courtId !== courtId));
              await Promise.all([refreshAdminOverview(adminToken), refreshPublicVenue(selectedDate)]);
              broadcastCourtsideSync();
              showToast('Court removed.');
            } catch (err) {
              handleAdminMutationError(err, 'Failed to remove court.');
            }
          }}
          onAddBlock={async (params) => {
            try {
              await addBlockApi(adminToken, params);
              await Promise.all([refreshAdminOverview(adminToken), refreshPublicVenue(selectedDate)]);
              broadcastCourtsideSync();
              showToast('Time slot blocked.');
            } catch (err) {
              handleAdminMutationError(err, 'Failed to block slot.');
            }
          }}
          onRemoveBlock={async (blockId) => {
            try {
              await removeBlockApi(adminToken, blockId);
              await Promise.all([refreshAdminOverview(adminToken), refreshPublicVenue(selectedDate)]);
              broadcastCourtsideSync();
              showToast('Block removed.');
            } catch (err) {
              handleAdminMutationError(err, 'Failed to remove block.');
            }
          }}
          onUpdateOwnCredentials={async (payload) => {
            try {
              const { admin } = await updateAdminCredentialsApi(adminToken, payload);
              setCurrentAdmin(admin);
              await refreshAdminOverview(adminToken);
              broadcastCourtsideSync();
              showToast('Your admin login details were updated.');
              return true;
            } catch (err) {
              handleAdminMutationError(err, 'Failed to update credentials.');
              return false;
            }
          }}
          onAddAdminAccount={async (payload) => {
            try {
              const { admin } = await addAdminApi(adminToken, payload);
              await refreshAdminOverview(adminToken);
              broadcastCourtsideSync();
              showToast(`Added admin ${admin.name} (@${admin.username}).`);
              return true;
            } catch (err) {
              handleAdminMutationError(err, 'Failed to add admin.');
              return false;
            }
          }}
          onRemoveAdminAccount={async (adminId) => {
            try {
              await removeAdminApi(adminToken, adminId);
              await refreshAdminOverview(adminToken);
              broadcastCourtsideSync();
              showToast('Admin removed.');
            } catch (err) {
              handleAdminMutationError(err, 'Failed to remove admin.');
            }
          }}
          onAddCustomer={async (payload) => {
            try {
              const { customer } = await addCustomerApi(adminToken, payload);
              await refreshAdminOverview(adminToken);
              showToast(`Saved customer ${customer.name}.`);
              return true;
            } catch (err) {
              handleAdminMutationError(err, 'Failed to add customer.');
              return false;
            }
          }}
          onRemoveCustomer={async (customerId) => {
            try {
              const { deletedBookingsCount = 0 } = await removeCustomerApi(adminToken, customerId);
              await Promise.all([
                refreshAdminOverview(adminToken),
                refreshPublicVenue(selectedDate),
              ]);
              broadcastCourtsideSync();
              showToast(
                deletedBookingsCount > 0
                  ? `Customer and ${deletedBookingsCount} booking${deletedBookingsCount === 1 ? '' : 's'} removed.`
                  : 'Customer removed from directory.',
              );
            } catch (err) {
              handleAdminMutationError(err, 'Failed to remove customer.');
            }
          }}
          onLockAndExit={() => {
            handleAdminLogout();
          }}
        />
      )}

      {/* Modals */}
      <CalendarModal
        open={calendarOpen}
        selectedDate={selectedDate}
        onSelectDate={(iso) => {
          setSelectedDate(iso);
          setSelectedSlots([]);
        }}
        onClose={() => setCalendarOpen(false)}
      />

      <CheckoutModal
        open={checkoutOpen}
        savedCustomer={savedCustomer}
        selectedDate={selectedDate}
        selectedSlots={selectedSlots}
        courts={courts}
        settings={settings}
        onSubmitBooking={handleSubmitBooking}
        onNotify={showToast}
        onClose={() => setCheckoutOpen(false)}
      />

      <VenueModal
        open={venueInfoOpen}
        rateLabel={rateLabel}
        courtCount={courtsLoaded ? activeCourts.length : 2}
        onClose={() => setVenueInfoOpen(false)}
      />

      <PromoVoucherModal
        open={promoModalOpen}
        customerName={savedCustomer?.name || ''}
        customerPhone={savedCustomer?.phone || ''}
        stampSummary={stampSummary}
        passing={passingVoucher}
        onPassToAdmin={handlePassVoucherToAdmin}
        onNotify={showToast}
        onClose={() => {
          if (stampSummary?.activeVoucherCode) {
            dismissedVoucherCodeRef.current = stampSummary.activeVoucherCode;
          }
          setPromoModalOpen(false);
        }}
      />

      <BookingPassModal
        booking={bookingPassBooking}
        onNotify={showToast}
        onClose={() => setBookingPassBooking(null)}
      />

      <InspectorModal
        booking={inspectedBooking}
        courts={courts}
        allBlocks={allBlocks}
        allBookings={adminBookings}
        initialEditMode={inspectorInitialEdit}
        receiptLoading={receiptLoading}
        receiptError={receiptError}
        onRetryReceipt={() => {
          if (inspectedBooking) {
            void loadBookingReceipt(inspectedBooking, adminToken);
          }
        }}
        busy={Boolean(inspectedBooking && busyBookingId === inspectedBooking.id)}
        onApprove={handleApproveBooking}
        onReject={handleRejectBooking}
        onUpdateBooking={handleUpdateBooking}
        onClose={() => {
          setInspectorInitialEdit(false);
          setInspectedBooking(null);
        }}
      />

      <WalkInModal
        open={walkInOpen}
        courts={courts}
        allBlocks={allBlocks}
        allBookings={adminBookings}
        onSaveWalkIn={async (params) => {
          if (!currentAdmin) return;
          try {
            const { booking } = await createWalkInApi(adminToken, {
              playerName: params.playerName,
              phone: params.phone,
              notes: params.notes,
              date: params.date,
              slots: params.slots,
              method: params.method,
            });
            await Promise.all([refreshAdminOverview(adminToken), refreshPublicVenue(selectedDate)]);
            broadcastCourtsideSync();
            showToast(
              `Walk-in ${booking.id} confirmed (${booking.slots.length} hr${booking.slots.length === 1 ? '' : 's'} · ₱${booking.total}) for ${params.playerName}.`,
            );
          } catch (err) {
            if (err instanceof ApiError && err.status === 401) {
              handleAdminSessionExpired(err.message || 'Admin session expired.');
              return;
            }
            throw err;
          }
        }}
        onClose={() => setWalkInOpen(false)}
      />

      <Toast message={toastMsg} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <JRCCApp />
    </ErrorBoundary>
  );
}
