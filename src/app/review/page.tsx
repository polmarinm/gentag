"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import ItemEditor from "@/components/ItemEditor";
import { AudioButton, ErrorNote, MediaImage, WhyButton, errText } from "@/components/ui";
import { startSession } from "@/lib/metrics";
import { buildQueue, isLeech, previewIntervals, Rating, reviewCard, type QueueCard } from "@/lib/srs";
import { RTL_LANGUAGES } from "@/lib/settings";
import type { Item } from "@/lib/types";

const GRADES = [
  { g: Rating.Again, label: "Again", key: "1", cls: "text-danger" },
  { g: Rating.Hard, label: "Hard", key: "2", cls: "" },
  { g: Rating.Good, label: "Good", key: "3", cls: "text-accent" },
  { g: Rating.Easy, label: "Easy", key: "4", cls: "" },
] as const;

/** Learning cards due within this window come back in the same session. */
const LEARN_AHEAD_MS = 20 * 60 * 1000;

export default function ReviewPage() {
  const { settings, langs } = useApp();
  const [queue, setQueue] = useState<QueueCard[] | null>(null);
  // Reveal/edit state belongs to one showing of one card, so it resets by itself.
  const [revealedFor, setRevealedFor] = useState<string | null>(null);
  const [editingFor, setEditingFor] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(0);
  const shownAt = useRef(0);
  const session = useRef<{ close: (s: Record<string, unknown>) => Promise<void>; counts: Record<number, number> } | null>(null);

  useEffect(() => {
    buildQueue(settings)
      .then(({ due, fresh }) => setQueue([...due, ...fresh]))
      .catch((e) => setErr(errText(e)));
    return () => {
      const s = session.current;
      if (s) void s.close({ reviews: Object.values(s.counts).reduce((a, b) => a + b, 0), ratings: s.counts });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const card = queue?.[0];
  const showing = card ? `${card.id}:${card.reps}` : null;
  const revealed = !!showing && revealedFor === showing;
  const editing = !!showing && editingFor === showing;
  const setRevealed = useCallback(() => setRevealedFor(showing), [showing]);
  const setEditing = (fn: (v: boolean) => boolean) => setEditingFor(fn(editing) ? showing : null);

  useEffect(() => {
    shownAt.current = Date.now();
  }, [showing]);

  const grade = useCallback(
    async (g: (typeof GRADES)[number]["g"]) => {
      if (!card || !revealed) return;
      try {
        if (!session.current) session.current = { close: await startSession("review"), counts: {} };
        session.current.counts[g] = (session.current.counts[g] ?? 0) + 1;
        const updated = await reviewCard(card, g, Date.now() - shownAt.current, settings);
        setDone((d) => d + 1);
        setQueue((q) => {
          const rest = (q ?? []).slice(1);
          return new Date(updated.due).getTime() - Date.now() < LEARN_AHEAD_MS
            ? [...rest, { ...updated, item: card.item }]
            : rest;
        });
      } catch (e) {
        setErr(errText(e));
      }
    },
    [card, revealed, settings],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (editing || (e.target as HTMLElement)?.closest("input, textarea")) return;
      if (e.code === "Space") {
        e.preventDefault();
        setRevealed();
      }
      const hit = GRADES.find((x) => x.key === e.key);
      if (hit) void grade(hit.g);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [grade, editing, setRevealed]);

  if (err) return <ErrorNote message={err} />;
  if (!queue) return <p className="text-sm text-muted">Building your queue…</p>;
  if (!card)
    return (
      <div className="mx-auto max-w-md space-y-3 py-12 text-center">
        <h1 className="h1">{done ? `Done — ${done} reviews.` : "Nothing due right now."}</h1>
        <p className="text-sm text-muted">
          New cards only come from texts you&apos;ve studied. Study a text, or come back later.
        </p>
        <div className="flex justify-center gap-2">
          <Link className="btn" href="/library">Library</Link>
          <Link className="btn btn-primary" href="/">Today</Link>
        </div>
      </div>
    );

  const item = card.item;
  const dir = RTL_LANGUAGES.has(langs.target) ? "rtl" : "ltr";
  const production = card.direction === "production";
  const intervals = previewIntervals(card);
  const leech = isLeech(card);
  const askMnemonic = !item.mnemonic && (settings.mnemonicMode === "full" || (settings.mnemonicMode === "leeches" && leech));
  const setItem = (i: Item) => setQueue((q) => q && q.map((c) => (c.item_id === i.id ? { ...c, item: i } : c)));

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div className="flex items-center justify-between text-xs text-muted">
        <span>
          {queue.length} left · {done} done
        </span>
        <span className="flex gap-2">
          {card.state === 0 && <span className="chip">new</span>}
          <span className="chip">{production ? "say it" : "understand it"}</span>
          {leech && <span className="chip bg-danger/10 text-danger">leech</span>}
        </span>
      </div>

      <div className="panel min-h-72 space-y-4 p-6 text-center">
        {production ? (
          <>
            <p className="text-2xl">{item.meaning}</p>
            <MediaImage path={item.image_path} alt="" className="mx-auto h-40 w-40" />
            {!revealed && <p className="text-sm text-muted">Say it out loud in {langs.target}, then reveal.</p>}
          </>
        ) : (
          <>
            <p className="text-3xl font-medium" dir={dir} lang={langs.target}>{item.target}</p>
            <AudioButton key={card.id} path={item.audio_path} autoPlay label="▶" className="btn btn-ghost" />
          </>
        )}

        {revealed && (
          <div className="space-y-4 border-t border-border pt-4">
            {production ? (
              <>
                <p className="text-3xl font-medium" dir={dir} lang={langs.target}>{item.target}</p>
                <AudioButton key={`${card.id}-back`} path={item.audio_path} autoPlay label="▶" className="btn btn-ghost" />
              </>
            ) : (
              <>
                <p className="text-xl">{item.meaning}</p>
                <MediaImage path={item.image_path} alt="" className="mx-auto h-40 w-40" />
              </>
            )}
            {item.mnemonic && (
              <div className="rounded-lg bg-accent-soft/50 p-3 text-sm">
                💡 {item.mnemonic}
                <MediaImage path={item.mnemonic_image_path} alt="mnemonic" className="mx-auto mt-2 h-40 w-40" />
              </div>
            )}
            {item.context && <p className="text-sm italic text-muted" dir={dir}>{item.context}</p>}
            <WhyButton key={card.id} chunk={item.target} context={item.context} />
          </div>
        )}
      </div>

      {!revealed ? (
        <button className="btn btn-primary w-full py-3" onClick={setRevealed}>
          Reveal <span className="opacity-60">(space)</span>
        </button>
      ) : (
        <div className="grid grid-cols-4 gap-2">
          {GRADES.map((x) => (
            <button key={x.g} className={`btn flex-col py-2 ${x.cls}`} onClick={() => grade(x.g)}>
              <span>{x.label}</span>
              <span className="text-xs font-normal text-muted">{intervals[x.g]} · {x.key}</span>
            </button>
          ))}
        </div>
      )}

      {revealed && (
        <div className="text-center">
          {askMnemonic && !editing && (
            <p className="mb-2 text-sm text-muted">
              {leech ? "This one keeps slipping. " : ""}No mnemonic yet.
            </p>
          )}
          <button className="btn btn-ghost text-muted" onClick={() => setEditing((v) => !v)}>
            {editing ? "Close editor" : askMnemonic ? "Write a mnemonic" : "Edit card"}
          </button>
        </div>
      )}
      {editing && (
        <div className="panel">
          <ItemEditor key={item.id} item={item} onChange={setItem} compact />
        </div>
      )}
    </div>
  );
}
