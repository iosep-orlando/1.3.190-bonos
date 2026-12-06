import { ApiError, handle, readJson } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { setPrice } from "@/lib/store/market";
import { validatePrice } from "@/lib/validation";

// Nuevo precio de mercado { price: "98,75" } (admin): recalcula la TIR y avisa a los tenedores.
export const POST = handle(async (request: Request, ctx: RouteContext<"/api/emisiones/[id]/precio">) => {
  await requireAdmin();
  const { id } = await ctx.params;
  const price = validatePrice(await readJson(request));
  if (!price.ok) throw new ApiError(400, price.error);
  return Response.json(await setPrice(id, price.value));
});
