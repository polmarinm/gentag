"use client";

import { Camera, Check, Clapperboard, ClipboardPaste, FilePlus, RotateCcw, Route, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/components/AppShell";
import Trim from "@/components/clip/Trim";
import Working from "@/components/clip/Working";
import { StillScreen } from "@/components/learn/parts";
import { ErrorNote, errText, Loading, NATIVE, Switch, TopBar } from "@/components/ui";
import { transcribePhoto } from "@/lib/ai";
import { addClip, type Stage } from "@/lib/clip";
import { shapeOf, type Piece, type Shape } from "@/lib/cut";
import { hasDraft, useDraft } from "@/lib/drafts";
import { useT, type Key } from "@/lib/i18n";
import { textDir } from "@/lib/languages";
import { blobToDataUrl, shrink, uploadMedia } from "@/lib/media";
import { notify } from "@/lib/notice";
import { askForKey, findApiKey } from "@/lib/openrouter";
import { joinPath } from "@/lib/path";
import { titleOf } from "@/lib/sentences";
import { createText, prepareText } from "@/lib/texts";
import { track } from "@/lib/track";

/** A recording on its way in: its file, an address to play it from, and what it is like. */
type Recording = { file: File; url: string; shape: Shape; before?: Piece };

export default function NewTextPage() {
  const t = useT();
  const router = useRouter();
  const { userId, settings, langs, profile } = useApp();
  /** Null: still choosing what to bring. */
  const [source, setSource] = useState<"paste" | "photo" | null>(() => (hasDraft("new") ? "paste" : null));
  const [title, setTitle, clearTitle] = useDraft("new-title");
  const [content, setContent, clearContent] = useDraft("new");
  /** The same through every retry, so a text is never saved twice. */
  const [textId] = useState(() => crypto.randomUUID());
  const [uploaded, setUploaded] = useState<string | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [addToPath, setAddToPath] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const url = useRef<string | null>(null);
  useEffect(() => () => void (url.current && URL.revokeObjectURL(url.current)), []);

  async function openRecording(file: File) {
    if (!askForKey()) return;
    setErr(null);
    setBusy(t("loading"));
    try {
      const shape = await shapeOf(file);
      if (url.current) URL.revokeObjectURL(url.current);
      url.current = URL.createObjectURL(file);
      setRecording({ file, url: url.current, shape });
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(null);
    }
  }

  async function keep(piece: Piece) {
    if (!recording) return;
    setErr(null);
    // If something fails, it is still chosen.
    setRecording({ ...recording, before: piece });
    const started = Date.now();
    try {
      const text = await addClip({ id: textId, file: recording.file, piece }, { userId, settings, langs, pathStart: profile.path_start }, setStage);
      track("clip_added", { seconds: Math.round(piece.to - piece.from), video: piece.video, lines: text.sentences.length, ms: Date.now() - started });
      router.replace(`/texts/${text.id}/check`);
    } catch (e) {
      setErr(errText(e));
      setStage(null);
    }
  }

  async function readPhoto(file: File) {
    if (!askForKey()) return;
    setSource("photo");
    setPhoto(file);
    setUploaded(null);
    setErr(null);
    setBusy(t("busy.photo"));
    try {
      const small = await shrink(file, 2000, 0.9);
      setContent(await transcribePhoto(settings.models.vision, await blobToDataUrl(small.blob), langs));
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    setErr(null);
    try {
      let mediaPath = uploaded;
      if (photo && !mediaPath) {
        setBusy(t("busy.uploading"));
        const { blob, ext } = await shrink(photo, 1600, 0.8);
        mediaPath = await uploadMedia(userId, "photos", blob, ext);
        setUploaded(mediaPath);
      }
      setBusy(t("busy.saving"));
      const text = await createText({ id: textId, title: title.trim() || titleOf(content), content, source: photo ? "photo" : "paste", mediaPath }, langs.targetCode);
      clearTitle();
      clearContent();
      // The text is safe. Now, all it needs to be studied like Gentag's own;
      // whatever fails can be completed from the text itself.
      if (addToPath) await joinPath(text.id, langs, profile.path_start).catch(() => {});
      if (await findApiKey()) {
        setBusy(t("busy.preparing"));
        const failed = await prepareText(text, settings, langs);
        if (failed) notify(errText(failed));
      }
      router.replace(`/texts/${text.id}`);
    } catch (e) {
      setErr(errText(e));
      setBusy(null);
    }
  }

  /** Back to choosing. What is written stays, and comes back with "Text". */
  function another() {
    setErr(null);
    setPhoto(null);
    setUploaded(null);
    setSource(null);
  }

  if (recording)
    return (
      <StillScreen>
        {stage ? (
          <Working stage={stage} />
        ) : (
          <>
            {err && <div className="pt-3"><ErrorNote message={err} /></div>}
            <Trim {...recording} onBack={() => setRecording(null)} onDone={keep} />
          </>
        )}
      </StillScreen>
    );

  // If the reading fails, it can still be typed.
  const ready = source === "paste" || !!content || !!err;
  return (
    <div className="space-y-5">
      <TopBar title={t("texts.add")} back="/texts" />
      <ErrorNote message={err} />
      {!source && !busy && (
        // At the bottom, where the thumb is.
        <div className="flex min-h-[calc(100dvh-14.5rem-env(safe-area-inset-bottom))] flex-col justify-end gap-3">
          <p className="text-lg font-bold text-muted">{t("new.from")}</p>
          <Way icon={Clapperboard} label="new.clip" how="new.clipHow" accept="video/*,audio/*" onFile={openRecording} main />
          <Way icon={Camera} label="new.photo" how="new.photoWhat" accept="image/*" onFile={readPhoto} />
          <Way icon={ClipboardPaste} label="new.paste" how="new.pasteWhat" onClick={() => setSource("paste")} />
        </div>
      )}

      {source === "photo" && photo && !busy && !content && <button className="btn w-full" onClick={() => readPhoto(photo)}><RotateCcw className="size-5" /> {t("retry")}</button>}
      {source && ready && (
        <>
          <textarea {...NATIVE} className="input min-h-52 text-lg leading-8 [@media(max-height:700px)]:min-h-32" dir={textDir(langs.targetCode)} lang={langs.targetCode} value={content} onChange={(e) => setContent(e.target.value)}
            placeholder={t("new.pasteHere", { language: langs.targetNative })} aria-label={t("new.pasteHere", { language: langs.targetNative })} />
          <input className="input min-h-14 text-lg font-extrabold" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={titleOf(content) || t("text.title")} aria-label={t("text.title")} />
          <Switch on={addToPath} icon={Route} label={t("path.add")} onChange={setAddToPath} />
        </>
      )}

      {busy && <Loading label={busy} />}
      {source && ready && !busy && (
        <>
          <button className="btn btn-primary btn-big" disabled={!content.trim()} onClick={save}><Check className="size-6" strokeWidth={3} /> {t("save")}</button>
          <button className="btn w-full" onClick={another}><FilePlus className="size-5" /> {t("new.another")}</button>
        </>
      )}
    </div>
  );
}

/** One of the ways of bringing something: a whole row to press. With `accept`, it opens the phone's own chooser. */
function Way({ icon: Icon, label, how, accept, onFile, onClick, main = false }: {
  icon: LucideIcon; label: Key; how: Key; accept?: string; onFile?: (file: File) => void; onClick?: () => void; main?: boolean;
}) {
  const t = useT();
  const look = `btn w-full cursor-pointer justify-start gap-4 px-5 text-start ${main ? "btn-primary min-h-36" : "min-h-24"}`;
  const inside = (
    <>
      <Icon className={`shrink-0 ${main ? "size-14" : "size-10 text-accent"}`} aria-hidden />
      <span className="min-w-0">
        <span className={`block font-black ${main ? "text-2xl" : "text-xl"}`}>{t(label)}</span>
        <span className={`block text-base font-bold leading-snug ${main ? "opacity-80" : "text-muted"}`}>{t(how)}</span>
      </span>
    </>
  );
  if (!accept) return <button type="button" className={look} onClick={onClick}>{inside}</button>;
  return (
    <label className={look}>
      {inside}
      <input type="file" className="sr-only" accept={accept}
        onChange={(e) => {
          const file = e.target.files?.[0];
          // The same one can be chosen again.
          e.target.value = "";
          if (file) onFile?.(file);
        }} />
    </label>
  );
}
