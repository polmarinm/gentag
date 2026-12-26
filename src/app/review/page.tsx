"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import ItemEditor from "@/components/ItemEditor";
import { AudioButton, ErrorNote, MediaImage, WhyButton, errText } from "@/components/ui";
import { textDir } from "@/lib/languages";
import { usePractice } from "@/lib/practice";
import { buildQueue, isLeech, previewIntervals, Rating, submitReview, undoReview, type QueueCard } from "@/lib/srs";
import type { Item } from "@/lib/types";

const GRADES = [
  { g: Rating.Again, label: "Again", key: "1", cls: "text-danger" },
  { g: Rating.Hard, label: "Hard", key: "2", cls: "" },
  { g: Rating.Good, label: "Good", key: "3", cls: "text-accent" },
  { g: Rating.Easy, label: "Easy", key: "4", cls: "" },
] as const;
type Grade = (typeof GRADES)[number]["g"];

/** Learning cards due within this window come back in the same session. */
const LEARN_AHEAD_MS = 20 * 60 * 1000;
/** The second half of a double tap lands on whatever has just appeared. */
const DOUBLE_TAP_MS = 350;

export default function ReviewPage() {
  const { settings, langs } = useApp();
  const { note } = usePractice("review");
  const [queue, setQueue] = useState<QueueCard[] | null>(null);
  // Reveal/edit state belongs to one showing of one card, so it resets by itself.
  const [revealedFor, setRevealedFor] = useState<string | null>(null);
  const [editingFor, setEditingFor] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [answers, setAnswers] = useState<{ reviewId: string; card: QueueCard; grade: Grade }[]>([]);
  const shownAt = useRef(0);
  const changedAt = useRef(0);
  const answered = useRef<string | null>(null);

  const load = useCallback(() => {
    setErr(null);
    buildQueue(settings)
      .then(({ due, fresh }) => setQueue([...due, ...fresh]))
      .catch((e) => setErr(errText(e)));
  }, [settings]);
  const loaded = useRef(false);
  useEffect(() => {
    // Changing a setting half-way must not reshuffle the session.
    if (loaded.current) return;
    loaded.current = true;
    load();
  }, [load]);

  const card = queue?.[0];
  const showing = card ? `${card.id}:${card.reps}:${answers.length}` : null;
  const revealed = !!showing && revealedFor === showing;
  const editing = !!showing && editingFor === showing;

  useEffect(() => {
    shownAt.current = Date.now();
    changedAt.current = Date.now();
  }, [showing]);

  const reveal = useCallback(() => {
    if (!showing || Date.now() - changedAt.current < DOUBLE_TAP_MS) return;
    changedAt.current = Date.now();
    setRevealedFor(showing);
  }, [showing]);

  const grade = useCallback(
    (g: Grade) => {
      // One answer per showing, however many taps arrive.
      if (!card || !revealed || answered.current === showing || Date.now() - changedAt.current < DOUBLE_TAP_MS) return;
      answered.current = showing;
      const { reviewId, next } = submitReview(card, g, Date.now() - shownAt.current, settings);
      setAnswers((a) => [...a, { reviewId, card, grade: g }]);
      setQueue((q) => {
        const rest = (q ?? []).slice(1);
        const soon = new Date(next.due).getTime() - Date.now() < LEARN_AHEAD_MS;
        return soon ? [...rest, { ...next, item: card.item }] : rest;
      });
    },
    [card, revealed, showing, settings],
  );

  function undo() {
    const last = answers[answers.length - 1];
    if (!last) return;
    undoReview(last.reviewId);
    answered.current = null;
    setAnswers((a) => a.slice(0, -1));
    setQueue((q) => [last.card, ...(q ?? []).filter((c) => c.id !== last.card.id)]);
  }

  useEffect(() => {
    const ratings: Record<number, number> = {};
    for (const a of answers) ratings[a.grade] = (ratings[a.grade] ?? 0) + 1;
    note({ reviews: answers.length, ratings });
  }, [answers, note]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (editing || e.repeat || (e.target as HTMLElement)?.closest("input, textarea")) return;
      if (e.code === "Space") {
        e.preventDefault();
        reveal();
      }
      const hit = GRADES.find((x) => x.key === e.key);
      if (hit) grade(hit.g);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [grade, editing, reveal]);

  const done = answers.length;
  const undoButton = done > 0 && (
    <button className="btn btn-ghost text-muted" onClick={undo}>↶ Undo last</button>
  );

  if (!queue) return err ? <ErrorNote message={err} onRetry={load} /> : <p className="text-sm text-muted">Building your queue…</p>;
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
        {undoButton}
      </div>
    );

  const item = card.item;
  const dir = textDir(langs.targetCode);
  const production = card.direction === "production";
  const intervals = previewIntervals(card);
  const leech = isLeech(card);
  // Always offered; asked for only when the card keeps slipping (or on every card, if you prefer).
  const canAddMnemonic = !item.mnemonic && settings.mnemonicMode !== "off";
  const askMnemonic = canAddMnemonic && (leech || settings.mnemonicMode === "full");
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
            <p className="text-3xl font-medium" dir={dir} lang={langs.targetCode}>{item.target}</p>
            <AudioButton key={showing} path={item.audio_path} autoPlay label="▶" className="btn btn-ghost" />
          </>
        )}

        {revealed && (
          <div className="space-y-4 border-t border-border pt-4">
            {production ? (
              <>
                <p className="text-3xl font-medium" dir={dir} lang={langs.targetCode}>{item.target}</p>
                <AudioButton key={`${showing}-back`} path={item.audio_path} autoPlay label="▶" className="btn btn-ghost" />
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
            {item.context && <p className="text-sm italic text-muted" dir={dir} lang={langs.targetCode}>{item.context}</p>}
            <WhyButton key={card.id} chunk={item.target} context={item.context} />
          </div>
        )}
      </div>

      {!revealed ? (
        <button className="btn btn-primary w-full py-3" onClick={reveal}>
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

      <div className="flex flex-wrap items-center justify-center gap-2 text-center">
        {undoButton}
        {revealed && (
          <button className="btn btn-ghost text-muted" onClick={() => setEditingFor(editing ? null : showing)}>
            {editing ? "Close editor" : canAddMnemonic ? "Write a mnemonic" : "Edit card"}
          </button>
        )}
      </div>
      {revealed && askMnemonic && !editing && (
        <p className="text-center text-sm text-muted">
          {leech ? "This one keeps slipping: a mnemonic may help." : "No mnemonic yet."}
        </p>
      )}
      {editing && (
        <div className="panel">
          <ItemEditor key={item.id} item={item} onChange={setItem} compact />
        </div>
      )}
    </div>
  );
}
