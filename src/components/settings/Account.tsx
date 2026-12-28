"use client";

import { Download, KeyRound, PackageCheck, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { signOut, useApp } from "@/components/AppShell";
import Cactus from "@/components/Cactus";
import { ErrorNote, errText, Sheet } from "@/components/ui";
import { deleteAccount, keepFile, takeOut } from "@/lib/account";
import { useT } from "@/lib/i18n";
import { eraseDevice } from "@/lib/sync";

/** What is yours: take it with you, change the password, or leave for good. */
export default function Account() {
  const t = useT();
  const { userId } = useApp();
  const [progress, setProgress] = useState<number | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function gather() {
    setErr(null);
    setProgress(0);
    try {
      setFile(await takeOut(userId, (done, total) => setProgress(done / total)));
    } catch (e) {
      setErr(errText(e));
    } finally {
      setProgress(null);
    }
  }
  async function leave() {
    setBusy(true);
    setErr(null);
    try {
      await deleteAccount(userId);
      eraseDevice(userId);
      await signOut();
    } catch (e) {
      setErr(/OWNER_STAYS/.test(String((e as Error).message)) ? t("account.ownerStays") : errText(e));
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 gap-2">
      {file ? (
        // Two taps: a phone only opens "share" straight after one.
        <button className="btn btn-primary btn-big text-base" onClick={() => void keepFile(file)}><PackageCheck className="size-6" /> {t("account.keep", { size: size(file.size) })}</button>
      ) : (
        <button className="btn btn-big relative justify-start overflow-hidden text-base" onClick={() => void gather()} disabled={progress !== null}>
          {progress !== null && <span className="absolute inset-y-0 start-0 bg-accent-soft transition-all" style={{ width: `${progress * 100}%` }} />}
          <Download className="relative size-6 text-accent" /> <span className="relative">{t(progress === null ? "account.download" : "account.gathering")}</span>
        </button>
      )}
      <Link href="/password" className="btn btn-big justify-start text-base"><KeyRound className="size-6 text-accent" /> {t("password.change")}</Link>
      <button className="btn btn-ghost text-danger" onClick={() => { setErr(null); setSure(false); setLeaving(true); }}><Trash2 className="size-5" /> {t("account.delete")}</button>
      {!leaving && <ErrorNote message={err} />}

      {leaving && (
        <Sheet onClose={() => !busy && setLeaving(false)} plain>
          <div className="flex flex-col items-center gap-4 text-center">
            <Cactus className="size-28" mood="sad" />
            <h2 className="h1">{t("account.deleteAsk")}</h2>
            <p className="text-muted">{t("account.deleteWhat")}</p>
            <label className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-2xl border-2 border-border px-4 text-start font-bold">
              <input type="checkbox" className="size-7 shrink-0 accent-danger" checked={sure} onChange={(e) => setSure(e.target.checked)} /> {t("account.deleteSure")}
            </label>
            <ErrorNote message={err} />
            <button className="btn btn-big bg-danger text-background" disabled={!sure || busy} onClick={() => void leave()}><Trash2 className="size-6" /> {t(busy ? "account.deleting" : "account.delete")}</button>
            <button className="btn btn-ghost w-full" disabled={busy} onClick={() => setLeaving(false)}>{t("account.stay")}</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

const size = (bytes: number) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} KB` : `${(bytes / 1e6).toFixed(1)} MB`);
