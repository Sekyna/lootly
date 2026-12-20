"use client";

import Link from "next/link";
import { EyeOff, Swords, Trophy } from "lucide-react";
import { useData } from "@/components/hooks";
import { useLootly } from "@/components/providers";
import { Badge, Countdown, Empty, Eyebrow, fmtCredits, Panel, SectionTitle, Skeleton, useNow } from "@/components/ui";
import { TOURNAMENT_FORMATS } from "@/lib/data/seeds";
import type { TournamentView } from "@/lib/data/types";

function status(t: TournamentView, now: number) {
  return now < t.startTs ? "upcoming" : now < t.endTs ? "live" : "ended";
}

export default function Arena() {
  const { service } = useLootly();
  const { data, loading } = useData(() => service.listTournaments(), [], ["*"]);
  const now = useNow(5000);
  const groups = { live: [] as TournamentView[], upcoming: [] as TournamentView[], ended: [] as TournamentView[] };
  (data ?? []).forEach((t) => groups[status(t, now)].push(t));
  return (
    <div>
      <h1 className="font-display text-3xl font-bold tracking-tight">Arena</h1>
      <p className="mt-1 text-sm text-ink-400">Compete on prediction performance. Scoring is deterministic and computed by the program, in market order.</p>
      <Panel className="mt-6 grid gap-4 p-5 text-sm md:grid-cols-4">
        <div><Eyebrow>Correct call</Eyebrow><p className="mt-1">100 + (100% − entry prob)/10 pts → long shots score up to 1,100</p></div>
        <div><Eyebrow>Wrong / no call</Eyebrow><p className="mt-1">0 pts, streak resets</p></div>
        <div><Eyebrow>Streak bonus</Eyebrow><p className="mt-1">+50 on every 3rd consecutive correct market</p></div>
        <div><Eyebrow>Blind picks</Eyebrow><p className="mt-1">Hidden commit, reveal after close: 500 pts if correct</p></div>
      </Panel>
      {loading && <div className="mt-6 grid gap-4 md:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-40" />)}</div>}
      {(["live", "upcoming", "ended"] as const).map((g) => groups[g].length > 0 && (
        <section key={g} className="mt-10">
          <SectionTitle title={g === "live" ? "Live now" : g === "upcoming" ? "Upcoming" : "Completed"} />
          <div className="grid gap-4 md:grid-cols-2">
            {groups[g].map((t) => (
              <Link key={t.key} href={`/arena/${t.key}`} className="panel panel-hover p-5">
                <div className="flex items-center justify-between">
                  <Badge tone={g === "live" ? "live" : g === "upcoming" ? "volt" : "neutral"}>{TOURNAMENT_FORMATS[t.format]}</Badge>
                  {t.privatePicks && <Badge tone="volt"><EyeOff className="size-3" />Blind picks</Badge>}
                </div>
                <p className="mt-3 font-display text-xl font-semibold">{t.name}</p>
                <div className="mt-4 grid grid-cols-4 gap-3 text-sm">
                  <div><Eyebrow>Prize</Eyebrow><p className="num mt-1 text-gold-300">{fmtCredits(t.prizePool)}</p></div>
                  <div><Eyebrow>Entry</Eyebrow><p className="num mt-1">{fmtCredits(t.entryFee)}</p></div>
                  <div><Eyebrow>Players</Eyebrow><p className="num mt-1">{t.entries.length}</p></div>
                  <div><Eyebrow>{g === "upcoming" ? "Starts" : g === "live" ? "Ends" : "Ended"}</Eyebrow><p className="mt-1 text-xs">{g === "ended" ? new Date(t.endTs * 1000).toLocaleDateString() : <Countdown to={g === "upcoming" ? t.startTs : t.endTs} />}</p></div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ))}
      {!loading && !data?.length && <Empty title="No tournaments yet" icon={<Trophy className="size-6" />} />}
      <Swords className="hidden" />
    </div>
  );
}
