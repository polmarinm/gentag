"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/AppShell";
import { ErrorNote, errText } from "@/components/ui";
import { transcribePhoto } from "@/lib/ai";
import { blobToDataUrl, extractAudioWav, toWebp, uploadMedia } from "@/lib/media";
import { textToSpeech, transcribe } from "@/lib/openrouter";
import { LANGUAGE_CODES } from "@/lib/settings";
import { supabase, must } from "@/lib/supabase";
import type { Segment } from "@/lib/types";

type Source = "paste" | "photo" | "video";
const MAX_VIDEO_MB = 50;

export default function NewTextPage() {
  const { id: collectionId } = useParams<{ id: string }>();
  const router = useRouter();
  const { userId, settings, langs } = useApp();
  const [source, setSource] = useState<Source>("paste");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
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
          language: LANGUAGE_CODES[langs.target],
          withSegments: true,
        });
        setContent(t.text);
        setSegments(t.segments ?? null);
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
      let media_path: string | null = null;
      if (file && source === "video") {
        setStep("Uploading video…");
        media_path = await uploadMedia(userId, "videos", file, file.name.split(".").pop() || "mp4");
      } else if (file && source === "photo") {
        setStep("Saving photo…");
        media_path = await uploadMedia(userId, "photos", await toWebp(file, 1600, 0.8), "webp");
      }
      // Videos carry their own native audio; everything else gets TTS.
      let audio_path: string | null = null;
      if (source !== "video") {
        setStep("Generating audio…");
        try {
          const mp3 = await textToSpeech(settings.models.tts, settings.models.ttsVoice, content);
          audio_path = await uploadMedia(userId, "audio", mp3, "mp3");
        } catch (e) {
          console.warn("TTS failed; text saved without audio", e);
        }
      }
      setStep("Saving…");
      const { count } = await supabase
        .from("texts")
        .select("id", { count: "exact", head: true })
        .eq("collection_id", collectionId);
      const row = must(
        await supabase
          .from("texts")
          .insert({
            collection_id: collectionId,
            title: title.trim(),
            content: content.trim(),
            source_type: source,
            media_path,
            audio_path,
            segments,
            position: count ?? 0,
          })
          .select("id")
          .single(),
      ) as { id: string };
      router.replace(`/texts/${row.id}`);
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
        <textarea className="input min-h-60 font-[inherit] leading-7" value={content} onChange={(e) => setContent(e.target.value)} />
        {segments && <p className="mt-1 text-xs text-muted">{segments.length} timed subtitle lines kept for scene passes.</p>}
      </div>

      <ErrorNote message={err} />
      <button className="btn btn-primary" disabled={!!step} onClick={save}>
        {step ?? "Save text"}
      </button>
    </div>
  );
}
