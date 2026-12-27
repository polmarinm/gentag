"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { tr } from "@/lib/i18n";
import { mediaUrl } from "@/lib/media";
import { notify } from "@/lib/notice";
import { afterChime } from "@/lib/chimes";
import { finished, isTurn, loudspeaker, silence, takeTurn } from "@/lib/sound";
import { hasSound } from "@/lib/texts";
import type { Sentence } from "@/lib/types";
import { nextTake, spanOf, takesOf, type Take, type VoiceChoice } from "@/lib/voices";

/** Room to take in a sentence before the next one starts. */
const BREATH_MS = 450;

/** Plays sentences one by one, each time with the other voice, or in a row with the same one. */
export function useSentencePlayer(
  sentences: Sentence[],
  mediaPath: string | null,
  { rate = 1, voices = "both", onPlaying }: { rate?: number; voices?: VoiceChoice; onPlaying?: (on: boolean) => void } = {},
) {
  const turn = useRef(0);
  const [sounding, setSounding] = useState<{ sentence: number; words: Take["words"] } | null>(null);
  const playing = sounding?.sentence ?? null;
  /** Who reads when they go in a row. */
  const reader = useRef(0);
  // Kept with its sentence, so the next one never lights up a word of this one.
  const [spoken, setSpoken] = useState<{ sentence: number; word: number } | null>(null);
  const latest = useRef({ sentences, mediaPath, rate, voices, onPlaying });
  useEffect(() => {
    latest.current = { sentences, mediaPath, rate, voices, onPlaying };
  });
  useEffect(() => {
    if (isTurn(turn.current)) loudspeaker().playbackRate = rate;
  }, [rate]);

  const stop = useCallback(() => {
    silence(turn.current);
    setSounding(null);
    latest.current.onPlaying?.(false);
  }, []);

  /** Plays from one sentence up to another. If it can't, it says so. */
  const play = useCallback(async (from: number, to: number = from, pace?: number) => {
    const mine = (turn.current = takeTurn());
    const a = loudspeaker();
    a.pause();
    latest.current.onPlaying?.(true);
    const row = to > from ? reader.current++ : null;
    try {
      for (let i = from; i <= to && isTurn(mine); i++) {
        const s = latest.current.sentences[i];
        if (!s || !hasSound(s)) continue;
        if (i > from && s.audio_path) await new Promise((r) => setTimeout(r, BREATH_MS / latest.current.rate));
        if (!isTurn(mine)) return;
        const takes = takesOf(s, latest.current.voices);
        const take = row === null ? nextTake(takes, !!pace && pace < 1) : takes[row % takes.length];
        const path = take?.path ?? latest.current.mediaPath;
        if (!path) continue;
        const url = await mediaUrl(path);
        await afterChime();
        if (!isTurn(mine)) return;
        if (a.src !== url) a.src = url;
        a.playbackRate = pace ?? latest.current.rate;
        const end = s.audio_path ? null : s.end_s;
        a.currentTime = s.audio_path ? 0 : (s.start_s ?? 0);
        setSounding({ sentence: i, words: take ? take.words : s.words });
        await a.play();
        await finished(a, end, () => !isTurn(mine));
      }
    } catch (e) {
      // Another sound took the turn, or the phone wants a tap first.
      if (!["AbortError", "NotAllowedError"].includes((e as Error).name)) notify(tr("err.sound"));
    } finally {
      if (isTurn(mine)) a.pause();
      // Unless this same player is already on to something else.
      if (turn.current === mine) {
        setSounding(null);
        latest.current.onPlaying?.(false);
      }
    }
  }, []);

  // Which word is sounding, in the sentences that know when each one starts.
  const words = sounding?.words ?? null;
  useEffect(() => {
    if (!words || playing === null) return;
    let frame = 0;
    const follow = () => {
      const t = loudspeaker().currentTime;
      const i = words.findLastIndex((w) => w.s <= t);
      setSpoken((old) => (i < 0 ? null : old?.sentence === playing && old.word === i ? old : { sentence: playing, word: i }));
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [words, playing]);

  useEffect(() => () => silence(turn.current), []);
  /** Where the word that is sounding starts and ends. */
  const span = words && spoken && spoken.sentence === playing ? spanOf(sentences[playing]?.content ?? "", words, spoken.word) : null;
  return { play, stop, playing, span };
}
