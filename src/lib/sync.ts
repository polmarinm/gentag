/** The outbox of the signed-in learner, wired to the database. */
import { Outbox, type Op, type SendResult } from "./outbox";
import { supabase } from "./supabase";

let current: { userId: string; box: Outbox } | null = null;
let listening = false;

const FUNCTIONS = { review: "record_review", undo: "undo_review", practice: "record_practice", step: "complete_step" } as const;

async function send(userId: string, op: Op): Promise<SendResult> {
  // Without a valid session the request would go out as a stranger and be refused.
  const { data } = await supabase.auth.getSession();
  if (data.session?.user.id !== userId) return "retry";
  const { error, status } =
    op.type === "event"
      ? await supabase.from("events").insert({ id: op.id, ...op.args })
      : await supabase.rpc(FUNCTIONS[op.type], op.args);
  if (!error) return "done";
  if (error.code === "23505") return "done"; // already there
  // 0 = no connection. 401 = session being renewed. 408/429/5xx = try later.
  // 404 = the database has not been updated to this version of the app yet.
  if (!status || [401, 404, 408, 429].includes(status) || status >= 500) return "retry";
  console.error("Gentag: the database refused this", op, error);
  return "reject";
}

/** Nothing is thrown away silently: what the database refuses is kept apart. */
function keepRejected(userId: string, op: Op) {
  if (op.type === "event") return;
  try {
    const key = `gentag.rejected.${userId}`;
    const before = JSON.parse(localStorage.getItem(key) ?? "[]");
    localStorage.setItem(key, JSON.stringify([...before, op].slice(-50)));
  } catch {}
}

export function openOutbox(userId: string): Outbox {
  if (current?.userId === userId) return current.box;
  current?.box.stop();
  const key = `gentag.outbox.${userId}`;
  const box = new Outbox(localStorage, key, (op) => send(userId, op), (op) => keepRejected(userId, op));
  current = { userId, box };
  if (!listening) {
    listening = true;
    window.addEventListener("storage", (e) => {
      if (current && e.key === `gentag.outbox.${current.userId}`) current.box.refresh();
    });
  }
  void box.flush();
  return box;
}

/** Nothing of someone who has deleted their account stays on the device. */
export function eraseDevice(userId: string) {
  current?.box.stop();
  current = null;
  try {
    for (const k of Object.keys(localStorage))
      if (k.startsWith("gentag.") && (k.endsWith(userId) || /^gentag\.(draft|place)\./.test(k))) localStorage.removeItem(k);
  } catch {}
}

export function outbox(): Outbox {
  if (!current) throw new Error("No signed-in learner");
  return current.box;
}

/** Tries now instead of waiting: on reconnecting or coming back to the app. */
export function retryNow() {
  void current?.box.flush();
}
