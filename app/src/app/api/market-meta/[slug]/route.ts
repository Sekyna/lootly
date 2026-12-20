// Off-chain, non-authoritative market descriptions referenced by Market.criteria_uri.
// Validated server-side; a production deployment would back this with Supabase/storage.
import { MARKET_SEEDS } from "@/lib/data/seeds";

export async function GET(_req: Request, ctx: RouteContext<"/api/market-meta/[slug]">) {
  const { slug } = await ctx.params;
  if (!/^[a-z0-9-]{1,48}$/.test(slug)) return Response.json({ error: "bad slug" }, { status: 400 });
  const s = MARKET_SEEDS.find((m) => m.slug === slug);
  if (!s) return Response.json({ error: "unknown market" }, { status: 404 });
  return Response.json({ title: s.title, ...s.meta, demoData: true });
}
