// 1:1 mirror of programs/lootly/src/math.rs. Tested in tests/math.test.ts.
export const BPS = 10_000n;
export const YES = 1, NO = 2, VOID = 3;
export const EXIT_FEE_BPS = 200n;
export const BASE_POINTS = 100;
export const PRIVATE_PICK_POINTS = 500;
export const STREAK_BONUS = 50;
export const STREAK_EVERY = 3;
export const PRIZE_SPLIT_BPS = [5000, 3000, 2000];

export function indicativeBps(yes: bigint, no: bigint, side: number): number {
  const total = yes + no;
  if (total === 0n) return 5000;
  return Number(((side === YES ? yes : no) * BPS) / total);
}

export function blendBps(oldStake: bigint, oldBps: number, add: bigint, addBps: number): number {
  const total = oldStake + add;
  if (total === 0n) return addBps;
  return Number((oldStake * BigInt(oldBps) + add * BigInt(addBps)) / total);
}

export function payout(stake: bigint, side: number, outcome: number, yes: bigint, no: bigint): bigint {
  if (outcome === VOID) return stake;
  const winning = outcome === YES ? yes : no;
  if (winning === 0n) return stake;
  if (side !== outcome) return 0n;
  return (stake * (yes + no)) / winning;
}

/** Projected payout if `side` wins after adding `amount` (indicative, not guaranteed). */
export function projectedPayout(amount: bigint, side: number, yes: bigint, no: bigint): bigint {
  const y = side === YES ? yes + amount : yes;
  const n = side === NO ? no + amount : no;
  return payout(amount, side, side, y, n);
}

export function exitRefund(stake: bigint): bigint {
  return stake - (stake * EXIT_FEE_BPS) / BPS;
}

export function correctPoints(entryBps: number): number {
  const e = Math.min(entryBps, 10_000);
  return BASE_POINTS + Math.floor((10_000 - e) / 10);
}

export function applyScore(points: number, correct: number, streak: number, earned: number | null) {
  if (earned === null) return { points, correct, streak: 0 };
  const s = streak + 1;
  const bonus = s % STREAK_EVERY === 0 ? STREAK_BONUS : 0;
  return { points: points + earned + bonus, correct: correct + 1, streak: s };
}

export function drawRarity(r: Uint8Array, weights: number[]): number {
  const roll = (((r[0] | (r[1] << 8) | (r[2] << 16)) >>> 0) + r[3] * 2 ** 24) % 10_000;
  let acc = 0;
  for (let i = 0; i < weights.length; i++) { acc += weights[i]; if (roll < acc) return i; }
  return 0;
}

/** Same draw as fulfill_pack: lets the UI re-derive cards from published randomness. */
export function deriveDraws(randomness: Uint8Array, cards: number, weights: number[], templateRarities: number[]) {
  const out: { rarity: number; template: number }[] = [];
  for (let i = 0; i < cards; i++) {
    let rarity = drawRarity(randomness.slice(4 * i, 4 * i + 4), weights);
    while (rarity > 0 && !templateRarities.includes(rarity)) rarity--;
    const pool = templateRarities.map((r, j) => (r === rarity ? j : -1)).filter((j) => j >= 0);
    const pick = (randomness[20 + 2 * i] | (randomness[21 + 2 * i] << 8)) % pool.length;
    out.push({ rarity, template: pool[pick] });
  }
  return out;
}

export interface RankEntry { points: number; correct: number }
export function rankOf(entries: RankEntry[], idx: number): number {
  const me = entries[idx];
  return entries.filter((e, j) =>
    e.points > me.points ||
    (e.points === me.points && e.correct > me.correct) ||
    (e.points === me.points && e.correct === me.correct && j < idx)).length;
}
