import { ArrowLeft, Check, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { CourtsideFullLogo } from './BrandMark';

interface AdminLoginViewProps {
  activeCourtsCount: number;
  todayBookingsCount: number;
  pendingCount: number;
  authLoading: boolean;
  errorMessage: string | null;
  onLoginSubmit: (identifier: string, password: string) => Promise<void>;
  onBackToLobby: () => void;
}

export function AdminLoginView({
  activeCourtsCount,
  todayBookingsCount,
  pendingCount,
  authLoading,
  errorMessage,
  onLoginSubmit,
  onBackToLobby,
}: AdminLoginViewProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await onLoginSubmit(identifier.trim(), password);
  };

  return (
    <section
      id="phase-admin-login"
      className="min-h-screen desktop-fit-screen flex flex-col lg:grid lg:grid-cols-12 bg-cream-50"
    >
      {/* LEFT HALF: Athletic Navy Showcase (Compact on phones so sign-in sits above the fold) */}
      <div className="lg:col-span-6 bg-forest-900 text-cream-50 relative overflow-hidden flex flex-col p-3 sm:p-8 lg:p-10 xl:p-14 lg:overflow-y-auto">
        <div className="absolute inset-0 court-lines-bg opacity-20 pointer-events-none" />
        <div className="hidden lg:block absolute -bottom-24 -right-24 w-72 h-72 rounded-full border-[28px] border-cream-200/5 pointer-events-none" />

        <div className="relative z-10 w-full max-w-xl mx-auto flex-1 flex flex-col justify-between animate-portal-content">
          <div className="flex items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <CourtsideFullLogo className="h-7 sm:h-11 lg:h-12 w-auto shrink-0" alt="The Courtside" />
              <div className="border-l border-cream-200/25 pl-2 sm:pl-3 min-w-0">
                <p className="text-[9.5px] sm:text-[11px] uppercase tracking-[0.14em] sm:tracking-[0.2em] text-cream-200/85 font-semibold leading-tight truncate">
                  Admin Portal
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onBackToLobby}
              className="h-8 sm:h-10 px-2.5 sm:px-3.5 rounded-full bg-white/10 hover:bg-white/15 text-[11px] sm:text-xs font-bold text-cream-100 transition cursor-pointer inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Lobby</span>
            </button>
          </div>

          <div className="hidden lg:block my-8 space-y-5 max-w-lg">
            <h2 className="font-display font-extrabold text-[2.5rem] xl:text-[2.85rem] leading-[1.08] text-cream-50">
              Manage Your <span className="text-sky-300">Pickleball Facility</span> with Confidence.
            </h2>
            <p className="text-sm xl:text-[15px] text-cream-100/75 leading-relaxed">
              Review live booking requests, inspect GCash &amp; MariBank receipts, track daily court performance,
              and adjust rates from one focused dashboard.
            </p>

            <div className="grid grid-cols-3 gap-3.5 pt-1">
              <div className="bg-white/10 border border-white/10 rounded-2xl p-4 backdrop-blur-sm">
                <p className="font-display font-extrabold text-2xl text-cream-50 tabular-nums">
                  {activeCourtsCount}
                </p>
                <p className="text-[11px] text-cream-200/80 font-medium mt-0.5">Active Courts</p>
              </div>
              <div className="bg-forest-700/60 border border-sky-400/25 rounded-2xl p-4 backdrop-blur-sm">
                <p className="font-display font-extrabold text-2xl text-sky-300 tabular-nums">
                  {todayBookingsCount}
                </p>
                <p className="text-[11px] text-cream-200/80 font-medium mt-0.5">Locked Today</p>
              </div>
              <div className="bg-white/10 border border-tangerine-400/30 rounded-2xl p-4 backdrop-blur-sm">
                <p className="font-display font-extrabold text-2xl text-tangerine-400 tabular-nums">
                  {pendingCount}
                </p>
                <p className="text-[11px] text-cream-200/80 font-medium mt-0.5">Need Approval</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 pt-2 text-xs text-cream-100/85 font-medium">
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-lime-400 shrink-0" />
                <span>Instant Receipt Review</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-lime-400 shrink-0" />
                <span>Day / Week / Month Graph</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-lime-400 shrink-0" />
                <span>Court Rates &amp; Slot Blocker</span>
              </div>
              <div className="flex items-center gap-2">
                <Check className="w-4 h-4 text-lime-400 shrink-0" />
                <span>Admin &amp; Customer Directory</span>
              </div>
            </div>
          </div>

          <div className="flex lg:hidden flex-wrap items-center gap-x-2.5 gap-y-1 mt-2 pt-2 border-t border-white/10 text-[10.5px] sm:text-xs text-cream-100/85 font-semibold tabular-nums">
            <span>{activeCourtsCount} Courts</span>
            <span aria-hidden="true">·</span>
            <span>{todayBookingsCount} Today</span>
            <span aria-hidden="true">·</span>
            <span className="text-tangerine-400">{pendingCount} Pending</span>
          </div>

          <div className="hidden lg:block text-[11px] text-cream-200/60">
            Secure session stays signed in on refresh · Click Lock &amp; Exit anytime to sign out.
          </div>
        </div>
      </div>

      {/* RIGHT HALF: Email/Username + Password Sign-In Card */}
      <div className="lg:col-span-6 bg-cream-100 flex items-center justify-center p-3 sm:p-8 lg:p-10 xl:p-14 flex-1 lg:overflow-y-auto">
        <div className="w-full max-w-md glass-white rounded-2xl sm:rounded-3xl p-4 sm:p-8 shadow-soft space-y-4 sm:space-y-6 animate-portal-depth-stagger">
          <div className="text-center space-y-1 sm:space-y-1.5">
            <span className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full bg-forest-100 text-forest-800 text-[10px] sm:text-[11px] font-bold">
              <Lock className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              <span>Owner Authentication</span>
            </span>
            <h3 className="font-display font-extrabold text-lg sm:text-3xl text-forest-950 pt-0.5 sm:pt-1">
              Welcome Back
            </h3>
            <p className="text-[11px] sm:text-xs text-forest-800/70">
              Sign in with your admin email or username to manage The Courtside.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-3 sm:space-y-4">
            <div>
              <label
                htmlFor="admin-login-id"
                className="block text-[10.5px] sm:text-[11px] font-extrabold uppercase tracking-wider text-forest-900/75 mb-1 sm:mb-1.5"
              >
                Email Address or Username
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-forest-800/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="admin-login-id"
                  type="text"
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Enter username or email"
                  className="tap-target w-full bg-cream-50/70 border border-forest-800/15 rounded-xl pl-10 pr-4 py-2.5 sm:py-3 text-base sm:text-sm font-medium text-forest-950 placeholder:text-forest-800/40 focus:outline-none focus:border-forest-800 focus:bg-white transition"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-login-pw"
                className="block text-[10.5px] sm:text-[11px] font-extrabold uppercase tracking-wider text-forest-900/75 mb-1 sm:mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-forest-800/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="admin-login-pw"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="tap-target w-full bg-cream-50/70 border border-forest-800/15 rounded-xl pl-10 pr-11 py-2.5 sm:py-3 text-base sm:text-sm font-medium text-forest-950 placeholder:text-forest-800/40 focus:outline-none focus:border-forest-800 focus:bg-white transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-forest-800/50 hover:text-forest-900 cursor-pointer"
                  aria-label="Toggle password visibility"
                >
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {errorMessage && (
              <p className="text-xs font-bold text-clay-600 bg-clay-100 px-3 py-2 rounded-xl text-center">
                {errorMessage}
              </p>
            )}

            <button
              type="submit"
              disabled={authLoading}
              className="tap-target w-full py-2.5 sm:py-3.5 rounded-xl bg-forest-800 hover:bg-forest-900 disabled:opacity-60 text-cream-50 font-extrabold text-xs sm:text-sm shadow-card transition cursor-pointer"
            >
              {authLoading ? 'Signing in...' : 'Sign In to Admin Dashboard'}
            </button>
          </form>

          <div className="pt-2 border-t border-forest-800/10 text-center space-y-1">
            <p className="text-[11px] text-forest-800/65">
              Default credentials can be changed in <strong>Setup</strong> or via{' '}
              <span className="font-mono">ADMIN_EMAIL</span> /{' '}
              <span className="font-mono">ADMIN_PASSWORD</span> environment secrets.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
