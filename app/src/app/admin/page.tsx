"use client";

import { useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { ShieldAlert } from "lucide-react";
import { useData } from "@/components/hooks";
import { useLootly } from "@/components/providers";
import { Badge, Button, Eyebrow, Panel, SectionTitle, StateBadge } from "@/components/ui";
import { CATEGORIES, RARITIES } from "@/lib/lootly/catalog";
import { DemoService } from "@/lib/data/demo";
import { TOURNAMENT_FORMATS } from "@/lib/data/seeds";

const input = "focus-ring h-10 w-full rounded-xl border border-ink-600 bg-ink-850 px-3 text-sm";
const toTs = (v: string) => Math.floor(new Date(v).getTime() / 1000);
const local = (offsetS: number) => new Date(Date.now() + offsetS * 1000 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export default function Admin() {
  const { service, run } = useLootly();
  const { publicKey } = useWallet();
  const admin = useData(() => service.isAdmin(publicKey), [publicKey?.toBase58()]);
  const markets = useData(() => service.listMarkets(), [], ["*"]);
  const packs = useData(() => service.listPacks(), []);

  const [mk, setMk] = useState({ category: 0, title: "", criteriaUri: "/api/market-meta/nova-vs-choir", open: local(0), close: local(3600) });
  const [tn, setTn] = useState({ name: "", format: 0, privatePicks: false, start: local(0), end: local(7200), fee: "25", bonus: "500", markets: [] as string[] });
  const [res, setRes] = useState({ market: "", outcome: 1, evidence: "https://" });
  const [pk, setPk] = useState<{ id: number; weights: string; price: string; cards: number; active: boolean } | null>(null);

  if (admin.data === false) {
    return (
      <Panel className="p-8 text-center">
        <ShieldAlert className="mx-auto size-8 text-gold-400" />
        <p className="mt-3 font-display text-xl font-semibold">Admin only</p>
        <p className="mt-1 text-sm text-ink-400">Connect the wallet stored as Config.admin (or Config.resolver). Every action here is also enforced by the program.</p>
      </Panel>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight">Admin console</h1>
          <p className="mt-1 text-sm text-ink-400">Create markets and tournaments, resolve outcomes and configure packs. {service.mode === "demo" ? "Demo: anyone can use this; changes stay in your browser." : "Devnet: signer must be the configured admin / resolver."}</p>
        </div>
        {service instanceof DemoService && <Button variant="outline" size="sm" onClick={() => { (service as DemoService).reset(); }}>Reset demo data</Button>}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Panel className="p-5">
          <SectionTitle title="Create market" sub="Creates on Solana, then delegates to the ER" />
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); run("Creating market", () => service.adminCreateMarket({ category: mk.category, title: mk.title, criteriaUri: mk.criteriaUri, openTs: toTs(mk.open), closeTs: toTs(mk.close), meta: { description: "", criteria: "", source: mk.criteriaUri } })); }}>
            <select className={input} value={mk.category} onChange={(e) => setMk({ ...mk, category: +e.target.value })}>{CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}</select>
            <input className={input} required maxLength={80} placeholder="Market question (≤ 80 chars)" value={mk.title} onChange={(e) => setMk({ ...mk, title: e.target.value })} />
            <input className={input} required maxLength={96} placeholder="Criteria URI (JSON: description, criteria, source)" value={mk.criteriaUri} onChange={(e) => setMk({ ...mk, criteriaUri: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-ink-400">Opens<input type="datetime-local" className={input} value={mk.open} onChange={(e) => setMk({ ...mk, open: e.target.value })} /></label>
              <label className="text-xs text-ink-400">Closes<input type="datetime-local" className={input} value={mk.close} onChange={(e) => setMk({ ...mk, close: e.target.value })} /></label>
            </div>
            <Button type="submit">Create market</Button>
          </form>
        </Panel>

        <Panel className="p-5">
          <SectionTitle title="Create tournament" sub="Prize split is fixed in the program: 50/30/20" />
          <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); run("Creating tournament", () => service.adminCreateTournament({ name: tn.name, format: tn.format, privatePicks: tn.privatePicks, startTs: toTs(tn.start), endTs: toTs(tn.end), entryFee: BigInt(tn.fee || 0), bonusPrize: BigInt(tn.bonus || 0), markets: tn.markets })); }}>
            <input className={input} required maxLength={48} placeholder="Name" value={tn.name} onChange={(e) => setTn({ ...tn, name: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <select className={input} value={tn.format} onChange={(e) => setTn({ ...tn, format: +e.target.value })}>{TOURNAMENT_FORMATS.map((f, i) => <option key={f} value={i}>{f}</option>)}</select>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={tn.privatePicks} onChange={(e) => setTn({ ...tn, privatePicks: e.target.checked })} />Blind picks</label>
              <label className="text-xs text-ink-400">Start<input type="datetime-local" className={input} value={tn.start} onChange={(e) => setTn({ ...tn, start: e.target.value })} /></label>
              <label className="text-xs text-ink-400">End<input type="datetime-local" className={input} value={tn.end} onChange={(e) => setTn({ ...tn, end: e.target.value })} /></label>
              <label className="text-xs text-ink-400">Entry fee (credits)<input className={input} value={tn.fee} onChange={(e) => setTn({ ...tn, fee: e.target.value.replace(/\D/g, "") })} /></label>
              <label className="text-xs text-ink-400">Bonus prize (credits)<input className={input} value={tn.bonus} onChange={(e) => setTn({ ...tn, bonus: e.target.value.replace(/\D/g, "") })} /></label>
            </div>
            <Eyebrow>Markets in scoring order (max 8)</Eyebrow>
            <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl bg-ink-850 p-2">
              {(markets.data ?? []).filter((m) => m.state === "live" || m.state === "upcoming").map((m) => (
                <label key={m.key} className="flex items-center gap-2 text-xs">
                  <input type="checkbox" checked={tn.markets.includes(m.key)} disabled={!tn.markets.includes(m.key) && tn.markets.length >= 8}
                    onChange={(e) => setTn({ ...tn, markets: e.target.checked ? [...tn.markets, m.key] : tn.markets.filter((k) => k !== m.key) })} />
                  {tn.markets.includes(m.key) && <span className="num text-volt-300">{tn.markets.indexOf(m.key) + 1}.</span>}<span className="truncate">{m.title}</span>
                </label>
              ))}
            </div>
            <Button type="submit" disabled={!tn.markets.length}>Create tournament</Button>
          </form>
        </Panel>
      </div>

      <Panel className="p-5">
        <SectionTitle title="Resolve markets" sub="Resolver proposes with evidence → challenge window → anyone finalizes" />
        <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
          <div className="space-y-1">
            {(markets.data ?? []).filter((m) => m.state !== "finalized").map((m) => (
              <button key={m.key} onClick={() => setRes({ ...res, market: m.key })} className={`flex w-full items-center gap-3 rounded-xl p-3 text-left text-sm ${res.market === m.key ? "bg-ink-800 ring-1 ring-volt-500/40" : "hover:bg-ink-850"}`}>
                <span className="flex-1 truncate">{m.title}</span><StateBadge state={m.state} />
                {m.state === "proposed" && <Badge tone="gold">{["", "YES", "NO", "VOID"][m.outcome]}</Badge>}
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-3 gap-2">
              {[1, 2, 3].map((o) => <Button key={o} variant={res.outcome === o ? (o === 1 ? "yes" : o === 2 ? "no" : "outline") : "ghost"} onClick={() => setRes({ ...res, outcome: o })}>{["", "YES", "NO", "VOID"][o]}</Button>)}
            </div>
            <input className={input} maxLength={96} placeholder="Evidence URI" value={res.evidence} onChange={(e) => setRes({ ...res, evidence: e.target.value })} />
            <Button disabled={!res.market} onClick={() => run("Proposing resolution", () => service.adminPropose(res.market, res.outcome, res.evidence))}>Propose outcome</Button>
            <Button variant="outline" disabled={!res.market} onClick={() => run("Challenging", () => service.adminChallenge(res.market))}>Challenge current proposal</Button>
            <Button variant="ghost" disabled={!res.market} onClick={() => run("Finalizing", () => service.finalize(res.market))}>Finalize (after window)</Button>
          </div>
        </div>
      </Panel>

      <Panel className="p-5">
        <SectionTitle title="Packs" sub="Weights in basis points (must sum to 10,000), enforced onchain" />
        <div className="grid gap-4 md:grid-cols-2">
          {(packs.data ?? []).map((p) => {
            const edit = pk?.id === p.id ? pk : null;
            return (
              <div key={p.id} className="rounded-xl bg-ink-850 p-4">
                <div className="flex items-center justify-between"><p className="font-medium">{p.name}</p><Badge tone={p.active ? "live" : "neutral"}>{p.active ? "active" : "paused"}</Badge></div>
                {edit ? (
                  <div className="mt-3 space-y-2">
                    <input className={input} value={edit.weights} onChange={(e) => setPk({ ...edit, weights: e.target.value })} />
                    <p className="text-[11px] text-ink-500">{RARITIES.join(", ")}</p>
                    <div className="grid grid-cols-3 gap-2">
                      <input className={input} value={edit.price} onChange={(e) => setPk({ ...edit, price: e.target.value })} title="lamports" />
                      <input className={input} type="number" min={1} max={5} value={edit.cards} onChange={(e) => setPk({ ...edit, cards: +e.target.value })} />
                      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={edit.active} onChange={(e) => setPk({ ...edit, active: e.target.checked })} />active</label>
                    </div>
                    <Button size="sm" onClick={() => run("Updating pack", () => service.adminUpdatePack(p.id, edit.active, BigInt(edit.price), edit.cards, edit.weights.split(",").map((x) => +x.trim()))).then(() => setPk(null))}>Save</Button>
                  </div>
                ) : (
                  <>
                    <p className="num mt-2 text-xs text-ink-400">{p.weights.join(" / ")} · {p.cards} cards · {String(p.priceLamports)} lamports · opened {p.opened}</p>
                    <Button size="sm" variant="ghost" className="mt-2" onClick={() => setPk({ id: p.id, weights: p.weights.join(","), price: String(p.priceLamports), cards: p.cards, active: p.active })}>Edit</Button>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </Panel>
    </div>
  );
}
