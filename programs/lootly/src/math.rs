//! Pure, deterministic economics. Mirrored 1:1 in `app/src/lib/lootly/math.ts`
//! (and tested there), so the UI shows exactly what the program will compute.

use crate::constants::*;
use crate::state::side;

/// Indicative probability (bps) of `side` given current pools. 50% when empty.
pub fn indicative_bps(yes_pool: u64, no_pool: u64, s: u8) -> u16 {
    let total = yes_pool as u128 + no_pool as u128;
    if total == 0 {
        return 5_000;
    }
    let mine = if s == side::YES { yes_pool } else { no_pool } as u128;
    ((mine * BPS as u128) / total) as u16
}

/// Stake-weighted average of two entry probabilities.
pub fn blend_bps(old_stake: u64, old_bps: u16, add_stake: u64, add_bps: u16) -> Option<u16> {
    let total = (old_stake as u128).checked_add(add_stake as u128)?;
    if total == 0 {
        return Some(add_bps);
    }
    let w = (old_stake as u128) * (old_bps as u128) + (add_stake as u128) * (add_bps as u128);
    Some((w / total) as u16)
}

/// Parimutuel payout. Void (or an empty winning pool) refunds the stake.
pub fn payout(stake: u64, my_side: u8, outcome: u8, yes_pool: u64, no_pool: u64) -> Option<u64> {
    if outcome == side::VOID {
        return Some(stake);
    }
    let winning = if outcome == side::YES { yes_pool } else { no_pool };
    if winning == 0 {
        return Some(stake);
    }
    if my_side != outcome {
        return Some(0);
    }
    let total = (yes_pool as u128).checked_add(no_pool as u128)?;
    let p = (stake as u128).checked_mul(total)? / winning as u128;
    u64::try_from(p).ok()
}

/// Exit refund after the burned exit fee.
pub fn exit_refund(stake: u64) -> u64 {
    let fee = (stake as u128 * EXIT_FEE_BPS as u128 / BPS as u128) as u64;
    stake - fee
}

/// Points for a correct public prediction: long shots score more (100..=1100).
pub fn correct_points(entry_bps: u16) -> u32 {
    let e = (entry_bps as u32).min(BPS as u32);
    BASE_POINTS + (BPS as u32 - e) / 10
}

/// Apply one scored result to (points, correct, streak). Returns new values.
pub fn apply_score(points: u32, correct: u16, streak: u16, earned: Option<u32>) -> (u32, u16, u16) {
    match earned {
        Some(p) => {
            let s = streak.saturating_add(1);
            let bonus = if s % STREAK_EVERY == 0 { STREAK_BONUS } else { 0 };
            (points.saturating_add(p).saturating_add(bonus), correct.saturating_add(1), s)
        }
        None => (points, correct, 0),
    }
}

/// Pick a rarity tier (0..6) from 4 random bytes and weights that sum to 10_000.
pub fn draw_rarity(r: [u8; 4], weights: &[u16; RARITY_COUNT]) -> u8 {
    let roll = (u32::from_le_bytes(r) % BPS as u32) as u16;
    let mut acc: u16 = 0;
    for (i, w) in weights.iter().enumerate() {
        acc = acc.saturating_add(*w);
        if roll < acc {
            return i as u8;
        }
    }
    0
}

/// Rank entries: points desc, correct desc, earlier entry wins ties.
pub fn rank_of(entries: &[crate::state::Entry], idx: usize) -> usize {
    let me = &entries[idx];
    entries
        .iter()
        .enumerate()
        .filter(|(j, e)| {
            e.points > me.points
                || (e.points == me.points && e.correct > me.correct)
                || (e.points == me.points && e.correct == me.correct && *j < idx)
        })
        .count()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn payout_parimutuel() {
        // 300 YES, 100 NO. YES wins: stake 30 gets 30 * 400 / 300 = 40.
        assert_eq!(payout(30, side::YES, side::YES, 300, 100), Some(40));
        assert_eq!(payout(30, side::NO, side::YES, 300, 100), Some(0));
        assert_eq!(payout(30, side::NO, side::VOID, 300, 100), Some(30));
        assert_eq!(payout(30, side::YES, side::NO, 300, 0), Some(30));
    }

    #[test]
    fn probability_and_points() {
        assert_eq!(indicative_bps(0, 0, side::YES), 5_000);
        assert_eq!(indicative_bps(300, 100, side::YES), 7_500);
        assert_eq!(correct_points(7_500), 350);
        assert_eq!(correct_points(2_500), 850);
        assert_eq!(exit_refund(100), 98);
        assert_eq!(blend_bps(100, 5_000, 100, 7_000), Some(6_000));
    }

    #[test]
    fn streak_bonus_every_third() {
        let (p, c, s) = apply_score(0, 0, 2, Some(100));
        assert_eq!((p, c, s), (150, 1, 3));
        assert_eq!(apply_score(10, 1, 2, None), (10, 1, 0));
    }

    #[test]
    fn rarity_draw_bounds() {
        let w = [6_000, 2_500, 1_000, 400, 90, 10];
        assert_eq!(draw_rarity(0u32.to_le_bytes(), &w), 0);
        assert_eq!(draw_rarity(9_999u32.to_le_bytes(), &w), 5);
        assert_eq!(draw_rarity(6_000u32.to_le_bytes(), &w), 1);
    }
}
