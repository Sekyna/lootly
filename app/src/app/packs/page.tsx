"use client";

import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, ExternalLink, Loader2, ShieldAlert, ShieldCheck, Sparkles } from "lucide-react";
import { useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { CardImage, RarityTag } from "@/components/collectible";
import { useData } from "@/components/hooks";
import { PlayerGate } from "@/components/player-gate";
import { useLootly } from "@/components/providers";
import { Badge, Button, cx, Eyebrow, fmtSol, Panel, SectionTitle } from "@/components/ui";
import { CARD_TEMPLATES, RARITIES, RARITY_COLORS } from "@/lib/lootly/catalog";
import { deriveDraws } from "@/lib/lootly/math";
import { explorerTx } from "@/lib/magicblock/endpoints";
import type { OpeningView, PackView, TemplateView } from "@/lib/data/types";

export default function Packs() {
  const { service } = useLootly();
  const { publicKey } = useWallet();
  const packs = useData(() => service.listPacks(), []);
  const templates = useData(() => service.listTemplates(), []);
  const openings = useData(() => service.listOpenings(publicKey), [publicKey?.toBase58()], ["player"]);
  const [selected, setSelected] = useState(0);
  const pack = packs.data?.find((p) => p.id === selected) ?? packs.data?.[0];

  return (
    <div>
      <h1 className="font-display text-3xl font-bold tracking-tight">Packs</h1>
      <p className="mt-1 text-sm text-ink-400">Every draw comes from MagicBlock VRF and the odds below are enforced by the program. Cards mint as Metaplex Core assets you own.</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[340px_1fr]">
        <div className="flex flex-col gap-3">
          {(packs.data ?? []).map((p) => (
            <button key={p.id} onClick={() => setSelected(p.id)} className={cx("panel panel-hover flex items-center gap-4 p-4 text-left", pack?.id === p.id && "!border-volt-500/60 bg-ink-850")}>
              <PackArt pack={p} small />
              <div className="flex-1">
                <p className="font-display font-semibold">{p.name}</p>
                <p className="text-xs text-ink-400">{p.tagline}</p>
                <p className="num mt-1 text-sm text-gold-300">{fmtSol(p.priceLamports)} <span className="text-xs text-ink-500">devnet</span></p>
              </div>
            </button>
          ))}
          {pack && <OddsTable pack={pack} templates={templates.data ?? []} />}
        </div>
        <div>
          {pack && <PlayerGate>{() => <Opener pack={pack} templates={templates.data ?? []} />}</PlayerGate>}
        </div>
      </div>

      <section className="mt-12">
        <SectionTitle title="Your recent openings" sub="Request and fulfilment references are public for audit" />
        <div className="grid gap-3 md:grid-cols-2">
          {(openings.data ?? []).map((o) => <OpeningRow key={o.key} o={o} />)}
          {!openings.data?.length && <p className="text-sm text-ink-500">No openings yet.</p>}
        </div>
      </section>
    </div>
  );
}

function PackArt({ pack, small }: { pack: PackView; small?: boolean }) {
  const gold = pack.id === 1;
  return (
    <div className={cx("relative overflow-hidden rounded-xl ring-1", small ? "h-20 w-14" : "h-80 w-56", gold ? "bg-gradient-to-br from-gold-500/50 via-[#1a1626] to-onyx ring-gold-400/40" : "bg-gradient-to-br from-volt-600/50 via-[#1a1626] to-onyx ring-volt-500/40")}>
      <div className="foil absolute inset-0" />
      {!small && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
          <span className="font-display text-xs font-bold tracking-[0.3em] text-white/70">LOOTLY · S1</span>
          <span className={cx("font-display text-3xl font-bold", gold ? "text-[#ffe199]" : "text-[#c1b3ff]")}>{pack.name.split(" ")[0]}</span>
          <span className="text-xs text-white/60">{pack.cards} cards</span>
        </div>
      )}
    </div>
  );
}

function OddsTable({ pack, templates }: { pack: PackView; templates: TemplateView[] }) {
  return (
    <Panel className="p-4">
      <Eyebrow>Published odds per card</Eyebrow>
      <ul className="mt-3 space-y-2">
        {pack.weights.map((w, i) => (
          <li key={i} className="flex items-center gap-3 text-sm">
            <span className="w-24"><RarityTag rarity={i} /></span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-800"><div className="h-full rounded-full" style={{ width: `${Math.max(1, w / 100)}%`, background: RARITY_COLORS[i] }} /></div>
            <span className="num w-14 text-right text-ink-300">{(w / 100).toFixed(w < 100 ? 2 : 1)}%</span>
            <span className="num w-6 text-right text-xs text-ink-500">{templates.filter((t) => t.rarity === i).length}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] text-ink-500">Weights live in the PackConfig account and the VRF callback applies them onchain. If a tier has no cards, the draw falls to the next lower tier. Right column: cards per tier.</p>
    </Panel>
  );
}

type Phase = "idle" | "opening" | "reveal";

function Opener({ pack, templates }: { pack: PackView; templates: TemplateView[] }) {
  const { service, run, bump } = useLootly();
  const [phase, setPhase] = useState<Phase>("idle");
  const [steps, setSteps] = useState<string[]>([]);
  const [opening, setOpening] = useState<OpeningView | null>(null);
  const [revealed, setRevealed] = useState(0);
  const [err, setErr] = useState<string | null>(null);

  async function open() {
    setErr(null); setSteps([]); setOpening(null); setRevealed(0); setPhase("opening");
    try {
      const o = await service.openPack(pack.id, (s) => setSteps((x) => [...x, s]));
      setOpening(o); setPhase("reveal"); bump();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e)); setPhase("idle");
    }
  }

  const tpl = (i: number) => templates[i] ?? { name: CARD_TEMPLATES[i]?.name ?? "?", rarity: 0, category: 0 };

  return (
    <Panel className="relative min-h-[520px] overflow-hidden p-6">
      <AnimatePresence mode="wait">
        {phase === "idle" && (
          <motion.div key="idle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.96 }} className="flex flex-col items-center justify-center gap-6 py-8">
            <motion.div animate={{ y: [0, -8, 0] }} transition={{ repeat: Infinity, duration: 3, ease: "easeInOut" }}><PackArt pack={pack} /></motion.div>
            <div className="text-center">
              <p className="font-display text-2xl font-semibold">{pack.name}</p>
              <p className="text-sm text-ink-400">{pack.cards} cards · {fmtSol(pack.priceLamports)} on devnet</p>
            </div>
            <Button variant="gold" size="lg" disabled={!pack.active} onClick={open}><Sparkles className="size-5" />{service.mode === "demo" ? "Open (demo draw)" : "Open with MagicBlock VRF"}</Button>
            {err && <p className="max-w-md text-center text-sm text-no">{err}</p>}
          </motion.div>
        )}
        {phase === "opening" && (
          <motion.div key="opening" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 1.1 }} className="flex flex-col items-center justify-center gap-8 py-8">
            <motion.div animate={{ rotate: [0, -3, 3, -2, 2, 0], scale: [1, 1.02, 1] }} transition={{ repeat: Infinity, duration: 0.9 }}><PackArt pack={pack} /></motion.div>
            <ul className="w-full max-w-md space-y-2 text-sm">
              {steps.map((s, i) => (
                <li key={i} className="flex items-center gap-2 text-ink-300">
                  {i === steps.length - 1 ? <Loader2 className="size-4 animate-spin text-volt-400" /> : <CheckCircle2 className="size-4 text-yes" />}{s}
                </li>
              ))}
            </ul>
          </motion.div>
        )}
        {phase === "reveal" && opening && (
          <motion.div key="reveal" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <p className="font-display text-xl font-semibold">{revealed < opening.cards.length ? "Tap to reveal" : "Your pull"}</p>
              {opening.verified ? <Badge tone="live"><ShieldCheck className="size-3" />VRF verified onchain</Badge> : <Badge tone="warn"><ShieldAlert className="size-3" />Demo draw, not verifiable</Badge>}
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
              {opening.cards.map((c, i) => (
                <FlipCard key={i} flipped={i < revealed} onClick={() => i === revealed && setRevealed(i + 1)} template={c.template} rarity={c.rarity} name={tpl(c.template).name}
                  minted={c.minted} onMint={() => run(`Minting ${tpl(c.template).name}`, () => service.mintCard(opening.key, i)).then((r) => {
                    if (r) setOpening((o) => o && { ...o, cards: o.cards.map((x, j) => (j === i ? { ...x, minted: true } : x)) });
                  })} />
              ))}
            </div>
            {revealed < opening.cards.length && <div className="mt-4 text-center"><Button variant="ghost" size="sm" onClick={() => setRevealed(opening.cards.length)}>Reveal all</Button></div>}
            {revealed >= opening.cards.length && (
              <>
                <Verification o={opening} pack={pack} templates={templates} />
                <div className="mt-4 flex justify-center"><Button variant="outline" onClick={() => setPhase("idle")}>Open another</Button></div>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </Panel>
  );
}

function FlipCard({ flipped, onClick, template, rarity, name, minted, onMint }: {
  flipped: boolean; onClick: () => void; template: number; rarity: number; name: string; minted: boolean; onMint: () => void;
}) {
  const high = rarity >= 3;
  return (
    <div className="flex flex-col items-center gap-2">
      <button onClick={onClick} className="relative w-full [perspective:1000px]" aria-label={flipped ? name : "Reveal card"}>
        <motion.div animate={{ rotateY: flipped ? 180 : 0 }} transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }} className="relative aspect-[300/420] w-full [transform-style:preserve-3d]">
          <div className="absolute inset-0 flex items-center justify-center rounded-[14px] bg-gradient-to-br from-volt-600/60 to-onyx ring-1 ring-volt-500/40 [backface-visibility:hidden]">
            <span className="font-display text-sm font-bold tracking-[0.3em] text-white/60">LOOTLY</span>
          </div>
          <div className="absolute inset-0 [backface-visibility:hidden] [transform:rotateY(180deg)]">
            <CardImage template={template} />
            {high && flipped && <motion.div initial={{ opacity: 0.9, scale: 0.8 }} animate={{ opacity: 0, scale: 1.6 }} transition={{ duration: 1.2 }} className="pointer-events-none absolute inset-0 rounded-[14px]" style={{ boxShadow: `0 0 80px 20px ${RARITY_COLORS[rarity]}` }} />}
          </div>
        </motion.div>
      </button>
      {flipped && (
        <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="flex w-full flex-col items-center gap-1.5 text-center">
          <RarityTag rarity={rarity} />
          {minted ? <Badge tone="live">In collection</Badge> : <Button size="sm" variant="outline" className="w-full" onClick={onMint}>Mint</Button>}
        </motion.div>
      )}
    </div>
  );
}

function Verification({ o, pack, templates }: { o: OpeningView; pack: PackView; templates: TemplateView[] }) {
  const local = o.randomness && templates.length
    ? deriveDraws(Uint8Array.from(o.randomness.match(/.{2}/g)!.map((h) => parseInt(h, 16))), o.cards.length, pack.weights, templates.map((t) => t.rarity))
    : null;
  const matches = !!local && local.every((d, i) => d.template === o.cards[i].template && d.rarity === o.cards[i].rarity);
  return (
    <div className="mt-6 rounded-xl bg-ink-850 p-4 text-xs ring-1 ring-ink-700">
      <p className="mb-2 font-semibold text-ink-200">{o.verified ? "Verifiable randomness" : "Demo draw details"}</p>
      <dl className="grid gap-1.5 md:grid-cols-[160px_1fr]">
        <dt className="text-ink-500">Opening account</dt><dd className="num break-all text-ink-300">{o.key}</dd>
        <dt className="text-ink-500">Randomness</dt><dd className="num break-all text-ink-300">{o.randomness}</dd>
        {o.verified && <><dt className="text-ink-500">Request / fulfil slot</dt><dd className="num text-ink-300">{o.requestedSlot} → {o.fulfilledSlot}</dd></>}
        {o.requestSignature && <><dt className="text-ink-500">Request tx</dt><dd><a className="inline-flex items-center gap-1 text-volt-300 hover:underline" href={explorerTx(o.requestSignature, "base")} target="_blank" rel="noreferrer">{o.requestSignature.slice(0, 20)}…<ExternalLink className="size-3" /></a></dd></>}
        <dt className="text-ink-500">Re-derived locally</dt>
        <dd className={matches ? "text-yes" : "text-no"}>{matches ? "✓ Cards match the published randomness + pack odds" : "Mismatch: report this opening"}</dd>
      </dl>
      {!o.verified && <p className="mt-3 text-gold-300">Demo mode uses browser randomness for the animation only. On devnet the program requests MagicBlock VRF and only the VRF program identity can fulfil the draw.</p>}
      <p className="mt-3 text-ink-500">Tier names: {RARITIES.join(" · ")}</p>
    </div>
  );
}

function OpeningRow({ o }: { o: OpeningView }) {
  return (
    <Panel className="flex items-center gap-4 p-3">
      <div className="flex -space-x-5">{o.cards.map((c, i) => <CardImage key={i} template={c.template} glow={false} className="w-9 ring-2 ring-ink-900" />)}</div>
      <div className="min-w-0 flex-1 text-xs">
        <p className="text-sm text-ink-100">Opening #{o.nonce}</p>
        <p className="truncate text-ink-500">{o.cards.filter((c) => c.minted).length}/{o.cards.length} minted · {o.status}</p>
      </div>
      {o.verified ? <Badge tone="live">VRF</Badge> : <Badge tone="warn">demo</Badge>}
    </Panel>
  );
}
