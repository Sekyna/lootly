"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Check, ChevronDown, Compass, Copy, Layers, LineChart, LogOut, Package, Settings2, ShoppingBag, Swords, User, Wallet, Zap, BookOpen } from "lucide-react";
import { ReactNode, useEffect, useRef, useState } from "react";
import { usePlayer } from "./player-gate";
import { CHAIN_ENABLED } from "@/lib/lootly/program";
import { ER_RPC } from "@/lib/magicblock/endpoints";
import { Wordmark, LogoMark } from "./brand";
import { useLootly } from "./providers";
import { useData } from "./hooks";
import { ThemeToggle } from "./theme";
import { Badge, Button, cx, fmtCredits, short } from "./ui";

const NAV = [
  { href: "/", label: "Discover", icon: Compass },
  { href: "/markets", label: "Markets", icon: LineChart },
  { href: "/packs", label: "Packs", icon: Package },
  { href: "/arena", label: "Arena", icon: Swords },
  { href: "/collection", label: "Collection", icon: Layers },
  { href: "/marketplace", label: "Marketplace", icon: ShoppingBag },
  { href: "/profile", label: "Profile", icon: User },
];

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path.startsWith(href);
}

export function WalletButton({ compact }: { compact?: boolean }) {
  const { publicKey } = useWallet();
  const { setVisible } = useWalletModal();
  if (!publicKey) {
    return <Button size="sm" onClick={() => setVisible(true)}><Wallet className="size-4" />{compact ? "Connect" : "Connect wallet"}</Button>;
  }
  return null; // connected: wallet details live in the header profile menu

}

function CreditsPill() {
  const { service } = useLootly();
  const { publicKey } = useWallet();
  const { data } = useData(() => service.getPlayer(publicKey), [publicKey?.toBase58()], ["player"]);
  if (!data) return null;
  return (
    <span className="hidden items-center gap-1.5 rounded-lg bg-gold-400/10 px-2.5 py-1.5 text-xs text-gold-300 ring-1 ring-gold-400/25 sm:inline-flex" title="Play credits: not money, not redeemable">
      <Zap className="size-3.5" /><span className="num">{fmtCredits(data.credits)}</span> credits
    </span>
  );
}

export function ModeBanner() {
  const { service } = useLootly();
  if (service.mode !== "demo") {
    return (
      <div className="border-b border-ink-700 bg-ink-900 px-4 py-1.5 text-center text-[11px] text-ink-300">
        Solana <b className="text-ink-100">devnet</b> + MagicBlock Ephemeral Rollup · positions use <b className="text-gold-300">play credits</b> (no real money) · packs cost devnet SOL
      </div>
    );
  }
  return (
    <div className="border-b border-gold-400/20 bg-gold-400/[.06] px-4 py-1.5 text-center text-[11px] text-gold-300">
      <b>Demo mode:</b> no program configured. Data is fictional, actions are simulated in your browser, and nothing is presented as a transaction. <Link href="/how-it-works" className="underline">How the real system works</Link>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  return (
    <div className="canvas-glow flex min-h-dvh flex-col">
      <ModeBanner />
      <div className="flex flex-1">
        <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-ink-800 px-4 py-6 lg:flex">
          <Link href="/" className="px-2"><Wordmark /></Link>
          <nav className="mt-8 flex flex-col gap-0.5">
            {NAV.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} className={cx(
                "focus-ring flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors",
                isActive(path, href) ? "bg-ink-800 text-ink-100" : "text-ink-300 hover:bg-ink-850 hover:text-ink-100",
              )}>
                <Icon className={cx("size-[18px]", isActive(path, href) && "text-volt-400")} />{label}
              </Link>
            ))}
          </nav>
          <div className="mt-auto flex flex-col gap-0.5 border-t border-ink-800 pt-4">
            <Link href="/how-it-works" className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-ink-400 hover:text-ink-100"><BookOpen className="size-4" />How it works</Link>
            <Link href="/admin" className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-ink-400 hover:text-ink-100"><Settings2 className="size-4" />Admin</Link>
            <p className="mt-3 px-3 text-[11px] leading-relaxed text-ink-500">Collect. Trade. Play. Win.<br />Play credits only · devnet</p>
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-ink-800 bg-ink-950/80 px-4 backdrop-blur md:px-8">
            <Link href="/" className="lg:hidden"><LogoMark className="size-7" /></Link>
            <div className="hidden lg:block" />
            <div className="flex items-center gap-2">
              <CreditsPill />
              <ThemeToggle />
              <WalletButton />
              <ProfileMenu />
            </div>
          </header>
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 pb-12 pt-6 md:px-8">{children}</main>
          <SiteFooter />
        </div>
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-ink-800 bg-ink-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {[NAV[0], NAV[1], NAV[2], NAV[3], NAV[4]].map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className={cx("flex flex-col items-center gap-1 py-2.5 text-[10px]", isActive(path, href) ? "text-volt-300" : "text-ink-400")}>
            <Icon className="size-5" />{label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

export function ModeAware({ children }: { children: (mode: "demo" | "devnet") => ReactNode }) {
  const { service } = useLootly();
  return <>{children(service.mode)}</>;
}

export { Badge };

/** Page footer: navigation, the networks in use and the fine print. */
function SiteFooter() {
  const region = ER_RPC.match(/devnet-(\w+)\./)?.[1]?.toUpperCase() ?? "custom";
  const cols = [
    { title: "Play", links: [["/markets", "Markets"], ["/packs", "Packs"], ["/arena", "Arena"]] },
    { title: "Own", links: [["/collection", "Collection"], ["/marketplace", "Marketplace"], ["/profile", "Profile"]] },
    { title: "Learn", links: [["/how-it-works", "How it works"], ["/admin", "Admin"], ["https://docs.magicblock.gg", "MagicBlock docs"]] },
  ];
  return (
    <footer className="mt-8 border-t border-ink-800 bg-ink-900/60 pb-28 lg:pb-0">
      <div className="mx-auto grid w-full max-w-7xl gap-8 px-4 py-10 md:px-8 lg:grid-cols-[1.3fr_2fr]">
        <div>
          <Wordmark />
          <p className="mt-3 max-w-sm text-sm text-ink-400">Collect. Trade. Play. Win. VRF card packs, culture markets and live tournaments, real-time on MagicBlock and settled on Solana.</p>
        </div>
        <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
          {cols.map((c) => (
            <div key={c.title}>
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-400">{c.title}</p>
              <ul className="mt-3 space-y-2 text-sm">
                {c.links.map(([href, label]) => (
                  <li key={href}>{href.startsWith("http")
                    ? <a href={href} target="_blank" rel="noreferrer" className="text-ink-300 hover:text-ink-100">{label}</a>
                    : <Link href={href} className="text-ink-300 hover:text-ink-100">{label}</Link>}</li>
                ))}
              </ul>
            </div>
          ))}
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-400">Network</p>
            <ul className="mt-3 space-y-2 text-sm text-ink-300">
              <li className="flex items-center gap-2"><span className={cx("size-1.5 rounded-full", CHAIN_ENABLED ? "bg-yes" : "bg-gold-400")} />{CHAIN_ENABLED ? "Solana devnet" : "Demo mode"}</li>
              <li className="flex items-center gap-2"><span className={cx("size-1.5 rounded-full", CHAIN_ENABLED ? "bg-er" : "bg-ink-500")} />MagicBlock ER · {region}</li>
              <li className="flex items-center gap-2"><span className={cx("size-1.5 rounded-full", CHAIN_ENABLED ? "bg-volt-400" : "bg-ink-500")} />MagicBlock VRF</li>
            </ul>
          </div>
        </div>
      </div>
      <div className="border-t border-ink-800">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-2 px-4 py-5 text-[11px] text-ink-500 md:flex-row md:items-center md:justify-between md:px-8">
          <p>© 2026 LOOTLY. Built on Solana and MagicBlock.</p>
          <p>Play credits have no cash value. Packs cost devnet SOL only. All artists, teams and creators are fictional. Not financial advice.</p>
        </div>
      </div>
    </footer>
  );
}

/** Header profile button: avatar + username; opens wallet, credits and session details. */
function ProfileMenu() {
  const { publicKey, disconnect } = useWallet();
  const { setVisible } = useWalletModal();
  const { data: player } = usePlayer();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const path = usePathname();
  const addr = publicKey?.toBase58();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  const [lastPath, setLastPath] = useState(path);
  if (path !== lastPath) { setLastPath(path); setOpen(false); }

  if (!addr && !player) return null;
  const name = player?.username ?? "No profile yet";
  const initial = (player?.username ?? "?").slice(0, 1).toUpperCase();
  return (
    <div ref={ref} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}
        className="focus-ring flex items-center gap-2 rounded-xl py-1 pl-1 pr-2 ring-1 ring-ink-600 hover:bg-ink-800">
        <span className="flex size-7 items-center justify-center rounded-lg bg-gradient-to-br from-volt-500 to-volt-600 font-display text-xs font-bold text-white">{initial}</span>
        <span className="hidden max-w-28 truncate text-sm text-ink-100 sm:block">{name}</span>
        <ChevronDown className={cx("size-3.5 text-ink-400 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-11 z-50 w-72 rounded-2xl border border-ink-700 bg-ink-900 p-3 shadow-2xl">
          <div className="flex items-center gap-3 px-1">
            <span className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-volt-500 to-volt-600 font-display font-bold text-white">{initial}</span>
            <div className="min-w-0">
              <p className="truncate font-medium text-ink-100">{name}</p>
              <p className="text-[11px] text-ink-400">{player ? (player.delegated ? "Session live on MagicBlock ER" : "Account on Solana") : "Create a profile to play"}</p>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2 rounded-lg bg-ink-850 px-2.5 py-2 ring-1 ring-ink-700">
            <Wallet className="size-3.5 shrink-0 text-ink-400" />
            {addr ? (
              <>
                <span className="num flex-1 truncate text-xs text-ink-200" title={addr}>{short(addr, 6)}</span>
                <button aria-label="Copy wallet address" className="text-ink-400 hover:text-ink-100"
                  onClick={() => { navigator.clipboard.writeText(addr).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); }}>
                  {copied ? <Check className="size-3.5 text-yes" /> : <Copy className="size-3.5" />}
                </button>
              </>
            ) : (
              <button onClick={() => { setOpen(false); setVisible(true); }} className="flex-1 text-left text-xs text-volt-300 hover:underline">Connect wallet (playing as guest)</button>
            )}
          </div>
          {player && (
            <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-ink-850 px-2.5 py-2"><p className="text-ink-400">Credits</p><p className="num mt-0.5 text-gold-300">{fmtCredits(player.credits)}</p></div>
              <div className="rounded-lg bg-ink-850 px-2.5 py-2"><p className="text-ink-400">Record</p><p className="num mt-0.5 text-ink-100">{player.wins}W · {player.losses}L</p></div>
            </div>
          )}
          <div className="mt-2 flex flex-col border-t border-ink-800 pt-2 text-sm">
            <Link href="/profile" role="menuitem" className="flex items-center gap-2 rounded-lg px-2 py-2 text-ink-200 hover:bg-ink-800"><User className="size-4" />View profile</Link>
            <Link href="/collection" role="menuitem" className="flex items-center gap-2 rounded-lg px-2 py-2 text-ink-200 hover:bg-ink-800"><Layers className="size-4" />My collection</Link>
            {addr && <button role="menuitem" onClick={() => { setOpen(false); disconnect(); }} className="flex items-center gap-2 rounded-lg px-2 py-2 text-left text-no hover:bg-ink-800"><LogOut className="size-4" />Disconnect</button>}
          </div>
        </div>
      )}
    </div>
  );
}
