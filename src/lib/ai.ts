/**
 * Every LLM task in Gentag lives here, so prompts are easy to find and tweak.
 */
import { chat, chatJSON, type ChatMessage } from "./openrouter";
import { language, type Langs } from "./languages";
import { makeReading } from "./reading";
import { COACH_EDITABLE, type Settings } from "./settings";
import type { Reason } from "./types";

// ───────────── content in ─────────────

export async function transcribePhoto(model: string, dataUrl: string, langs: Langs): Promise<string> {
  return (
    await chat(model, [
      {
        role: "user",
        content: [
          {
            type: "text",
            text: `Transcribe all ${langs.target} text in this image exactly as written, preserving line breaks and dialogue order. Skip page numbers, headers and exercise instructions written in other languages. Output only the transcription.`,
          },
          { type: "image_url", image_url: { url: dataUrl } },
        ],
      },
    ], { temperature: 0 })
  ).trim();
}

export function firstEmoji(s: string): string | null {
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s))
    if (/\p{Extended_Pictographic}|\p{Regional_Indicator}{2}/u.test(segment)) return segment;
  return null;
}

export async function translateSegments(model: string, segments: string[], langs: Langs): Promise<{ translation: string; emoji: string | null; reading: string | null }[]> {
  const { reads } = language(langs.targetCode);
  const out = await chatJSON<{ translations: { translation: string; emoji: string; words?: { text: string; reading: string }[] }[] }>(
    model,
    [
      {
        role: "system",
        content: `Translate each ${langs.target} line into natural ${langs.base}. The lines are consecutive sentences of one text: use the others as context. Return exactly one entry per input line, same order, same count (${segments.length}).
With each one, the single emoji that best pictures what that line says, so that someone who doesn't read ${langs.target} can tell the lines apart: different lines, different emojis whenever possible.${reads ? `
And "words": the words of the line in order, each copied exactly as written in "text", with how it is read in "reading", in ${reads}.` : ""}`,
      },
      { role: "user", content: JSON.stringify(segments) },
    ],
    "translations",
    {
      type: "object",
      properties: {
        translations: {
          type: "array",
          items: {
            type: "object",
            properties: {
              translation: { type: "string" },
              emoji: { type: "string" },
              ...(reads && {
                words: {
                  type: "array",
                  items: { type: "object", properties: { text: { type: "string" }, reading: { type: "string" } }, required: ["text", "reading"], additionalProperties: false },
                },
              }),
            },
            required: ["translation", "emoji", ...(reads ? ["words"] : [])],
            additionalProperties: false,
          },
        },
      },
      required: ["translations"],
      additionalProperties: false,
    },
  );
  // Only an emoji: some models add a word next to it.
  return out.translations.map(({ translation, emoji, words }, i) => ({
    translation: translation.trim(),
    emoji: firstEmoji(emoji),
    reading: words ? makeReading(segments[i] ?? "", words) : null,
  }));
}

export type Sounds = { text: string; reading: string }[];

/** The same lines with their numbers in words, as they are said. */
export async function inWords(model: string, lines: string[], langs: Langs): Promise<string[]> {
  const out = await chatJSON<{ lines: string[] }>(
    model,
    [
      {
        role: "system",
        content: `Each line is something said in ${langs.target}. Give it back with every number written in digits put into words, as it is said there. Everything else stays exactly as it is, mistakes included. The lines have nothing to do with each other. Exactly one entry per line, same order.`,
      },
      { role: "user", content: JSON.stringify(lines) },
    ],
    "lines",
    {
      type: "object",
      properties: { lines: { type: "array", items: { type: "string" } } },
      required: ["lines"],
      additionalProperties: false,
    },
  );
  return lines.map((l, i) => out.lines[i] ?? l);
}

/** What the comparison of a voice with a text needs from the AI, when it needs anything. */
export const earOf = (model: string, langs: Langs) => ({
  sounds: (lines: string[]) => soundsOf(model, lines, langs),
  inWords: (lines: string[]) => inWords(model, lines, langs),
});
export type Ear = ReturnType<typeof earOf>;

/**
 * How each line sounds, bit by bit. It is not told which one is the text and which
 * one was heard, so that it doesn't hide a mistake out of kindness.
 */
export async function soundsOf(model: string, lines: string[], langs: Langs): Promise<Sounds[]> {
  const { reads } = language(langs.targetCode);
  const bits = langs.targetCode === "ja" ? "words" : "single characters";
  const out = await chatJSON<{ lines: { bits: Sounds }[] }>(
    model,
    [
      {
        role: "system",
        content: `Each line is something said in ${langs.target}. For each one, "bits": its ${bits} in order, each copied exactly as written in "text", with how it is read in "reading", in ${reads}. Digits are also read. Leave punctuation out. The lines have nothing to do with each other and can be odd: never correct them. Exactly one entry per line, same order.`,
      },
      { role: "user", content: JSON.stringify(lines) },
    ],
    "sounds",
    {
      type: "object",
      properties: {
        lines: {
          type: "array",
          items: {
            type: "object",
            properties: {
              bits: {
                type: "array",
                items: { type: "object", properties: { text: { type: "string" }, reading: { type: "string" } }, required: ["text", "reading"], additionalProperties: false },
              },
            },
            required: ["bits"],
            additionalProperties: false,
          },
        },
      },
      required: ["lines"],
      additionalProperties: false,
    },
  );
  return lines.map((_, i) => out.lines[i]?.bits ?? []);
}

// ───────────── chunks ─────────────

export type ChunkSuggestion = {
  target: string;
  meaning: string;
  context: string;
  kind: "word" | "phrase" | "clause";
};

export async function suggestChunks(
  model: string,
  text: string,
  known: string[],
  langs: Langs,
): Promise<ChunkSuggestion[]> {
  const out = await chatJSON<{ chunks: ChunkSuggestion[] }>(
    model,
    [
      {
        role: "system",
        content: `You help a ${langs.base} speaker learn ${langs.target} by splitting texts into memorable chunks for flashcards.
Rules:
- Prefer small, reusable pieces: stock phrases, collocations, verb + its preposition, short clauses, and key single words. Never whole long sentences.
- Keep chunks exactly as they appear in the text (same inflection), except you may trim to the useful core.
- Skip proper names, trivially transparent words, and anything already in the KNOWN list (or an obvious inflection of it).
- "meaning" is a natural ${langs.base} rendering of the chunk as used in this text.
- "context" is the full sentence from the text where the chunk appears.
- Order chunks as they appear in the text.`,
      },
      { role: "user", content: `KNOWN: ${JSON.stringify(known)}\n\nTEXT:\n${text}` },
    ],
    "chunks",
    {
      type: "object",
      properties: {
        chunks: {
          type: "array",
          items: {
            type: "object",
            properties: {
              target: { type: "string" },
              meaning: { type: "string", description: `In ${langs.base}` },
              context: { type: "string" },
              kind: { type: "string", enum: ["word", "phrase", "clause"] },
            },
            required: ["target", "meaning", "context", "kind"],
            additionalProperties: false,
          },
        },
      },
      required: ["chunks"],
      additionalProperties: false,
    },
  );
  return out.chunks;
}

// ───────────── explanations ─────────────

export async function explainWhy(model: string, chunk: string, context: string | null, langs: Langs): Promise<string> {
  return (
    await chat(model, [
      {
        role: "system",
        content: `You are a concise ${langs.target} tutor. Explain in ${langs.base}, in at most 5 short sentences, why this ${langs.target} chunk is built the way it is (word order, inflection, preposition, idiom). Give one extra example in ${langs.target} with its ${langs.base} meaning. Plain text: no Markdown. No grammar jargon unless necessary.`,
      },
      { role: "user", content: `Chunk: ${chunk}${context ? `\nIn the sentence: ${context}` : ""}` },
    ])
  ).trim();
}

// ───────────── writing ─────────────

export type WritingFeedback = {
  corrected: string;
  mistakes: { original: string; correction: string; explanation: string }[];
  chunks: { target: string; meaning: string }[];
  comment: string;
};

export async function correctWriting(model: string, text: string, langs: Langs): Promise<WritingFeedback> {
  return chatJSON<WritingFeedback>(
    model,
    [
      {
        role: "system",
        content: `A ${langs.base} speaker learning ${langs.target} wrote the text below. Talk to them in ${langs.base}: they don't understand explanations in ${langs.target}.
- "corrected": the text rewritten as a native speaker would say it, staying close to the learner's meaning and register.
- "mistakes": each real error (not stylistic trivia): the original fragment, the correction, and a one-sentence explanation, written in ${langs.base}.
- "chunks": up to 6 useful chunks from the corrected text worth memorizing, with ${langs.base} meanings — prioritize the ones the learner got wrong.
- "comment": one or two encouraging sentences, written in ${langs.base}, about what improved or what to focus on.`,
      },
      { role: "user", content: text },
    ],
    "writing_feedback",
    {
      type: "object",
      properties: {
        corrected: { type: "string" },
        mistakes: {
          type: "array",
          items: {
            type: "object",
            properties: {
              original: { type: "string" },
              correction: { type: "string" },
              explanation: { type: "string", description: `In ${langs.base}` },
            },
            required: ["original", "correction", "explanation"],
            additionalProperties: false,
          },
        },
        chunks: {
          type: "array",
          items: {
            type: "object",
            properties: { target: { type: "string", description: `In ${langs.target}` }, meaning: { type: "string", description: `In ${langs.base}` } },
            required: ["target", "meaning"],
            additionalProperties: false,
          },
        },
        comment: { type: "string", description: `In ${langs.base}` },
      },
      required: ["corrected", "mistakes", "chunks", "comment"],
      additionalProperties: false,
    },
  );
}

// ───────────── images ─────────────

export function meaningImagePrompt(meaning: string, context: string | null, style: string) {
  return `An illustration that clearly depicts: "${meaning}"${context ? ` (as in: ${context})` : ""}. ${style}`;
}

export function mnemonicImagePrompt(mnemonic: string, style: string) {
  return `Illustrate this memory scene exactly: ${mnemonic}. Make it vivid and memorable. ${style}`;
}

// ───────────── coach ─────────────

const REASONS: Record<Reason, string> = {
  live: "to live where it is spoken", people: "to talk with family or friends", travel: "to travel", work: "for work or studies",
  culture: "to enjoy films, books and music", fun: "just because they like it",
};
/** Who is learning, as far as it helps to teach them. */
export type Who = { reason: Reason | null; weeklyMinutes: number };

const COACH_SYSTEM = (langs: Langs, settings: Settings, who: Who) => `You are the learning coach inside Gentag, a language app for a ${langs.base} speaker learning ${langs.target}.
The method: learners study short texts until they know them by heart (listening a lot, reading aloud, reciting), and extract small chunks into spaced-repetition cards that they encode with audio, images and self-written mnemonics. Grammar is learned implicitly. Progress is measured honestly.
${who.reason ? `They are learning ${REASONS[who.reason]}. ` : ""}Their goal is ${who.weeklyMinutes} minutes of practice a week; it is theirs to change, on the "Me" page.
Your job: look at the learner's real metrics, spot what is and isn't working, ask about it, and suggest concrete adjustments. Be brief, warm and direct. Answer in ${langs.base}.
You can PROPOSE (never apply) changes to these settings:
${Object.entries(COACH_EDITABLE)
  .map(([k, v]) => `- ${k}: ${v.describe}`)
  .join("\n")}
Current settings: ${JSON.stringify({
  newCardsPerDay: settings.newCardsPerDay,
  mnemonicMode: settings.mnemonicMode,
  imageStylePrompt: settings.imageStylePrompt,
  productionUnlockDays: settings.productionUnlockDays,
  coachEverySessions: settings.coachEverySessions,
  coachEveryReviews: settings.coachEveryReviews,
})}`;

export type CoachReply = {
  message: string;
  proposals: { key: string; value: string; reason: string }[];
};

const COACH_SCHEMA = {
  type: "object",
  properties: {
    message: { type: "string" },
    proposals: {
      type: "array",
      items: {
        type: "object",
        properties: {
          key: { type: "string", enum: Object.keys(COACH_EDITABLE) },
          value: { type: "string", description: "New value; numbers as digits, e.g. \"20\"" },
          reason: { type: "string" },
        },
        required: ["key", "value", "reason"],
        additionalProperties: false,
      },
    },
  },
  required: ["message", "proposals"],
  additionalProperties: false,
};

export async function coachTurn(
  model: string,
  langs: Langs,
  settings: Settings,
  who: Who,
  metricsSummary: string,
  history: { role: "user" | "assistant"; content: string }[],
  mode: "checkin" | "chat",
): Promise<CoachReply> {
  const messages: ChatMessage[] = [
    { role: "system", content: COACH_SYSTEM(langs, settings, who) },
    { role: "system", content: `Learner metrics right now:\n${metricsSummary}` },
    ...history.slice(-20),
  ];
  if (mode === "checkin") {
    messages.push({
      role: "user",
      content:
        "(Automatic check-in.) Analyze my metrics since the last check-in. Say in 2–4 sentences what's going well and what isn't, ask me 1–3 specific questions about what isn't working, and propose setting changes only if the data clearly supports them.",
    });
  }
  return chatJSON<CoachReply>(model, messages, "coach_reply", COACH_SCHEMA);
}

/** Proposal values come back as strings; convert to the setting's real type. */
export function parseProposalValue(key: string, raw: string): unknown {
  if (["newCardsPerDay", "coachEverySessions", "coachEveryReviews"].includes(key)) return parseInt(raw, 10);
  if (key === "productionUnlockDays") return parseFloat(raw);
  return raw;
}
