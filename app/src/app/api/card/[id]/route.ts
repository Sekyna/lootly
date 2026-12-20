// Metaplex-style JSON metadata for card template `id`. Onchain asset URIs point here.
import { CARD_TEMPLATES, categoryLabel, RARITIES } from "@/lib/lootly/catalog";

export async function GET(req: Request, ctx: RouteContext<"/api/card/[id]">) {
  const { id } = await ctx.params;
  const i = Number(id);
  const t = CARD_TEMPLATES[i];
  if (!Number.isInteger(i) || !t) return Response.json({ error: "unknown card" }, { status: 404 });
  const origin = new URL(req.url).origin;
  return Response.json({
    name: t.name,
    symbol: "LOOT",
    description: `${t.blurb} LOOTLY Season 1 (fictional entity).`,
    image: `${origin}/api/card/${i}/image`,
    attributes: [
      { trait_type: "Rarity", value: RARITIES[t.rarity] },
      { trait_type: "Category", value: categoryLabel(t.category) },
      { trait_type: "Kind", value: t.kind },
      { trait_type: "Season", value: "1" },
    ],
    properties: { files: [{ uri: `${origin}/api/card/${i}/image`, type: "image/svg+xml" }], category: "image" },
  });
}
