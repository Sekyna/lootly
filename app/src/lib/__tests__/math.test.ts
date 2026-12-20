// Mirrors programs/lootly/src/math.rs unit tests so both sides stay in lockstep.
import { test } from "node:test";
import assert from "node:assert/strict";
import * as M from "../lootly/math";

test("parimutuel payout", () => {
  assert.equal(M.payout(30n, M.YES, M.YES, 300n, 100n), 40n);
  assert.equal(M.payout(30n, M.NO, M.YES, 300n, 100n), 0n);
  assert.equal(M.payout(30n, M.NO, M.VOID, 300n, 100n), 30n);
  assert.equal(M.payout(30n, M.YES, M.NO, 300n, 0n), 30n, "empty winning pool refunds");
});

test("probability, points, exit fee, blending", () => {
  assert.equal(M.indicativeBps(0n, 0n, M.YES), 5000);
  assert.equal(M.indicativeBps(300n, 100n, M.YES), 7500);
  assert.equal(M.correctPoints(7500), 350);
  assert.equal(M.correctPoints(2500), 850);
  assert.equal(M.exitRefund(100n), 98n);
  assert.equal(M.blendBps(100n, 5000, 100n, 7000), 6000);
});

test("streak bonus every third correct, reset on miss", () => {
  assert.deepEqual(M.applyScore(0, 0, 2, 100), { points: 150, correct: 1, streak: 3 });
  assert.deepEqual(M.applyScore(10, 1, 2, null), { points: 10, correct: 1, streak: 0 });
});

test("rarity draw boundaries", () => {
  const w = [6000, 2500, 1000, 400, 90, 10];
  const le = (n: number) => new Uint8Array([n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255]);
  assert.equal(M.drawRarity(le(0), w), 0);
  assert.equal(M.drawRarity(le(9999), w), 5);
  assert.equal(M.drawRarity(le(6000), w), 1);
  assert.equal(M.drawRarity(le(0xffffffff), w), M.drawRarity(le(0xffffffff % 10000), w));
});

test("deriveDraws is deterministic and falls back to lower tiers", () => {
  const rnd = new Uint8Array(32).map((_, i) => (i * 37 + 11) & 255);
  const rarities = [0, 0, 1, 2];
  const a = M.deriveDraws(rnd, 5, [0, 0, 0, 0, 0, 10000], rarities);
  assert.deepEqual(a, M.deriveDraws(rnd, 5, [0, 0, 0, 0, 0, 10000], rarities));
  for (const d of a) assert.equal(d.rarity, 2, "mythic falls back to highest existing tier");
});

test("ranking ties broken by correct then entry order", () => {
  const e = [{ points: 100, correct: 1 }, { points: 100, correct: 2 }, { points: 50, correct: 5 }, { points: 100, correct: 2 }];
  assert.equal(M.rankOf(e, 1), 0);
  assert.equal(M.rankOf(e, 3), 1);
  assert.equal(M.rankOf(e, 0), 2);
  assert.equal(M.rankOf(e, 2), 3);
});
