"use client";

import { useApp } from "@/components/AppShell";
import { useT } from "@/lib/i18n";
import { aidsOf, withHelp, type Aid } from "@/lib/reading";
import { useRemembered } from "@/lib/remembered";

/** The help to read other letters. It is open until you no longer need it. */
export function useAid(): [Aid, () => void, Aid[]] {
  const { langs } = useApp();
  const aids = aidsOf(langs.targetCode);
  const [saved, save] = useRemembered("gentag.reading");
  const aid = aids.find((a) => a === saved) ?? aids[0];
  return [aid, () => save(aids[(aids.indexOf(aid) + 1) % aids.length]), aids];
}

/** What it shows is what you get: our letters, theirs, or none. */
const FACE: Record<Aid, string> = { latin: "abc", kana: "あ", off: "abc" };

export function AidButton() {
  const t = useT();
  const [aid, next, aids] = useAid();
  if (aids.length < 2) return null;
  return (
    <button className={`btn h-11 min-w-11 px-2 text-base ${aid === "off" ? "text-muted line-through" : "text-accent"}`} onClick={next} aria-pressed={aid !== "off"} aria-label={t("reading.aid")}>
      <span aria-hidden>{FACE[aid]}</span>
    </button>
  );
}

export function Over({ over, children }: { over: string | null; children: React.ReactNode }) {
  if (!over) return children;
  return <ruby>{children}<rt lang="" className="px-[0.2em] text-[max(0.5em,0.75rem)] font-bold text-muted">{over}</rt></ruby>;
}

/** A text of the language you are learning, with how each word is read on top. `meaning`: already said below. */
export function Read({ content, reading, meaning }: { content: string; reading: string | null | undefined; meaning?: string | null }) {
  const { langs } = useApp();
  const [aid] = useAid();
  return withHelp(content, reading, langs.targetCode, aid).map((b, i) => <Over key={i} over={b.over === meaning ? null : b.over}>{b.text}</Over>);
}
