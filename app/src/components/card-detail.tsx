"use client";

import { AnimatePresence, motion } from "motion/react";
import { ExternalLink, X } from "lucide-react";
import { useState } from "react";
import { CARD_TEMPLATES, categoryLabel } from "@/lib/lootly/catalog";
import { explorerAddr } from "@/lib/magicblock/endpoints";
import type { CollectibleView } from "@/lib/data/types";
import { CardImage, RarityTag } from "./collectible";
import { useLootly } from "./providers";
import { Badge, Button, fmtSol, short } from "./ui";

export function CardDetail({ card, onClose, owned }: { card: CollectibleView | null; onClose: () => void; owned: boolean }) {
  const { service, run } = useLootly();
  const [price, setPrice] = useState("0.05");
  return (
    <AnimatePresence>
      {card && (
        <motion.div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm md:items-center md:p-6" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} onClick={(e) => e.stopPropagation()}
            className="grid max-h-[92dvh] w-full max-w-3xl gap-6 overflow-y-auto rounded-t-3xl border border-ink-700 bg-ink-900 p-6 md:grid-cols-[260px_1fr] md:rounded-3xl">
            <CardImage template={card.template} serial={card.serial} />
            <div className="relative">
              <button onClick={onClose} className="absolute right-0 top-0 text-ink-400 hover:text-ink-100" aria-label="Close"><X className="size-5" /></button>
              <RarityTag rarity={card.rarity} />
              <h2 className="mt-1 font-display text-2xl font-semibold">{card.name}</h2>
              <p className="mt-1 text-sm text-ink-400">{CARD_TEMPLATES[card.template]?.blurb}</p>
              <dl className="mt-5 grid grid-cols-[110px_1fr] gap-y-2 text-sm">
                <dt className="text-ink-500">Category</dt><dd>{categoryLabel(card.category)} · {CARD_TEMPLATES[card.template]?.kind}</dd>
                <dt className="text-ink-500">Collection</dt><dd>LOOTLY Season 1</dd>
                <dt className="text-ink-500">Serial</dt><dd className="num">#{card.serial}</dd>
                <dt className="text-ink-500">Asset</dt><dd className="num break-all">{card.demo ? <span className="text-gold-300">{card.asset} (demo, not onchain)</span> : <a className="text-volt-300 hover:underline" href={explorerAddr(card.asset)} target="_blank" rel="noreferrer">{short(card.asset, 6)} <ExternalLink className="inline size-3" /></a>}</dd>
                <dt className="text-ink-500">Owner</dt><dd className="num">{short(card.owner, 6)}</dd>
                <dt className="text-ink-500">Metadata</dt><dd className="truncate"><a className="text-volt-300 hover:underline" href={card.uri} target="_blank" rel="noreferrer">{card.uri}</a></dd>
                <dt className="text-ink-500">Acquired</dt><dd>Pack opening {short(card.opening, 6)} · {new Date(card.mintedAt * 1000).toLocaleString()}</dd>
              </dl>
              {!card.demo && <p className="mt-3 text-[11px] text-ink-500">Ownership is the Metaplex Core asset&apos;s owner field. Verify it in any explorer; LOOTLY&apos;s CardRecord PDA stores the provenance.</p>}
              {owned && (card.listedPrice !== undefined ? (
                <div className="mt-6 flex items-center gap-3"><Badge tone="gold">Listed · {fmtSol(card.listedPrice)}</Badge>
                  <Button size="sm" variant="ghost" onClick={() => run("Cancelling listing", () => service.cancelListing(card.asset)).then(onClose)}>Cancel listing</Button></div>
              ) : (
                <form className="mt-6 flex gap-2" onSubmit={(e) => { e.preventDefault(); run("Listing card", () => service.listCard(card.asset, BigInt(Math.round(Number(price) * 1e9)))).then(onClose); }}>
                  <input value={price} onChange={(e) => setPrice(e.target.value)} className="num focus-ring h-10 w-28 rounded-xl border border-ink-600 bg-ink-850 px-3 text-sm" />
                  <span className="self-center text-xs text-ink-400">SOL</span>
                  <Button type="submit">List for sale</Button>
                </form>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
