/** Daily reminders on this device. What they say is in reminder.ts; who gets them, in the database. */
import { supabase, must } from "./supabase";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const TIMEOUT_MS = 12_000;

/** "install" = an iPhone only allows them once Gentag is on the home screen. */
export type Can = "yes" | "install" | "blocked" | "no";

export function canRemind(): Can {
  if (!PUBLIC_KEY || typeof window === "undefined") return "no";
  if (!("PushManager" in window) || !("serviceWorker" in navigator) || !("Notification" in window))
    return /iPhone|iPad|iPod/.test(navigator.userAgent) ? "install" : "no";
  return Notification.permission === "denied" ? "blocked" : "yes";
}

const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const keyBytes = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** "20:00", or null without reminders. */
export async function reminderTime(): Promise<string | null> {
  const row = must(await supabase.from("reminders").select("at").maybeSingle());
  return row ? (row.at as string).slice(0, 5) : null;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  return navigator.serviceWorker.ready;
}

async function subscribe() {
  const reg = await registration();
  const sub = (await reg.pushManager.getSubscription())
    ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUBLIC_KEY!) }));
  const { endpoint, keys } = sub.toJSON();
  must(await supabase.rpc("save_device", { p_endpoint: endpoint, p_p256dh: keys?.p256dh, p_auth: keys?.auth }));
}

/** Asks for permission, so it has to start in a tap. False = they said no. */
export async function remindAt(at: string): Promise<boolean> {
  if ((await Notification.requestPermission()) !== "granted") return false;
  await Promise.race([subscribe(), new Promise((_, no) => setTimeout(() => no(new Error("timeout")), TIMEOUT_MS))]);
  must(await supabase.from("reminders").upsert({ at, time_zone: zone() }));
  return true;
}

export async function stopReminding() {
  must(await supabase.from("reminders").delete().not("at", "is", null));
  // On every device: there is nothing left to tell them.
  must(await supabase.from("push_devices").delete().not("endpoint", "is", null));
  await forgetDevice();
}

/** On opening the app: addresses change on their own, and people travel. */
export async function refreshDevice() {
  if (canRemind() !== "yes" || Notification.permission !== "granted") return;
  if (!(await reminderTime())) return;
  await subscribe();
  must(await supabase.from("reminders").update({ time_zone: zone() }).neq("time_zone", zone()));
}

/** Whoever signs in here next shouldn't get this person's. */
export async function forgetDevice() {
  if (canRemind() === "no" || !("serviceWorker" in navigator)) return;
  const sub = await (await navigator.serviceWorker.getRegistration("/"))?.pushManager?.getSubscription();
  if (!sub) return;
  await supabase.from("push_devices").delete().eq("endpoint", sub.endpoint);
  await sub.unsubscribe();
}
