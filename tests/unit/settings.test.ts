import { describe, expect, it } from "vitest";
import { DEFAULT_VOICES, GOALS, hoursText, newCardsFor, resolveSettings, settingsToSave } from "@/lib/settings";

const learner = { settings: null, weekly_goal_minutes: 90 };

describe("settings", () => {
  it("two different voices read what you bring", () => {
    expect(resolveSettings(learner).models).toMatchObject(DEFAULT_VOICES);
    expect(DEFAULT_VOICES.ttsVoice).not.toBe(DEFAULT_VOICES.ttsVoice2);
  });

  it("only stores what the learner changed, so new defaults reach everyone", () => {
    const s = resolveSettings(learner);
    expect(settingsToSave(s, learner)).toEqual({});
    const mine = { ...s, mnemonicMode: "off" as const, models: { ...s.models, chat: "mine" } };
    expect(settingsToSave(mine, learner)).toEqual({ mnemonicMode: "off", models: { chat: "mine" } });
    expect(resolveSettings({ ...learner, settings: settingsToSave(mine, learner) })).toEqual(mine);
  });

  it("says the goals in hours", () => {
    expect([...GOALS, 35, 0, 65].map(hoursText)).toEqual(["1 h 30", "3 h 30", "7 h", "35 min", "0 min", "1 h 05"]);
  });

  it("new cards follow the weekly goal, unless the learner chose a number", () => {
    expect(GOALS.map(newCardsFor)).toEqual([5, 12, 20]);
    expect(resolveSettings({ ...learner, settings: { newCardsPerDay: 12 } }).newCardsPerDay).toBe(12);
  });
});
