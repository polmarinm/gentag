import { expect, it } from "vitest";
import { withoutNames } from "../../scripts/names.mts";

it("takes out names and ways to reach people, and leaves the rest", () => {
  const people = ["sara.holm@example.com", "Jo Ek", "jens87@example.com"];
  const text = JSON.stringify({ name: "x", original: "Jeg hedder Sara og bor i Holmegade. Skriv til sara.holm@example.com eller 12 34 56 78 90.", day: "2026-12-27", week: "2026-12-21", jens: 1, said: "jens siger hej", ms: 1234567 });
  const clean = JSON.parse(withoutNames(text, people));
  expect(clean.original).toBe("Jeg hedder [name] og bor i Holmegade. Skriv til [email] eller [number].");
  expect(clean).toMatchObject({ name: "x", day: "2026-12-27", week: "2026-12-21", jens: 1, said: '[name] siger hej', ms: 1234567 });
});
