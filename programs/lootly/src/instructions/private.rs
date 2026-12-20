//! Private picks: commit/reveal FALLBACK.
//!
//! This is NOT a MagicBlock Private Ephemeral Rollup. During the commit window only
//! `sha256(market || player || choice || salt)` is stored, so competitors cannot read the
//! choice. Participation itself is public, and the player must keep the 32-byte salt to
//! reveal. The upgrade path is delegating PrivateRound to the TEE validator and gating reads
//! with the MagicBlock permission program (see ARCHITECTURE.md §5).

use anchor_lang::prelude::*;
use anchor_lang::solana_program::hash::hashv;

use crate::constants::*;
use crate::errors::LootlyError;
use crate::state::*;

pub fn commitment(market: &Pubkey, player: &Pubkey, choice: u8, salt: &[u8; 32]) -> [u8; 32] {
    hashv(&[market.as_ref(), player.as_ref(), &[choice], salt]).to_bytes()
}

#[derive(Accounts)]
pub struct CommitPick<'info> {
    pub owner: Signer<'info>,
    #[account(seeds = [TOURNAMENT_SEED, tournament.id.to_le_bytes().as_ref()], bump = tournament.bump)]
    pub tournament: Box<Account<'info, Tournament>>,
    #[account(seeds = [MARKET_SEED, market.id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
    #[account(
        mut,
        seeds = [PRIVATE_SEED, tournament.key().as_ref(), &[round.index]],
        bump = round.bump,
        constraint = round.market == market.key() @ LootlyError::WrongMarket
    )]
    pub round: Box<Account<'info, PrivateRound>>,
}

pub fn commit_pick(ctx: Context<CommitPick>, hash: [u8; 32]) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let t = &ctx.accounts.tournament;
    let m = &ctx.accounts.market;
    let owner = ctx.accounts.owner.key();
    require!(t.private_picks, LootlyError::NotPrivate);
    require!(m.status == market_status::OPEN && now < m.close_ts, LootlyError::MarketClosed);
    require!(
        t.entries[..t.entry_count as usize].iter().any(|e| e.player == owner),
        LootlyError::NotEntered
    );
    let r = &mut ctx.accounts.round;
    let n = r.count as usize;
    require!(!r.commits[..n].iter().any(|c| c.player == owner), LootlyError::AlreadyCommitted);
    require!(n < MAX_COMMITS, LootlyError::RoundFull);
    r.commits[n] = Commit { player: owner, hash, revealed: 0 };
    r.count += 1;
    Ok(())
}

#[derive(Accounts)]
pub struct RevealPick<'info> {
    pub owner: Signer<'info>,
    #[account(seeds = [MARKET_SEED, market.id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
    #[account(
        mut,
        seeds = [PRIVATE_SEED, round.tournament.as_ref(), &[round.index]],
        bump = round.bump,
        constraint = round.market == market.key() @ LootlyError::WrongMarket
    )]
    pub round: Box<Account<'info, PrivateRound>>,
}

pub fn reveal_pick(ctx: Context<RevealPick>, choice: u8, salt: [u8; 32]) -> Result<()> {
    require!(choice == side::YES || choice == side::NO, LootlyError::InvalidSide);
    let now = Clock::get()?.unix_timestamp;
    let m = &ctx.accounts.market;
    require!(m.status != market_status::OPEN || now >= m.close_ts, LootlyError::RevealNotOpen);
    let owner = ctx.accounts.owner.key();
    let expected = commitment(&m.key(), &owner, choice, &salt);
    let r = &mut ctx.accounts.round;
    let n = r.count as usize;
    let c = r.commits[..n]
        .iter_mut()
        .find(|c| c.player == owner)
        .ok_or(LootlyError::NotEntered)?;
    require!(c.revealed == 0, LootlyError::AlreadyClaimed);
    require!(c.hash == expected, LootlyError::BadReveal);
    c.revealed = choice;
    Ok(())
}
