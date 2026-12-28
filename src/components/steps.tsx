import { BookHeart, Ear, Layers, Lightbulb, PenLine, Puzzle, Star, type LucideIcon } from "lucide-react";
import type { Key } from "@/lib/i18n";
import { CORE_STEPS } from "@/lib/lesson";
import type { Steps } from "@/lib/path";
import type { TextStep } from "@/lib/types";

/** Each step has an icon and a colour, the same everywhere. */
export const STEP_LOOK: Record<TextStep | "review", { icon: LucideIcon; color: string; bg: string; label: Key }> = {
  listen: { icon: Ear, color: "text-listen", bg: "bg-listen", label: "step.listen" },
  understand: { icon: Lightbulb, color: "text-understand", bg: "bg-understand", label: "step.understand" },
  build: { icon: Puzzle, color: "text-build", bg: "bg-build", label: "step.build" },
  produce: { icon: PenLine, color: "text-produce", bg: "bg-produce", label: "step.produce" },
  recite: { icon: BookHeart, color: "text-recite", bg: "bg-recite", label: "step.recite" },
  review: { icon: Layers, color: "text-accent", bg: "bg-accent", label: "step.review" },
};

/** Five stars, as many lit as the level. */
export function Level({ n, className = "size-5" }: { n: number; className?: string }) {
  return (
    <span className="flex text-recite" aria-hidden>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} className={`${className} ${i <= n ? "fill-current" : "text-border"}`} />)}
    </span>
  );
}

const COLORS = ["var(--listen)", "var(--understand)", "var(--build)", "var(--produce)"];

/** Four pieces, one for each step the path asks for, in its colour when it is done. By heart is extra: a star. */
export function StepRing({ steps }: { steps: Steps }) {
  const r = 47;
  const around = 2 * Math.PI * r;
  const piece = around / CORE_STEPS.length;
  const gap = 6;
  return (
    <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden>
      {CORE_STEPS.map((s, i) => (
        <circle key={s} cx="50" cy="50" r={r} fill="none" stroke={steps[s] ? COLORS[i] : "var(--border)"} strokeWidth="6" strokeLinecap="round"
          strokeDasharray={`${piece - gap} ${around}`} strokeDashoffset={-(i * piece + gap / 2)} />
      ))}
    </svg>
  );
}
