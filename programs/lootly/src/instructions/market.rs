//! Market participation and settlement. These instructions are layer-agnostic: they run
//! on the Ephemeral Rollup while Market/Player are delegated (the normal path) and on
//! Solana when they are not (localnet tests). Commits are separate (`checkpoint`).

use anchor_lang::prelude::*;

use crate::constants::*;
use crate::errors::LootlyError;
use crate::math;
use crate::state::*;

#[derive(Accounts)]
pub struct Trade<'info> {
    pub owner: Signer<'info>,
    #[account(mut, seeds = [PLAYER_SEED, owner.key().as_ref()], bump = player.bump, has_one = owner)]
    pub player: Box<Account<'info, Player>>,
    #[account(mut, seeds = [MARKET_SEED, market.id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
}

pub fn buy_position(ctx: Context<Trade>, side_in: u8, amount: u64) -> Result<()> {
    require!(side_in == side::YES || side_in == side::NO, LootlyError::InvalidSide);
    require!(amount >= MIN_STAKE, LootlyError::StakeTooSmall);
    let now = Clock::get()?.unix_timestamp;
    let market = &mut ctx.accounts.market;
    let player = &mut ctx.accounts.player;
    require!(market.status == market_status::OPEN, LootlyError::MarketNotOpen);
    require!(now >= market.open_ts, LootlyError::MarketNotOpen);
    require!(now < market.close_ts, LootlyError::MarketClosed);
    require!(player.credits >= amount, LootlyError::InsufficientCredits);

    let mkey = market.key();
    // Locate existing slot or a free one.
    let mut idx = None;
    for (i, s) in player.positions.iter().enumerate() {
        if s.side != side::NONE && s.market == mkey {
            require!(s.side == side_in, LootlyError::OppositeSide);
            require!(!s.claimed, LootlyError::AlreadyClaimed);
            idx = Some(i);
            break;
        }
    }
    let i = match idx {
        Some(i) => i,
        None => {
            let free = player
                .positions
                .iter()
                .position(|s| s.side == side::NONE)
                .ok_or(LootlyError::NoFreeSlot)?;
            if side_in == side::YES {
                market.yes_count = market.yes_count.checked_add(1).ok_or(LootlyError::Overflow)?;
            } else {
                market.no_count = market.no_count.checked_add(1).ok_or(LootlyError::Overflow)?;
            }
            player.positions[free] = PositionSlot {
                market: mkey,
                side: side_in,
                stake: 0,
                entry_bps: 0,
                claimed: false,
            };
            free
        }
    };

    // Lock the indicative probability *before* this trade moves the pool.
    let px = math::indicative_bps(market.yes_pool, market.no_pool, side_in);
    let slot = &mut player.positions[i];
    slot.entry_bps = math::blend_bps(slot.stake, slot.entry_bps, amount, px).ok_or(LootlyError::Overflow)?;
    slot.stake = slot.stake.checked_add(amount).ok_or(LootlyError::Overflow)?;

    if side_in == side::YES {
        market.yes_pool = market.yes_pool.checked_add(amount).ok_or(LootlyError::Overflow)?;
    } else {
        market.no_pool = market.no_pool.checked_add(amount).ok_or(LootlyError::Overflow)?;
    }
    market.volume = market.volume.checked_add(amount).ok_or(LootlyError::Overflow)?;
    player.credits -= amount;
    player.total_staked = player.total_staked.checked_add(amount).ok_or(LootlyError::Overflow)?;

    emit!(PositionChanged {
        market: mkey,
        player: player.owner,
        side: side_in,
        amount,
        entry_bps: px,
        yes_pool: market.yes_pool,
        no_pool: market.no_pool,
        exit: false,
    });
    Ok(())
}

pub fn exit_position(ctx: Context<Trade>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let market = &mut ctx.accounts.market;
    let player = &mut ctx.accounts.player;
    require!(market.status == market_status::OPEN, LootlyError::MarketNotOpen);
    require!(now < market.close_ts, LootlyError::MarketClosed);
    let mkey = market.key();
    let i = player
        .positions
        .iter()
        .position(|s| s.side != side::NONE && s.market == mkey)
        .ok_or(LootlyError::NoPosition)?;
    let slot = player.positions[i];
    if slot.side == side::YES {
        market.yes_pool = market.yes_pool.checked_sub(slot.stake).ok_or(LootlyError::Overflow)?;
        market.yes_count = market.yes_count.saturating_sub(1);
    } else {
        market.no_pool = market.no_pool.checked_sub(slot.stake).ok_or(LootlyError::Overflow)?;
        market.no_count = market.no_count.saturating_sub(1);
    }
    let refund = math::exit_refund(slot.stake);
    player.credits = player.credits.checked_add(refund).ok_or(LootlyError::Overflow)?;
    player.positions[i] = PositionSlot { market: Pubkey::default(), side: side::NONE, stake: 0, entry_bps: 0, claimed: false };
    emit!(PositionChanged {
        market: mkey,
        player: player.owner,
        side: slot.side,
        amount: slot.stake,
        entry_bps: slot.entry_bps,
        yes_pool: market.yes_pool,
        no_pool: market.no_pool,
        exit: true,
    });
    Ok(())
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------
#[derive(Accounts)]
pub struct CloseMarket<'info> {
    #[account(mut, seeds = [MARKET_SEED, market.id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
}

/// Permissionless and clock-gated, so any keeper (or crank) may call it.
pub fn close_market(ctx: Context<CloseMarket>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let m = &mut ctx.accounts.market;
    require!(m.status == market_status::OPEN, LootlyError::BadMarketState);
    require!(now >= m.close_ts, LootlyError::MarketStillOpen);
    m.status = market_status::CLOSED;
    Ok(())
}

#[derive(Accounts)]
pub struct Resolve<'info> {
    pub signer: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [MARKET_SEED, market.id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
}

pub fn propose_resolution(ctx: Context<Resolve>, outcome: u8, evidence_uri: String) -> Result<()> {
    require_keys_eq!(ctx.accounts.signer.key(), ctx.accounts.config.resolver, LootlyError::NotResolver);
    require!(
        outcome == side::YES || outcome == side::NO || outcome == side::VOID,
        LootlyError::InvalidOutcome
    );
    let now = Clock::get()?.unix_timestamp;
    let m = &mut ctx.accounts.market;
    if m.status == market_status::OPEN && now >= m.close_ts {
        m.status = market_status::CLOSED;
    }
    require!(m.status == market_status::CLOSED, LootlyError::BadMarketState);
    m.outcome = outcome;
    m.evidence_uri = fixed::<URI_LEN>(&evidence_uri)?;
    m.proposer = ctx.accounts.signer.key();
    m.proposed_at = now;
    m.status = market_status::PROPOSED;
    emit!(ResolutionProposed { market: m.key(), outcome, proposed_at: now });
    Ok(())
}

/// MVP dispute path: the admin can reject a proposal inside the challenge window, which
/// returns the market to Closed for a new proposal. Counted publicly in `challenges`.
pub fn challenge_resolution(ctx: Context<Resolve>) -> Result<()> {
    require_keys_eq!(ctx.accounts.signer.key(), ctx.accounts.config.admin, LootlyError::NotAdmin);
    let now = Clock::get()?.unix_timestamp;
    let m = &mut ctx.accounts.market;
    require!(m.status == market_status::PROPOSED, LootlyError::BadMarketState);
    require!(now < m.proposed_at + m.challenge_window, LootlyError::ChallengeWindowOver);
    m.status = market_status::CLOSED;
    m.outcome = side::NONE;
    m.challenges = m.challenges.saturating_add(1);
    Ok(())
}

/// Permissionless once the challenge window has elapsed. After this the outcome is final.
pub fn finalize_resolution(ctx: Context<CloseMarket>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let m = &mut ctx.accounts.market;
    require!(m.status == market_status::PROPOSED, LootlyError::BadMarketState);
    require!(now >= m.proposed_at + m.challenge_window, LootlyError::ChallengeWindowOpen);
    m.status = market_status::FINALIZED;
    m.finalized_at = now;
    emit!(ResolutionFinalized { market: m.key(), outcome: m.outcome, finalized_at: now });
    Ok(())
}

// ---------------------------------------------------------------------------
// Claims
// ---------------------------------------------------------------------------
#[derive(Accounts)]
pub struct Claim<'info> {
    pub owner: Signer<'info>,
    #[account(mut, seeds = [PLAYER_SEED, owner.key().as_ref()], bump = player.bump, has_one = owner)]
    pub player: Box<Account<'info, Player>>,
    #[account(seeds = [MARKET_SEED, market.id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
}

pub fn claim_payout(ctx: Context<Claim>) -> Result<()> {
    let market = &ctx.accounts.market;
    let player = &mut ctx.accounts.player;
    require!(market.status == market_status::FINALIZED, LootlyError::NotFinalized);
    let mkey = market.key();
    let i = player
        .positions
        .iter()
        .position(|s| s.side != side::NONE && s.market == mkey)
        .ok_or(LootlyError::NoPosition)?;
    require!(!player.positions[i].claimed, LootlyError::AlreadyClaimed);
    let slot = player.positions[i];
    let amount = math::payout(slot.stake, slot.side, market.outcome, market.yes_pool, market.no_pool)
        .ok_or(LootlyError::Overflow)?;
    player.positions[i].claimed = true; // set before crediting: no double claim
    player.credits = player.credits.checked_add(amount).ok_or(LootlyError::Overflow)?;
    if market.outcome != side::VOID {
        if slot.side == market.outcome {
            player.wins = player.wins.saturating_add(1);
            player.streak = player.streak.saturating_add(1);
            player.best_streak = player.best_streak.max(player.streak);
            player.total_won = player.total_won.checked_add(amount).ok_or(LootlyError::Overflow)?;
        } else {
            player.losses = player.losses.saturating_add(1);
            player.streak = 0;
        }
    }
    emit!(PayoutClaimed { market: mkey, player: player.owner, amount });
    Ok(())
}

/// Free a claimed slot so the player can join new markets.
pub fn clear_slot(ctx: Context<Claim>) -> Result<()> {
    let mkey = ctx.accounts.market.key();
    let player = &mut ctx.accounts.player;
    let i = player
        .positions
        .iter()
        .position(|s| s.side != side::NONE && s.market == mkey)
        .ok_or(LootlyError::NoPosition)?;
    require!(player.positions[i].claimed, LootlyError::NotFinalized);
    player.positions[i] = PositionSlot { market: Pubkey::default(), side: side::NONE, stake: 0, entry_bps: 0, claimed: false };
    Ok(())
}

#[event]
pub struct PositionChanged {
    pub market: Pubkey,
    pub player: Pubkey,
    pub side: u8,
    pub amount: u64,
    pub entry_bps: u16,
    pub yes_pool: u64,
    pub no_pool: u64,
    pub exit: bool,
}

#[event]
pub struct ResolutionProposed {
    pub market: Pubkey,
    pub outcome: u8,
    pub proposed_at: i64,
}

#[event]
pub struct ResolutionFinalized {
    pub market: Pubkey,
    pub outcome: u8,
    pub finalized_at: i64,
}

#[event]
pub struct PayoutClaimed {
    pub market: Pubkey,
    pub player: Pubkey,
    pub amount: u64,
}
