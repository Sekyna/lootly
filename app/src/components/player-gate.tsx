"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { Radio, Sparkles } from "lucide-react";
import { ReactNode, useState } from "react";
import type { PlayerView } from "@/lib/data/types";
import { useData } from "./hooks";
import { useLootly } from "./providers";
import { Badge, Button, Panel } from "./ui";

export function usePlayer() {
  const { service } = useLootly();
  const { publicKey } = useWallet();
  return useData(() => service.getPlayer(publicKey), [publicKey?.toBase58()], ["player"]);
}

/** Onboarding: connect -> create profile (base) -> start real-time session (delegate to ER). */
export function PlayerGate({ children, needSession = false }: { children: (p: PlayerView) => ReactNode; needSession?: boolean }) {
  const { service, run } = useLootly();
  const { publicKey } = useWallet();
  const { setVisible } = useWalletModal();
  const { data: player, loading } = usePlayer();
  const [name, setName] = useState("");

  if (!publicKey && service.mode === "devnet") {
    return (
      <Panel className="p-6 text-center">
        <p className="font-display text-lg font-semibold">Connect a Solana wallet to play</p>
        <p className="mt-1 text-sm text-ink-400">Any Wallet Standard wallet on devnet works (Phantom, Solflare, Backpack).</p>
        <Button className="mt-4" onClick={() => setVisible(true)}>Connect wallet</Button>
      </Panel>
    );
  }
  if (loading) return <Panel className="h-32 animate-pulse" />;
  if (!player) {
    return (
      <Panel className="p-6">
        <div className="flex items-start gap-4">
          <div className="rounded-xl bg-volt-500/15 p-2.5 text-volt-300"><Sparkles className="size-5" /></div>
          <div className="flex-1">
            <p className="font-display text-lg font-semibold">Claim your arena profile</p>
            <p className="mt-1 text-sm text-ink-400">Creates your Player account with <b className="text-gold-300">1,000 play credits</b> (one time, not redeemable). {service.mode === "demo" && !publicKey && "You're playing as a guest in demo mode."}</p>
            <form className="mt-4 flex flex-col gap-2 sm:flex-row" onSubmit={(e) => { e.preventDefault(); run("Creating profile", () => service.initPlayer(name || "player")); }}>
              <input value={name} onChange={(e) => setName(e.target.value.slice(0, 16))} placeholder="Username (max 16)"
                className="focus-ring h-10 flex-1 rounded-xl border border-ink-600 bg-ink-850 px-3 text-sm placeholder:text-ink-500" />
              <Button type="submit">Create profile</Button>
            </form>
          </div>
        </div>
      </Panel>
    );
  }
  if (needSession && !player.delegated) {
    return (
      <>
        <Panel className="mb-4 flex flex-col items-start gap-3 border-er/30 p-4 sm:flex-row sm:items-center">
          <Radio className="size-5 text-er" />
          <div className="flex-1 text-sm">
            <p className="font-medium">Start a real-time session</p>
            <p className="text-ink-400">Delegates your Player account to the MagicBlock Ephemeral Rollup so positions confirm in milliseconds. End the session any time to commit back to Solana.</p>
          </div>
          <Button variant="outline" onClick={() => run("Starting session", () => service.startSession())}>Start session</Button>
        </Panel>
        {children(player)}
      </>
    );
  }
  return <>{children(player)}</>;
}

export function SessionBadge({ player }: { player: PlayerView }) {
  return player.delegated ? <Badge tone="er">Session live on ER</Badge> : <Badge>Base layer</Badge>;
}
