// Paced program deploy for rate-limited RPCs (e.g. the free api.devnet.solana.com from
// cloud IPs, where `solana program deploy` floods ~900 writes and all of them get dropped).
//
// Uses the standard BPF Upgradeable Loader, exactly like the CLI:
//   1. create + InitializeBuffer   2. Write chunks (paced, confirmed, retried)
//   3. verify buffer bytes          4. create program account + DeployWithMaxDataLen
// The upgrade authority is the payer, as with `solana program deploy`.
//
//   npx tsx scripts/deploy-throttled.ts ../target/deploy/lootly.so ../target/deploy/lootly-keypair.json
// Env: SOLANA_RPC (default devnet), PAYER_KEYPAIR (default ~/.config/solana/id.json),
//      CONCURRENCY (default 6), BUFFER_KEYPAIR (resume into an existing buffer).
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import {
  ComputeBudgetProgram, Connection, Keypair, PublicKey, SystemProgram, SYSVAR_CLOCK_PUBKEY,
  SYSVAR_RENT_PUBKEY, Transaction, TransactionInstruction,
} from "@solana/web3.js";

const LOADER = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const BUFFER_META = 37; // UpgradeableLoaderState::Buffer header
const PROGRAMDATA_META = 45; // UpgradeableLoaderState::ProgramData header
const PROGRAM_SIZE = 36; // UpgradeableLoaderState::Program
const CHUNK = 900;

const [soPath, programKpPath] = process.argv.slice(2);
if (!soPath || !programKpPath) throw new Error("usage: deploy-throttled.ts <program.so> <program-keypair.json>");
const rpc = process.env.SOLANA_RPC ?? "https://api.devnet.solana.com";
const conn = new Connection(rpc, "confirmed");
const loadKp = (p: string) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(p.replace(/^~/, homedir()), "utf8"))));
const payer = loadKp(process.env.PAYER_KEYPAIR ?? "~/.config/solana/id.json");
const program = loadKp(programKpPath);
const so = readFileSync(soPath);
const concurrency = Number(process.env.CONCURRENCY ?? 6);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function u32(n: number) { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; }
function u64(n: number) { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; }

const initBufferIx = (buffer: PublicKey) => new TransactionInstruction({
  programId: LOADER, data: u32(0),
  keys: [{ pubkey: buffer, isSigner: false, isWritable: true }, { pubkey: payer.publicKey, isSigner: false, isWritable: false }],
});
const writeIx = (buffer: PublicKey, offset: number, bytes: Buffer) => new TransactionInstruction({
  programId: LOADER, data: Buffer.concat([u32(1), u32(offset), u64(bytes.length), bytes]),
  keys: [{ pubkey: buffer, isSigner: false, isWritable: true }, { pubkey: payer.publicKey, isSigner: true, isWritable: false }],
});
const deployIx = (buffer: PublicKey, programData: PublicKey, maxLen: number) => new TransactionInstruction({
  programId: LOADER, data: Buffer.concat([u32(2), u64(maxLen)]),
  keys: [
    { pubkey: payer.publicKey, isSigner: true, isWritable: true },
    { pubkey: programData, isSigner: false, isWritable: true },
    { pubkey: program.publicKey, isSigner: false, isWritable: true },
    { pubkey: buffer, isSigner: false, isWritable: true },
    { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    { pubkey: SYSVAR_CLOCK_PUBKEY, isSigner: false, isWritable: false },
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    { pubkey: payer.publicKey, isSigner: true, isWritable: false },
  ],
});

async function sendConfirmed(ixs: TransactionInstruction[], signers: Keypair[], label: string, attempts = 8): Promise<string> {
  for (let a = 1; a <= attempts; a++) {
    try {
      const { blockhash, lastValidBlockHeight } = await conn.getLatestBlockhash("confirmed");
      const tx = new Transaction({ feePayer: payer.publicKey, blockhash, lastValidBlockHeight }).add(...ixs);
      tx.sign(...signers);
      const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: true, maxRetries: 0 });
      // Re-broadcast until confirmed or the blockhash expires.
      const deadline = Date.now() + 45_000;
      while (Date.now() < deadline) {
        const st = (await conn.getSignatureStatuses([sig])).value[0];
        if (st?.err) throw new Error(`${label} failed: ${JSON.stringify(st.err)}`);
        if (st?.confirmationStatus === "confirmed" || st?.confirmationStatus === "finalized") return sig;
        await sleep(1500);
        await conn.sendRawTransaction(tx.serialize(), { skipPreflight: true, maxRetries: 0 }).catch(() => {});
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes("failed:")) throw e; // on-chain error: retrying will not help
      await sleep(1000 * a);
    }
  }
  throw new Error(`${label}: not confirmed after ${attempts} attempts`);
}

async function main() {
  if ((await conn.getAccountInfo(program.publicKey))?.executable) {
    console.log(`Program ${program.publicKey.toBase58()} is already deployed.`);
    return;
  }
  console.log(`RPC ${rpc}\npayer ${payer.publicKey.toBase58()}\nprogram ${program.publicKey.toBase58()}\nsize ${so.length} bytes`);

  // 1. Buffer (resumable: the buffer keypair is saved before anything is sent)
  const bufPath = process.env.BUFFER_KEYPAIR ?? "/tmp/lootly-buffer.json";
  let buffer: Keypair;
  if (existsSync(bufPath)) {
    buffer = loadKp(bufPath);
    console.log(`resuming buffer ${buffer.publicKey.toBase58()}`);
  } else {
    buffer = Keypair.generate();
    writeFileSync(bufPath, JSON.stringify(Array.from(buffer.secretKey)));
    console.log(`buffer ${buffer.publicKey.toBase58()} (keypair saved to ${bufPath})`);
  }
  const bufInfo = await conn.getAccountInfo(buffer.publicKey);
  if (!bufInfo) {
    const space = BUFFER_META + so.length;
    const lamports = await conn.getMinimumBalanceForRentExemption(space);
    await sendConfirmed([
      SystemProgram.createAccount({ fromPubkey: payer.publicKey, newAccountPubkey: buffer.publicKey, lamports, space, programId: LOADER }),
      initBufferIx(buffer.publicKey),
    ], [payer, buffer], "create buffer");
    console.log(`buffer created (${lamports / 1e9} SOL)`);
  }

  // 2. Writes: only chunks whose bytes differ from what is on chain (so resume is cheap)
  const onChain = (await conn.getAccountInfo(buffer.publicKey))!.data;
  const todo: number[] = [];
  for (let off = 0; off < so.length; off += CHUNK) {
    const want = so.subarray(off, off + CHUNK);
    const have = onChain.subarray(BUFFER_META + off, BUFFER_META + off + want.length);
    if (!have.equals(want)) todo.push(off);
  }
  console.log(`${todo.length} of ${Math.ceil(so.length / CHUNK)} chunks to write (concurrency ${concurrency})`);
  let done = 0;
  const queue = [...todo];
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (queue.length) {
      const off = queue.shift()!;
      await sendConfirmed([writeIx(buffer.publicKey, off, so.subarray(off, off + CHUNK))], [payer], `write @${off}`);
      done++;
      if (done % 25 === 0 || done === todo.length) console.log(`  wrote ${done}/${todo.length}`);
    }
  }));

  // 3. Verify every byte before deploying
  const final = (await conn.getAccountInfo(buffer.publicKey))!.data.subarray(BUFFER_META, BUFFER_META + so.length);
  if (!Buffer.from(final).equals(so)) throw new Error("buffer verification failed; rerun to resume");
  console.log("buffer verified");

  // 4. Program account + deploy
  const [programData] = PublicKey.findProgramAddressSync([program.publicKey.toBuffer()], LOADER);
  const programLamports = await conn.getMinimumBalanceForRentExemption(PROGRAM_SIZE);
  console.log(`programdata will hold ${(await conn.getMinimumBalanceForRentExemption(PROGRAMDATA_META + so.length)) / 1e9} SOL (buffer rent is refunded)`);
  const sig = await sendConfirmed([
    ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }),
    SystemProgram.createAccount({ fromPubkey: payer.publicKey, newAccountPubkey: program.publicKey, lamports: programLamports, space: PROGRAM_SIZE, programId: LOADER }),
    deployIx(buffer.publicKey, programData, so.length),
  ], [payer, program], "deploy");
  console.log(`DEPLOYED ${program.publicKey.toBase58()}\nsignature ${sig}`);
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
