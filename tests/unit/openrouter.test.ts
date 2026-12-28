import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chat, setGift } from "@/lib/openrouter";

vi.mock("@/lib/track", () => ({ track: () => {} }));

const answers = (...list: [number, string][]) => {
  const asked = vi.fn(async () => {
    const [status, body] = list.length > 1 ? list.shift()! : list[0];
    return new Response(body, { status });
  });
  vi.stubGlobal("fetch", asked);
  return asked;
};
const say = () => chat("m", [{ role: "user", content: "hi" }]);

describe("what the AI answers", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    setGift("sk-or-test");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    setGift(null);
  });

  it.each([
    [401, "", /no longer accepts this key/],
    [402, "{}", /out of credit/],
    [402, '{"error":{"metadata":{"reason":"weight_exceeds_budget","limit_source":"openrouter_credits"}}}', /You have credit/],
    [402, '{"error":{"metadata":{"limit_source":"openrouter_key_limit"}}}', /reached its limit/],
    [403, "Key limit exceeded (total limit)", /reached its limit/],
    [400, "whatever they say inside", /couldn't do this one/],
  ])("%s is explained in plain words, at once", async (status, body, words) => {
    const asked = answers([status, body]);
    await expect(say()).rejects.toThrow(words);
    expect(asked).toHaveBeenCalledTimes(1);
  });

  it("waits and asks again when there are too many at once", async () => {
    const asked = answers([429, "slow down"], [402, '{"error":{"metadata":{"reason":"in_flight_budget_exhausted"}}}'], [200, '{"choices":[{"message":{"content":"hej"}}]}']);
    const said = say();
    await vi.runAllTimersAsync();
    expect(await said).toBe("hej");
    expect(asked).toHaveBeenCalledTimes(3);
  });

  it("does not wait for ever", async () => {
    answers([503, ""]);
    const said = say().catch((e: Error) => e.message);
    await vi.runAllTimersAsync();
    expect(await said).toMatch(/very busy/);
  });

  it("needs a key", async () => {
    setGift(null);
    await expect(say()).rejects.toThrow(/isn't connected yet/);
  });
});
