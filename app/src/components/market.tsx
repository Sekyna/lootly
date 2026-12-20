"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { Users } from "lucide-react";
import { categoryLabel } from "@/lib/lootly/catalog";
import * as M from "@/lib/lootly/math";
import type { ActivityItem, MarketView } from "@/lib/data/types";
import { Badge, Countdown, Eyebrow, fmtCredits, pct, ProbBar, short, StateBadge } from "./ui";

export const yesBps = (m: MarketView) => M.indicativeBps(m.yesPool, m.noPool, M.YES);

export function MarketCard({ m }: { m: MarketView }) {
  const p = yesBps(m);
  return (
    <Link href={`/markets/${m.key}`} className="panel panel-hover group flex flex-col p-5">
      <div className="flex items-center justify-between gap-2">
        <Eyebrow>{categoryLabel(m.category)}</Eyebrow>
        <StateBadge state={m.state} />
      </div>
      <h3 className="mt-3 line-clamp-2 min-h-[2.75rem] font-display text-[17px] font-semibold leading-snug text-ink-100">{m.title}</h3>
      {m.state === "finalized" ? (
        <div className="mt-5 flex items-center gap-2 text-sm">
          <span className="text-ink-400">Outcome</span>
          <Badge tone={m.outcome === M.YES ? "yes" : m.outcome === M.NO ? "no" : "neutral"}>{["-", "YES", "NO", "VOID"][m.outcome]}</Badge>
        </div>
      ) : (
        <div className="mt-5">
          <div className="mb-2 flex items-baseline justify-between">
            <span className="num text-2xl font-semibold text-yes">{pct(p)}<span className="ml-1 text-xs font-normal text-ink-400">YES</span></span>
            <span className="num text-sm text-no">{pct(10000 - p)} NO</span>
          </div>
          <ProbBar yesBps={p} />
        </div>
      )}
      <div className="mt-4 flex items-center justify-between border-t border-ink-800 pt-3 text-xs text-ink-400">
        <span className="num">{fmtCredits(m.volume)} cr vol</span>
        <span className="flex items-center gap-1"><Users className="size-3.5" />{m.yesCount + m.noCount}</span>
        <span>
          {m.state === "upcoming" ? <Countdown to={m.openTs} prefix="opens " /> : m.state === "live" ? <Countdown to={m.closeTs} prefix="closes " /> : m.state === "proposed" ? <Countdown to={m.proposedAt + m.challengeWindow} prefix="final in " /> : "closed"}
        </span>
      </div>
    </Link>
  );
}

export function ProbabilityChart({ points, height = 180 }: { points: { t: number; yesBps: number }[]; height?: number }) {
  if (points.length < 2) {
    return <div className="flex items-center justify-center text-sm text-ink-500" style={{ height }}>Not enough activity to chart yet</div>;
  }
  const W = 600, H = height, pad = 6;
  const t0 = points[0].t, t1 = points[points.length - 1].t || t0 + 1;
  const x = (t: number) => pad + ((t - t0) / Math.max(1, t1 - t0)) * (W - pad * 2);
  const y = (b: number) => pad + (1 - b / 10000) * (H - pad * 2);
  const d = points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.yesBps).toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height }} preserveAspectRatio="none" role="img" aria-label="YES probability over time">
      {[2500, 5000, 7500].map((g) => <line key={g} x1={0} x2={W} y1={y(g)} y2={y(g)} stroke="#29293b" strokeDasharray={g === 5000 ? "0" : "3 5"} />)}
      <path d={`${d} L${x(last.t)},${H} L${x(t0)},${H} Z`} fill="#3ddc97" opacity={0.06} />
      <motion.path d={d} fill="none" stroke="#3ddc97" strokeWidth={2} vectorEffect="non-scaling-stroke" initial={false} animate={{ d }} />
      <circle cx={x(last.t)} cy={y(last.yesBps)} r={3.5} fill="#3ddc97" />
    </svg>
  );
}

export function ActivityFeed({ items }: { items: ActivityItem[] }) {
  if (!items.length) return <p className="py-6 text-center text-sm text-ink-500">No positions yet. Be first.</p>;
  return (
    <ul className="divide-y divide-ink-800">
      {items.slice(0, 14).map((a) => (
        <motion.li key={a.id} layout initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} className="flex items-center gap-3 py-2.5 text-sm">
          <span className={a.exit ? "text-ink-400" : a.side === M.YES ? "text-yes" : "text-no"}>{a.exit ? "EXIT" : a.side === M.YES ? "YES" : "NO"}</span>
          <span className="num text-ink-100">{fmtCredits(a.amount)}</span>
          <span className="truncate text-ink-400">{a.player.startsWith("demo_") || a.player === "guest" ? a.player : short(a.player)}</span>
          <span className="ml-auto flex items-center gap-2 text-xs text-ink-500">
            {a.simulated && <Badge>simulated</Badge>}
            <span className="num">@ {pct(a.entryBps)}</span>
          </span>
        </motion.li>
      ))}
    </ul>
  );
}
