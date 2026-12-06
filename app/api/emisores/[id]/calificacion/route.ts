import { ApiError, handle, readJson } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { changeRating } from "@/lib/store/market";
import { validateRatingChange } from "@/lib/validation";

// Cambio de calificación { rating, note } (admin): avisa a los tenedores.
export const POST = handle(async (request: Request, ctx: RouteContext<"/api/emisores/[id]/calificacion">) => {
  await requireAdmin();
  const { id } = await ctx.params;
  const input = validateRatingChange(await readJson(request));
  if (!input.ok) throw new ApiError(400, input.error);
  return Response.json(await changeRating(id, input.value.rating, input.value.note));
});
