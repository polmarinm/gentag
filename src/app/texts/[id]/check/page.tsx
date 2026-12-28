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
import { cache, keys, optimistic, patchText } from "@/lib/cache";
import { useT } from "@/lib/i18n";
import { textDir } from "@/lib/languages";
import { notify } from "@/lib/notice";
import { getApiKey } from "@/lib/openrouter";
import type { Mine } from "@/lib/path";
import { getReady } from "@/lib/ready";
import { supabase, must } from "@/lib/supabase";
import { editLine, loadText, voiceSentence, withLine } from "@/lib/texts";
import type { TextWithSentences } from "@/lib/types";

type Saved = React.RefObject<Promise<unknown>>;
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
  /** Lines being saved, one after the other: nobody waits for them, only what needs them all. */
  const saved = useRef<Promise<unknown>>(Promise.resolve());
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
      {over ? <Ready text={text} savedRef={saved} onBack={() => setOver(false)} /> : <Lines text={text} savedRef={saved} at={Math.min(at, total - 1)} onText={setText} onMove={setAt} onOver={() => setOver(true)} />}
    </StillScreen>
  );
}

function Lines({ text, savedRef, at, onText, onMove, onOver }: { text: TextWithSentences; savedRef: Saved; at: number; onText: (t: TextWithSentences) => void; onMove: (at: number) => void; onOver: () => void }) {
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
    for (const s of sentences.slice(at, at + 2)) void savedRef.current.then(() => voiceSentence(userId, s, settings, langs.targetCode)).catch(() => {});
  }, [sentences, savedRef, at, userId, settings, langs.targetCode]);

  /** What has been changed in this line shows at once and is saved behind. Returns the text as it is now. */
  function commit(content = draft.content): TextWithSentences {
    if (content.trim() === sentence.content) return text;
    setErr(null);
    const now = { ...text, sentences: withLine(sentences, sentence.id, content) };
    if (!now.sentences.length) {
      setErr(t("err.emptyText"));
      return text;
    }
    const { id } = sentence;
    onText(now);
    patchText(text.id, () => now);
    savedRef.current = savedRef.current.then(() => editLine(text, id, content, langs.targetCode)).catch(async (e) => {
      // It is shown as it really was, and says why.
      notify(errText(e));
      await loadText(text.id).then(onText, () => {});
    });
    return now;
  }
  function go(to: number) {
    player.stop();
    if (to < commit().sentences.length) onMove(to);
    else onOver();
  }
  function remove() {
    player.stop();
    if (at >= commit("").sentences.length) onOver();
  }
  /** What is heard is what is written now, not before touching it. */
  const listening = useMemo<Player>(() => ({
    ...player,
    play: async (...how) => {
      if (how[2]?.clear) await savedRef.current;
      // The corrected line has to reach the player first.
      await new Promise((r) => setTimeout(r));
      return player.play(...how);
    },
  }), [player, savedRef]);

  const unsure = draft.content === sentence.content ? (sentence.words ?? []).filter((w) => w.unsure).map((w) => w.t.replace(/[^\p{L}\p{N}'’-]/gu, "")).filter(Boolean) : [];
  return (
    <Moves value={{ back: at > 0 ? () => go(at - 1) : null, skip: null }}>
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
      <Footer onClick={() => go(at + 1)} disabled={!draft.content.trim()} aside={<Arrow icon={ListChecks} label="clip.restFine" onClick={() => go(sentences.length)} />} />
    </Moves>
  );
}

/** It is done: watch it whole, give it a name and start. Meanwhile, its translation and its cards. */
function Ready({ text, savedRef, onBack }: { text: TextWithSentences; savedRef: Saved; onBack: () => void }) {
  const t = useT();
  const router = useRouter();
  const { userId, settings, langs } = useApp();
  const [title, setTitle] = useState(text.title);
  const player = useSentencePlayer(text.sentences, text.media_path, { film: text.source_type === "video" });
  useEffect(() => {
    // Only once every line is in: what it means and its words come from what it says now.
    void savedRef.current.then(() => loadText(text.id)).then((saved) => {
      cache.setQueryData(keys.text(saved.id), saved);
      return getReady(saved, { userId, settings, langs });
    }).catch(() => {});
  }, [text.id, savedRef, userId, settings, langs]);

  async function leave(to: string) {
    player.stop();
    const name = title.trim();
    if (name && name !== text.title) {
      const { id } = text;
      optimistic([keys.text(id), keys.own, keys.path], () => {
        patchText(id, (x) => ({ ...x, title: name }));
        cache.setQueryData<Mine[]>(keys.own, (all) => all?.map((x) => (x.id === id ? { ...x, title: name } : x)));
      }, async () => {
        await savedRef.current;
        must(await supabase.from("texts").update({ title: name }).eq("id", id));
      }).catch((e) => notify(errText(e)));
    }
    // Almost always they already are.
    await savedRef.current;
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
      <Footer label="start" onClick={() => void leave(`/learn?text=${text.id}&from=/texts/${text.id}`)}
        aside={<Arrow icon={LogOut} label="summary.later" onClick={() => void leave(`/texts/${text.id}`)} />} />
    </Moves>
  );
}
