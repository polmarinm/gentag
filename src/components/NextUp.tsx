import { useApp } from "@/components/AppShell";
import { STEP_LOOK } from "@/components/steps";
import { useT } from "@/lib/i18n";
import type { Next } from "@/lib/session";

/** What comes next, in a few words: which exercise and with what. Takes its room from the start, so that nothing jumps. */
export default function NextUp({ next, className = "" }: { next: Next | null | undefined; className?: string }) {
  const t = useT();
  const { langs } = useApp();
  if (!next) return <span className={`h-5 ${className}`} />;
  const { icon: Icon, label } = STEP_LOOK[next.kind === "step" ? next.step : "review"];
  return (
    <span className={`flex h-5 max-w-full items-center gap-1.5 text-sm font-bold ${className}`}>
      <Icon className="size-4 shrink-0" strokeWidth={2.6} aria-hidden />
      <span className="shrink-0">{t(label)}</span> ·
      {next.kind === "step" ? <><span lang={langs.targetCode} className="truncate">{next.stop.title}</span>{next.of > 0 && <span className="shrink-0 tabular-nums">{next.at}/{next.of}</span>}</> : <span>{t("words", { n: next.cards.length })}</span>}
    </span>
  );
}
