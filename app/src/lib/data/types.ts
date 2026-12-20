import type { PublicKey } from "@solana/web3.js";

export type Mode = "demo" | "devnet";
export type Layer = "base" | "er" | "demo";

export interface TxResult {
  /** Real signature for base/er; always null in demo mode (never fabricated). */
  signature: string | null;
  layer: Layer;
  label: string;
}

export type MarketState = "upcoming" | "live" | "closed" | "proposed" | "finalized";

export interface MarketMeta {
  description: string;
  criteria: string;
  source: string;
  tags?: string[];
}

export interface MarketView extends MarketMeta {
  key: string;
  id: number;
  category: number;
  title: string;
  openTs: number;
  closeTs: number;
  yesPool: bigint;
  noPool: bigint;
  yesCount: number;
  noCount: number;
  volume: bigint;
  status: number;
  state: MarketState;
  outcome: number;
  evidenceUri: string;
  proposer: string | null;
  proposedAt: number;
  challengeWindow: number;
  challenges: number;
  finalizedAt: number;
  delegated: boolean;
  demo: boolean;
}

export interface ActivityItem {
  id: string;
  ts: number;
  player: string;
  side: number;
  amount: bigint;
  entryBps: number;
  exit: boolean;
  yesBpsAfter: number;
  signature: string | null;
  simulated: boolean;
}

export interface PositionView { market: string; side: number; stake: bigint; entryBps: number; claimed: boolean }

export interface PlayerView {
  wallet: string;
  username: string;
  credits: bigint;
  positions: PositionView[];
  wins: number;
  losses: number;
  streak: number;
  bestStreak: number;
  totalStaked: bigint;
  totalWon: bigint;
  tournamentsEntered: number;
  packsOpened: number;
  cardsMinted: number;
  delegated: boolean;
}

export interface EntryView { player: string; username?: string; points: number; correct: number; streak: number; nextIdx: number }

export interface TournamentView {
  key: string;
  id: number;
  name: string;
  format: number;
  privatePicks: boolean;
  startTs: number;
  endTs: number;
  entryFee: bigint;
  prizePool: bigint;
  markets: string[];
  entries: EntryView[];
  prizeClaimed: number;
  delegated: boolean;
  demo: boolean;
}

export interface CommitView { player: string; committed: boolean; revealed: number }

export interface TemplateView { index: number; name: string; rarity: number; category: number; uri: string }

export interface PackView { id: number; name: string; tagline: string; priceLamports: bigint; cards: number; weights: number[]; active: boolean; opened: number }

export interface OpeningView {
  key: string;
  nonce: number;
  packId: number;
  status: "requested" | "fulfilled";
  cards: { rarity: number; template: number; minted: boolean; asset?: string }[];
  randomness: string | null; // hex
  requestSignature: string | null;
  requestedSlot: number;
  fulfilledSlot: number;
  verified: boolean; // true only for MagicBlock VRF fulfilments read from chain
}

export interface CollectibleView {
  asset: string;
  name: string;
  template: number;
  rarity: number;
  category: number;
  serial: number;
  owner: string;
  mintedAt: number;
  opening: string;
  uri: string;
  listedPrice?: bigint;
  demo: boolean;
}

export interface ListingView { asset: string; seller: string; price: bigint; createdAt: number; card: CollectibleView }

export interface TxHistoryItem { signature: string; layer: "base" | "er"; ts: number; ok: boolean; memo?: string }

export type Progress = (step: string) => void;

export interface LootlyService {
  readonly mode: Mode;
  // reads
  listMarkets(): Promise<MarketView[]>;
  getMarket(key: string): Promise<MarketView | null>;
  getActivity(key: string): Promise<ActivityItem[]>;
  getHistory(key: string): Promise<{ t: number; yesBps: number }[]>;
  getPlayer(wallet: PublicKey | null): Promise<PlayerView | null>;
  listTournaments(): Promise<TournamentView[]>;
  getTournament(key: string): Promise<TournamentView | null>;
  getCommits(tournament: string, index: number): Promise<CommitView[]>;
  listPacks(): Promise<PackView[]>;
  listTemplates(): Promise<TemplateView[]>;
  listOpenings(wallet: PublicKey | null): Promise<OpeningView[]>;
  listCollection(wallet: PublicKey | null): Promise<CollectibleView[]>;
  listListings(): Promise<ListingView[]>;
  listHistory(wallet: PublicKey | null): Promise<TxHistoryItem[]>;
  subscribe(key: string, cb: () => void): () => void;
  // player
  initPlayer(username: string): Promise<TxResult>;
  startSession(): Promise<TxResult>;
  endSession(): Promise<TxResult>;
  buy(market: string, side: number, amount: bigint): Promise<TxResult>;
  exit(market: string): Promise<TxResult>;
  claim(market: string): Promise<TxResult>;
  closeMarket(market: string): Promise<TxResult>;
  finalize(market: string): Promise<TxResult>;
  enterTournament(t: string): Promise<TxResult>;
  scoreEntry(t: string, player: string): Promise<TxResult>;
  claimPrize(t: string): Promise<TxResult>;
  commitPick(t: string, index: number, choice: number): Promise<TxResult>;
  revealPick(t: string, index: number): Promise<TxResult>;
  openPack(packId: number, onProgress: Progress): Promise<OpeningView>;
  mintCard(opening: string, slot: number): Promise<TxResult>;
  listCard(asset: string, price: bigint): Promise<TxResult>;
  buyCard(asset: string): Promise<TxResult>;
  cancelListing(asset: string): Promise<TxResult>;
  // admin
  isAdmin(wallet: PublicKey | null): Promise<boolean>;
  adminCreateMarket(a: { category: number; title: string; criteriaUri: string; openTs: number; closeTs: number; meta: MarketMeta }): Promise<TxResult>;
  adminCreateTournament(a: { name: string; format: number; privatePicks: boolean; startTs: number; endTs: number; entryFee: bigint; bonusPrize: bigint; markets: string[] }): Promise<TxResult>;
  adminPropose(market: string, outcome: number, evidenceUri: string): Promise<TxResult>;
  adminChallenge(market: string): Promise<TxResult>;
  adminUpdatePack(id: number, active: boolean, price: bigint, cards: number, weights: number[]): Promise<TxResult>;
}
