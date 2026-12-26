/**
 * Usage log, to find out what works and where people get stuck. Nothing is
 * recorded until the learner accepts the data notice. Never put names, emails,
 * keys or recordings in `props`.
 */
import { outbox } from "./sync";

let enabled = false;
let visitId: string | null = null;

export function setTracking(on: boolean) {
  enabled = on;
}

export function track(name: string, props: Record<string, string | number | boolean | null> = {}) {
  if (!enabled) return;
  visitId ??= crypto.randomUUID();
  outbox().add({
    id: crypto.randomUUID(),
    type: "event",
    args: { name, props, at: new Date().toISOString(), visit_id: visitId, app_version: process.env.NEXT_PUBLIC_APP_VERSION ?? null },
  });
}

/** What breaks on people's phones, which nobody would tell us about. */
export function trackErrors() {
  const report = (what: unknown) => track("error", { message: String((what as Error)?.message ?? what).slice(0, 200), screen: location.pathname.split("/")[1] ?? "" });
  const onError = (e: ErrorEvent) => report(e.error ?? e.message);
  const onReject = (e: PromiseRejectionEvent) => report(e.reason);
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onReject);
  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onReject);
  };
}
