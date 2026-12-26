"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useLayoutEffect, useMemo, useState } from "react";
import Session from "@/components/learn/Session";
import { STEPS } from "@/lib/lesson";
import type { Want } from "@/lib/session";
import type { TextStep } from "@/lib/types";

/** /learn · /learn?only=review · /learn?text=<id>&step=listen */
export default function LearnPage() {
  const q = useSearchParams();
  const [text, step, only] = [q.get("text"), q.get("step"), q.get("only")];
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
  const again = useCallback(() => (text || only ? router.replace("/learn") : renew()), [text, only, router, renew]);
  return <Session key={`${n}.${text}.${step}.${only}`} want={want} onAgain={again} />;
}
