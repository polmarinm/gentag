"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/AppShell";
import { ErrorNote, errText } from "@/components/ui";
import { transcribePhoto } from "@/lib/ai";
import { useDraft } from "@/lib/drafts";
import { textDir, whisperCode } from "@/lib/languages";
import { blobToDataUrl, extractAudioWav, toWebp, uploadMedia } from "@/lib/media";
import { transcribe } from "@/lib/openrouter";
import { createText, voiceSentences } from "@/lib/texts";
import type { Segment } from "@/lib/types";

type Source = "paste" | "photo" | "video";
const MAX_VIDEO_MB = 50;

export default function NewTextPage() {
  const { id: collectionId } = useParams<{ id: string }>();
  const router = useRouter();
  const { userId, settings, langs } = useApp();
  const [source, setSource] = useState<Source>("paste");
  const [title, setTitle, clearTitle] = useDraft(`new-title.${collectionId}`);
  const [content, setContent, clearContent] = useDraft(`new.${collectionId}`);
  /** The same through every retry, so a text is never saved twice. */
  const [textId] = useState(() => crypto.randomUUID());
  const [uploaded, setUploaded] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [segments, setSegments] = useState<Segment[] | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function transcribeFile() {
    if (!file) return;
    setErr(null);
    try {
      if (source === "photo") {
        setStep("Reading the photo…");
        const small = await toWebp(file, 2000, 0.9);
        setContent(await transcribePhoto(settings.models.vision, await blobToDataUrl(small), langs));
      } else {
        if (file.size > MAX_VIDEO_MB * 1024 * 1024) throw new Error(`Videos up to ${MAX_VIDEO_MB} MB (a 2–5 minute scene).`);
        setStep("Extracting audio…");
        const wav = await extractAudioWav(file);
        setStep("Transcribing with Whisper…");
        const t = await transcribe(settings.models.stt, wav, "scene.wav", {
          language: whisperCode(langs.targetCode),
          withSegments: true,
        });
        const lines = (t.segments ?? []).filter((x) => x.text.trim());
        setContent(lines.length ? lines.map((x) => x.text.trim()).join("\n") : t.text);
        setSegments(lines.length ? lines : null);
      }
    } catch (e) {
      setErr(errText(e));
    } finally {
      setStep(null);
    }
  }

  async function save() {
    if (!title.trim() || !content.trim()) return setErr("Give the text a title and some content.");
    setErr(null);
    try {
      let mediaPath = uploaded;
      if (file && source !== "paste" && !mediaPath) {
        setStep(source === "video" ? "Uploading video…" : "Saving photo…");
        mediaPath =
          source === "video"
            ? await uploadMedia(userId, "videos", file, file.name.split(".").pop() || "mp4")
            : await uploadMedia(userId, "photos", await toWebp(file, 1600, 0.8), "webp");
        setUploaded(mediaPath);
      }
      setStep("Saving…");
      const isAudio = source === "video" && !!file?.type.startsWith("audio");
      const text = await createText(
        { id: textId, title, content, collectionId, source: isAudio ? "audio" : source, mediaPath, segments },
        langs.targetCode,
      );
      clearTitle();
      clearContent();
      // The text is safe. Recordings bring their own voice; the rest get one now,
      // and whatever fails can be completed from the text itself.
      await voiceSentences(userId, text.sentences, settings, (_, d, t) => setStep(`Generating audio… ${d}/${t}`));
      router.replace(`/texts/${text.id}`);
    } catch (e) {
      setErr(errText(e));
      setStep(null);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <Link href={`/library/${collectionId}`} className="text-sm text-muted hover:text-foreground">← Back</Link>
        <h1 className="h1">Add a text</h1>
        <p className="text-sm text-muted">
          Short is good: a textbook dialogue, a message, a 2–5 minute scene, a page of a kids&apos; story.
        </p>
      </div>

      <div className="flex gap-2">
        {(["paste", "photo", "video"] as Source[]).map((s) => (
          <button
            key={s}
            className={`btn ${source === s ? "btn-primary" : ""}`}
            onClick={() => {
              setSource(s);
              setFile(null);
              setUploaded(null);
              setSegments(null);
            }}
          >
            {s === "paste" ? "Paste text" : s === "photo" ? "Photo" : "Video"}
          </button>
        ))}
      </div>

      <div>
        <label className="label">Title</label>
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Chapter 3 — At the café" />
      </div>

      {source !== "paste" && (
        <div className="panel space-y-3">
          <input
            type="file"
            accept={source === "photo" ? "image/*" : "video/*,audio/*"}
            onChange={(e) => {
              setFile(e.target.files?.[0] ?? null);
              setUploaded(null);
              setSegments(null);
            }}
          />
          <button className="btn" disabled={!file || !!step} onClick={transcribeFile}>
            {source === "photo" ? "Transcribe photo" : "Transcribe video"}
          </button>
          <p className="text-xs text-muted">
            {source === "photo"
              ? "A vision model reads the text. Check and fix it below — fixing it is good exposure."
              : `The video is kept for rewatching; Whisper transcribes the dialogue with timestamps. Max ${MAX_VIDEO_MB} MB.`}
          </p>
        </div>
      )}

      <div>
        <label className="label">Text ({langs.target})</label>
        <textarea className="input min-h-60 font-[inherit] leading-7" dir={textDir(langs.targetCode)} lang={langs.targetCode} value={content} onChange={(e) => setContent(e.target.value)} />
        {segments && <p className="mt-1 text-xs text-muted">{segments.length} timed subtitle lines. Keep one subtitle per line.</p>}
      </div>

      <ErrorNote message={err} />
      <button className="btn btn-primary" disabled={!!step} onClick={save}>
        {step ?? "Save text"}
      </button>
    </div>
  );
}
