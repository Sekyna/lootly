// End-to-end smoke test on devnet + MagicBlock ER, using a local test wallet:
//   init_player (Solana) -> delegate_player (Solana) -> buy_position (Ephemeral Rollup)
// then reads the market back from the ER. Idempotent: skips steps already done.
//   PLAYER_KEYPAIR=../target/deploy/devnet-admin.json npx tsx scripts/smoke-devnet.ts
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { DELEGATION_PROGRAM_ID } from "@magicblock-labs/ephemeral-rollups-sdk";
import * as I from "../src/lib/lootly/instructions";
import * as A from "../src/lib/lootly/accounts";
import { pda } from "../src/lib/lootly/pda";
import { YES, indicativeBps } from "../src/lib/lootly/math";
import { ER_RPC, SOLANA_RPC } from "../src/lib/magicblock/endpoints";

const base = new Connection(SOLANA_RPC, "confirmed");
const er = new Connection(ER_RPC, "confirmed");
const path = (process.env.PLAYER_KEYPAIR ?? "~/.config/solana/id.json").replace(/^~/, homedir());
const me = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(path, "utf8"))));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function send(conn: Connection, label: string, ix: TransactionInstruction, layer: string) {
  const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
  const tx = new Transaction({ feePayer: me.publicKey, blockhash, lastValidBlockHeight }).add(ix);
  tx.sign(me);
  const t0 = Date.now();
  const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: layer === "ER" });
  const res = await conn.confirmTransaction({ signature: sig, blockhash, lastValidBlockHeight }, "confirmed");
  if (res.value.err) throw new Error(`${label} failed on ${layer}: ${JSON.stringify(res.value.err)} (${sig})`);
  console.log(`✓ ${label} on ${layer} in ${Date.now() - t0} ms  ${sig}`);
  return sig;
}

async function main() {
  const playerKey = pda.player(me.publicKey);
  console.log(`player wallet ${me.publicKey.toBase58()}`);

  if (!(await base.getAccountInfo(playerKey))) await send(base, "init_player", I.initPlayerIx(me.publicKey, "smoketest"), "Solana");
  if (!(await base.getAccountInfo(playerKey))!.owner.equals(DELEGATION_PROGRAM_ID)) {
    await send(base, "delegate_player", I.delegatePlayerIx(me.publicKey), "Solana");
  }
  // Wait until the ER has cloned the delegated player.
  for (let i = 0; i < 20 && !(await er.getAccountInfo(playerKey)); i++) await sleep(1500);

  const market = pda.market(0);
  const before = A.decodeMarket((await er.getAccountInfo(market))!.data);
  await send(er, "buy_position 10 YES", I.buyPositionIx(me.publicKey, market, YES, 10n), "ER");
  const after = A.decodeMarket((await er.getAccountInfo(market))!.data);
  const player = A.decodePlayer((await er.getAccountInfo(playerKey))!.data);
  const pos = player.positions.find((p) => p.market.equals(market) && p.side !== 0);
  console.log(`market "${after.title}": YES pool ${before.yesPool} -> ${after.yesPool}, YES ${indicativeBps(after.yesPool, after.noPool, YES) / 100}%`);
  console.log(`player credits ${player.credits}, position ${pos ? `${pos.stake} @ ${pos.entryBps / 100}%` : "none"}`);
  console.log("Base layer still shows the market as delegated:", (await base.getAccountInfo(market))!.owner.equals(new PublicKey(DELEGATION_PROGRAM_ID)));
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
