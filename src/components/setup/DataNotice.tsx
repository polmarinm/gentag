"use client";

import { ChartNoAxesColumnIncreasing, HeartHandshake, ShieldCheck, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useT, type Key } from "@/lib/i18n";

const POINTS: { icon: LucideIcon; color: string; text: Key }[] = [
  { icon: ChartNoAxesColumnIncreasing, color: "text-listen", text: "data.what" },
  { icon: HeartHandshake, color: "text-produce", text: "data.why" },
  { icon: ShieldCheck, color: "text-accent", text: "data.never" },
];

/** What is recorded, what for, and what never is. Saying no changes nothing else. */
export default function DataNotice({ busy, onAnswer }: { busy: boolean; onAnswer: (yes: boolean) => void }) {
  const t = useT();
  return (
    <>
      <div className="flex flex-1 flex-col justify-center gap-6">
        <h1 className="text-center text-2xl font-black">{t("data.title")}</h1>
        <ul className="space-y-3">
          {POINTS.map(({ icon: Icon, color, text }) => (
            <li key={text} className="panel flex items-center gap-4"><Icon className={`size-9 shrink-0 ${color}`} strokeWidth={2.3} /> <span className="font-bold leading-snug">{t(text)}</span></li>
          ))}
        </ul>
        <Link href="/privacy" className="text-center text-sm font-bold text-muted underline">{t("data.more")}</Link>
      </div>
      <div className="space-y-2">
        <button className="btn btn-primary btn-big" disabled={busy} onClick={() => onAnswer(true)}>{t(busy ? "busy.saving" : "data.yes")}</button>
        <button className="btn btn-ghost btn-big" disabled={busy} onClick={() => onAnswer(false)}>{t("data.no")}</button>
      </div>
    </>
  );
}
