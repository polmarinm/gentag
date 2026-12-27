/** Takes out of a text the names and addresses of the people who have an account, and anything that looks like a way to reach someone. */
export function withoutNames(text: string, people: string[]): string {
  const words = new Set<string>();
  for (const p of people) {
    const local = p.split("@")[0];
    for (const w of [local, ...local.split(/[._+\d-]+/), ...(p.includes("@") ? [] : p.split(/\s+/))]) if (w.length >= 3) words.add(w);
  }
  const clean = text
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, "[email]")
    .replace(/(?<![\w.:-])\+?\d(?:[ .-]?\d){8,}(?![\w:-]|\.\d)/g, "[number]");
  if (!words.size) return clean;
  const list = [...words].sort((a, b) => b.length - a.length).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  // Only in what people wrote: the names of the fields stay.
  return clean.replace(new RegExp(`(?<![\\p{L}\\p{N}_])(?:${list})(?![\\p{L}\\p{N}_])(?!":)`, "giu"), "[name]");
}
