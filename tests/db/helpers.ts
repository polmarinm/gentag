import { execFileSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Test learners in the LOCAL database, deleted at the end. The keys come from
 * the local Supabase itself, and anything that isn't this computer is refused.
 */
const env = Object.fromEntries(
  execFileSync("npx", ["supabase", "status", "-o", "env"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
    .split("\n")
    .flatMap((l) => {
      const m = /^([A-Z_0-9]+)="?(.*?)"?$/.exec(l);
      return m ? [[m[1], m[2]]] : [];
    }),
);
const url = env.API_URL ?? "";
if (!["127.0.0.1", "localhost"].includes(new URL(url || "http://missing").hostname))
  throw new Error("These tests only run against the local database. Start it with: npx supabase start");

const options = { auth: { persistSession: false, autoRefreshToken: false } };
export const admin = createClient(url, env.SERVICE_ROLE_KEY, options);
export const visitor = () => createClient(url, env.ANON_KEY, options);

const run = crypto.randomUUID().slice(0, 8);
const users: string[] = [];
const codes: string[] = [];

export type Learner = { id: string; db: SupabaseClient };

export async function newLearner(name: string): Promise<Learner> {
  const code = `TEST-${run}-${name}`;
  ok(await admin.from("invite_codes").insert({ code, uses_left: 1 }));
  codes.push(code);
  const email = `${name}-${run}@test.local`;
  const password = crypto.randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { invite_code: code } });
  if (error) throw error;
  users.push(data.user.id);
  const db = visitor();
  const signIn = await db.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
  return { id: data.user.id, db };
}

export async function cleanUp() {
  for (const id of users) await admin.auth.admin.deleteUser(id);
  await admin.from("invite_codes").delete().in("code", codes);
}

export function ok<T>(r: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (r.error) throw new Error(r.error.message);
  return r.data as NonNullable<T>;
}

export const uuid = () => crypto.randomUUID();

/** A studied text with one card, ready to review. */
export async function textWithCard(l: Learner, target = "hej") {
  const textId = uuid();
  const sentences = [{ id: uuid(), content: "Hej Mia." }, { id: uuid(), content: "Hvad så?" }];
  ok(await l.db.rpc("save_text", {
    p_text: { id: textId, title: "Test", content: "Hej Mia. Hvad så?", status: "studied", first_studied_at: new Date().toISOString() },
    p_sentences: sentences,
  }));
  const itemId = uuid();
  ok(await l.db.rpc("save_items", { p_text_id: textId, p_items: [{ id: itemId, target, meaning: "hola", sentence_id: sentences[0].id }] }));
  const card = ok(await l.db.from("cards").select("*").eq("item_id", itemId).single());
  return { textId, sentences, itemId, card };
}

export function review(cardId: string, prevReps: number, over: Record<string, unknown> = {}) {
  return {
    p_id: uuid(),
    p_card_id: cardId,
    p_prev_reps: prevReps,
    p_rating: 3,
    p_next: {
      due: new Date(Date.now() + 86400_000).toISOString(), stability: 3, difficulty: 5, scheduled_days: 1,
      learning_steps: 0, lapses: 0, state: 2,
    },
    p_duration_ms: 2000,
    p_reviewed_at: new Date().toISOString(),
    p_unlock_production: false,
    ...over,
  };
}
