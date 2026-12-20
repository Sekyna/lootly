//! LOOTLY: Collect. Trade. Play. Win.
//!
//! One Anchor program covering markets, tournaments, private picks, VRF packs,
//! Metaplex Core collectibles and a P2P marketplace. Real-time state (Player, Market,
//! Tournament, PrivateRound) is delegated to a MagicBlock Ephemeral Rollup.
#![allow(unexpected_cfgs)]
#![allow(clippy::result_large_err)]

use anchor_lang::prelude::*;
use ephemeral_rollups_sdk::anchor::ephemeral;

pub mod constants;
pub mod errors;
pub mod instructions;
pub mod math;
pub mod mpl_core_cpi;
pub mod state;

pub use instructions::*;

declare_id!("CkPNt3bUfMkvTPwnDRE2r61RyELQs9ynxM6MwTeYQjCC");

#[ephemeral]
#[program]
pub mod lootly {
    use super::*;

    // ---------------- admin (base) ----------------
    pub fn init_config(ctx: Context<InitConfig>, resolver: Pubkey, collection: Pubkey, challenge_window: i64) -> Result<()> {
        admin::init_config(ctx, resolver, collection, challenge_window)
    }
    pub fn update_config(ctx: Context<UpdateConfig>, resolver: Pubkey, collection: Pubkey, challenge_window: i64) -> Result<()> {
        admin::update_config(ctx, resolver, collection, challenge_window)
    }
    pub fn create_market(ctx: Context<CreateMarket>, category: u8, title: String, criteria_uri: String, open_ts: i64, close_ts: i64) -> Result<()> {
        admin::create_market(ctx, category, title, criteria_uri, open_ts, close_ts)
    }
    #[allow(clippy::too_many_arguments)]
    pub fn create_tournament<'info>(
        ctx: Context<'_, '_, 'info, 'info, CreateTournament<'info>>,
        name: String,
        format: u8,
        private_picks: bool,
        start_ts: i64,
        end_ts: i64,
        entry_fee: u64,
        bonus_prize: u64,
    ) -> Result<()> {
        admin::create_tournament(ctx, name, format, private_picks, start_ts, end_ts, entry_fee, bonus_prize)
    }
    pub fn create_private_round(ctx: Context<CreatePrivateRound>, index: u8) -> Result<()> {
        admin::create_private_round(ctx, index)
    }
    pub fn create_card_set(ctx: Context<CreateCardSet>) -> Result<()> {
        admin::create_card_set(ctx)
    }
    pub fn add_templates(ctx: Context<AddTemplates>, templates: Vec<TemplateArgs>) -> Result<()> {
        admin::add_templates(ctx, templates)
    }
    pub fn create_pack(ctx: Context<CreatePack>, id: u8, price_lamports: u64, cards_per_pack: u8, weights_bps: [u16; 6]) -> Result<()> {
        admin::create_pack(ctx, id, price_lamports, cards_per_pack, weights_bps)
    }
    pub fn update_pack(ctx: Context<UpdatePack>, active: bool, price_lamports: u64, cards_per_pack: u8, weights_bps: [u16; 6]) -> Result<()> {
        admin::update_pack(ctx, active, price_lamports, cards_per_pack, weights_bps)
    }

    // ---------------- player + MagicBlock session ----------------
    pub fn init_player(ctx: Context<InitPlayer>, username: String) -> Result<()> {
        session::init_player(ctx, username)
    }
    pub fn delegate_player(ctx: Context<DelegatePlayer>) -> Result<()> {
        session::delegate_player(ctx)
    }
    pub fn delegate_market(ctx: Context<DelegateMarket>, id: u64) -> Result<()> {
        session::delegate_market(ctx, id)
    }
    pub fn delegate_tournament(ctx: Context<DelegateTournament>, id: u64) -> Result<()> {
        session::delegate_tournament(ctx, id)
    }
    pub fn delegate_private_round(ctx: Context<DelegatePrivateRound>, tournament: Pubkey, index: u8) -> Result<()> {
        session::delegate_private_round(ctx, tournament, index)
    }
    pub fn end_session(ctx: Context<EndSession>) -> Result<()> {
        session::end_session(ctx)
    }
    pub fn checkpoint(ctx: Context<Checkpoint>) -> Result<()> {
        session::checkpoint(ctx)
    }
    pub fn undelegate(ctx: Context<Undelegate>) -> Result<()> {
        session::undelegate(ctx)
    }

    // ---------------- markets (ER) ----------------
    pub fn buy_position(ctx: Context<Trade>, side: u8, amount: u64) -> Result<()> {
        market::buy_position(ctx, side, amount)
    }
    pub fn exit_position(ctx: Context<Trade>) -> Result<()> {
        market::exit_position(ctx)
    }
    pub fn close_market(ctx: Context<CloseMarket>) -> Result<()> {
        market::close_market(ctx)
    }
    pub fn propose_resolution(ctx: Context<Resolve>, outcome: u8, evidence_uri: String) -> Result<()> {
        market::propose_resolution(ctx, outcome, evidence_uri)
    }
    pub fn challenge_resolution(ctx: Context<Resolve>) -> Result<()> {
        market::challenge_resolution(ctx)
    }
    pub fn finalize_resolution(ctx: Context<CloseMarket>) -> Result<()> {
        market::finalize_resolution(ctx)
    }
    pub fn claim_payout(ctx: Context<Claim>) -> Result<()> {
        market::claim_payout(ctx)
    }
    pub fn clear_slot(ctx: Context<Claim>) -> Result<()> {
        market::clear_slot(ctx)
    }

    // ---------------- tournaments (ER) ----------------
    pub fn enter_tournament(ctx: Context<EnterTournament>) -> Result<()> {
        tournament::enter_tournament(ctx)
    }
    pub fn score_entry(ctx: Context<ScoreEntry>) -> Result<()> {
        tournament::score_entry(ctx)
    }
    pub fn claim_prize(ctx: Context<ClaimPrize>) -> Result<()> {
        tournament::claim_prize(ctx)
    }

    // ---------------- private picks (ER, commit-reveal) ----------------
    pub fn commit_pick(ctx: Context<CommitPick>, hash: [u8; 32]) -> Result<()> {
        private::commit_pick(ctx, hash)
    }
    pub fn reveal_pick(ctx: Context<RevealPick>, choice: u8, salt: [u8; 32]) -> Result<()> {
        private::reveal_pick(ctx, choice, salt)
    }

    // ---------------- packs (base + VRF) ----------------
    pub fn prepare_opening(ctx: Context<PrepareOpening>) -> Result<()> {
        pack::prepare_opening(ctx)
    }
    pub fn request_pack_randomness(ctx: Context<RequestPackRandomness>) -> Result<()> {
        pack::request_pack_randomness(ctx)
    }
    pub fn fulfill_pack(ctx: Context<FulfillPack>, randomness: [u8; 32]) -> Result<()> {
        pack::fulfill_pack(ctx, randomness)
    }
    pub fn mint_card(ctx: Context<MintCard>, slot: u8) -> Result<()> {
        pack::mint_card(ctx, slot)
    }

    // ---------------- marketplace (base) ----------------
    pub fn list_card(ctx: Context<ListCard>, price_lamports: u64) -> Result<()> {
        marketplace::list_card(ctx, price_lamports)
    }
    pub fn buy_card(ctx: Context<BuyCard>) -> Result<()> {
        marketplace::buy_card(ctx)
    }
    pub fn cancel_listing(ctx: Context<CancelListing>) -> Result<()> {
        marketplace::cancel_listing(ctx)
    }
}
