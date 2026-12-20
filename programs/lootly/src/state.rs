use anchor_lang::prelude::*;

use crate::constants::*;

// ============================================================================
// Base-layer only
// ============================================================================

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub resolver: Pubkey,
    /// Metaplex Core collection whose update authority is the `authority` PDA.
    pub collection: Pubkey,
    pub challenge_window: i64,
    pub next_market_id: u64,
    pub next_tournament_id: u64,
    pub cards_minted: u32,
    pub bump: u8,
    pub authority_bump: u8,
    pub treasury_bump: u8,
}

// Zero-copy accounts (CardSet, Tournament, PrivateRound) are read in place instead of being
// copied onto the 4 KB SBF stack. Layouts are #[repr(C)] with explicit padding and no bools,
// mirrored byte-for-byte by app/src/lib/lootly/accounts.ts.
#[zero_copy]
pub struct CardTemplate {
    pub rarity: u8,
    pub category: u8,
    pub name: [u8; NAME_LEN],
    pub uri: [u8; URI_LEN],
}

#[account(zero_copy)]
pub struct CardSet {
    pub count: u8,
    pub bump: u8,
    pub templates: [CardTemplate; MAX_TEMPLATES],
}

#[account]
#[derive(InitSpace)]
pub struct PackConfig {
    pub id: u8,
    pub active: bool,
    pub cards_per_pack: u8,
    pub price_lamports: u64,
    /// Common, Uncommon, Rare, Epic, Legendary, Mythic; must sum to 10_000.
    pub weights_bps: [u16; RARITY_COUNT],
    pub opened: u64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Collector {
    pub owner: Pubkey,
    pub openings: u64,
    pub minted: u32,
    pub bump: u8,
}

pub mod opening_status {
    pub const REQUESTED: u8 = 1;
    pub const FULFILLED: u8 = 2;
}

#[account]
#[derive(InitSpace)]
pub struct PackOpening {
    pub owner: Pubkey,
    pub nonce: u64,
    pub pack_id: u8,
    pub status: u8,
    pub cards: u8,
    pub requested_slot: u64,
    pub fulfilled_slot: u64,
    /// Raw 32-byte VRF output, published for audit.
    pub randomness: [u8; 32],
    pub rarities: [u8; MAX_CARDS_PER_PACK],
    pub templates: [u8; MAX_CARDS_PER_PACK],
    /// Bit i set once card i has been minted.
    pub minted_mask: u8,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct CardRecord {
    pub asset: Pubkey,
    pub minted_to: Pubkey,
    pub opening: Pubkey,
    pub template: u8,
    pub rarity: u8,
    pub serial: u32,
    pub minted_at: i64,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Listing {
    pub asset: Pubkey,
    pub seller: Pubkey,
    pub price_lamports: u64,
    pub created_at: i64,
    pub bump: u8,
}

// ============================================================================
// Delegated to the Ephemeral Rollup during play
// ============================================================================

pub mod side {
    pub const NONE: u8 = 0;
    pub const YES: u8 = 1;
    pub const NO: u8 = 2;
    pub const VOID: u8 = 3;
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, InitSpace)]
pub struct PositionSlot {
    pub market: Pubkey,
    pub side: u8,
    pub stake: u64,
    /// Stake-weighted indicative probability of the chosen side at entry (bps).
    pub entry_bps: u16,
    pub claimed: bool,
}

#[account]
#[derive(InitSpace)]
pub struct Player {
    pub owner: Pubkey,
    pub username: [u8; USERNAME_LEN],
    pub credits: u64,
    pub positions: [PositionSlot; MAX_POSITIONS],
    pub wins: u32,
    pub losses: u32,
    pub streak: u16,
    pub best_streak: u16,
    pub total_staked: u64,
    pub total_won: u64,
    pub tournaments_entered: u16,
    pub bump: u8,
}

pub mod market_status {
    pub const OPEN: u8 = 0;
    pub const CLOSED: u8 = 1;
    pub const PROPOSED: u8 = 2;
    pub const FINALIZED: u8 = 3;
}

#[account]
#[derive(InitSpace)]
pub struct Market {
    pub id: u64,
    pub category: u8,
    pub status: u8,
    pub outcome: u8,
    pub title: [u8; TITLE_LEN],
    /// JSON with description, resolution criteria and resolution source.
    pub criteria_uri: [u8; URI_LEN],
    pub open_ts: i64,
    pub close_ts: i64,
    pub yes_pool: u64,
    pub no_pool: u64,
    pub yes_count: u32,
    pub no_count: u32,
    pub volume: u64,
    // --- resolution record (immutable after finalize) ---
    pub proposer: Pubkey,
    pub evidence_uri: [u8; URI_LEN],
    pub proposed_at: i64,
    pub challenge_window: i64,
    pub challenges: u8,
    pub finalized_at: i64,
    pub bump: u8,
}

#[zero_copy]
pub struct Entry {
    pub player: Pubkey, // wallet
    pub points: u32,
    pub correct: u16,
    pub streak: u16,
    /// Index of the next tournament market to score (scoring is strictly in order).
    pub next_idx: u8,
    pub _pad: [u8; 3],
}

pub mod tournament_format {
    pub const QUICK_MATCH: u8 = 0;
    pub const DAILY_CIRCUIT: u8 = 1;
    pub const WEEKLY_CHAMPIONSHIP: u8 = 2;
    pub const SPECIAL_EVENT: u8 = 3;
}

#[account(zero_copy)]
pub struct Tournament {
    pub id: u64,
    pub start_ts: i64,
    pub end_ts: i64,
    pub entry_fee: u64,
    pub prize_pool: u64,
    pub name: [u8; TOURNAMENT_NAME_LEN],
    pub markets: [Pubkey; MAX_TOURNAMENT_MARKETS],
    pub entries: [Entry; MAX_ENTRIES],
    pub format: u8,
    /// 1 = blind picks (commit-reveal), 0 = public positions.
    pub private_picks: u8,
    pub market_count: u8,
    pub entry_count: u8,
    /// Bit i set once rank i's prize is claimed.
    pub prize_claimed: u8,
    pub bump: u8,
    pub _pad: [u8; 2],
}

#[zero_copy]
pub struct Commit {
    pub player: Pubkey,
    pub hash: [u8; 32],
    /// 0 = not revealed, 1 = YES, 2 = NO.
    pub revealed: u8,
}

#[account(zero_copy)]
pub struct PrivateRound {
    pub tournament: Pubkey,
    pub market: Pubkey,
    pub index: u8,
    pub count: u8,
    pub bump: u8,
    pub commits: [Commit; MAX_COMMITS],
}

// ============================================================================
// Helpers
// ============================================================================

pub fn fixed<const N: usize>(s: &str) -> Result<[u8; N]> {
    let b = s.as_bytes();
    require!(b.len() <= N, crate::errors::LootlyError::StringTooLong);
    let mut out = [0u8; N];
    out[..b.len()].copy_from_slice(b);
    Ok(out)
}

pub fn trimmed(bytes: &[u8]) -> &str {
    let end = bytes.iter().position(|b| *b == 0).unwrap_or(bytes.len());
    core::str::from_utf8(&bytes[..end]).unwrap_or("")
}

// Compile-time layout checks (sizes the TS decoders assume).
const _: () = assert!(core::mem::size_of::<CardTemplate>() == 130);
const _: () = assert!(core::mem::size_of::<CardSet>() == 2 + 130 * MAX_TEMPLATES);
const _: () = assert!(core::mem::size_of::<Entry>() == 44);
const _: () = assert!(core::mem::size_of::<Tournament>() == 3168);
const _: () = assert!(core::mem::size_of::<Commit>() == 65);
const _: () = assert!(core::mem::size_of::<PrivateRound>() == 67 + 65 * MAX_COMMITS);
