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
