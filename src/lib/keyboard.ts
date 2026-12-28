import { useMemo, useSyncExternalStore } from "react";

/** Less than this is only the address bar coming and going. */
const KEYBOARD_PX = 150;

function room(): string {
  const v = window.visualViewport;
  if (!v || v.scale > 1.05 || document.documentElement.clientHeight - v.height < KEYBOARD_PX) return "";
  return `${Math.round(v.offsetTop)} ${Math.round(v.height)}`;
}
function onRoom(tell: () => void) {
  const v = window.visualViewport;
  v?.addEventListener("resize", tell);
  v?.addEventListener("scroll", tell);
  return () => {
    v?.removeEventListener("resize", tell);
    v?.removeEventListener("scroll", tell);
  };
}

/** The part of the screen that the phone's keyboard leaves free, or null when it is closed. */
export function useRoomAboveKeyboard(): { top: number; height: number } | null {
  const now = useSyncExternalStore(onRoom, room, () => "");
  return useMemo(() => {
    if (!now) return null;
    const [top, height] = now.split(" ").map(Number);
    return { top, height };
  }, [now]);
}
