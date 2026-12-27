import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { crc32, Zip } from "@/lib/zip";

vi.mock("@/lib/supabase", () => ({ supabase: {}, must: (x: unknown) => x }));
const { csv } = await import("@/lib/account");

it("counts like everyone else", () => {
  expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
});

it("makes a zip that others can open", async () => {
  const zip = new Zip();
  await zip.add("smorrebrod.txt", new Blob(["rødgrød med fløde"]));
  await zip.add("media/a/b.bin", new Blob([new Uint8Array(70_000).fill(7)]));
  await zip.add("empty.txt", new Blob([]));
  const dir = mkdtempSync(join(tmpdir(), "gentag-zip-"));
  const file = join(dir, "x.zip");
  writeFileSync(file, Buffer.from(await zip.close().arrayBuffer()));
  expect(execFileSync("unzip", ["-t", file], { encoding: "utf8" })).toContain("No errors detected");
  execFileSync("unzip", ["-q", file, "-d", dir]);
  expect(readFileSync(join(dir, "smorrebrod.txt"), "utf8")).toBe("rødgrød med fløde");
  expect(readFileSync(join(dir, "media/a/b.bin"))).toHaveLength(70_000);
});

it("writes a table that a spreadsheet understands", () => {
  expect(csv([["a", "b"], ['say "hej"', null], ["one,\ntwo", "x"]])).toBe('\ufeff"a","b"\r\n"say ""hej""",""\r\n"one,\ntwo","x"\r\n');
});
