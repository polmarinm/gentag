import { useCallback, useSyncExternalStore } from "react";
import { STRINGS } from "./strings";

/**
 * The words of the interface. All of them live in strings.ts, in English and
 * Spanish. "zz" turns every word into Chinese characters: it is how we check
 * that a screen can be used without reading it. Nobody is offered it: add
 * ?ui=zz to any address to turn it on, and ?ui=en to turn it off.
 */
export type UiLanguage = "en" | "es";
type Shown = UiLanguage | "zz";
export type Key = keyof typeof STRINGS;
export type Vars = Record<string, string | number>;
export type T = (key: Key, vars?: Vars) => string;

const STORED = "gentag.ui";
const listeners = new Set<() => void>();
let current: Shown | null = null;

function shown(): Shown {
  if (current) return current;
  try {
    const asked = new URLSearchParams(location.search).get("ui");
    if (asked) localStorage.setItem(STORED, asked);
    const v = asked ?? localStorage.getItem(STORED);
    current = v === "es" || v === "zz" ? v : "en";
  } catch {
    current = "en";
  }
  return current;
}

export function setUiLanguage(next: UiLanguage) {
  if (shown() === next || shown() === "zz") return;
  current = next;
  try {
    localStorage.setItem(STORED, next);
  } catch {}
  listeners.forEach((f) => f());
}

/** "One card|{n} cards": the first form is for n = 1. */
export function translate(lang: Shown, key: Key, vars: Vars = {}): string {
  const [en, es] = STRINGS[key];
  const forms = (lang === "es" ? es : en).split("|");
  let s: string = forms.length > 1 && vars.n !== 1 ? forms[1] : forms[0];
  if (lang === "zz") s = s.replace(/\{\w+\}|\p{L}+/gu, (w) => (w[0] === "{" ? w : hanzi(w)));
  return s.replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? ""));
}

const HANZI = "学语言听说读写今天开始继续复习课文练我设置朋友时间喜欢";
const hanzi = (word: string) =>
  Array.from({ length: Math.ceil(word.length / 3) }, (_, i) => HANZI[(word.charCodeAt(i) * 7 + i) % HANZI.length]).join("");

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

export function useUiLanguage(): Shown {
  return useSyncExternalStore(subscribe, shown, () => "en");
}

export function useT(): T {
  const lang = useUiLanguage();
  return useCallback((key, vars) => translate(lang, key, vars), [lang]);
}

/** Outside components: errors and the like. */
export const tr: T = (key, vars) => translate(shown(), key, vars);

/** "27 Dec", in the language of the interface and not of the browser. */
export const shortDate = (date: string | Date = new Date()) =>
  new Date(date).toLocaleDateString(shown() === "es" ? "es" : "en-GB", { day: "numeric", month: "short" });
