"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppShell";
import { ErrorNote, errText } from "@/components/ui";
import ReadListen from "@/components/text/ReadListen";
import ScenePasses from "@/components/text/ScenePasses";
import ReadAloud from "@/components/text/ReadAloud";
import Dictation from "@/components/text/Dictation";
import Recite from "@/components/text/Recite";
import Chunks from "@/components/text/Chunks";
import { removeMedia } from "@/lib/media";
import { startSession } from "@/lib/metrics";
import { supabase, must } from "@/lib/supabase";
import type { TextRow } from "@/lib/types";

const TABS = [
  { id: "read", label: "Read & listen" },
  { id: "scene", label: "Scene passes", videoOnly: true },
  { id: "aloud", label: "Read aloud" },
  { id: "dictation", label: "Dictation" },
  { id: "recite", label: "Recite" },
  { id: "chunks", label: "Chunks" },
] as const;
type Tab = (typeof TABS)[number]["id"];

export default function TextPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { langs } = useApp();
  const [text, setText] = useState<TextRow | null>(null);
  const [tab, setTab] = useState<Tab>("read");
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setText(must(await supabase.from("texts").select("*").eq("id", id).single()) as TextRow);
    } catch (e) {
      setErr(errText(e));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  // A visit counts as a study session once you've spent a minute on the text.
  useEffect(() => {
    let close: ((s?: Record<string, unknown>) => Promise<void>) | null = null;
    const started = Date.now();
    const t = setTimeout(async () => {
      close = await startSession("text", id);
    }, 60_000);
    return () => {
      clearTimeout(t);
      void close?.({ seconds: Math.round((Date.now() - started) / 1000) });
    };
  }, [id]);

  async function patch(fields: Partial<TextRow>) {
    const updated = must(await supabase.from("texts").update(fields).eq("id", id).select().single()) as TextRow;
    setText(updated);
  }

  async function edit() {
    if (!text) return;
    const title = prompt("Title", text.title);
    if (title === null) return;
    const content = prompt("Text (edit carefully — audio is not regenerated automatically)", text.content);
    if (content === null) return;
    await patch({ title, content, translation: null });
  }

  async function remove() {
    if (!text || !confirm(`Delete “${text.title}”, its chunks, cards and their history? This can't be undone.`)) return;
    const { data: items } = await supabase.from("items").select("audio_path, image_path, mnemonic_image_path").eq("text_id", id);
    const { error } = await supabase.from("texts").delete().eq("id", id);
    if (error) return setErr(error.message);
    await removeMedia([
      text.media_path,
      text.audio_path,
      ...(items ?? []).flatMap((i) => [i.audio_path, i.image_path, i.mnemonic_image_path]),
    ]);
    router.replace(`/library/${text.collection_id}`);
  }

  if (!text) return <ErrorNote message={err} />;
  const tabs = TABS.filter((t) => !("videoOnly" in t) || text.source_type === "video");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href={`/library/${text.collection_id}`} className="text-sm text-muted hover:text-foreground">← Collection</Link>
          <h1 className="h1">{text.title}</h1>
          <p className="text-sm text-muted">
            {text.status === "new" && "Not studied yet — read & listen first, then its cards unlock."}
            {text.status === "studied" && "Studied. Keep repeating until you can recite it."}
            {text.status === "memorized" && "★ Known by heart — an anchor text."}
          </p>
        </div>
        <div className="flex gap-2">
          <button className="btn" onClick={edit}>Edit</button>
          <button className="btn btn-danger" onClick={remove}>Delete</button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1 border-b border-border">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === t.id ? "border-accent font-medium text-accent" : "border-transparent text-muted hover:text-foreground"}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <ErrorNote message={err} />
      {tab === "read" && <ReadListen text={text} langs={langs} patch={patch} onStudied={() => setTab("chunks")} />}
      {tab === "scene" && <ScenePasses text={text} langs={langs} patch={patch} />}
      {tab === "aloud" && <ReadAloud text={text} />}
      {tab === "dictation" && <Dictation text={text} />}
      {tab === "recite" && <Recite text={text} patch={patch} />}
      {tab === "chunks" && <Chunks text={text} />}
    </div>
  );
}
