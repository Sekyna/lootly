"use client";

import { useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { ShoppingBag } from "lucide-react";
import { CardDetail } from "@/components/card-detail";
import { CardImage, RarityTag } from "@/components/collectible";
import { useData } from "@/components/hooks";
import { useLootly } from "@/components/providers";
import { Button, Empty, fmtSol, Panel, short, Skeleton } from "@/components/ui";
import type { CollectibleView } from "@/lib/data/types";

export default function Marketplace() {
  const { service, run } = useLootly();
  const { publicKey } = useWallet();
  const me = publicKey?.toBase58() ?? "guest";
  const { data, loading, error } = useData(() => service.listListings(), [], ["market"]);
  const [open, setOpen] = useState<CollectibleView | null>(null);
  return (
    <div>
      <h1 className="font-display text-3xl font-bold tracking-tight">Marketplace</h1>
      <p className="mt-1 text-sm text-ink-400">Peer-to-peer. Listed cards sit in program escrow; a purchase moves devnet SOL to the seller and the asset to you in one transaction.</p>
      <div className="mt-6">
        {loading ? <div className="grid grid-cols-2 gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-80" />)}</div>
          : error ? <Empty title="Could not load listings">{error}</Empty>
            : data?.length ? (
              <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
                {data.map((l) => (
                  <Panel key={l.asset} className="flex flex-col p-3">
                    <button onClick={() => setOpen(l.card)}><CardImage template={l.card.template} serial={l.card.serial} /></button>
                    <p className="mt-3 truncate text-sm font-medium">{l.card.name}</p>
                    <RarityTag rarity={l.card.rarity} />
                    <div className="mt-3 flex items-center justify-between">
                      <span className="num font-semibold text-gold-300">{fmtSol(l.price)}</span>
                      <span className="text-xs text-ink-500">by {short(l.seller)}</span>
                    </div>
                    {l.seller === me
                      ? <Button size="sm" variant="ghost" className="mt-3" onClick={() => run("Cancelling listing", () => service.cancelListing(l.asset))}>Cancel</Button>
                      : <Button size="sm" className="mt-3" onClick={() => run(`Buying ${l.card.name}`, () => service.buyCard(l.asset))}>Buy now</Button>}
                  </Panel>
                ))}
              </div>
            ) : <Empty title="No listings yet" icon={<ShoppingBag className="size-6" />}>List a card from your Collection to start the market.</Empty>}
      </div>
      <CardDetail card={open} onClose={() => setOpen(null)} owned={false} />
    </div>
  );
}
