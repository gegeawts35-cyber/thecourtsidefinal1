import { ArrowRight, Info, Lock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CourtsideFullLogo } from './BrandMark';
import {
  type BlockedSlot,
  type Court,
  DEFAULT_COURTS,
  HOURS,
  type SlotAvailability,
} from '../types';
import { formatDisplayDate, formatRateRange, formatShortHour, getTodayISO } from '../lib/validation';

interface LobbyViewProps {
  courts: Court[];
  courtsLoaded: boolean;
  todayBlocks: BlockedSlot[];
  todayLocks: SlotAvailability[];
  myActiveCount: number;
  onEnterBook: () => void;
  onEnterSchedule: () => void;
  onOpenVenueInfo: () => void;
  onOpenAdminLogin: () => void;
}

export function LobbyView({
  courts,
  courtsLoaded,
  todayBlocks,
  todayLocks,
  myActiveCount,
  onEnterBook,
  onEnterSchedule,
  onOpenVenueInfo,
  onOpenAdminLogin,
}: LobbyViewProps) {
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
  const displayCourts = courts.length > 0 ? courts : courtsLoaded ? DEFAULT_COURTS : [];
  const activeCourts = displayCourts.filter((c) => c.active);
  const rateRange = formatRateRange(displayCourts);

  const remainingPool = HOURS.filter((h) => h >= nowHour);
  const maxRemaining = Math.max(1, remainingPool.length);

  const isSlotOpen = (court: Court, hour: number): boolean => {
    if (!court.active) return false;
    if (todayBlocks.some((b) => b.courtId === court.id && b.hour === hour)) return false;
    if (todayLocks.some((l) => l.courtId === court.id && l.hour === hour)) return false;
    return true;
  };

  return (
    <section
      id="phase-lobby"
      className="min-h-screen desktop-fit-screen flex flex-col bg-cream-200"
    >
      {/* Midnight Court Navy Header Bar */}
      <header className="bg-forest-800 text-cream-50 border-b border-forest-900 shrink-0 sticky top-0 z-40">
        <div className="desktop-16-9-rail px-3 sm:px-8 h-13 sm:h-15 flex items-center justify-between gap-2 sm:gap-4 animate-portal-header">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="flex items-center gap-1.5 sm:gap-3 min-w-0 cursor-pointer text-left"
            aria-label="The Courtside home"
          >
            <CourtsideFullLogo className="h-6.5 sm:h-10 w-auto shrink-0" alt="The Courtside" />
            <span className="inline text-[11.5px] sm:text-[13px] uppercase tracking-[0.08em] sm:tracking-[0.22em] text-cream-200/90 font-semibold border-l border-cream-200/30 pl-1.5 sm:pl-3 truncate">
              THE COURTSIDE
            </span>
          </button>

          <div className="flex items-center ml-auto shrink-0">
            <nav className="hidden md:flex items-center gap-7 lg:gap-9 text-sm font-display font-medium text-cream-50/90">
              <button
                type="button"
                onClick={onEnterBook}
                className="hover:text-cream-200 transition cursor-pointer whitespace-nowrap"
              >
                Courts &amp; Rates
              </button>
              <button
                type="button"
                onClick={onEnterSchedule}
                className="hover:text-cream-200 transition flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <span>My Schedule</span>
                {myActiveCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-tangerine-500 text-white font-sans text-[10px] font-extrabold tabular-nums shadow-sm">
                    {myActiveCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={onOpenVenueInfo}
                className="hover:text-cream-200 transition cursor-pointer whitespace-nowrap"
              >
                Club Info
              </button>
            </nav>

            <div className="flex md:hidden items-center gap-1">
              <button
                type="button"
                onClick={onEnterSchedule}
                className="h-9 px-2.5 rounded-xl text-xs font-semibold text-cream-100 hover:bg-forest-700/70 transition cursor-pointer flex items-center gap-1 whitespace-nowrap"
              >
                <span>Schedule</span>
                {myActiveCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-tangerine-500 text-white text-[9.5px] font-extrabold tabular-nums">
                    {myActiveCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={onOpenVenueInfo}
                className="w-9 h-9 flex items-center justify-center rounded-xl text-cream-100/85 hover:bg-forest-700/70 transition cursor-pointer shrink-0"
                aria-label="Club Info"
              >
                <Info className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Crisp Ice White Hero Canvas */}
      <div className="flex-1 min-h-0 relative overflow-hidden flex items-center bg-gradient-to-br from-cream-50/75 via-cream-100/40 to-cream-200/75">
        <div className="absolute inset-0 court-lines-bg opacity-65 pointer-events-none" />

        <div className="relative z-10 desktop-16-9-rail w-full px-3 sm:px-8 py-3 sm:py-7 lg:py-4 grid md:grid-cols-12 gap-4 md:gap-8 lg:gap-10 items-center">
          {/* LEFT: Bold Heritage Headline, BOOK NOW CTA & 3 Snapshot Cards */}
          <div className="md:col-span-6 space-y-3 lg:space-y-4 animate-portal-content">
            <div className="inline-flex items-center gap-2 text-forest-900/80 text-[11px] sm:text-xs font-bold tracking-[0.06em] uppercase max-w-full">
              <span className="w-5 h-[2px] rounded-full bg-tangerine-500 shrink-0" aria-hidden="true" />
              <span className="leading-tight">Daily 5am–8am &amp; 4pm–12am</span>
            </div>

            <h1 className="font-display font-extrabold text-[1.95rem] sm:text-[2.65rem] md:text-[2.7rem] lg:text-[3.2rem] xl:text-[3.65rem] leading-[1.02] tracking-[-0.025em] text-forest-950">
              Premium
              <br />
              pickleball
              <br />
              courtside<span className="text-tangerine-500">.</span>
            </h1>

            <p className="text-forest-900/75 text-[13px] sm:text-[14.5px] lg:text-[15.5px] max-w-lg leading-relaxed font-medium">
              Relax, recharge, and play at{' '}
              <strong className="text-forest-950 font-bold">The Courtside</strong> in{' '}
              <strong className="text-forest-950 font-bold">Maasim, Sarangani Province</strong>.
              Quick, hassle-free booking for laid-back recreational pickleball.
            </p>

            <div className="flex items-center pt-0.5">
              <button
                type="button"
                onClick={onEnterBook}
                className="min-h-[44px] sm:min-h-[48px] w-full sm:w-auto px-5 sm:px-8 py-2.5 sm:py-3.5 rounded-xl sm:rounded-2xl bg-tangerine-500 hover:bg-tangerine-600 text-white font-extrabold text-sm sm:text-base tracking-wide shadow-tangerine hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200 flex items-center justify-center gap-2 sm:gap-3 cursor-pointer group"
              >
                <span>BOOK NOW</span>
                <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5 text-white/95 group-hover:translate-x-1 transition-transform duration-200" />
              </button>
            </div>

            {/* Compact 3-Card Snapshot Strip (phone-safe sizing so Payment never wraps awkwardly) */}
            <div className="grid grid-cols-3 gap-2 sm:gap-3 pt-1 max-w-lg">
              <div className="glass-card rounded-xl sm:rounded-2xl p-2.5 sm:p-3.5 lg:p-4 flex flex-col justify-center min-w-0">
                <p className="font-display font-extrabold text-lg sm:text-2xl text-forest-950 leading-none tabular-nums">
                  {activeCourts.length}
                </p>
                <p className="text-[10.5px] sm:text-[11px] font-semibold text-forest-800/65 mt-1.5 leading-tight truncate">
                  <span className="sm:hidden">Courts</span>
                  <span className="hidden sm:inline">Outdoor Courts</span>
                </p>
              </div>
              <div className="glass-card rounded-xl sm:rounded-2xl p-2.5 sm:p-3.5 lg:p-4 flex flex-col justify-center min-w-0">
                <p
                  className={`font-display font-extrabold text-forest-950 leading-none tabular-nums truncate ${
                    rateRange.includes('–')
                      ? 'text-[13px] sm:text-base lg:text-lg xl:text-xl whitespace-nowrap'
                      : 'text-lg sm:text-2xl'
                  }`}
                >
                  {rateRange}
                </p>
                <p className="text-[10.5px] sm:text-[11px] font-semibold text-forest-800/65 mt-1.5 leading-tight truncate">
                  Rate / Hour
                </p>
              </div>
              <div className="glass-card rounded-xl sm:rounded-2xl p-2.5 sm:p-3.5 lg:p-4 flex flex-col justify-center min-w-0">
                <p className="font-display font-bold text-[11px] sm:text-[12.5px] lg:text-[13px] text-forest-950 leading-tight truncate">
                  <span className="sm:hidden">Payment</span>
                  <span className="hidden sm:inline">Payment Method</span>
                </p>
                <p className="text-[10.5px] sm:text-xs font-extrabold text-sage-600 mt-1.5 leading-tight truncate">
                  GCash &amp; MariBank
                </p>
              </div>
            </div>
          </div>

          {/* RIGHT: Static Paddle Backdrop + Read-Only Live Court Status Chart */}
          <div className="md:col-span-6 relative flex items-center justify-center py-1 md:py-0 md:min-h-[330px] lg:min-h-[380px] animate-portal-depth-stagger">
            {/* Oversized Static Low-Opacity Paddle Backdrop */}
            <svg
              className="hidden sm:block absolute inset-0 m-auto h-[340px] md:h-[420px] lg:h-[470px] xl:h-[510px] w-auto opacity-[0.14] transform rotate-[18deg] pointer-events-none select-none"
              viewBox="0 0 280 380"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <rect x="42" y="16" width="196" height="236" rx="54" fill="#F4F8FC" stroke="#041E42" strokeWidth="5" />
              <rect x="52" y="26" width="176" height="216" rx="46" fill="#0B4684" />
              <text
                x="140"
                y="146"
                textAnchor="middle"
                fontFamily="Fraunces, Georgia, serif"
                fontWeight="800"
                fontSize="94"
                fill="#041E42"
                opacity="0.7"
              >
                TC
              </text>
              <text
                x="140"
                y="212"
                textAnchor="middle"
                fontFamily="Fraunces, Georgia, serif"
                fontStyle="italic"
                fontWeight="700"
                fontSize="18"
                letterSpacing="1.5"
                fill="#F4F8FC"
              >
                COURTSIDE
              </text>
              <line x1="108" y1="220" x2="172" y2="220" stroke="#A3E635" strokeWidth="2.5" strokeLinecap="round" />
              <path d="M116 250 L164 250 L156 268 L124 268 Z" fill="#041E42" />
              <rect x="122" y="266" width="36" height="96" rx="10" fill="#072B5C" stroke="#041E42" strokeWidth="4" />
              <line x1="124" y1="286" x2="156" y2="294" stroke="#38BDF8" strokeWidth="3" />
              <line x1="124" y1="306" x2="156" y2="314" stroke="#38BDF8" strokeWidth="3" />
              <line x1="124" y1="326" x2="156" y2="334" stroke="#38BDF8" strokeWidth="3" />
              <line x1="124" y1="346" x2="156" y2="354" stroke="#38BDF8" strokeWidth="3" />
              <rect x="118" y="356" width="44" height="12" rx="4" fill="#041E42" />
            </svg>

            {/* Foreground: Sole Read-Only Chart for Available Courts (Non-Clickable) */}
            <div className="relative z-10 w-full max-w-lg lg:max-w-[540px] space-y-2 sm:space-y-3">
              <div className="flex items-end justify-between gap-2 px-0.5">
                <div className="min-w-0">
                  <p className="text-[10.5px] sm:text-[11px] font-extrabold uppercase tracking-[0.14em] text-forest-800/65">
                    Live Court Status
                  </p>
                  <h2 className="font-display font-extrabold text-lg sm:text-2xl tracking-[-0.02em] text-forest-950 leading-tight mt-0.5">
                    Hours Available Today
                  </h2>
                </div>
                <span className="text-[10.5px] sm:text-[11px] font-bold text-forest-950 glass-white px-2.5 sm:px-3 py-1 rounded-full shrink-0">
                  {formatDisplayDate(today)}
                </span>
              </div>

              {/* Sole Chart Grid: compact stacked cards on phones; strictly non-interactive cards */}
              <div
                aria-label="Live court availability chart"
                className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3.5 lg:max-h-[380px] lg:overflow-y-auto lg:pr-0.5"
              >
                {!courtsLoaded && courts.length === 0 ? (
                  <>
                    <div className="glass-card rounded-2xl sm:rounded-3xl p-3 sm:p-3.5 h-36 sm:h-44 animate-pulse" />
                    <div className="glass-card rounded-2xl sm:rounded-3xl p-3 sm:p-3.5 h-36 sm:h-44 animate-pulse" />
                  </>
                ) : (
                  displayCourts.map((court) => {
                    const openHours = court.active
                      ? remainingPool.filter((h) => isSlotOpen(court, h))
                      : [];
                    const hrsLeft = openHours.length;
                    const nextHourText = !court.active
                      ? 'Maintenance'
                      : remainingPool.length === 0
                        ? 'Opens 5 AM'
                        : hrsLeft > 0
                          ? `Next: ${formatShortHour(openHours[0])}`
                          : 'Fully booked';
                    const pct =
                      court.active && remainingPool.length > 0
                        ? Math.round((hrsLeft / maxRemaining) * 100)
                        : 0;
                    const statusLabel = !court.active
                      ? 'Closed'
                      : remainingPool.length === 0
                        ? 'Ended'
                        : hrsLeft > 0
                          ? 'Ready'
                          : 'Full';
                    const statusStyle =
                      !court.active || hrsLeft === 0
                        ? 'text-clay-600'
                        : 'text-sage-600';

                    return (
                      <div
                        key={court.id}
                        className="glass-card rounded-2xl sm:rounded-3xl p-3 sm:p-3.5 shadow-card text-left flex flex-col justify-between gap-2 sm:gap-2.5 select-none"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display font-bold text-[15px] sm:text-base text-forest-950 truncate">
                            {court.name}
                          </span>
                          <span className={`text-[11px] font-extrabold shrink-0 ${statusStyle}`}>
                            {statusLabel}
                          </span>
                        </div>

                        {/* Stylized Pickleball Court Diagram (Static Read-Only Visual) */}
                        <div className="relative rounded-xl sm:rounded-2xl bg-forest-800 p-2 sm:p-2.5 border border-forest-900 overflow-hidden shadow-inner">
                          <svg
                            className="w-full h-14 sm:h-16 lg:h-[74px] text-cream-100/90"
                            viewBox="0 0 180 86"
                            fill="none"
                            xmlns="http://www.w3.org/2000/svg"
                            aria-hidden="true"
                          >
                            <rect
                              x="6"
                              y="6"
                              width="168"
                              height="74"
                              rx="4"
                              stroke="currentColor"
                              strokeWidth="2"
                              fill="#0B4684"
                              fillOpacity="0.88"
                            />
                            <rect x="62" y="6" width="56" height="74" fill="#38BDF8" fillOpacity="0.20" />
                            <line x1="62" y1="6" x2="62" y2="80" stroke="currentColor" strokeWidth="1.8" />
                            <line x1="118" y1="6" x2="118" y2="80" stroke="currentColor" strokeWidth="1.8" />
                            <line x1="6" y1="43" x2="62" y2="43" stroke="currentColor" strokeWidth="1.6" />
                            <line x1="118" y1="43" x2="174" y2="43" stroke="currentColor" strokeWidth="1.6" />
                            <line
                              x1="90"
                              y1="2"
                              x2="90"
                              y2="84"
                              stroke="#A3E635"
                              strokeWidth="2.4"
                              strokeDasharray="4 3"
                            />
                          </svg>
                          <span className="absolute bottom-1 right-1.5 px-1.5 py-0.5 rounded-md bg-forest-950/75 text-[9.5px] sm:text-[10px] font-bold text-cream-100 leading-none tabular-nums">
                            ₱{court.rate}/hr
                          </span>
                        </div>

                        {/* Hours Left Availability Bar */}
                        <div className="space-y-1.5">
                          <div className="flex items-baseline justify-between gap-2">
                            <div className="flex items-baseline gap-1.5">
                              <span
                                className={`font-display font-extrabold text-xl sm:text-2xl leading-none tabular-nums ${
                                  hrsLeft > 0 ? 'text-forest-950' : 'text-clay-600'
                                }`}
                              >
                                {hrsLeft}
                              </span>
                              <span className="text-[11px] sm:text-xs font-bold text-forest-800/75">
                                {hrsLeft === 1 ? 'hr left' : 'hrs left'}
                              </span>
                            </div>
                            <span
                              className={`text-[11px] font-bold truncate ${
                                hrsLeft > 0 ? 'text-forest-800' : 'text-forest-800/60'
                              }`}
                            >
                              {nextHourText}
                            </span>
                          </div>
                          <div
                            className="w-full h-1.5 sm:h-2 rounded-full bg-cream-200/90 overflow-hidden"
                            role="progressbar"
                            aria-valuenow={pct}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label={`${court.name} availability today`}
                          >
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                hrsLeft > 0 ? 'bg-forest-800' : 'bg-clay-500/50'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Minimal Footer Bar with Location, Contact & Bottom-Right Admin Login */}
      <footer className="border-t border-forest-800/10 bg-cream-200/80 pt-2.5 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:py-3 px-3 sm:px-8 shrink-0 animate-portal-footer">
        <div className="desktop-16-9-rail flex items-center justify-between gap-2.5 sm:gap-4 text-[11px] sm:text-xs text-forest-900/70 font-medium">
          <div className="min-w-0 flex flex-col md:flex-row md:items-center gap-0.5 md:gap-2.5">
            <span className="font-semibold text-forest-950/85 truncate">
              The Courtside Pickleball Arena
            </span>
            <span className="hidden md:inline text-forest-800/30" aria-hidden="true">
              ·
            </span>
            <div className="flex flex-wrap items-center gap-x-1.5 sm:gap-x-2 gap-y-0.5 text-[10.5px] sm:text-[11.5px] text-forest-900/70 leading-snug">
              <span className="min-w-0">Diversion Rd. Prk 6, Colon, Maasim, Sar. Prov.</span>
              <span className="text-forest-800/30" aria-hidden="true">
                ·
              </span>
              <a
                href="tel:+639952663262"
                className="font-semibold text-forest-900/85 hover:text-tangerine-600 transition whitespace-nowrap tabular-nums"
              >
                +639952663262
              </a>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenAdminLogin}
            className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 min-h-[36px] rounded-full bg-forest-800 hover:bg-forest-900 text-cream-50 text-[11.5px] sm:text-xs font-bold shadow-sm transition cursor-pointer shrink-0"
            title="Owner Admin Login"
            aria-label="Owner Admin Login"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>Admin</span>
          </button>
        </div>
      </footer>
    </section>
  );
}
