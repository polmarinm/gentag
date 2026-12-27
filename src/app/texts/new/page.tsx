"use client";

import { Camera, Check, Clapperboard, ClipboardPaste, RotateCcw, Route, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/AppShell";
import { ErrorNote, errText, Loading, NATIVE, Switch, TopBar } from "@/components/ui";
import { transcribePhoto } from "@/lib/ai";
import { useDraft } from "@/lib/drafts";
import { useT } from "@/lib/i18n";
import { textDir, whisperCode } from "@/lib/languages";
import { blobToDataUrl, extractAudioWav, shrink, uploadMedia } from "@/lib/media";
import { getApiKey, transcribe } from "@/lib/openrouter";
import { joinPath } from "@/lib/path";
import { splitSegments, titleOf } from "@/lib/sentences";
import { createText, prepareText } from "@/lib/texts";
import type { Segment } from "@/lib/types";

type Source = "paste" | "photo" | "video";
const MAX_VIDEO_MB = 50;
const SOURCES = [
  { id: "paste", icon: ClipboardPaste, label: "new.paste" },
  { id: "photo", icon: Camera, label: "new.photo" },
  { id: "video", icon: Clapperboard, label: "new.video" },
] as const;

export default function NewTextPage() {
  const t = useT();
  const router = useRouter();
  const { userId, settings, langs, profile } = useApp();
  const [source, setSource] = useState<Source>("paste");
  const [title, setTitle, clearTitle] = useDraft("new-title");
  const [content, setContent, clearContent] = useDraft("new");
  /** The same through every retry, so a text is never saved twice. */
  const [textId] = useState(() => crypto.randomUUID());
  const [uploaded, setUploaded] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [segments, setSegments] = useState<Segment[] | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [addToPath, setAddToPath] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  function pick(next: Source) {
    setSource(next);
    setFile(null);
    setUploaded(null);
    setSegments(null);
    setErr(null);
  }

  async function transcribeFile(file: File) {
    setErr(null);
    try {
      if (source === "photo") {
        setStep(t("busy.photo"));
        const small = await shrink(file, 2000, 0.9);
        setContent(await transcribePhoto(settings.models.vision, await blobToDataUrl(small.blob), langs));
      } else {
        if (file.size > MAX_VIDEO_MB * 1024 * 1024) throw new Error(t("err.videoSize", { mb: MAX_VIDEO_MB }));
        setStep(t("busy.listening"));
        const wav = await extractAudioWav(file);
        const said = await transcribe(settings.models.stt, wav, "scene.wav", {
          language: whisperCode(langs.targetCode),
          withSegments: true,
        });
        const lines = splitSegments(said.segments ?? [], said.words ?? [], langs.targetCode);
        setContent(lines.length ? lines.map((x) => x.text).join("\n") : said.text);
        setSegments(lines.length ? lines : null);
      }
    } catch (e) {
      setErr(errText(e));
    } finally {
      setStep(null);
    }
  }

  async function save() {
    setErr(null);
    try {
      let mediaPath = uploaded;
      if (file && source !== "paste" && !mediaPath) {
        setStep(t("busy.uploading"));
        const { blob, ext } = source === "video" ? { blob: file, ext: file.name.split(".").pop() || "mp4" } : await shrink(file, 1600, 0.8);
        mediaPath = await uploadMedia(userId, source === "video" ? "videos" : "photos", blob, ext);
        setUploaded(mediaPath);
      }
      setStep(t("busy.saving"));
      const isAudio = source === "video" && !!file?.type.startsWith("audio");
      const text = await createText(
        { id: textId, title: title.trim() || titleOf(content), content, source: isAudio ? "audio" : source, mediaPath, segments },
        langs.targetCode,
      );
      clearTitle();
      clearContent();
      // The text is safe. Now, all it needs to be studied like Gentag's own;
      // whatever fails can be completed from the text itself.
      if (addToPath) await joinPath(text.id, langs, profile.path_start).catch(() => {});
      if (getApiKey()) {
        setStep(t("busy.preparing"));
        await prepareText(text, settings, langs);
      }
      router.replace(`/texts/${text.id}`);
    } catch (e) {
      setErr(errText(e));
      setStep(null);
    }
  }

  // If the reading fails, it can still be typed.
  const ready = source === "paste" || !!content || !!segments || !!err;
  return (
    <div className="space-y-5">
      <TopBar title={t("texts.add")} back="/texts" />

      <div className="grid grid-cols-3 gap-2" role="group" aria-label={t("new.from")}>
        {SOURCES.map(({ id, icon: Icon, label }) => (
          <button key={id} aria-pressed={source === id} disabled={!!step} onClick={() => pick(id)}
            className={`btn flex-col gap-1 py-3 ${source === id ? "btn-primary" : ""}`}>
            <Icon className="size-8" /> {t(label)}
          </button>
        ))}
      </div>

      {source !== "paste" && (
        <div className="space-y-3">
          <label className={`btn btn-big cursor-pointer flex-col gap-1 border-dashed py-6 ${step ? "pointer-events-none opacity-40" : ""}`}>
            <Upload className="size-9 text-accent" />
            <span className="max-w-full truncate">{file?.name ?? t(source === "photo" ? "new.choosePhoto" : "new.chooseVideo")}</span>
            <input type="file" className="sr-only" accept={source === "photo" ? "image/*" : "video/*,audio/*"}
              onChange={(e) => {
                const chosen = e.target.files?.[0] ?? null;
                setFile(chosen);
                setUploaded(null);
                setSegments(null);
                if (chosen) void transcribeFile(chosen);
              }} />
          </label>
          <p className="text-center text-sm text-muted">{t(source === "photo" ? "new.photoHow" : "new.videoHow", { mb: MAX_VIDEO_MB })}</p>
          {file && !step && !content && <button className="btn w-full" onClick={() => transcribeFile(file)}><RotateCcw className="size-5" /> {t("retry")}</button>}
        </div>
      )}

      {ready && (
        <>
          <textarea {...NATIVE} className="input min-h-52 text-lg leading-8" dir={textDir(langs.targetCode)} lang={langs.targetCode} value={content} onChange={(e) => setContent(e.target.value)}
            placeholder={t("new.pasteHere", { language: langs.targetNative })} aria-label={t("new.pasteHere", { language: langs.targetNative })} />
          {segments && <p className="text-sm text-muted">{t("new.lines", { n: segments.length })}</p>}
          <input className="input min-h-14 text-lg font-extrabold" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={titleOf(content) || t("text.title")} aria-label={t("text.title")} />
          <Switch on={addToPath} icon={Route} label={t("path.add")} onChange={setAddToPath} />
        </>
      )}

      {step && <Loading label={step} />}
      <ErrorNote message={err} />
      {ready && !step && (
        <button className="btn btn-primary btn-big" disabled={!content.trim()} onClick={save}><Check className="size-6" strokeWidth={3} /> {t("save")}</button>
      )}
    </div>
  );
}
