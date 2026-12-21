// Devnet test of the full pack flow with a local test wallet:
//   prepare_opening + request_pack_randomness (one tx) -> MagicBlock VRF oracle calls
//   fulfill_pack -> mint_card for each drawn card (Metaplex Core asset owned by the wallet).
//   PLAYER_KEYPAIR=../target/deploy/devnet-admin.json npx tsx scripts/vrf-devnet.ts [packId]
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { Connection, Keypair, Transaction, TransactionInstruction } from "@solana/web3.js";
import * as I from "../src/lib/lootly/instructions";
import * as A from "../src/lib/lootly/accounts";
import { pda } from "../src/lib/lootly/pda";
import { CARD_TEMPLATES, RARITIES } from "../src/lib/lootly/catalog";
import { deriveDraws } from "../src/lib/lootly/math";
import { SOLANA_RPC } from "../src/lib/magicblock/endpoints";

const conn = new Connection(SOLANA_RPC, "confirmed");
const path = (process.env.PLAYER_KEYPAIR ?? "~/.config/solana/id.json").replace(/^~/, homedir());
const me = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8"))));
const packId = Number(process.argv[2] ?? 0);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function send(label: string, ixs: TransactionInstruction[], extra: Keypair[] = []) {
  for (let attempt = 1; ; attempt++) {
    try {
      const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
      const tx = new Transaction({ feePayer: me.publicKey, blockhash, lastValidBlockHeight }).add(...ixs);
      tx.sign(me, ...extra);
      const sig = await conn.sendRawTransaction(tx.serialize());
      const res = await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
      if (res.value.err) throw new Error(`${label} failed: ${JSON.stringify(res.value.err)} (${sig})`);
      console.log(`✓ ${label}  ${sig}`);
      return sig;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (attempt >= 4 || /failed:|custom program error|Error Code/.test(msg)) throw e;
      await sleep(2500 * attempt);
    }
  }
}

async function main() {
  const col = await conn.getAccountInfo(pda.collector(me.publicKey));
  if (!col) throw new Error("No player profile: run scripts/smoke-devnet.ts first");
  const nonce = A.decodeCollector(col.data).openings;
  const pack = A.decodePack((await conn.getAccountInfo(pda.pack(packId)))!.data);
  const templates = A.decodeCardSet((await conn.getAccountInfo(pda.cardSet()))!.data);
  const cfg = A.decodeConfig((await conn.getAccountInfo(pda.config()))!.data);
  console.log(`opening pack ${packId} (${pack.cardsPerPack} cards), nonce ${nonce}`);

  const reqSig = await send("prepare_opening + request_pack_randomness", [
    I.prepareOpeningIx(me.publicKey, packId, nonce),
    I.requestPackRandomnessIx(me.publicKey, packId, nonce),
  ]);

  const key = pda.opening(me.publicKey, nonce);
  const t0 = Date.now();
  let o: A.OpeningAcc | null = null;
  while (Date.now() - t0 < 120_000) {
    const acc = await conn.getAccountInfo(key, "confirmed");
    if (acc) { o = A.decodeOpening(acc.data); if (o.status === 2) break; }
    await sleep(2000);
  }
  if (!o || o.status !== 2) throw new Error(`VRF not fulfilled within 120s (request ${reqSig})`);
  console.log(`✓ VRF fulfilled in ${((Date.now() - t0) / 1000).toFixed(1)}s  slots ${o.requestedSlot} -> ${o.fulfilledSlot}`);
  console.log(`  randomness ${Buffer.from(o.randomness).toString("hex")}`);
  const local = deriveDraws(o.randomness, o.cards, pack.weights, templates.map((t) => t.rarity));
  const match = local.every((d, i) => d.template === o!.templates[i] && d.rarity === o!.rarities[i]);
  console.log(`  re-derived locally from randomness + onchain odds: ${match ? "MATCH" : "MISMATCH"}`);

  for (let i = 0; i < o.cards; i++) {
    const asset = Keypair.generate();
    const tpl = o.templates[i];
    await send(`mint_card ${i}: ${CARD_TEMPLATES[tpl]?.name} (${RARITIES[o.rarities[i]]})`, [I.mintCardIx(me.publicKey, o.nonce, i, cfg.collection, asset.publicKey)], [asset]);
    const a = A.decodeCoreAsset((await conn.getAccountInfo(asset.publicKey))!.data);
    console.log(`  asset ${asset.publicKey.toBase58()} owner=${a.owner.equals(me.publicKey) ? "wallet" : a.owner.toBase58()} name="${a.name}"`);
  }
  try {
    const dup = Keypair.generate();
    await send("mint_card 0 again (must fail)", [I.mintCardIx(me.publicKey, o.nonce, 0, cfg.collection, dup.publicKey)], [dup]);
    console.log("✗ double mint was NOT rejected");
  } catch (e) {
    console.log(`✓ double mint rejected: ${(e instanceof Error ? e.message : String(e)).match(/AlreadyMinted|custom program error: 0x[0-9a-f]+/)?.[0] ?? "error"}`);
  }
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
