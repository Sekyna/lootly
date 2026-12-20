// Integration tests against a DEPLOYED lootly program (localnet or devnet). Not run by
// `npm test`. Market/claim instructions are layer-agnostic, so this exercises the core
// rules on the base layer without needing an Ephemeral Rollup:
//   solana-test-validator --bpf-program <PROGRAM_ID> ../target/deploy/lootly.so \
//     --clone-upgradeable-program CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d --url devnet --reset
//   NEXT_PUBLIC_SOLANA_RPC=http://127.0.0.1:8899 NEXT_PUBLIC_LOOTLY_PROGRAM_ID=<id> \
//   CHALLENGE_WINDOW=2 npm run test:program
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, Transaction, TransactionInstruction, sendAndConfirmTransaction } from "@solana/web3.js";
import * as I from "../src/lib/lootly/instructions";
import * as A from "../src/lib/lootly/accounts";
import { pda } from "../src/lib/lootly/pda";
import * as M from "../src/lib/lootly/math";
import { SOLANA_RPC } from "../src/lib/magicblock/endpoints";

const conn = new Connection(SOLANA_RPC, "confirmed");
const admin = Keypair.generate();
const alice = Keypair.generate();
const bob = Keypair.generate();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function send(ixs: TransactionInstruction[], signer: Keypair, extra: Keypair[] = []) {
  return sendAndConfirmTransaction(conn, new Transaction().add(...ixs), [signer, ...extra], { commitment: "confirmed" });
}
async function fails(p: Promise<unknown>, code: string) {
  // Anchor logs "Error Code: <Name>"; the system program logs "already in use".
  await assert.rejects(p, (e: Error & { logs?: string[]; transactionLogs?: string[] }) =>
    [e.message, ...(e.logs ?? e.transactionLogs ?? [])].join(" ").includes(code));
}
const acct = async <T>(k: PublicKey, dec: (d: Uint8Array) => T) => dec((await conn.getAccountInfo(k))!.data);

before(async () => {
  for (const k of [admin, alice, bob]) {
    const sig = await conn.requestAirdrop(k.publicKey, 2 * LAMPORTS_PER_SOL);
    await conn.confirmTransaction(sig, "confirmed");
  }
  if (!(await conn.getAccountInfo(pda.config()))) {
    await send([I.initConfigIx(admin.publicKey, admin.publicKey, Keypair.generate().publicKey, 2)], admin);
  }
});

test("players start with 1000 credits; double init is rejected", async () => {
  await send([I.initPlayerIx(alice.publicKey, "alice")], alice);
  await send([I.initPlayerIx(bob.publicKey, "bob")], bob);
  const p = await acct(pda.player(alice.publicKey), A.decodePlayer);
  assert.equal(p.credits, 1000n);
  await fails(send([I.initPlayerIx(alice.publicKey, "again")], alice), "already in use");
});

test("market: positions, lifecycle gates, settlement, single claim", async () => {
  const cfg = await acct(pda.config(), A.decodeConfig);
  if (!cfg.admin.equals(admin.publicKey)) return; // config owned by another run
  const now = Math.floor(Date.now() / 1000);
  const id = cfg.nextMarketId;
  const market = pda.market(id);
  await send([I.createMarketIx(admin.publicKey, id, { category: 0, title: "Test", criteriaUri: "", openTs: now - 5, closeTs: now + 6 })], admin);

  await send([I.buyPositionIx(alice.publicKey, market, M.YES, 300n)], alice);
  await send([I.buyPositionIx(bob.publicKey, market, M.NO, 100n)], bob);
  await fails(send([I.buyPositionIx(alice.publicKey, market, M.NO, 1n)], alice), "OppositeSide");
  await fails(send([I.proposeResolutionIx(alice.publicKey, market, M.YES, "x")], alice), "NotResolver");

  await sleep(8000);
  await fails(send([I.buyPositionIx(bob.publicKey, market, M.NO, 1n)], bob), "MarketClosed");
  await send([I.proposeResolutionIx(admin.publicKey, market, M.YES, "https://evidence")], admin);
  await fails(send([I.finalizeResolutionIx(market)], bob), "ChallengeWindowOpen");
  await sleep(3000);
  await send([I.finalizeResolutionIx(market)], bob); // permissionless

  const m = await acct(market, A.decodeMarket);
  assert.equal(m.status, 3);
  await send([I.claimPayoutIx(alice.publicKey, market)], alice);
  const p = await acct(pda.player(alice.publicKey), A.decodePlayer);
  assert.equal(p.credits, 1000n - 300n + 400n);
  await fails(send([I.claimPayoutIx(alice.publicKey, market)], alice), "AlreadyClaimed");
  await send([I.claimPayoutIx(bob.publicKey, market)], bob);
  assert.equal((await acct(pda.player(bob.publicKey), A.decodePlayer)).credits, 900n);
});
