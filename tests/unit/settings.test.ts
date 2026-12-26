import { describe, expect, it } from "vitest";
import { DEFAULT_VOICES, newCardsFor, resolveSettings, settingsToSave } from "@/lib/settings";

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

  it("new cards follow the weekly goal, unless the learner chose a number", () => {
    expect([45, 90, 150].map(newCardsFor)).toEqual([3, 5, 8]);
    expect(resolveSettings({ ...learner, settings: { newCardsPerDay: 12 } }).newCardsPerDay).toBe(12);
  });
});
