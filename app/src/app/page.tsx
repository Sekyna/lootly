"use client";

import Link from "next/link";
import { useWallet } from "@solana/wallet-adapter-react";
import { ArrowRight, Gift, Package, Swords, Trophy, Zap } from "lucide-react";
import { useData } from "@/components/hooks";
import { CardImage, RarityTag } from "@/components/collectible";
import { Leaderboard } from "@/components/leaderboard";
import { MarketCard } from "@/components/market";
import { usePlayer } from "@/components/player-gate";
import { useLootly } from "@/components/providers";
import { Countdown, Empty, Eyebrow, fmtCredits, Panel, SectionTitle, Skeleton, useNow } from "@/components/ui";
import { CARD_TEMPLATES } from "@/lib/lootly/catalog";
import { TOURNAMENT_FORMATS } from "@/lib/data/seeds";

export default function Discover() {
  const { service } = useLootly();
  const { publicKey } = useWallet();
  const { data: player } = usePlayer();
  const now = useNow(5000);
  const markets = useData(() => service.listMarkets(), [], ["*"]);
  const tournaments = useData(() => service.listTournaments(), []);
  const openings = useData(() => service.listOpenings(publicKey), [publicKey?.toBase58()], ["player"]);

  const live = (markets.data ?? []).filter((m) => m.state === "live").sort((a, b) => Number(b.volume - a.volume));
  const upcoming = (markets.data ?? []).filter((m) => m.state === "upcoming");
  const claimable = (player?.positions ?? []).filter((p) => !p.claimed && markets.data?.find((m) => m.key === p.market)?.state === "finalized");
  const activeT = (tournaments.data ?? []).filter((t) => t.endTs > now);
  const featured = [24, 22, 19, 14];

  return (
    <div className="flex flex-col gap-10">
      {/* Welcome */}
      <section>
        <div className="flex flex-col justify-center">
          <Eyebrow className="text-volt-300">Season 1 · Entertainment finance on Solana</Eyebrow>
          <h1 className="mt-3 font-display text-4xl font-bold leading-[1.05] tracking-tight text-ink-100 md:text-6xl">
            Collect. Trade.<br /><span className="text-gold-400">Play.</span> Win.
          </h1>
          <p className="mt-4 max-w-xl text-base text-ink-300">
            Rip VRF-verified card packs, call the outcome of music, esports and internet-culture moments, and climb live tournament leaderboards, real-time on MagicBlock, settled on Solana.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/packs" className="focus-ring inline-flex h-12 items-center gap-2 rounded-xl bg-gold-400 px-6 font-medium text-onyx hover:bg-gold-400/90"><Package className="size-5" />Open a pack</Link>
            <Link href="/markets" className="focus-ring inline-flex h-12 items-center gap-2 rounded-xl border border-ink-600 px-6 font-medium text-ink-100 hover:bg-ink-850">Explore markets <ArrowRight className="size-4" /></Link>
          </div>
          {claimable.length > 0 && (
            <Link href={`/markets/${claimable[0].market}`} className="mt-5 inline-flex max-w-md items-center gap-3 rounded-xl bg-gold-400/10 p-3 text-sm text-gold-300 ring-1 ring-gold-400/30 hover:bg-gold-400/15">
              <Gift className="size-5" /> {claimable.length} reward{claimable.length > 1 ? "s" : ""} ready to claim <ArrowRight className="ml-auto size-4" />
            </Link>
          )}
        </div>
      </section>

      {/* Trending markets */}
      <section>
        <SectionTitle title="Trending markets" sub="Live now, sorted by volume" action={<Link href="/markets" className="text-sm text-volt-300 hover:underline">All markets</Link>} />
        {markets.loading ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-48" />)}</div>
        ) : live.length ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{live.slice(0, 6).map((m) => <MarketCard key={m.key} m={m} />)}</div>
        ) : <Empty title="No live markets">{markets.error ?? "Check back soon."}</Empty>}
      </section>

      <section className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        {/* Tournaments */}
        <div>
          <SectionTitle title="Active tournaments" action={<Link href="/arena" className="text-sm text-volt-300 hover:underline">Arena</Link>} />
          <div className="flex flex-col gap-3">
            {activeT.slice(0, 3).map((t) => (
              <Link key={t.key} href={`/arena/${t.key}`} className="panel panel-hover flex items-center gap-4 p-4">
                <div className="rounded-xl bg-volt-500/10 p-2.5 text-volt-300"><Swords className="size-5" /></div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{t.name}</p>
                  <p className="text-xs text-ink-400">{TOURNAMENT_FORMATS[t.format]} · {t.entries.length} players · {t.markets.length} markets {t.privatePicks && "· blind picks"}</p>
                </div>
                <div className="text-right">
                  <p className="num text-sm font-semibold text-gold-300">{fmtCredits(t.prizePool)} cr</p>
                  <p className="text-xs text-ink-400">{t.startTs > now ? <Countdown to={t.startTs} prefix="starts " /> : <Countdown to={t.endTs} prefix="ends " />}</p>
                </div>
              </Link>
            ))}
            {!activeT.length && <Empty title="No active tournaments" />}
          </div>
        </div>
        {/* Leaderboard preview */}
        <div>
          <SectionTitle title="Leaderboard" sub={activeT[0]?.name} />
          <Panel className="p-3">
            {activeT[0] ? <Leaderboard entries={activeT[0].entries} me={publicKey?.toBase58() ?? "guest"} limit={6} /> : <p className="p-4 text-sm text-ink-500">-</p>}
          </Panel>
        </div>
      </section>

      {/* Featured cards + recent packs */}
      <section className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <div>
          <SectionTitle title="Featured collectibles" sub="Season 1 chase cards" action={<Link href="/packs" className="text-sm text-volt-300 hover:underline">Pack odds</Link>} />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {featured.map((i) => (
              <div key={i}>
                <CardImage template={i} />
                <p className="mt-2 truncate text-sm font-medium">{CARD_TEMPLATES[i].name}</p>
                <RarityTag rarity={CARD_TEMPLATES[i].rarity} />
              </div>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-6">
          <div>
            <SectionTitle title="Recently opened" />
            <Panel className="p-4">
              {openings.data?.length ? (
                <div className="flex flex-col gap-3">
                  {openings.data.slice(0, 3).map((o) => (
                    <div key={o.key} className="flex items-center gap-3">
                      <div className="flex -space-x-6">{o.cards.slice(0, 3).map((c, i) => <CardImage key={i} template={c.template} glow={false} className="w-10 ring-2 ring-ink-900" />)}</div>
                      <div className="text-sm"><p>{o.cards.length} cards</p><p className="text-xs text-ink-400">{o.verified ? "VRF verified" : "Demo draw (unverified)"}</p></div>
                    </div>
                  ))}
                </div>
              ) : <p className="text-sm text-ink-500">No packs opened yet.</p>}
            </Panel>
          </div>
          <div>
            <SectionTitle title="Coming up" />
            <Panel className="divide-y divide-ink-800">
              {upcoming.slice(0, 3).map((m) => (
                <Link key={m.key} href={`/markets/${m.key}`} className="flex items-center gap-3 p-4 text-sm hover:bg-ink-850">
                  <Trophy className="size-4 text-volt-300" /><span className="flex-1 truncate">{m.title}</span>
                  <span className="text-xs text-ink-400"><Countdown to={m.openTs} prefix="opens " /></span>
                </Link>
              ))}
              {(tournaments.data ?? []).filter((t) => t.startTs > now).map((t) => (
                <Link key={t.key} href={`/arena/${t.key}`} className="flex items-center gap-3 p-4 text-sm hover:bg-ink-850">
                  <Zap className="size-4 text-gold-400" /><span className="flex-1 truncate">{t.name}</span>
                  <span className="text-xs text-ink-400"><Countdown to={t.startTs} prefix="starts " /></span>
                </Link>
              ))}
              {!upcoming.length && <p className="p-4 text-sm text-ink-500">Nothing scheduled.</p>}
            </Panel>
          </div>
        </div>
      </section>
    </div>
  );
}
