import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Outbox, type Op, type SendResult } from "@/lib/outbox";

function memory() {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}
const op = (id: string, type: Op["type"] = "review", args = {}): Op => ({ id, type, args });

/** A pretend server that can be offline. */
function server() {
  const s = { online: true, reject: new Set<string>(), got: [] as Op[], send: async (o: Op): Promise<SendResult> => {
    if (!s.online) return "retry";
    if (s.reject.has(o.id)) return "reject";
    s.got.push(o);
    return "done";
  } };
  return s;
}

describe("Outbox", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("sends in order and empties", async () => {
    const s = server();
    const box = new Outbox(memory(), "k", s.send);
    box.add(op("1")); box.add(op("2")); box.add(op("3"));
    await box.flush();
    expect(s.got.map((o) => o.id)).toEqual(["1", "2", "3"]);
    expect(box.pending()).toHaveLength(0);
  });

  it("keeps everything offline and sends it by itself later", async () => {
    const s = server();
    s.online = false;
    const box = new Outbox(memory(), "k", s.send);
    box.add(op("1")); box.add(op("2"));
    await box.flush();
    expect(box.pending()).toHaveLength(2);
    s.online = true;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(s.got.map((o) => o.id)).toEqual(["1", "2"]);
  });

  it("survives closing the app", async () => {
    const storage = memory();
    const s = server();
    s.online = false;
    const before = new Outbox(storage, "k", s.send);
    before.add(op("1"));
    await before.flush();
    before.stop();
    s.online = true;
    const after = new Outbox(storage, "k", s.send);
    await after.flush();
    expect(s.got.map((o) => o.id)).toEqual(["1"]);
  });

  it("an exception while sending counts as no connection", async () => {
    const box = new Outbox(memory(), "k", async () => { throw new TypeError("Load failed"); });
    box.add(op("1"));
    await box.flush();
    expect(box.pending()).toHaveLength(1);
    box.stop();
  });

  it("replaces a waiting operation instead of piling up", async () => {
    const s = server();
    s.online = false;
    const box = new Outbox(memory(), "k", s.send);
    box.add(op("p", "practice", { s: 15 })); box.add(op("p", "practice", { s: 30 }));
    await box.flush();
    expect(box.pending()).toHaveLength(1);
    s.online = true;
    await box.flush();
    expect(s.got.map((o) => o.args)).toEqual([{ s: 30 }]);
  });

  it("does not lose the newer version that arrives while the older one is being sent", async () => {
    const got: unknown[] = [];
    let release = () => {};
    const box = new Outbox(memory(), "k", (o) => {
      got.push(o.args);
      return got.length === 1 ? new Promise((r) => { release = () => r("done"); }) : Promise.resolve("done" as const);
    });
    box.add(op("p", "practice", { s: 15 }));
    box.add(op("p", "practice", { s: 30 }));
    release();
    await box.flush();
    expect(got).toEqual([{ s: 15 }, { s: 30 }]);
    expect(box.pending()).toHaveLength(0);
  });

  it("one refused operation does not block the rest", async () => {
    const s = server();
    s.reject.add("bad");
    const refused: string[] = [];
    const box = new Outbox(memory(), "k", s.send, (o) => refused.push(o.id));
    box.add(op("bad")); box.add(op("2"));
    await box.flush();
    expect(refused).toEqual(["bad"]);
    expect(s.got.map((o) => o.id)).toEqual(["2"]);
  });

  it("cancels what has not left, but not what is on its way", async () => {
    const s = server();
    s.online = false;
    const box = new Outbox(memory(), "k", s.send);
    box.add(op("1"));
    await box.flush();
    expect(box.cancel("1")).toBe(true);
    expect(box.cancel("1")).toBe(false);
    let release = () => {};
    const busy = new Outbox(memory(), "k", () => new Promise((r) => { release = () => r("done"); }));
    busy.add(op("2"));
    expect(busy.cancel("2")).toBe(false);
    release();
    await busy.flush();
  });

  it("works in memory when the device storage is full", async () => {
    const s = server();
    const box = new Outbox({ getItem: () => null, setItem: () => { throw new Error("QuotaExceededError"); } }, "k", s.send);
    s.online = false;
    box.add(op("1")); box.add(op("2"));
    await box.flush();
    s.online = true;
    await box.flush();
    expect(s.got.map((o) => o.id)).toEqual(["1", "2"]);
    expect(box.pending()).toHaveLength(0);
  });

  it("two tabs share the queue without undoing each other", async () => {
    const storage = memory();
    const s = server();
    s.online = false;
    const a = new Outbox(storage, "k", s.send);
    const b = new Outbox(storage, "k", s.send);
    a.add(op("1")); b.add(op("2"));
    await Promise.all([a.flush(), b.flush()]);
    s.online = true;
    await a.flush();
    expect(s.got.map((o) => o.id)).toEqual(["1", "2"]);
    b.refresh();
    expect(b.pending()).toHaveLength(0);
    b.stop();
  });

  it("usage events never crowd out real work", () => {
    const s = server();
    s.online = false;
    const box = new Outbox(memory(), "k", s.send);
    box.add(op("work"));
    for (let i = 0; i < 400; i++) box.add(op(`e${i}`, "event"));
    expect(box.pending().filter((o) => o.type === "event")).toHaveLength(300);
    expect(box.pending()[0].id).toBe("work");
    box.stop();
  });
});
