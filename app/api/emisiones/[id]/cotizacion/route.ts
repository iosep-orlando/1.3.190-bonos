import { ApiError, handle } from "@/lib/api";
import { getBondDoc, getReferenceBp } from "@/lib/store/bonds";
import { quote } from "@/lib/store/trading";
import { validateBuy } from "@/lib/validation";

// Cuánto costaría hoy un nominal: precio limpio + interés corrido (público).
export const GET = handle(async (request: Request, ctx: RouteContext<"/api/emisiones/[id]/cotizacion">) => {
  const { id } = await ctx.params;
  const nominal = validateBuy({ nominal: new URL(request.url).searchParams.get("nominal") ?? "" });
  if (!nominal.ok) throw new ApiError(400, nominal.error);
  return Response.json(quote(await getBondDoc(id), nominal.value, await getReferenceBp(), new Date()));
});
