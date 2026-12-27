/** Everything that is yours: to take with you, or to erase. */
import { supabase, must } from "./supabase";
import { Zip } from "./zip";

const BUCKET = "media";
const PAGE = 1000;
/** With the column that puts them in order, so that no row is skipped between pages. */
const TABLES: Record<string, string[]> = {
  profiles: ["id"], texts: ["id"], sentences: ["id"], text_steps: ["text_id", "step"], items: ["id"], cards: ["id"], review_logs: ["id"],
  study_sessions: ["id"], recitations: ["id"], writings: ["id"], coach_messages: ["id"], events: ["id"], reminders: ["user_id"],
};

async function rows(table: string): Promise<Record<string, unknown>[]> {
  const all: Record<string, unknown>[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = supabase.from(table).select("*").range(from, from + PAGE - 1);
    for (const column of TABLES[table]) q = q.order(column);
    const page = must(await q) as Record<string, unknown>[];
    all.push(...page);
    if (page.length < PAGE) return all;
  }
}

/** Every file of a folder and of the ones inside it. */
async function filesIn(folder: string): Promise<string[]> {
  const all: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase.storage.from(BUCKET).list(folder, { limit: PAGE, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error(error.message);
    for (const f of data) {
      // A folder comes without an id.
      if (f.id) all.push(`${folder}/${f.name}`);
      else all.push(...(await filesIn(`${folder}/${f.name}`)));
    }
    if (data.length < PAGE) return all;
  }
}

/** For a spreadsheet, or for another app with cards. */
export function csv(lines: (string | null)[][]): string {
  const cell = (s: string | null) => `"${(s ?? "").replace(/"/g, '""')}"`;
  // Excel needs the mark at the beginning to read accents.
  return `\ufeff${lines.map((l) => l.map(cell).join(",")).join("\r\n")}\r\n`;
}

export async function takeOut(userId: string, onProgress: (done: number, total: number) => void): Promise<File> {
  const zip = new Zip();
  const files = await filesIn(userId);
  const names = Object.keys(TABLES);
  const total = names.length + files.length;
  let done = 0;
  const data: Record<string, Record<string, unknown>[]> = {};
  for (const table of names) {
    data[table] = await rows(table);
    onProgress(++done, total);
  }
  await zip.add("gentag.json", new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }));
  await zip.add("cards.csv", new Blob([csv([["target", "meaning", "mnemonic"], ...data.items.map((i) => [i.target, i.meaning, i.mnemonic] as (string | null)[])])]));
  await zip.add("texts.txt", new Blob([data.texts.map((t) => `${t.title}\n\n${t.content}\n`).join("\n———\n\n")]));
  for (const path of files) {
    const { data: blob } = await supabase.storage.from(BUCKET).download(path);
    // One that can't be read doesn't leave you without the rest.
    if (blob) await zip.add(`media/${path.slice(userId.length + 1)}`, blob);
    onProgress(++done, total);
  }
  return new File([zip.close()], `gentag-${new Date().toISOString().slice(0, 10)}.zip`, { type: "application/zip" });
}

/** Phones share it (to Files, to a computer…); computers download it. */
export async function keepFile(file: File) {
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] });
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement("a"), { href: url, download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Files first: the database refuses to delete an account that still has any. */
export async function deleteAccount(userId: string) {
  const files = await filesIn(userId);
  for (let i = 0; i < files.length; i += 100) {
    const { error } = await supabase.storage.from(BUCKET).remove(files.slice(i, i + 100));
    if (error) throw new Error(error.message);
  }
  must(await supabase.rpc("delete_account"));
}
