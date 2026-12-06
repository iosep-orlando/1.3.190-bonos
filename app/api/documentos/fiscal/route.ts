import { handle, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { generateFiscal } from "@/lib/store/documents";

// Genera la constancia de cobros de un año { year } (inversor).
export const POST = handle(async (request: Request) => {
  const caller = await requireUser();
  const body = await readJson(request);
  return Response.json({ document: await generateFiscal(caller, Number(body.year)) }, { status: 201 });
});
