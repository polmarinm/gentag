/**
 * An AI that costs nothing, to try the app out: it answers whatever the app asks
 * for with made-up things of the right shape. It is not good for judging what the
 * models say, only for everything around them.
 *
 * It can't hear. To choose what it "hears" next, open /hear/<text> in it.
 */
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";

let heard = "Goddag";

/** One second of a soft tone, bare, the way Google sends its voices. */
function tone(): Buffer {
  const rate = 24000;
  const out = Buffer.alloc(rate * 2);
  for (let i = 0; i < rate; i++) out.writeInt16LE(Math.round(6000 * Math.sin((2 * Math.PI * 330 * i) / rate) * Math.sin((Math.PI * i) / rate)), i * 2);
  return out;
}

type Ask = { messages?: { content: unknown }[]; response_format?: { json_schema?: { name: string } } };

function talk(body: Ask): string {
  const last = String(body.messages?.at(-1)?.content ?? "");
  const words = [...new Set(last.replace(/^KNOWN:.*\n+TEXT:/, "").match(/\p{L}{3,}/gu) ?? ["goddag"])].slice(0, 4);
  switch (body.response_format?.json_schema?.name) {
    case undefined: return "[Pretend AI] This is where the answer goes.";
    case "translations": return JSON.stringify({ translations: (JSON.parse(last) as string[]).map((t, i) => ({ translation: `[${t}]`, emoji: ["🌵", "🐟", "🚲", "☕️"][i % 4], words: [] })) });
    case "lines": return JSON.stringify({ lines: JSON.parse(last) });
    case "sounds": return JSON.stringify({ lines: [] });
    case "chunks": return JSON.stringify({ chunks: words.map((w) => ({ target: w, meaning: `[${w}]`, context: "", kind: "word" })) });
    case "writing_feedback": return JSON.stringify({ corrected: last, mistakes: [{ original: words[0], correction: words[0], explanation: "[Pretend AI] The reason goes here." }], chunks: [{ target: words[0], meaning: `[${words[0]}]` }], comment: "[Pretend AI] A kind word goes here." });
    case "coach_reply": return JSON.stringify({ message: "[Pretend AI] What the coach says goes here.", proposals: [{ key: "newCardsPerDay", value: "8", reason: "[Pretend AI] To see a proposal." }] });
    default: throw new Error(`The pretend AI doesn't know how to answer "${body.response_format?.json_schema?.name}": teach it in scripts/fake-ai.mts`);
  }
}

/** What OpenRouter would answer to that. */
export function answer(path: string, body: Record<string, unknown> = {}): Response {
  const at = path.replace(/^\/api\/v1\//, "");
  // A whole answer, with its times, kept from a real one.
  if (path === "/hear") {
    heard = JSON.stringify(body);
    return new Response("Next it hears that");
  }
  if (path.startsWith("/hear/")) {
    heard = decodeURIComponent(path.slice(6));
    return new Response(`Next it hears: ${heard}`);
  }
  if (at === "chat/completions") return Response.json({ choices: [{ message: { content: talk(body as Ask) } }], usage: { cost: 0 } });
  if (at === "audio/speech") return new Response(new Uint8Array(tone()), { headers: { "content-type": "audio/pcm" } });
  if (at === "audio/transcriptions") {
    if (heard.startsWith("{")) return Response.json(JSON.parse(heard));
    const words = heard.split(" ").map((word, i) => ({ word, start: i * 0.4, end: i * 0.4 + 0.35 }));
    return Response.json({ text: heard, words, segments: [{ start: 0, end: words.length * 0.4, text: heard }] });
  }
  if (at === "images") return Response.json({ data: [{ b64_json: readFileSync(join(import.meta.dirname, "../public/icon-192.png")).toString("base64"), media_type: "image/png" }] });
  if (at === "key") return Response.json({ data: { usage: 0, limit: 5 } });
  if (at.endsWith("/models")) return Response.json({ data: [] });
  return Response.json({ error: { message: `The pretend AI has no ${path}` } }, { status: 404 });
}

export const serve = (port: number) =>
  new Promise<void>((ready, fail) => {
    createServer(async (req, res) => {
      const open = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
      if (req.method === "OPTIONS") return res.writeHead(204, open).end();
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      try {
        const said = Buffer.concat(chunks).toString();
        const r = answer(req.url ?? "/", said ? JSON.parse(said) : {});
        res.writeHead(r.status, { ...open, "content-type": r.headers.get("content-type") ?? "text/plain" }).end(Buffer.from(await r.arrayBuffer()));
      } catch (e) {
        console.error(String(e));
        res.writeHead(400, open).end(String(e));
      }
    }).on("error", fail).listen(port, "127.0.0.1", ready);
  });
