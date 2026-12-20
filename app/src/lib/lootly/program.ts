import { PublicKey } from "@solana/web3.js";

/** Set after `anchor deploy`. Empty -> the app runs in clearly labelled Demo mode. */
export const PROGRAM_ID_STR = process.env.NEXT_PUBLIC_LOOTLY_PROGRAM_ID ?? "";
export const PROGRAM_ID = new PublicKey(PROGRAM_ID_STR || "2YJXyJ3QfidpXjo49HL41UxTrg4ShgEexWj1q94AbDzt");
export const CHAIN_ENABLED = PROGRAM_ID_STR.length > 0;
