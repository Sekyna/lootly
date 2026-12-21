use anchor_lang::prelude::*;

// ---- PDA seeds -------------------------------------------------------------
pub const CONFIG_SEED: &[u8] = b"config";
pub const PLAYER_SEED: &[u8] = b"player";
pub const MARKET_SEED: &[u8] = b"market";
pub const TOURNAMENT_SEED: &[u8] = b"tournament";
pub const PRIVATE_SEED: &[u8] = b"private";
pub const COLLECTOR_SEED: &[u8] = b"collector";
pub const CARDSET_SEED: &[u8] = b"cardset";
pub const PACK_SEED: &[u8] = b"pack";
pub const OPENING_SEED: &[u8] = b"opening";
pub const CARD_SEED: &[u8] = b"card";
pub const LISTING_SEED: &[u8] = b"listing";
pub const AUTHORITY_SEED: &[u8] = b"authority";
pub const TREASURY_SEED: &[u8] = b"treasury";

// ---- Limits ----------------------------------------------------------------
pub const MAX_POSITIONS: usize = 16;
pub const MAX_TOURNAMENT_MARKETS: usize = 8;
pub const MAX_ENTRIES: usize = 64;
pub const MAX_COMMITS: usize = 64;
pub const MAX_TEMPLATES: usize = 48;
pub const MAX_CARDS_PER_PACK: usize = 5;
pub const RARITY_COUNT: usize = 6;

pub const TITLE_LEN: usize = 80;
pub const URI_LEN: usize = 96;
pub const NAME_LEN: usize = 32;
pub const TOURNAMENT_NAME_LEN: usize = 48;
pub const USERNAME_LEN: usize = 16;

// ---- Economy (play credits, never redeemable) -------------------------------
pub const STARTING_CREDITS: u64 = 1_000;
pub const MIN_STAKE: u64 = 1;
pub const EXIT_FEE_BPS: u64 = 200; // 2%, burned
pub const BPS: u64 = 10_000;

// ---- Scoring ---------------------------------------------------------------
pub const BASE_POINTS: u32 = 100;
pub const PRIVATE_PICK_POINTS: u32 = 500;
pub const STREAK_BONUS: u32 = 50;
pub const STREAK_EVERY: u16 = 3;
pub const PRIZE_SPLIT_BPS: [u64; 3] = [5_000, 3_000, 2_000];

// ---- External programs -----------------------------------------------------
/// Metaplex Core (same id on devnet and mainnet).
pub const MPL_CORE_ID: Pubkey = pubkey!("CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d");
/// MagicBlock delegation program: owns LOOTLY accounts while they live on the ER.
pub const DELEGATION_PROGRAM_ID: Pubkey = pubkey!("DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh");
