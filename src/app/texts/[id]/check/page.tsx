"use client";

import { Ear, ListChecks, LogOut, Trash2 } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import Cactus from "@/components/Cactus";
import ClipView from "@/components/ClipView";
import { Confetti } from "@/components/game";
import { Arrow, Cue, Footer, Moves, SessionTop, Speakers, Stage, StillScreen, Watch } from "@/components/learn/parts";
import { useSentencePlayer, type Player } from "@/components/text/useSentencePlayer";
import { ErrorNote, errText, Loading, NATIVE } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { textDir } from "@/lib/languages";
import { notify } from "@/lib/notice";
import { getApiKey } from "@/lib/openrouter";
import { supabase, must } from "@/lib/supabase";
import { editLine, loadText, prepareText, translateSentences, voiceSentence } from "@/lib/texts";
import type { TextWithSentences } from "@/lib/types";

const LOOK = { icon: ListChecks, label: "clip.check", color: "text-accent", bg: "bg-accent" } as const;

/**
 * What was heard in a clip, line by line: watch it, hear the same words in a clear
 * voice, and what doesn't match is corrected right there. Every change is saved
 * as it is made, so it can be left at any point.
 */
export default function CheckPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [text, setText] = useState<TextWithSentences | null>(null);
  const [at, setAt] = useState(0);
  const [over, setOver] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    setErr(null);
    loadText(id).then(setText, (e) => setErr(errText(e)));
  }, [id]);
  useEffect(load, [load]);

  if (!text) return err ? <ErrorNote message={err} onRetry={load} /> : <Loading />;
  const total = text.sentences.length;
  return (
    <StillScreen>
      <SessionTop look={LOOK} share={over ? 1 : (at + 1) / total} onClose={() => router.replace(`/texts/${id}`)} />
      {over ? <Ready text={text} onBack={() => setOver(false)} /> : <Lines text={text} at={Math.min(at, total - 1)} onText={setText} onMove={setAt} onOver={() => setOver(true)} />}
    </StillScreen>
  );
}

function Lines({ text, at, onText, onMove, onOver }: { text: TextWithSentences; at: number; onText: (t: TextWithSentences) => void; onMove: (at: number) => void; onOver: () => void }) {
  const t = useT();
  const { userId, settings, langs } = useApp();
  const { sentences } = text;
  const sentence = sentences[at];
  const [draft, setDraft] = useState({ id: sentence.id, content: sentence.content });
  if (draft.id !== sentence.id) setDraft({ id: sentence.id, content: sentence.content });
  const [err, setErr] = useState<string | null>(null);
  const player = useSentencePlayer(sentences, text.media_path, { film: text.source_type === "video", voices: "first" });
  const { play } = player;
  useEffect(() => void play(at), [play, at, sentence.id]);

  // The clear voice of this one and of the next, so that nobody has to wait for them.
  useEffect(() => {
    if (!getApiKey()) return;
    for (const s of sentences.slice(at, at + 2)) void voiceSentence(userId, s, settings, langs.targetCode).catch(() => {});
  }, [sentences, at, userId, settings, langs.targetCode]);

  const saving = useRef<Promise<TextWithSentences | null> | null>(null);
  /** Saves what has been changed in this line. Null if it couldn't. */
  function commit(content = draft.content): Promise<TextWithSentences | null> {
    if (saving.current) return saving.current;
    if (content.trim() === sentence.content) return Promise.resolve(text);
    setErr(null);
    const job = editLine(text, sentence.id, content, langs.targetCode)
      .then((saved) => {
        onText(saved);
        return saved;
      })
      .catch((e) => {
        setErr(errText(e));
        return null;
      })
      .finally(() => (saving.current = null));
    return (saving.current = job);
  }
  async function go(to: number) {
    player.stop();
    const saved = await commit();
    if (!saved) return;
    if (to < saved.sentences.length) onMove(to);
    else onOver();
  }
  async function remove() {
    player.stop();
    const saved = await commit("");
    if (saved && at >= saved.sentences.length) onOver();
  }
  /** What is heard is what is written now, not before touching it. */
  const listening = useMemo<Player>(() => ({
    ...player,
    play: async (...how) => {
      if (saving.current) await saving.current;
      // The corrected line has to reach the player first.
      await new Promise((r) => setTimeout(r));
      return player.play(...how);
    },
  }), [player]);

  const unsure = draft.content === sentence.content ? (sentence.words ?? []).filter((w) => w.unsure).map((w) => w.t.replace(/[^\p{L}\p{N}'’-]/gu, "")).filter(Boolean) : [];
  return (
    <Moves value={{ back: at > 0 ? () => void go(at - 1) : null, skip: null }}>
      <Stage ask="ask.same">
        <Watch>
          <Cue sentence={sentence} watch={{ s: at, player: listening }} />
          <Speakers key={sentence.id} s={at} sentences={sentences} player={listening} />
        </Watch>
        <div className="space-y-2">
          <textarea {...NATIVE} rows={draft.content.length > 56 ? 3 : 2} enterKeyHint="done" aria-label={t("ask.same")}
            className="input resize-none text-center text-xl font-bold" lang={langs.targetCode} dir={textDir(langs.targetCode)}
            value={draft.content} onChange={(e) => setDraft({ id: sentence.id, content: e.target.value })}
            onBlur={() => draft.content.trim() && void commit()}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              // It only puts the keyboard away: now it has to be heard.
              e.preventDefault();
              e.stopPropagation();
              e.currentTarget.blur();
            }} />
          {unsure.length > 0 && (
            <p className="flex items-center justify-center gap-2 text-center font-bold text-warn">
              <Ear className="size-5 shrink-0" aria-hidden /> <span>{t("clip.unsure")}: <span lang={langs.targetCode} className="font-black">{[...new Set(unsure)].join(" · ")}</span></span>
            </p>
          )}
        </div>
        <ErrorNote message={err} />
        {sentences.length > 1 && <button className="btn btn-ghost mx-auto group-data-[keyboard]/still:hidden" onClick={remove}><Trash2 className="size-5" /> {t("clip.remove")}</button>}
      </Stage>
      <Footer onClick={() => void go(at + 1)} disabled={!draft.content.trim()} aside={<Arrow icon={ListChecks} label="clip.restFine" onClick={() => void go(sentences.length)} />} />
    </Moves>
  );
}

/** It is done: watch it whole, give it a name and start. Meanwhile, its translation and its cards. */
function Ready({ text, onBack }: { text: TextWithSentences; onBack: () => void }) {
  const t = useT();
  const router = useRouter();
  const { settings, langs } = useApp();
  const [title, setTitle] = useState(text.title);
  const [waiting, setWaiting] = useState(false);
  const player = useSentencePlayer(text.sentences, text.media_path, { film: text.source_type === "video" });
  const work = useRef<Promise<unknown> | null>(null);
  useEffect(() => {
    if (work.current || !getApiKey()) return;
    // One that had already been translated only lacks the lines corrected now, and has its cards.
    const isNew = text.sentences.every((s) => !s.translation);
    work.current = (isNew ? prepareText(text, settings, langs).then((e) => { if (e) throw e; }) : translateSentences(text.sentences, settings, langs)).catch((e) => notify(errText(e)));
  }, [text, settings, langs]);

  async function leave(to: string) {
    player.stop();
    setWaiting(true);
    const name = title.trim();
    if (name && name !== text.title) await Promise.resolve(supabase.from("texts").update({ title: name }).eq("id", text.id)).then(must).catch(() => {});
    if (to.startsWith("/learn")) await work.current;
    router.replace(to);
  }
  const whole = () => (player.playing === null ? void player.play(0, text.sentences.length - 1) : player.stop());
  return (
    <Moves value={{ back: onBack, skip: null }}>
      <Confetti />
      <Stage ask="clip.ready">
        {player.film ? <ClipView still={text.sentences[player.playing ?? 0].image_path} playing={player.playing !== null} onPlay={whole} /> : <Cactus className="mx-auto size-32 animate-bob" mood="happy" />}
        <label className="block">
          <span className="label text-center">{t("clip.name")}</span>
          <input className="input min-h-14 text-center text-xl font-extrabold" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
      </Stage>
      <Footer label={waiting ? "busy.preparing" : "start"} disabled={waiting} onClick={() => void leave(`/learn?text=${text.id}&step=listen&from=/texts/${text.id}`)}
        aside={<Arrow icon={LogOut} label="summary.later" onClick={() => void leave(`/texts/${text.id}`)} />} />
    </Moves>
  );
}
