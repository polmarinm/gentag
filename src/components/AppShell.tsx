"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { getApiKey } from "@/lib/openrouter";
import { resolveSettings, type Settings } from "@/lib/settings";
import type { Profile } from "@/lib/types";

type AppCtx = {
  userId: string;
  profile: Profile;
  settings: Settings;
  langs: { base: string; target: string };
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

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [rawProfile, setProfile] = useState<Profile | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const loadProfile = useCallback(async (uid: string) => {
    const { data } = await supabase.from("profiles").select("*").eq("id", uid).single();
    setProfile((data as Profile) ?? null);
  }, []);

  useEffect(() => {
    if (session?.user) void loadProfile(session.user.id);
  }, [session, loadProfile]);

  // Only trust a profile that belongs to the current session.
  const profile = rawProfile && session && rawProfile.id === session.user.id ? rawProfile : null;
  const isPublic = PUBLIC_ROUTES.includes(pathname);
  const needsSetup = !!profile && (!profile.base_language || !profile.target_language || !getApiKey());

  useEffect(() => {
    if (session === undefined) return;
    if (!session && !isPublic) router.replace("/login");
    else if (session && isPublic) router.replace("/");
    else if (needsSetup && !SETUP_ROUTES.includes(pathname)) router.replace("/setup");
  }, [session, isPublic, needsSetup, pathname, router]);

  const value = useMemo<AppCtx | null>(() => {
    if (!session || !profile) return null;
    const settings = resolveSettings(profile.settings);
    return {
      userId: session.user.id,
      profile,
      settings,
      langs: { base: profile.base_language ?? "English", target: profile.target_language ?? "" },
      refreshProfile: () => loadProfile(session.user.id),
      saveSettings: async (s: Settings) => {
        const { error } = await supabase.from("profiles").update({ settings: s }).eq("id", session.user.id);
        if (error) throw new Error(error.message);
        await loadProfile(session.user.id);
      },
    };
  }, [session, profile, loadProfile]);

  if (isPublic) return <>{children}</>;
  if (!value) return <div className="p-8 text-sm text-muted">Loading…</div>;

  return (
    <Ctx.Provider value={value}>
      <div className="mx-auto flex min-h-screen max-w-5xl flex-col">
        <header className="flex flex-wrap items-center gap-x-1 gap-y-2 border-b border-border px-4 py-3">
          <Link href="/" className="mr-4 text-lg font-semibold tracking-tight">
            Gentag
            {value.langs.target && <span className="ml-2 text-sm font-normal text-muted">{value.langs.target}</span>}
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
        <main className="flex-1 px-4 py-6">{children}</main>
      </div>
    </Ctx.Provider>
  );
}
