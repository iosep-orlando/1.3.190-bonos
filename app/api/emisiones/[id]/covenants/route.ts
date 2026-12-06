import { ApiError, handle, readJson } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { setCovenant } from "@/lib/store/market";
import { validateCovenant } from "@/lib/validation";

// Estado de un covenant { index, status } (admin).
export const POST = handle(async (request: Request, ctx: RouteContext<"/api/emisiones/[id]/covenants">) => {
  await requireAdmin();
  const { id } = await ctx.params;
  const input = validateCovenant(await readJson(request));
  if (!input.ok) throw new ApiError(400, input.error);
  await setCovenant(id, input.value.index, input.value.status);
  return Response.json({ ok: true });
});
