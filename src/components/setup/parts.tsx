import { Check, type LucideIcon } from "lucide-react";

/** How much: some bars lit out of four. */
export function Bars({ n }: { n: number }) {
  return (
    <span aria-hidden className="flex h-8 w-9 shrink-0 items-end gap-1">
      {[1, 2, 3, 4].map((i) => <span key={i} className={`flex-1 rounded-sm ${i <= n ? "bg-accent" : "bg-border"}`} style={{ height: `${25 * i}%` }} />)}
    </span>
  );
}

/** One question per screen, and one tap to answer it. */
export function Question({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <>
      <h1 className="text-center text-2xl font-black">{title}</h1>
      {children}
    </>
  );
}

export function Choice({ icon: Icon, bars, flag, color = "text-accent", label, hint, on, lang, onClick }: {
  icon?: LucideIcon;
  bars?: number;
  flag?: string;
  color?: string;
  label: string;
  hint?: React.ReactNode;
  on?: boolean;
  lang?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className={`btn min-h-16 w-full justify-start gap-4 py-2 text-start text-lg ${on ? "border-accent bg-accent-soft" : ""}`}>
      {Icon && <Icon className={`size-8 shrink-0 ${color}`} strokeWidth={2.4} />}
      {bars !== undefined && <Bars n={bars} />}
      {flag && <span aria-hidden className="text-3xl leading-none">{flag}</span>}
      <span className="min-w-0 flex-1 leading-tight">
        <span lang={lang} className="block">{label}</span>
        {hint && <span className="flex items-center gap-1 text-sm font-bold text-muted">{hint}</span>}
      </span>
      {on && <Check className="size-6 text-accent" strokeWidth={3.5} />}
    </button>
  );
}
