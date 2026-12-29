"use client";

import { useQuery } from "@tanstack/react-query";
import { Languages, LoaderCircle } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useApp } from "@/components/AppShell";
import { useT } from "@/lib/i18n";
import { askForKey, getApiKey, onApiKey } from "@/lib/openrouter";
import { getReady } from "@/lib/ready";
import type { TextWithSentences } from "@/lib/types";

/** In the place of a translation that isn't there: it is on its way, or this is how to get it. Never just a gap. */
export default function NoMeaning({ text }: { text: TextWithSentences }) {
  const t = useT();
  const { userId, settings, langs } = useApp();
  const connected = useSyncExternalStore(onApiKey, () => !!getApiKey(), () => false);
  const { isFetching, refetch } = useQuery({
    queryKey: ["ready", text.id], meta: { passing: true }, enabled: connected, staleTime: 60_000, retry: false,
    queryFn: () => getReady(text, { userId, settings, langs }).then(() => true),
  });
  if (isFetching)
    return <p role="status" className="flex items-center gap-2 font-bold text-muted"><LoaderCircle className="size-5 animate-spin" /> {t("busy.translating")}</p>;
  return (
    <button className="btn" onClick={() => void (askForKey() && refetch())}><Languages className="size-5 text-understand" /> {t("meaning.get")}</button>
  );
}
