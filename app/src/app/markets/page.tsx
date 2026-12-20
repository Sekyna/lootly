"use client";

import { useState } from "react";
import { useData } from "@/components/hooks";
import { MarketCard } from "@/components/market";
import { useLootly } from "@/components/providers";
import { cx, Empty, Skeleton } from "@/components/ui";
import { CATEGORIES } from "@/lib/lootly/catalog";
import type { MarketState } from "@/lib/data/types";

const TABS: { id: "live" | "upcoming" | "settling" | "resolved"; label: string; states: MarketState[] }[] = [
  { id: "live", label: "Live", states: ["live"] },
  { id: "upcoming", label: "Upcoming", states: ["upcoming"] },
  { id: "settling", label: "Settling", states: ["closed", "proposed"] },
  { id: "resolved", label: "Resolved", states: ["finalized"] },
];

export default function Markets() {
  const { service } = useLootly();
  const { data, loading, error } = useData(() => service.listMarkets(), [], ["*"]);
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("live");
  const [cat, setCat] = useState<number | null>(null);
  const states = TABS.find((t) => t.id === tab)!.states;
  const list = (data ?? []).filter((m) => states.includes(m.state) && (cat === null || m.category === cat));

  return (
    <div>
      <h1 className="font-display text-3xl font-bold tracking-tight">Markets</h1>
      <p className="mt-1 text-sm text-ink-400">Pool-based YES/NO markets on entertainment and culture. Stakes are play credits; prices are indicative until close.</p>
      <div className="mt-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex gap-1 rounded-xl bg-ink-900 p-1 ring-1 ring-ink-700">
          {TABS.map((t) => {
            const n = (data ?? []).filter((m) => t.states.includes(m.state)).length;
            return (
              <button key={t.id} onClick={() => setTab(t.id)} className={cx("rounded-lg px-3 py-1.5 text-sm transition-colors", tab === t.id ? "bg-ink-700 text-ink-100" : "text-ink-400 hover:text-ink-100")}>
                {t.label} <span className="num text-xs text-ink-500">{n}</span>
              </button>
            );
          })}
        </div>
        <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
          <button onClick={() => setCat(null)} className={cx("shrink-0 rounded-full px-3 py-1 text-xs ring-1", cat === null ? "bg-volt-500/15 text-volt-300 ring-volt-500/40" : "text-ink-400 ring-ink-700")}>All</button>
          {CATEGORIES.map((c) => (
            <button key={c.id} onClick={() => setCat(c.id)} className={cx("shrink-0 rounded-full px-3 py-1 text-xs ring-1", cat === c.id ? "bg-volt-500/15 text-volt-300 ring-volt-500/40" : "text-ink-400 ring-ink-700")}>{c.label}</button>
          ))}
        </div>
      </div>
      <div className="mt-6">
        {loading ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-48" />)}</div>
        ) : error ? <Empty title="Could not load markets">{error}</Empty>
          : list.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{list.map((m) => <MarketCard key={m.key} m={m} />)}</div>
            : <Empty title="Nothing here yet">Try another tab or category.</Empty>}
      </div>
    </div>
  );
}
