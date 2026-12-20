"use client";

import Link from "next/link";
import { useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Layers } from "lucide-react";
import { CardDetail } from "@/components/card-detail";
import { RarityTag, TiltCard } from "@/components/collectible";
import { useData } from "@/components/hooks";
import { useLootly } from "@/components/providers";
import { Badge, cx, Empty, Panel, Skeleton } from "@/components/ui";
import { CARD_TEMPLATES, RARITIES } from "@/lib/lootly/catalog";
import type { CollectibleView } from "@/lib/data/types";

export default function Collection() {
  const { service } = useLootly();
  const { publicKey } = useWallet();
  const { data, loading, error } = useData(() => service.listCollection(publicKey), [publicKey?.toBase58()], ["player"]);
  const [open, setOpen] = useState<CollectibleView | null>(null);
  const [rarity, setRarity] = useState<number | null>(null);
  const owned = new Set((data ?? []).map((c) => c.template));
  const list = (data ?? []).filter((c) => rarity === null || c.rarity === rarity).sort((a, b) => b.rarity - a.rarity || b.serial - a.serial);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">Collection</h1>
          <p className="mt-1 text-sm text-ink-400">{service.mode === "demo" ? "Demo collection stored in this browser." : "Metaplex Core assets owned by your wallet, read directly from Solana."}</p>
        </div>
        <Panel className="px-4 py-3 text-sm"><span className="num text-xl font-semibold">{owned.size}</span><span className="text-ink-400"> / {CARD_TEMPLATES.length} Season 1 cards discovered</span></Panel>
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        <button onClick={() => setRarity(null)} className={cx("rounded-full px-3 py-1 text-xs ring-1", rarity === null ? "bg-volt-500/15 text-volt-300 ring-volt-500/40" : "text-ink-400 ring-ink-700")}>All · {data?.length ?? 0}</button>
        {RARITIES.map((r, i) => (
          <button key={r} onClick={() => setRarity(i)} className={cx("rounded-full px-3 py-1 text-xs ring-1", rarity === i ? "bg-ink-800 ring-ink-500" : "ring-ink-700")}><RarityTag rarity={i} /></button>
        ))}
      </div>
      <div className="mt-6">
        {loading ? <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="aspect-[300/420]" />)}</div>
          : error ? <Empty title="Could not load collection">{error}</Empty>
            : list.length ? (
              <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-5">
                {list.map((c) => (
                  <button key={c.asset} onClick={() => setOpen(c)} className="text-left">
                    <TiltCard template={c.template} serial={c.serial} />
                    <div className="mt-2 flex items-center justify-between gap-2"><p className="truncate text-sm font-medium">{c.name}</p>{c.listedPrice !== undefined && <Badge tone="gold">Listed</Badge>}</div>
                    <RarityTag rarity={c.rarity} />
                  </button>
                ))}
              </div>
            ) : <Empty title="No collectibles yet" icon={<Layers className="size-6" />}>Open a pack and mint your cards. <Link href="/packs" className="text-volt-300 underline">Go to Packs</Link></Empty>}
      </div>
      <CardDetail card={open} onClose={() => setOpen(null)} owned />
    </div>
  );
}
