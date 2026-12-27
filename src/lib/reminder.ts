import { STRINGS } from "./strings";

type Key = keyof typeof STRINGS;

const DAILY: [Key, Key][] = [["remind.1", "remind.1.more"], ["remind.2", "remind.2.more"], ["remind.3", "remind.3.more"], ["remind.4", "remind.4.more"]];
const AWAY: [Key, Key] = ["remind.back", "remind.back.more"];

/** What today's reminder says. It invites; it never tells off. */
export function reminder(lang: string, silent: number, now: Date) {
  const [title, body] = silent > 7 ? AWAY : DAILY[Math.floor(now.getTime() / 86400_000) % DAILY.length];
  const say = (k: Key) => STRINGS[k][lang === "es" ? 1 : 0];
  return { title: say(title), body: say(body), url: "/?from=reminder" };
}
