import { handle, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { buy } from "@/lib/store/trading";

// Compra en el secundario { nominal, priceBp } (inversor).
export const POST = handle(async (request: Request, ctx: RouteContext<"/api/emisiones/[id]/comprar">) => {
  const caller = await requireUser();
  const { id } = await ctx.params;
  return Response.json(await buy(caller, id, await readJson(request)), { status: 201 });
});
