"use client";

import { AudioLines, Brush, Images, Lightbulb, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import { AudioButton, ErrorNote, FileInput, MediaImage, NATIVE, errText } from "@/components/ui";
import { patchItem, stale } from "@/lib/cache";
import { useDraft } from "@/lib/drafts";
import { useT } from "@/lib/i18n";
import { generateItemAudio, generateItemImage, keepItemImage, setItemImage, type PictureOf } from "@/lib/items";
import { removeMedia } from "@/lib/media";
import { askForKey, getApiKey } from "@/lib/openrouter";
import { supabase, must } from "@/lib/supabase";
import type { QueueCard } from "@/lib/srs";
import type { Item } from "@/lib/types";
import { lineOf } from "@/lib/voices";

type Making = "voice" | PictureOf;

/**
 * Edit a chunk and do the encoding work: its picture, your own mnemonic and its
 * voice. A picture can be one of your photos or drawn by the app in your style.
 * What you write shows at once; pictures and voices are made while you go on.
 */
export default function ItemEditor({ item, onChange }: { item: QueueCard["item"]; onChange: (i: Item) => void }) {
  const t = useT();
  const { userId, settings, langs } = useApp();
  const [draft, setDraft] = useState({ target: item.target, meaning: item.meaning });
  // The mnemonic is the part that takes effort: it survives closing the app.
  const [mnemonic, setMnemonic, mnemonicSaved] = useDraft(`mnemonic.${item.id}`, item.mnemonic ?? "");
  const [making, setMaking] = useState<Partial<Record<Making, true>>>({});
  /** Shown next to what went wrong, or it wouldn't be seen. */
  const [err, setErr] = useState<{ of: Making | "text"; message: string } | null>(null);
  /** Two things can be on their way at once: the last one must not undo the first. */
  const latest = useRef(item);
  useEffect(() => void (latest.current = item));

  const dirty =
    draft.target !== item.target ||
    draft.meaning !== item.meaning ||
    mnemonic !== (item.mnemonic ?? "");

  /** Shown now, saved behind. Returns the card as it will be, once it is saved. */
  async function save(): Promise<Item> {
    if (!dirty || !draft.target.trim()) return item;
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

  async function make(what: Making, job: (fresh: Item) => Promise<Partial<Item>>) {
    setErr(null);
    setMaking((m) => ({ ...m, [what]: true }));
    try {
      const made = await job(await save());
      onChange({ ...latest.current, ...made });
      stale(["queue"]);
    } catch (e) {
      setErr({ of: what, message: errText(e) });
    } finally {
      setMaking((m) => ({ ...m, [what]: undefined }));
    }
  }

  const speak = () => make("voice", (i) => generateItemAudio(userId, i, settings, langs.targetCode));

  function keep() {
    setErr(null);
    save().then((i) => { if (!i.audio_path && getApiKey()) void speak(); }, (e) => setErr({ of: "text", message: errText(e) }));
  }

  /** What there is, and the two ways of getting another: drawn, or one of yours, which needs no AI. */
  const picture = (of: PictureOf, path: string | null, alt: string, canDraw = true) => (
    <>
      {making[of] ? (
        <div role="status" aria-label={t("loading")} className="mx-auto flex size-48 animate-pulse items-center justify-center rounded-2xl bg-foreground/5 text-muted"><Images className="size-10" /></div>
      ) : path && (
        <div className="relative mx-auto w-fit max-w-full">
          <MediaImage path={path} alt={alt} className="h-48 w-auto min-w-24 max-w-full" />
          <button type="button" aria-label={t("picture.remove")} className="btn btn-icon absolute end-1.5 top-1.5" onClick={() => confirm(t("picture.removeAsk")) && void make(of, (i) => setItemImage(i, of, null))}><X className="size-5" strokeWidth={3} /></button>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label className="btn cursor-pointer px-2 has-disabled:pointer-events-none has-disabled:opacity-40">
          <Images className="size-5" /> {t("picture.mine")}
          <FileInput accept="image/*" disabled={making[of]} onFile={(photo) => void make(of, (i) => keepItemImage(userId, i, photo, of))} />
        </label>
        <button type="button" className="btn px-2" disabled={making[of] || !canDraw} onClick={() => askForKey() && void make(of, (i) => generateItemImage(userId, i, settings, of))}>
          <Brush className="size-5" /> {t(path ? "draw.again" : "draw")}
        </button>
      </div>
      {err?.of === of && <ErrorNote message={err.message} />}
    </>
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3">
        <label><span className="label">{langs.targetNative}</span>
          <input {...NATIVE} className="input text-lg font-extrabold" lang={langs.targetCode} value={draft.target} onChange={(e) => setDraft({ ...draft, target: e.target.value })} /></label>
        <label><span className="label">{langs.baseNative}</span>
          <input className="input text-lg" value={draft.meaning} onChange={(e) => setDraft({ ...draft, meaning: e.target.value })} /></label>
      </div>

      <section className="panel space-y-3">
        <h2 className="flex items-center gap-2 font-black"><Images className="size-6 text-listen" /> {t("picture.title")}</h2>
        {picture("meaning", item.image_path, item.meaning)}
      </section>

      <section className="space-y-3 rounded-2xl bg-accent-soft p-4">
        <h2 className="flex items-center gap-2 font-black"><Lightbulb className="size-6 text-recite" /> {t("mnemonic.title")}</h2>
        <p className="text-sm">{t("mnemonic.how", { word: draft.target, meaning: draft.meaning })}</p>
        <textarea className="input min-h-20" aria-label={t("mnemonic.title")} value={mnemonic} onChange={(e) => setMnemonic(e.target.value)} />
        {picture("mnemonic", item.mnemonic_image_path, "", !!mnemonic.trim())}
      </section>

      <button className="btn btn-primary btn-big" disabled={!dirty || !draft.target.trim()} onClick={keep}>{t("save")}</button>
      {(err?.of === "text" || err?.of === "voice") && <ErrorNote message={err.message} />}

      <div className="flex items-center gap-2">
        <AudioButton of={item} line={lineOf(item)} />
        <button className="btn flex-1" disabled={making.voice} onClick={() => askForKey() && void speak()}>
          <AudioLines className="size-5" /> {t(making.voice ? "busy.voice" : item.audio_path ? "voice.again" : "voice.make")}
        </button>
      </div>
    </div>
  );
}
