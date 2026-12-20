// Delegation-aware routing: a transaction that writes a delegated account must go to the
// Ephemeral Rollup that holds it; everything else goes to Solana.
import { Connection, PublicKey } from "@solana/web3.js";
import { ER_RPC, ER_WS, ROUTER_RPC, SOLANA_RPC } from "./endpoints";

export type Layer = "base" | "er";

export const baseConnection = new Connection(SOLANA_RPC, "confirmed");
export const erConnection = new Connection(ER_RPC, { commitment: "confirmed", wsEndpoint: ER_WS });

export interface DelegationStatus { isDelegated: boolean; fqdn?: string }

const cache = new Map<string, { at: number; s: DelegationStatus }>();

/** JSON-RPC `getDelegationStatus` on the Magic Router (docs.magicblock.gg API reference). */
export async function getDelegationStatus(account: PublicKey, maxAgeMs = 5_000): Promise<DelegationStatus> {
  const k = account.toBase58();
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < maxAgeMs) return hit.s;
  const res = await fetch(ROUTER_RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getDelegationStatus", params: [k] }),
  });
  const json = await res.json();
  if (json.error) throw new Error(`getDelegationStatus: ${json.error.message ?? "failed"}`);
  const s: DelegationStatus = { isDelegated: !!json.result?.isDelegated, fqdn: json.result?.fqdn };
  cache.set(k, { at: Date.now(), s });
  return s;
}

export function invalidateDelegation(account: PublicKey) {
  cache.delete(account.toBase58());
}

export async function pickLayer(writable: PublicKey[]): Promise<Layer> {
  const st = await Promise.all(writable.map((a) => getDelegationStatus(a).catch(() => ({ isDelegated: false }))));
  return st.some((s) => s.isDelegated) ? "er" : "base";
}

export function connectionFor(layer: Layer) {
  return layer === "er" ? erConnection : baseConnection;
}
