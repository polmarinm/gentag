/** From a piece of a recording to a text that can be learnt: what is said in it, when, and what is seen. */
import { cut, stillsOf, type Piece } from "./cut";
import { tr } from "./i18n";
import { whisperCode, type Langs } from "./languages";
import { extractAudioWav, removeMedia, uploadMedia } from "./media";
import { transcribe } from "./openrouter";
import { joinPath } from "./path";
import { linesOf, newSentence, splitSegments, titleOf, type ClipLine } from "./sentences";
import type { Settings } from "./settings";
import { createText } from "./texts";
import { eachOf } from "./voicing";

/** What is being done, and how much of it, from 0 to 1. */
export type Stage = { at: "cutting" | "listening" | "saving"; share: number };

/** Writes down what is said in a clip. */
async function listen(clip: Blob, settings: Settings, langs: Langs, seconds: number): Promise<ClipLine[]> {
  const said = await transcribe(settings.models.stt, await extractAudioWav(clip), "clip.wav", { language: whisperCode(langs.targetCode), withSegments: true });
  if (said.words?.length) return linesOf(said.words, langs.targetCode);
  // Some only say what, and not when: then the time goes by how long each sentence is.
  const segments = said.segments?.length ? said.segments : [{ start: 0, end: seconds, text: said.text }];
  return splitSegments(segments, langs.targetCode).map((s) => ({ content: s.text, start: s.start, end: s.end, words: [] }));
}

/** Saves it whole before anyone looks at it: closing the app from then on loses nothing. */
export async function addClip(
  { id, file, piece }: { id: string; file: Blob; piece: Piece },
  { userId, settings, langs, pathStart }: { userId: string; settings: Settings; langs: Langs; pathStart: number },
  onStage: (stage: Stage) => void,
) {
  onStage({ at: "cutting", share: 0 });
  const clip = await cut(file, piece, (share) => onStage({ at: "cutting", share }));
  onStage({ at: "listening", share: 0 });
  // Its upload doesn't need to wait for what is said in it.
  const upload = uploadMedia(userId, "videos", clip.blob, clip.ext);
  const uploaded = upload.catch(() => null);
  let lines: ClipLine[];
  try {
    lines = await listen(clip.blob, settings, langs, piece.to - piece.from);
    if (!lines.some((l) => l.content)) throw new Error(tr("err.noTalk"));
  } catch (e) {
    void uploaded.then((path) => removeMedia([path]));
    throw e;
  }
  onStage({ at: "saving", share: 0 });
  // Not on the first frame: people open their mouths, and scenes change, a moment later.
  const stills = piece.video ? await stillsOf(clip.blob, lines.map((l) => l.start + (l.end - l.start) * 0.4)).catch(() => []) : [];
  const pictures: (string | null)[] = lines.map(() => null);
  let done = 0;
  await eachOf(lines.map((_, i) => i), 4, async (i) => {
    const still = stills[i];
    if (still) pictures[i] = await uploadMedia(userId, "images", still.blob, still.ext).catch(() => null);
    onStage({ at: "saving", share: ++done / (lines.length + 1) });
  });
  const mediaPath = await upload;
  const text = await createText({
    id, title: titleOf(lines[0].content), content: "", source: piece.video ? "video" : "audio", mediaPath,
    lines: lines.map((l, position) => newSentence(id, { content: l.content, paragraph: position }, {
      position, start_s: l.start, end_s: l.end, words: l.words.length ? l.words : null, image_path: pictures[position],
    })),
  }, langs.targetCode);
  await joinPath(text.id, langs, pathStart).catch(() => {});
  return text;
}
