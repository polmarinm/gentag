import { BookHeart, Ear, Layers, Lightbulb, PenLine, Puzzle, Star, type LucideIcon } from "lucide-react";
import type { Key } from "@/lib/i18n";
import { CORE_STEPS } from "@/lib/lesson";
import { complete, stepsIn } from "@/lib/path";
import type { Progress, TextStep } from "@/lib/types";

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

const COLORS = ["var(--listen)", "var(--understand)", "var(--build)"];

/**
 * A piece for each step the path asks for, in its colour when it is done. By heart is
 * extra: a star. A long text of yours has one for each lesson, pale while it is half-way.
 */
export function StepRing({ progress: { whole, lessons } }: { progress: Progress }) {
  const pieces = lessons.length && !complete(whole)
    ? lessons.map((l) => stepsIn({ whole }, l)).map((steps) => (complete(steps) ? "var(--accent)" : CORE_STEPS.some((s) => steps[s]) ? "color-mix(in srgb, var(--accent) 45%, var(--border))" : "var(--border)"))
    : CORE_STEPS.map((s, i) => (whole[s] ? COLORS[i] : "var(--border)"));
  const r = 47;
  const around = 2 * Math.PI * r;
  const piece = around / pieces.length;
  // Round ends need room between them; with many lessons there isn't any.
  const many = pieces.length > 12;
  const gap = pieces.length === CORE_STEPS.length ? 6 : many ? piece / 4 : 9;
  return (
    <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden>
      {pieces.map((colour, i) => (
        <circle key={i} cx="50" cy="50" r={r} fill="none" stroke={colour} strokeWidth="6" strokeLinecap={many ? "butt" : "round"}
          strokeDasharray={`${piece - gap} ${around}`} strokeDashoffset={-(i * piece + gap / 2)} />
      ))}
    </svg>
  );
}
