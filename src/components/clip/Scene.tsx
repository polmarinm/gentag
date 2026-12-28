"use client";

import { AudioLines } from "lucide-react";
import { useEffect } from "react";
import ClipView from "@/components/ClipView";
import { useSentencePlayer } from "@/components/text/useSentencePlayer";
import { useApp } from "@/components/AppShell";
import type { QueueCard } from "@/lib/srs";

/** Where you met a word: the moment of the clip, to see and to hear again. */
export default function Scene({ line, autoPlay = false }: { line: NonNullable<QueueCard["item"]["sentence"]>; autoPlay?: boolean }) {
  const { langs } = useApp();
  const film = line.text.source_type === "video";
  const { play, stop, playing } = useSentencePlayer([line], line.text.media_path, { film });
  useEffect(() => {
    if (autoPlay) void play(0);
  }, [autoPlay, play]);
  const press = () => (playing === null ? void play(0) : stop());
  return (
    // The card behind has its own tap.
    <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
      {film && <ClipView still={line.image_path} tall="26dvh" playing={playing !== null} onPlay={press} />}
      <button type="button" lang={langs.targetCode} onClick={press} className="mx-auto flex items-center gap-2 text-center text-lg font-bold text-muted">
        {!film && <AudioLines className={`size-6 shrink-0 text-accent ${playing !== null ? "animate-pulse" : ""}`} />} {line.content}
      </button>
    </div>
  );
}
