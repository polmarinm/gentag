"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { forgetDrafts, useOnline } from "@/lib/drafts";
import { language, langsOf, type Langs } from "@/lib/languages";
import { resolveSettings, settingsToSave, type Settings } from "@/lib/settings";
import { supabase } from "@/lib/supabase";
import { openOutbox, outbox, retryNow } from "@/lib/sync";
import { setTracking } from "@/lib/track";
import type { Profile } from "@/lib/types";

type AppCtx = {
  userId: string;
  profile: Profile;
  settings: Settings;
  langs: Langs;
  refreshProfile: () => Promise<void>;
  saveSettings: (s: Settings) => Promise<void>;
};

const Ctx = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside AppShell");
  return v;
}

const PUBLIC_ROUTES = ["/login"];
const SETUP_ROUTES = ["/setup", "/settings"];

const NAV = [
  { href: "/", label: "Today" },
  { href: "/library", label: "Library" },
  { href: "/review", label: "Review" },
  { href: "/writing", label: "Writing" },
  { href: "/coach", label: "Coach" },
  { href: "/stats", label: "Stats" },
  { href: "/settings", label: "Settings" },
];

/** The last known profile, so the app opens (and stays open) without a connection. */
const profileKey = (uid: string) => `gentag.profile.${uid}`;
function cachedProfile(uid: string): Profile | null {
  try {
    const p = JSON.parse(localStorage.getItem(profileKey(uid)) ?? "null");
    return p?.id === uid ? p : null;
  } catch {
    return null;
  }
}

export async function signOut() {
  forgetDrafts();
  await supabase.auth.signOut({ scope: "local" });
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  // undefined = still finding out, null = nobody signed in.
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [rawProfile, setProfile] = useState<Profile | null>(null);
  const [failed, setFailed] = useState(false);

  // Coming back to the app or renewing the session repeats these events with the
  // same person: that must change nothing on screen.
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setUserId(data.session?.user.id ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (s) setUserId(s.user.id);
      else if (event === "SIGNED_OUT") setUserId(null);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const loadProfile = useCallback(async (uid: string) => {
    setFailed(false);
    const { data, error } = await supabase.from("profiles").select("*").eq("id", uid).maybeSingle();
    if (error) return setFailed(true); // keep whatever we had
    // The account no longer exists, or the session is no longer valid: sign in
    // again. Drafts stay on the device, in case it was only the session.
    if (!data) return void supabase.auth.signOut({ scope: "local" });
    setProfile(data as Profile);
    try {
      localStorage.setItem(profileKey(uid), JSON.stringify(data));
    } catch {}
  }, []);

  useEffect(() => {
    if (!userId) return;
    openOutbox(userId);
    setProfile((p) => (p?.id === userId ? p : cachedProfile(userId)));
    void loadProfile(userId);
  }, [userId, loadProfile]);

  useEffect(() => {
    const back = () => {
      if (document.visibilityState === "visible") retryNow();
    };
    window.addEventListener("online", retryNow);
    document.addEventListener("visibilitychange", back);
    return () => {
      window.removeEventListener("online", retryNow);
      document.removeEventListener("visibilitychange", back);
    };
  }, []);

  // Only trust a profile that belongs to the current session.
  const profile = rawProfile && rawProfile.id === userId ? rawProfile : null;
  const isPublic = PUBLIC_ROUTES.includes(pathname);
  const needsSetup = !!profile && (!profile.base_language || !profile.target_language);

  useEffect(() => setTracking(!!profile?.consent_at), [profile?.consent_at]);

  useEffect(() => {
    if (userId === undefined) return;
    if (!userId && !isPublic) router.replace("/login");
    else if (userId && isPublic) router.replace("/");
    else if (needsSetup && !SETUP_ROUTES.includes(pathname)) router.replace("/setup");
  }, [userId, isPublic, needsSetup, pathname, router]);

  const value = useMemo<AppCtx | null>(() => {
    if (!userId || !profile) return null;
    return {
      userId,
      profile,
      settings: resolveSettings(profile.settings, profile.target_language ?? ""),
      langs: langsOf(profile.base_language, profile.target_language),
      refreshProfile: () => loadProfile(userId),
      saveSettings: async (s: Settings) => {
        const { error } = await supabase.from("profiles").update({ settings: settingsToSave(s, profile.target_language ?? "") }).eq("id", userId);
        if (error) throw new Error(error.message);
        await loadProfile(userId);
      },
    };
  }, [userId, profile, loadProfile]);

  if (isPublic) return <>{children}</>;
  if (!value)
    return failed && userId ? (
      <div className="mx-auto max-w-sm space-y-3 p-8 text-center">
        <p>Can&apos;t reach Gentag.</p>
        <button className="btn btn-primary w-full" onClick={() => void loadProfile(userId)}>Try again</button>
        <button className="btn btn-ghost w-full text-muted" onClick={() => void signOut()}>Sign out</button>
      </div>
    ) : (
      <div className="p-8 text-sm text-muted">Loading…</div>
    );

  return (
    <Ctx.Provider value={value}>
      <div className="mx-auto flex min-h-screen max-w-5xl flex-col">
        <header className="flex flex-wrap items-center gap-x-1 gap-y-2 border-b border-border px-4 py-3">
          <Link href="/" className="mr-4 text-lg font-semibold tracking-tight">
            Gentag
            {profile?.target_language && (
              <span className="ml-2 text-sm font-normal text-muted">{language(profile.target_language).native}</span>
            )}
          </Link>
          <nav className="flex flex-wrap gap-1">
            {NAV.map((n) => {
              const active = n.href === "/" ? pathname === "/" : pathname.startsWith(n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={`rounded-md px-2.5 py-1 text-sm ${active ? "bg-accent-soft font-medium text-accent" : "text-muted hover:text-foreground"}`}
                >
                  {n.label}
                </Link>
              );
            })}
          </nav>
        </header>
        <SyncNotice />
        <main className="flex-1 px-4 py-6">{children}</main>
      </div>
    </Ctx.Provider>
  );
}

const NOTHING = [] as const;

/** Says that work is safe while there is no connection. Silent otherwise. */
function SyncNotice() {
  const online = useOnline();
  const box = outbox();
  const pending = useSyncExternalStore(box.subscribe, () => box.pending(), () => NOTHING);
  const work = pending.filter((o) => o.type !== "event").length;
  // A moment of waiting is normal; only mention it when it lasts.
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    if (!work) return setStuck(false);
    const t = setTimeout(() => setStuck(true), 4000);
    return () => clearTimeout(t);
  }, [work]);
  if (online && !(work && stuck)) return null;
  return (
    <p role="status" className="bg-warn/10 px-4 py-2 text-center text-sm text-warn">
      {online ? "Reconnecting… " : "Offline. "}
      {work ? "Your work is saved here and will be sent by itself." : "You can carry on with what you have open."}
    </p>
  );
}
