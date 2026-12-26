"use client";

import { useState } from "react";
import { useApp } from "@/components/AppShell";
import { AudioButton, ErrorNote, MediaImage, WhyButton, errText } from "@/components/ui";
import { useDraft } from "@/lib/drafts";
import { generateItemAudio, generateItemImage } from "@/lib/items";
import { removeMedia } from "@/lib/media";
import { supabase, must } from "@/lib/supabase";
import type { Item } from "@/lib/types";

/**
 * Edit a chunk and do the encoding work: write your own mnemonic, then let the
 * app render it (and a meaning image) in your image style, and voice the chunk.
 */
export default function ItemEditor({ item, onChange, compact = false }: { item: Item; onChange: (i: Item) => void; compact?: boolean }) {
  const { userId, settings, langs } = useApp();
  const [draft, setDraft] = useState({ target: item.target, meaning: item.meaning, context: item.context ?? "" });
  // The mnemonic is the part that takes effort: it survives closing the app.
  const [mnemonic, setMnemonic, mnemonicSaved] = useDraft(`mnemonic.${item.id}`, item.mnemonic ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const dirty =
    draft.target !== item.target ||
    draft.meaning !== item.meaning ||
    draft.context !== (item.context ?? "") ||
    mnemonic !== (item.mnemonic ?? "");

  async function reload() {
    onChange(must(await supabase.from("items").select("*").eq("id", item.id).single()) as Item);
  }

  async function save(): Promise<Item> {
    // The old recording no longer says what the card says.
    const reworded = draft.target.trim() !== item.target;
    const updated = must(
      await supabase
        .from("items")
        .update({
          target: draft.target.trim(),
          meaning: draft.meaning.trim(),
          context: draft.context.trim() || null,
          mnemonic: mnemonic.trim() || null,
          ...(reworded ? { audio_path: null } : {}),
        })
        .eq("id", item.id)
        .select()
        .single(),
    ) as Item;
    mnemonicSaved(updated.mnemonic ?? "");
    onChange(updated);
    if (reworded) await removeMedia([item.audio_path]);
    return updated;
  }

  async function run(label: string, fn: (fresh: Item) => Promise<unknown>) {
    setBusy(label);
    setErr(null);
    try {
      const fresh = dirty ? await save() : item;
      await fn(fresh);
      await reload();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <label className="label">{langs.target}</label>
          <input className="input text-lg" value={draft.target} onChange={(e) => setDraft({ ...draft, target: e.target.value })} />
        </div>
        <div>
          <label className="label">Meaning ({langs.base})</label>
          <input className="input text-lg" value={draft.meaning} onChange={(e) => setDraft({ ...draft, meaning: e.target.value })} />
        </div>
      </div>
      {!compact && (
        <div>
          <label className="label">Context sentence</label>
          <input className="input" value={draft.context} onChange={(e) => setDraft({ ...draft, context: e.target.value })} />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <AudioButton path={item.audio_path} />
        <button className="btn btn-ghost text-muted" disabled={!!busy} onClick={() => run("Generating audio…", (i) => generateItemAudio(userId, i, settings))}>
          {item.audio_path ? "Regenerate audio" : "Generate audio"}
        </button>
      </div>

      {settings.mnemonicMode !== "off" && (
        <div className="panel space-y-3 bg-accent-soft/30">
          <div>
            <label className="label">Your mnemonic</label>
            <textarea
              className="input min-h-20"
              placeholder={`A vivid scene with something that SOUNDS like the start of “${draft.target}” doing something that MEANS “${draft.meaning}”. Funny, absurd, emotional or violent works best.`}
              value={mnemonic}
              onChange={(e) => setMnemonic(e.target.value)}
            />
          </div>
          <button
            className="btn"
            disabled={!!busy || !mnemonic.trim()}
            onClick={() => run("Rendering mnemonic…", (i) => generateItemImage(userId, i, settings, "mnemonic"))}
          >
            {item.mnemonic_image_path ? "Re-render mnemonic image" : "Render mnemonic image"}
          </button>
          <MediaImage path={item.mnemonic_image_path} alt="Mnemonic" className="h-48 w-48" />
        </div>
      )}

      <div className="space-y-2">
        <button className="btn" disabled={!!busy} onClick={() => run("Rendering image…", (i) => generateItemImage(userId, i, settings, "meaning"))}>
          {item.image_path ? "Re-render meaning image" : "Render meaning image"}
        </button>
        <MediaImage path={item.image_path} alt={item.meaning} className="h-48 w-48" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button className="btn btn-primary" disabled={!dirty || !!busy} onClick={() => run("Saving…", async (i) => { if (!i.audio_path) await generateItemAudio(userId, i, settings); })}>
          Save
        </button>
        {busy && <span className="text-sm text-muted">{busy}</span>}
      </div>
      <ErrorNote message={err} />
      {!compact && <WhyButton chunk={item.target} context={item.context} />}
    </div>
  );
}
