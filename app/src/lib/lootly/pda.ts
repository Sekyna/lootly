import { PublicKey } from "@solana/web3.js";
import { PROGRAM_ID } from "./program";

const s = (x: string) => Buffer.from(x);
// Manual little-endian encoding: the browser Buffer polyfill has no writeBigUInt64LE.
const u64le = (n: bigint | number) => {
  const out = new Uint8Array(8);
  let v = BigInt(n);
  for (let i = 0; i < 8; i++) { out[i] = Number(v & 0xffn); v >>= 8n; }
  return out;
};
const find = (seeds: (Buffer | Uint8Array)[], program = PROGRAM_ID) => PublicKey.findProgramAddressSync(seeds, program)[0];

export const pda = {
  config: () => find([s("config")]),
  authority: () => find([s("authority")]),
  treasury: () => find([s("treasury")]),
  cardSet: () => find([s("cardset")]),
  pack: (id: number) => find([s("pack"), Buffer.from([id])]),
  player: (wallet: PublicKey) => find([s("player"), wallet.toBuffer()]),
  collector: (wallet: PublicKey) => find([s("collector"), wallet.toBuffer()]),
  market: (id: bigint | number) => find([s("market"), u64le(id)]),
  tournament: (id: bigint | number) => find([s("tournament"), u64le(id)]),
  privateRound: (tournament: PublicKey, index: number) => find([s("private"), tournament.toBuffer(), Buffer.from([index])]),
  opening: (wallet: PublicKey, nonce: bigint | number) => find([s("opening"), wallet.toBuffer(), u64le(nonce)]),
  card: (asset: PublicKey) => find([s("card"), asset.toBuffer()]),
  listing: (asset: PublicKey) => find([s("listing"), asset.toBuffer()]),
  /** Scoped VRF identity used by #[vrf] (seeds ["identity"] under this program). */
  vrfIdentity: () => find([s("identity")]),
};
