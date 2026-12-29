"use client";

import { Lightbulb } from "lucide-react";
import Link from "next/link";
import { useApp } from "@/components/AppShell";
import { AudioButton } from "@/components/ui";
import { useT } from "@/lib/i18n";
import { strengthOf, type ItemWithCards } from "@/lib/items";
import type { Line } from "@/lib/voices";

/** A word in a list: hear it, see how well you know it, and tap it to change it. */
export default function WordRow({ item, line, from }: { item: ItemWithCards; line: Line | null | undefined; /** Where closing it takes you, if it isn't to its text. */ from?: string }) {
  const { langs } = useApp();
  return (
    <div className="panel flex items-center gap-3 p-2.5">
      <AudioButton of={item} line={line} />
      <Link href={`/items/${item.id}${from ? `?from=${from}` : ""}`} className="min-w-0 flex-1 py-1 leading-tight">
        <span lang={langs.targetCode} className="block font-extrabold">{item.target}</span>
        <span className="block text-sm text-muted">{item.meaning}</span>
      </Link>
      {item.mnemonic && <Lightbulb className="size-5 text-recite" />}
      <Strength item={item} />
    </div>
  );
}

/** Three bars: new, learning, known. Red when it keeps slipping. */
function Strength({ item }: { item: ItemWithCards }) {
  const t = useT();
  const { bars, hard } = strengthOf(item);
  return (
    <span className="flex items-end gap-0.5 pe-1" role="img" aria-label={hard ? t("cards.hard") : `${bars}/3`}>
      {[1, 2, 3].map((n) => <span key={n} className={`w-1.5 rounded-full ${["h-2", "h-3.5", "h-5"][n - 1]} ${n <= bars ? (hard ? "bg-danger" : "bg-accent") : "bg-border"}`} />)}
    </span>
  );
}
