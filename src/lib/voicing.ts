/** Has both voices read something, and keeps the recordings. */
import { uploadMedia } from "./media";
import { onApiKey, textToSpeech, TooDear, type Speaker } from "./openrouter";
import { MODEST_VOICES, type Settings } from "./settings";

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

/** Voices the credit doesn't reach, and until when that is believed: asking again for each sentence only makes people wait. */
const beyond = new Map<string, number>();
const FOR_MS = 5 * 60_000;
onApiKey(() => beyond.clear());

/** The first of them that the credit allows. */
async function firstThatFits([speaker, ...others]: Speaker[], text: string, lang: string): Promise<{ blob: Blob; ext: string }> {
  if (others.length && (beyond.get(speaker.model) ?? 0) > Date.now()) return firstThatFits(others, text, lang);
  try {
    // With another one ready to speak, there is no point in queueing for this one.
    return await inTurn(() => textToSpeech(speaker, text, lang, others.length ? 1 : undefined));
  } catch (e) {
    if (!(e instanceof TooDear) || !others.length) throw e;
    beyond.set(speaker.model, Date.now() + FOR_MS);
    return firstThatFits(others, text, lang);
  }
}

/**
 * The two at once. If only one makes it, that one is enough for now. What comes from a clip already has a
 * voice: `one` more will do. A lone `word` is only for voices that can be told its language: better silent than in English.
 */
export async function record(userId: string, text: string, { models }: Settings, lang: string, { one = false, word = false } = {}): Promise<Recorded> {
  const speakers = [{ model: models.tts, voice: models.ttsVoice }, { model: models.tts2, voice: models.ttsVoice2 }].filter((s) => s.model);
  const modest = !word && MODEST_VOICES[lang] ? [MODEST_VOICES[lang]] : [];
  // One voice may be replaced by any other. With two, only the first: the same one twice would be no use.
  const turns = one ? [[...speakers, ...modest]] : speakers.map((s, i) => (i ? [s] : [s, ...modest]));
  const takes = await Promise.allSettled(
    turns.map(async (turn) => {
      const { blob, ext } = await firstThatFits(turn, text, lang);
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
