use anchor_lang::prelude::*;

use crate::constants::*;
use crate::errors::LootlyError;
use crate::math;
use crate::state::*;

#[derive(Accounts)]
pub struct EnterTournament<'info> {
    pub owner: Signer<'info>,
    #[account(mut, seeds = [PLAYER_SEED, owner.key().as_ref()], bump = player.bump, has_one = owner)]
    pub player: Box<Account<'info, Player>>,
    #[account(mut, seeds = [TOURNAMENT_SEED, tournament.load()?.id.to_le_bytes().as_ref()], bump = tournament.load()?.bump)]
    pub tournament: AccountLoader<'info, Tournament>,
}

pub fn enter_tournament(ctx: Context<EnterTournament>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let mut t = ctx.accounts.tournament.load_mut()?;
    let player = &mut ctx.accounts.player;
    require!(now < t.end_ts, LootlyError::TournamentClosed);
    let n = t.entry_count as usize;
    require!(n < MAX_ENTRIES, LootlyError::TournamentFull);
    require!(
        !t.entries[..n].iter().any(|e| e.player == player.owner),
        LootlyError::AlreadyEntered
    );
    require!(player.credits >= t.entry_fee, LootlyError::InsufficientCredits);
    player.credits -= t.entry_fee;
    player.tournaments_entered = player.tournaments_entered.saturating_add(1);
    t.prize_pool = t.prize_pool.checked_add(t.entry_fee).ok_or(LootlyError::Overflow)?;
    t.entries[n] = Entry { player: player.owner, points: 0, correct: 0, streak: 0, next_idx: 0, _pad: [0; 3] };
    t.entry_count += 1;
    Ok(())
}

#[derive(Accounts)]
pub struct ScoreEntry<'info> {
    #[account(mut, seeds = [TOURNAMENT_SEED, tournament.load()?.id.to_le_bytes().as_ref()], bump = tournament.load()?.bump)]
    pub tournament: AccountLoader<'info, Tournament>,
    #[account(seeds = [MARKET_SEED, market.id.to_le_bytes().as_ref()], bump = market.bump)]
    pub market: Box<Account<'info, Market>>,
    #[account(seeds = [PLAYER_SEED, player.owner.as_ref()], bump = player.bump)]
    pub player: Box<Account<'info, Player>>,
    /// Required (and only read) for private-pick tournaments.
    pub private_round: Option<AccountLoader<'info, PrivateRound>>,
}

/// Permissionless and deterministic: scores the *next* market (in tournament order) for
/// one entry. Ordered scoring means callers cannot reorder results to farm streak bonuses.
pub fn score_entry(ctx: Context<ScoreEntry>) -> Result<()> {
    let tkey = ctx.accounts.tournament.key();
    let mut t = ctx.accounts.tournament.load_mut()?;
    let market = &ctx.accounts.market;
    let player = &ctx.accounts.player;
    require!(market.status == market_status::FINALIZED, LootlyError::NotFinalized);
    let n = t.entry_count as usize;
    let ei = t.entries[..n]
        .iter()
        .position(|e| e.player == player.owner)
        .ok_or(LootlyError::NotEntered)?;
    let next = t.entries[ei].next_idx;
    require!(next < t.market_count, LootlyError::FullyScored);
    require_keys_eq!(t.markets[next as usize], market.key(), LootlyError::WrongMarket);

    let mut e = t.entries[ei];
    if market.outcome != side::VOID {
        let earned = if t.private_picks == 1 {
            let loader = ctx.accounts.private_round.as_ref().ok_or(LootlyError::MissingPrivateRound)?;
            let round = loader.load()?;
            require_keys_eq!(round.tournament, tkey, LootlyError::WrongMarket);
            require_keys_eq!(round.market, market.key(), LootlyError::WrongMarket);
            round.commits[..round.count as usize]
                .iter()
                .find(|c| c.player == player.owner)
                .filter(|c| c.revealed == market.outcome)
                .map(|_| PRIVATE_PICK_POINTS)
        } else {
            player
                .positions
                .iter()
                .find(|s| s.side != side::NONE && s.market == market.key())
                .filter(|s| s.side == market.outcome)
                .map(|s| math::correct_points(s.entry_bps))
        };
        let (p, c, s) = math::apply_score(e.points, e.correct, e.streak, earned);
        e.points = p;
        e.correct = c;
        e.streak = s;
    }
    e.next_idx += 1;
    t.entries[ei] = e;
    emit!(EntryScored { tournament: tkey, player: player.owner, market: market.key(), points: e.points });
    Ok(())
}

#[derive(Accounts)]
pub struct ClaimPrize<'info> {
    pub owner: Signer<'info>,
    #[account(mut, seeds = [PLAYER_SEED, owner.key().as_ref()], bump = player.bump, has_one = owner)]
    pub player: Box<Account<'info, Player>>,
    #[account(mut, seeds = [TOURNAMENT_SEED, tournament.load()?.id.to_le_bytes().as_ref()], bump = tournament.load()?.bump)]
    pub tournament: AccountLoader<'info, Tournament>,
}

pub fn claim_prize(ctx: Context<ClaimPrize>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let tkey = ctx.accounts.tournament.key();
    let mut t = ctx.accounts.tournament.load_mut()?;
    let player = &mut ctx.accounts.player;
    require!(now >= t.end_ts, LootlyError::TournamentNotEnded);
    let n = t.entry_count as usize;
    let mc = t.market_count;
    require!(t.entries[..n].iter().all(|e| e.next_idx == mc), LootlyError::ScoringIncomplete);
    let ei = t.entries[..n]
        .iter()
        .position(|e| e.player == player.owner)
        .ok_or(LootlyError::NotEntered)?;
    let rank = math::rank_of(&t.entries[..n], ei);
    require!(rank < PRIZE_SPLIT_BPS.len() && t.entries[ei].points > 0, LootlyError::NoPrize);
    require!(t.prize_claimed & (1 << rank) == 0, LootlyError::AlreadyClaimed);
    let amount = (t.prize_pool as u128 * PRIZE_SPLIT_BPS[rank] as u128 / BPS as u128) as u64;
    t.prize_claimed |= 1 << rank;
    player.credits = player.credits.checked_add(amount).ok_or(LootlyError::Overflow)?;
    emit!(PrizeClaimed { tournament: tkey, player: player.owner, rank: rank as u8, amount });
    Ok(())
}

#[event]
pub struct EntryScored {
    pub tournament: Pubkey,
    pub player: Pubkey,
    pub market: Pubkey,
    pub points: u32,
}

#[event]
pub struct PrizeClaimed {
    pub tournament: Pubkey,
    pub player: Pubkey,
    pub rank: u8,
    pub amount: u64,
}
