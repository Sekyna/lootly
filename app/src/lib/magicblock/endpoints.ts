// Every address and URL below is copied from docs.magicblock.gg (Dec 2026).
import { PublicKey } from "@solana/web3.js";

export const SOLANA_RPC = process.env.NEXT_PUBLIC_SOLANA_RPC ?? "https://api.devnet.solana.com";
export const ER_RPC = process.env.NEXT_PUBLIC_ER_RPC ?? "https://devnet-as.magicblock.app/";
export const ER_WS = process.env.NEXT_PUBLIC_ER_WS ?? "wss://devnet-as.magicblock.app/";
export const ROUTER_RPC = process.env.NEXT_PUBLIC_MAGIC_ROUTER ?? "https://devnet-router.magicblock.app/";

/** Validator identity that matches ER_RPC; passed to delegate_* as a remaining account. */
export const ER_VALIDATOR = new PublicKey(
  process.env.NEXT_PUBLIC_ER_VALIDATOR ?? "MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57",
);

export const DEVNET_VALIDATORS = {
  asia: { rpc: "https://devnet-as.magicblock.app/", identity: "MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57" },
  eu: { rpc: "https://devnet-eu.magicblock.app/", identity: "MEUGGrYPxKk17hCr7wpT6s8dtNokZj5U2L57vjYMS8e" },
  us: { rpc: "https://devnet-us.magicblock.app/", identity: "MUS3hc9TCw4cGC12vHNoYcCGzJG1txjgQLZWVoeNHNd" },
  tee: { rpc: "https://devnet-tee.magicblock.app/", identity: "MTEWGuqxUpYZGFJQcp8tLN7x5v9BSeoFHYWQQ3n3xzo" },
} as const;

export const VRF_PROGRAM_ID = new PublicKey("Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz");
export const VRF_BASE_QUEUE = new PublicKey("Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh");
export const SLOT_HASHES = new PublicKey("SysvarS1otHashes111111111111111111111111111");
export const MPL_CORE_ID = new PublicKey("CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d");

export function explorerTx(sig: string, layer: "base" | "er") {
  return layer === "base"
    ? `https://explorer.solana.com/tx/${sig}?cluster=devnet`
    : `https://explorer.solana.com/tx/${sig}?cluster=custom&customUrl=${encodeURIComponent(ER_RPC)}`;
}
export function explorerAddr(addr: string, layer: "base" | "er" = "base") {
  return layer === "base"
    ? `https://explorer.solana.com/address/${addr}?cluster=devnet`
    : `https://explorer.solana.com/address/${addr}?cluster=custom&customUrl=${encodeURIComponent(ER_RPC)}`;
}
