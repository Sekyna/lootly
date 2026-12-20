import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { Keypair, PublicKey } from "@solana/web3.js";
import { anchorDisc, Reader, Writer } from "../lootly/codec";
import * as A from "../lootly/accounts";
import * as I from "../lootly/instructions";
import { pda } from "../lootly/pda";
import { commitment } from "../lootly/commitment";

test("anchor discriminators = sha256(namespace:name)[0..8]", () => {
  const exp = createHash("sha256").update("global:buy_position").digest().subarray(0, 8);
  assert.deepEqual(Buffer.from(anchorDisc("global", "buy_position")), exp);
  assert.deepEqual(Buffer.from(A.ACCOUNT_DISC("Market")), createHash("sha256").update("account:Market").digest().subarray(0, 8));
});

test("borsh writer/reader round trip", () => {
  const k = Keypair.generate().publicKey;
  const buf = new Writer().u8(7).u16(513).u32(70000).u64(2n ** 63n + 5n).i64(-42).string("lootly").pubkey(k).bool(true).toBuffer();
  const r = new Reader(buf);
  assert.equal(r.u8(), 7); assert.equal(r.u16(), 513); assert.equal(r.u32(), 70000);
  assert.equal(r.u64(), 2n ** 63n + 5n); assert.equal(r.i64(), -42n); assert.equal(r.string(), "lootly");
  assert.ok(r.pubkey().equals(k)); assert.equal(r.bool(), true);
});

test("buy_position instruction layout", () => {
  const owner = Keypair.generate().publicKey, market = pda.market(3);
  const ix = I.buyPositionIx(owner, market, 1, 250n);
  assert.equal(ix.data.length, 8 + 1 + 8);
  assert.equal(ix.data[8], 1);
  assert.equal(ix.data.readBigUInt64LE(9), 250n);
  assert.deepEqual(ix.keys.map((k) => [k.isSigner, k.isWritable]), [[true, false], [false, true], [false, true]]);
  assert.ok(ix.keys[1].pubkey.equals(pda.player(owner)));
});

test("delegate_player follows #[delegate] injected account order", () => {
  const owner = Keypair.generate().publicKey;
  const ix = I.delegatePlayerIx(owner);
  assert.equal(ix.keys.length, 1 + 4 + 3 + 1); // payer, buffer/record/metadata/pda, owner/delegation/system, validator
  assert.ok(ix.keys[4].pubkey.equals(pda.player(owner)));
  assert.equal(ix.keys[8].pubkey.toBase58(), "MAS1Dt9qreoRMQ14YQuhg8UTZMMzDdKhmkZMECCzk57");
});

test("Market account decoder matches state.rs layout", () => {
  const w = new Writer().bytes(A.ACCOUNT_DISC("Market")).u64(9).u8(1).u8(0).u8(0)
    .bytes(Buffer.concat([Buffer.from("Title"), Buffer.alloc(75)])).bytes(Buffer.alloc(96))
    .i64(100).i64(200).u64(300).u64(100).u32(3).u32(2).u64(400).pubkey(PublicKey.default)
    .bytes(Buffer.alloc(96)).i64(0).i64(600).u8(0).i64(0).u8(254);
  const m = A.decodeMarket(w.toBuffer());
  assert.equal(m.id, 9n); assert.equal(m.title, "Title"); assert.equal(m.closeTs, 200);
  assert.equal(m.yesPool, 300n); assert.equal(m.noPool, 100n); assert.equal(m.challengeWindow, 600);
});

test("commitment hash = sha256(market||player||choice||salt)", () => {
  const m = Keypair.generate().publicKey, p = Keypair.generate().publicKey, salt = new Uint8Array(32).fill(9);
  const exp = createHash("sha256").update(Buffer.concat([m.toBuffer(), p.toBuffer(), Buffer.from([2]), Buffer.from(salt)])).digest();
  assert.deepEqual(Buffer.from(commitment(m, p, 2, salt)), exp);
});

test("Core AssetV1 decoder (owner + collection update authority)", () => {
  const owner = Keypair.generate().publicKey, col = Keypair.generate().publicKey;
  const d = new Writer().u8(1).pubkey(owner).u8(2).pubkey(col).string("Nova Vale #1").string("https://x/1").u8(0).toBuffer();
  const a = A.decodeCoreAsset(d);
  assert.ok(a.owner.equals(owner)); assert.ok(a.collection!.equals(col)); assert.equal(a.name, "Nova Vale #1");
});

test("Tournament decoder matches zero-copy repr(C) layout", () => {
  const p = Keypair.generate().publicKey, m = Keypair.generate().publicKey;
  const w = new Writer().bytes(A.ACCOUNT_DISC("Tournament")).u64(4).i64(100).i64(200).u64(25).u64(900)
    .bytes(Buffer.concat([Buffer.from("Quick Match"), Buffer.alloc(37)]));
  for (let i = 0; i < 8; i++) w.pubkey(i === 0 ? m : PublicKey.default);
  for (let i = 0; i < 64; i++) { w.pubkey(i === 0 ? p : PublicKey.default).u32(i === 0 ? 350 : 0).u16(1).u16(1).u8(1).bytes([0, 0, 0]); }
  w.u8(1).u8(1).u8(1).u8(1).u8(0).u8(255).bytes([0, 0]);
  const buf = w.toBuffer();
  assert.equal(buf.length, A.TOURNAMENT_SIZE);
  const t = A.decodeTournament(buf);
  assert.equal(t.name, "Quick Match"); assert.equal(t.privatePicks, true); assert.equal(t.endTs, 200);
  assert.equal(t.markets.length, 1); assert.ok(t.markets[0].equals(m));
  assert.equal(t.entries.length, 1); assert.ok(t.entries[0].player.equals(p)); assert.equal(t.entries[0].points, 350);
});
