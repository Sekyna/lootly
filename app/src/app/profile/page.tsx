"use client";

import Link from "next/link";
import { useWallet } from "@solana/wallet-adapter-react";
import { Award, ExternalLink, Flame, Lock } from "lucide-react";
import { CardImage } from "@/components/collectible";
import { useData } from "@/components/hooks";
import { rankEntries } from "@/components/leaderboard";
import { PlayerGate } from "@/components/player-gate";
import { useLootly } from "@/components/providers";
import { Badge, Button, cx, Eyebrow, fmtCredits, LayerBadge, Panel, pct, SectionTitle, short, Stat, useNow } from "@/components/ui";
import { YES } from "@/lib/lootly/math";
import { explorerTx } from "@/lib/magicblock/endpoints";
import type { CollectibleView, MarketView, PlayerView, TournamentView } from "@/lib/data/types";

interface Achievement { id: string; name: string; rule: string; earned: boolean }

/** Every rule is computed from account data anyone can read. */
function achievements(p: PlayerView, cards: CollectibleView[], tours: TournamentView[], markets: MarketView[], now: number): Achievement[] {
  const me = p.wallet;
  const fullyScored = (t: TournamentView) => t.entries.every((e) => e.nextIdx === t.markets.length);
  return [
    { id: "pack", name: "First Pack Opened", rule: "Collector.openings ≥ 1", earned: p.packsOpened >= 1 },
    { id: "entry", name: "First Tournament Entry", rule: "Player.tournaments_entered ≥ 1", earned: p.tournamentsEntered >= 1 },
    {
      id: "perfect", name: "Perfect Prediction", rule: "All markets (≥2) of a tournament scored correct",
      earned: tours.some((t) => t.markets.length >= 2 && t.entries.some((e) => e.player === me && e.nextIdx === t.markets.length && e.correct === t.markets.filter((k) => markets.find((m) => m.key === k)?.outcome !== 3).length && e.correct > 0)),
    },
    { id: "streak5", name: "Five-Win Streak", rule: "Player.best_streak ≥ 5", earned: p.bestStreak >= 5 },
    { id: "legend", name: "Legendary Collector", rule: "Own a Legendary or Mythic LOOTLY card", earned: cards.some((c) => c.rarity >= 4) },
    {
      id: "champ", name: "Circuit Champion", rule: "Rank #1 in an ended, fully-scored Daily Circuit",
      earned: tours.some((t) => t.format === 1 && now >= t.endTs && fullyScored(t) && rankEntries(t.entries)[0]?.e.player === me && rankEntries(t.entries)[0].e.points > 0),
    },
  ];
}

export default function Profile() {
  const { service, run } = useLootly();
  const { publicKey } = useWallet();
  const cards = useData(() => service.listCollection(publicKey), [publicKey?.toBase58()], ["player"]);
  const tours = useData(() => service.listTournaments(), []);
  const markets = useData(() => service.listMarkets(), []);
  const history = useData(() => service.listHistory(publicKey), [publicKey?.toBase58()]);
  const now = useNow(10000);

  return (
    <div>
      <h1 className="font-display text-3xl font-bold tracking-tight">Profile</h1>
      <div className="mt-6">
        <PlayerGate>{(p) => {
          const ach = achievements(p, cards.data ?? [], tours.data ?? [], markets.data ?? [], now);
          const myT = (tours.data ?? []).filter((t) => t.entries.some((e) => e.player === p.wallet));
          const total = p.wins + p.losses;
          return (
            <div className="flex flex-col gap-8">
              <Panel className="flex flex-col gap-6 p-6 md:flex-row md:items-center">
                <div className="flex size-16 items-center justify-center rounded-2xl bg-gradient-to-br from-volt-500 to-volt-600 font-display text-2xl font-bold">{p.username.slice(0, 1).toUpperCase()}</div>
                <div className="flex-1">
                  <p className="font-display text-2xl font-semibold">{p.username}</p>
                  <p className="num text-sm text-ink-400">{p.wallet === "guest" ? "guest (demo)" : short(p.wallet, 6)}</p>
                  <div className="mt-2 flex flex-wrap gap-2">{p.delegated ? <Badge tone="er">Session live on MagicBlock ER</Badge> : <Badge>Account on Solana</Badge>}</div>
                </div>
                {p.delegated
                  ? <Button variant="outline" onClick={() => run("Ending session", () => service.endSession())}>End session · commit to Solana</Button>
                  : <Button variant="outline" onClick={() => run("Starting session", () => service.startSession())}>Start real-time session</Button>}
              </Panel>
              <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
                <Panel className="p-4"><Stat label="Credits" value={<span className="text-gold-300">{fmtCredits(p.credits)}</span>} /></Panel>
                <Panel className="p-4"><Stat label="Win rate" value={total ? pct(Math.round((p.wins / total) * 10000)) : "-"} sub={`${p.wins}W · ${p.losses}L`} /></Panel>
                <Panel className="p-4"><Stat label="Streak" value={<span className="flex items-center gap-1"><Flame className="size-4 text-gold-400" />{p.streak}</span>} sub={`best ${p.bestStreak}`} /></Panel>
                <Panel className="p-4"><Stat label="Tournaments" value={p.tournamentsEntered} /></Panel>
                <Panel className="p-4"><Stat label="Cards" value={cards.data?.length ?? "-"} sub={`${p.packsOpened} packs opened`} /></Panel>
              </div>

              <section>
                <SectionTitle title="Achievements" sub="Eligibility is computed from public account data" />
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {ach.map((a) => (
                    <Panel key={a.id} className={cx("flex items-start gap-3 p-4", !a.earned && "opacity-60")}>
                      <div className={cx("rounded-xl p-2", a.earned ? "bg-gold-400/15 text-gold-300" : "bg-ink-800 text-ink-500")}>{a.earned ? <Award className="size-5" /> : <Lock className="size-5" />}</div>
                      <div><p className="font-medium">{a.name}</p><p className="text-xs text-ink-400">{a.rule}</p></div>
                    </Panel>
                  ))}
                </div>
              </section>

              <div className="grid gap-6 lg:grid-cols-2">
                <section>
                  <SectionTitle title="Open positions" />
                  <Panel className="divide-y divide-ink-800">
                    {p.positions.map((pos) => {
                      const m = markets.data?.find((x) => x.key === pos.market);
                      return (
                        <Link key={pos.market} href={`/markets/${pos.market}`} className="flex items-center gap-3 p-4 text-sm hover:bg-ink-850">
                          <span className={pos.side === YES ? "text-yes" : "text-no"}>{pos.side === YES ? "YES" : "NO"}</span>
                          <span className="flex-1 truncate">{m?.title ?? short(pos.market)}</span>
                          <span className="num text-ink-300">{fmtCredits(pos.stake)}</span>
                          {pos.claimed ? <Badge>claimed</Badge> : m?.state === "finalized" ? <Badge tone="gold">claim</Badge> : null}
                        </Link>
                      );
                    })}
                    {!p.positions.length && <p className="p-4 text-sm text-ink-500">No positions yet.</p>}
                  </Panel>
                </section>
                <section>
                  <SectionTitle title="Tournament history" />
                  <Panel className="divide-y divide-ink-800">
                    {myT.map((t) => {
                      const r = rankEntries(t.entries).find((x) => x.e.player === p.wallet)!;
                      return (
                        <Link key={t.key} href={`/arena/${t.key}`} className="flex items-center gap-3 p-4 text-sm hover:bg-ink-850">
                          <span className="num w-8 font-semibold text-volt-300">#{r.rank + 1}</span>
                          <span className="flex-1 truncate">{t.name}</span><span className="num text-ink-300">{r.e.points} pts</span>
                        </Link>
                      );
                    })}
                    {!myT.length && <p className="p-4 text-sm text-ink-500">No tournaments yet.</p>}
                  </Panel>
                </section>
              </div>

              <section>
                <SectionTitle title="Showcase" />
                <div className="grid grid-cols-3 gap-4 sm:grid-cols-6">
                  {(cards.data ?? []).sort((a, b) => b.rarity - a.rarity).slice(0, 6).map((c) => <CardImage key={c.asset} template={c.template} serial={c.serial} />)}
                  {!cards.data?.length && <p className="col-span-full text-sm text-ink-500">Mint cards to fill your showcase.</p>}
                </div>
              </section>

              <section>
                <SectionTitle title="Transaction history" sub="Solana devnet + MagicBlock ER, read from RPC" />
                <Panel className="divide-y divide-ink-800">
                  {(history.data ?? []).slice(0, 20).map((h) => (
                    <a key={h.signature} href={explorerTx(h.signature, h.layer)} target="_blank" rel="noreferrer" className="flex items-center gap-3 p-3 text-sm hover:bg-ink-850">
                      <LayerBadge layer={h.layer} /><span className="num flex-1 truncate text-ink-300">{h.signature}</span>
                      <span className="text-xs text-ink-500">{h.ts ? new Date(h.ts * 1000).toLocaleString() : ""}</span>
                      {!h.ok && <Badge tone="no">failed</Badge>}<ExternalLink className="size-3.5 text-ink-500" />
                    </a>
                  ))}
                  {!history.data?.length && <p className="p-4 text-sm text-ink-500">{service.mode === "demo" ? "Demo mode sends no transactions, so there is no history." : "No transactions yet."}</p>}
                </Panel>
              </section>
              <Eyebrow className="text-center">Play credits have no cash value and cannot be withdrawn.</Eyebrow>
            </div>
          );
        }}</PlayerGate>
      </div>
    </div>
  );
}
