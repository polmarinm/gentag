/**
 * Where you were in a long story, so that leaving half-way costs nothing: the
 * sentences still to come, in their order, because some may be left for the end.
 */
const key = (textId: string) => `gentag.place.${textId}`;

/** What is left of a text of `length` sentences. All of them, if what was kept makes no sense. */
export function leftOf(saved: string | null, length: number): number[] {
  const all = Array.from({ length }, (_, i) => i);
  let kept: unknown;
  try {
    kept = JSON.parse(saved ?? "null");
  } catch {}
  // It used to be only how many had been done.
  if (typeof kept === "number") return kept > 0 && kept < length ? all.slice(kept) : all;
  if (!Array.isArray(kept) || !kept.length) return all;
  const good = kept.every((s) => Number.isInteger(s) && s >= 0 && s < length) && new Set(kept).size === kept.length;
  return good ? kept : all;
}

export function savedPlace(textId: string, length: number): number[] {
  try {
    return leftOf(localStorage.getItem(key(textId)), length);
  } catch {
    return leftOf(null, length);
  }
}

/** With nothing left, the next time starts from the beginning. */
export function savePlace(textId: string, left: number[]) {
  try {
    if (left.length) localStorage.setItem(key(textId), JSON.stringify(left));
    else localStorage.removeItem(key(textId));
  } catch {}
}
