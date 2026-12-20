# LOOTLY Architecture

Collect. Trade. Play. Win.

LOOTLY is an entertainment-finance arena on Solana: open VRF card packs that mint real
Metaplex Core assets, take YES/NO positions on entertainment markets with **play credits**
(never real money), compete in tournaments, and trade cards peer-to-peer.

This document is the source of truth for the design. `DEVELOPMENT_STATUS.md` says what is
built and tested; read both.

---

## 1. Toolchain and versions (from MagicBlock docs, Dec 2026)

| Piece | Version | Why |
|---|---|---|
| Anchor | 1.0.2 | Version the MagicBlock examples and docs pin |
| Solana / Agave | 3.1.9 | Same |
| Rust | 1.89.0 | Same |
| `ephemeral-rollups-sdk` (Rust) | **0.18.x**, features `anchor`, `vrf` | Docs warn 0.20 only works with validator 2.0 (devnet-us) and its `#[vrf]` macro fails |
| `@magicblock-labs/ephemeral-rollups-sdk` (TS) | 0.20.x | Router connection + delegation status |
| Metaplex Core | program `CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d` | Single-account NFTs, cheap, owner is independently verifiable |

Key MagicBlock addresses used (all copied from docs.magicblock.gg, not invented):

| Name | Address |
|---|---|
| Delegation program | `DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh` |
| VRF program | `Vrf1RNUjXmQGjmQrQLvJHs9SNkvDJEsRVFPkfSQUwGz` |
| VRF base-layer queue (devnet/mainnet) | `Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh` |
| Devnet ER (Asia) validator | `MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57` at `https://devnet-as.magicblock.app` |
| Devnet ER (EU) validator | `MEUGGrYPxKk17hCr7wpT6s8dtNokZj5U2L57vjYMS8e` at `https://devnet-eu.magicblock.app` |
| Devnet TEE (Private ER) validator | `MTEWGuqxUpYZGFJQcp8tLN7x5v9BSeoFHYWQQ3n3xzo` at `https://devnet-tee.magicblock.app` |
| Magic Router (devnet) | `https://devnet-router.magicblock.app` (`getDelegationStatus`) |

---

## 2. Programs

One Anchor program, **`lootly`**, split into modules. One program keeps PDAs, authority
checks and CPIs in one audited place; the MagicBlock `#[ephemeral]` macro is applied once.

```
programs/lootly/src/
  lib.rs            entrypoints (#[ephemeral] #[program])
  state.rs          account structs + sizes
  errors.rs         LootlyError
  constants.rs      seeds, limits, external program ids
  math.rs           parimutuel payout, scoring, rarity draw (pure, unit-tested)
  mpl_core_cpi.rs   raw CreateV1 / TransferV1 CPI to Metaplex Core
  instructions/
    admin.rs        init_config, create_market, create_tournament, create_card_set, set_pack
    player.rs       init_player, delegate_*, end_session (commit+undelegate)
    market.rs       buy_position, exit_position, close_market, propose / challenge /
                    finalize resolution, claim_payout           (ER)
    tournament.rs   enter_tournament, score_entry                (ER)
    private.rs      commit_pick, reveal_pick, score_private_pick (ER, commit-reveal)
    pack.rs         open_pack (VRF request), fulfill_pack (VRF callback), mint_card
    marketplace.rs  list_card, buy_card, cancel_listing
```

## 3. Accounts and PDAs

Two execution layers. **Base** = Solana devnet. **ER** = MagicBlock Ephemeral Rollup.
An account written on the ER must first be delegated on base.

| Account | Seeds | Layer where it is written | Purpose |
|---|---|---|---|
| `Config` | `["config"]` | base | admin, resolver, treasury, collection, mint authority bump |
| `Player` | `["player", wallet]` | base → **ER** (delegated) | play credits, ≤16 position slots, streak, stats |
| `Market` | `["market", id u64]` | base → **ER** (delegated) | pools, status, closing ts, resolution record |
| `Tournament` | `["tournament", id u64]` | base → **ER** (delegated) | ≤8 markets, ≤64 entries, points |
| `PrivateRound` | `["private", tournament, market_idx u8]` | base → **ER** (delegated) | ≤64 SHA-256 commitments + reveals |
| `Collector` | `["collector", wallet]` | base only | pack-open counter (unique request ids), cards minted |
| `CardSet` | `["cardset"]` | base only | ≤48 card templates (rarity, name, uri) |
| `PackConfig` | `["pack", id u8]` | base only | price (devnet lamports), rarity weights (bps, sum 10 000), cards/pack |
| `PackOpening` | `["opening", wallet, nonce u64]` | base only | VRF request → fulfilled draws → minted flags |
| `CardRecord` | `["card", asset]` | base only | provenance: template, rarity, opening, serial |
| `Listing` | `["listing", asset]` | base only | seller, price; asset owned by this PDA while listed |
| mint authority | `["authority"]` | signer PDA | update authority of the LOOTLY Core collection; escrow owner |
| treasury | `["treasury"]` | system-owned PDA | receives pack payments |

`Player` and `Collector` are split on purpose: gameplay state lives on the ER, while the
pack/asset state must stay on base where the VRF base queue and Metaplex Core run.

## 4. Transaction lifecycle

```
                     BASE (Solana devnet)                          EPHEMERAL ROLLUP
 admin  init_config ─ create_market ─ delegate_market ───────────▶ Market (delegated)
 admin  create_tournament ─ delegate_tournament ──────────────────▶ Tournament
 user   init_player (+1000 play credits, once) ─ delegate_player ─▶ Player
                                                                   buy_position / exit_position   (ms, no wallet popup per tick* )
                                                                   enter_tournament
                                                                   commit_pick (private round)
 anyone                                                            close_market (after close_ts)
 resolver                                                          propose_resolution(outcome, evidence_uri)
 anyone                                                            challenge window (default 10 min) → finalize_resolution
                                                                   ── commits Market to base (immutable record)
 user                                                              claim_payout (once per slot) ─ score_entry
 user   ◀───────────── end_session: commit_and_undelegate(Player) ─
 user   open_pack ──▶ VRF oracle ──▶ fulfill_pack (callback, signed by VRF identity PDA)
 user   mint_card(slot) ─▶ Metaplex Core CreateV1 (owner = user wallet)
 user   list_card / buy_card / cancel_listing (Core TransferV1, escrow = authority PDA)
```
\* each ER tx is still signed by the wallet; ER fees are near zero.

**Routing rule (client):** `lib/magicblock/router.ts` decides the connection: if any
writable account is delegated (checked with `getDelegationStatus` on the Magic Router, and
cached), send to the ER endpoint; else base. The UI labels every signature with the layer it
ran on and links to the right explorer (`?cluster=custom&customUrl=<er>` for ER txs).

**Subscriptions:** the client opens `onAccountChange` on the ER websocket for `Market`,
`Tournament` and `Player`, so pools, probabilities and leaderboards update live.

## 5. Mechanisms

**Market (parimutuel pool, play credits).**
- Indicative YES probability = `yes_pool / (yes_pool + no_pool)` (50% when empty). It is
  shown as *indicative*: the final payout depends on the final pools.
- Payout for a winning stake `s` on side with pool `W`, total `T`: `s * T / W` (u128 math,
  floor). Losers get 0. If the winning side is empty, all stakes are refunded (`Void`).
- Entry probability (bps) for scoring is locked per position as a stake-weighted average.
- One side per market per player (no hedging games with scoring).
- Exit while `Open`: refund minus 2% exit fee that stays in the pool (discourages churn).
- States: `Open → Closed → Proposed → (Challenged → Proposed) → Finalized` (+ `Void`).
  Only `Config.resolver` proposes; challenges come from `Config.admin` (MVP) and reset to
  `Closed`. Finalized markets cannot change; the resolution record (outcome, evidence URI,
  proposer, proposed_at, finalized_at) is committed to base.

**Scoring (deterministic).**
- Correct: `points = 100 + (10_000 - entry_bps) / 10` → long shots score more (100…1100).
- Incorrect: 0. Streak bonus: +50 for every 3rd consecutive correct scored market.
- Scored once per (entry, market) using a bitmask; repeating txs cannot farm points.

**Private picks (commit–reveal fallback, clearly labelled).**
- `commitment = sha256(market_key || player || choice_u8 || salt[32])`, salt kept in the
  browser. During the commit window only the hash is onchain. After close, `reveal_pick`
  checks the hash. Revealed correct picks score a flat 500.
- Limitation: this hides the *choice*, not the fact of participation, and depends on the
  user keeping the salt. MagicBlock Private ERs (TEE, permission program
  `ACLseoPoyC3cBqoUtkbjZ4aDrkurZW86v19pXz2XQnp1`) are the upgrade path; see §8.

**Packs (MagicBlock VRF).**
- `open_pack` pays the devnet price to treasury, creates `PackOpening` with a unique nonce
  from `Collector.openings`, and CPIs a randomness request to the VRF program with the
  opening PDA, pack config and card set as callback accounts.
- `fulfill_pack` is only callable by the VRF program identity (`#[vrf_callback]`), only
  while `status == Requested` (no double fulfilment), and derives each card: rarity from
  `weights_bps` with bytes `randomness[4i..4i+4]`, template index within that rarity with a
  hash of `(randomness, i)`. Stores `randomness` and the request slot for public audit.
- `mint_card(i)` mints the Core asset to the opener; `minted[i]` blocks double claims.
- Odds are in `PackConfig` and displayed from chain; the program enforces them.

**Marketplace.** `list_card` transfers the Core asset into escrow (authority PDA) and creates
a `Listing`; `buy_card` moves lamports buyer → seller then the asset escrow → buyer;
`cancel_listing` returns it. All Core CPIs are signed by the program PDA, never the client.

## 6. Frontend

Next.js App Router + TypeScript + Tailwind v4 + Framer Motion + Lucide. Wallet Standard via
`@solana/wallet-adapter-react` (auto-detects Phantom, Solflare, Backpack…).

```
app/src/
  app/(routes)   /  /markets  /markets/[id]  /packs  /arena  /arena/[id]
                 /collection  /marketplace  /profile  /admin  /how-it-works
  components/    ui primitives, brand, cards, market, pack reveal, leaderboard
  lib/lootly/    codec (borsh), pda, instructions, accounts decoders, service interface
  lib/magicblock/  endpoints, router (delegation-aware), vrf constants, subscriptions
  lib/data/      DemoService (labelled demo) and ChainService (devnet)
```

`LootlyService` is one interface with two implementations. `ChainService` is used whenever
`NEXT_PUBLIC_LOOTLY_PROGRAM_ID` is set and the program account exists; otherwise the app
runs in **Demo mode** with a permanent banner: no signatures are shown, no outcome claims
to be VRF-verified, and seeded markets are marked "Demo data · fictional".

## 7. Milestones

1. Architecture + frontend foundation with demo service (runnable).
2. Anchor program: config/markets/player/tournament on base + ER (delegate, commit, undelegate).
3. VRF packs + Metaplex Core mint + marketplace.
4. Client codecs, router, subscriptions; ChainService wired to every action.
5. Devnet deploy, seed script, end-to-end demo, docs.

## 8. Risks and mitigations

| Risk | Mitigation |
|---|---|
| No Rust/Solana toolchain on the dev machine (Windows, no WSL) | Program written against documented APIs; build/test steps documented; frontend stays runnable in Demo mode. **Program is not compiled yet** (see status). |
| SDK churn (0.18 vs 0.20; deprecated `commit_accounts`) | Pin 0.18.x; use `MagicIntentBundleBuilder` per current docs. |
| Metaplex Core raw CPI layout | Discriminators (CreateV1 = 0, TransferV1 = 14) and account order taken from the official `@metaplex-foundation/mpl-core` 1.10 generated client. |
| VRF callback compute limits | Callback only writes ≤5 draws; minting is a separate user tx. |
| Cross-layer state (ER player vs base pack) | Split `Player` (ER) and `Collector` (base). |
| Private ER needs TEE auth + permission CPIs | Commit-reveal ships first and is labelled; PER is documented as the upgrade. |
| Automation (Hydra cranks) | `close_market` / `finalize_resolution` are permissionless and clock-gated so any keeper (or the UI) can call them; Hydra crank integration is a P1 follow-up. |
| Real-money concerns | Play credits only; packs cost devnet SOL; no withdrawal of credits. |
