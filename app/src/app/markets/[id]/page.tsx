"use client";

import Link from "next/link";
import { use, useState } from "react";
import { ArrowLeft, ExternalLink, FileCheck2, Gavel, Info, ShieldCheck } from "lucide-react";
import { useData } from "@/components/hooks";
import { ActivityFeed, ProbabilityChart, yesBps } from "@/components/market";
import { PlayerGate, SessionBadge } from "@/components/player-gate";
import { useLootly } from "@/components/providers";
import { Badge, Button, Countdown, cx, Empty, Eyebrow, fmtCredits, LiveDot, Panel, pct, short, StateBadge, Stat, useNow } from "@/components/ui";
import { categoryLabel } from "@/lib/lootly/catalog";
import * as M from "@/lib/lootly/math";
import { explorerAddr } from "@/lib/magicblock/endpoints";
import type { MarketView, PlayerView } from "@/lib/data/types";

export default function MarketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { service } = useLootly();
  const market = useData(() => service.getMarket(id), [id], [id]);
  const activity = useData(() => service.getActivity(id), [id], [id]);
  const history = useData(() => service.getHistory(id), [id], [id]);
  const m = market.data;

  if (market.loading) return <Panel className="h-96 animate-pulse" />;
  if (!m) return <Empty title="Market not found">{market.error}</Empty>;
  const p = yesBps(m);

  return (
    <div>
      <Link href="/markets" className="inline-flex items-center gap-1 text-sm text-ink-400 hover:text-ink-100"><ArrowLeft className="size-4" />Markets</Link>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Eyebrow>{categoryLabel(m.category)}</Eyebrow><StateBadge state={m.state} />
        {m.delegated && <Badge tone="er"><LiveDot className="bg-er" />Running on MagicBlock ER</Badge>}
        {m.demo && <Badge tone="warn">Demo data · fictional</Badge>}
      </div>
      <h1 className="mt-3 max-w-3xl font-display text-2xl font-bold leading-tight tracking-tight md:text-4xl">{m.title}</h1>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="flex flex-col gap-6">
          <Panel className="p-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <Eyebrow>Indicative YES probability</Eyebrow>
                <p className="num mt-1 text-4xl font-semibold text-yes">{pct(p)}</p>
              </div>
              <div className="grid grid-cols-3 gap-6 text-right">
                <Stat label="Volume" value={fmtCredits(m.volume)} sub="credits" />
                <Stat label="Players" value={m.yesCount + m.noCount} sub={`${m.yesCount} yes · ${m.noCount} no`} />
                <Stat label={m.state === "upcoming" ? "Opens" : "Closes"} value={m.state === "upcoming" ? <Countdown to={m.openTs} /> : m.state === "live" ? <Countdown to={m.closeTs} /> : "Closed"} />
              </div>
            </div>
            <div className="mt-5"><ProbabilityChart points={history.data ?? []} /></div>
            <div className="mt-3 flex justify-between text-xs text-ink-500"><span>YES pool <span className="num text-yes">{fmtCredits(m.yesPool)}</span></span><span>NO pool <span className="num text-no">{fmtCredits(m.noPool)}</span></span></div>
          </Panel>

          <Panel className="p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold"><Info className="size-4 text-volt-300" />About this market</h2>
            <p className="mt-2 text-sm text-ink-300">{m.description}</p>
            <dl className="mt-4 grid gap-4 text-sm md:grid-cols-2">
              <div><dt className="text-xs uppercase tracking-wider text-ink-500">Resolution criteria</dt><dd className="mt-1 text-ink-200">{m.criteria}</dd></div>
              <div><dt className="text-xs uppercase tracking-wider text-ink-500">Resolution source</dt><dd className="mt-1 text-ink-200">{m.source}</dd></div>
              <div><dt className="text-xs uppercase tracking-wider text-ink-500">Opens / closes</dt><dd className="num mt-1 text-ink-200">{new Date(m.openTs * 1000).toLocaleString()} → {new Date(m.closeTs * 1000).toLocaleString()}</dd></div>
              <div><dt className="text-xs uppercase tracking-wider text-ink-500">Mechanism</dt><dd className="mt-1 text-ink-200">Parimutuel pool. Winners split the whole pool pro-rata; empty winning side or VOID refunds all stakes.</dd></div>
            </dl>
            {!m.demo && <a href={explorerAddr(m.key, m.delegated ? "er" : "base")} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1 text-xs text-volt-300 hover:underline">Market account {short(m.key)} <ExternalLink className="size-3" /></a>}
          </Panel>

          <ResolutionRecord m={m} />

          <Panel className="p-5">
            <div className="flex items-center justify-between"><h2 className="font-display text-lg font-semibold">Live activity</h2>{m.state === "live" && <Badge tone="live"><LiveDot />streaming</Badge>}</div>
            <div className="mt-2"><ActivityFeed items={activity.data ?? []} /></div>
          </Panel>
        </div>

        <div className="lg:sticky lg:top-20 lg:self-start">
          <PlayerGate needSession={m.delegated}>{(player) => <TradePanel m={m} player={player} />}</PlayerGate>
        </div>
      </div>
    </div>
  );
}

function TradePanel({ m, player }: { m: MarketView; player: PlayerView }) {
  const { service, run } = useLootly();
  const pos = player.positions.find((x) => x.market === m.key);
  const [side, setSide] = useState<number>(pos?.side ?? M.YES);
  const [amount, setAmount] = useState("50");
  const amt = BigInt(Math.max(0, Math.floor(Number(amount) || 0)));
  const px = M.indicativeBps(m.yesPool, m.noPool, side);
  const proj = M.projectedPayout(amt, side, m.yesPool, m.noPool);
  const now = useNow();
  const canTrade = m.state === "live";

  return (
    <Panel className="p-5">
      <div className="flex items-center justify-between"><h2 className="font-display text-lg font-semibold">Take a position</h2><SessionBadge player={player} /></div>
      {canTrade && (
        <>
          <div className="mt-4 grid grid-cols-2 gap-2">
            {[M.YES, M.NO].map((s) => (
              <button key={s} disabled={!!pos && pos.side !== s} onClick={() => setSide(s)}
                className={cx("rounded-xl p-3 text-left ring-1 transition-all disabled:opacity-30",
                  side === s ? (s === M.YES ? "bg-yes/15 ring-yes/50" : "bg-no/15 ring-no/50") : "ring-ink-600 hover:ring-ink-400")}>
                <p className={cx("text-xs font-semibold", s === M.YES ? "text-yes" : "text-no")}>{s === M.YES ? "YES" : "NO"}</p>
                <p className="num mt-0.5 text-xl font-semibold">{pct(M.indicativeBps(m.yesPool, m.noPool, s))}</p>
              </button>
            ))}
          </div>
          <label className="mt-4 block text-xs text-ink-400">Stake (play credits)</label>
          <div className="mt-1 flex gap-2">
            <input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))}
              className="num focus-ring h-11 flex-1 rounded-xl border border-ink-600 bg-ink-850 px-3 text-lg" />
            {[25, 100, 250].map((v) => <button key={v} onClick={() => setAmount(String(v))} className="rounded-lg px-2 text-xs text-ink-300 ring-1 ring-ink-600 hover:bg-ink-800">{v}</button>)}
          </div>
          <dl className="mt-4 space-y-1.5 text-sm">
            <div className="flex justify-between"><dt className="text-ink-400">Locked entry probability</dt><dd className="num">{pct(px)}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-400">Payout if {side === M.YES ? "YES" : "NO"} (indicative)</dt><dd className="num text-gold-300">{fmtCredits(proj)} cr</dd></div>
            <div className="flex justify-between"><dt className="text-ink-400">Tournament points if correct</dt><dd className="num">{M.correctPoints(px)}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-400">Balance</dt><dd className="num">{fmtCredits(player.credits)} cr</dd></div>
          </dl>
          <p className="mt-3 rounded-lg bg-ink-850 p-2.5 text-[11px] leading-relaxed text-ink-400">
            Indicative, not guaranteed: final payout depends on the pools at close. Only your entry probability (for scoring) is locked.
          </p>
          <Button variant={side === M.YES ? "yes" : "no"} size="lg" className="mt-4 w-full" disabled={amt <= 0n || amt > player.credits}
            onClick={() => run(`Buying ${amt} ${side === M.YES ? "YES" : "NO"}`, () => service.buy(m.key, side, amt))}>
            Buy {side === M.YES ? "YES" : "NO"} · {fmtCredits(amt)} cr
          </Button>
        </>
      )}
      {m.state === "upcoming" && <p className="mt-4 text-sm text-ink-400">Opens in <Countdown to={m.openTs} />.</p>}
      {(m.state === "closed" || m.state === "proposed") && (
        <div className="mt-4 space-y-3 text-sm text-ink-300">
          <p>Trading is closed. Settlement follows the documented process: resolver proposal → challenge window → finalization.</p>
          {m.status === 0 && now >= m.closeTs && <Button variant="outline" className="w-full" onClick={() => run("Closing market", () => service.closeMarket(m.key))}>Close market (permissionless)</Button>}
          {m.state === "proposed" && now >= m.proposedAt + m.challengeWindow && <Button variant="outline" className="w-full" onClick={() => run("Finalizing", () => service.finalize(m.key))}>Finalize resolution (permissionless)</Button>}
        </div>
      )}
      {pos && (
        <div className="mt-5 rounded-xl bg-ink-850 p-4 ring-1 ring-ink-700">
          <Eyebrow>Your position</Eyebrow>
          <p className="mt-1 text-sm"><span className={pos.side === M.YES ? "text-yes" : "text-no"}>{pos.side === M.YES ? "YES" : "NO"}</span> · <span className="num">{fmtCredits(pos.stake)}</span> cr @ <span className="num">{pct(pos.entryBps)}</span></p>
          {m.state === "live" && <Button size="sm" variant="ghost" className="mt-2" onClick={() => run("Exiting", () => service.exit(m.key))}>Exit (refund − 2% fee: {fmtCredits(M.exitRefund(pos.stake))} cr)</Button>}
          {m.state === "finalized" && (pos.claimed
            ? <p className="mt-2 text-xs text-ink-400">Claimed.</p>
            : <Button size="sm" variant="gold" className="mt-3 w-full" onClick={() => run("Claiming payout", () => service.claim(m.key))}>
              Claim {fmtCredits(M.payout(pos.stake, pos.side, m.outcome, m.yesPool, m.noPool))} cr
            </Button>)}
        </div>
      )}
    </Panel>
  );
}

function ResolutionRecord({ m }: { m: MarketView }) {
  const steps = [
    { label: "Market closed", done: m.state !== "live" && m.state !== "upcoming", detail: new Date(m.closeTs * 1000).toLocaleString() },
    { label: "Outcome proposed", done: m.proposedAt > 0, detail: m.proposedAt ? `${["-", "YES", "NO", "VOID"][m.outcome]} by ${short(m.proposer ?? "")} · ${new Date(m.proposedAt * 1000).toLocaleString()}` : "Authorized resolver submits outcome + evidence" },
    { label: "Challenge window", done: m.status === 3, detail: m.proposedAt ? (m.status === 3 ? `Passed · ${m.challenges} challenge(s)` : <Countdown to={m.proposedAt + m.challengeWindow} prefix="ends in " />) : `${Math.round(m.challengeWindow / 60)} min after proposal` },
    { label: "Finalized", done: m.status === 3, detail: m.finalizedAt ? `${new Date(m.finalizedAt * 1000).toLocaleString()} · immutable` : "Anyone can finalize after the window" },
  ];
  return (
    <Panel className="p-5">
      <h2 className="flex items-center gap-2 font-display text-lg font-semibold"><Gavel className="size-4 text-gold-400" />Settlement record</h2>
      <ol className="mt-4 space-y-4">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-3">
            <span className={cx("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-[10px]", s.done ? "bg-yes/20 text-yes" : "bg-ink-800 text-ink-500")}>{s.done ? "✓" : i + 1}</span>
            <div className="text-sm"><p className={s.done ? "text-ink-100" : "text-ink-400"}>{s.label}</p><p className="text-xs text-ink-500">{s.detail}</p></div>
          </li>
        ))}
      </ol>
      {m.evidenceUri && (
        <a href={m.evidenceUri} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-2 rounded-lg bg-ink-850 px-3 py-2 text-xs text-volt-300 ring-1 ring-ink-700 hover:underline">
          <FileCheck2 className="size-4" />Evidence: {m.evidenceUri.slice(0, 48)}
        </a>
      )}
      <p className="mt-4 flex items-start gap-2 text-[11px] text-ink-500"><ShieldCheck className="mt-px size-3.5 shrink-0" />Only the configured resolver can propose; the program rejects any change after finalization.</p>
    </Panel>
  );
}
