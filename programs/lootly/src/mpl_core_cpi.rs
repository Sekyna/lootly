//! Minimal raw CPI into Metaplex Core.
//!
//! Layouts are taken from the official generated client
//! `@metaplex-foundation/mpl-core@1.10.0` (src/generated/instructions):
//!   CreateV1   discriminator 0  accounts: asset(w,s) collection(w) authority(s) payer(w,s)
//!                                          owner update_authority system_program log_wrapper
//!              args: data_state(u8) name(string) uri(string) plugins(Option<Vec<_>>)
//!   TransferV1 discriminator 14 accounts: asset(w) collection payer(w,s) authority(s)
//!                                          new_owner system_program log_wrapper
//!              args: compression_proof(Option<_>)
//! Optional accounts that are omitted are passed as the Core program id (shank convention).
//! Using raw CPI avoids pulling the `mpl-core` crate and its Solana version pins.

use anchor_lang::prelude::*;
use anchor_lang::solana_program::instruction::{AccountMeta, Instruction};
use anchor_lang::solana_program::program::invoke_signed;

use crate::constants::MPL_CORE_ID;
use crate::errors::LootlyError;

const CREATE_V1: u8 = 0;
const TRANSFER_V1: u8 = 14;
const DATA_STATE_ACCOUNT: u8 = 0;

fn borsh_string(buf: &mut Vec<u8>, s: &str) {
    buf.extend_from_slice(&(s.len() as u32).to_le_bytes());
    buf.extend_from_slice(s.as_bytes());
}

#[allow(clippy::too_many_arguments)]
pub fn create_asset<'info>(
    core_program: &AccountInfo<'info>,
    asset: &AccountInfo<'info>,
    collection: &AccountInfo<'info>,
    authority: &AccountInfo<'info>,
    payer: &AccountInfo<'info>,
    owner: &AccountInfo<'info>,
    system_program: &AccountInfo<'info>,
    name: &str,
    uri: &str,
    signer_seeds: &[&[&[u8]]],
) -> Result<()> {
    let mut data = Vec::with_capacity(16 + name.len() + uri.len());
    data.push(CREATE_V1);
    data.push(DATA_STATE_ACCOUNT);
    borsh_string(&mut data, name);
    borsh_string(&mut data, uri);
    data.push(0); // plugins: None

    let ix = Instruction {
        program_id: MPL_CORE_ID,
        accounts: vec![
            AccountMeta::new(asset.key(), true),
            AccountMeta::new(collection.key(), false),
            AccountMeta::new_readonly(authority.key(), true),
            AccountMeta::new(payer.key(), true),
            AccountMeta::new_readonly(owner.key(), false),
            AccountMeta::new_readonly(MPL_CORE_ID, false), // update_authority: None (collection governs)
            AccountMeta::new_readonly(system_program.key(), false),
            AccountMeta::new_readonly(MPL_CORE_ID, false), // log_wrapper: None
        ],
        data,
    };
    invoke_signed(
        &ix,
        &[
            asset.clone(),
            collection.clone(),
            authority.clone(),
            payer.clone(),
            owner.clone(),
            system_program.clone(),
            core_program.clone(),
        ],
        signer_seeds,
    )
    .map_err(Into::into)
}

pub fn transfer_asset<'info>(
    core_program: &AccountInfo<'info>,
    asset: &AccountInfo<'info>,
    collection: &AccountInfo<'info>,
    payer: &AccountInfo<'info>,
    authority: &AccountInfo<'info>,
    new_owner: &AccountInfo<'info>,
    signer_seeds: &[&[&[u8]]],
) -> Result<()> {
    let ix = Instruction {
        program_id: MPL_CORE_ID,
        accounts: vec![
            AccountMeta::new(asset.key(), false),
            AccountMeta::new_readonly(collection.key(), false),
            AccountMeta::new(payer.key(), true),
            AccountMeta::new_readonly(authority.key(), true),
            AccountMeta::new_readonly(new_owner.key(), false),
            AccountMeta::new_readonly(MPL_CORE_ID, false), // system_program: None
            AccountMeta::new_readonly(MPL_CORE_ID, false), // log_wrapper: None
        ],
        data: vec![TRANSFER_V1, 0], // compression_proof: None
    };
    invoke_signed(
        &ix,
        &[
            asset.clone(),
            collection.clone(),
            payer.clone(),
            authority.clone(),
            new_owner.clone(),
            core_program.clone(),
        ],
        signer_seeds,
    )
    .map_err(Into::into)
}

/// Read the owner of a Core `AssetV1` account (key byte 1 at offset 0, owner at 1..33).
pub fn asset_owner(asset: &AccountInfo) -> Result<Pubkey> {
    require_keys_eq!(*asset.owner, MPL_CORE_ID, LootlyError::BadAccountData);
    let data = asset.try_borrow_data()?;
    require!(data.len() >= 33 && data[0] == 1, LootlyError::BadAccountData);
    Ok(Pubkey::new_from_array(data[1..33].try_into().unwrap()))
}
