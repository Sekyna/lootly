# LOOTLY: Development status

_Last updated 2026-12-20._ **Verified** means it was run and passed in this environment. **Written, not run** means the code exists but could not be executed here.

## Environment blocker (read first)

The development machine runs Windows with no WSL. Rust, Solana/Agave and Anchor are not installed. As a result:

- **The Anchor program has not been compiled yet.** It was written against the documented APIs of `ephemeral-rollups-sdk` 0.18.1. The account fields its macros inject were checked against the crate source. Expect a short round of compile fixes on the first `anchor build`.
- **Nothing has been deployed to devnet.** No devnet transaction exists yet. The app runs in Demo mode until a program ID is configured.
- Next step: install WSL2, Rust 1.89.0, Agave 3.1.9 and Anchor 1.0.2, then run `anchor build`, `cargo test -p lootly`, deploy, `scripts/seed-devnet.ts` and `npm run test:program`.

## Status by feature

| Area | Status | Evidence |
|---|---|---|
| Architecture, account model, lifecycle | Done | `ARCHITECTURE.md` |
| Anchor program (all modules) | Written, not run | `programs/lootly/src/**` |
| Rust math unit tests | Written, not run | `math.rs` `#[cfg(test)]` |
| TS mirror of program math | **Verified** | `npm test`: payout, scoring, streaks, rarity draws, ranking |
| Instruction and account encoding (borsh, Anchor discriminators, macro-injected account order) | **Verified** against the spec | `encoding.test.ts` |
| Commit–reveal hash parity (TS vs Rust layout) | **Verified** (TS side) | `encoding.test.ts` |
| Metaplex Core CreateV1 / TransferV1 / CreateCollectionV1 layouts | Taken from `@metaplex-foundation/mpl-core@1.10.0` generated client | `mpl_core_cpi.rs`, `seed-devnet.ts` |
| Demo lifecycle: trade → close → propose → challenge → finalize → claim once; tournament scoring and prize; blind picks | **Verified** | `demo-flow.test.ts` |
| Frontend: typecheck, lint, production build | **Verified** | `tsc`, `eslint` (0 problems), `next build` |
| Frontend in browser (demo): profile, pack open/reveal/mint, buy position, tournament entry, mobile layout | **Verified** manually in the browser pane | - |
| ChainService (devnet client), router, ER subscriptions | Written, not run | Needs a deployed program |
| Seed script | Written, not run | `app/scripts/seed-devnet.ts` |
| Program integration tests | Written, not run | `app/tests/program.int.test.ts` |

## P0 checklist

| # | Item | State |
|---|---|---|
| 1 | Wallet connection (Wallet Standard) | Implemented. The connect modal renders. No real wallet was connected in testing. |
| 2 | Discovery dashboard | Done (demo verified) |
| 3 | Market creation and discovery | Done. Admin create + delegate on chain is written. |
| 4 | YES/NO participation | Done in demo. Program written. |
| 5 | MagicBlock real-time execution | Delegate, ER routing, websocket and commit/undelegate are written. **Not yet exercised on devnet.** |
| 6 | VRF pack opening | Program + client written. **Demo uses browser randomness and says so.** |
| 7 | Real collectible ownership (Core) | Program CPI + client written. Not yet minted on devnet. |
| 8 | Tournament scoring | Deterministic, ordered scoring. Verified in demo. |
| 9 | Leaderboard | Done |
| 10 | Onchain transaction history | Profile reads Solana + ER signatures. Needs a deployment. |

## Known limitations and honest caveats

- **Privacy** is a commit–reveal *fallback*, not a MagicBlock Private ER. Competitors cannot see your choice before the reveal, but they can see that you committed, and the salt lives in your browser's localStorage. Upgrade path: delegate `PrivateRound` to the TEE validator and use the permission program.
- **Automation**: lifecycle instructions are permissionless and gated by the clock. A Hydra crank is not wired up yet; for now the UI or any keeper calls them.
- **ER fee payer**: transactions sent to the ER use the user's wallet as fee payer. If a validator version requires a fee escrow (the SDK exposes `createTopUpEscrowInstruction`), add a top-up step at session start.
- **Market metadata** (description, criteria, source) is served by `/api/market-meta/<slug>` from the seed file. This data is not authoritative and its URI is stored onchain. Production should move it to Supabase or object storage. Supabase is not integrated.
- **Challenge path**: only the admin can challenge, and a challenge resets the market to Closed. There is no bonded open dispute mechanism.
- **Slots**: a player holds at most 16 positions at once and must `clear_slot` after claiming. Scoring reads the slot, so score before you clear (the UI does this).
- **Marketplace** prices are in devnet lamports. There are no royalties and no listing expiry.
- **shadcn/ui** is not used. The primitives in `components/ui.tsx` are hand-built in the same spirit.
- Fonts load from Google at build time.

## Next steps (in order)

1. Install the toolchain and fix whatever `anchor build` reports. Run `cargo test`.
2. Run on localnet: `solana-test-validator` with Core cloned, then `npm run test:program`.
3. Deploy to devnet, run the seed script, and run the full demo script against the ER (devnet-as) and VRF.
4. Add a Hydra crank for `close_market` and `finalize_resolution`, then a TEE-delegated `PrivateRound`.
