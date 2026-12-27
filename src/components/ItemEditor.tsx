"use client";

import { AudioLines, ImagePlus, Lightbulb } from "lucide-react";
import { useState } from "react";
import { useApp } from "@/components/AppShell";
import { AudioButton, ErrorNote, MediaImage, NATIVE, errText } from "@/components/ui";
import { useDraft } from "@/lib/drafts";
import { useT, type Key } from "@/lib/i18n";
import { generateItemAudio, generateItemImage } from "@/lib/items";
import { removeMedia } from "@/lib/media";
import { getApiKey } from "@/lib/openrouter";
import { supabase, must } from "@/lib/supabase";
import type { Item } from "@/lib/types";

/**
 * Edit a chunk and do the encoding work: write your own mnemonic, then let the
 * app render it (and a meaning image) in your image style, and voice the chunk.
 */
export default function ItemEditor({ item, onChange }: { item: Item; onChange: (i: Item) => void }) {
  const t = useT();
  const { userId, settings, langs } = useApp();
  const [draft, setDraft] = useState({ target: item.target, meaning: item.meaning });
  // The mnemonic is the part that takes effort: it survives closing the app.
  const [mnemonic, setMnemonic, mnemonicSaved] = useDraft(`mnemonic.${item.id}`, item.mnemonic ?? "");
  const [busy, setBusy] = useState<Key | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const dirty =
    draft.target !== item.target ||
    draft.meaning !== item.meaning ||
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
          mnemonic: mnemonic.trim() || null,
          ...(reworded ? { audio_path: null, audio_path_2: null } : {}),
        })
        .eq("id", item.id)
        .select()
        .single(),
    ) as Item;
    mnemonicSaved(updated.mnemonic ?? "");
    onChange(updated);
    if (reworded) await removeMedia([item.audio_path, item.audio_path_2]);
    return updated;
  }

  async function run(label: Key, fn: (fresh: Item) => Promise<unknown>) {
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
      <div className="grid grid-cols-1 gap-3">
        <label><span className="label">{langs.targetNative}</span>
          <input {...NATIVE} className="input text-lg font-extrabold" lang={langs.targetCode} value={draft.target} onChange={(e) => setDraft({ ...draft, target: e.target.value })} /></label>
        <label><span className="label">{langs.baseNative}</span>
          <input className="input text-lg" value={draft.meaning} onChange={(e) => setDraft({ ...draft, meaning: e.target.value })} /></label>
      </div>

      <section className="space-y-3 rounded-2xl bg-accent-soft p-4">
        <h2 className="flex items-center gap-2 font-black"><Lightbulb className="size-6 text-recite" /> {t("mnemonic.title")}</h2>
        <p className="text-sm">{t("mnemonic.how", { word: draft.target, meaning: draft.meaning })}</p>
        <textarea className="input min-h-20" aria-label={t("mnemonic.title")} value={mnemonic} onChange={(e) => setMnemonic(e.target.value)} />
        <MediaImage path={item.mnemonic_image_path} alt="" className="mx-auto size-48" />
        <button className="btn w-full" disabled={!!busy || !mnemonic.trim()} onClick={() => run("busy.drawing", (i) => generateItemImage(userId, i, settings, "mnemonic"))}>
          <ImagePlus className="size-5" /> {t(item.mnemonic_image_path ? "draw.again" : "draw")}
        </button>
      </section>

      <button className="btn btn-primary btn-big" disabled={!dirty || !!busy} onClick={() => run("busy.saving", async (i) => { if (!i.audio_path && getApiKey()) await generateItemAudio(userId, i, settings, langs.targetCode); })}>
        {t("save")}
      </button>
      {busy && <p role="status" className="text-center text-sm font-bold text-muted">{t(busy)}</p>}
      <ErrorNote message={err} />

      <div className="flex items-center gap-2">
        <AudioButton of={item} />
        <button className="btn flex-1" disabled={!!busy} onClick={() => run("busy.voice", (i) => generateItemAudio(userId, i, settings, langs.targetCode))}>
          <AudioLines className="size-5" /> {t(item.audio_path ? "voice.again" : "voice.make")}
        </button>
      </div>
      <button className="btn w-full" disabled={!!busy} onClick={() => run("busy.drawing", (i) => generateItemImage(userId, i, settings, "meaning"))}>
        <ImagePlus className="size-5" /> {t(item.image_path ? "draw.again" : "draw.meaning")}
      </button>
      <MediaImage path={item.image_path} alt={item.meaning} className="mx-auto size-48" />
    </div>
  );
}
