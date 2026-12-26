"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorNote, errText } from "@/components/ui";
import ReadListen from "@/components/text/ReadListen";
import ScenePasses from "@/components/text/ScenePasses";
import ReadAloud from "@/components/text/ReadAloud";
import Dictation from "@/components/text/Dictation";
import EditText from "@/components/text/EditText";
import Recite from "@/components/text/Recite";
import Chunks from "@/components/text/Chunks";
import Credits from "@/components/text/Credits";
import { removeMedia } from "@/lib/media";
import { supabase, must } from "@/lib/supabase";
import { loadText } from "@/lib/texts";
import type { TextRow, TextWithSentences } from "@/lib/types";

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
  const [text, setText] = useState<TextWithSentences | null>(null);
  const [tab, setTab] = useState<Tab>("read");
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      setText(await loadText(id));
    } catch (e) {
      setErr(errText(e));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const update = useCallback((fields: Partial<TextWithSentences>) => setText((t) => t && { ...t, ...fields }), []);

  async function patch(fields: Partial<TextRow>) {
    must(await supabase.from("texts").update(fields).eq("id", id));
    update(fields);
  }

  async function remove() {
    if (!text || !confirm(`Delete “${text.title}”, its chunks, cards and their history? This can't be undone.`)) return;
    try {
      const items = must(await supabase.from("items").select("audio_path, image_path, mnemonic_image_path").eq("text_id", id));
      must(await supabase.from("texts").delete().eq("id", id));
      await removeMedia([
        text.media_path,
        ...text.sentences.flatMap((s) => [s.audio_path, s.image_path]),
        ...(items ?? []).flatMap((i) => [i.audio_path, i.image_path, i.mnemonic_image_path]),
      ]);
      router.replace(back);
    } catch (e) {
      setErr(errText(e));
    }
  }

  const back = text?.collection_id ? `/library/${text.collection_id}` : "/library";
  if (!text) return err ? <ErrorNote message={err} onRetry={load} /> : <p className="text-sm text-muted">Loading…</p>;
  const tabs = TABS.filter((t) => !("videoOnly" in t) || text.source_type === "video");

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href={back} className="text-sm text-muted hover:text-foreground">← {text.collection_id ? "Collection" : "Library"}</Link>
          <h1 className="h1">{text.title}</h1>
          <p className="text-sm text-muted">
            {text.status === "new" && "Not studied yet — read & listen first, then its cards unlock."}
            {text.status === "studied" && "Studied. Keep repeating until you can recite it."}
            {text.status === "memorized" && "★ Known by heart — an anchor text."}
          </p>
        </div>
        {!editing && (
          <div className="flex gap-2">
            <button className="btn" onClick={() => setEditing(true)}>Edit</button>
            <button className="btn btn-danger" onClick={remove}>Delete</button>
          </div>
        )}
      </div>
      <ErrorNote message={err} />

      {editing ? (
        <EditText text={text} onSaved={setText} onClose={() => setEditing(false)} />
      ) : (
        <>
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
          {tab === "read" && <ReadListen text={text} update={update} patch={patch} onStudied={() => setTab("chunks")} />}
          {tab === "scene" && <ScenePasses text={text} update={update} />}
          {tab === "aloud" && <ReadAloud text={text} />}
          {tab === "dictation" && <Dictation text={text} update={update} />}
          {tab === "recite" && <Recite text={text} update={update} />}
          {tab === "chunks" && <Chunks text={text} />}
          {text.catalog_text_id && <Credits id={text.catalog_text_id} />}
        </>
      )}
    </div>
  );
}
