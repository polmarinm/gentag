"use client";

import { useCallback, useEffect, useState } from "react";

const PREFIX = "gentag.draft.";

function read(key: string): string | null {
  try {
    return localStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
}

/** Leaves something ready for a screen that is not open. */
export const leaveDraft = (key: string, value: string) => write(key, value);
export const hasDraft = (key: string) => !!read(key);

function write(key: string, value: string | null) {
  try {
    if (value) localStorage.setItem(PREFIX + key, value);
    else localStorage.removeItem(PREFIX + key);
  } catch {
    // Private mode or storage full: the text still lives on screen.
  }
}

/**
 * Text state that survives closing the app. Every keystroke is kept on the
 * device; `clear` forgets it once the text is safely in the database.
 */
export function useDraft(key: string, initial = "") {
  const [state, setState] = useState(() => ({ key, value: read(key) ?? initial }));
  // A different key is a different draft.
  if (state.key !== key) setState({ key, value: read(key) ?? initial });
  const setValue = useCallback(
    (value: string) => {
      setState({ key, value });
      write(key, value === initial ? null : value);
    },
    [key, initial],
  );
  const clear = useCallback(
    (value = "") => {
      setState({ key, value });
      write(key, null);
    },
    [key],
  );
  return [state.value, setValue, clear] as const;
}

export function hasDrafts(): boolean {
  try {
    return Object.keys(localStorage).some((k) => k.startsWith(PREFIX));
  } catch {
    return false;
  }
}

/** Signing out on a shared phone must not leave texts behind. */
export function forgetDrafts() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k);
  } catch {}
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}
