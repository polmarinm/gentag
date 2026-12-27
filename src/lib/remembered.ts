import { useSyncExternalStore } from "react";

const watchers = new Set<() => void>();
const watch = (f: () => void) => {
  watchers.add(f);
  return () => void watchers.delete(f);
};

/** A small preference of this device, the same wherever it is shown. */
export function useRemembered(key: string): [string | null, (value: string) => void] {
  const read = () => {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  return [useSyncExternalStore(watch, read, () => null), (value) => {
    try {
      localStorage.setItem(key, value);
    } catch {}
    watchers.forEach((f) => f());
  }];
}
