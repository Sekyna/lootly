import { PublicKey } from "@solana/web3.js";
import { PROGRAM_ID } from "./program";

const s = (x: string) => Buffer.from(x);
const u64le = (n: bigint | number) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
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
