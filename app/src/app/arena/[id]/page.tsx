"use client";

import Link from "next/link";
import { use } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { ArrowLeft, EyeOff, Lock, Trophy, Unlock } from "lucide-react";
import { useData } from "@/components/hooks";
import { Leaderboard, rankEntries } from "@/components/leaderboard";
import { yesBps } from "@/components/market";
import { PlayerGate } from "@/components/player-gate";
import { useLootly } from "@/components/providers";
import { Badge, Button, Countdown, Empty, Eyebrow, fmtCredits, LiveDot, Panel, pct, SectionTitle, StateBadge, useNow } from "@/components/ui";
import { PRIZE_SPLIT_BPS, YES, NO } from "@/lib/lootly/math";
import { TOURNAMENT_FORMATS } from "@/lib/data/seeds";
import type { MarketView, TournamentView } from "@/lib/data/types";

export default function TournamentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { service, run } = useLootly();
  const { publicKey } = useWallet();
  const me = publicKey?.toBase58() ?? "guest";
  const t = useData(() => service.getTournament(id), [id], [id]);
  const markets = useData(() => service.listMarkets(), [], ["*"]);
  const tv = t.data;
  const now = useNow();
  if (t.loading) return <Panel className="h-96 animate-pulse" />;
  if (!tv) return <Empty title="Tournament not found">{t.error}</Empty>;
  const ms = tv.markets.map((k) => markets.data?.find((m) => m.key === k)).filter(Boolean) as MarketView[];
  const mine = tv.entries.find((e) => e.player === me);
  const ended = now >= tv.endTs;
  const allScored = tv.entries.every((e) => e.nextIdx === tv.markets.length);
  const myRank = mine ? rankEntries(tv.entries).find((x) => x.e.player === me)?.rank : undefined;
  const scorable = tv.entries.filter((e) => e.nextIdx < ms.length && ms[e.nextIdx]?.state === "finalized");

  return (
    <div>
      <Link href="/arena" className="inline-flex items-center gap-1 text-sm text-ink-400 hover:text-ink-100"><ArrowLeft className="size-4" />Arena</Link>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Badge tone="volt">{TOURNAMENT_FORMATS[tv.format]}</Badge>
        {tv.privatePicks && <Badge tone="volt"><EyeOff className="size-3" />Blind picks</Badge>}
        {tv.delegated && <Badge tone="er"><LiveDot className="bg-er" />Leaderboard on MagicBlock ER</Badge>}
        {tv.demo && <Badge tone="warn">Demo</Badge>}
      </div>
      <h1 className="mt-3 font-display text-3xl font-bold tracking-tight md:text-4xl">{tv.name}</h1>

      <div className="mt-6 grid gap-4 sm:grid-cols-4">
        <Panel className="p-4"><Eyebrow>Prize pool</Eyebrow><p className="num mt-1 text-2xl font-semibold text-gold-300">{fmtCredits(tv.prizePool)}</p><p className="text-xs text-ink-500">50 / 30 / 20 to top 3</p></Panel>
        <Panel className="p-4"><Eyebrow>Entry</Eyebrow><p className="num mt-1 text-2xl font-semibold">{fmtCredits(tv.entryFee)}</p><p className="text-xs text-ink-500">play credits</p></Panel>
        <Panel className="p-4"><Eyebrow>Players</Eyebrow><p className="num mt-1 text-2xl font-semibold">{tv.entries.length}<span className="text-sm text-ink-500">/64</span></p></Panel>
        <Panel className="p-4"><Eyebrow>{now < tv.startTs ? "Starts in" : ended ? "Ended" : "Ends in"}</Eyebrow><p className="mt-1 text-2xl font-semibold">{ended ? "-" : <Countdown to={now < tv.startTs ? tv.startTs : tv.endTs} />}</p></Panel>
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1fr_400px]">
        <div className="flex flex-col gap-6">
          <section>
            <SectionTitle title="Markets" sub="Scored strictly in this order" />
            <div className="flex flex-col gap-2">
              {ms.map((m, i) => (
                <div key={m.key} className="panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                  <span className="num flex size-7 shrink-0 items-center justify-center rounded-lg bg-ink-800 text-xs text-ink-300">{i + 1}</span>
                  <Link href={`/markets/${m.key}`} className="min-w-0 flex-1 hover:underline"><p className="truncate text-sm font-medium">{m.title}</p></Link>
                  <div className="flex items-center gap-3">
                    {!tv.privatePicks && m.state !== "finalized" && <span className="num text-xs text-yes">{pct(yesBps(m))} YES</span>}
                    {m.state === "finalized" && <Badge tone={m.outcome === YES ? "yes" : m.outcome === NO ? "no" : "neutral"}>{["-", "YES", "NO", "VOID"][m.outcome]}</Badge>}
                    <StateBadge state={m.state} />
                  </div>
                  {tv.privatePicks && mine && <BlindPick t={tv} index={i} m={m} />}
                </div>
              ))}
            </div>
          </section>
          <Panel className="p-5 text-sm">
            <h3 className="font-display font-semibold">Ranking methodology</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-300">
              {tv.privatePicks
                ? <li>Blind pick: commit sha256(market‖wallet‖choice‖salt) while the market is open; reveal after close. Correct reveal = 500 pts. Unrevealed = 0.</li>
                : <li>Your position in each market counts. Correct = 100 + (10,000 − entry bps)/10 points using the probability locked when you entered.</li>}
              <li>+50 bonus on every third consecutive correct market. A miss resets the streak. VOID markets are skipped.</li>
              <li>Ties: more correct calls, then earlier entry. Prizes unlock after the end time once every entry is scored (anyone can trigger scoring).</li>
            </ul>
          </Panel>
        </div>

        <div className="flex flex-col gap-4">
          <PlayerGate needSession={tv.delegated}>{(p) => (
            <Panel className="p-5">
              {mine ? (
                <>
                  <Eyebrow>Your standing</Eyebrow>
                  <p className="mt-1 font-display text-3xl font-semibold">#{(myRank ?? 0) + 1} <span className="text-base text-ink-400">· {mine.points} pts</span></p>
                  <p className="text-xs text-ink-500">{mine.correct} correct · {mine.nextIdx}/{tv.markets.length} scored</p>
                  {ended && allScored && myRank !== undefined && myRank < 3 && mine.points > 0 && !(tv.prizeClaimed & (1 << myRank)) && (
                    <Button variant="gold" className="mt-4 w-full" onClick={() => run("Claiming prize", () => service.claimPrize(tv.key))}>
                      <Trophy className="size-4" />Claim {fmtCredits((tv.prizePool * BigInt(PRIZE_SPLIT_BPS[myRank])) / 10000n)} cr
                    </Button>
                  )}
                </>
              ) : (
                <>
                  <p className="font-display text-lg font-semibold">Join this tournament</p>
                  <p className="mt-1 text-sm text-ink-400">Entry {fmtCredits(tv.entryFee)} credits → prize pool. You have {fmtCredits(p.credits)}.</p>
                  <Button className="mt-4 w-full" disabled={ended || p.credits < tv.entryFee} onClick={() => run("Entering tournament", () => service.enterTournament(tv.key))}>Enter tournament</Button>
                </>
              )}
            </Panel>
          )}</PlayerGate>
          <Panel className="p-4">
            <div className="mb-2 flex items-center justify-between px-1"><h3 className="font-display font-semibold">Leaderboard</h3>{!ended && <Badge tone="live"><LiveDot />live</Badge>}</div>
            <Leaderboard entries={tv.entries} me={me} totalMarkets={tv.markets.length} limit={64} />
            {scorable.length > 0 && (
              <Button variant="outline" size="sm" className="mt-3 w-full" onClick={async () => {
                for (const e of scorable) await run(`Scoring ${e.username ?? e.player.slice(0, 6)}`, () => service.scoreEntry(tv.key, e.player));
              }}>Score {scorable.length} pending result{scorable.length > 1 ? "s" : ""} (permissionless)</Button>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

function BlindPick({ t, index, m }: { t: TournamentView; index: number; m: MarketView }) {
  const { service, run } = useLootly();
  const { publicKey } = useWallet();
  const me = publicKey?.toBase58() ?? "guest";
  const commits = useData(() => service.getCommits(t.key, index), [t.key, index], [t.key]);
  const mine = commits.data?.find((c) => c.player === me);
  const n = commits.data?.length ?? 0;
  if (m.state === "live") {
    return mine ? <Badge tone="volt"><Lock className="size-3" />Committed · {n} hidden picks</Badge> : (
      <div className="flex gap-1">
        <Button size="sm" variant="yes" onClick={() => run("Committing hidden pick", () => service.commitPick(t.key, index, YES))}>Hide YES</Button>
        <Button size="sm" variant="no" onClick={() => run("Committing hidden pick", () => service.commitPick(t.key, index, NO))}>Hide NO</Button>
      </div>
    );
  }
  if (!mine) return <span className="text-xs text-ink-500">No pick</span>;
  if (mine.revealed) return <Badge tone={mine.revealed === YES ? "yes" : "no"}><Unlock className="size-3" />Revealed {mine.revealed === YES ? "YES" : "NO"}</Badge>;
  return m.state === "upcoming" ? null : <Button size="sm" variant="outline" onClick={() => run("Revealing pick", () => service.revealPick(t.key, index))}><Unlock className="size-3" />Reveal</Button>;
}
