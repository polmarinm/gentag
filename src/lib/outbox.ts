/**
 * Work waiting to reach the database.
 *
 * Every answer, minute and finished step is written here first, on the device,
 * and sent in the background. Without a connection it waits; if the app closes,
 * it is sent next time. Each operation carries its own id and the database
 * ignores repeats, so resending is always safe.
 */
export type Op = {
  /** Also the id of the row it creates. */
  id: string;
  type: "review" | "undo" | "practice" | "step" | "event";
  args: Record<string, unknown>;
  /** Changes when a newer version of the same operation replaces it. */
  rev?: number;
};

/** done: saved. retry: try later (no connection). reject: it will never work. */
export type SendResult = "done" | "retry" | "reject";

export type OutboxStorage = Pick<Storage, "getItem" | "setItem">;

const RETRY_MS = [2_000, 5_000, 15_000, 60_000];
/** Usage events are nice to have: they never crowd out real work. */
const MAX_EVENTS = 300;

export class Outbox {
  private ops: Op[];
  private storageBroken = false;
  private listeners = new Set<() => void>();
  private running: Promise<void> | null = null;
  private failures = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;
  private sending: string | null = null;

  constructor(
    private storage: OutboxStorage,
    private key: string,
    private send: (op: Op) => Promise<SendResult>,
    private onReject: (op: Op) => void = () => {},
  ) {
    this.ops = this.read();
  }

  private read(): Op[] {
    try {
      const saved = JSON.parse(this.storage.getItem(this.key) ?? "[]");
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  }

  /** Storage is the truth: another tab may have added or sent something. */
  private latest(): Op[] {
    return this.storageBroken ? this.ops : this.read();
  }

  /** Another tab changed the storage: show what is really pending. */
  refresh() {
    const ops = this.latest();
    if (JSON.stringify(ops) === JSON.stringify(this.ops)) return;
    this.ops = ops;
    this.listeners.forEach((l) => l());
  }

  private commit(ops: Op[]) {
    this.ops = ops;
    try {
      this.storage.setItem(this.key, JSON.stringify(ops));
      this.storageBroken = false;
    } catch {
      // Storage full or blocked: it stays in memory and still gets sent.
      this.storageBroken = true;
    }
    this.listeners.forEach((l) => l());
  }

  /** Adds an operation, or replaces the waiting one with the same id. */
  add(op: Op) {
    const ops = this.latest();
    const i = ops.findIndex((o) => o.id === op.id && o.type === op.type);
    let next = i >= 0 ? ops.map((o, k) => (k === i ? { ...op, rev: (o.rev ?? 0) + 1 } : o)) : [...ops, op];
    if (op.type === "event" && next.filter((o) => o.type === "event").length > MAX_EVENTS) {
      const oldest = next.findIndex((o) => o.type === "event");
      next = next.filter((_, k) => k !== oldest);
    }
    this.commit(next);
    void this.flush();
  }

  /** Takes back something not sent yet. False if it is already on its way. */
  cancel(id: string): boolean {
    const ops = this.latest();
    if (this.sending === id || !ops.some((o) => o.id === id)) return false;
    this.commit(ops.filter((o) => o.id !== id));
    return true;
  }

  pending(): readonly Op[] {
    return this.ops;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Sends everything in order. Resolves when it is done or has to wait. */
  flush(): Promise<void> {
    if (this.stopped) return Promise.resolve();
    this.running ??= this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (let ops = this.latest(); ops.length && !this.stopped; ops = this.latest()) {
      const op = ops[0];
      this.sending = op.id;
      const result = await this.send(op).catch(() => "retry" as const);
      this.sending = null;
      if (result === "retry") {
        const wait = RETRY_MS[Math.min(this.failures++, RETRY_MS.length - 1)];
        if (!this.stopped) this.timer = setTimeout(() => void this.flush(), wait);
        return;
      }
      this.failures = 0;
      if (result === "reject") this.onReject(op);
      // If a newer version arrived while sending, that one still has to go.
      this.commit(this.latest().filter((o) => !(o.id === op.id && o.type === op.type && o.rev === op.rev)));
    }
    this.refresh();
  }

  stop() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
  }
}
