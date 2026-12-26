"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ConnectAi } from "@/components/Ai";
import Cactus from "@/components/Cactus";
import { ErrorNote, errText, Loading } from "@/components/ui";
import { finishConnect } from "@/lib/connect";
import { useT } from "@/lib/i18n";
import { notify } from "@/lib/notice";

/** Where OpenRouter sends you back. */
export default function ConnectPage() {
  const t = useT();
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const started = useRef(false);
  useEffect(() => {
    // The code works only once.
    if (started.current) return;
    started.current = true;
    finishConnect(location.search).then(
      (from) => {
        notify(t("ai.connected"));
        router.replace(from);
      },
      (e) => setErr(errText(e)),
    );
  }, [router, t]);

  if (!err) return <Loading label={t("ai.connecting")} />;
  return (
    <div className="flex min-h-dvh flex-col justify-center gap-6 py-8">
      <Cactus className="mx-auto size-28" />
      <ErrorNote message={err} />
      <ConnectAi onKey={() => router.replace("/")} />
      <button className="btn btn-ghost w-full" onClick={() => router.replace("/")}>{t("back")}</button>
    </div>
  );
}
