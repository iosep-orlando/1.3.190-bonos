import { handle } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { cancelOrder } from "@/lib/store/book";

// Retirar una orden mientras la licitación sigue abierta (su dueño).
export const DELETE = handle(async (_request: Request, ctx: RouteContext<"/api/ordenes/[id]">) => {
  const caller = await requireUser();
  const { id } = await ctx.params;
  await cancelOrder(caller, id);
  return Response.json({ ok: true });
});
