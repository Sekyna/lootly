//! Escrowed P2P listings for LOOTLY Core assets. Prices are in devnet lamports.

use anchor_lang::prelude::*;
use anchor_lang::system_program::{transfer, Transfer};

use crate::constants::*;
use crate::errors::LootlyError;
use crate::mpl_core_cpi;
use crate::state::*;

#[derive(Accounts)]
pub struct ListCard<'info> {
    #[account(mut)]
    pub seller: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    /// CHECK: Core asset; ownership checked by reading its data and by Core itself.
    #[account(mut)]
    pub asset: AccountInfo<'info>,
    /// Only LOOTLY-minted cards can be listed.
    #[account(seeds = [CARD_SEED, asset.key().as_ref()], bump = card_record.bump)]
    pub card_record: Account<'info, CardRecord>,
    /// CHECK: the configured collection.
    #[account(address = config.collection)]
    pub collection: AccountInfo<'info>,
    /// CHECK: escrow owner PDA.
    #[account(seeds = [AUTHORITY_SEED], bump = config.authority_bump)]
    pub authority: AccountInfo<'info>,
    #[account(init, payer = seller, space = 8 + Listing::INIT_SPACE, seeds = [LISTING_SEED, asset.key().as_ref()], bump)]
    pub listing: Account<'info, Listing>,
    /// CHECK: Metaplex Core program.
    #[account(address = MPL_CORE_ID)]
    pub mpl_core: AccountInfo<'info>,
    pub system_program: Program<'info, System>,
}

pub fn list_card(ctx: Context<ListCard>, price_lamports: u64) -> Result<()> {
    require!(price_lamports > 0, LootlyError::BadPrice);
    let seller = ctx.accounts.seller.key();
    require_keys_eq!(mpl_core_cpi::asset_owner(&ctx.accounts.asset)?, seller, LootlyError::WrongAssetOwner);
    mpl_core_cpi::transfer_asset(
        &ctx.accounts.mpl_core,
        &ctx.accounts.asset,
        &ctx.accounts.collection,
        &ctx.accounts.seller.to_account_info(),
        &ctx.accounts.seller.to_account_info(),
        &ctx.accounts.authority,
        &[],
    )?;
    let l = &mut ctx.accounts.listing;
    l.asset = ctx.accounts.asset.key();
    l.seller = seller;
    l.price_lamports = price_lamports;
    l.created_at = Clock::get()?.unix_timestamp;
    l.bump = ctx.bumps.listing;
    emit!(Listed { asset: l.asset, seller, price_lamports });
    Ok(())
}

#[derive(Accounts)]
pub struct BuyCard<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,
    /// CHECK: receives payment; must match listing.seller.
    #[account(mut, address = listing.seller)]
    pub seller: AccountInfo<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    /// CHECK: Core asset in escrow.
    #[account(mut, address = listing.asset)]
    pub asset: AccountInfo<'info>,
    /// CHECK: the configured collection.
    #[account(address = config.collection)]
    pub collection: AccountInfo<'info>,
    /// CHECK: escrow owner PDA.
    #[account(seeds = [AUTHORITY_SEED], bump = config.authority_bump)]
    pub authority: AccountInfo<'info>,
    #[account(mut, close = seller, seeds = [LISTING_SEED, asset.key().as_ref()], bump = listing.bump)]
    pub listing: Account<'info, Listing>,
    /// CHECK: Metaplex Core program.
    #[account(address = MPL_CORE_ID)]
    pub mpl_core: AccountInfo<'info>,
    pub system_program: Program<'info, System>,
}

pub fn buy_card(ctx: Context<BuyCard>) -> Result<()> {
    let buyer = ctx.accounts.buyer.key();
    require_keys_neq!(buyer, ctx.accounts.listing.seller, LootlyError::SelfPurchase);
    require_keys_eq!(
        mpl_core_cpi::asset_owner(&ctx.accounts.asset)?,
        ctx.accounts.authority.key(),
        LootlyError::WrongAssetOwner
    );
    let price = ctx.accounts.listing.price_lamports;
    transfer(
        CpiContext::new(
            ctx.accounts.system_program.to_account_info(),
            Transfer { from: ctx.accounts.buyer.to_account_info(), to: ctx.accounts.seller.to_account_info() },
        ),
        price,
    )?;
    let bump = [ctx.accounts.config.authority_bump];
    let seeds: &[&[u8]] = &[AUTHORITY_SEED, &bump];
    mpl_core_cpi::transfer_asset(
        &ctx.accounts.mpl_core,
        &ctx.accounts.asset,
        &ctx.accounts.collection,
        &ctx.accounts.buyer.to_account_info(),
        &ctx.accounts.authority,
        &ctx.accounts.buyer.to_account_info(),
        &[seeds],
    )?;
    emit!(Sold { asset: ctx.accounts.asset.key(), seller: ctx.accounts.listing.seller, buyer, price_lamports: price });
    Ok(())
}

#[derive(Accounts)]
pub struct CancelListing<'info> {
    #[account(mut)]
    pub seller: Signer<'info>,
    #[account(seeds = [CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    /// CHECK: Core asset in escrow.
    #[account(mut, address = listing.asset)]
    pub asset: AccountInfo<'info>,
    /// CHECK: the configured collection.
    #[account(address = config.collection)]
    pub collection: AccountInfo<'info>,
    /// CHECK: escrow owner PDA.
    #[account(seeds = [AUTHORITY_SEED], bump = config.authority_bump)]
    pub authority: AccountInfo<'info>,
    #[account(mut, close = seller, has_one = seller, seeds = [LISTING_SEED, asset.key().as_ref()], bump = listing.bump)]
    pub listing: Account<'info, Listing>,
    /// CHECK: Metaplex Core program.
    #[account(address = MPL_CORE_ID)]
    pub mpl_core: AccountInfo<'info>,
}

pub fn cancel_listing(ctx: Context<CancelListing>) -> Result<()> {
    let bump = [ctx.accounts.config.authority_bump];
    let seeds: &[&[u8]] = &[AUTHORITY_SEED, &bump];
    mpl_core_cpi::transfer_asset(
        &ctx.accounts.mpl_core,
        &ctx.accounts.asset,
        &ctx.accounts.collection,
        &ctx.accounts.seller.to_account_info(),
        &ctx.accounts.authority,
        &ctx.accounts.seller.to_account_info(),
        &[seeds],
    )?;
    Ok(())
}

#[event]
pub struct Listed {
    pub asset: Pubkey,
    pub seller: Pubkey,
    pub price_lamports: u64,
}

#[event]
pub struct Sold {
    pub asset: Pubkey,
    pub seller: Pubkey,
    pub buyer: Pubkey,
    pub price_lamports: u64,
}
