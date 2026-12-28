"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import { errText } from "@/components/ui";
import { tr } from "@/lib/i18n";
import { mediaUrl } from "@/lib/media";
import { notify } from "@/lib/notice";
import { afterChime } from "@/lib/chimes";
import { cue, finished, hush, isTurn, loudspeaker, projector, silence, takeTurn } from "@/lib/sound";
import { hasSound, inClip, voiceSentence } from "@/lib/texts";
import type { Sentence } from "@/lib/types";
import { nextTake, spanOf, takesOf, type Take, type VoiceChoice } from "@/lib/voices";

/** Room to take in a sentence before the next one starts. */
const BREATH_MS = 450;
/** Between two lines of a clip that follow each other there is nothing to skip. */
const SAME_MOMENT_S = 0.4;

export type Player = ReturnType<typeof useSentencePlayer>;

/**
 * Plays sentences one by one, each time with the other voice, or in a row with
 * the same one. Those of a clip play as they were recorded, unless they are
 * asked for in the `clear` voice, which is recorded the first time.
 */
export function useSentencePlayer(
  sentences: Sentence[],
  mediaPath: string | null,
  { rate = 1, voices = "both", film = false, onPlaying }: { rate?: number; voices?: VoiceChoice; /** The recording can be watched. */ film?: boolean; onPlaying?: (on: boolean) => void } = {},
) {
  const { userId, settings, langs } = useApp();
  const turn = useRef(0);
  const [sounding, setSounding] = useState<{ sentence: number; words: Take["words"]; clear: boolean } | null>(null);
  const playing = sounding?.sentence ?? null;
  /** The sentence whose clear voice is on its way. */
  const [waiting, setWaiting] = useState<number | null>(null);
  /** Who reads when they go in a row. */
  const reader = useRef(0);
  // Kept with its sentence, so the next one never lights up a word of this one.
  const [spoken, setSpoken] = useState<{ sentence: number; word: number } | null>(null);
  const latest = useRef({ sentences, mediaPath, rate, voices, onPlaying, userId, settings, langs });
  useEffect(() => {
    latest.current = { sentences, mediaPath, rate, voices, onPlaying, userId, settings, langs };
  });
  useEffect(() => {
    if (isTurn(turn.current)) loudspeaker().playbackRate = projector().playbackRate = rate;
  }, [rate]);

  const stop = useCallback(() => {
    silence(turn.current);
    setSounding(null);
    latest.current.onPlaying?.(false);
  }, []);

  /** Plays from one sentence up to another. If it can't, it says so. */
  const play = useCallback(async (from: number, to: number = from, { pace, clear = false }: { pace?: number; clear?: boolean } = {}) => {
    const mine = (turn.current = takeTurn());
    hush();
    latest.current.onPlaying?.(true);
    const row = to > from ? reader.current++ : null;
    try {
      for (let i = from; i <= to && isTurn(mine); i++) {
        let s = latest.current.sentences[i];
        if (!s || !hasSound(s)) continue;
        const clip = inClip(s) && !clear;
        const speed = pace ?? latest.current.rate;
        if (!clip && !s.audio_path) {
          setWaiting(i);
          const { userId, settings, langs } = latest.current;
          const recorded = await voiceSentence(userId, s, settings, langs.targetCode).catch((e) => void notify(errText(e)));
          setWaiting(null);
          if (!recorded) return;
          s = { ...s, ...recorded };
        }
        if (i > from && !clip) await new Promise((r) => setTimeout(r, BREATH_MS / latest.current.rate));
        if (!isTurn(mine)) return;
        const takes = takesOf(inClip(s) ? { ...s, words: null } : s, latest.current.voices);
        const take = clip ? undefined : row === null ? nextTake(takes, speed < 1) : takes[row % takes.length];
        const path = clip ? latest.current.mediaPath : take?.path;
        if (!path) continue;
        const url = await mediaUrl(path);
        await afterChime();
        if (!isTurn(mine)) return;
        const a = clip ? projector() : loudspeaker();
        const start = clip ? s.start_s! : 0;
        const follows = clip && i > from && a.src === url && Math.abs(a.currentTime - start) < SAME_MOMENT_S;
        if (!follows) await cue(a, url, start);
        if (!isTurn(mine)) return;
        a.playbackRate = speed;
        setSounding({ sentence: i, words: clip ? s.words : (take?.words ?? null), clear: !clip });
        await a.play();
        await finished(a, clip ? s.end_s : null, () => !isTurn(mine));
      }
    } catch (e) {
      // Another sound took the turn, or the phone wants a tap first.
      if (!["AbortError", "NotAllowedError"].includes((e as Error).name)) notify(tr("err.sound"));
    } finally {
      if (isTurn(mine)) hush();
      // Unless this same player is already on to something else.
      if (turn.current === mine) {
        setSounding(null);
        latest.current.onPlaying?.(false);
      }
    }
  }, []);

  // Which word is sounding, in the sentences that know when each one starts.
  const words = sounding?.words ?? null;
  const clear = sounding?.clear ?? false;
  useEffect(() => {
    if (!words || playing === null) return;
    const a = clear ? loudspeaker() : projector();
    let frame = 0;
    const follow = () => {
      const t = a.currentTime;
      const i = words.findLastIndex((w) => w.s <= t);
      setSpoken((old) => (i < 0 ? null : old?.sentence === playing && old.word === i ? old : { sentence: playing, word: i }));
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [words, playing, clear]);

  useEffect(() => () => silence(turn.current), []);
  /** Where the word that is sounding starts and ends. */
  const span = words && spoken && spoken.sentence === playing ? spanOf(sentences[playing]?.content ?? "", words, spoken.word) : null;
  return { play, stop, playing, clear, waiting, span, film };
}
