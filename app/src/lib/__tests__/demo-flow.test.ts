// End-to-end lifecycle through DemoService with a controlled clock: the same rules the
// program enforces (lifecycle gates, double-claim protection, ordered scoring, prizes).
import { test } from "node:test";
import assert from "node:assert/strict";
import { DemoService } from "../data/demo";
import * as M from "../lootly/math";

let clock = Date.UTC(2026, 11, 20, 12) ;
const realNow = Date.now;
Date.now = () => clock;
const advance = (s: number) => { clock += s * 1000; };

test("market lifecycle: trade → close → propose → challenge window → finalize → claim once", async () => {
  const svc = new DemoService(null);
  await svc.initPlayer("tester");
  const markets = await svc.listMarkets();
  const finals = markets.find((m) => m.title.startsWith("Team Vortex"))!;
  assert.equal(finals.state, "live");

  await svc.buy(finals.key, M.YES, 100n);
  await assert.rejects(svc.buy(finals.key, M.NO, 10n), /other side/);
  await assert.rejects(svc.adminPropose(finals.key, M.YES, "https://e"), /closed/i, "cannot resolve while open");

  advance(21 * 60); // past close
  await assert.rejects(svc.buy(finals.key, M.YES, 10n), /closed/i);
  await svc.closeMarket(finals.key);
  await svc.adminPropose(finals.key, M.YES, "https://evidence.example/finals.json");
  await assert.rejects(svc.finalize(finals.key), /Challenge window/);
  await svc.adminChallenge(finals.key);
  await svc.adminPropose(finals.key, M.YES, "https://evidence.example/finals-v2.json");
  advance(61);
  await svc.finalize(finals.key);
  await assert.rejects(svc.adminPropose(finals.key, M.NO, "x"), /closed/i, "finalized outcome is immutable");

  const m = (await svc.getMarket(finals.key))!;
  assert.equal(m.state, "finalized");
  assert.equal(m.challenges, 1);
  const before = (await svc.getPlayer(null))!.credits;
  await svc.claim(finals.key);
  const after = (await svc.getPlayer(null))!.credits;
  assert.equal(after - before, M.payout(100n, M.YES, M.YES, m.yesPool, m.noPool));
  await assert.rejects(svc.claim(finals.key), /Already claimed/);
});

test("tournament: enter → ordered deterministic scoring → prize after end", async () => {
  const svc = new DemoService(null);
  svc.reset();
  await svc.initPlayer("champ");
  const t = (await svc.listTournaments()).find((x) => x.name.startsWith("Quick Match"))!;
  await svc.enterTournament(t.key);
  await assert.rejects(svc.enterTournament(t.key), /Already entered/);
  const [m1, m2] = t.markets;
  await svc.buy(m1, M.YES, 50n);
  const pos = (await svc.getPlayer(null))!.positions.find((p) => p.market === m1)!;

  advance(31 * 3600); // both markets closed, tournament ended
  for (const mk of [m1, m2]) {
    await svc.closeMarket(mk);
    await svc.adminPropose(mk, M.YES, "https://e");
  }
  advance(61);
  await assert.rejects(svc.claimPrize(t.key), /scored/);
  for (const mk of [m1, m2]) await svc.finalize(mk);

  const tv = (await svc.getTournament(t.key))!;
  for (const e of tv.entries) { await svc.scoreEntry(t.key, e.player); await svc.scoreEntry(t.key, e.player); }
  await assert.rejects(svc.scoreEntry(t.key, "guest"), /Fully scored/);
  const me = (await svc.getTournament(t.key))!.entries.find((e) => e.player === "guest")!;
  assert.equal(me.points, M.correctPoints(pos.entryBps), "one correct call, no position on market 2");
  assert.equal(me.correct, 1);

  const before = (await svc.getPlayer(null))!.credits;
  await svc.claimPrize(t.key);
  const after = (await svc.getPlayer(null))!.credits;
  assert.equal(after - before, (tv.prizePool * 5000n) / 10000n, "rank #1 takes 50%");
  await assert.rejects(svc.claimPrize(t.key), /Already claimed/);
});

test("blind picks: commitment hides choice until reveal, reveal must match", async () => {
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v),
  };
  const svc = new DemoService(null);
  svc.reset();
  await svc.initPlayer("blind");
  const t = (await svc.listTournaments()).find((x) => x.privatePicks)!;
  await svc.enterTournament(t.key);
  await svc.commitPick(t.key, 0, M.NO);
  const commits = await svc.getCommits(t.key, 0);
  assert.equal(commits.find((c) => c.player === "guest")!.revealed, 0, "choice not exposed");
  await assert.rejects(svc.revealPick(t.key, 0), /Reveal opens/);
  advance(6 * 86400);
  await svc.revealPick(t.key, 0);
  assert.equal((await svc.getCommits(t.key, 0)).find((c) => c.player === "guest")!.revealed, M.NO);
  Date.now = realNow;
});
