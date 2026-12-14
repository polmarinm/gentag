import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  // Surfaced in the browser console and at build time; see README for setup.
  console.warn("Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY");
}

// The whole app runs client-side: data access is protected by Row Level
// Security, so the browser client is all we need.
export const supabase = createClient(url ?? "http://localhost:54321", anonKey ?? "missing-key", {
  auth: { persistSession: true, autoRefreshToken: true },
});

/** Throws on a Supabase error, returns data otherwise. */
export function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}
