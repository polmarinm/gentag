"use client";

import { ChevronRight, Download, EllipsisVertical, Share, SquarePlus, TextAlignStart, X, type LucideIcon } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { useT, type Key } from "@/lib/i18n";
import Cactus from "./Cactus";

/** Chrome and Android offer to install the app with an event that has to be kept. */
type Offer = Event & { prompt: () => Promise<unknown>; userChoice: Promise<{ outcome: string }> };
let offer: Offer | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    offer = e as Offer;
    tell();
  });
  window.addEventListener("appinstalled", () => {
    offer = null;
    tell();
  });
}

const DISMISSED = "gentag.install";
type Way = "offer" | "iphone" | "android" | null;

/** `always`: even if they closed it before, because now they need it. */
function way(always: boolean): Way {
  if (matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone) return null;
  try {
    if (!always && localStorage.getItem(DISMISSED)) return null;
  } catch {}
  if (offer) return "offer";
  if (/iPhone|iPod/.test(navigator.userAgent)) return "iphone";
  return /Android/.test(navigator.userAgent) ? "android" : null;
}

const STEPS: Record<"iphone" | "android", { icon: LucideIcon; label?: Key }[]> = {
  iphone: [{ icon: TextAlignStart }, { icon: Share, label: "install.share" }, { icon: SquarePlus, label: "install.add" }],
  android: [{ icon: EllipsisVertical }, { icon: SquarePlus, label: "install.add" }],
};

/**
 * Gentag works best from the home screen. On iPhone it is worth doing before
 * signing in: the installed app has a memory of its own.
 */
export default function InstallHint({ className = "", always = false, title = "install.title" }: { className?: string; always?: boolean; title?: Key }) {
  const t = useT();
  const how = useSyncExternalStore((f) => (listeners.add(f), () => void listeners.delete(f)), () => way(always), () => null);
  const [open, setOpen] = useState(false);
  if (!how) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(DISMISSED, "1");
    } catch {}
    tell();
  };
  const go = () => (how === "offer" ? void offer?.prompt().then(() => { offer = null; tell(); }) : setOpen((o) => !o));
  return (
    <section className={`panel relative space-y-3 p-3 ${className}`} aria-label={t(title)}>
      <div className="flex items-center gap-3">
        <button type="button" onClick={go} aria-expanded={how === "offer" ? undefined : open} className="flex min-h-11 flex-1 items-center gap-3 text-start">
          <span className="relative flex size-12 shrink-0 items-center justify-center rounded-xl bg-accent-soft"><Cactus className="size-9" /><Download className="absolute -bottom-1.5 -end-1.5 size-6 rounded-full bg-accent p-1 text-on-accent" strokeWidth={3} /></span>
          <span className="text-sm font-extrabold leading-tight">{t(title)}</span>
        </button>
        {!always && <button type="button" className="btn btn-ghost btn-icon" onClick={dismiss} aria-label={t("close")}><X className="size-5" /></button>}
      </div>
      {open && how !== "offer" && (
        <ol className="flex flex-wrap items-center gap-x-1 gap-y-2 text-sm font-bold">
          {STEPS[how].map(({ icon: Icon, label }, i) => (
            <li key={i} className="flex items-center gap-1">
              {i > 0 && <ChevronRight className="size-4 text-muted" aria-hidden />}
              <span className="flex min-h-10 items-center gap-1.5 rounded-xl bg-accent-soft px-2.5"><Icon className="size-5 text-accent" aria-label={label ? undefined : t("install.menu")} /> {label && t(label)}</span>
            </li>
          ))}
          <li className="w-full pt-1 font-semibold text-muted">{t(how === "iphone" ? "install.iphone" : "install.android")}</li>
        </ol>
      )}
    </section>
  );
}
