import { ApiError, handle, readJson } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { createBond, listAllBonds, screen } from "@/lib/store/bonds";
import { parseScreener } from "@/lib/screener";
import { validateBond } from "@/lib/validation";

// GET: el screener (público), con los mismos filtros que la página
// (?calificacion=A-&tirMin=6&plazo=medio&sector=Energía&orden=tir); el admin
// recibe todas las emisiones con ?todas=1. POST: alta de una emisión (admin).
export const GET = handle(async (request: Request) => {
  const params = new URL(request.url).searchParams;
  if (params.get("todas") === "1") {
    await requireAdmin();
    return Response.json({ bonds: await listAllBonds() });
  }
  return Response.json(await screen(parseScreener(Object.fromEntries(params.entries()))));
});

export const POST = handle(async (request: Request) => {
  await requireAdmin();
  const input = validateBond(await readJson(request), new Date());
  if (!input.ok) throw new ApiError(400, input.error);
  return Response.json({ bond: await createBond(input.value) }, { status: 201 });
});
