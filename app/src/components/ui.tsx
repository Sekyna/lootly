"use client";

import clsx from "clsx";
import { ButtonHTMLAttributes, ReactNode, useEffect, useState } from "react";
import type { Layer, MarketState } from "@/lib/data/types";

export const cx = clsx;

export function Button({ variant = "primary", size = "md", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "outline" | "yes" | "no" | "gold"; size?: "sm" | "md" | "lg";
}) {
  return (
    <button
      {...p}
      className={cx(
        "focus-ring inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-all disabled:cursor-not-allowed disabled:opacity-40",
        size === "sm" && "h-8 px-3 text-xs",
        size === "md" && "h-10 px-4 text-sm",
        size === "lg" && "h-12 px-6 text-base",
        variant === "primary" && "bg-volt-500 text-white hover:bg-volt-400 active:scale-[.98]",
        variant === "gold" && "bg-gold-400 text-onyx hover:bg-gold-400/90 active:scale-[.98]",
        variant === "ghost" && "text-ink-200 hover:bg-ink-800",
        variant === "outline" && "border border-ink-600 text-ink-100 hover:border-ink-400 hover:bg-ink-850",
        variant === "yes" && "bg-yes/15 text-yes ring-1 ring-yes/30 hover:bg-yes/25",
        variant === "no" && "bg-no/15 text-no ring-1 ring-no/30 hover:bg-no/25",
        className,
      )}
    />
  );
}

export function Panel({ className, children }: { className?: string; children?: ReactNode }) {
  return <div className={cx("panel", className)}>{children}</div>;
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cx("text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-400", className)}>{children}</p>;
}

export function SectionTitle({ title, action, sub }: { title: string; sub?: string; action?: ReactNode }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <div>
        <h2 className="font-display text-xl font-semibold tracking-tight text-ink-100">{title}</h2>
        {sub && <p className="mt-0.5 text-sm text-ink-400">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "live" | "volt" | "gold" | "yes" | "no" | "er" | "warn"; className?: string }) {
  return (
    <span className={cx(
      "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium",
      tone === "neutral" && "bg-ink-800 text-ink-300 ring-1 ring-ink-600",
      tone === "live" && "bg-yes/10 text-yes ring-1 ring-yes/25",
      tone === "volt" && "bg-volt-500/10 text-volt-300 ring-1 ring-volt-500/30",
      tone === "gold" && "bg-gold-400/10 text-gold-300 ring-1 ring-gold-400/30",
      tone === "yes" && "bg-yes/10 text-yes",
      tone === "no" && "bg-no/10 text-no",
      tone === "er" && "bg-er/10 text-er ring-1 ring-er/25",
      tone === "warn" && "bg-gold-400/10 text-gold-300 ring-1 ring-gold-400/25",
      className,
    )}>{children}</span>
  );
}

export function LiveDot({ className }: { className?: string }) {
  return <span className={cx("inline-block size-1.5 rounded-full bg-yes animate-pulse-dot", className)} />;
}

export function StateBadge({ state }: { state: MarketState }) {
  switch (state) {
    case "live": return <Badge tone="live"><LiveDot />Live</Badge>;
    case "upcoming": return <Badge tone="volt">Upcoming</Badge>;
    case "closed": return <Badge tone="warn">Awaiting resolution</Badge>;
    case "proposed": return <Badge tone="warn">Challenge window</Badge>;
    default: return <Badge>Resolved</Badge>;
  }
}

export function LayerBadge({ layer }: { layer: Layer }) {
  if (layer === "er") return <Badge tone="er">MagicBlock ER</Badge>;
  if (layer === "base") return <Badge tone="volt">Solana devnet</Badge>;
  return <Badge tone="warn">Demo</Badge>;
}

export function Stat({ label, value, sub, className }: { label: string; value: ReactNode; sub?: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <Eyebrow>{label}</Eyebrow>
      <p className="num mt-1 text-xl font-semibold text-ink-100">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-ink-400">{sub}</p>}
    </div>
  );
}

export function useNow(intervalMs = 1000) {
  // 0 until mounted: avoids reading the clock during prerender.
  const [t, setT] = useState(0);
  useEffect(() => {
    const tick = () => setT(Math.floor(Date.now() / 1000));
    const first = setTimeout(tick, 0);
    const i = setInterval(tick, intervalMs);
    return () => { clearTimeout(first); clearInterval(i); };
  }, [intervalMs]);
  return t;
}

export function fmtDuration(s: number) {
  if (s <= 0) return "0s";
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${sec.toString().padStart(2, "0")}s`;
  return `${sec}s`;
}

export function Countdown({ to, prefix }: { to: number; prefix?: string }) {
  const now = useNow();
  return <span className="num">{prefix}{now ? fmtDuration(to - now) : "-"}</span>;
}

export function ProbBar({ yesBps, className }: { yesBps: number; className?: string }) {
  return (
    <div className={cx("flex h-1.5 w-full overflow-hidden rounded-full bg-no/30", className)}>
      <div className="h-full bg-yes transition-[width] duration-500" style={{ width: `${yesBps / 100}%` }} />
    </div>
  );
}

export function Empty({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-ink-600 px-6 py-12 text-center">
      {icon && <div className="mb-3 text-ink-400">{icon}</div>}
      <p className="font-medium text-ink-200">{title}</p>
      {children && <div className="mt-1 max-w-md text-sm text-ink-400">{children}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("animate-pulse rounded-xl bg-ink-800", className)} />;
}

export const fmtCredits = (v: bigint | number) => Number(v).toLocaleString("en-US");
export const fmtSol = (lamports: bigint | number) => `${(Number(lamports) / 1e9).toLocaleString("en-US", { maximumFractionDigits: 3 })} SOL`;
export const short = (s: string, n = 4) => (s.length > 2 * n + 1 ? `${s.slice(0, n)}…${s.slice(-n)}` : s);
export const pct = (bps: number) => `${(bps / 100).toFixed(bps % 100 === 0 ? 0 : 1)}%`;
