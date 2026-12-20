// ChainService: every action is a real transaction signed by the connected wallet and
// sent to the execution layer that owns the writable state: Solana devnet for
// onboarding/packs/marketplace, the MagicBlock Ephemeral Rollup for delegated gameplay.
import {
  Connection, Keypair, PublicKey, Transaction, TransactionInstruction,
} from "@solana/web3.js";
import { DELEGATION_PROGRAM_ID } from "@magicblock-labs/ephemeral-rollups-sdk";
import bs58 from "bs58";
import * as A from "../lootly/accounts";
import { anchorDisc, eqBytes, Reader } from "../lootly/codec";
import { DEFAULT_PACKS } from "../lootly/catalog";
import { commitment, loadSalt, saveSalt } from "../lootly/commitment";
import * as I from "../lootly/instructions";
import * as M from "../lootly/math";
import { pda } from "../lootly/pda";
import { PROGRAM_ID } from "../lootly/program";
import { MPL_CORE_ID } from "../magicblock/endpoints";
import { baseConnection, connectionFor, erConnection, invalidateDelegation, Layer, pickLayer } from "../magicblock/router";
import type {
  ActivityItem, CollectibleView, CommitView, ListingView, LootlyService, MarketMeta, MarketView, OpeningView,
  PackView, PlayerView, Progress, TemplateView, TournamentView, TxResult,
} from "./types";

export interface WalletLike {
  publicKey: PublicKey | null;
  signTransaction?: <T extends Transaction>(tx: T) => Promise<T>;
}

const now = () => Math.floor(Date.now() / 1000);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Fetch an account wherever it currently lives (ER if delegated, else base). */
async function fetchLive(keys: PublicKey[]): Promise<{ data: Uint8Array | null; delegated: boolean }[]> {
  if (!keys.length) return [];
  const base = await baseConnection.getMultipleAccountsInfo(keys);
  const delegatedIdx = base.map((a, i) => (a?.owner.equals(DELEGATION_PROGRAM_ID) ? i : -1)).filter((i) => i >= 0);
  const er = delegatedIdx.length ? await erConnection.getMultipleAccountsInfo(delegatedIdx.map((i) => keys[i])) : [];
  return base.map((a, i) => {
    const j = delegatedIdx.indexOf(i);
    if (j >= 0) return { data: er[j]?.data ?? null, delegated: true };
    return { data: a && a.owner.equals(PROGRAM_ID) ? a.data : null, delegated: false };
  });
}

const metaCache = new Map<string, MarketMeta>();
async function loadMeta(uri: string): Promise<MarketMeta> {
  const fallback = { description: "", criteria: "See criteria URI", source: uri };
  if (!uri) return fallback;
  if (metaCache.has(uri)) return metaCache.get(uri)!;
  try {
    const res = await fetch(uri);
    const j = await res.json();
    const m = { description: j.description ?? "", criteria: j.criteria ?? "", source: j.source ?? "", tags: j.tags };
    metaCache.set(uri, m);
    return m;
  } catch {
    return fallback;
  }
}

function marketState(m: A.MarketAcc): MarketView["state"] {
  if (m.status === 3) return "finalized";
  if (m.status === 2) return "proposed";
  if (m.status === 1 || now() >= m.closeTs) return "closed";
  if (now() < m.openTs) return "upcoming";
  return "live";
}

const POSITION_CHANGED = anchorDisc("event", "PositionChanged");

export class ChainService implements LootlyService {
  readonly mode = "devnet" as const;
  private config: A.ConfigAcc | null = null;

  constructor(private wallet: WalletLike) {}

  private get me(): PublicKey {
    if (!this.wallet.publicKey) throw new Error("Connect a wallet first");
    return this.wallet.publicKey;
  }

  private async getConfig(fresh = false) {
    if (!this.config || fresh) {
      const a = await baseConnection.getAccountInfo(pda.config());
      if (!a) throw new Error("LOOTLY is not initialised on this cluster (run scripts/seed-devnet.ts)");
      this.config = A.decodeConfig(a.data);
    }
    return this.config;
  }

  /** Sign with the wallet and send to the given layer. Returns the real signature. */
  private async send(ixs: TransactionInstruction[], layer: Layer, label: string, signers: Keypair[] = []): Promise<TxResult> {
    if (!this.wallet.signTransaction) throw new Error("Wallet cannot sign transactions");
    const conn: Connection = connectionFor(layer);
    const tx = new Transaction().add(...ixs);
    tx.feePayer = this.me;
    const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
    tx.recentBlockhash = blockhash;
    if (signers.length) tx.partialSign(...signers);
    const signed = await this.wallet.signTransaction(tx);
    const sig = await conn.sendRawTransaction(signed.serialize(), { skipPreflight: layer === "er" });
    const res = await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
    if (res.value.err) throw new Error(`Transaction failed on ${layer === "er" ? "Ephemeral Rollup" : "Solana"}: ${JSON.stringify(res.value.err)} (${sig})`);
    return { signature: sig, layer, label };
  }

  private async sendRouted(ixs: TransactionInstruction[], writable: PublicKey[], label: string) {
    const layer = await pickLayer(writable);
    return this.send(ixs, layer, label);
  }

  // ------------------------------------------------------------------ reads
  async listMarkets(): Promise<MarketView[]> {
    const cfg = await this.getConfig(true);
    const keys = Array.from({ length: Number(cfg.nextMarketId) }, (_, i) => pda.market(i));
    const live = await fetchLive(keys);
    const out: MarketView[] = [];
    for (let i = 0; i < keys.length; i++) {
      const d = live[i].data;
      if (!d) continue;
      out.push(await this.marketView(keys[i], A.decodeMarket(d), live[i].delegated));
    }
    return out;
  }

  private async marketView(key: PublicKey, m: A.MarketAcc, delegated: boolean): Promise<MarketView> {
    const meta = await loadMeta(m.criteriaUri);
    return {
      ...meta, key: key.toBase58(), id: Number(m.id), category: m.category, title: m.title, openTs: m.openTs, closeTs: m.closeTs,
      yesPool: m.yesPool, noPool: m.noPool, yesCount: m.yesCount, noCount: m.noCount, volume: m.volume, status: m.status,
      state: marketState(m), outcome: m.outcome, evidenceUri: m.evidenceUri,
      proposer: m.proposedAt ? m.proposer.toBase58() : null, proposedAt: m.proposedAt, challengeWindow: m.challengeWindow,
      challenges: m.challenges, finalizedAt: m.finalizedAt, delegated, demo: false,
    };
  }

  async getMarket(key: string) {
    const pk = new PublicKey(key);
    const [l] = await fetchLive([pk]);
    return l.data ? this.marketView(pk, A.decodeMarket(l.data), l.delegated) : null;
  }

  /** Decode PositionChanged events from recent transactions on the market's layer. */
  async getActivity(key: string): Promise<ActivityItem[]> {
    const pk = new PublicKey(key);
    const [l] = await fetchLive([pk]);
    const conn = l.delegated ? erConnection : baseConnection;
    const sigs = await conn.getSignaturesForAddress(pk, { limit: 25 });
    const txs = await Promise.all(sigs.map((s) => conn.getTransaction(s.signature, { maxSupportedTransactionVersion: 0 }).catch(() => null)));
    const items: ActivityItem[] = [];
    txs.forEach((tx, i) => {
      for (const log of tx?.meta?.logMessages ?? []) {
        if (!log.startsWith("Program data: ")) continue;
        const raw = Buffer.from(log.slice(14), "base64");
        if (!eqBytes(raw.subarray(0, 8), POSITION_CHANGED)) continue;
        const r = new Reader(raw); r.skip(8);
        r.pubkey();
        const player = r.pubkey().toBase58(), side = r.u8(), amount = r.u64(), entryBps = r.u16(), yes = r.u64(), no = r.u64(), exit = r.bool();
        items.push({
          id: sigs[i].signature + items.length, ts: sigs[i].blockTime ?? tx?.blockTime ?? 0, player, side, amount, entryBps, exit,
          yesBpsAfter: M.indicativeBps(yes, no, M.YES), signature: sigs[i].signature, simulated: false,
        });
      }
    });
    return items;
  }

  async getHistory(key: string) {
    const acts = await this.getActivity(key);
    return acts.slice().reverse().map((a) => ({ t: a.ts, yesBps: a.yesBpsAfter }));
  }

  async getPlayer(wallet: PublicKey | null): Promise<PlayerView | null> {
    if (!wallet) return null;
    const [p] = await fetchLive([pda.player(wallet)]);
    if (!p.data) return null;
    const acc = A.decodePlayer(p.data);
    const col = await baseConnection.getAccountInfo(pda.collector(wallet));
    const c = col ? A.decodeCollector(col.data) : null;
    return {
      wallet: wallet.toBase58(), username: acc.username, credits: acc.credits,
      positions: acc.positions.filter((x) => x.side !== 0).map((x) => ({ ...x, market: x.market.toBase58() })),
      wins: acc.wins, losses: acc.losses, streak: acc.streak, bestStreak: acc.bestStreak, totalStaked: acc.totalStaked,
      totalWon: acc.totalWon, tournamentsEntered: acc.tournamentsEntered, packsOpened: Number(c?.openings ?? 0),
      cardsMinted: c?.minted ?? 0, delegated: p.delegated,
    };
  }

  private tview(key: PublicKey, t: A.TournamentAcc, delegated: boolean): TournamentView {
    return {
      key: key.toBase58(), id: Number(t.id), name: t.name, format: t.format, privatePicks: t.privatePicks, startTs: t.startTs,
      endTs: t.endTs, entryFee: t.entryFee, prizePool: t.prizePool, markets: t.markets.map((m) => m.toBase58()),
      entries: t.entries.map((e) => ({ ...e, player: e.player.toBase58() })), prizeClaimed: t.prizeClaimed, delegated, demo: false,
    };
  }

  async listTournaments() {
    const cfg = await this.getConfig(true);
    const keys = Array.from({ length: Number(cfg.nextTournamentId) }, (_, i) => pda.tournament(i));
    const live = await fetchLive(keys);
    return keys.flatMap((k, i) => (live[i].data ? [this.tview(k, A.decodeTournament(live[i].data!), live[i].delegated)] : []));
  }

  async getTournament(key: string) {
    const pk = new PublicKey(key);
    const [l] = await fetchLive([pk]);
    return l.data ? this.tview(pk, A.decodeTournament(l.data), l.delegated) : null;
  }

  async getCommits(tournament: string, index: number): Promise<CommitView[]> {
    const [l] = await fetchLive([pda.privateRound(new PublicKey(tournament), index)]);
    if (!l.data) return [];
    return A.decodePrivateRound(l.data).commits.map((c) => ({ player: c.player.toBase58(), committed: true, revealed: c.revealed }));
  }

  async listPacks(): Promise<PackView[]> {
    const accs = await baseConnection.getMultipleAccountsInfo(DEFAULT_PACKS.map((p) => pda.pack(p.id)));
    return DEFAULT_PACKS.flatMap((d, i) => {
      const a = accs[i];
      if (!a) return [];
      const p = A.decodePack(a.data);
      return [{ id: p.id, name: d.name, tagline: d.tagline, priceLamports: p.priceLamports, cards: p.cardsPerPack, weights: p.weights, active: p.active, opened: Number(p.opened) }];
    });
  }

  private templates: TemplateView[] | null = null;
  async listTemplates(): Promise<TemplateView[]> {
    if (this.templates) return this.templates;
    const a = await baseConnection.getAccountInfo(pda.cardSet());
    if (!a) return [];
    this.templates = A.decodeCardSet(a.data).map((t, index) => ({ index, ...t }));
    return this.templates;
  }

  private openingView(key: PublicKey, o: A.OpeningAcc, sig: string | null = null): OpeningView {
    return {
      key: key.toBase58(), nonce: Number(o.nonce), packId: o.packId, status: o.status === 2 ? "fulfilled" : "requested",
      cards: Array.from({ length: o.cards }, (_, i) => ({ rarity: o.rarities[i], template: o.templates[i], minted: !!(o.mintedMask & (1 << i)) })),
      randomness: o.status === 2 ? Buffer.from(o.randomness).toString("hex") : null, requestSignature: sig,
      requestedSlot: Number(o.requestedSlot), fulfilledSlot: Number(o.fulfilledSlot), verified: o.status === 2,
    };
  }

  async listOpenings(wallet: PublicKey | null) {
    if (!wallet) return [];
    const col = await baseConnection.getAccountInfo(pda.collector(wallet));
    if (!col) return [];
    const n = Number(A.decodeCollector(col.data).openings);
    const keys = Array.from({ length: Math.min(n, 20) }, (_, i) => pda.opening(wallet, n - 1 - i));
    const accs = await baseConnection.getMultipleAccountsInfo(keys);
    return keys.flatMap((k, i) => (accs[i] ? [this.openingView(k, A.decodeOpening(accs[i]!.data))] : []));
  }

  private async cardsFor(assets: { pubkey: PublicKey; data: Uint8Array }[]): Promise<CollectibleView[]> {
    const cfg = await this.getConfig();
    const ours = assets.map((a) => ({ k: a.pubkey, a: A.decodeCoreAsset(a.data) })).filter((x) => x.a.collection?.equals(cfg.collection));
    const recs = await baseConnection.getMultipleAccountsInfo(ours.map((x) => pda.card(x.k)));
    const tpls = await this.listTemplates();
    return ours.flatMap((x, i) => {
      if (!recs[i]) return [];
      const r = A.decodeCardRecord(recs[i]!.data);
      return [{
        asset: x.k.toBase58(), name: x.a.name, template: r.template, rarity: r.rarity, category: tpls[r.template]?.category ?? 0,
        serial: r.serial, owner: x.a.owner.toBase58(), mintedAt: r.mintedAt, opening: r.opening.toBase58(), uri: x.a.uri, demo: false,
      }];
    });
  }

  async listCollection(wallet: PublicKey | null) {
    if (!wallet) return [];
    const res = await baseConnection.getProgramAccounts(MPL_CORE_ID, {
      filters: [{ memcmp: { offset: 0, bytes: bs58.encode([1]) } }, { memcmp: { offset: 1, bytes: wallet.toBase58() } }],
    });
    return this.cardsFor(res.map((r) => ({ pubkey: r.pubkey, data: r.account.data })));
  }

  async listListings(): Promise<ListingView[]> {
    const res = await baseConnection.getProgramAccounts(PROGRAM_ID, {
      filters: [{ memcmp: { offset: 0, bytes: bs58.encode(A.ACCOUNT_DISC("Listing")) } }],
    });
    const listings = res.map((r) => A.decodeListing(r.account.data));
    const assets = await baseConnection.getMultipleAccountsInfo(listings.map((l) => l.asset));
    const cards = await this.cardsFor(listings.flatMap((l, i) => (assets[i] ? [{ pubkey: l.asset, data: assets[i]!.data }] : [])));
    return listings.flatMap((l) => {
      const card = cards.find((c) => c.asset === l.asset.toBase58());
      return card ? [{ asset: card.asset, seller: l.seller.toBase58(), price: l.priceLamports, createdAt: l.createdAt, card: { ...card, listedPrice: l.priceLamports } }] : [];
    });
  }

  async listHistory(wallet: PublicKey | null) {
    if (!wallet) return [];
    const [base, er] = await Promise.all([
      baseConnection.getSignaturesForAddress(wallet, { limit: 20 }).catch(() => []),
      erConnection.getSignaturesForAddress(pda.player(wallet), { limit: 20 }).catch(() => []),
    ]);
    return [
      ...base.map((x) => ({ signature: x.signature, layer: "base" as const, ts: x.blockTime ?? 0, ok: !x.err, memo: x.memo ?? undefined })),
      ...er.map((x) => ({ signature: x.signature, layer: "er" as const, ts: x.blockTime ?? 0, ok: !x.err })),
    ].sort((a, b) => b.ts - a.ts);
  }

  subscribe(key: string, cb: () => void) {
    let pk: PublicKey | null = null;
    try {
      pk = key === "player" ? (this.wallet.publicKey ? pda.player(this.wallet.publicKey) : null) : new PublicKey(key);
    } catch { pk = null; }
    if (!pk) return () => {};
    const ids = [erConnection.onAccountChange(pk, cb, { commitment: "confirmed" }), baseConnection.onAccountChange(pk, cb, { commitment: "confirmed" })];
    return () => {
      erConnection.removeAccountChangeListener(ids[0]).catch(() => {});
      baseConnection.removeAccountChangeListener(ids[1]).catch(() => {});
    };
  }

  // ------------------------------------------------------------------ player
  async initPlayer(username: string) {
    return this.send([I.initPlayerIx(this.me, username)], "base", "Profile created on Solana");
  }
  async startSession() {
    const r = await this.send([I.delegatePlayerIx(this.me)], "base", "Player delegated to MagicBlock ER");
    invalidateDelegation(pda.player(this.me));
    return r;
  }
  async endSession() {
    const r = await this.send([I.endSessionIx(this.me)], "er", "Player committed + undelegated");
    invalidateDelegation(pda.player(this.me));
    return r;
  }
  async buy(market: string, side: number, amount: bigint) {
    const mk = new PublicKey(market);
    return this.sendRouted([I.buyPositionIx(this.me, mk, side, amount)], [pda.player(this.me), mk], "Position submitted");
  }
  async exit(market: string) {
    const mk = new PublicKey(market);
    return this.sendRouted([I.exitPositionIx(this.me, mk)], [pda.player(this.me), mk], "Position exited");
  }
  async claim(market: string) {
    return this.sendRouted([I.claimPayoutIx(this.me, new PublicKey(market))], [pda.player(this.me)], "Payout claimed");
  }
  async closeMarket(market: string) {
    const mk = new PublicKey(market);
    return this.sendRouted([I.closeMarketIx(mk)], [mk], "Market closed");
  }
  async finalize(market: string) {
    const mk = new PublicKey(market);
    const layer = await pickLayer([mk]);
    const ixs = [I.finalizeResolutionIx(mk)];
    if (layer === "er") ixs.push(I.checkpointIx(this.me, mk)); // commit the settlement record to Solana
    return this.send(ixs, layer, "Resolution finalized" + (layer === "er" ? " + committed to Solana" : ""));
  }
  async enterTournament(t: string) {
    const tk = new PublicKey(t);
    return this.sendRouted([I.enterTournamentIx(this.me, tk)], [pda.player(this.me), tk], "Tournament entered");
  }
  async scoreEntry(t: string, player: string) {
    const tk = new PublicKey(t);
    const tv = await this.getTournament(t);
    if (!tv) throw new Error("Tournament not found");
    const e = tv.entries.find((x) => x.player === player);
    if (!e) throw new Error("Not entered");
    if (e.nextIdx >= tv.markets.length) throw new Error("Fully scored");
    const round = tv.privatePicks ? pda.privateRound(tk, e.nextIdx) : undefined;
    return this.sendRouted([I.scoreEntryIx(tk, new PublicKey(tv.markets[e.nextIdx]), new PublicKey(player), round)], [tk], "Entry scored");
  }
  async claimPrize(t: string) {
    const tk = new PublicKey(t);
    return this.sendRouted([I.claimPrizeIx(this.me, tk)], [pda.player(this.me), tk], "Prize claimed");
  }
  async commitPick(t: string, index: number, choice: number) {
    const tk = new PublicKey(t);
    const tv = await this.getTournament(t);
    const market = new PublicKey(tv!.markets[index]);
    const salt = crypto.getRandomValues(new Uint8Array(32));
    const hash = commitment(market, this.me, choice, salt);
    saveSalt(t, index, this.me.toBase58(), choice, salt); // before sending: never lose the salt
    const round = pda.privateRound(tk, index);
    return this.sendRouted([I.commitPickIx(this.me, tk, market, round, hash)], [round], "Pick committed (hash only)");
  }
  async revealPick(t: string, index: number) {
    const tk = new PublicKey(t);
    const tv = await this.getTournament(t);
    const saved = loadSalt(t, index, this.me.toBase58());
    if (!saved) throw new Error("Salt not found in this browser, cannot reveal");
    const round = pda.privateRound(tk, index);
    return this.sendRouted([I.revealPickIx(this.me, new PublicKey(tv!.markets[index]), round, saved.choice, saved.salt)], [round], "Pick revealed");
  }

  async openPack(packId: number, onProgress: Progress): Promise<OpeningView> {
    const col = await baseConnection.getAccountInfo(pda.collector(this.me));
    if (!col) throw new Error("Create your player profile first");
    const nonce = A.decodeCollector(col.data).openings;
    onProgress("Sign: pay pack price + request MagicBlock VRF");
    const r = await this.send(
      [I.prepareOpeningIx(this.me, packId, nonce), I.requestPackRandomnessIx(this.me, packId, nonce)],
      "base", "VRF randomness requested",
    );
    onProgress(`Request confirmed ${r.signature!.slice(0, 8)}… waiting for the VRF oracle`);
    const key = pda.opening(this.me, nonce);
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
      const a = await baseConnection.getAccountInfo(key, "confirmed");
      if (a) {
        const o = A.decodeOpening(a.data);
        if (o.status === 2) {
          onProgress("VRF fulfilled onchain, cards drawn by the program");
          return this.openingView(key, o, r.signature);
        }
      }
      await sleep(1500);
    }
    throw new Error("VRF fulfilment not seen within 90s. Your request is recorded onchain; check Recent openings.");
  }

  async mintCard(opening: string, slot: number) {
    const ok = new PublicKey(opening);
    const a = await baseConnection.getAccountInfo(ok);
    if (!a) throw new Error("Opening not found");
    const o = A.decodeOpening(a.data);
    const cfg = await this.getConfig();
    const asset = Keypair.generate();
    return this.send([I.mintCardIx(this.me, o.nonce, slot, cfg.collection, asset.publicKey)], "base", `Minted Core asset ${asset.publicKey.toBase58().slice(0, 6)}…`, [asset]);
  }

  async listCard(asset: string, price: bigint) {
    const cfg = await this.getConfig();
    return this.send([I.listCardIx(this.me, new PublicKey(asset), cfg.collection, price)], "base", "Card listed");
  }
  async buyCard(asset: string) {
    const cfg = await this.getConfig();
    const l = await baseConnection.getAccountInfo(pda.listing(new PublicKey(asset)));
    if (!l) throw new Error("Listing not found");
    const listing = A.decodeListing(l.data);
    return this.send([I.buyCardIx(this.me, listing.seller, listing.asset, cfg.collection)], "base", "Card purchased");
  }
  async cancelListing(asset: string) {
    const cfg = await this.getConfig();
    return this.send([I.cancelListingIx(this.me, new PublicKey(asset), cfg.collection)], "base", "Listing cancelled");
  }

  // ------------------------------------------------------------------ admin
  async isAdmin(wallet: PublicKey | null) {
    if (!wallet) return false;
    const cfg = await this.getConfig().catch(() => null);
    return !!cfg && (cfg.admin.equals(wallet) || cfg.resolver.equals(wallet));
  }
  async adminCreateMarket(a: { category: number; title: string; criteriaUri: string; openTs: number; closeTs: number }) {
    const cfg = await this.getConfig(true);
    const r = await this.send([I.createMarketIx(this.me, cfg.nextMarketId, a)], "base", "Market created on Solana");
    await this.send([I.delegateMarketIx(this.me, cfg.nextMarketId)], "base", "Market delegated to ER");
    return r;
  }
  async adminCreateTournament(a: { name: string; format: number; privatePicks: boolean; startTs: number; endTs: number; entryFee: bigint; bonusPrize: bigint; markets: string[] }) {
    const cfg = await this.getConfig(true);
    const markets = a.markets.map((m) => new PublicKey(m));
    const r = await this.send([I.createTournamentIx(this.me, cfg.nextTournamentId, markets, a)], "base", "Tournament created");
    const tk = pda.tournament(cfg.nextTournamentId);
    if (a.privatePicks) {
      for (let i = 0; i < markets.length; i++) {
        await this.send([I.createPrivateRoundIx(this.me, tk, i), I.delegatePrivateRoundIx(this.me, tk, i)], "base", `Private round ${i} created`);
      }
    }
    await this.send([I.delegateTournamentIx(this.me, cfg.nextTournamentId)], "base", "Tournament delegated to ER");
    return r;
  }
  async adminPropose(market: string, outcome: number, evidenceUri: string) {
    const mk = new PublicKey(market);
    return this.sendRouted([I.proposeResolutionIx(this.me, mk, outcome, evidenceUri)], [mk], "Resolution proposed");
  }
  async adminChallenge(market: string) {
    const mk = new PublicKey(market);
    return this.sendRouted([I.challengeResolutionIx(this.me, mk)], [mk], "Resolution challenged");
  }
  async adminUpdatePack(id: number, active: boolean, price: bigint, cards: number, weights: number[]) {
    return this.send([I.updatePackIx(this.me, id, active, price, cards, weights)], "base", "Pack updated");
  }
}

