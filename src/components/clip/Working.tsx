"use client";

import { Check, Ear, Save, Scissors } from "lucide-react";
import Cactus from "@/components/Cactus";
import type { Stage } from "@/lib/clip";
import { useT } from "@/lib/i18n";

const STAGES = [
  { at: "cutting", icon: Scissors, label: "clip.cutting" },
  { at: "listening", icon: Ear, label: "clip.listening" },
  { at: "saving", icon: Save, label: "clip.saving" },
] as const;

/** What Gentag is doing with your clip, one thing after the other. */
export default function Working({ stage }: { stage: Stage }) {
  const t = useT();
  const now = STAGES.findIndex((s) => s.at === stage.at);
  return (
    <div role="status" className="flex flex-1 flex-col items-center justify-center gap-8 pb-10">
      <Cactus className="size-32 animate-bob" />
      <ol className="w-full max-w-xs space-y-5">
        {STAGES.map(({ at, icon: Icon, label }, i) => (
          <li key={at} aria-current={i === now ? "step" : undefined} className={`flex items-center gap-3 text-lg font-extrabold ${i > now ? "opacity-40" : ""}`}>
            <span className={`flex size-11 shrink-0 items-center justify-center rounded-full ${i <= now ? "bg-accent text-on-accent" : "bg-border"}`}>
              {i < now ? <Check className="size-6" strokeWidth={4} /> : <Icon className={`size-6 ${i === now ? "animate-pulse" : ""}`} />}
            </span>
            <span className="flex-1">
              {t(label)}
              {i === now && (
                <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-border">
                  {stage.share > 0 ? <span className="block h-full rounded-full bg-accent transition-[width]" style={{ width: `${100 * stage.share}%` }} /> : <span className="block h-full w-1/3 animate-pulse rounded-full bg-accent" />}
                </span>
              )}
            </span>
          </li>
        ))}
      </ol>
      <p className="font-bold text-muted">{t("clip.stay")}</p>
    </div>
  );
}
