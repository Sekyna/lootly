// Commit-reveal helpers. Mirrors programs/lootly/src/instructions/private.rs:
//   sha256(market || player || choice || salt)
import { sha256 } from "@noble/hashes/sha256";
import { PublicKey } from "@solana/web3.js";

export function commitment(market: PublicKey, player: PublicKey, choice: number, salt: Uint8Array): Uint8Array {
  const buf = new Uint8Array(32 + 32 + 1 + 32);
  buf.set(market.toBytes(), 0);
  buf.set(player.toBytes(), 32);
  buf[64] = choice;
  buf.set(salt, 65);
  return sha256(buf);
}

/** Demo-mode variant over string ids (demo ids are not public keys). */
export function commitmentHex(market: string, player: string, choice: number, salt: Uint8Array): string {
  const enc = new TextEncoder();
  const m = enc.encode(market), p = enc.encode(player);
  const buf = new Uint8Array(m.length + p.length + 1 + salt.length);
  buf.set(m, 0); buf.set(p, m.length); buf[m.length + p.length] = choice; buf.set(salt, m.length + p.length + 1);
  return Buffer.from(sha256(buf)).toString("hex");
}

// The salt never leaves the browser; losing it means the pick cannot be revealed.
const k = (t: string, i: number, who: string) => `lootly-salt:${t}:${i}:${who}`;
export function saveSalt(t: string, i: number, who: string, choice: number, salt: Uint8Array) {
  localStorage.setItem(k(t, i, who), JSON.stringify({ choice, salt: Buffer.from(salt).toString("hex") }));
}
export function loadSalt(t: string, i: number, who: string): { choice: number; salt: Uint8Array } | null {
  const raw = localStorage.getItem(k(t, i, who));
  if (!raw) return null;
  const v = JSON.parse(raw);
  return { choice: v.choice, salt: new Uint8Array(Buffer.from(v.salt, "hex")) };
}
