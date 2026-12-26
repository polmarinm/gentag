"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { mediaUrl } from "@/lib/media";
import { hasSound } from "@/lib/texts";
import type { Sentence } from "@/lib/types";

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

  useEffect(
    () => () => {
      run.current++;
      audio.current?.pause();
    },
    [],
  );
  return { play, stop, playing };
}

function finished(a: HTMLAudioElement, end: number | null, cancelled: () => boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    const events = ["ended", "timeupdate", "pause", "error"] as const;
    const check = (e: Event) => {
      if (e.type === "timeupdate" && !(end !== null && a.currentTime >= end) && !cancelled()) return;
      events.forEach((name) => a.removeEventListener(name, check));
      if (e.type === "error") reject(new Error("No se ha podido reproducir el audio."));
      else resolve();
    };
    events.forEach((name) => a.addEventListener(name, check));
  });
}
