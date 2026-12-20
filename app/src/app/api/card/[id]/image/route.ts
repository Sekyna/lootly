import { CARD_TEMPLATES } from "@/lib/lootly/catalog";
import { cardSvg } from "@/lib/lootly/card-svg";

export async function GET(_req: Request, ctx: RouteContext<"/api/card/[id]/image">) {
  const { id } = await ctx.params;
  const i = Number(id);
  if (!Number.isInteger(i) || !CARD_TEMPLATES[i]) return new Response("not found", { status: 404 });
  return new Response(cardSvg(i), { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=86400, immutable" } });
}
