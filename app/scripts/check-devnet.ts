// Read-only devnet health check: config, card set, markets/tournaments on base and on the ER,
// and the Magic Router delegation status. Usage: npx tsx scripts/check-devnet.ts
import { Connection, PublicKey } from "@solana/web3.js";
import { pda } from "../src/lib/lootly/pda";
import * as A from "../src/lib/lootly/accounts";
const base = new Connection("https://api.devnet.solana.com", "confirmed");
const er = new Connection("https://devnet-as.magicblock.app/", "confirmed");
const DEL = "DELeGGvXpWV2fqJUhqcF5ZSYMS4JTLjteaAMARRSaeSh";
(async () => {
  const cfg = A.decodeConfig((await base.getAccountInfo(pda.config()))!.data);
  console.log("config: markets", cfg.nextMarketId, "tournaments", cfg.nextTournamentId, "collection", cfg.collection.toBase58());
  console.log("card set templates:", A.decodeCardSet((await base.getAccountInfo(pda.cardSet()))!.data).length);
  for (let i = 0; i < Number(cfg.nextMarketId); i++) {
    const k = pda.market(i);
    const b = await base.getAccountInfo(k);
    const e = await er.getAccountInfo(k);
    const m = e ? A.decodeMarket(e.data) : null;
    console.log(`market ${i}: base owner ${b?.owner.toBase58() === DEL ? "delegation program" : b?.owner.toBase58()} | ER: ${m ? `"${m.title.slice(0, 40)}" status ${m.status}` : "not visible"}`);
  }
  const st = await fetch("https://devnet-router.magicblock.app/", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getDelegationStatus", params: [pda.market(0).toBase58()] }) }).then((r) => r.json());
  console.log("router getDelegationStatus(market 0):", JSON.stringify(st.result ?? st.error).slice(0, 200));
  const t = await er.getAccountInfo(pda.tournament(0));
  console.log("tournament 0 on ER:", t ? A.decodeTournament(t.data).name : "not visible");
})();
