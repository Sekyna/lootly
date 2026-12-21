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
//      RATE tx/s (default 4), MAX_INFLIGHT (default 60), BUFFER_KEYPAIR (resume).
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
const conn = new Connection(rpc, { commitment: "confirmed", disableRetryOnRateLimit: true });
const loadKp = (p: string) => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(readFileSync(p.replace(/^~/, homedir()), "utf8"))));
const payer = loadKp(process.env.PAYER_KEYPAIR ?? "~/.config/solana/id.json");
const program = loadKp(programKpPath);
const so = readFileSync(soPath);
const rate = Number(process.env.RATE ?? 4); // write transactions per second
const maxInflight = Number(process.env.MAX_INFLIGHT ?? 60);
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
/** Loader Upgrade (tag 3): replace the program's code with the buffer's. Spill gets the buffer's lamports. */
const upgradeIx = (buffer: PublicKey, programData: PublicKey) => new TransactionInstruction({
  programId: LOADER, data: u32(3),
  keys: [
    { pubkey: programData, isSigner: false, isWritable: true },
    { pubkey: program.publicKey, isSigner: false, isWritable: true },
    { pubkey: buffer, isSigner: false, isWritable: true },
    { pubkey: payer.publicKey, isSigner: false, isWritable: true },
    { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    { pubkey: SYSVAR_CLOCK_PUBKEY, isSigner: false, isWritable: false },
    { pubkey: payer.publicKey, isSigner: true, isWritable: false },
  ],
});
/** Loader ExtendProgram (tag 6): grow ProgramData when the new binary is larger. */
const extendIx = (programData: PublicKey, additional: number) => new TransactionInstruction({
  programId: LOADER, data: Buffer.concat([u32(6), u32(additional)]),
  keys: [
    { pubkey: programData, isSigner: false, isWritable: true },
    { pubkey: program.publicKey, isSigner: false, isWritable: true },
    { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    { pubkey: payer.publicKey, isSigner: true, isWritable: true },
  ],
});
/** Loader Close (tag 5): refunds a buffer's lamports to the payer. */
const closeBufferIx = (buffer: PublicKey) => new TransactionInstruction({
  programId: LOADER, data: u32(5),
  keys: [
    { pubkey: buffer, isSigner: false, isWritable: true },
    { pubkey: payer.publicKey, isSigner: false, isWritable: true },
    { pubkey: payer.publicKey, isSigner: true, isWritable: false },
  ],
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

/** Send writes at a fixed rate and confirm them with one batched status call every 3s. */
async function writeChunks(buffer: PublicKey, offsets: number[]) {
  const queue = [...offsets];
  const pending = new Map<string, { off: number; at: number }>();
  let blockhash = (await conn.getLatestBlockhash("confirmed")).blockhash;
  let bhAt = Date.now(), lastPoll = 0, done = 0, backoffUntil = 0;
  const total = offsets.length;
  while (queue.length || pending.size) {
    const now = Date.now();
    if (now - bhAt > 20_000) {
      blockhash = (await conn.getLatestBlockhash("confirmed").catch(() => ({ blockhash })))?.blockhash ?? blockhash;
      bhAt = now;
    }
    // Send one write if we are under the in-flight cap and not backing off.
    if (queue.length && pending.size < maxInflight && now >= backoffUntil) {
      const off = queue.shift()!;
      const tx = new Transaction({ feePayer: payer.publicKey, recentBlockhash: blockhash }).add(writeIx(buffer, off, so.subarray(off, off + CHUNK)));
      tx.sign(payer);
      try {
        const sig = await conn.sendRawTransaction(tx.serialize(), { skipPreflight: true, maxRetries: 3 });
        pending.set(sig, { off, at: Date.now() });
      } catch {
        queue.unshift(off);
        backoffUntil = Date.now() + 3000; // rate limited: pause sending
      }
    }
    // One batched status query for everything in flight.
    if (pending.size && now - lastPoll > 3000) {
      lastPoll = now;
      const sigs = [...pending.keys()].slice(0, 256);
      const st = await conn.getSignatureStatuses(sigs).catch(() => null);
      if (st) {
        sigs.forEach((sig, i) => {
          const v = st.value[i];
          const item = pending.get(sig)!;
          if (v && !v.err && (v.confirmationStatus === "confirmed" || v.confirmationStatus === "finalized")) {
            pending.delete(sig); done++;
            if (done % 50 === 0 || done === total) console.log(`  confirmed ${done}/${total}`);
          } else if (v?.err || Date.now() - item.at > 60_000) {
            pending.delete(sig); queue.push(item.off); // failed or dropped: resend later
          }
        });
      } else {
        backoffUntil = Date.now() + 3000;
      }
    }
    await sleep(1000 / rate);
  }
}

async function main() {
  const [programData] = PublicKey.findProgramAddressSync([program.publicKey.toBuffer()], LOADER);
  const upgrading = !!(await conn.getAccountInfo(program.publicKey))?.executable;
  if (upgrading) console.log(`Program ${program.publicKey.toBase58()} exists: upgrading in place`);
  console.log(`RPC ${rpc}\npayer ${payer.publicKey.toBase58()}\nprogram ${program.publicKey.toBase58()}\nsize ${so.length} bytes`);

  // 1. Buffer (resumable: the buffer keypair is saved before anything is sent)
  const bufPath = process.env.BUFFER_KEYPAIR ?? "/tmp/lootly-buffer.json";
  let buffer: Keypair;
  if (existsSync(bufPath) && readFileSync(bufPath, "utf8").trim()) {
    buffer = loadKp(bufPath);
    console.log(`resuming buffer ${buffer.publicKey.toBase58()}`);
  } else {
    buffer = Keypair.generate();
    writeFileSync(bufPath, JSON.stringify(Array.from(buffer.secretKey)));
    console.log(`buffer ${buffer.publicKey.toBase58()} (keypair saved to ${bufPath})`);
  }
  let bufInfo = await conn.getAccountInfo(buffer.publicKey);
  if (bufInfo && bufInfo.data.length !== BUFFER_META + so.length) {
    // Binary changed size since this buffer was made: refund it and start a fresh one.
    await sendConfirmed([closeBufferIx(buffer.publicKey)], [payer], "close stale buffer");
    console.log(`closed stale buffer ${buffer.publicKey.toBase58()} (size changed)`);
    buffer = Keypair.generate();
    writeFileSync(bufPath, JSON.stringify(Array.from(buffer.secretKey)));
    console.log(`new buffer ${buffer.publicKey.toBase58()}`);
    bufInfo = null;
  }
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
  console.log(`${todo.length} of ${Math.ceil(so.length / CHUNK)} chunks to write (${rate} tx/s, max ${maxInflight} in flight)`);
  await writeChunks(buffer.publicKey, todo);

  // 3. Verify every byte before deploying
  const final = (await conn.getAccountInfo(buffer.publicKey))!.data.subarray(BUFFER_META, BUFFER_META + so.length);
  if (!Buffer.from(final).equals(so)) throw new Error("buffer verification failed; rerun to resume");
  console.log("buffer verified");

  if (upgrading) {
    // ProgramData holds a 45-byte header then the code; grow it if the new code is larger.
    const current = (await conn.getAccountInfo(programData))!.data.length - PROGRAMDATA_META;
    if (so.length > current) {
      // The loader requires extensions of at least 10 KiB; the slack also covers future upgrades.
      const add = Math.max(so.length - current, 10_240);
      await sendConfirmed([extendIx(programData, add)], [payer], "extend program");
      console.log(`extended program by ${add} bytes`);
    }
    const sig = await sendConfirmed([ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }), upgradeIx(buffer.publicKey, programData)], [payer], "upgrade");
    console.log(`UPGRADED ${program.publicKey.toBase58()}\nsignature ${sig}`);
    if (existsSync(bufPath)) writeFileSync(bufPath, ""); // buffer is consumed by the upgrade
    return;
  }

  // 4. Program account + deploy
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
