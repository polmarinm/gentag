/** A ring that fills up. */
export default function Ring({ value, className = "size-24", color = "var(--accent)", width = 10, children }: {
  value: number; className?: string; color?: string; width?: number; children?: React.ReactNode;
}) {
  const r = 50 - width / 2;
  const around = 2 * Math.PI * r;
  const share = Math.min(1, Math.max(0, value || 0));
  return (
    <div className={`relative flex flex-col items-center justify-center ${className}`}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--border)" strokeWidth={width} />
        {share > 0 && (
          <circle cx="50" cy="50" r={r} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round"
            strokeDasharray={`${share * around} ${around}`} className="transition-[stroke-dasharray] duration-700" />
        )}
      </svg>
      <div className="relative flex flex-col items-center leading-tight">{children}</div>
    </div>
  );
}
