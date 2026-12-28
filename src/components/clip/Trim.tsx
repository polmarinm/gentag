"use client";

import { Captions, CaptionsOff, Minus, Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import ClipView from "@/components/ClipView";
import { Footer, Moves, Stage } from "@/components/learn/parts";
import { filmstrip, firstPiece, levelsOf, MAX_CLIP_S, moveEnd, SUBTITLES, type Piece, type Shape } from "@/lib/cut";
import { useT, type Key } from "@/lib/i18n";
import { cue, hush, isTurn, projector, silence, takeTurn } from "@/lib/sound";

/** How much of a long recording fits in the strip: more, and a finger is no longer precise. */
const VIEW_S = MAX_CLIP_S * 1.25;
/** One not much longer than that is better seen whole. */
const WHOLE_S = MAX_CLIP_S * 1.7;
const FRAMES = 9;
const LEVELS_PER_S = 20;
/** What a tap on − or + moves. */
const NUDGE_S = 0.2;
/** To hear whether the end is in its place there is no need to hear it all. */
const LAST_BIT_S = 2.5;

const clock = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
const length = (s: number) => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}`;

/** Choose a piece of a recording with two handles, seeing and hearing what stays. */
export default function Trim({ file, url, shape, before, onBack, onDone }: {
  file: File;
  url: string;
  shape: Shape;
  /** What had already been chosen. */
  before?: Piece;
  onBack: () => void;
  onDone: (piece: Piece) => void;
}) {
  const t = useT();
  const { duration, video } = shape;
  const [piece, setPiece] = useState(() => (before ? { from: before.from, to: before.to } : firstPiece(duration)));
  const [noSubtitles, setNoSubtitles] = useState(!!before?.noSubtitles);
  const [playing, setPlaying] = useState(false);
  const span = duration > WHOLE_S ? VIEW_S : duration;
  const [viewFrom, setViewFrom] = useState(() => Math.min(piece.from, duration - span));
  const strip = useRef<HTMLDivElement>(null);
  const needle = useRef<HTMLDivElement>(null);
  const turn = useRef(0);
  const chosen = useRef(piece);
  useEffect(() => {
    chosen.current = piece;
  }, [piece]);

  const watch = useCallback(async (at: number) => {
    const mine = (turn.current = takeTurn());
    hush();
    const film = projector();
    await cue(film, url, at);
    if (!isTurn(mine)) return;
    film.playbackRate = 1;
    await film.play().catch(() => {});
  }, [url]);

  // It goes round and round inside the piece, and the needle follows it.
  useEffect(() => {
    const film = projector();
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    film.addEventListener("play", onPlay);
    film.addEventListener("pause", onPause);
    let frame = requestAnimationFrame(function follow() {
      const { from, to } = chosen.current;
      if (!film.paused && !film.seeking && (film.currentTime >= to || film.ended)) film.currentTime = from;
      if (needle.current) needle.current.style.insetInlineStart = `${(100 * (film.currentTime - viewFrom)) / span}%`;
      frame = requestAnimationFrame(follow);
    });
    return () => {
      cancelAnimationFrame(frame);
      film.removeEventListener("play", onPlay);
      film.removeEventListener("pause", onPause);
    };
  }, [viewFrom, span]);
  useEffect(() => {
    void watch(chosen.current.from);
    return () => silence(turn.current);
  }, [watch]);

  /** While a handle moves, the picture shows where it is. A phone takes a moment to find each one: only the last counts. */
  const looking = useRef<number | null>(null);
  const look = useCallback((at: number) => {
    const film = projector();
    film.pause();
    if (film.seeking) {
      if (looking.current === null) film.addEventListener("seeked", () => {
        const next = looking.current;
        looking.current = null;
        if (next !== null) look(next);
      }, { once: true });
      looking.current = at;
    } else film.currentTime = at;
  }, []);

  function drag(which: "from" | "to" | "both", e: React.PointerEvent) {
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const perPixel = span / strip.current!.clientWidth;
    const [x0, began] = [e.clientX, piece];
    let now = began;
    const move = (ev: PointerEvent) => {
      const by = (ev.clientX - x0) * perPixel;
      if (which === "both") {
        const from = Math.min(Math.max(viewFrom, began.from + by), Math.min(duration, viewFrom + span) - (began.to - began.from));
        now = { from, to: from + began.to - began.from };
      } else now = moveEnd(began, which, Math.min(Math.max(viewFrom, began[which] + by), viewFrom + span), duration);
      setPiece(now);
      look(which === "to" ? now.to : now.from);
    };
    const drop = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", drop);
      el.removeEventListener("pointercancel", drop);
      looking.current = null;
      void watch(which === "to" ? Math.max(now.from, now.to - LAST_BIT_S) : now.from);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", drop);
    el.addEventListener("pointercancel", drop);
  }

  function nudge(which: "from" | "to", by: number) {
    const next = moveEnd(piece, which, piece[which] + by, duration);
    setPiece(next);
    void watch(which === "to" ? Math.max(next.from, next.to - LAST_BIT_S) : next.from);
  }

  /** Another part of a long recording: the piece comes along, just as long. */
  function lookAt(from: number, settled: boolean) {
    const start = Math.min(Math.max(0, from), duration - span);
    const next = { from: start + (piece.from - viewFrom), to: start + (piece.to - viewFrom) };
    setViewFrom(start);
    setPiece(next);
    if (settled) void watch(next.from);
    else look(next.from);
  }

  const share = (s: number) => `${(100 * (s - viewFrom)) / span}%`;
  return (
    <Moves value={{ back: onBack, skip: null }}>
      <Stage ask="ask.scene">
        {video && <ClipView still={null} playing={playing} tall="44dvh" cutBelow={noSubtitles ? SUBTITLES : 0} onPlay={() => (playing ? projector().pause() : void watch(piece.from))} />}
        <div className="space-y-4">
          <div className="flex min-h-11 items-center justify-center gap-3">
            <p className="text-center text-3xl font-black tabular-nums" aria-live="polite">
              {length(piece.to - piece.from)}
              {duration > MAX_CLIP_S && <span className="block text-sm font-bold text-muted">{t("clip.max", { n: MAX_CLIP_S / 60 })}</span>}
            </p>
            {video && (
              <button type="button" className={`btn px-3 text-sm ${noSubtitles ? "text-accent" : ""}`} aria-pressed={noSubtitles} onClick={() => setNoSubtitles(!noSubtitles)}>
                {noSubtitles ? <CaptionsOff className="size-6" /> : <Captions className="size-6" />} {t(noSubtitles ? "clip.subtitlesOff" : "clip.subtitles")}
              </button>
            )}
          </div>
          {/* The handles stay outside the piece, so there is room for them at both ends. */}
          <div className="px-6">
            <div ref={strip} className="relative h-16 select-none">
              <Strip file={file} video={video} from={viewFrom} span={span} />
              <div className="absolute inset-y-0 start-0 bg-background/75" style={{ width: share(piece.from) }} />
              <div className="absolute inset-y-0 end-0 bg-background/75" style={{ insetInlineStart: share(piece.to) }} />
              <div onPointerDown={(e) => drag("both", e)} className="absolute inset-y-0 cursor-grab touch-none border-y-4 border-accent" style={{ insetInlineStart: share(piece.from), insetInlineEnd: `calc(100% - ${share(piece.to)})` }} />
              <div ref={needle} aria-hidden className="pointer-events-none absolute inset-y-0 w-1 -translate-x-1/2 rounded-full bg-white shadow" />
              {(["from", "to"] as const).map((which) => (
                <div key={which} role="slider" tabIndex={0} aria-label={t(`clip.${which}`)} aria-valuemin={0} aria-valuemax={duration} aria-valuenow={piece[which]} aria-valuetext={clock(piece[which])}
                  onPointerDown={(e) => drag(which, e)}
                  onKeyDown={(e) => {
                    const by = { ArrowLeft: -NUDGE_S, ArrowRight: NUDGE_S }[e.key];
                    if (by) nudge(which, by);
                  }}
                  className={`absolute -inset-y-2 flex w-11 cursor-ew-resize touch-none items-center ${which === "from" ? "-translate-x-full justify-end" : "justify-start"}`} style={{ insetInlineStart: share(piece[which]) }}>
                  <span className={`flex h-16 w-6 items-center justify-center bg-accent ${which === "from" ? "rounded-s-xl" : "rounded-e-xl"}`}><span className="h-6 w-1 rounded-full bg-on-accent" /></span>
                </div>
              ))}
            </div>
          </div>
          {duration > span && (
            <input type="range" aria-label={t("clip.where")} className="block h-11 w-full touch-none accent-(--accent)" min={0} max={duration - span} step={1} value={viewFrom}
              onChange={(e) => lookAt(Number(e.target.value), false)} onPointerUp={() => lookAt(viewFrom, true)} onKeyUp={() => lookAt(viewFrom, true)} />
          )}
          <div className="grid grid-cols-2 gap-6">
            {(["from", "to"] as const).map((which) => (
              <div key={which} className="flex items-center justify-between gap-1">
                <Nudge icon={Minus} label={`${t(`clip.${which}`)}: ${t("clip.earlier")}`} onClick={() => nudge(which, -NUDGE_S)} />
                <span className="text-center text-sm font-extrabold tabular-nums"><span className="block text-xs text-muted">{t(`clip.${which}` as Key)}</span>{clock(piece[which])}</span>
                <Nudge icon={Plus} label={`${t(`clip.${which}`)}: ${t("clip.later")}`} onClick={() => nudge(which, NUDGE_S)} />
              </div>
            ))}
          </div>
        </div>
      </Stage>
      <Footer onClick={() => onDone({ ...piece, video, noSubtitles })} aside={<span />} />
    </Moves>
  );
}

function Nudge({ icon: Icon, label, onClick }: { icon: typeof Plus; label: string; onClick: () => void }) {
  return <button type="button" className="btn btn-icon" aria-label={label} onClick={onClick}><Icon className="size-5" strokeWidth={3} /></button>;
}

/** What there is along the recording: small pictures or, if there is nothing to see, how loud it is. */
function Strip({ file, video, from, span }: { file: File; video: boolean; from: number; span: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [levels, setLevels] = useState<number[]>([]);
  useEffect(() => {
    if (!video) void levelsOf(file, LEVELS_PER_S).then(setLevels);
  }, [file, video]);
  useEffect(() => {
    const el = canvas.current!;
    const pen = el.getContext("2d")!;
    if (!video) {
      pen.clearRect(0, 0, el.width, el.height);
      pen.fillStyle = getComputedStyle(el).color;
      const bars = 90;
      const wide = el.width / bars;
      for (let i = 0; i < bars; i++) {
        const at = (b: number) => Math.floor((from + (span * b) / bars) * LEVELS_PER_S);
        const level = Math.max(0.06, ...levels.slice(at(i), Math.max(at(i) + 1, at(i + 1))));
        pen.fillRect(i * wide, (el.height * (1 - level)) / 2, wide * 0.6, el.height * level);
      }
      return;
    }
    const off = new AbortController();
    const wide = el.width / FRAMES;
    // Not for every pixel a finger goes through.
    const timer = setTimeout(() => {
      const times = Array.from({ length: FRAMES }, (_, i) => from + (span * (i + 0.5)) / FRAMES);
      void filmstrip(file, times, el.height, (i, frame) => {
        const scale = Math.max(wide / frame.width, el.height / frame.height);
        const [w, h] = [wide / scale, el.height / scale];
        pen.drawImage(frame, (frame.width - w) / 2, (frame.height - h) / 2, w, h, i * wide, 0, wide, el.height);
      }, off.signal).catch(() => {});
    }, 200);
    return () => {
      clearTimeout(timer);
      off.abort();
    };
  }, [file, video, from, span, levels]);
  return <canvas ref={canvas} width={720} height={128} aria-hidden className={`size-full text-accent ${video ? "bg-border" : ""}`} />;
}
