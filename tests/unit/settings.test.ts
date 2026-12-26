import { describe, expect, it } from "vitest";
import { defaultVoice, resolveSettings, settingsToSave } from "@/lib/settings";

describe("models", () => {
  it("each language is read by a voice of its own", () => {
    expect(defaultVoice("da")).toEqual({ tts: "microsoft/mai-voice-2.1-flash", ttsVoice: "da-DK-Grant:MAI-Voice-2.1-Flash" });
    expect(defaultVoice("ja").tts).not.toContain("microsoft");
  });

  it("only stores the models the learner chose, so new defaults reach everyone", () => {
    const s = resolveSettings(null, "da");
    expect(settingsToSave(s, "da").models).toEqual({});
    const mine = { ...s, models: { ...s.models, chat: "mine" } };
    expect(settingsToSave(mine, "da").models).toEqual({ chat: "mine" });
    expect(resolveSettings(settingsToSave(mine, "da"), "da")).toEqual(mine);
  });
});
