"use client";

import { AudioLines, ImagePlus, Lightbulb } from "lucide-react";
import { useState } from "react";
import { useApp } from "@/components/AppShell";
import { AudioButton, ErrorNote, MediaImage, NATIVE, errText } from "@/components/ui";
import { patchItem, stale } from "@/lib/cache";
import { useDraft } from "@/lib/drafts";
import { useT } from "@/lib/i18n";
import { generateItemAudio, generateItemImage } from "@/lib/items";
import { removeMedia } from "@/lib/media";
import { askForKey, getApiKey } from "@/lib/openrouter";
import { supabase, must } from "@/lib/supabase";
import type { QueueCard } from "@/lib/srs";
import type { Item } from "@/lib/types";
import { lineOf } from "@/lib/voices";

type Making = "voice" | "meaning" | "mnemonic";

/**
 * Edit a chunk and do the encoding work: write your own mnemonic, then let the
 * app render it (and a meaning image) in your image style, and voice the chunk.
 * What you write shows at once; drawings and voices are made while you go on.
 */
export default function ItemEditor({ item, onChange }: { item: QueueCard["item"]; onChange: (i: Item) => void }) {
  const t = useT();
  const { userId, settings, langs } = useApp();
  const [draft, setDraft] = useState({ target: item.target, meaning: item.meaning });
  // The mnemonic is the part that takes effort: it survives closing the app.
  const [mnemonic, setMnemonic, mnemonicSaved] = useDraft(`mnemonic.${item.id}`, item.mnemonic ?? "");
  const [making, setMaking] = useState<Partial<Record<Making, true>>>({});
  const [err, setErr] = useState<string | null>(null);

  const dirty =
    draft.target !== item.target ||
    draft.meaning !== item.meaning ||
    mnemonic !== (item.mnemonic ?? "");

  /** Shown now, saved behind. Returns the card as it will be, once it is saved. */
  async function save(): Promise<Item> {
    if (!dirty) return item;
    // The old recording no longer says what the card says.
    const reworded = draft.target.trim() !== item.target;
    const fields = {
      target: draft.target.trim(),
      meaning: draft.meaning.trim(),
      mnemonic: mnemonic.trim() || null,
      ...(reworded ? { audio_path: null, audio_path_2: null } : {}),
    };
    const next = { ...item, ...fields };
    onChange(next);
    patchItem(item.id, fields);
    try {
      must(await supabase.from("items").update(fields).eq("id", item.id));
    } catch (e) {
      onChange(item);
      patchItem(item.id, item);
      throw e;
    }
    mnemonicSaved(fields.mnemonic ?? "");
    stale(["queue"]);
    if (reworded) void removeMedia([item.audio_path, item.audio_path_2]).catch(() => {});
    return next;
  }

  async function make(what: Making) {
    if (!askForKey()) return;
    setErr(null);
    setMaking((m) => ({ ...m, [what]: true }));
    try {
      const fresh = await save();
      const made = what === "voice"
        ? await generateItemAudio(userId, fresh, settings, langs.targetCode)
        : { [what === "meaning" ? "image_path" : "mnemonic_image_path"]: await generateItemImage(userId, fresh, settings, what) };
      onChange({ ...fresh, ...made });
      stale(["queue"]);
    } catch (e) {
      setErr(errText(e));
    } finally {
      setMaking((m) => ({ ...m, [what]: undefined }));
    }
  }

  function keep() {
    setErr(null);
    save().then((i) => { if (!i.audio_path && getApiKey()) void make("voice"); }, (e) => setErr(errText(e)));
  }

  /** The place of a picture shows as soon as it is asked for. */
  const drawing = (what: "meaning" | "mnemonic", path: string | null, alt: string) =>
    making[what] ? <div role="status" aria-label={t("busy.drawing")} className="mx-auto flex size-48 animate-pulse items-center justify-center rounded-2xl bg-foreground/5 text-muted"><ImagePlus className="size-10" /></div> : <MediaImage path={path} alt={alt} className="mx-auto size-48" />;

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
        {drawing("mnemonic", item.mnemonic_image_path, "")}
        <button className="btn w-full" disabled={making.mnemonic || !mnemonic.trim()} onClick={() => void make("mnemonic")}>
          <ImagePlus className="size-5" /> {t(making.mnemonic ? "busy.drawing" : item.mnemonic_image_path ? "draw.again" : "draw")}
        </button>
      </section>

      <button className="btn btn-primary btn-big" disabled={!dirty || !draft.target.trim()} onClick={keep}>{t("save")}</button>
      <ErrorNote message={err} />

      <div className="flex items-center gap-2">
        <AudioButton of={item} line={lineOf(item)} />
        <button className="btn flex-1" disabled={making.voice} onClick={() => void make("voice")}>
          <AudioLines className="size-5" /> {t(making.voice ? "busy.voice" : item.audio_path ? "voice.again" : "voice.make")}
        </button>
      </div>
      <button className="btn w-full" disabled={making.meaning} onClick={() => void make("meaning")}>
        <ImagePlus className="size-5" /> {t(making.meaning ? "busy.drawing" : item.image_path ? "draw.again" : "draw.meaning")}
      </button>
      {drawing("meaning", item.image_path, item.meaning)}
    </div>
  );
}
