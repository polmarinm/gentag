"use client";

import { Check, Gift, Share, Ticket, Trash2, UserPlus, UserRound } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { ErrorNote, errText, Switch } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { supabase, must } from "@/lib/supabase";

type Invite = { code: string; uses_left: number; created_at: string; gift: string | null };

const linkOf = (code: string) => `${location.origin}/login?invite=${code}`;

/** Only for whoever runs this Gentag: a link for others to get in, and their AI paid if you want. */
export default function Invites() {
  const t = useT();
  const [invites, setInvites] = useState<Invite[]>([]);
  const [uses, setUses] = useState(1);
  const [gift, setGift] = useState(false);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setInvites(must(await supabase.from("invite_codes").select("*").order("created_at", { ascending: false })) as Invite[]);
    } catch (e) {
      setErr(errText(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function run(job: () => Promise<unknown>) {
    setBusy(true);
    setErr(null);
    try {
      await job();
      await load();
    } catch (e) {
      setErr(errText(e));
    } finally {
      setBusy(false);
    }
  }
  const create = () =>
    run(async () => {
      if (gift && !key.trim().startsWith("sk-")) throw new Error(t("err.keyShape"));
      must(await supabase.rpc("create_invite", { p_uses: uses, p_key: gift ? key.trim() : null }));
      setKey("");
      setGift(false);
    });
  const remove = (i: Invite) => {
    if (i.gift && !confirm(t("invites.deleteAsk"))) return;
    void run(async () => must(await supabase.from("invite_codes").delete().eq("code", i.code)));
  };
  async function share(code: string) {
    const url = linkOf(code);
    if (matchMedia("(pointer: coarse)").matches && navigator.share) return void navigator.share({ title: "Gentag", text: t("invites.message"), url }).catch(() => {});
    await navigator.clipboard?.writeText(url).then(() => setCopied(code), () => {});
  }

  return (
    <section className="space-y-3 border-t-2 border-border pt-6">
      <h2 className="h2 flex items-center gap-2"><Ticket className="size-6 text-accent" /> {t("invites")}</h2>
      <p className="text-sm text-muted">{t("invites.what")}</p>
      <div className="grid grid-cols-4 gap-2" role="group" aria-label={t("invites.people", { n: 2 })}>
        {[1, 2, 5, 10].map((n) => (
          <button key={n} aria-pressed={uses === n} onClick={() => setUses(n)} className={`btn px-1 text-xl ${uses === n ? "border-accent bg-accent-soft" : ""}`} aria-label={t("invites.people", { n })}><UserRound className="size-4 text-muted" /> {n}</button>
        ))}
      </div>
      <Switch on={gift} icon={Gift} label={t("invites.gift")} onChange={setGift} />
      {gift && (
        <div className="space-y-2">
          <p className="text-sm text-muted">{t("invites.giftHow")} <a className="font-bold underline" href="https://openrouter.ai/settings/keys" target="_blank" rel="noreferrer">openrouter.ai</a></p>
          <input className="input font-mono" type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-or-v1-…" aria-label={t("key.title")} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
        </div>
      )}
      <button className="btn btn-primary btn-big" onClick={() => void create()} disabled={busy}><UserPlus className="size-6" /> {t("invites.new")}</button>
      <ErrorNote message={err} />
      <ul className="grid grid-cols-1 gap-2">
        {invites.map((i) => (
          <li key={i.code} className="panel flex items-center gap-1 py-2">
            <div className={`min-w-0 flex-1 ${i.uses_left ? "" : "opacity-50"}`}>
              <p className="flex items-center gap-2 text-lg font-bold tracking-widest"><code>{i.code}</code> {i.gift && <Gift className="size-5 text-build" aria-label={t("ai.gift")} />}</p>
              <p className="text-sm text-muted">{t("invites.left", { n: i.uses_left })}</p>
            </div>
            <button className="btn btn-ghost btn-icon" aria-label={t("delete")} disabled={busy} onClick={() => remove(i)}><Trash2 className="size-5 text-muted" /></button>
            {i.uses_left > 0 && (
              <button className="btn btn-icon" aria-label={t("invites.share")} onClick={() => void share(i.code)}>
                {copied === i.code ? <Check className="size-6 text-accent" strokeWidth={3.5} /> : <Share className="size-6 text-accent" />}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
