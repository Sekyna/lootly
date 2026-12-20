// Seed markets and tournaments. All entities are fictional; numbers are demo values.
// Used by DemoService and by scripts/seed-devnet.ts (which creates the same markets onchain).
import type { MarketMeta } from "./types";

export interface MarketSeed {
  slug: string;
  category: number;
  title: string;
  /** Offsets in seconds from "now" at seeding time. */
  openIn: number;
  closeIn: number;
  meta: MarketMeta;
  demo: { yes: number; no: number; yesCount: number; noCount: number; resolved?: 1 | 2 };
}

const H = 3600, D = 86400;

export const MARKET_SEEDS: MarketSeed[] = [
  {
    slug: "nova-vs-choir", category: 0, openIn: -2 * D, closeIn: 3 * D,
    title: "Nova Vale out-streams The Midnight Choir this week?",
    meta: {
      description: "Head-to-head weekly streaming race between two fictional artists on the LOOTLY demo chart.",
      criteria: "YES if Nova Vale's weekly stream count is strictly greater than The Midnight Choir's for the week ending at close. NO otherwise (ties resolve NO).",
      source: "LOOTLY Demo Chart (fictional dataset published by the resolver as evidence JSON).",
      tags: ["head-to-head", "weekly"],
    },
    demo: { yes: 4200, no: 3100, yesCount: 61, noCount: 44 },
  },
  {
    slug: "vortex-apex-finals", category: 1, openIn: -1 * D, closeIn: 20 * 60,
    title: "Team Vortex wins the Apex Circuit Finals?",
    meta: {
      description: "Fictional esports grand final. Closes before the first map begins.",
      criteria: "YES if Team Vortex is declared champion of the Apex Circuit Finals. NO if any other team wins. VOID if the event is cancelled.",
      source: "Apex Circuit official results page (fictional). Evidence URI posted at resolution.",
      tags: ["finals", "closing soon"],
    },
    demo: { yes: 2600, no: 2900, yesCount: 38, noCount: 47 },
  },
  {
    slug: "pixelpilot-1m", category: 4, openIn: -3 * D, closeIn: 5 * D,
    title: "PixelPilot crosses 1M followers by Sunday?",
    meta: {
      description: "Creator milestone challenge for a fictional streamer currently around 940k followers.",
      criteria: "YES if the follower count shown on PixelPilot's profile is ≥ 1,000,000 at close time. NO otherwise.",
      source: "Snapshot of the creator profile captured by the resolver at close.",
      tags: ["milestone"],
    },
    demo: { yes: 1800, no: 3400, yesCount: 29, noCount: 52 },
  },
  {
    slug: "starfall-vs-neon", category: 2, openIn: -1 * D, closeIn: 2 * D,
    title: "Starfall Saga beats Neon Drift on social engagement?",
    meta: {
      description: "Which fictional franchise generates more engagement (likes + reposts + replies) across tracked hashtags this week.",
      criteria: "YES if #StarfallSaga total engagement > #NeonDrift total engagement over the window. NO otherwise.",
      source: "LOOTLY social adapter (demo dataset); production would use a verified data provider.",
      tags: ["franchise", "engagement"],
    },
    demo: { yes: 5100, no: 2300, yesCount: 77, noCount: 30 },
  },
  {
    slug: "danceloop-top10", category: 6, openIn: -6 * H, closeIn: 30 * H,
    title: "#DanceLoop stays in the top-10 trends for 48 hours?",
    meta: {
      description: "Viral-trend endurance market for a fictional dance challenge.",
      criteria: "YES if #DanceLoop appears in the top-10 trending list in every hourly snapshot for 48 consecutive hours before close.",
      source: "Hourly trend snapshots archived by the resolver (demo).",
      tags: ["viral"],
    },
    demo: { yes: 900, no: 1500, yesCount: 18, noCount: 25 },
  },
  {
    slug: "grand-slam-distance", category: 5, openIn: 6 * H, closeIn: 3 * D,
    title: "Grand Slam Showdown main event goes the distance?",
    meta: {
      description: "Sports-entertainment spectacle. Market opens six hours before the card.",
      criteria: "YES if the main event ends by decision after all scheduled rounds. NO for any finish before the final bell.",
      source: "Official event result (fictional).",
      tags: ["upcoming"],
    },
    demo: { yes: 0, no: 0, yesCount: 0, noCount: 0 },
  },
  {
    slug: "ratio-wars-meme", category: 3, openIn: -5 * D, closeIn: -2 * H,
    title: "Ratio Wars becomes the meme of the month?",
    meta: {
      description: "Internet-culture market. Closed and awaiting the resolver's proposal.",
      criteria: "YES if 'Ratio Wars' tops the LOOTLY community meme poll for the month.",
      source: "LOOTLY community poll results (demo).",
      tags: ["awaiting resolution"],
    },
    demo: { yes: 3300, no: 1200, yesCount: 52, noCount: 21 },
  },
  {
    slug: "kaida-encore", category: 0, openIn: -9 * D, closeIn: -2 * D,
    title: "Kaida Moon announces an encore tour date?",
    meta: {
      description: "Resolved demo market shown for the settlement record.",
      criteria: "YES if a new tour date is announced on the artist's official channel before close.",
      source: "Artist's official announcement (fictional).",
      tags: ["resolved"],
    },
    demo: { yes: 2800, no: 1900, yesCount: 40, noCount: 33, resolved: 1 },
  },
];

export interface TournamentSeed {
  name: string;
  format: number;
  privatePicks: boolean;
  startIn: number;
  endIn: number;
  entryFee: number;
  bonusPrize: number;
  markets: string[]; // slugs
}

export const TOURNAMENT_SEEDS: TournamentSeed[] = [
  { name: "Quick Match: Finals Night", format: 0, privatePicks: false, startIn: -H, endIn: 2 * H, entryFee: 25, bonusPrize: 500, markets: ["vortex-apex-finals", "danceloop-top10"] },
  { name: "Daily Circuit: Culture Sweep", format: 1, privatePicks: false, startIn: -2 * H, endIn: D, entryFee: 50, bonusPrize: 1000, markets: ["nova-vs-choir", "starfall-vs-neon", "danceloop-top10"] },
  { name: "Blind Picks: Creator Week", format: 3, privatePicks: true, startIn: -H, endIn: 5 * D, entryFee: 40, bonusPrize: 800, markets: ["pixelpilot-1m", "nova-vs-choir"] },
  { name: "Weekly Championship S1", format: 2, privatePicks: false, startIn: D, endIn: 8 * D, entryFee: 100, bonusPrize: 2500, markets: ["grand-slam-distance", "starfall-vs-neon", "pixelpilot-1m"] },
];

export const TOURNAMENT_FORMATS = ["Quick Match", "Daily Circuit", "Weekly Championship", "Special Event"];
