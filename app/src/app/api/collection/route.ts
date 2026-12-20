export async function GET(req: Request) {
  const origin = new URL(req.url).origin;
  return Response.json({
    name: "LOOTLY Season 1",
    symbol: "LOOT",
    description: "Collectible cards from LOOTLY packs. Every card is drawn with MagicBlock VRF. All entities are fictional.",
    image: `${origin}/api/card/24/image`,
  });
}
