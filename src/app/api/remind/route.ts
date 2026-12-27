import { timingSafeEqual } from "node:crypto";
import { push, type Device } from "@/lib/push";
import { reminder } from "@/lib/reminder";

type Turn = Device & { lang: string; silent: number };
const AT_ONCE = 20;
const MOST = 1000;

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * The only thing our server does: sign and deliver the reminders that the
 * database hands it (see send_reminders). It doesn't know who they are for, and
 * it can't read the database.
 */
export async function POST(request: Request) {
  const { REMIND_SECRET: secret, VAPID_PRIVATE_KEY: privateKey, NEXT_PUBLIC_VAPID_PUBLIC_KEY: publicKey } = process.env;
  if (!secret || !privateKey || !publicKey) return Response.json({ error: "Reminders are not set up" }, { status: 503 });
  if (!same(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return Response.json({ error: "No" }, { status: 401 });

  const { list } = (await request.json().catch(() => ({}))) as { list?: Turn[] };
  if (!Array.isArray(list)) return Response.json({ error: "Nothing to send" }, { status: 400 });
  const queue = list.slice(0, MOST);
  const contact = process.env.NEXT_PUBLIC_CONTACT ? `mailto:${process.env.NEXT_PUBLIC_CONTACT}` : new URL(request.url).origin;
  const gone: string[] = [];
  let sent = 0;
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let t = queue.shift(); t; t = queue.shift()) {
      const how = await push(t, reminder(t.lang, t.silent, new Date()), contact, { publicKey, privateKey });
      if (how === "gone") gone.push(t.endpoint);
      if (how === "sent") sent++;
    }
  }));
  // The database looks for this beginning.
  return new Response(`{"gone":${JSON.stringify(gone)},"sent":${sent}}`, { headers: { "content-type": "application/json" } });
}
