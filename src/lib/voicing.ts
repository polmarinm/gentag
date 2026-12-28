/** Has both voices read something, and keeps the recordings. */
import { uploadMedia } from "./media";
import { textToSpeech } from "./openrouter";
import type { Settings } from "./settings";

export type Recorded = { audio_path: string; audio_path_2: string | null };

/** More at a time than this, and OpenRouter starts to say no. */
const LANES = 3;
let busy = 0;
const waiting: (() => void)[] = [];

async function inTurn<T>(job: () => Promise<T>): Promise<T> {
  if (busy >= LANES) await new Promise<void>((go) => waiting.push(go));
  else busy++;
  try {
    return await job();
  } finally {
    // The place goes straight to the next one.
    const next = waiting.shift();
    if (next) next();
    else busy--;
  }
}

/** The two at once. If only one makes it, that one is enough for now. What comes from a clip already has a voice: `one` more will do. */
export async function record(userId: string, text: string, { models }: Settings, lang: string, one = false): Promise<Recorded> {
  const speakers = [{ model: models.tts, voice: models.ttsVoice }, { model: models.tts2, voice: models.ttsVoice2 }].filter((s) => s.model).slice(0, one ? 1 : 2);
  const takes = await Promise.allSettled(
    speakers.map(async (speaker) => {
      const { blob, ext } = await inTurn(() => textToSpeech(speaker, text, lang));
      return uploadMedia(userId, "audio", blob, ext);
    }),
  );
  const [first, second = null] = takes.flatMap((t) => (t.status === "fulfilled" ? [t.value] : []));
  if (!first) throw (takes[0] as PromiseRejectedResult).reason;
  return { audio_path: first, audio_path_2: second };
}

/** Several at a time: each takes a few seconds, and nobody likes to wait. */
export async function eachOf<T>(list: T[], atOnce: number, job: (x: T) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(atOnce, list.length) }, async () => {
    while (next < list.length) await job(list[next++]);
  }));
}
