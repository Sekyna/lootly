import { Eyebrow, Panel } from "@/components/ui";

const LAYERS = [
  {
    name: "Solana devnet", tone: "text-volt-300", ring: "ring-volt-500/30",
    items: ["Config, card set, pack odds", "Player onboarding (+1,000 play credits)", "VRF pack requests + Metaplex Core mints", "Escrowed marketplace", "Final, committed settlement records"],
  },
  {
    name: "MagicBlock Ephemeral Rollup", tone: "text-er", ring: "ring-er/30",
    items: ["Delegated Player, Market, Tournament, PrivateRound", "Buy / exit positions in milliseconds", "Live pools, probabilities and leaderboards via websocket", "Resolution, challenge window, claims, scoring", "Commit checkpoints + undelegate back to Solana"],
  },
  {
    name: "MagicBlock VRF", tone: "text-gold-300", ring: "ring-gold-400/30",
    items: ["request_pack_randomness CPI (unique caller seed per opening)", "Callback fulfil_pack signed by the VRF identity only", "Exactly-once: status gate + per-card mint bitmask", "Randomness stored onchain and re-derivable in the UI"],
  },
];

export default function HowItWorks() {
  return (
    <div className="max-w-5xl">
      <Eyebrow className="text-volt-300">Architecture</Eyebrow>
      <h1 className="mt-2 font-display text-3xl font-bold tracking-tight md:text-4xl">How LOOTLY works</h1>
      <p className="mt-3 text-ink-300">One Anchor program, two execution layers and verifiable randomness. Authoritative state (balances, positions, outcomes and card ownership) always lives in accounts anyone can read. The web app is a client, never the source of truth.</p>

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {LAYERS.map((l) => (
          <Panel key={l.name} className={`p-5 ring-1 ${l.ring}`}>
            <p className={`font-display text-lg font-semibold ${l.tone}`}>{l.name}</p>
            <ul className="mt-3 space-y-2 text-sm text-ink-300">{l.items.map((i) => <li key={i}>· {i}</li>)}</ul>
          </Panel>
        ))}
      </div>

      <Panel className="mt-8 overflow-x-auto p-5">
        <p className="mb-4 font-display text-lg font-semibold">Transaction lifecycle</p>
        <svg viewBox="0 0 900 300" className="min-w-[720px]" role="img" aria-label="Lifecycle: base layer, ephemeral rollup, VRF">
          <defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#6b6b86" /></marker></defs>
          <rect x="10" y="20" width="880" height="80" rx="14" fill="#10101a" stroke="#6440f5" strokeOpacity=".5" />
          <text x="26" y="44" fill="#c1b3ff" fontSize="13" fontWeight="700">SOLANA DEVNET</text>
          {["init_player", "create_market", "delegate_*", "open_pack + VRF", "mint_card (Core)", "list / buy"].map((t, i) => (
            <g key={t}><rect x={26 + i * 143} y="56" width="130" height="30" rx="8" fill="#151521" stroke="#29293b" /><text x={91 + i * 143} y="76" textAnchor="middle" fill="#ececf4" fontSize="12">{t}</text></g>
          ))}
          <rect x="10" y="190" width="880" height="80" rx="14" fill="#10101a" stroke="#36d1ff" strokeOpacity=".5" />
          <text x="26" y="214" fill="#36d1ff" fontSize="13" fontWeight="700">MAGICBLOCK EPHEMERAL ROLLUP</text>
          {["buy / exit", "enter_tournament", "commit_pick", "propose → finalize", "claim + score", "end_session"].map((t, i) => (
            <g key={t}><rect x={26 + i * 143} y="226" width="130" height="30" rx="8" fill="#151521" stroke="#29293b" /><text x={91 + i * 143} y="246" textAnchor="middle" fill="#ececf4" fontSize="12">{t}</text></g>
          ))}
          <line x1="377" y1="100" x2="377" y2="186" stroke="#6b6b86" markerEnd="url(#a)" /><text x="386" y="150" fill="#9a9ab3" fontSize="11">delegate</text>
          <line x1="663" y1="186" x2="663" y2="104" stroke="#6b6b86" markerEnd="url(#a)" /><text x="672" y="150" fill="#9a9ab3" fontSize="11">commit / undelegate</text>
          <rect x="470" y="118" width="150" height="40" rx="10" fill="#1d1a10" stroke="#f5c451" strokeOpacity=".6" /><text x="545" y="143" textAnchor="middle" fill="#ffe199" fontSize="12">VRF oracle → fulfil_pack</text>
          <line x1="545" y1="100" x2="545" y2="116" stroke="#f5c451" strokeOpacity=".6" />
        </svg>
      </Panel>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <Panel className="p-5 text-sm text-ink-300">
          <p className="font-display text-lg font-semibold text-ink-100">Markets & settlement</p>
          <p className="mt-2">Pool-based (parimutuel) YES/NO with play credits. Shown prices are indicative; the payout is <span className="num">stake × total ÷ winning pool</span> at close. Resolution: only the configured resolver proposes an outcome with an evidence URI, a challenge window follows, then anyone can finalize and the record is committed to Solana. Finalized outcomes cannot change.</p>
        </Panel>
        <Panel className="p-5 text-sm text-ink-300">
          <p className="font-display text-lg font-semibold text-ink-100">Privacy boundary (be precise)</p>
          <p className="mt-2">Blind-pick tournaments use a <b>commit–reveal fallback</b>: only <span className="num">sha256(market‖wallet‖choice‖salt)</span> is stored until the market closes. Competitors cannot see your choice, but they can see that you committed, and you must keep the salt (stored in this browser) to reveal. This is not a MagicBlock Private Ephemeral Rollup; PER (TEE + permission program) is the documented upgrade path.</p>
        </Panel>
        <Panel className="p-5 text-sm text-ink-300">
          <p className="font-display text-lg font-semibold text-ink-100">Automation</p>
          <p className="mt-2">Closing markets, finalizing resolutions and scoring entries are permissionless and clock-gated in the program, so any keeper (the UI, a script, or a MagicBlock Hydra crank) can drive the lifecycle without being trusted.</p>
        </Panel>
        <Panel className="p-5 text-sm text-ink-300">
          <p className="font-display text-lg font-semibold text-ink-100">Responsible design</p>
          <p className="mt-2">No real-money wagering: positions use non-redeemable play credits; packs cost devnet SOL only. All entities in Season 1 are fictional and demo numbers are labelled as such. Nothing here is investment advice or implies returns.</p>
        </Panel>
      </div>
    </div>
  );
}
