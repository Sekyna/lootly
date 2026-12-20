"use client";

import { motion } from "motion/react";
import { Crown } from "lucide-react";
import type { EntryView } from "@/lib/data/types";
import { rankOf } from "@/lib/lootly/math";
import { cx, short } from "./ui";

export function rankEntries(entries: EntryView[]) {
  return entries.map((e, i) => ({ e, rank: rankOf(entries, i) })).sort((a, b) => a.rank - b.rank);
}

export function Leaderboard({ entries, me, totalMarkets, limit = 10 }: { entries: EntryView[]; me?: string; totalMarkets?: number; limit?: number }) {
  if (!entries.length) return <p className="py-6 text-center text-sm text-ink-500">No entries yet.</p>;
  return (
    <ol className="flex flex-col gap-1">
      {rankEntries(entries).slice(0, limit).map(({ e, rank }) => (
        <motion.li layout key={e.player} transition={{ type: "spring", stiffness: 380, damping: 32 }}
          className={cx("flex items-center gap-3 rounded-xl px-3 py-2 text-sm", e.player === me ? "bg-volt-500/10 ring-1 ring-volt-500/30" : "hover:bg-ink-850")}>
          <span className={cx("num w-6 text-center font-semibold", rank === 0 ? "text-gold-400" : rank < 3 ? "text-ink-200" : "text-ink-500")}>
            {rank === 0 ? <Crown className="mx-auto size-4" /> : rank + 1}
          </span>
          <span className="flex-1 truncate text-ink-100">{e.username && e.username !== e.player ? e.username : e.player.length > 20 ? short(e.player) : e.player}{e.player === me && <span className="ml-2 text-xs text-volt-300">you</span>}</span>
          {totalMarkets !== undefined && <span className="num text-xs text-ink-500">{e.nextIdx}/{totalMarkets} scored</span>}
          <span className="num w-10 text-right text-xs text-ink-400">{e.correct}✓</span>
          <span className="num w-14 text-right font-semibold text-ink-100">{e.points}</span>
        </motion.li>
      ))}
    </ol>
  );
}
