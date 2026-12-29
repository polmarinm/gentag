"use client";

import { AudioLines, Eye, EyeOff, NotebookPen, Pencil, Play, Snail, Square } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import { AidButton } from "@/components/Read";
import ClipView from "@/components/ClipView";
import FixLine from "@/components/clip/FixLine";
import { ErrorNote, errText } from "@/components/ui";
import { useDraft } from "@/lib/drafts";
import { useT } from "@/lib/i18n";
import { getApiKey } from "@/lib/openrouter";
import { usePractice } from "@/lib/practice";
import { fixLine } from "@/lib/ready";
import { hasSound, translateSentences, voiceSentences } from "@/lib/texts";
import type { TextRow } from "@/lib/types";
import { merge, type TextProps } from "./props";
import TextBody from "./TextBody";
import { useSentencePlayer } from "./useSentencePlayer";

export default function ReadListen({ text, update, patch }: TextProps & {
  patch: (f: Partial<TextRow>) => Promise<void>;
}) {
  const t = useT();
  const { settings, userId, langs } = useApp();
  const practice = usePractice("listen", text.id);
  const film = text.source_type === "video";
  const [showTranslation, setShowTranslation] = useState(false);
  /** Tapping a line corrects it instead of playing it. `line`: the one being corrected. */
  const [correcting, setCorrecting] = useState(false);
  const [line, setLine] = useState<string | null>(null);
  const at = text.sentences.findIndex((s) => s.id === line);
  const [busy, setBusy] = useState<string | null>(null);
  const [voicing, setVoicing] = useState<string | null>(null);
  const [notes, setNotes, notesSaved] = useDraft(`notes.${text.id}`, text.notes ?? "");
  const [rate, setRate] = useState(1);
  const [err, setErr] = useState<string | null>(null);
  const player = useSentencePlayer(text.sentences, text.media_path, { rate, voices: settings.voices, film, onPlaying: practice.handsFree });
  const last = text.sentences.length - 1;
  const silent = text.sentences.filter((s) => !hasSound(s)).length;

  async function toggleTranslation() {
    if (showTranslation) return setShowTranslation(false);
    setErr(null);
    setShowTranslation(true);
    if (text.sentences.every((s) => s.translation)) return;
    setBusy(t("busy.translating"));
    try {
      update(merge(await translateSentences(text.sentences, settings, langs), "translation", "emoji", "reading"));
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(null);
    }
  }

  const addVoice = useCallback(async () => {
    setErr(null);
    setVoicing(t("busy.voice"));
    const { failed, error } = await voiceSentences(userId, text.sentences, settings, langs.targetCode, (s, done, total) => {
      update(merge([s], "audio_path", "audio_path_2"));
      setVoicing(`${t("busy.voice")} ${done}/${total}`);
    });
    if (failed) setErr(`${t("err.noVoice", { n: failed })} ${errText(error)}`);
    setVoicing(null);
  }, [langs.targetCode, settings, t, text.sentences, update, userId]);
  /** New sentences get their voice on their own, once: if it fails, there is the button. */
  const tried = useRef("");
  const missing = text.sentences.filter((s) => !hasSound(s)).map((s) => s.id).join();
  useEffect(() => {
    if (!missing || voicing || !getApiKey() || missing.split(",").every((id) => tried.current.includes(id))) return;
    tried.current += missing;
    void addVoice();
  }, [missing, voicing, addVoice]);

  async function saveNotes() {
    if (notes === (text.notes ?? "")) return;
    try {
      await patch({ notes });
      notesSaved(notes);
    } catch {
      // Still in the draft; it is saved next time you leave the box.
    }
  }

  return (
    <div className="space-y-5">
      {film && <ClipView still={text.sentences[player.playing ?? 0]?.image_path ?? null} playing={player.playing !== null} onPlay={() => (player.playing === null ? void player.play(0, last) : player.stop())} />}
      <div className="flex items-center gap-2">
        {silent <= last && (
          <button className="btn btn-primary flex-1" onClick={player.playing === null ? () => player.play(0, last) : player.stop}>
            {player.playing === null ? <><Play className="size-5 fill-current" /> {t("playAll")}</> : <><Square className="size-5 fill-current" /> {t("stop")}</>}
          </button>
        )}
        <button className={`btn btn-icon ${rate < 1 ? "text-accent" : ""}`} onClick={() => setRate(rate < 1 ? 1 : 0.7)} aria-pressed={rate < 1} aria-label={t("listenSlowly")}><Snail className="size-6" /></button>
        <button className={`btn btn-icon ${showTranslation ? "text-accent" : ""}`} onClick={toggleTranslation} disabled={!!busy} aria-pressed={showTranslation} aria-label={t("translation")}>
          {showTranslation ? <Eye className="size-6" /> : <EyeOff className="size-6" />}
        </button>
        <AidButton />
        {!text.catalog_text_id && <button className={`btn btn-icon ${correcting ? "text-accent" : ""}`} onClick={() => { player.stop(); setCorrecting(!correcting); }} aria-pressed={correcting} aria-label={t("text.correct")}><Pencil className="size-6" /></button>}
      </div>
      {correcting && <p role="status" className="text-center font-bold text-muted">{t("text.correctHow")}</p>}
      {silent > 0 && !voicing && <button className="btn w-full" onClick={addVoice}><AudioLines className="size-5" /> {t("text.addVoice", { n: silent })}</button>}
      {(busy ?? voicing) && <p role="status" className="text-center text-sm font-bold text-muted">{busy ?? voicing}</p>}
      <ErrorNote message={err} />

      <TextBody sentences={text.sentences} lang={langs.targetCode} playing={player.playing} span={player.span} showTranslation={showTranslation || correcting} onPick={(i) => (correcting ? setLine(text.sentences[i].id) : void player.play(i))} />
      {at >= 0 && <FixLine key={line} s={at} sentences={text.sentences} player={player} removable onSave={(now) => fixLine(text, text.sentences[at].id, now, { userId, settings, langs })} onClose={() => { player.stop(); setLine(null); }} />}

      <details className="panel" open={!!notes || undefined}>
        <summary className="flex cursor-pointer items-center gap-2 font-extrabold text-muted"><NotebookPen className="size-5" /> {t("text.notes")}</summary>
        <textarea className="input mt-3 min-h-24" aria-label={t("text.notes")} value={notes} onChange={(e) => setNotes(e.target.value)} onBlur={saveNotes} />
      </details>
    </div>
  );
}
