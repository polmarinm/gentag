"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { mediaUrl } from "@/lib/media";
import { hasSound } from "@/lib/texts";
import type { Sentence } from "@/lib/types";

/** Room to take in a sentence before the next one starts. */
const BREATH_MS = 450;

/**
 * Plays sentences one by one or in a row, through a single audio element (on
 * iPhone, an element that has played once after a tap can play again by itself).
 */
export function useSentencePlayer(
  sentences: Sentence[],
  mediaPath: string | null,
  { rate = 1, onPlaying }: { rate?: number; onPlaying?: (on: boolean) => void } = {},
) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const run = useRef(0); // a new play or stop makes the previous one give up
  const [playing, setPlaying] = useState<number | null>(null);
  // Kept with its sentence, so the next one never lights up a word of this one.
  const [spoken, setSpoken] = useState<{ sentence: number; word: number } | null>(null);
  const latest = useRef({ sentences, mediaPath, rate, onPlaying });
  useEffect(() => {
    latest.current = { sentences, mediaPath, rate, onPlaying };
    if (audio.current) audio.current.playbackRate = rate;
  });

  const stop = useCallback(() => {
    run.current++;
    audio.current?.pause();
    setPlaying(null);
    latest.current.onPlaying?.(false);
  }, []);

  /** Plays from one sentence up to another. Throws if there is no sound to play. */
  const play = useCallback(async (from: number, to: number = from) => {
    const mine = ++run.current;
    audio.current ??= new Audio();
    const a = audio.current;
    a.pause();
    latest.current.onPlaying?.(true);
    try {
      for (let i = from; i <= to && mine === run.current; i++) {
        const s = latest.current.sentences[i];
        if (!s || !hasSound(s)) continue;
        if (i > from && s.audio_path) await new Promise((r) => setTimeout(r, BREATH_MS / latest.current.rate));
        if (mine !== run.current) return;
        const path = s.audio_path ?? latest.current.mediaPath;
        if (!path) continue;
        const url = await mediaUrl(path);
        if (mine !== run.current) return;
        if (a.src !== url) a.src = url;
        a.playbackRate = latest.current.rate;
        const end = s.audio_path ? null : s.end_s;
        a.currentTime = s.audio_path ? 0 : (s.start_s ?? 0);
        setPlaying(i);
        await a.play();
        await finished(a, end, () => mine !== run.current);
      }
    } finally {
      if (mine === run.current) {
        a.pause();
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
      const t = audio.current?.currentTime ?? 0;
      const i = words.findLastIndex((w) => w.s <= t);
      setSpoken((old) => (i < 0 ? null : old?.sentence === playing && old.word === i ? old : { sentence: playing, word: i }));
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(frame);
  }, [words, playing]);

  useEffect(
    () => () => {
      run.current++;
      audio.current?.pause();
    },
    [],
  );
  return { play, stop, playing, word: spoken && spoken.sentence === playing ? spoken.word : null };
}

function finished(a: HTMLAudioElement, end: number | null, cancelled: () => boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    const events = ["ended", "timeupdate", "pause", "error"] as const;
    const check = (e: Event) => {
      if (e.type === "timeupdate" && !(end !== null && a.currentTime >= end) && !cancelled()) return;
      events.forEach((name) => a.removeEventListener(name, check));
      if (e.type === "error") reject(new Error("The audio could not be played."));
      else resolve();
    };
    events.forEach((name) => a.addEventListener(name, check));
  });
}
