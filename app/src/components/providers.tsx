"use client";

import { ConnectionProvider, useWallet, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import "@solana/wallet-adapter-react-ui/styles.css";
import { createContext, ReactNode, useCallback, useContext, useMemo, useState } from "react";
import { ChainService } from "@/lib/data/chain";
import { DemoService } from "@/lib/data/demo";
import type { LootlyService, TxResult } from "@/lib/data/types";
import { CHAIN_ENABLED } from "@/lib/lootly/program";
import { SOLANA_RPC } from "@/lib/magicblock/endpoints";
import { ToastHost, Toast } from "./toast";

interface Ctx {
  service: LootlyService;
  run: (label: string, fn: () => Promise<TxResult>) => Promise<TxResult | null>;
  toasts: Toast[];
  version: number;
  bump: () => void;
}
const LootlyCtx = createContext<Ctx | null>(null);

export function useLootly() {
  const c = useContext(LootlyCtx);
  if (!c) throw new Error("useLootly outside provider");
  return c;
}

function LootlyProvider({ children }: { children: ReactNode }) {
  const wallet = useWallet();
  const [demo] = useState(() => new DemoService(null));
  const service = useMemo<LootlyService>(() => {
    if (CHAIN_ENABLED) return new ChainService(wallet);
    demo.setWallet(wallet.publicKey);
    return demo;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo, wallet.publicKey, wallet.signTransaction]);

  const [toasts, setToasts] = useState<Toast[]>([]);
  const [version, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);

  const run = useCallback(async (label: string, fn: () => Promise<TxResult>) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, state: "pending", label }]);
    try {
      const r = await fn();
      setToasts((t) => t.map((x) => (x.id === id ? { ...x, state: "done", result: r, label: r.label } : x)));
      bump();
      return r;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setToasts((t) => t.map((x) => (x.id === id ? { ...x, state: "error", error: msg } : x)));
      return null;
    } finally {
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 9000);
    }
  }, [bump]);

  return (
    <LootlyCtx.Provider value={{ service, run, toasts, version, bump }}>
      {children}
      <ToastHost toasts={toasts} dismiss={(id) => setToasts((t) => t.filter((x) => x.id !== id))} />
    </LootlyCtx.Provider>
  );
}

export function Providers({ children }: { children: ReactNode }) {
  // Empty adapter list: Wallet Standard wallets (Phantom, Solflare, Backpack…) register themselves.
  const wallets = useMemo(() => [], []);
  return (
    <ConnectionProvider endpoint={SOLANA_RPC}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <LootlyProvider>{children}</LootlyProvider>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
