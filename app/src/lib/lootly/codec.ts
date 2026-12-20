// Minimal Borsh writer/reader + Anchor discriminators. Kept dependency-free so the
// encoding of every instruction and account is explicit, reviewable and unit-tested.
import { sha256 } from "@noble/hashes/sha256";
import { PublicKey } from "@solana/web3.js";

const enc = new TextEncoder();
const dec = new TextDecoder();

export function anchorDisc(namespace: "global" | "account" | "event", name: string): Uint8Array {
  return sha256(enc.encode(`${namespace}:${name}`)).slice(0, 8);
}

export class Writer {
  private buf: number[] = [];
  u8(v: number) { this.buf.push(v & 0xff); return this; }
  bool(v: boolean) { return this.u8(v ? 1 : 0); }
  u16(v: number) { return this.bytes(le(BigInt(v), 2)); }
  u32(v: number) { return this.bytes(le(BigInt(v), 4)); }
  u64(v: bigint | number) { return this.bytes(le(BigInt(v), 8)); }
  i64(v: bigint | number) { return this.bytes(le(BigInt.asUintN(64, BigInt(v)), 8)); }
  bytes(b: Uint8Array | number[]) { for (const x of b) this.buf.push(x); return this; }
  pubkey(k: PublicKey) { return this.bytes(k.toBytes()); }
  string(s: string) { const b = enc.encode(s); this.u32(b.length); return this.bytes(b); }
  vec<T>(items: T[], f: (w: Writer, t: T) => void) { this.u32(items.length); items.forEach((t) => f(this, t)); return this; }
  toBuffer() { return Buffer.from(this.buf); }
}

function le(v: bigint, n: number): Uint8Array {
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) { out[i] = Number(v & 0xffn); v >>= 8n; }
  return out;
}

export class Reader {
  o = 0;
  constructor(private d: Uint8Array) {}
  u8() { return this.d[this.o++]; }
  bool() { return this.u8() !== 0; }
  private uint(n: number) { let v = 0n; for (let i = n - 1; i >= 0; i--) v = (v << 8n) | BigInt(this.d[this.o + i]); this.o += n; return v; }
  u16() { return Number(this.uint(2)); }
  u32() { return Number(this.uint(4)); }
  u64() { return this.uint(8); }
  i64() { return BigInt.asIntN(64, this.uint(8)); }
  bytes(n: number) { const b = this.d.slice(this.o, this.o + n); this.o += n; return b; }
  pubkey() { return new PublicKey(this.bytes(32)); }
  fixedStr(n: number) { const b = this.bytes(n); const z = b.indexOf(0); return dec.decode(z < 0 ? b : b.slice(0, z)); }
  string() { const n = this.u32(); return dec.decode(this.bytes(n)); }
  skip(n: number) { this.o += n; }
}

export function eqBytes(a: Uint8Array, b: Uint8Array) {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}
