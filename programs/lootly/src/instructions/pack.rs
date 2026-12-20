//! VRF-powered pack opening + Metaplex Core minting.
//!
//! Flow (one transaction for steps 1+2, the oracle sends step 3, the user sends step 4):
//!   1. prepare_opening        – pays devnet price to treasury, creates PackOpening(nonce)
//!   2. request_pack_randomness – CPI to MagicBlock VRF (#[vrf]); callback = fulfill_pack
//!   3. fulfill_pack           – only the VRF program's scoped identity can sign
//!                               (#[vrf_callback]); writes draws once (status gate)
//!   4. mint_card(i)           – mints the drawn card as a Core asset owned by the opener
//! VRF usage follows docs.magicblock.gg VRF quickstart (ephemeral-rollups-sdk 0.18).

use anchor_lang::prelude::*;
use anchor_lang::system_program::{transfer, Transfer};
use anchor_lang::Discriminator;
use ephemeral_rollups_sdk::anchor::{vrf, vrf_callback};
use ephemeral_rollups_sdk::vrf::consts::program_identity_pubkey;
use ephemeral_rollups_sdk::vrf::instructions::{create_request_randomness_ix_const, RequestRandomnessParams};
use ephemeral_rollups_sdk::vrf::types::SerializableAccountMeta;

use crate::constants::*;
use crate::errors::LootlyError;
use crate::math;
use crate::mpl_core_cpi;
use crate::state::*;

const PROGRAM_IDENTITY: Pubkey = program_identity_pubkey(&crate::ID);

// ---------------------------------------------------------------------------
// 1. prepare_opening
// ---------------------------------------------------------------------------
#[derive(Accounts)]
pub struct PrepareOpening<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [COLLECTOR_SEED, owner.key().as_ref()], bump = collector.bump, has_one = owner)]
    pub collector: Account<'info, Collector>,
    #[account(mut, seeds = [PACK_SEED, &[pack.id]], bump = pack.bump)]
    pub pack: Account<'info, PackConfig>,
    #[account(
        init,
        payer = owner,
        space = 8 + PackOpening::INIT_SPACE,
        seeds = [OPENING_SEED, owner.key().as_ref(), collector.openings.to_le_bytes().as_ref()],
        bump
    )]
    pub opening: Account<'info, PackOpening>,
    /// CHECK: system-owned PDA that receives pack payments.
    #[account(mut, seeds = [TREASURY_SEED], bump)]
    pub treasury: AccountInfo<'info>,
    pub system_program: Program<'info, System>,
}

pub fn prepare_opening(ctx: Context<PrepareOpening>) -> Result<()> {
    let pack = &mut ctx.accounts.pack;
    require!(pack.active, LootlyError::PackInactive);
    if pack.price_lamports > 0 {
        transfer(
            CpiContext::new(
                ctx.accounts.system_program.key(),
                Transfer {
                    from: ctx.accounts.owner.to_account_info(),
                    to: ctx.accounts.treasury.to_account_info(),
                },
            ),
            pack.price_lamports,
        )?;
    }
    let collector = &mut ctx.accounts.collector;
    let o = &mut ctx.accounts.opening;
    o.owner = ctx.accounts.owner.key();
    o.nonce = collector.openings;
    o.pack_id = pack.id;
    o.status = 0; // set to REQUESTED by request_pack_randomness
    o.cards = pack.cards_per_pack;
    o.bump = ctx.bumps.opening;
    collector.openings = collector.openings.checked_add(1).ok_or(LootlyError::Overflow)?;
    pack.opened = pack.opened.checked_add(1).ok_or(LootlyError::Overflow)?;
    Ok(())
}

// ---------------------------------------------------------------------------
// 2. request_pack_randomness
// ---------------------------------------------------------------------------
#[vrf]
#[derive(Accounts)]
pub struct RequestPackRandomness<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(
        mut,
        seeds = [OPENING_SEED, payer.key().as_ref(), opening.nonce.to_le_bytes().as_ref()],
        bump = opening.bump,
        constraint = opening.owner == payer.key() @ LootlyError::BadAccountData
    )]
    pub opening: Account<'info, PackOpening>,
    #[account(seeds = [PACK_SEED, &[pack.id]], bump = pack.bump, constraint = pack.id == opening.pack_id @ LootlyError::BadPack)]
    pub pack: Account<'info, PackConfig>,
    #[account(seeds = [CARDSET_SEED], bump = card_set.load()?.bump)]
    pub card_set: AccountLoader<'info, CardSet>,
    /// CHECK: must be one of MagicBlock's published oracle queues.
    #[account(
        mut,
        constraint = oracle_queue.key() == ephemeral_rollups_sdk::vrf::consts::DEFAULT_QUEUE
            || oracle_queue.key() == ephemeral_rollups_sdk::vrf::consts::DEFAULT_TEST_QUEUE
            @ LootlyError::BadAccountData
    )]
    pub oracle_queue: AccountInfo<'info>,
}

pub fn request_pack_randomness(ctx: Context<RequestPackRandomness>) -> Result<()> {
    require!(ctx.accounts.opening.status == 0, LootlyError::NotRequested);
    let opening_key = ctx.accounts.opening.key();
    let params = RequestRandomnessParams {
        payer: ctx.accounts.payer.key(),
        oracle_queue: ctx.accounts.oracle_queue.key(),
        callback_program_id: crate::ID,
        callback_discriminator: crate::instruction::FulfillPack::DISCRIMINATOR.to_vec(),
        // Unique per opening -> unique request id.
        caller_seed: opening_key.to_bytes(),
        accounts_metas: Some(vec![
            SerializableAccountMeta { pubkey: opening_key, is_signer: false, is_writable: true },
            SerializableAccountMeta { pubkey: ctx.accounts.pack.key(), is_signer: false, is_writable: false },
            SerializableAccountMeta { pubkey: ctx.accounts.card_set.key(), is_signer: false, is_writable: false },
        ]),
        ..Default::default()
    };
    let ix = create_request_randomness_ix_const(params, PROGRAM_IDENTITY);
    ctx.accounts.invoke_signed_vrf(&ctx.accounts.payer.to_account_info(), &ix)?;

    let o = &mut ctx.accounts.opening;
    o.status = opening_status::REQUESTED;
    o.requested_slot = Clock::get()?.slot;
    emit!(PackRequested { opening: opening_key, owner: o.owner, nonce: o.nonce });
    Ok(())
}

// ---------------------------------------------------------------------------
// 3. fulfill_pack (VRF callback)
// ---------------------------------------------------------------------------
#[vrf_callback]
#[derive(Accounts)]
pub struct FulfillPack<'info> {
    #[account(mut)]
    pub opening: Account<'info, PackOpening>,
    pub pack: Account<'info, PackConfig>,
    pub card_set: AccountLoader<'info, CardSet>,
}

pub fn fulfill_pack(ctx: Context<FulfillPack>, randomness: [u8; 32]) -> Result<()> {
    let pack = &ctx.accounts.pack;
    let set_key = ctx.accounts.card_set.key();
    let set = ctx.accounts.card_set.load()?;
    let o = &mut ctx.accounts.opening;
    // Exactly-once fulfilment.
    require!(o.status == opening_status::REQUESTED, LootlyError::NotRequested);
    require!(pack.id == o.pack_id, LootlyError::BadPack);
    require_keys_eq!(
        set_key,
        Pubkey::find_program_address(&[CARDSET_SEED], &crate::ID).0,
        LootlyError::BadAccountData
    );

    let templates = &set.templates[..set.count as usize];
    require!(templates.iter().any(|t| t.rarity == 0), LootlyError::NoCommons);

    for i in 0..o.cards as usize {
        // bytes [4i..4i+4] pick rarity; bytes [20+2i..22+2i] pick the card within it.
        let rb: [u8; 4] = randomness[4 * i..4 * i + 4].try_into().unwrap();
        let mut rarity = math::draw_rarity(rb, &pack.weights_bps);
        // If a tier has no templates, fall back to the next lower tier.
        while rarity > 0 && !templates.iter().any(|t| t.rarity == rarity) {
            rarity -= 1;
        }
        let pool: Vec<usize> = templates
            .iter()
            .enumerate()
            .filter(|(_, t)| t.rarity == rarity)
            .map(|(j, _)| j)
            .collect();
        let pick = u16::from_le_bytes([randomness[20 + 2 * i], randomness[21 + 2 * i]]) as usize % pool.len();
        o.rarities[i] = rarity;
        o.templates[i] = pool[pick] as u8;
    }
    o.randomness = randomness;
    o.fulfilled_slot = Clock::get()?.slot;
    o.status = opening_status::FULFILLED;
    emit!(PackFulfilled { opening: o.key(), owner: o.owner, rarities: o.rarities, templates: o.templates });
    Ok(())
}

// ---------------------------------------------------------------------------
// 4. mint_card
// ---------------------------------------------------------------------------
#[derive(Accounts)]
#[instruction(slot: u8)]
pub struct MintCard<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(mut, seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [COLLECTOR_SEED, owner.key().as_ref()], bump = collector.bump, has_one = owner)]
    pub collector: Account<'info, Collector>,
    #[account(
        mut,
        seeds = [OPENING_SEED, owner.key().as_ref(), opening.nonce.to_le_bytes().as_ref()],
        bump = opening.bump,
        has_one = owner
    )]
    pub opening: Account<'info, PackOpening>,
    #[account(seeds = [CARDSET_SEED], bump = card_set.load()?.bump)]
    pub card_set: AccountLoader<'info, CardSet>,
    /// CHECK: PDA signer; update authority of the LOOTLY collection.
    #[account(seeds = [AUTHORITY_SEED], bump = config.authority_bump)]
    pub authority: AccountInfo<'info>,
    /// CHECK: the configured Core collection.
    #[account(mut, address = config.collection)]
    pub collection: AccountInfo<'info>,
    /// New asset keypair generated by the client; Core initialises it.
    #[account(mut)]
    pub asset: Signer<'info>,
    #[account(init, payer = owner, space = 8 + CardRecord::INIT_SPACE, seeds = [CARD_SEED, asset.key().as_ref()], bump)]
    pub card_record: Account<'info, CardRecord>,
    /// CHECK: Metaplex Core program.
    #[account(address = MPL_CORE_ID)]
    pub mpl_core: AccountInfo<'info>,
    pub system_program: Program<'info, System>,
}

pub fn mint_card(ctx: Context<MintCard>, slot: u8) -> Result<()> {
    let o = &mut ctx.accounts.opening;
    require!(o.status == opening_status::FULFILLED, LootlyError::NotFulfilled);
    require!(slot < o.cards, LootlyError::BadSlot);
    require!(o.minted_mask & (1 << slot) == 0, LootlyError::AlreadyMinted);
    o.minted_mask |= 1 << slot; // before CPI: no double mint even on re-entry

    let tpl = ctx.accounts.card_set.load()?.templates[o.templates[slot as usize] as usize];
    let config = &mut ctx.accounts.config;
    config.cards_minted = config.cards_minted.checked_add(1).ok_or(LootlyError::Overflow)?;
    let serial = config.cards_minted;
    let name = format!("{} #{}", trimmed(&tpl.name), serial);
    let uri = trimmed(&tpl.uri).to_string();

    let bump = [config.authority_bump];
    let seeds: &[&[u8]] = &[AUTHORITY_SEED, &bump];
    mpl_core_cpi::create_asset(
        &ctx.accounts.mpl_core,
        &ctx.accounts.asset.to_account_info(),
        &ctx.accounts.collection,
        &ctx.accounts.authority,
        &ctx.accounts.owner.to_account_info(),
        &ctx.accounts.owner.to_account_info(),
        &ctx.accounts.system_program.to_account_info(),
        &name,
        &uri,
        &[seeds],
    )?;

    let r = &mut ctx.accounts.card_record;
    r.asset = ctx.accounts.asset.key();
    r.minted_to = ctx.accounts.owner.key();
    r.opening = o.key();
    r.template = o.templates[slot as usize];
    r.rarity = o.rarities[slot as usize];
    r.serial = serial;
    r.minted_at = Clock::get()?.unix_timestamp;
    r.bump = ctx.bumps.card_record;
    ctx.accounts.collector.minted = ctx.accounts.collector.minted.saturating_add(1);
    emit!(CardMinted { asset: r.asset, owner: r.minted_to, rarity: r.rarity, serial });
    Ok(())
}

#[event]
pub struct PackRequested {
    pub opening: Pubkey,
    pub owner: Pubkey,
    pub nonce: u64,
}

#[event]
pub struct PackFulfilled {
    pub opening: Pubkey,
    pub owner: Pubkey,
    pub rarities: [u8; MAX_CARDS_PER_PACK],
    pub templates: [u8; MAX_CARDS_PER_PACK],
}

#[event]
pub struct CardMinted {
    pub asset: Pubkey,
    pub owner: Pubkey,
    pub rarity: u8,
    pub serial: u32,
}
