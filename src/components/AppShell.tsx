"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { Clapperboard, CloudOff, House, Layers, UserRound, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { turnAway } from "@/lib/auth";
import { cache, closeCache, openCache } from "@/lib/cache";
import { needsConsent } from "@/lib/consent";
import { forgetDrafts, useOnline } from "@/lib/drafts";
import { langsOf, type Langs } from "@/lib/languages";
import { setUiLanguage, useT, useUiLanguage, type Key } from "@/lib/i18n";
import { setChimes, unlockChimes } from "@/lib/chimes";
import { unlockSound } from "@/lib/sound";
import { AiNeeded, Notice } from "./Ai";
import Cactus from "./Cactus";
import { Loading } from "./ui";
import { resolveSettings, settingsToSave, type Settings } from "@/lib/settings";
import { supabase } from "@/lib/supabase";
import { syncApiKey } from "@/lib/keySync";
import { keysOf, setGift } from "@/lib/openrouter";
import { openOutbox, outbox, retryNow } from "@/lib/sync";
import { setTracking, track, trackErrors } from "@/lib/track";
import type { Profile } from "@/lib/types";

type AppCtx = {
  userId: string;
  profile: Profile;
  settings: Settings;
  langs: Langs;
  refreshProfile: () => Promise<void>;
  /** Shows the change at once and saves it. If it can't, it goes back and throws. */
  saveProfile: (fields: Partial<Profile>) => Promise<void>;
  saveSettings: (s: Settings) => Promise<void>;
};

const Ctx = createContext<AppCtx | null>(null);

export function useApp(): AppCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp outside AppShell");
  return v;
}

const PUBLIC_ROUTES = ["/login"];
/** Can be opened signed in or not. */
const OPEN_ROUTES = ["/privacy", "/password"];
const SETUP_ROUTES = ["/setup"];
/** Screens with one thing to do: nothing else to tap. */
const FULL_SCREEN = ["/learn", "/setup", "/connect"];
/** This one doesn't scroll, so it places the notice about the connection itself. */
const isStill = (pathname: string) => pathname.startsWith("/learn");

const NAV: { href: string; label: Key; icon: LucideIcon; also?: string[] }[] = [
  { href: "/", label: "nav.today", icon: House },
  { href: "/cards", label: "nav.cards", icon: Layers, also: ["/items"] },
  { href: "/texts", label: "nav.mine", icon: Clapperboard },
  { href: "/me", label: "nav.me", icon: UserRound, also: ["/practice", "/writing", "/settings", "/coach", "/stats"] },
];

/** Changes of the profile on their way: until the last one arrives, what the database says is already old. */
const saving = { count: 0, last: Promise.resolve() };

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
  await closeCache();
  setGift(null);
  await supabase.auth.signOut({ scope: "local" });
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const t = useT();
  const pathname = usePathname();
  const router = useRouter();
  // undefined = still finding out, null = nobody signed in.
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [rawProfile, setProfile] = useState<Profile | null>(null);
  const [failed, setFailed] = useState(false);
  /** Whose things are already back from the device. */
  const [opened, setOpened] = useState<string | null>(null);

  // Coming back to the app or renewing the session repeats these events with the
  // same person: that must change nothing on screen.
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setUserId(data.session?.user.id ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (s) setUserId(s.user.id);
      else if (event === "SIGNED_OUT") {
        void closeCache();
        setUserId(null);
      }
      // The link of "I forgot it" may leave them on any page.
      if (event === "PASSWORD_RECOVERY") router.replace("/password");
    });
    return () => sub.subscription.unsubscribe();
  }, [router]);

  const loadProfile = useCallback(async (uid: string) => {
    setFailed(false);
    const { last } = saving;
    const { data, error } = await supabase.from("profiles").select("*").eq("id", uid).maybeSingle();
    if (error) return setFailed(true); // keep whatever we had
    // The account no longer exists, or the session is no longer valid: sign in
    // again. Drafts stay on the device, in case it was only the session.
    if (!data) {
      turnAway("login.noProfile");
      return void supabase.auth.signOut({ scope: "local" });
    }
    if (saving.count || saving.last !== last) return;
    // The same as the one kept on the device: nothing has to load again.
    setProfile((p) => (JSON.stringify(p) === JSON.stringify(data) ? p : (data as Profile)));
    try {
      localStorage.setItem(profileKey(uid), JSON.stringify(data));
    } catch {}
  }, []);

  useEffect(() => {
    if (!userId) return;
    openOutbox(userId);
    void openCache(userId).then(() => setOpened(userId));
    keysOf(userId);
    syncApiKey(userId);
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
  const isOpen = OPEN_ROUTES.includes(pathname);
  const needsSetup = !!profile && (!profile.base_language || !profile.target_language || needsConsent(profile));

  // Whoever invited them may be paying for their AI.
  const invited = profile?.invite_code;
  useEffect(() => {
    if (!invited) return;
    void supabase.rpc("gift_key").then(({ data }) => setGift(data ?? null));
  }, [invited, userId]);

  const consented = !!profile?.consent_at;
  useEffect(() => {
    setTracking(consented);
    // Which screens are used, without saying which text or word.
    if (consented) track("screen", { screen: pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "·") });
  }, [consented, pathname]);
  useEffect(trackErrors, []);

  const chimes = profile?.settings?.chimes ?? true;
  useEffect(() => setChimes(chimes), [chimes]);

  // The language of the app travels with the account.
  const ui = profile?.settings?.uiLanguage;
  const shownIn = useUiLanguage();
  useEffect(() => {
    if (ui) setUiLanguage(ui);
  }, [ui]);
  useEffect(() => {
    document.documentElement.lang = shownIn === "zz" ? "zh" : shownIn;
  }, [shownIn]);

  // iPhone only allows sounds that start in a tap, until one has.
  useEffect(() => {
    window.addEventListener("pointerup", unlockSound, { once: true });
    window.addEventListener("keydown", unlockSound, { once: true });
    // This one falls asleep when the app goes to the background.
    window.addEventListener("pointerup", unlockChimes);
    window.addEventListener("keydown", unlockChimes);
    return () => {
      window.removeEventListener("pointerup", unlockSound);
      window.removeEventListener("keydown", unlockSound);
      window.removeEventListener("pointerup", unlockChimes);
      window.removeEventListener("keydown", unlockChimes);
    };
  }, []);

  useEffect(() => {
    if (userId === undefined || isOpen) return;
    if (!userId && !isPublic) router.replace("/login");
    else if (userId && isPublic) router.replace("/");
    else if (needsSetup && !SETUP_ROUTES.includes(pathname)) router.replace("/setup");
  }, [userId, isPublic, isOpen, needsSetup, pathname, router]);

  const saveProfile = useCallback(async (fields: Partial<Profile>) => {
    if (!userId) return;
    const before = rawProfile;
    setProfile((p) => p && { ...p, ...fields });
    const now = saving;
    now.count++;
    // One after the other, so that the last thing chosen is the one that stays.
    const job = now.last.then(async () => {
      const { error } = await supabase.from("profiles").update(fields).eq("id", userId);
      if (error) throw new Error(error.message);
    });
    now.last = job.catch(() => {});
    try {
      await job;
    } catch (e) {
      setProfile(before);
      throw e;
    } finally {
      // Once everything is in, or if something wasn't, what counts is what the database has.
      if (!--now.count) await loadProfile(userId);
    }
  }, [userId, rawProfile, loadProfile]);

  const value = useMemo<AppCtx | null>(() => {
    if (!userId || !profile || opened !== userId) return null;
    return {
      userId,
      profile,
      settings: resolveSettings(profile),
      langs: langsOf(profile.base_language, profile.target_language),
      refreshProfile: () => loadProfile(userId),
      saveProfile,
      saveSettings: (s: Settings) => saveProfile({ settings: settingsToSave(s, profile) }),
    };
  }, [userId, profile, opened, loadProfile, saveProfile]);

  if (isPublic || isOpen) return <>{children}</>;
  if (!value)
    return failed && userId ? (
      <div className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-3 p-6 text-center">
        <Cactus />
        <p className="font-bold">{t("err.server")}</p>
        <button className="btn btn-primary btn-big" onClick={() => void loadProfile(userId)}>{t("retry")}</button>
        <button className="btn btn-ghost" onClick={() => void signOut()}>{t("signOut")}</button>
      </div>
    ) : (
      <Loading />
    );

  const full = FULL_SCREEN.some((r) => pathname.startsWith(r));
  return (
    <QueryClientProvider client={cache}>
    <Ctx.Provider value={value}>
      {!isStill(pathname) && <SyncNotice />}
      <Notice />
      <AiNeeded />
      <main className={`mx-auto max-w-lg px-4 ${full ? "" : "pb-[calc(6rem+env(safe-area-inset-bottom))] has-[[data-corners]]:pb-[calc(10rem+env(safe-area-inset-bottom))] pt-[calc(0.75rem+env(safe-area-inset-top))]"}`}>
        {children}
      </main>
      {!full && (
        <nav className="in-[body:has([data-still])]:hidden fixed inset-x-0 bottom-0 z-30 border-t-2 border-border bg-background pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto grid max-w-lg grid-cols-4">
            {NAV.map(({ href, label, icon: Icon, also = [] }) => {
              const active = href === "/" ? pathname === "/" : [href, ...also].some((r) => pathname.startsWith(r));
              return (
                <Link key={href} href={href} aria-current={active ? "page" : undefined}
                  className={`flex h-16 flex-col items-center justify-center gap-0.5 text-xs font-extrabold ${active ? "text-accent" : "text-muted"}`}>
                  <span className={`rounded-full px-4 py-0.5 ${active ? "bg-accent-soft" : ""}`}><Icon className="size-6" strokeWidth={active ? 2.6 : 2.1} /></span>
                  {t(label)}
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </Ctx.Provider>
    </QueryClientProvider>
  );
}

const NOTHING = [] as const;

/** Says that work is safe while there is no connection. Silent otherwise. `inside` a screen that already keeps clear of the clock. */
export function SyncNotice({ inside = false }: { inside?: boolean }) {
  const t = useT();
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
    <p role="status" className={`flex items-center justify-center gap-2 bg-background px-4 text-center text-sm font-bold text-warn ${inside ? "shrink-0 pt-2" : "sticky top-0 z-20 pb-2 pt-[calc(0.5rem+env(safe-area-inset-top))]"}`}>
      <CloudOff className="size-4 shrink-0" />
      {work ? t("sync.saved") : t("sync.offline")}
    </p>
  );
}
