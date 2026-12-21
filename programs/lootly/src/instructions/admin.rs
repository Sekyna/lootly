use anchor_lang::prelude::*;
use anchor_lang::Discriminator;

use crate::constants::*;
use crate::errors::LootlyError;
use crate::state::*;

// ---------------------------------------------------------------------------
// init_config
// ---------------------------------------------------------------------------
#[derive(Accounts)]
pub struct InitConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [CONFIG_SEED], bump)]
    pub config: Account<'info, Config>,
    pub system_program: Program<'info, System>,
}

pub fn init_config(
    ctx: Context<InitConfig>,
    resolver: Pubkey,
    collection: Pubkey,
    challenge_window: i64,
) -> Result<()> {
    require!(challenge_window >= 0, LootlyError::BadMarketState);
    let c = &mut ctx.accounts.config;
    c.admin = ctx.accounts.admin.key();
    c.resolver = resolver;
    c.collection = collection;
    c.challenge_window = challenge_window;
    c.next_market_id = 0;
    c.next_tournament_id = 0;
    c.cards_minted = 0;
    c.bump = ctx.bumps.config;
    c.authority_bump = Pubkey::find_program_address(&[AUTHORITY_SEED], &crate::ID).1;
    c.treasury_bump = Pubkey::find_program_address(&[TREASURY_SEED], &crate::ID).1;
    Ok(())
}

#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    pub admin: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ LootlyError::NotAdmin)]
    pub config: Account<'info, Config>,
}

pub fn update_config(
    ctx: Context<UpdateConfig>,
    resolver: Pubkey,
    collection: Pubkey,
    challenge_window: i64,
) -> Result<()> {
    require!(challenge_window >= 0, LootlyError::BadMarketState);
    let c = &mut ctx.accounts.config;
    c.resolver = resolver;
    c.collection = collection;
    c.challenge_window = challenge_window;
    Ok(())
}

// ---------------------------------------------------------------------------
// create_market
// ---------------------------------------------------------------------------
#[derive(Accounts)]
pub struct CreateMarket<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ LootlyError::NotAdmin)]
    pub config: Account<'info, Config>,
    #[account(
        init,
        payer = admin,
        space = 8 + Market::INIT_SPACE,
        seeds = [MARKET_SEED, config.next_market_id.to_le_bytes().as_ref()],
        bump
    )]
    pub market: Account<'info, Market>,
    pub system_program: Program<'info, System>,
}

pub fn create_market(
    ctx: Context<CreateMarket>,
    category: u8,
    title: String,
    criteria_uri: String,
    open_ts: i64,
    close_ts: i64,
) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    require!(close_ts > now && close_ts > open_ts, LootlyError::MarketClosed);
    let config = &mut ctx.accounts.config;
    let m = &mut ctx.accounts.market;
    m.id = config.next_market_id;
    m.category = category;
    m.status = market_status::OPEN;
    m.outcome = side::NONE;
    m.title = fixed::<TITLE_LEN>(&title)?;
    m.criteria_uri = fixed::<URI_LEN>(&criteria_uri)?;
    m.open_ts = open_ts;
    m.close_ts = close_ts;
    m.challenge_window = config.challenge_window;
    m.bump = ctx.bumps.market;
    config.next_market_id = config.next_market_id.checked_add(1).ok_or(LootlyError::Overflow)?;
    emit!(MarketCreated { market: m.key(), id: m.id, close_ts });
    Ok(())
}

// ---------------------------------------------------------------------------
// create_tournament  (markets passed as remaining accounts, validated)
// ---------------------------------------------------------------------------
#[derive(Accounts)]
pub struct CreateTournament<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ LootlyError::NotAdmin)]
    pub config: Account<'info, Config>,
    #[account(
        init,
        payer = admin,
        space = 8 + core::mem::size_of::<Tournament>(),
        seeds = [TOURNAMENT_SEED, config.next_tournament_id.to_le_bytes().as_ref()],
        bump
    )]
    pub tournament: AccountLoader<'info, Tournament>,
    pub system_program: Program<'info, System>,
}

#[allow(clippy::too_many_arguments)]
pub fn create_tournament<'info>(
    ctx: Context<'info, CreateTournament<'info>>,
    name: String,
    format: u8,
    private_picks: bool,
    start_ts: i64,
    end_ts: i64,
    entry_fee: u64,
    bonus_prize: u64,
) -> Result<()> {
    require!(end_ts > start_ts, LootlyError::TournamentClosed);
    let n = ctx.remaining_accounts.len();
    require!(n > 0 && n <= MAX_TOURNAMENT_MARKETS, LootlyError::TooManyMarkets);
    let config = &mut ctx.accounts.config;
    let mut t = ctx.accounts.tournament.load_init()?;
    for (i, acc) in ctx.remaining_accounts.iter().enumerate() {
        verify_market(acc)?;
        t.markets[i] = acc.key();
    }
    t.id = config.next_tournament_id;
    t.name = fixed::<TOURNAMENT_NAME_LEN>(&name)?;
    t.format = format;
    t.private_picks = private_picks as u8;
    t.start_ts = start_ts;
    t.end_ts = end_ts;
    t.entry_fee = entry_fee;
    t.prize_pool = bonus_prize; // play credits only
    t.market_count = n as u8;
    t.entry_count = 0;
    t.prize_claimed = 0;
    t.bump = ctx.bumps.tournament;
    config.next_tournament_id =
        config.next_tournament_id.checked_add(1).ok_or(LootlyError::Overflow)?;
    Ok(())
}

/// A tournament may reference markets that are already delegated to the ER, where the
/// delegation program temporarily owns them (their data is unchanged). Accept either owner,
/// but require LOOTLY's Market discriminator and that the address is the market PDA for the
/// id stored in the account, so arbitrary accounts cannot be passed off as markets.
fn verify_market(acc: &AccountInfo) -> Result<()> {
    require!(
        *acc.owner == crate::ID || *acc.owner == DELEGATION_PROGRAM_ID,
        LootlyError::BadAccountData
    );
    let data = acc.try_borrow_data()?;
    require!(data.len() >= 16 && data[..8] == *Market::DISCRIMINATOR, LootlyError::BadAccountData);
    let id = u64::from_le_bytes(data[8..16].try_into().unwrap());
    let (expected, _) = Pubkey::find_program_address(&[MARKET_SEED, &id.to_le_bytes()], &crate::ID);
    require_keys_eq!(acc.key(), expected, LootlyError::BadAccountData);
    Ok(())
}

// ---------------------------------------------------------------------------
// create_private_round
// ---------------------------------------------------------------------------
#[derive(Accounts)]
#[instruction(index: u8)]
pub struct CreatePrivateRound<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ LootlyError::NotAdmin)]
    pub config: Account<'info, Config>,
    pub tournament: AccountLoader<'info, Tournament>,
    #[account(
        init,
        payer = admin,
        space = 8 + core::mem::size_of::<PrivateRound>(),
        seeds = [PRIVATE_SEED, tournament.key().as_ref(), &[index]],
        bump
    )]
    pub round: AccountLoader<'info, PrivateRound>,
    pub system_program: Program<'info, System>,
}

pub fn create_private_round(ctx: Context<CreatePrivateRound>, index: u8) -> Result<()> {
    let tkey = ctx.accounts.tournament.key();
    let t = ctx.accounts.tournament.load()?;
    require!(t.private_picks == 1, LootlyError::NotPrivate);
    require!(index < t.market_count, LootlyError::WrongMarket);
    let mut r = ctx.accounts.round.load_init()?;
    r.tournament = tkey;
    r.market = t.markets[index as usize];
    r.index = index;
    r.count = 0;
    r.bump = ctx.bumps.round;
    Ok(())
}

// ---------------------------------------------------------------------------
// Card set + packs
// ---------------------------------------------------------------------------
#[derive(Accounts)]
pub struct CreateCardSet<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ LootlyError::NotAdmin)]
    pub config: Account<'info, Config>,
    #[account(init, payer = admin, space = 8 + core::mem::size_of::<CardSet>(), seeds = [CARDSET_SEED], bump)]
    pub card_set: AccountLoader<'info, CardSet>,
    pub system_program: Program<'info, System>,
}

pub fn create_card_set(ctx: Context<CreateCardSet>) -> Result<()> {
    let mut set = ctx.accounts.card_set.load_init()?;
    set.count = 0;
    set.bump = ctx.bumps.card_set;
    Ok(())
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone)]
pub struct TemplateArgs {
    pub rarity: u8,
    pub category: u8,
    pub name: String,
    pub uri: String,
}

#[derive(Accounts)]
pub struct AddTemplates<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ LootlyError::NotAdmin)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [CARDSET_SEED], bump = card_set.load()?.bump)]
    pub card_set: AccountLoader<'info, CardSet>,
}

pub fn add_templates(ctx: Context<AddTemplates>, templates: Vec<TemplateArgs>) -> Result<()> {
    let mut set = ctx.accounts.card_set.load_mut()?;
    for t in templates {
        require!((set.count as usize) < MAX_TEMPLATES, LootlyError::CardSetFull);
        require!((t.rarity as usize) < RARITY_COUNT, LootlyError::BadPack);
        let i = set.count as usize;
        set.templates[i] = CardTemplate {
            rarity: t.rarity,
            category: t.category,
            name: fixed::<NAME_LEN>(&t.name)?,
            uri: fixed::<URI_LEN>(&t.uri)?,
        };
        set.count += 1;
    }
    Ok(())
}

fn validate_pack(cards: u8, weights: &[u16; RARITY_COUNT]) -> Result<()> {
    require!(cards >= 1 && cards as usize <= MAX_CARDS_PER_PACK, LootlyError::BadPack);
    let sum: u32 = weights.iter().map(|w| *w as u32).sum();
    require!(sum == BPS as u32, LootlyError::BadWeights);
    Ok(())
}

#[derive(Accounts)]
#[instruction(id: u8)]
pub struct CreatePack<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ LootlyError::NotAdmin)]
    pub config: Account<'info, Config>,
    #[account(init, payer = admin, space = 8 + PackConfig::INIT_SPACE, seeds = [PACK_SEED, &[id]], bump)]
    pub pack: Account<'info, PackConfig>,
    pub system_program: Program<'info, System>,
}

pub fn create_pack(
    ctx: Context<CreatePack>,
    id: u8,
    price_lamports: u64,
    cards_per_pack: u8,
    weights_bps: [u16; RARITY_COUNT],
) -> Result<()> {
    validate_pack(cards_per_pack, &weights_bps)?;
    let p = &mut ctx.accounts.pack;
    p.id = id;
    p.active = true;
    p.cards_per_pack = cards_per_pack;
    p.price_lamports = price_lamports;
    p.weights_bps = weights_bps;
    p.opened = 0;
    p.bump = ctx.bumps.pack;
    Ok(())
}

#[derive(Accounts)]
pub struct UpdatePack<'info> {
    pub admin: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump, has_one = admin @ LootlyError::NotAdmin)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [PACK_SEED, &[pack.id]], bump = pack.bump)]
    pub pack: Account<'info, PackConfig>,
}

pub fn update_pack(
    ctx: Context<UpdatePack>,
    active: bool,
    price_lamports: u64,
    cards_per_pack: u8,
    weights_bps: [u16; RARITY_COUNT],
) -> Result<()> {
    validate_pack(cards_per_pack, &weights_bps)?;
    let p = &mut ctx.accounts.pack;
    p.active = active;
    p.price_lamports = price_lamports;
    p.cards_per_pack = cards_per_pack;
    p.weights_bps = weights_bps;
    Ok(())
}

#[event]
pub struct MarketCreated {
    pub market: Pubkey,
    pub id: u64,
    pub close_ts: i64,
}
