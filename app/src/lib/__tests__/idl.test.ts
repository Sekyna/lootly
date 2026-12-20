// Checks the hand-written client against the IDL that `anchor build` produced
// (src/lib/lootly/idl.json): discriminators, account count/order, signer + writable flags.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Keypair, TransactionInstruction } from "@solana/web3.js";
import idl from "../lootly/idl.json";
import * as I from "../lootly/instructions";
import { ACCOUNT_DISC } from "../lootly/accounts";
import { pda } from "../lootly/pda";

const k = () => Keypair.generate().publicKey;
const u = k(), m = pda.market(1), t = pda.tournament(1), asset = k(), col = k();

// One sample call per builder, keyed by IDL instruction name.
const built: Record<string, TransactionInstruction> = {
  init_config: I.initConfigIx(u, u, col, 600),
  update_config: I.updateConfigIx(u, u, col, 600),
  create_market: I.createMarketIx(u, 1n, { category: 0, title: "t", criteriaUri: "", openTs: 0, closeTs: 1 }),
  create_tournament: I.createTournamentIx(u, 1n, [], { name: "n", format: 0, privatePicks: false, startTs: 0, endTs: 1, entryFee: 0n, bonusPrize: 0n }),
  create_private_round: I.createPrivateRoundIx(u, t, 0),
  create_card_set: I.createCardSetIx(u),
  add_templates: I.addTemplatesIx(u, []),
  create_pack: I.createPackIx(u, 0, 1n, 3, [10000, 0, 0, 0, 0, 0]),
  update_pack: I.updatePackIx(u, 0, true, 1n, 3, [10000, 0, 0, 0, 0, 0]),
  init_player: I.initPlayerIx(u, "a"),
  delegate_player: I.delegatePlayerIx(u),
  delegate_market: I.delegateMarketIx(u, 1n),
  delegate_tournament: I.delegateTournamentIx(u, 1n),
  delegate_private_round: I.delegatePrivateRoundIx(u, t, 0),
  end_session: I.endSessionIx(u),
  checkpoint: I.checkpointIx(u, m),
  undelegate: I.undelegateIx(u, m),
  buy_position: I.buyPositionIx(u, m, 1, 1n),
  exit_position: I.exitPositionIx(u, m),
  close_market: I.closeMarketIx(m),
  propose_resolution: I.proposeResolutionIx(u, m, 1, "x"),
  challenge_resolution: I.challengeResolutionIx(u, m),
  finalize_resolution: I.finalizeResolutionIx(m),
  claim_payout: I.claimPayoutIx(u, m),
  clear_slot: I.clearSlotIx(u, m),
  enter_tournament: I.enterTournamentIx(u, t),
  score_entry: I.scoreEntryIx(t, m, u),
  claim_prize: I.claimPrizeIx(u, t),
  commit_pick: I.commitPickIx(u, t, m, pda.privateRound(t, 0), new Uint8Array(32)),
  reveal_pick: I.revealPickIx(u, m, pda.privateRound(t, 0), 1, new Uint8Array(32)),
  prepare_opening: I.prepareOpeningIx(u, 0, 0n),
  request_pack_randomness: I.requestPackRandomnessIx(u, 0, 0n),
  mint_card: I.mintCardIx(u, 0n, 0, col, asset),
  list_card: I.listCardIx(u, asset, col, 1n),
  buy_card: I.buyCardIx(u, k(), asset, col),
  cancel_listing: I.cancelListingIx(u, asset, col),
};
// Called by the VRF oracle / delegation program, never by our client.
const notClientSide = new Set(["fulfill_pack", "process_undelegation"]);
// delegate_* take the ER validator as one extra remaining account.
const remaining: Record<string, number> = { delegate_player: 1, delegate_market: 1, delegate_tournament: 1, delegate_private_round: 1 };

test("IDL program id matches the configured program id", () => {
  assert.equal(idl.address, "6MqbRfJNNWHJeRjn46agUwhPtGozZAUZYmPJkubgojQw");
});

test("every client-side IDL instruction has a builder", () => {
  const missing = idl.instructions.map((i) => i.name).filter((n) => !notClientSide.has(n) && !built[n]);
  assert.deepEqual(missing, []);
});

for (const ix of idl.instructions) {
  if (notClientSide.has(ix.name)) continue;
  test(`instruction ${ix.name} matches IDL`, () => {
    const b = built[ix.name];
    assert.deepEqual([...b.data.subarray(0, 8)], ix.discriminator, "discriminator");
    assert.equal(b.keys.length, ix.accounts.length + (remaining[ix.name] ?? 0), "account count");
    ix.accounts.forEach((a, i) => {
      const meta = b.keys[i];
      assert.equal(meta.isSigner, !!(a as { signer?: boolean }).signer, `${a.name} signer`);
      if ((a as { writable?: boolean }).writable) assert.ok(meta.isWritable, `${a.name} must be writable`);
    });
  });
}

test("account discriminators match IDL", () => {
  for (const acc of idl.accounts) {
    assert.deepEqual([...ACCOUNT_DISC(acc.name as Parameters<typeof ACCOUNT_DISC>[0])], acc.discriminator, acc.name);
  }
});
