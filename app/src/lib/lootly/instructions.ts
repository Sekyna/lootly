// Instruction builders for the LOOTLY program. Account order matches the Anchor
// `#[derive(Accounts)]` structs, including fields injected by MagicBlock macros
// (ephemeral-rollups-sdk 0.18.1 source):
//   #[delegate] -> buffer_pda, delegation_record_pda, delegation_metadata_pda placed
//                  before the `del` field; owner_program, delegation_program,
//                  system_program appended at the end.
//   #[commit]   -> magic_program, magic_context appended.
//   #[vrf]      -> program_identity (["identity"]), vrf_program, slot_hashes, system_program appended.
import {
  AccountMeta, PublicKey, SystemProgram, TransactionInstruction,
} from "@solana/web3.js";
import {
  DELEGATION_PROGRAM_ID, MAGIC_CONTEXT_ID, MAGIC_PROGRAM_ID,
  delegateBufferPdaFromDelegatedAccountAndOwnerProgram,
  delegationMetadataPdaFromDelegatedAccount, delegationRecordPdaFromDelegatedAccount,
} from "@magicblock-labs/ephemeral-rollups-sdk";
import { anchorDisc, Writer } from "./codec";
import { pda } from "./pda";
import { PROGRAM_ID } from "./program";
import { ER_VALIDATOR, MPL_CORE_ID, SLOT_HASHES, VRF_BASE_QUEUE, VRF_PROGRAM_ID } from "../magicblock/endpoints";

const w = (pubkey: PublicKey, isSigner = false): AccountMeta => ({ pubkey, isSigner, isWritable: true });
const r = (pubkey: PublicKey, isSigner = false): AccountMeta => ({ pubkey, isSigner, isWritable: false });

function ix(name: string, keys: AccountMeta[], args?: (wr: Writer) => void): TransactionInstruction {
  const wr = new Writer().bytes(anchorDisc("global", name));
  args?.(wr);
  return new TransactionInstruction({ programId: PROGRAM_ID, keys, data: wr.toBuffer() });
}

const SYS = SystemProgram.programId;

// ---------------------------------------------------------------- admin
export const initConfigIx = (admin: PublicKey, resolver: PublicKey, collection: PublicKey, challengeWindow: number) =>
  ix("init_config", [w(admin, true), w(pda.config()), r(SYS)], (a) => a.pubkey(resolver).pubkey(collection).i64(challengeWindow));

export const updateConfigIx = (admin: PublicKey, resolver: PublicKey, collection: PublicKey, challengeWindow: number) =>
  ix("update_config", [r(admin, true), w(pda.config())], (a) => a.pubkey(resolver).pubkey(collection).i64(challengeWindow));

export const createMarketIx = (
  admin: PublicKey, nextId: bigint, a: { category: number; title: string; criteriaUri: string; openTs: number; closeTs: number },
) => ix("create_market", [w(admin, true), w(pda.config()), w(pda.market(nextId)), r(SYS)],
  (x) => x.u8(a.category).string(a.title).string(a.criteriaUri).i64(a.openTs).i64(a.closeTs));

export const createTournamentIx = (
  admin: PublicKey, nextId: bigint, markets: PublicKey[],
  a: { name: string; format: number; privatePicks: boolean; startTs: number; endTs: number; entryFee: bigint; bonusPrize: bigint },
) => ix("create_tournament", [w(admin, true), w(pda.config()), w(pda.tournament(nextId)), r(SYS), ...markets.map((m) => r(m))],
  (x) => x.string(a.name).u8(a.format).bool(a.privatePicks).i64(a.startTs).i64(a.endTs).u64(a.entryFee).u64(a.bonusPrize));

export const createPrivateRoundIx = (admin: PublicKey, tournament: PublicKey, index: number) =>
  ix("create_private_round", [w(admin, true), r(pda.config()), r(tournament), w(pda.privateRound(tournament, index)), r(SYS)], (x) => x.u8(index));

export const createCardSetIx = (admin: PublicKey) => ix("create_card_set", [w(admin, true), r(pda.config()), w(pda.cardSet()), r(SYS)]);

export const addTemplatesIx = (admin: PublicKey, t: { rarity: number; category: number; name: string; uri: string }[]) =>
  ix("add_templates", [r(admin, true), r(pda.config()), w(pda.cardSet())],
    (x) => x.vec(t, (wr, v) => wr.u8(v.rarity).u8(v.category).string(v.name).string(v.uri)));

export const createPackIx = (admin: PublicKey, id: number, price: bigint, cards: number, weights: number[]) =>
  ix("create_pack", [w(admin, true), r(pda.config()), w(pda.pack(id)), r(SYS)], (x) => {
    x.u8(id).u64(price).u8(cards); weights.forEach((v) => x.u16(v));
  });

export const updatePackIx = (admin: PublicKey, id: number, active: boolean, price: bigint, cards: number, weights: number[]) =>
  ix("update_pack", [r(admin, true), r(pda.config()), w(pda.pack(id))], (x) => {
    x.bool(active).u64(price).u8(cards); weights.forEach((v) => x.u16(v));
  });

// ---------------------------------------------------------------- player / delegation
export const initPlayerIx = (owner: PublicKey, username: string) =>
  ix("init_player", [w(owner, true), w(pda.player(owner)), w(pda.collector(owner)), r(SYS)], (x) => x.string(username));

function delegationKeys(target: PublicKey): AccountMeta[] {
  return [
    w(delegateBufferPdaFromDelegatedAccountAndOwnerProgram(target, PROGRAM_ID)),
    w(delegationRecordPdaFromDelegatedAccount(target)),
    w(delegationMetadataPdaFromDelegatedAccount(target)),
    w(target),
  ];
}
const delegationTail = (validator: PublicKey): AccountMeta[] => [r(PROGRAM_ID), r(DELEGATION_PROGRAM_ID), r(SYS), r(validator)];

export const delegatePlayerIx = (owner: PublicKey, validator = ER_VALIDATOR) =>
  ix("delegate_player", [w(owner, true), ...delegationKeys(pda.player(owner)), ...delegationTail(validator)]);

export const delegateMarketIx = (admin: PublicKey, id: bigint, validator = ER_VALIDATOR) =>
  ix("delegate_market", [w(admin, true), r(pda.config()), ...delegationKeys(pda.market(id)), ...delegationTail(validator)], (x) => x.u64(id));

export const delegateTournamentIx = (admin: PublicKey, id: bigint, validator = ER_VALIDATOR) =>
  ix("delegate_tournament", [w(admin, true), r(pda.config()), ...delegationKeys(pda.tournament(id)), ...delegationTail(validator)], (x) => x.u64(id));

export const delegatePrivateRoundIx = (admin: PublicKey, tournament: PublicKey, index: number, validator = ER_VALIDATOR) =>
  ix("delegate_private_round", [w(admin, true), r(pda.config()), ...delegationKeys(pda.privateRound(tournament, index)), ...delegationTail(validator)],
    (x) => x.pubkey(tournament).u8(index));

const magic = (): AccountMeta[] => [r(MAGIC_PROGRAM_ID), w(MAGIC_CONTEXT_ID)];

export const endSessionIx = (owner: PublicKey) => ix("end_session", [w(owner, true), w(pda.player(owner)), ...magic()]);
export const checkpointIx = (payer: PublicKey, target: PublicKey) => ix("checkpoint", [w(payer, true), w(target), ...magic()]);
export const undelegateIx = (admin: PublicKey, target: PublicKey) => ix("undelegate", [w(admin, true), r(pda.config()), w(target), ...magic()]);

// ---------------------------------------------------------------- markets (ER)
export const buyPositionIx = (owner: PublicKey, market: PublicKey, side: number, amount: bigint) =>
  ix("buy_position", [r(owner, true), w(pda.player(owner)), w(market)], (x) => x.u8(side).u64(amount));
export const exitPositionIx = (owner: PublicKey, market: PublicKey) =>
  ix("exit_position", [r(owner, true), w(pda.player(owner)), w(market)]);
export const closeMarketIx = (market: PublicKey) => ix("close_market", [w(market)]);
export const proposeResolutionIx = (resolver: PublicKey, market: PublicKey, outcome: number, evidenceUri: string) =>
  ix("propose_resolution", [r(resolver, true), r(pda.config()), w(market)], (x) => x.u8(outcome).string(evidenceUri));
export const challengeResolutionIx = (admin: PublicKey, market: PublicKey) =>
  ix("challenge_resolution", [r(admin, true), r(pda.config()), w(market)]);
export const finalizeResolutionIx = (market: PublicKey) => ix("finalize_resolution", [w(market)]);
export const claimPayoutIx = (owner: PublicKey, market: PublicKey) =>
  ix("claim_payout", [r(owner, true), w(pda.player(owner)), r(market)]);
export const clearSlotIx = (owner: PublicKey, market: PublicKey) =>
  ix("clear_slot", [r(owner, true), w(pda.player(owner)), r(market)]);

// ---------------------------------------------------------------- tournaments (ER)
export const enterTournamentIx = (owner: PublicKey, tournament: PublicKey) =>
  ix("enter_tournament", [r(owner, true), w(pda.player(owner)), w(tournament)]);
/** Option<Account> in Anchor: pass the program id when absent. */
export const scoreEntryIx = (tournament: PublicKey, market: PublicKey, playerWallet: PublicKey, privateRound?: PublicKey) =>
  ix("score_entry", [w(tournament), r(market), r(pda.player(playerWallet)), r(privateRound ?? PROGRAM_ID)]);
export const claimPrizeIx = (owner: PublicKey, tournament: PublicKey) =>
  ix("claim_prize", [r(owner, true), w(pda.player(owner)), w(tournament)]);

// ---------------------------------------------------------------- private picks (ER)
export const commitPickIx = (owner: PublicKey, tournament: PublicKey, market: PublicKey, round: PublicKey, hash: Uint8Array) =>
  ix("commit_pick", [r(owner, true), r(tournament), r(market), w(round)], (x) => x.bytes(hash));
export const revealPickIx = (owner: PublicKey, market: PublicKey, round: PublicKey, choice: number, salt: Uint8Array) =>
  ix("reveal_pick", [r(owner, true), r(market), w(round)], (x) => x.u8(choice).bytes(salt));

// ---------------------------------------------------------------- packs (base + VRF)
export const prepareOpeningIx = (owner: PublicKey, packId: number, nonce: bigint) =>
  ix("prepare_opening", [w(owner, true), w(pda.collector(owner)), w(pda.pack(packId)), w(pda.opening(owner, nonce)), w(pda.treasury()), r(SYS)]);

export const requestPackRandomnessIx = (owner: PublicKey, packId: number, nonce: bigint, queue = VRF_BASE_QUEUE) =>
  ix("request_pack_randomness", [
    w(owner, true), w(pda.opening(owner, nonce)), r(pda.pack(packId)), r(pda.cardSet()), w(queue),
    r(pda.vrfIdentity()), r(VRF_PROGRAM_ID), r(SLOT_HASHES), r(SYS),
  ]);

export const mintCardIx = (owner: PublicKey, nonce: bigint, slot: number, collection: PublicKey, asset: PublicKey) =>
  ix("mint_card", [
    w(owner, true), w(pda.config()), w(pda.collector(owner)), w(pda.opening(owner, nonce)), r(pda.cardSet()),
    r(pda.authority()), w(collection), w(asset, true), w(pda.card(asset)), r(MPL_CORE_ID), r(SYS),
  ], (x) => x.u8(slot));

// ---------------------------------------------------------------- marketplace (base)
export const listCardIx = (seller: PublicKey, asset: PublicKey, collection: PublicKey, price: bigint) =>
  ix("list_card", [
    w(seller, true), r(pda.config()), w(asset), r(pda.card(asset)), r(collection), r(pda.authority()),
    w(pda.listing(asset)), r(MPL_CORE_ID), r(SYS),
  ], (x) => x.u64(price));

export const buyCardIx = (buyer: PublicKey, seller: PublicKey, asset: PublicKey, collection: PublicKey) =>
  ix("buy_card", [
    w(buyer, true), w(seller), r(pda.config()), w(asset), r(collection), r(pda.authority()),
    w(pda.listing(asset)), r(MPL_CORE_ID), r(SYS),
  ]);

export const cancelListingIx = (seller: PublicKey, asset: PublicKey, collection: PublicKey) =>
  ix("cancel_listing", [
    w(seller, true), r(pda.config()), w(asset), r(collection), r(pda.authority()), w(pda.listing(asset)), r(MPL_CORE_ID),
  ]);
