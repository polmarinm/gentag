import { describe, expect, it } from "vitest";
import { decide } from "@/lib/keySync";

describe("one key for all the devices", () => {
  it.each([
    ["a new device takes the one of the account", null, "A", null, "take"],
    ["one from before accounts kept them goes to the account", "A", null, null, "send"],
    ["disconnected somewhere else, it is forgotten here", "A", null, "yes", "forget"],
    ["changed somewhere else, the new one is taken", "A", "B", "yes", "take"],
    ["typed here without connection, it is sent", "B", "A", "changed", "send"],
    ["disconnected here without connection, it goes from the account", null, "A", "changed", "send"],
    ["the same at both ends", "A", "A", "yes", "nothing"],
    ["none at all", null, null, "", "nothing"],
  ])("%s", (_, mine, theirs, known, what) => {
    expect(decide(mine, theirs, known)).toBe(what);
  });
});
