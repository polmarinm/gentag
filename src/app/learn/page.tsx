"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import Session from "@/components/learn/Session";
import type { More } from "@/components/learn/Summary";
import { STEPS } from "@/lib/lesson";
import type { Block, Want } from "@/lib/session";
import type { TextStep } from "@/lib/types";

/** The pages a session can be started from, besides Today. */
const ORIGIN = /^\/(practice|cards|texts\/[\w-]+)$/;

/**
 * /learn · /learn?only=review · /learn?text=<id>&step=listen, and &from=<page to go back to>.
 * &after=review when the cards have just been done. Without a step, a text goes on with its next one,
 * and &lesson=2 says in which of its lessons.
 */
export default function LearnPage() {
  const q = useSearchParams();
  const [text, step, only, after, from] = [q.get("text"), q.get("step"), q.get("only"), q.get("after"), q.get("from")];
  const lesson = Math.max(0, Math.floor(Number(q.get("lesson")))) || 0;
  const home = from && ORIGIN.test(from) ? from : "/";
  const want = useMemo<Want>(
    () => ({
      ...(only === "review" && { only }),
      ...(after === "review" && { after }),
      ...(text && { text, lesson, ...(STEPS.includes(step as TextStep) && { step: step as TextStep }) }),
    }),
    [text, lesson, step, only, after],
  );
  // Next keeps the last screens alive: coming back must be a new session.
  const [n, setN] = useState(0);
  const renew = useCallback(() => setN((x) => x + 1), []);
  useLayoutEffect(() => renew, [renew]);
  const router = useRouter();
  const now = q.toString();
  // Started from a text, it goes on with it while it lasts. If not, the path decides: words and steps take turns.
  const again = useCallback((done: Block["kind"], more: More | null) => {
    const next = new URLSearchParams({ ...(more && { text: more.text, ...(more.lesson && { lesson: `${more.lesson}` }) }), ...(done === "review" && { after: "review" }), ...(home !== "/" && { from: home }) }).toString();
    if (next === now) renew();
    else router.replace(next ? `/learn?${next}` : "/learn");
  }, [home, now, router, renew]);
  return <Session key={`${n}.${now}`} want={want} home={home} onAgain={again} />;
}
