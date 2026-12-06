import { ApiError, handle, readJson } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { getReferenceBp, setReferenceBp } from "@/lib/store/bonds";
import { validateReference } from "@/lib/validation";

// La tasa de referencia de las ON variables: GET público, POST { rate } admin.
export const GET = handle(async () => Response.json({ rateBp: await getReferenceBp() }));

export const POST = handle(async (request: Request) => {
  await requireAdmin();
  const rate = validateReference(await readJson(request));
  if (!rate.ok) throw new ApiError(400, rate.error);
  return Response.json({ rateBp: await setReferenceBp(rate.value) });
});
