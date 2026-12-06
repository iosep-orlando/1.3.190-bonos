import { handle } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { declareVoid } from "@/lib/store/book";

// Declarar desierta la licitación: no se emite y se liberan las órdenes (admin).
export const POST = handle(async (_request: Request, ctx: RouteContext<"/api/emisiones/[id]/desierta">) => {
  await requireAdmin();
  const { id } = await ctx.params;
  await declareVoid(id);
  return Response.json({ ok: true });
});
