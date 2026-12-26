"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import Session from "@/components/learn/Session";
import { STEPS } from "@/lib/lesson";
import type { Want } from "@/lib/session";
import type { TextStep } from "@/lib/types";

/** The pages a session can be started from, besides Today. */
const ORIGIN = /^\/(practice|texts\/[\w-]+)$/;

/** /learn · /learn?only=review · /learn?text=<id>&step=listen, and &from=<page to go back to> */
export default function LearnPage() {
  const q = useSearchParams();
  const [text, step, only, from] = [q.get("text"), q.get("step"), q.get("only"), q.get("from")];
  const home = from && ORIGIN.test(from) ? from : "/";
  const want = useMemo<Want>(
    () => ({
      ...(only === "review" && { only }),
      ...(text && STEPS.includes(step as TextStep) && { text, step: step as TextStep }),
    }),
    [text, step, only],
  );
  // Next keeps the last screens alive: coming back must be a new session.
  const [n, setN] = useState(0);
  const renew = useCallback(() => setN((x) => x + 1), []);
  useLayoutEffect(() => renew, [renew]);
  const router = useRouter();
  // After a step you chose yourself, the path decides what follows.
  const again = useCallback(() => (text || only ? router.replace(home === "/" ? "/learn" : `/learn?from=${home}`) : renew()), [text, only, home, router, renew]);
  return <Session key={`${n}.${text}.${step}.${only}`} want={want} home={home} onAgain={again} />;
}
