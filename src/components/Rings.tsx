"use client";

import { Check, CircleCheckBig, Clock, Shapes, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { Sheet } from "@/components/ui";
import { isFull, type DayRing, type RingKind } from "@/lib/game";
import { useT, type Key } from "@/lib/i18n";

const LOOK: Record<RingKind, { icon: LucideIcon; color: string; label: Key }> = {
  minutes: { icon: Clock, color: "var(--produce)", label: "ring.minutes" },
  answers: { icon: CircleCheckBig, color: "var(--accent)", label: "ring.answers" },
  kinds: { icon: Shapes, color: "var(--listen)", label: "ring.kinds" },
};
const WIDTH = 12;
const GAP = 2;
const radius = (i: number) => 50 - WIDTH / 2 - i * (WIDTH + GAP);

/** The day in three rings, one inside the other. `icons` where there is room for them. */
export function Rings({ rings, icons = false, className = "size-12" }: { rings: DayRing[]; icons?: boolean; className?: string }) {
  return (
    <span className={`relative block shrink-0 ${className}`} aria-hidden>
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
        {rings.map(({ kind, have, goal }, i) => {
          const r = radius(i);
          const around = 2 * Math.PI * r;
          const share = Math.min(1, have / goal);
          return (
            <g key={kind} fill="none" stroke={LOOK[kind].color} strokeWidth={WIDTH}>
              <circle cx="50" cy="50" r={r} opacity="0.2" />
              {share > 0 && <circle cx="50" cy="50" r={r} strokeLinecap="round" strokeDasharray={`${share * around} ${around}`} className="transition-[stroke-dasharray] duration-1000" />}
            </g>
          );
        })}
      </svg>
      {icons && rings.map(({ kind, have }, i) => {
        const { icon: Icon, color } = LOOK[kind];
        return <Icon key={kind} strokeWidth={3} className="absolute left-1/2 size-[8%] -translate-1/2" style={{ top: `${50 - radius(i)}%`, color: have ? "var(--surface)" : color }} />;
      })}
    </span>
  );
}

/** What each ring counts, and how far it is. */
export function RingsLegend({ rings }: { rings: DayRing[] }) {
  const t = useT();
  return (
    <ul className="grid w-full grid-cols-3 gap-2 text-center">
      {rings.map((r) => {
        const { icon: Icon, color, label } = LOOK[r.kind];
        return (
          <li key={r.kind} className="flex flex-col items-center leading-tight">
            <span style={{ color }}>{isFull(r) ? <Check className="size-6" strokeWidth={4} /> : <Icon className="size-6" strokeWidth={2.6} />}</span>
            <span className="text-xl font-black tabular-nums">{r.have}<span className="text-muted">/{r.goal}</span></span>
            <span className="text-sm font-bold text-muted">{t(label)}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Small, and it explains itself when you tap it. */
export function TodayRings({ rings }: { rings: DayRing[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const said = rings.map((r) => `${r.have}/${r.goal} ${t(LOOK[r.kind].label)}`).join(", ");
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`${t("nav.today")}: ${said}`}><Rings rings={rings} /></button>
      {open && (
        <Sheet onClose={() => setOpen(false)}>
          <div className="flex flex-col items-center gap-6 pb-2">
            <h2 className="h1">{t("nav.today")}</h2>
            <Rings rings={rings} icons className="size-56" />
            <RingsLegend rings={rings} />
          </div>
        </Sheet>
      )}
    </>
  );
}
