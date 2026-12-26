"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { mediaUrl } from "@/lib/media";
import { finished, isTurn, loudspeaker, silence, takeTurn } from "@/lib/sound";
import { hasSound } from "@/lib/texts";
import type { Sentence } from "@/lib/types";

/** Room to take in a sentence before the next one starts. */
const BREATH_MS = 450;

/** Plays sentences one by one or in a row. */
export function useSentencePlayer(
  sentences: Sentence[],
  mediaPath: string | null,
  { rate = 1, onPlaying }: { rate?: number; onPlaying?: (on: boolean) => void } = {},
) {
  const turn = useRef(0);
  const [playing, setPlaying] = useState<number | null>(null);
  // Kept with its sentence, so the next one never lights up a word of this one.
  const [spoken, setSpoken] = useState<{ sentence: number; word: number } | null>(null);
  const latest = useRef({ sentences, mediaPath, rate, onPlaying });
  useEffect(() => {
    latest.current = { sentences, mediaPath, rate, onPlaying };
  });
  useEffect(() => {
    if (isTurn(turn.current)) loudspeaker().playbackRate = rate;
  }, [rate]);

  const stop = useCallback(() => {
    silence(turn.current);
    setPlaying(null);
    latest.current.onPlaying?.(false);
  }, []);

  /** Plays from one sentence up to another. Throws if the sound can't be played. */
  const play = useCallback(async (from: number, to: number = from, pace?: number) => {
    const mine = (turn.current = takeTurn());
    const a = loudspeaker();
    a.pause();
    latest.current.onPlaying?.(true);
    try {
      for (let i = from; i <= to && isTurn(mine); i++) {
        const s = latest.current.sentences[i];
        if (!s || !hasSound(s)) continue;
        if (i > from && s.audio_path) await new Promise((r) => setTimeout(r, BREATH_MS / latest.current.rate));
        if (!isTurn(mine)) return;
        const path = s.audio_path ?? latest.current.mediaPath;
        if (!path) continue;
        const url = await mediaUrl(path);
        if (!isTurn(mine)) return;
        if (a.src !== url) a.src = url;
        a.playbackRate = pace ?? latest.current.rate;
        const end = s.audio_path ? null : s.end_s;
        a.currentTime = s.audio_path ? 0 : (s.start_s ?? 0);
        setPlaying(i);
        await a.play();
        await finished(a, end, () => !isTurn(mine));
      }
    } catch (e) {
      // Another sound took the turn, or the phone wants a tap first.
      if (!["AbortError", "NotAllowedError"].includes((e as Error).name)) throw e;
    } finally {
      if (isTurn(mine)) a.pause();
      // Unless this same player is already on to something else.
      if (turn.current === mine) {
        setPlaying(null);
        latest.current.onPlaying?.(false);
      }
    }
  }, []);

  // Which word is sounding, in the sentences that know when each one starts.
  const words = playing === null ? null : (sentences[playing]?.words ?? null);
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
  return { play, stop, playing, word: spoken && spoken.sentence === playing ? spoken.word : null };
}
