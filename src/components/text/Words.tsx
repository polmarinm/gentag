"use client";

import { useQuery } from "@tanstack/react-query";
import { AudioLines, Images, Lightbulb, Plus, Sparkles } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/AppShell";
import { AudioButton, ErrorNote, errText, FileInput, Loading, NATIVE } from "@/components/ui";
import { cache, keys, optimistic } from "@/lib/cache";
import { createItems, itemsQuery, keepItemImage, linkToSentences, voiceItems, type ItemWithCards } from "@/lib/items";
import { useT } from "@/lib/i18n";
import { askForKey } from "@/lib/openrouter";
import { addWords } from "@/lib/ready";
import { LEECH_LAPSES } from "@/lib/srs";
import type { TextProps } from "./props";

/** The words of a text. They look after themselves: each comes back in the reviews when it is about to be forgotten. */
export default function Words({ text }: Pick<TextProps, "text">) {
  const t = useT();
  const { userId, settings, langs } = useApp();
  const { data: items, error } = useQuery(itemsQuery(text.id));
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [target, setTarget] = useState("");
  const [meaning, setMeaning] = useState("");
  const [photo, setPhoto] = useState<{ file: File; url: string } | null>(null);
  useEffect(() => () => void (photo && URL.revokeObjectURL(photo.url)), [photo]);

  async function run(label: string, job: () => Promise<unknown>) {
    if (!askForKey()) return;
    setErr(null);
    setBusy(label);
    await job().catch((e) => setErr(errText(e)));
    setBusy(null);
  }

  function add() {
    const typed = { target: target.trim(), meaning: meaning.trim() };
    if (!typed.target || !typed.meaning) return;
    setErr(null);
    const [chunk] = linkToSentences([{ id: crypto.randomUUID(), ...typed }], text.sentences);
    // Ready for the next one: this one is already in the list.
    setTarget("");
    setMeaning("");
    setPhoto(null);
    const shown = { ...chunk, text_id: text.id, position: 0, cards: [], mnemonic: null, audio_path: null, audio_path_2: null } as unknown as ItemWithCards;
    optimistic(
      [keys.items(text.id)],
      () => cache.setQueryData<ItemWithCards[]>(keys.items(text.id), (all = []) => [...all, shown]),
      async () => {
        const [made] = await createItems(userId, text.id, [chunk], settings, langs.targetCode);
        // The word is already saved: if only the photo fails, it isn't written again.
        if (made && photo) await keepItemImage(userId, made, photo.file, "meaning").catch((e) => setErr(errText(e)));
      },
    ).catch((e) => {
      setErr(errText(e));
      setTarget((now) => now || typed.target);
      setMeaning((now) => now || typed.meaning);
    });
  }

  if (!items) return error ? <ErrorNote message={errText(error)} /> : <Loading />;
  const silent = items.filter((i) => !i.audio_path);
  return (
    <div className="space-y-4">
      <p className="text-center font-bold text-muted">{t("words.how")}</p>
      <div className="grid grid-cols-1 gap-2">
        {items.map((it) => {
          const rec = it.cards.find((c) => c.direction === "recognition");
          const from = text.sentences.find((s) => s.id === it.sentence_id);
          const lapses = Math.max(0, ...it.cards.map((c) => c.lapses));
          return (
            <div key={it.id} className="panel flex items-center gap-3 p-2.5">
              <AudioButton of={it} line={from && { ...from, media_path: text.media_path }} />
              <Link href={`/items/${it.id}`} className="min-w-0 flex-1 leading-tight">
                <span lang={langs.targetCode} className="block font-extrabold">{it.target}</span>
                <span className="block text-sm text-muted">{it.meaning}</span>
              </Link>
              {it.mnemonic && <Lightbulb className="size-5 text-recite" />}
              <Strength state={rec?.state ?? 0} hard={lapses >= LEECH_LAPSES} both={it.cards.some((c) => c.direction === "production")} />
            </div>
          );
        })}
      </div>

      {!items.length && <button className="btn w-full" onClick={() => run(t("busy.thinking"), () => addWords(text, { userId, settings, langs }))} disabled={!!busy}><Sparkles className="size-5 text-recite" /> {t("words.find")}</button>}
      {silent.length > 0 && (
        <button className="btn w-full" disabled={!!busy} onClick={() => run(t("busy.voice"), async () => {
          const failed = await voiceItems(userId, silent, settings, langs.targetCode);
          if (failed) setErr(t("err.noVoice", { n: failed }));
        })}><AudioLines className="size-5" /> {t("text.addVoice", { n: silent.length })}</button>
      )}
      {busy && <p role="status" className="text-center text-sm font-bold text-muted">{busy}</p>}
      <ErrorNote message={err} />

      <form className="grid grid-cols-1 gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <div className="grid grid-cols-2 gap-2">
          <input {...NATIVE} className="input" lang={langs.targetCode} placeholder={langs.targetNative} aria-label={langs.targetNative} value={target} onChange={(e) => setTarget(e.target.value)} />
          <input className="input" placeholder={langs.baseNative} aria-label={langs.baseNative} value={meaning} onChange={(e) => setMeaning(e.target.value)} />
        </div>
        <div className="flex gap-2">
          <label className="btn btn-icon relative cursor-pointer overflow-hidden" title={t("picture.add")}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {photo ? <img src={photo.url} alt="" className="absolute inset-0 size-full object-cover" /> : <Images className="size-6" aria-hidden />}
            <span className="sr-only">{t("picture.add")}</span>
            <FileInput accept="image/*" onFile={(file) => setPhoto({ file, url: URL.createObjectURL(file) })} />
          </label>
          <button className="btn flex-1" disabled={!target.trim() || !meaning.trim()}><Plus className="size-5" /> {t("words.add")}</button>
        </div>
      </form>
    </div>
  );
}

/** Three bars: new, learning, known. Red when it keeps slipping. */
function Strength({ state, hard, both }: { state: number; hard: boolean; both: boolean }) {
  const t = useT();
  const lit = state === 0 ? 0 : state === 2 ? (both ? 3 : 2) : 1;
  return (
    <span className="flex items-end gap-0.5 pe-1" role="img" aria-label={hard ? t("cards.hard") : `${lit}/3`}>
      {[1, 2, 3].map((n) => <span key={n} className={`w-1.5 rounded-full ${["h-2", "h-3.5", "h-5"][n - 1]} ${n <= lit ? (hard ? "bg-danger" : "bg-accent") : "bg-border"}`} />)}
    </span>
  );
}
