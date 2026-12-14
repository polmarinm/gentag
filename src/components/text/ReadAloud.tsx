"use client";

import { useApp } from "@/components/AppShell";
import { AudioButton, BlobAudio, ErrorNote, useRecorder } from "@/components/ui";
import type { TextRow } from "@/lib/types";
import TextBody from "./TextBody";

/** Read the text aloud, record yourself, compare with the reference audio. */
export default function ReadAloud({ text }: { text: TextRow }) {
  const { langs } = useApp();
  const rec = useRecorder();
  const reference = text.audio_path ?? (text.source_type === "video" ? text.media_path : null);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Listen, then read it aloud imitating the melody. Exaggerate the accent — you&apos;re the best {langs.target} speaker in the room.
      </p>
      <div className="panel flex flex-wrap items-center gap-3">
        {text.source_type !== "video" && <AudioButton path={reference} label="▶ Reference" />}
        {!rec.recording ? (
          <button className="btn btn-primary" onClick={rec.start}>● Record</button>
        ) : (
          <button className="btn btn-danger" onClick={rec.stop}>■ Stop</button>
        )}
        <BlobAudio blob={rec.blob} />
      </div>
      <ErrorNote message={rec.error} />
      <TextBody content={text.content} language={langs.target} />
    </div>
  );
}
