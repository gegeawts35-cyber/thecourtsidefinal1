interface ToastProps {
  message: string | null;
}

export function Toast({ message }: ToastProps) {
  if (!message) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed top-[3.75rem] sm:top-[4.5rem] inset-x-3 sm:inset-x-auto sm:right-6 max-w-[calc(100vw-1.5rem)] sm:max-w-sm z-50 bg-forest-900 text-cream-50 border border-sky-400/25 px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-2xl shadow-float text-xs font-bold flex items-center gap-2.5 animate-fade-in"
    >
      <span className="w-2 h-2 rounded-full bg-lime-400 shrink-0" />
      <span className="leading-snug break-words min-w-0">{message}</span>
    </div>
  );
}
