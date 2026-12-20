// Decoders for every LOOTLY account (layouts mirror programs/lootly/src/state.rs).
import { PublicKey } from "@solana/web3.js";
import { anchorDisc, eqBytes, Reader } from "./codec";

export type AccountName =
  | "Config" | "Player" | "Market" | "Tournament" | "PrivateRound" | "CardSet"
  | "PackConfig" | "Collector" | "PackOpening" | "CardRecord" | "Listing";

export const ACCOUNT_DISC = (n: AccountName) => anchorDisc("account", n);

function reader(name: AccountName, data: Uint8Array): Reader {
  if (data.length < 8 || !eqBytes(data.slice(0, 8), ACCOUNT_DISC(name))) {
    throw new Error(`Not a ${name} account`);
  }
  const r = new Reader(data);
  r.skip(8);
  return r;
}

export interface ConfigAcc {
  admin: PublicKey; resolver: PublicKey; collection: PublicKey; challengeWindow: bigint;
  nextMarketId: bigint; nextTournamentId: bigint; cardsMinted: number;
}
export function decodeConfig(d: Uint8Array): ConfigAcc {
  const r = reader("Config", d);
  return {
    admin: r.pubkey(), resolver: r.pubkey(), collection: r.pubkey(), challengeWindow: r.i64(),
    nextMarketId: r.u64(), nextTournamentId: r.u64(), cardsMinted: r.u32(),
  };
}

export interface PositionSlot { market: PublicKey; side: number; stake: bigint; entryBps: number; claimed: boolean }
export interface PlayerAcc {
  owner: PublicKey; username: string; credits: bigint; positions: PositionSlot[];
  wins: number; losses: number; streak: number; bestStreak: number;
  totalStaked: bigint; totalWon: bigint; tournamentsEntered: number;
}
export function decodePlayer(d: Uint8Array): PlayerAcc {
  const r = reader("Player", d);
  const owner = r.pubkey();
  const username = r.fixedStr(16);
  const credits = r.u64();
  const positions: PositionSlot[] = [];
  for (let i = 0; i < 16; i++) {
    positions.push({ market: r.pubkey(), side: r.u8(), stake: r.u64(), entryBps: r.u16(), claimed: r.bool() });
  }
  return {
    owner, username, credits, positions,
    wins: r.u32(), losses: r.u32(), streak: r.u16(), bestStreak: r.u16(),
    totalStaked: r.u64(), totalWon: r.u64(), tournamentsEntered: r.u16(),
  };
}

export interface MarketAcc {
  id: bigint; category: number; status: number; outcome: number; title: string; criteriaUri: string;
  openTs: number; closeTs: number; yesPool: bigint; noPool: bigint; yesCount: number; noCount: number;
  volume: bigint; proposer: PublicKey; evidenceUri: string; proposedAt: number; challengeWindow: number;
  challenges: number; finalizedAt: number;
}
export function decodeMarket(d: Uint8Array): MarketAcc {
  const r = reader("Market", d);
  return {
    id: r.u64(), category: r.u8(), status: r.u8(), outcome: r.u8(), title: r.fixedStr(80), criteriaUri: r.fixedStr(96),
    openTs: Number(r.i64()), closeTs: Number(r.i64()), yesPool: r.u64(), noPool: r.u64(), yesCount: r.u32(),
    noCount: r.u32(), volume: r.u64(), proposer: r.pubkey(), evidenceUri: r.fixedStr(96),
    proposedAt: Number(r.i64()), challengeWindow: Number(r.i64()), challenges: r.u8(), finalizedAt: Number(r.i64()),
  };
}

export interface EntryAcc { player: PublicKey; points: number; correct: number; streak: number; nextIdx: number }
export interface TournamentAcc {
  id: bigint; name: string; format: number; privatePicks: boolean; startTs: number; endTs: number;
  entryFee: bigint; prizePool: bigint; markets: PublicKey[]; entries: EntryAcc[]; prizeClaimed: number;
}
/** Zero-copy #[repr(C)] layout (state.rs): 8-byte disc + 3168 bytes. */
export const TOURNAMENT_SIZE = 8 + 3168;
export function decodeTournament(d: Uint8Array): TournamentAcc {
  const r = reader("Tournament", d);
  const id = r.u64(), startTs = Number(r.i64()), endTs = Number(r.i64()), entryFee = r.u64(), prizePool = r.u64();
  const name = r.fixedStr(48);
  const all: PublicKey[] = [];
  for (let i = 0; i < 8; i++) all.push(r.pubkey());
  const raw: EntryAcc[] = [];
  for (let i = 0; i < 64; i++) {
    raw.push({ player: r.pubkey(), points: r.u32(), correct: r.u16(), streak: r.u16(), nextIdx: r.u8() });
    r.skip(3); // padding
  }
  const format = r.u8(), privatePicks = r.u8() === 1, marketCount = r.u8(), entryCount = r.u8(), prizeClaimed = r.u8();
  return { id, name, format, privatePicks, startTs, endTs, entryFee, prizePool, markets: all.slice(0, marketCount), entries: raw.slice(0, entryCount), prizeClaimed };
}

export interface CommitAcc { player: PublicKey; hash: Uint8Array; revealed: number }
export interface PrivateRoundAcc { tournament: PublicKey; market: PublicKey; index: number; commits: CommitAcc[] }
export function decodePrivateRound(d: Uint8Array): PrivateRoundAcc {
  const r = reader("PrivateRound", d);
  const tournament = r.pubkey(), market = r.pubkey(), index = r.u8(), count = r.u8();
  r.u8(); // bump (zero-copy layout keeps it before the commits)
  const commits: CommitAcc[] = [];
  for (let i = 0; i < 64; i++) {
    const c = { player: r.pubkey(), hash: r.bytes(32), revealed: r.u8() };
    if (i < count) commits.push(c);
  }
  return { tournament, market, index, commits };
}

export interface TemplateAcc { rarity: number; category: number; name: string; uri: string }
export function decodeCardSet(d: Uint8Array): TemplateAcc[] {
  const r = reader("CardSet", d);
  const count = r.u8();
  r.u8();
  const out: TemplateAcc[] = [];
  for (let i = 0; i < 48; i++) {
    const t = { rarity: r.u8(), category: r.u8(), name: r.fixedStr(32), uri: r.fixedStr(96) };
    if (i < count) out.push(t);
  }
  return out;
}

export interface PackAcc { id: number; active: boolean; cardsPerPack: number; priceLamports: bigint; weights: number[]; opened: bigint }
export function decodePack(d: Uint8Array): PackAcc {
  const r = reader("PackConfig", d);
  const id = r.u8(), active = r.bool(), cardsPerPack = r.u8(), priceLamports = r.u64();
  const weights = Array.from({ length: 6 }, () => r.u16());
  return { id, active, cardsPerPack, priceLamports, weights, opened: r.u64() };
}

export interface CollectorAcc { owner: PublicKey; openings: bigint; minted: number }
export function decodeCollector(d: Uint8Array): CollectorAcc {
  const r = reader("Collector", d);
  return { owner: r.pubkey(), openings: r.u64(), minted: r.u32() };
}

export interface OpeningAcc {
  owner: PublicKey; nonce: bigint; packId: number; status: number; cards: number;
  requestedSlot: bigint; fulfilledSlot: bigint; randomness: Uint8Array;
  rarities: number[]; templates: number[]; mintedMask: number;
}
export function decodeOpening(d: Uint8Array): OpeningAcc {
  const r = reader("PackOpening", d);
  return {
    owner: r.pubkey(), nonce: r.u64(), packId: r.u8(), status: r.u8(), cards: r.u8(),
    requestedSlot: r.u64(), fulfilledSlot: r.u64(), randomness: r.bytes(32),
    rarities: Array.from(r.bytes(5)), templates: Array.from(r.bytes(5)), mintedMask: r.u8(),
  };
}

export interface CardRecordAcc { asset: PublicKey; mintedTo: PublicKey; opening: PublicKey; template: number; rarity: number; serial: number; mintedAt: number }
export function decodeCardRecord(d: Uint8Array): CardRecordAcc {
  const r = reader("CardRecord", d);
  return { asset: r.pubkey(), mintedTo: r.pubkey(), opening: r.pubkey(), template: r.u8(), rarity: r.u8(), serial: r.u32(), mintedAt: Number(r.i64()) };
}

export interface ListingAcc { asset: PublicKey; seller: PublicKey; priceLamports: bigint; createdAt: number }
export function decodeListing(d: Uint8Array): ListingAcc {
  const r = reader("Listing", d);
  return { asset: r.pubkey(), seller: r.pubkey(), priceLamports: r.u64(), createdAt: Number(r.i64()) };
}

/** Metaplex Core AssetV1: key(u8=1) owner(32) update_authority(enum) name(string) uri(string). */
export interface CoreAsset { owner: PublicKey; collection: PublicKey | null; name: string; uri: string }
export function decodeCoreAsset(d: Uint8Array): CoreAsset {
  const r = new Reader(d);
  if (r.u8() !== 1) throw new Error("Not a Core AssetV1");
  const owner = r.pubkey();
  const uaKind = r.u8(); // 0 None, 1 Address, 2 Collection
  const ua = uaKind === 0 ? null : r.pubkey();
  return { owner, collection: uaKind === 2 ? ua : null, name: r.string(), uri: r.string() };
}
