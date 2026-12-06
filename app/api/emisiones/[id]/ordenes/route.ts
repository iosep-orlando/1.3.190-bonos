import { handle, readJson } from "@/lib/api";
import { requireAdmin, requireUser } from "@/lib/auth";
import { bookOf, placeOrder } from "@/lib/store/book";

// GET: el libro de órdenes con la demanda por tasa (admin).
// POST: una orden en la licitación { nominal, bid } (inversor).
export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/emisiones/[id]/ordenes">) => {
  await requireAdmin();
  const { id } = await ctx.params;
  return Response.json(await bookOf(id));
});

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/emisiones/[id]/ordenes">) => {
  const caller = await requireUser();
  const { id } = await ctx.params;
  return Response.json({ order: await placeOrder(caller, id, await readJson(request)) }, { status: 201 });
});
