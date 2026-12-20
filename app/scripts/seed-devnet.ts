// Bootstraps LOOTLY on devnet after `anchor deploy`. Idempotent: existing accounts are skipped.
//   ADMIN_KEYPAIR=~/.config/solana/id.json NEXT_PUBLIC_LOOTLY_PROGRAM_ID=<id> \
//   NEXT_PUBLIC_SITE_URL=https://your-app.vercel.app npx tsx scripts/seed-devnet.ts
// The admin key is read from a local file and never leaves this machine.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { Connection, Keypair, PublicKey, SystemProgram, Transaction, TransactionInstruction, sendAndConfirmTransaction } from "@solana/web3.js";
import * as I from "../src/lib/lootly/instructions";
import { decodeConfig } from "../src/lib/lootly/accounts";
import { CARD_TEMPLATES, DEFAULT_PACKS } from "../src/lib/lootly/catalog";
import { Writer } from "../src/lib/lootly/codec";
import { pda } from "../src/lib/lootly/pda";
import { CHAIN_ENABLED, PROGRAM_ID } from "../src/lib/lootly/program";
import { MPL_CORE_ID, SOLANA_RPC } from "../src/lib/magicblock/endpoints";
import { MARKET_SEEDS, TOURNAMENT_SEEDS } from "../src/lib/data/seeds";

const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
const CHALLENGE_WINDOW = Number(process.env.CHALLENGE_WINDOW ?? 600);
const conn = new Connection(SOLANA_RPC, "confirmed");
const path = (process.env.ADMIN_KEYPAIR ?? "~/.config/solana/id.json").replace(/^~/, homedir());
const admin = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8"))));

async function send(label: string, ixs: TransactionInstruction[], signers: Keypair[] = []) {
  const sig = await sendAndConfirmTransaction(conn, new Transaction().add(...ixs), [admin, ...signers], { commitment: "confirmed" });
  console.log(`✓ ${label}  ${sig}`);
  return sig;
}
const exists = async (k: PublicKey) => !!(await conn.getAccountInfo(k));

/** Metaplex Core CreateCollectionV1 (discriminator 1). Layout from @metaplex-foundation/mpl-core 1.10. */
function createCollectionIx(collection: PublicKey, updateAuthority: PublicKey, name: string, uri: string) {
  const data = new Writer().u8(1).string(name).string(uri).u8(0).toBuffer();
  return new TransactionInstruction({
    programId: MPL_CORE_ID,
    keys: [
      { pubkey: collection, isSigner: true, isWritable: true },
      { pubkey: updateAuthority, isSigner: false, isWritable: false },
      { pubkey: admin.publicKey, isSigner: true, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });
}

async function main() {
  if (!CHAIN_ENABLED) throw new Error("Set NEXT_PUBLIC_LOOTLY_PROGRAM_ID");
  if (!SITE.startsWith("http")) throw new Error("Set NEXT_PUBLIC_SITE_URL (absolute) so metadata URIs resolve");
  if (!(await conn.getAccountInfo(PROGRAM_ID))?.executable) throw new Error(`Program ${PROGRAM_ID.toBase58()} is not deployed on ${SOLANA_RPC}`);
  console.log(`admin ${admin.publicKey.toBase58()}  program ${PROGRAM_ID.toBase58()}`);

  // 1. Collection + config
  if (!(await exists(pda.config()))) {
    const collection = Keypair.generate();
    await send("Core collection (update authority = program PDA)", [createCollectionIx(collection.publicKey, pda.authority(), "LOOTLY Season 1", `${SITE}/api/collection`)], [collection]);
    await send("init_config", [I.initConfigIx(admin.publicKey, admin.publicKey, collection.publicKey, CHALLENGE_WINDOW)]);
  }
  // 2. Card set
  if (!(await exists(pda.cardSet()))) {
    await send("create_card_set", [I.createCardSetIx(admin.publicKey)]);
    for (let i = 0; i < CARD_TEMPLATES.length; i += 6) {
      const batch = CARD_TEMPLATES.slice(i, i + 6).map((t, j) => ({ rarity: t.rarity, category: t.category, name: t.name, uri: `${SITE}/api/card/${i + j}` }));
      await send(`add_templates ${i}-${i + batch.length - 1}`, [I.addTemplatesIx(admin.publicKey, batch)]);
    }
  }
  // 3. Packs
  for (const p of DEFAULT_PACKS) {
    if (!(await exists(pda.pack(p.id)))) await send(`create_pack ${p.name}`, [I.createPackIx(admin.publicKey, p.id, BigInt(p.priceLamports), p.cards, p.weights)]);
  }
  // 4. Markets (only those that are still open), created on Solana then delegated to the ER
  const now = Math.floor(Date.now() / 1000);
  const created = new Map<string, PublicKey>();
  let cfg = decodeConfig((await conn.getAccountInfo(pda.config()))!.data);
  if (cfg.nextMarketId === 0n) {
    for (const s of MARKET_SEEDS.filter((m) => m.closeIn > 0)) {
      cfg = decodeConfig((await conn.getAccountInfo(pda.config()))!.data);
      const id = cfg.nextMarketId;
      await send(`create_market ${s.slug}`, [I.createMarketIx(admin.publicKey, id, {
        category: s.category, title: s.title, criteriaUri: `${SITE}/api/market-meta/${s.slug}`, openTs: now + s.openIn, closeTs: now + s.closeIn,
      })]);
      await send(`delegate_market ${id}`, [I.delegateMarketIx(admin.publicKey, id)]);
      created.set(s.slug, pda.market(id));
    }
  }
  // 5. Tournaments
  cfg = decodeConfig((await conn.getAccountInfo(pda.config()))!.data);
  if (cfg.nextTournamentId === 0n && created.size) {
    for (const t of TOURNAMENT_SEEDS) {
      const markets = t.markets.map((s) => created.get(s)).filter((k): k is PublicKey => !!k);
      if (!markets.length) continue;
      cfg = decodeConfig((await conn.getAccountInfo(pda.config()))!.data);
      const id = cfg.nextTournamentId;
      await send(`create_tournament ${t.name}`, [I.createTournamentIx(admin.publicKey, id, markets, {
        name: t.name, format: t.format, privatePicks: t.privatePicks, startTs: now + t.startIn, endTs: now + t.endIn,
        entryFee: BigInt(t.entryFee), bonusPrize: BigInt(t.bonusPrize),
      })]);
      const tk = pda.tournament(id);
      if (t.privatePicks) {
        for (let i = 0; i < markets.length; i++) {
          await send(`private round ${i}`, [I.createPrivateRoundIx(admin.publicKey, tk, i), I.delegatePrivateRoundIx(admin.publicKey, tk, i)]);
        }
      }
      await send(`delegate_tournament ${id}`, [I.delegateTournamentIx(admin.publicKey, id)]);
    }
  }
  console.log("Done. Start the app with the same NEXT_PUBLIC_LOOTLY_PROGRAM_ID.");
}

main().catch((e) => { console.error(e); process.exit(1); });
