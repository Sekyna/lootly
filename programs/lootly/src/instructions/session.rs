//! Player onboarding plus MagicBlock delegation lifecycle.
//!
//! Delegation follows docs.magicblock.gg (ephemeral-rollups-sdk 0.18):
//! `#[delegate]` + `#[account(mut, del)]` generates `delegate_<field>(payer, seeds, cfg)`,
//! and `#[commit]` injects `magic_context` / `magic_program` for MagicIntentBundleBuilder.
//! The ER validator is passed as the first remaining account (DelegateConfig.validator).

use anchor_lang::prelude::*;
use ephemeral_rollups_sdk::anchor::{commit, delegate};
use ephemeral_rollups_sdk::cpi::DelegateConfig;
use ephemeral_rollups_sdk::ephem::{FoldableIntentBuilder, MagicIntentBundleBuilder};

use crate::constants::*;
use crate::errors::LootlyError;
use crate::state::*;

// ---------------------------------------------------------------------------
// init_player (base): creates the ER-bound Player and base-only Collector
// ---------------------------------------------------------------------------
#[derive(Accounts)]
pub struct InitPlayer<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(init, payer = owner, space = 8 + Player::INIT_SPACE, seeds = [PLAYER_SEED, owner.key().as_ref()], bump)]
    pub player: Box<Account<'info, Player>>,
    #[account(init, payer = owner, space = 8 + Collector::INIT_SPACE, seeds = [COLLECTOR_SEED, owner.key().as_ref()], bump)]
    pub collector: Account<'info, Collector>,
    pub system_program: Program<'info, System>,
}

pub fn init_player(ctx: Context<InitPlayer>, username: String) -> Result<()> {
    let p = &mut ctx.accounts.player;
    p.owner = ctx.accounts.owner.key();
    p.username = fixed::<USERNAME_LEN>(&username)?;
    p.credits = STARTING_CREDITS;
    p.bump = ctx.bumps.player;
    let c = &mut ctx.accounts.collector;
    c.owner = ctx.accounts.owner.key();
    c.openings = 0;
    c.minted = 0;
    c.bump = ctx.bumps.collector;
    Ok(())
}

fn validator(remaining: &[AccountInfo]) -> Option<Pubkey> {
    remaining.first().map(|a| a.key())
}

// ---------------------------------------------------------------------------
// Delegation (base layer)
// ---------------------------------------------------------------------------
#[delegate]
#[derive(Accounts)]
pub struct DelegatePlayer<'info> {
    pub payer: Signer<'info>,
    /// CHECK: verified against the payer's Player PDA in the handler.
    #[account(mut, del)]
    pub pda: AccountInfo<'info>,
}

pub fn delegate_player(ctx: Context<DelegatePlayer>) -> Result<()> {
    let owner = ctx.accounts.payer.key();
    let (expected, _) = Pubkey::find_program_address(&[PLAYER_SEED, owner.as_ref()], &crate::ID);
    require_keys_eq!(ctx.accounts.pda.key(), expected, LootlyError::BadAccountData);
    ctx.accounts.delegate_pda(
        &ctx.accounts.payer,
        &[PLAYER_SEED, owner.as_ref()],
        DelegateConfig { validator: validator(ctx.remaining_accounts), ..Default::default() },
    )?;
    Ok(())
}

#[delegate]
#[derive(Accounts)]
pub struct DelegateMarket<'info> {
    pub payer: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, constraint = config.admin == payer.key() @ LootlyError::NotAdmin)]
    pub config: Account<'info, Config>,
    /// CHECK: verified against the market PDA in the handler.
    #[account(mut, del)]
    pub pda: AccountInfo<'info>,
}

pub fn delegate_market(ctx: Context<DelegateMarket>, id: u64) -> Result<()> {
    let id_bytes = id.to_le_bytes();
    let (expected, _) = Pubkey::find_program_address(&[MARKET_SEED, &id_bytes], &crate::ID);
    require_keys_eq!(ctx.accounts.pda.key(), expected, LootlyError::BadAccountData);
    ctx.accounts.delegate_pda(
        &ctx.accounts.payer,
        &[MARKET_SEED, &id_bytes],
        DelegateConfig { validator: validator(ctx.remaining_accounts), ..Default::default() },
    )?;
    Ok(())
}

#[delegate]
#[derive(Accounts)]
pub struct DelegateTournament<'info> {
    pub payer: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, constraint = config.admin == payer.key() @ LootlyError::NotAdmin)]
    pub config: Account<'info, Config>,
    /// CHECK: verified against the tournament PDA in the handler.
    #[account(mut, del)]
    pub pda: AccountInfo<'info>,
}

pub fn delegate_tournament(ctx: Context<DelegateTournament>, id: u64) -> Result<()> {
    let id_bytes = id.to_le_bytes();
    let (expected, _) = Pubkey::find_program_address(&[TOURNAMENT_SEED, &id_bytes], &crate::ID);
    require_keys_eq!(ctx.accounts.pda.key(), expected, LootlyError::BadAccountData);
    ctx.accounts.delegate_pda(
        &ctx.accounts.payer,
        &[TOURNAMENT_SEED, &id_bytes],
        DelegateConfig { validator: validator(ctx.remaining_accounts), ..Default::default() },
    )?;
    Ok(())
}

#[delegate]
#[derive(Accounts)]
pub struct DelegatePrivateRound<'info> {
    pub payer: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, constraint = config.admin == payer.key() @ LootlyError::NotAdmin)]
    pub config: Account<'info, Config>,
    /// CHECK: verified against the private round PDA in the handler.
    #[account(mut, del)]
    pub pda: AccountInfo<'info>,
}

pub fn delegate_private_round(
    ctx: Context<DelegatePrivateRound>,
    tournament: Pubkey,
    index: u8,
) -> Result<()> {
    let idx = [index];
    let (expected, _) =
        Pubkey::find_program_address(&[PRIVATE_SEED, tournament.as_ref(), &idx], &crate::ID);
    require_keys_eq!(ctx.accounts.pda.key(), expected, LootlyError::BadAccountData);
    ctx.accounts.delegate_pda(
        &ctx.accounts.payer,
        &[PRIVATE_SEED, tournament.as_ref(), &idx],
        DelegateConfig { validator: validator(ctx.remaining_accounts), ..Default::default() },
    )?;
    Ok(())
}

// ---------------------------------------------------------------------------
// Commit / undelegate (sent to the ER)
// ---------------------------------------------------------------------------

/// Player ends their real-time session: state is committed and returned to Solana.
#[commit]
#[derive(Accounts)]
pub struct EndSession<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(mut, seeds = [PLAYER_SEED, payer.key().as_ref()], bump = player.bump)]
    pub player: Box<Account<'info, Player>>,
}

pub fn end_session(ctx: Context<EndSession>) -> Result<()> {
    ctx.accounts.player.exit(&crate::ID)?;
    MagicIntentBundleBuilder::new(
        ctx.accounts.payer.to_account_info(),
        ctx.accounts.magic_context.to_account_info(),
        ctx.accounts.magic_program.to_account_info(),
    )
    .commit_and_undelegate(&[ctx.accounts.player.to_account_info()])
    .build_and_invoke()?;
    Ok(())
}

/// Permissionless checkpoint: commit any LOOTLY ER account (market, tournament, round,
/// player) to Solana without undelegating. Used after finalize and on a timer.
#[commit]
#[derive(Accounts)]
pub struct Checkpoint<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// CHECK: must be owned by this program; commit only snapshots its current state.
    #[account(mut, owner = crate::ID)]
    pub target: AccountInfo<'info>,
}

pub fn checkpoint(ctx: Context<Checkpoint>) -> Result<()> {
    MagicIntentBundleBuilder::new(
        ctx.accounts.payer.to_account_info(),
        ctx.accounts.magic_context.to_account_info(),
        ctx.accounts.magic_program.to_account_info(),
    )
    .commit(&[ctx.accounts.target.to_account_info()])
    .build_and_invoke()?;
    Ok(())
}

/// Admin returns a market / tournament / round to Solana at the end of its lifecycle.
#[commit]
#[derive(Accounts)]
pub struct Undelegate<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, constraint = config.admin == payer.key() @ LootlyError::NotAdmin)]
    pub config: Account<'info, Config>,
    /// CHECK: must be owned by this program.
    #[account(mut, owner = crate::ID)]
    pub target: AccountInfo<'info>,
}

pub fn undelegate(ctx: Context<Undelegate>) -> Result<()> {
    MagicIntentBundleBuilder::new(
        ctx.accounts.payer.to_account_info(),
        ctx.accounts.magic_context.to_account_info(),
        ctx.accounts.magic_program.to_account_info(),
    )
    .commit_and_undelegate(&[ctx.accounts.target.to_account_info()])
    .build_and_invoke()?;
    Ok(())
}
