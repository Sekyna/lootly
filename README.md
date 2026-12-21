# LOOTLY

**Collect. Trade. Play. Win.**

LOOTLY is an entertainment-finance arena on Solana. You open card packs drawn with MagicBlock VRF, and the cards mint as Metaplex Core assets in your wallet. You take YES/NO positions on music, esports and internet-culture markets, and you climb live tournament leaderboards. Gameplay runs on a MagicBlock Ephemeral Rollup and is committed back to Solana.

> No real-money wagering. Positions use **play credits**: you get them free, one time, and they have no cash value. Packs cost **devnet SOL**. Every artist, team, creator and franchise in Season 1 is fictional.

- Architecture, account model and risks: [ARCHITECTURE.md](ARCHITECTURE.md)
- What is built, what is tested, and what is still blocked: [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md)

## Repository layout

```
programs/lootly/      Anchor program (Rust): markets, tournaments, private picks, VRF packs,
                      Metaplex Core minting, marketplace, MagicBlock delegation/commit
app/                  Next.js 16 app (TypeScript, Tailwind v4, Motion, Lucide, wallet-adapter)
  src/lib/lootly/     borsh codec, PDAs, instruction builders, account decoders, math
  src/lib/magicblock/ endpoints + delegation-aware router (Magic Router getDelegationStatus)
  src/lib/data/       LootlyService interface; DemoService (labelled demo) and ChainService
  scripts/            seed-devnet.ts: bootstraps collection, config, cards, packs, markets
  tests/              program integration tests (need a deployed program)
Anchor.toml, Cargo.toml
```

## How MagicBlock powers LOOTLY

| Need | MagicBlock piece | Where |
|---|---|---|
| Positions confirm in milliseconds, with live pools and leaderboards | **Ephemeral Rollups**: `Player`, `Market`, `Tournament` and `PrivateRound` are delegated with `#[delegate]`. Transactions go to the ER RPC, and the client subscribes over the ER websocket | `session.rs`, `lib/magicblock/router.ts` |
| Settlement records go back to Solana | `#[commit]` + `MagicIntentBundleBuilder` (`checkpoint`, `end_session`, `undelegate`) | `session.rs` |
| Fair packs | **VRF**: `#[vrf]` request with a unique caller seed per opening. The `#[vrf_callback]` is signed only by the program's scoped VRF identity, fulfils exactly once, and applies odds stored onchain | `pack.rs` |
| Hidden picks | Commit–reveal fallback, labelled as such. Private ER (TEE) is the upgrade path | `private.rs` |
| Lifecycle automation | `close_market`, `finalize_resolution` and `score_entry` are permissionless and gated by the clock, so any keeper or Hydra crank can drive them | `market.rs`, `tournament.rs` |

## Quick start (demo mode, no chain needed)

```powershell
cd app
npm install
npm run dev
```

Open http://localhost:3000. If `NEXT_PUBLIC_LOOTLY_PROGRAM_ID` is not set, the app runs in **Demo mode** and a banner stays on screen the whole time. In demo mode:

- state stays in your browser;
- nothing is shown as a transaction (signatures are always `null`);
- pack draws are marked "not verifiable";
- background trades are tagged `simulated`.

## Running against devnet

Prerequisites, as pinned by the MagicBlock docs: Rust 1.89.0, Solana/Agave 3.1.9, Anchor 1.0.2 and Node 24. On Windows, use WSL2 and run `bash scripts/setup-linux.sh` inside Ubuntu to install all of them. Or open the repo in GitHub Codespaces, which runs that script for you (see `.devcontainer/`).

```bash
# 1. Build. anchor build produces the IDL; devnet (Agave 4.x) only accepts SBPF v3
#    for new deployments, so the deployable binary is built with newer platform-tools.
anchor build
anchor keys sync          # make sure declare_id! matches the keypair
cargo build-sbf --manifest-path programs/lootly/Cargo.toml --arch v3 --tools-version v1.58 --sbf-out-dir target/deploy

#    Deploy. The free devnet RPC rate-limits `solana program deploy`'s burst of writes;
#    this paced deployer uses the same upgradeable-loader instructions and is resumable.
cd app && PAYER_KEYPAIR=~/.config/solana/id.json npx tsx scripts/deploy-throttled.ts ../target/deploy/lootly.so ../target/deploy/lootly-keypair.json && cd ..

# 2. Configure the app
cp app/.env.example app/.env.local   # set NEXT_PUBLIC_LOOTLY_PROGRAM_ID and NEXT_PUBLIC_SITE_URL

# 3. Seed the collection, config, card set, packs, markets and tournaments (idempotent)
cd app && ADMIN_KEYPAIR=~/.config/solana/id.json npx tsx scripts/seed-devnet.ts

# 4. Run
npm run dev
```

The seed script makes the deployer wallet the **admin and resolver**. Connect that wallet to use `/admin`.

### Deploying the web app

The app is a standard Next.js project with no server secrets. You can deploy `app/` to Vercel or any Node host. Set the `NEXT_PUBLIC_*` variables from `.env.example`, and set `NEXT_PUBLIC_SITE_URL` to the public URL before you run the seed script, because card metadata URIs point at `/api/card/<id>`.

## Tests

```powershell
cd app
npm test               # unit and lifecycle tests (no chain): 16 tests
npm run typecheck      # tsc
npm run lint           # eslint
npm run build          # next build
npm run test:program   # integration tests against a deployed program (see file header)
```

From the repo root, `cargo test -p lootly` runs the Rust unit tests in `math.rs`. It needs the Rust toolchain.

## Demo script (for judges)

1. Connect a devnet wallet and create a profile (+1,000 play credits).
2. **Packs**: open an Arena Pack, which pays devnet SOL and requests VRF in one transaction. Watch the oracle fulfil it. Reveal the cards and check "Re-derived locally ✓".
3. Mint a card. Open **Collection**, then the explorer link: the Core asset's owner field is your wallet.
4. **Markets**: start a session (delegates your Player to the ER) and buy YES. The toast shows a *MagicBlock ER* signature, and the chart and activity update live.
5. **Arena**: enter *Quick Match* and watch the leaderboard.
6. **Admin**, as the resolver: after close, propose an outcome with an evidence URI. When the challenge window ends, finalize. That commits the settlement record to Solana.
7. Claim the payout. Score the entries (permissionless) and claim the prize.
8. **Profile**: the transaction history lists Solana and ER signatures side by side.

## Security notes

- Every authority check runs in the program: admin and resolver signers, `has_one` owners, PDA seeds.
- The program never trusts balances, ownership or randomness that come from the client.
- Double-claim and double-mint are blocked by flags that are set before any credit or CPI. VRF fulfilment is gated by status.
- Arithmetic uses checked ops (`u128` for payouts), and `overflow-checks = true` is set in release.
- Admin keys stay in a local file read by the seed script. Nothing secret is in `NEXT_PUBLIC_*`.
