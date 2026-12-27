import { createClient } from "@supabase/supabase-js";
import { originOf } from "./origin";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  // Surfaced in the browser console and at build time; see README for setup.
  console.warn("Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY");
}

const TIMEOUT_MS = 15_000;

/** With a bad signal a request can hang for minutes: better to fail and offer a retry. */
const fetchWithTimeout: typeof fetch = (input, init) => {
  const target = input instanceof Request ? input.url : String(input);
  // Uploading a video legitimately takes long.
  if (init?.signal || target.includes("/storage/v1/object/")) return fetch(input, init);
  return fetch(input, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
};

// The whole app runs client-side: data access is protected by Row Level
// Security, so the browser client is all we need.
export const supabase = createClient(url ? originOf(url) : "http://localhost:54321", anonKey ?? "missing-key", {
  auth: { persistSession: true, autoRefreshToken: true },
  global: { fetch: fetchWithTimeout },
  // Its silent retries add up to a minute of waiting. Ours are visible: a button,
  // or the outbox.
  db: { retry: false },
});

/** Throws on a Supabase error, returns data otherwise. */
export function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}
