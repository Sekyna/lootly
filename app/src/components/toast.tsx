"use client";

import { AnimatePresence, motion } from "motion/react";
import { Check, ExternalLink, Loader2, X } from "lucide-react";
import type { TxResult } from "@/lib/data/types";
import { explorerTx } from "@/lib/magicblock/endpoints";
import { LayerBadge } from "./ui";

export interface Toast { id: string; state: "pending" | "done" | "error"; label: string; result?: TxResult; error?: string }

export function ToastHost({ toasts, dismiss }: { toasts: Toast[]; dismiss: (id: string) => void }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 md:bottom-6 md:items-end md:pr-6">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            initial={{ opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8 }}
            className="pointer-events-auto w-full max-w-sm rounded-2xl border border-ink-600 bg-ink-850/95 p-4 shadow-2xl backdrop-blur"
          >
            <div className="flex items-start gap-3">
              <div className="mt-0.5">
                {t.state === "pending" && <Loader2 className="size-4 animate-spin text-volt-400" />}
                {t.state === "done" && <Check className="size-4 text-yes" />}
                {t.state === "error" && <X className="size-4 text-no" />}
              </div>
              <div className="min-w-0 flex-1 text-sm">
                <p className="font-medium text-ink-100">{t.state === "pending" ? `${t.label}…` : t.state === "error" ? "Action failed" : t.label}</p>
                {t.error && <p className="mt-1 break-words text-xs text-ink-300">{t.error}</p>}
                {t.result && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                    <LayerBadge layer={t.result.layer} />
                    {t.result.signature ? (
                      <a className="inline-flex items-center gap-1 text-volt-300 hover:underline" target="_blank" rel="noreferrer"
                        href={explorerTx(t.result.signature, t.result.layer === "er" ? "er" : "base")}>
                        {t.result.signature.slice(0, 10)}… <ExternalLink className="size-3" />
                      </a>
                    ) : (
                      <span className="text-ink-400">No transaction (demo mode)</span>
                    )}
                  </div>
                )}
              </div>
              <button onClick={() => dismiss(t.id)} className="text-ink-400 hover:text-ink-100" aria-label="Dismiss"><X className="size-4" /></button>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
