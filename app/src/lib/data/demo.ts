// DemoService runs entirely in the browser so the product can be explored without a
// deployed program. It NEVER fabricates signatures, addresses or VRF proofs: every
// TxResult has signature null + layer "demo", ids are prefixed "demo-", pack draws are
// marked unverified, and background trades are flagged `simulated`.
import type { PublicKey } from "@solana/web3.js";
import { CARD_TEMPLATES, DEFAULT_PACKS } from "../lootly/catalog";
import * as M from "../lootly/math";
import { MARKET_SEEDS, TOURNAMENT_SEEDS } from "./seeds";
import type {
  ActivityItem, CollectibleView, CommitView, ListingView, LootlyService, MarketView, OpeningView,
  PackView, PlayerView, Progress, TemplateView, TournamentView, TxResult,
} from "./types";

const KEY = "lootly-demo-v1";
const CHALLENGE_WINDOW = 60;
const now = () => Math.floor(Date.now() / 1000);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const BOTS = ["demo_ava", "demo_kenji", "demo_rio", "demo_sam", "demo_noor", "demo_lux", "demo_mika", "demo_theo"];

interface DemoPlayer {
  username: string; credits: number;
  positions: { market: string; side: number; stake: number; entryBps: number; claimed: boolean }[];
  wins: number; losses: number; streak: number; bestStreak: number; totalStaked: number; totalWon: number;
  tournamentsEntered: number; packsOpened: number; cardsMinted: number; delegated: boolean;
}
interface DemoMarket {
  key: string; slug: string; category: number; title: string; openTs: number; closeTs: number;
  yes: number; no: number; yesCount: number; noCount: number; volume: number; status: number; outcome: number;
  evidenceUri: string; proposedAt: number; challenges: number; finalizedAt: number;
}
interface DemoTournament {
  key: string; name: string; format: number; privatePicks: boolean; startTs: number; endTs: number;
  entryFee: number; prizePool: number; markets: string[];
  entries: { player: string; points: number; correct: number; streak: number; nextIdx: number }[];
  prizeClaimed: number;
  commits: Record<string, { player: string; hash: string; revealed: number; choice?: number }[]>;
}
interface DemoState {
  seededAt: number; players: Record<string, DemoPlayer>; markets: DemoMarket[]; tournaments: DemoTournament[];
  activity: Record<string, ActivityItem[]>; history: Record<string, { t: number; yesBps: number }[]>;
  openings: Record<string, OpeningView[]>; cards: CollectibleView[]; listings: { asset: string; seller: string; price: string; createdAt: number }[];
  packs: { id: number; active: boolean; price: string; cards: number; weights: number[]; opened: number }[];
  serial: number; nonce: number;
}

function seed(): DemoState {
  const t = now();
  const markets: DemoMarket[] = MARKET_SEEDS.map((s, i) => {
    const closeTs = t + s.closeIn;
    const status = s.demo.resolved ? 3 : closeTs <= t ? 1 : 0;
    return {
      key: `demo-market-${i}`, slug: s.slug, category: s.category, title: s.title, openTs: t + s.openIn, closeTs,
      yes: s.demo.yes, no: s.demo.no, yesCount: s.demo.yesCount, noCount: s.demo.noCount, volume: s.demo.yes + s.demo.no,
      status, outcome: s.demo.resolved ?? 0, evidenceUri: s.demo.resolved ? "https://example.org/lootly-demo-evidence.json" : "",
      proposedAt: s.demo.resolved ? closeTs + 600 : 0, challenges: 0, finalizedAt: s.demo.resolved ? closeTs + 1200 : 0,
    };
  });
  const bySlug = (slug: string) => markets.find((m) => m.slug === slug)!.key;
  const tournaments: DemoTournament[] = TOURNAMENT_SEEDS.map((s, i) => {
    const entries = BOTS.slice(0, 3 + i * 2).map((b, j) => ({ player: b, points: Math.max(0, 420 - j * 55 - i * 30), correct: Math.max(0, 3 - Math.floor(j / 2)), streak: 0, nextIdx: 0 }));
    return {
      key: `demo-tournament-${i}`, name: s.name, format: s.format, privatePicks: s.privatePicks, startTs: t + s.startIn, endTs: t + s.endIn,
      entryFee: s.entryFee, prizePool: s.bonusPrize + s.entryFee * entries.length, markets: s.markets.map(bySlug),
      entries: s.startIn > 0 ? [] : entries.map((e) => ({ ...e, points: 0, correct: 0 })), prizeClaimed: 0, commits: {},
    };
  });
  const history: DemoState["history"] = {};
  for (const m of markets) {
    const target = M.indicativeBps(BigInt(m.yes), BigInt(m.no), M.YES);
    const pts: { t: number; yesBps: number }[] = [];
    const start = Math.min(m.openTs, t), end = Math.min(m.closeTs, t);
    let v = 5000;
    for (let k = 0; k <= 24; k++) {
      v = v + (target - v) * 0.18 + Math.sin(k * 1.7 + m.yes) * 220;
      pts.push({ t: Math.floor(start + ((end - start) * k) / 24), yesBps: Math.round(Math.max(300, Math.min(9700, v))) });
    }
    pts[pts.length - 1].yesBps = target;
    history[m.key] = m.yes + m.no > 0 ? pts : [];
  }
  return {
    seededAt: t, players: {}, markets, tournaments, activity: {}, history, openings: {}, cards: [], listings: [],
    packs: DEFAULT_PACKS.map((p) => ({ id: p.id, active: true, price: String(p.priceLamports), cards: p.cards, weights: p.weights, opened: 0 })),
    serial: 0, nonce: 0,
  };
}

export class DemoService implements LootlyService {
  readonly mode = "demo" as const;
  private _s: DemoState | null = null;
  /** Loaded lazily on first use so nothing time-dependent runs during server prerender. */
  private get s(): DemoState { return (this._s ??= this.load()); }
  private set s(v: DemoState) { this._s = v; }
  private listeners = new Map<string, Set<() => void>>();
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private wallet: PublicKey | null) {
    // Another tab saved: drop our copy so the next read reloads, and refresh subscribers.
    // Without this, two open tabs overwrite each other's demo progress.
    if (typeof window !== "undefined") {
      window.addEventListener("storage", (e) => {
        if (e.key !== KEY) return;
        this._s = null;
        for (const set of this.listeners.values()) set.forEach((cb) => cb());
      });
    }
  }

  setWallet(w: PublicKey | null) { this.wallet = w; }
  private get me() { return this.wallet?.toBase58() ?? "guest"; }

  private load(): DemoState {
    if (typeof window === "undefined") return seed();
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw, (_k, v) => (typeof v === "string" && /^\d+n$/.test(v) ? BigInt(v.slice(0, -1)) : v));
    } catch { /* reseed */ }
    const st = seed();
    return st;
  }
  private save() {
    if (typeof window === "undefined") return;
    localStorage.setItem(KEY, JSON.stringify(this.s, (_k, v) => (typeof v === "bigint" ? `${v}n` : v)));
  }
  reset() { this.s = seed(); this.save(); this.emit("*"); }

  private emit(key: string) {
    this.save();
    for (const k of [key, "*"]) this.listeners.get(k)?.forEach((cb) => cb());
  }
  private ok(label: string): TxResult { return { signature: null, layer: "demo", label }; }
  private player(): DemoPlayer {
    const p = this.s.players[this.me];
    if (!p) throw new Error("Create your player profile first.");
    return p;
  }
  private market(key: string) {
    const m = this.s.markets.find((x) => x.key === key);
    if (!m) throw new Error("Market not found");
    return m;
  }

  // ------------------------------------------------------------------ reads
  private view(m: DemoMarket): MarketView {
    const seedDef = MARKET_SEEDS.find((x) => x.slug === m.slug);
    const t = now();
    const state = m.status === 3 ? "finalized" : m.status === 2 ? "proposed" : m.status === 1 || t >= m.closeTs ? "closed" : t < m.openTs ? "upcoming" : "live";
    return {
      key: m.key, id: this.s.markets.indexOf(m), category: m.category, title: m.title, openTs: m.openTs, closeTs: m.closeTs,
      yesPool: BigInt(m.yes), noPool: BigInt(m.no), yesCount: m.yesCount, noCount: m.noCount, volume: BigInt(m.volume),
      status: m.status, state, outcome: m.outcome, evidenceUri: m.evidenceUri, proposer: m.proposedAt ? "demo-resolver" : null,
      proposedAt: m.proposedAt, challengeWindow: CHALLENGE_WINDOW, challenges: m.challenges, finalizedAt: m.finalizedAt,
      delegated: false, demo: true,
      description: seedDef?.meta.description ?? "Created in the demo admin console.",
      criteria: seedDef?.meta.criteria ?? "See admin-provided criteria.", source: seedDef?.meta.source ?? "Demo resolver",
      tags: seedDef?.meta.tags,
    };
  }
  async listMarkets() { return this.s.markets.map((m) => this.view(m)); }
  async getMarket(key: string) { const m = this.s.markets.find((x) => x.key === key); return m ? this.view(m) : null; }
  async getActivity(key: string) { return [...(this.s.activity[key] ?? [])].reverse(); }
  async getHistory(key: string) { return this.s.history[key] ?? []; }

  async getPlayer(wallet: PublicKey | null): Promise<PlayerView | null> {
    const id = wallet?.toBase58() ?? "guest";
    const p = this.s.players[id];
    if (!p) return null;
    return {
      wallet: id, username: p.username, credits: BigInt(p.credits),
      positions: p.positions.map((x) => ({ ...x, stake: BigInt(x.stake) })),
      wins: p.wins, losses: p.losses, streak: p.streak, bestStreak: p.bestStreak, totalStaked: BigInt(p.totalStaked),
      totalWon: BigInt(p.totalWon), tournamentsEntered: p.tournamentsEntered, packsOpened: p.packsOpened,
      cardsMinted: p.cardsMinted, delegated: p.delegated,
    };
  }

  private tview(t: DemoTournament): TournamentView {
    return {
      key: t.key, id: this.s.tournaments.indexOf(t), name: t.name, format: t.format, privatePicks: t.privatePicks,
      startTs: t.startTs, endTs: t.endTs, entryFee: BigInt(t.entryFee), prizePool: BigInt(t.prizePool), markets: t.markets,
      entries: t.entries.map((e) => ({ ...e, username: this.s.players[e.player]?.username ?? e.player })),
      prizeClaimed: t.prizeClaimed, delegated: false, demo: true,
    };
  }
  async listTournaments() { return this.s.tournaments.map((t) => this.tview(t)); }
  async getTournament(key: string) { const t = this.s.tournaments.find((x) => x.key === key); return t ? this.tview(t) : null; }
  async getCommits(tk: string, index: number): Promise<CommitView[]> {
    const t = this.s.tournaments.find((x) => x.key === tk);
    return (t?.commits[index] ?? []).map((c) => ({ player: c.player, committed: true, revealed: c.revealed }));
  }

  async listPacks(): Promise<PackView[]> {
    return this.s.packs.map((p) => {
      const d = DEFAULT_PACKS.find((x) => x.id === p.id)!;
      return { id: p.id, name: d.name, tagline: d.tagline, priceLamports: BigInt(p.price), cards: p.cards, weights: p.weights, active: p.active, opened: p.opened };
    });
  }
  async listTemplates(): Promise<TemplateView[]> {
    return CARD_TEMPLATES.map((t, i) => ({ index: i, name: t.name, rarity: t.rarity, category: t.category, uri: `/api/card/${i}` }));
  }
  async listOpenings(wallet: PublicKey | null) { return [...(this.s.openings[wallet?.toBase58() ?? "guest"] ?? [])].reverse(); }
  async listCollection(wallet: PublicKey | null) {
    const id = wallet?.toBase58() ?? "guest";
    return this.s.cards.filter((c) => c.owner === id).map((c) => ({ ...c, listedPrice: this.listingPrice(c.asset) }));
  }
  private listingPrice(asset: string) { const l = this.s.listings.find((x) => x.asset === asset); return l ? BigInt(l.price) : undefined; }
  async listListings(): Promise<ListingView[]> {
    return this.s.listings.map((l) => ({ asset: l.asset, seller: l.seller, price: BigInt(l.price), createdAt: l.createdAt, card: this.s.cards.find((c) => c.asset === l.asset)! }))
      .filter((l) => l.card);
  }

  /** Demo actions produce no transactions, so there is no history to show. */
  async listHistory() { return []; }

  subscribe(key: string, cb: () => void) {
    if (!this.listeners.has(key)) this.listeners.set(key, new Set());
    this.listeners.get(key)!.add(cb);
    this.ensureSimulation();
    return () => { this.listeners.get(key)?.delete(cb); };
  }

  /** Simulated background activity so the live UI can be demonstrated. Flagged `simulated`. */
  private ensureSimulation() {
    if (this.timer || typeof window === "undefined") return;
    this.timer = setInterval(() => {
      const live = this.s.markets.filter((m) => m.status === 0 && now() >= m.openTs && now() < m.closeTs);
      if (!live.length) return;
      const m = live[Math.floor(Math.random() * live.length)]; // UI simulation only, never an outcome
      const side = Math.random() < 0.5 ? M.YES : M.NO;
      const amount = 5 + Math.floor(Math.random() * 60);
      this.applyTrade(m, BOTS[Math.floor(Math.random() * BOTS.length)], side, amount, true);
      this.emit(m.key);
    }, 3500);
  }

  private applyTrade(m: DemoMarket, player: string, side: number, amount: number, simulated: boolean) {
    const entryBps = M.indicativeBps(BigInt(m.yes), BigInt(m.no), side);
    if (side === M.YES) m.yes += amount; else m.no += amount;
    m.volume += amount;
    const yesBpsAfter = M.indicativeBps(BigInt(m.yes), BigInt(m.no), M.YES);
    (this.s.activity[m.key] ??= []).push({
      id: `${m.key}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, ts: now(), player, side, amount: BigInt(amount),
      entryBps, exit: false, yesBpsAfter, signature: null, simulated,
    });
    if (this.s.activity[m.key].length > 60) this.s.activity[m.key].shift();
    (this.s.history[m.key] ??= []).push({ t: now(), yesBps: yesBpsAfter });
    if (this.s.history[m.key].length > 120) this.s.history[m.key].shift();
    return entryBps;
  }

  // ------------------------------------------------------------------ player actions
  async initPlayer(username: string) {
    if (this.s.players[this.me]) throw new Error("Profile already exists");
    this.s.players[this.me] = {
      username: username.slice(0, 16), credits: 1000, positions: [], wins: 0, losses: 0, streak: 0, bestStreak: 0,
      totalStaked: 0, totalWon: 0, tournamentsEntered: 0, packsOpened: 0, cardsMinted: 0, delegated: false,
    };
    this.emit("player");
    return this.ok("Profile created with 1,000 play credits");
  }
  async startSession() { this.player().delegated = true; this.emit("player"); return this.ok("Session started (demo: no delegation)"); }
  async endSession() { this.player().delegated = false; this.emit("player"); return this.ok("Session ended (demo: no commit)"); }

  async buy(key: string, side: number, amount: bigint) {
    const p = this.player(), m = this.market(key), a = Number(amount);
    if (m.status !== 0 || now() >= m.closeTs) throw new Error("Market is closed");
    if (now() < m.openTs) throw new Error("Market has not opened yet");
    if (a < 1) throw new Error("Stake below minimum");
    if (p.credits < a) throw new Error("Not enough play credits");
    let pos = p.positions.find((x) => x.market === key);
    if (pos && pos.side !== side) throw new Error("You already hold the other side of this market");
    if (!pos) {
      if (p.positions.length >= 16) throw new Error("No free position slot");
      pos = { market: key, side, stake: 0, entryBps: 0, claimed: false };
      p.positions.push(pos);
      if (side === M.YES) m.yesCount++; else m.noCount++;
    }
    const entry = this.applyTrade(m, this.me, side, a, false);
    pos.entryBps = M.blendBps(BigInt(pos.stake), pos.entryBps, BigInt(a), entry);
    pos.stake += a;
    p.credits -= a;
    p.totalStaked += a;
    this.emit(key); this.emit("player");
    return this.ok(`Bought ${a} on ${side === M.YES ? "YES" : "NO"}`);
  }

  async exit(key: string) {
    const p = this.player(), m = this.market(key);
    if (m.status !== 0 || now() >= m.closeTs) throw new Error("Market is closed");
    const i = p.positions.findIndex((x) => x.market === key);
    if (i < 0) throw new Error("No position");
    const pos = p.positions[i];
    if (pos.side === M.YES) { m.yes -= pos.stake; m.yesCount--; } else { m.no -= pos.stake; m.noCount--; }
    p.credits += Number(M.exitRefund(BigInt(pos.stake)));
    p.positions.splice(i, 1);
    this.emit(key); this.emit("player");
    return this.ok("Position exited (2% fee burned)");
  }

  async claim(key: string) {
    const p = this.player(), m = this.market(key);
    if (m.status !== 3) throw new Error("Market is not finalized");
    const pos = p.positions.find((x) => x.market === key);
    if (!pos) throw new Error("No position");
    if (pos.claimed) throw new Error("Already claimed");
    const amt = Number(M.payout(BigInt(pos.stake), pos.side, m.outcome, BigInt(m.yes), BigInt(m.no)));
    pos.claimed = true;
    p.credits += amt;
    if (m.outcome !== M.VOID) {
      if (pos.side === m.outcome) { p.wins++; p.streak++; p.bestStreak = Math.max(p.bestStreak, p.streak); p.totalWon += amt; }
      else { p.losses++; p.streak = 0; }
    }
    this.emit("player");
    return this.ok(`Claimed ${amt} credits`);
  }

  async closeMarket(key: string) {
    const m = this.market(key);
    if (m.status !== 0 || now() < m.closeTs) throw new Error("Market cannot be closed yet");
    m.status = 1; this.emit(key);
    return this.ok("Market closed");
  }

  async finalize(key: string) {
    const m = this.market(key);
    if (m.status !== 2) throw new Error("No proposal to finalize");
    if (now() < m.proposedAt + CHALLENGE_WINDOW) throw new Error("Challenge window still open");
    m.status = 3; m.finalizedAt = now(); this.emit(key);
    return this.ok("Resolution finalized");
  }

  private tour(key: string) { const t = this.s.tournaments.find((x) => x.key === key); if (!t) throw new Error("Tournament not found"); return t; }

  async enterTournament(key: string) {
    const p = this.player(), t = this.tour(key);
    if (now() >= t.endTs) throw new Error("Tournament has ended");
    if (t.entries.some((e) => e.player === this.me)) throw new Error("Already entered");
    if (p.credits < t.entryFee) throw new Error("Not enough play credits");
    p.credits -= t.entryFee; p.tournamentsEntered++; t.prizePool += t.entryFee;
    t.entries.push({ player: this.me, points: 0, correct: 0, streak: 0, nextIdx: 0 });
    this.emit(key); this.emit("player");
    return this.ok("Entered tournament");
  }

  async scoreEntry(key: string, player: string) {
    const t = this.tour(key);
    const e = t.entries.find((x) => x.player === player);
    if (!e) throw new Error("Not entered");
    if (e.nextIdx >= t.markets.length) throw new Error("Fully scored");
    const m = this.market(t.markets[e.nextIdx]);
    if (m.status !== 3) throw new Error("Next market is not finalized yet");
    if (m.outcome !== M.VOID) {
      let earned: number | null = null;
      if (t.privatePicks) {
        const c = (t.commits[e.nextIdx] ?? []).find((x) => x.player === player);
        if (c && c.revealed === m.outcome) earned = M.PRIVATE_PICK_POINTS;
      } else {
        const pos = this.s.players[player]?.positions.find((x) => x.market === m.key);
        if (pos && pos.side === m.outcome) earned = M.correctPoints(pos.entryBps);
      }
      Object.assign(e, M.applyScore(e.points, e.correct, e.streak, earned));
    }
    e.nextIdx++;
    this.emit(key);
    return this.ok("Entry scored");
  }

  async claimPrize(key: string) {
    const t = this.tour(key), p = this.player();
    if (now() < t.endTs) throw new Error("Tournament has not ended");
    if (!t.entries.every((e) => e.nextIdx === t.markets.length)) throw new Error("Not every entry has been scored");
    const i = t.entries.findIndex((e) => e.player === this.me);
    const rank = M.rankOf(t.entries, i);
    if (rank > 2 || t.entries[i].points === 0) throw new Error("Rank does not earn a prize");
    if (t.prizeClaimed & (1 << rank)) throw new Error("Already claimed");
    const amt = Math.floor((t.prizePool * M.PRIZE_SPLIT_BPS[rank]) / 10000);
    t.prizeClaimed |= 1 << rank; p.credits += amt;
    this.emit(key); this.emit("player");
    return this.ok(`Prize claimed: ${amt} credits`);
  }

  async commitPick(key: string, index: number, choice: number) {
    const t = this.tour(key);
    const m = this.market(t.markets[index]);
    if (!t.entries.some((e) => e.player === this.me)) throw new Error("Enter the tournament first");
    if (m.status !== 0 || now() >= m.closeTs) throw new Error("Commit window closed");
    const list = (t.commits[index] ??= []);
    if (list.some((c) => c.player === this.me)) throw new Error("Already committed");
    const salt = crypto.getRandomValues(new Uint8Array(32));
    const { commitmentHex } = await import("../lootly/commitment");
    list.push({ player: this.me, hash: commitmentHex(m.key, this.me, choice, salt), revealed: 0 });
    const { saveSalt } = await import("../lootly/commitment");
    saveSalt(key, index, this.me, choice, salt);
    this.emit(key);
    return this.ok("Pick committed (hash only)");
  }

  async revealPick(key: string, index: number) {
    const t = this.tour(key);
    const m = this.market(t.markets[index]);
    if (m.status === 0 && now() < m.closeTs) throw new Error("Reveal opens when the market closes");
    const { loadSalt, commitmentHex } = await import("../lootly/commitment");
    const saved = loadSalt(key, index, this.me);
    if (!saved) throw new Error("Salt not found in this browser");
    const c = (t.commits[index] ?? []).find((x) => x.player === this.me);
    if (!c) throw new Error("No commitment");
    if (c.hash !== commitmentHex(m.key, this.me, saved.choice, saved.salt)) throw new Error("Commitment mismatch");
    c.revealed = saved.choice;
    this.emit(key);
    return this.ok("Pick revealed");
  }

  async openPack(packId: number, onProgress: Progress): Promise<OpeningView> {
    const p = this.player();
    const pack = this.s.packs.find((x) => x.id === packId)!;
    onProgress("Demo mode: no payment, no VRF request");
    await sleep(700);
    onProgress("Drawing with browser crypto (NOT verifiable)");
    await sleep(900);
    // Demo-only randomness. On devnet the program uses MagicBlock VRF instead.
    const rnd = crypto.getRandomValues(new Uint8Array(32));
    const draws = M.deriveDraws(rnd, pack.cards, pack.weights, CARD_TEMPLATES.map((t) => t.rarity));
    const nonce = this.s.nonce++;
    const o: OpeningView = {
      key: `demo-opening-${nonce}`, nonce, packId, status: "fulfilled",
      cards: draws.map((d) => ({ ...d, minted: false })), randomness: Buffer.from(rnd).toString("hex"),
      requestSignature: null, requestedSlot: 0, fulfilledSlot: 0, verified: false,
    };
    (this.s.openings[this.me] ??= []).push(o);
    pack.opened++; p.packsOpened++;
    this.emit("player");
    return o;
  }

  async mintCard(openingKey: string, slot: number) {
    const p = this.player();
    const o = (this.s.openings[this.me] ?? []).find((x) => x.key === openingKey);
    if (!o) throw new Error("Opening not found");
    const c = o.cards[slot];
    if (c.minted) throw new Error("Already minted");
    c.minted = true;
    const serial = ++this.s.serial;
    const tpl = CARD_TEMPLATES[c.template];
    const asset = `demo-card-${serial}`;
    c.asset = asset;
    this.s.cards.push({
      asset, name: `${tpl.name} #${serial}`, template: c.template, rarity: c.rarity, category: tpl.category, serial,
      owner: this.me, mintedAt: now(), opening: openingKey, uri: `/api/card/${c.template}`, demo: true,
    });
    p.cardsMinted++;
    this.emit("player");
    return this.ok("Added to demo collection (not an onchain asset)");
  }

  async listCard(asset: string, price: bigint) {
    const c = this.s.cards.find((x) => x.asset === asset && x.owner === this.me);
    if (!c) throw new Error("You do not own this card");
    if (this.s.listings.some((l) => l.asset === asset)) throw new Error("Already listed");
    this.s.listings.push({ asset, seller: this.me, price: String(price), createdAt: now() });
    this.emit("market"); this.emit("player");
    return this.ok("Listed");
  }
  async buyCard(asset: string) {
    const l = this.s.listings.find((x) => x.asset === asset);
    if (!l) throw new Error("Listing not found");
    if (l.seller === this.me) throw new Error("Cannot buy your own listing");
    this.s.cards.find((x) => x.asset === asset)!.owner = this.me;
    this.s.listings = this.s.listings.filter((x) => x.asset !== asset);
    this.emit("market"); this.emit("player");
    return this.ok("Purchased (demo: no SOL moved)");
  }
  async cancelListing(asset: string) {
    const l = this.s.listings.find((x) => x.asset === asset && x.seller === this.me);
    if (!l) throw new Error("Listing not found");
    this.s.listings = this.s.listings.filter((x) => x.asset !== asset);
    this.emit("market"); this.emit("player");
    return this.ok("Listing cancelled");
  }

  // ------------------------------------------------------------------ admin (anyone in demo)
  async isAdmin() { return true; }
  async adminCreateMarket(a: { category: number; title: string; criteriaUri: string; openTs: number; closeTs: number }) {
    const i = this.s.markets.length;
    this.s.markets.push({
      key: `demo-market-${i}`, slug: `custom-${i}`, category: a.category, title: a.title, openTs: a.openTs, closeTs: a.closeTs,
      yes: 0, no: 0, yesCount: 0, noCount: 0, volume: 0, status: 0, outcome: 0, evidenceUri: "", proposedAt: 0, challenges: 0, finalizedAt: 0,
    });
    this.emit("*");
    return this.ok("Market created");
  }
  async adminCreateTournament(a: { name: string; format: number; privatePicks: boolean; startTs: number; endTs: number; entryFee: bigint; bonusPrize: bigint; markets: string[] }) {
    const i = this.s.tournaments.length;
    this.s.tournaments.push({
      key: `demo-tournament-${i}`, name: a.name, format: a.format, privatePicks: a.privatePicks, startTs: a.startTs, endTs: a.endTs,
      entryFee: Number(a.entryFee), prizePool: Number(a.bonusPrize), markets: a.markets, entries: [], prizeClaimed: 0, commits: {},
    });
    this.emit("*");
    return this.ok("Tournament created");
  }
  async adminPropose(key: string, outcome: number, evidenceUri: string) {
    const m = this.market(key);
    if (m.status === 0 && now() >= m.closeTs) m.status = 1;
    if (m.status !== 1) throw new Error("Market must be closed (and not already proposed)");
    Object.assign(m, { outcome, evidenceUri, proposedAt: now(), status: 2 });
    this.emit(key);
    return this.ok("Resolution proposed, 60s challenge window");
  }
  async adminChallenge(key: string) {
    const m = this.market(key);
    if (m.status !== 2 || now() >= m.proposedAt + CHALLENGE_WINDOW) throw new Error("Nothing to challenge");
    Object.assign(m, { status: 1, outcome: 0, challenges: m.challenges + 1 });
    this.emit(key);
    return this.ok("Proposal challenged");
  }
  async adminUpdatePack(id: number, active: boolean, price: bigint, cards: number, weights: number[]) {
    if (weights.reduce((a, b) => a + b, 0) !== 10000) throw new Error("Weights must sum to 10000 bps");
    Object.assign(this.s.packs.find((p) => p.id === id)!, { active, price: String(price), cards, weights });
    this.emit("*");
    return this.ok("Pack updated");
  }
}
