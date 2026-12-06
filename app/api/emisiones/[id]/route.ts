import { handle } from "@/lib/api";
import { getBond, getBondDoc, priceHistory } from "@/lib/store/bonds";

// La ficha de una emisión con su historial de precios (público).
export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/emisiones/[id]">) => {
  const { id } = await ctx.params;
  const bond = await getBond(id);
  return Response.json({ bond, prices: await priceHistory((await getBondDoc(id))._id) });
});
