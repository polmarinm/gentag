"use client";

import { Play } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { useMediaUrl } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { projector } from "@/lib/sound";

/**
 * The screen where a clip is watched, as big as fits. There is only one projector
 * for all of them, so it moves in when this one is on show, and until it starts
 * there is a still. Tapping plays it.
 */
export default function ClipView({ still, playing, onPlay, tall = "38dvh", cutBelow = 0, children }: {
  still: string | null;
  playing: boolean;
  onPlay: () => void;
  /** How much of the height it may take. */
  tall?: string;
  /** How much of the picture stays out at the bottom, from 0 to 1. */
  cutBelow?: number;
  children?: React.ReactNode;
}) {
  const t = useT();
  const box = useRef<HTMLSpanElement>(null);
  const picture = useMediaUrl(still);
  const [shape, setShape] = useState(16 / 9);
  const [lit, setLit] = useState(false);
  useLayoutEffect(() => {
    const film = projector();
    const screen = box.current!;
    const measure = () => film.videoWidth && setShape(film.videoWidth / film.videoHeight);
    const light = () => {
      measure();
      setLit(true);
    };
    screen.append(film);
    film.addEventListener("playing", light);
    film.addEventListener("loadedmetadata", measure);
    return () => {
      film.removeEventListener("playing", light);
      film.removeEventListener("loadedmetadata", measure);
      if (film.parentElement === screen) film.remove();
      setLit(false);
    };
  }, []);
  useLayoutEffect(() => {
    projector().className = `size-full ${cutBelow ? "object-cover object-top" : "object-contain"}`;
  }, [cutBelow]);
  const ratio = shape / (1 - cutBelow);
  return (
    // As tall as it may be, and less where there is no room; inside, the shape of the clip.
    <div className="@container-size flex min-h-24 w-full shrink! items-center justify-center group-data-[keyboard]/still:min-h-20 group-data-[keyboard]/still:[--tall:5rem]!"
      style={{ "--tall": tall, height: `min(var(--tall), (min(100vw, 32rem) - 2rem) / ${ratio})` } as React.CSSProperties}>
      <button type="button" onClick={onPlay} aria-label={t("clip.original")} className="relative block overflow-hidden rounded-2xl bg-black"
        style={{ aspectRatio: ratio, height: `min(100cqh, 100cqw / ${ratio})` }}>
        {picture && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={picture} alt="" className="absolute inset-0 size-full object-contain" onLoad={(e) => setShape(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} />
        )}
        <span ref={box} className={`absolute inset-0 ${lit ? "" : "opacity-0"}`} />
        {children}
        {!playing && (
          <span className="absolute inset-0 flex items-center justify-center" aria-hidden>
            <span className="flex size-14 items-center justify-center rounded-full bg-black/50 text-white group-data-[keyboard]/still:size-10"><Play className="ms-1 size-7 fill-current" /></span>
          </span>
        )}
      </button>
    </div>
  );
}
