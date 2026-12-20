// LOOTLY Season 1 catalog. Every artist, team, creator and franchise is FICTIONAL.
export const RARITIES = ["Common", "Uncommon", "Rare", "Epic", "Legendary", "Mythic"] as const;
export type Rarity = (typeof RARITIES)[number];
export const RARITY_COLORS = ["#8A93A6", "#3DDC97", "#4EA8FF", "#A878FF", "#F5C451", "#FF4FA3"];

export const CATEGORIES = [
  { id: 0, slug: "music", label: "Music" },
  { id: 1, slug: "esports", label: "Esports" },
  { id: 2, slug: "gaming", label: "Gaming" },
  { id: 3, slug: "internet", label: "Internet culture" },
  { id: 4, slug: "creators", label: "Creators" },
  { id: 5, slug: "sports", label: "Sports entertainment" },
  { id: 6, slug: "viral", label: "Viral trends" },
] as const;
export const categoryLabel = (id: number) => CATEGORIES.find((c) => c.id === id)?.label ?? "Other";

export const CARD_KINDS = ["Artist", "Team", "Event", "Creator", "Moment"] as const;

export interface CardTemplateDef {
  name: string;
  rarity: number;
  category: number; // CATEGORIES id
  kind: (typeof CARD_KINDS)[number];
  blurb: string;
}

export const CARD_TEMPLATES: CardTemplateDef[] = [
  // Common (0)
  { name: "Nova Vale", rarity: 0, category: 0, kind: "Artist", blurb: "Synth-pop newcomer with a cult following." },
  { name: "Echo Rangers", rarity: 0, category: 1, kind: "Team", blurb: "Scrappy squad known for late-game comebacks." },
  { name: "PixelPilot", rarity: 0, category: 4, kind: "Creator", blurb: "Speedrun streamer, frame-perfect on a good day." },
  { name: "Loop Season", rarity: 0, category: 6, kind: "Moment", blurb: "The week every feed was one dance." },
  { name: "Rookie Draft Night", rarity: 0, category: 5, kind: "Event", blurb: "Where every legend starts." },
  { name: "Lo-Fi Lantern", rarity: 0, category: 0, kind: "Artist", blurb: "Beats to study and stream to." },
  { name: "Patch Day", rarity: 0, category: 2, kind: "Moment", blurb: "Balance changes, broken metas." },
  { name: "Meme Courier", rarity: 0, category: 3, kind: "Creator", blurb: "First to every format." },
  // Uncommon (1)
  { name: "The Midnight Choir", rarity: 1, category: 0, kind: "Artist", blurb: "Gothic harmonies, sold-out residencies." },
  { name: "Team Vortex", rarity: 1, category: 1, kind: "Team", blurb: "Aggressive early pressure, title contenders." },
  { name: "Neon Drift", rarity: 1, category: 2, kind: "Event", blurb: "Night-city racer with a rabid modding scene." },
  { name: "Clipstorm", rarity: 1, category: 4, kind: "Creator", blurb: "Highlights editor turned headliner." },
  { name: "Ratio Wars", rarity: 1, category: 3, kind: "Moment", blurb: "The quote-tweet heard round the world." },
  { name: "Ring Royale", rarity: 1, category: 5, kind: "Event", blurb: "Spectacle first, rules second." },
  // Rare (2)
  { name: "Starfall Saga", rarity: 2, category: 2, kind: "Event", blurb: "Open-world epic, fan-theory engine." },
  { name: "Aurora Kings", rarity: 2, category: 1, kind: "Team", blurb: "Three-time regional champions." },
  { name: "Velvet Static", rarity: 2, category: 0, kind: "Artist", blurb: "Shoegaze revival, stadium sized." },
  { name: "Unboxing Hour", rarity: 2, category: 4, kind: "Creator", blurb: "Twelve million watched a box open." },
  { name: "The Great Server Crash", rarity: 2, category: 6, kind: "Moment", blurb: "Launch day, legendary queue." },
  // Epic (3)
  { name: "Grand Slam Showdown", rarity: 3, category: 5, kind: "Event", blurb: "The main event nobody saw coming." },
  { name: "Crown of Apex", rarity: 3, category: 1, kind: "Event", blurb: "The Apex Circuit trophy, up close." },
  { name: "Kaida Moon", rarity: 3, category: 0, kind: "Artist", blurb: "Genre-less, chart-proof." },
  // Legendary (4)
  { name: "The Perfect Run", rarity: 4, category: 2, kind: "Moment", blurb: "A world record, live, untouched." },
  { name: "Encore at Dawn", rarity: 4, category: 0, kind: "Moment", blurb: "The set that went until sunrise." },
  // Mythic (5)
  { name: "Origin Frame", rarity: 5, category: 3, kind: "Moment", blurb: "The first meme of the season. One of a kind feel." },
];

export const DEFAULT_PACKS = [
  { id: 0, name: "Starter Pack", tagline: "Three cards to begin your collection", priceLamports: 10_000_000, cards: 3, weights: [6500, 2300, 900, 250, 45, 5] },
  { id: 1, name: "Arena Pack", tagline: "Five cards, boosted Rare+ odds", priceLamports: 50_000_000, cards: 5, weights: [4500, 3000, 1600, 700, 180, 20] },
];
