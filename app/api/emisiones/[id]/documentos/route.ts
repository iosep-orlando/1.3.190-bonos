import { ApiError, handle } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { uploadBondDocument } from "@/lib/store/documents";

// Subir un PDF a la emisión (multipart: category, title, file) (admin).
export const POST = handle(async (request: Request, ctx: RouteContext<"/api/emisiones/[id]/documentos">) => {
  await requireAdmin();
  const { id } = await ctx.params;
  const form = await request.formData().catch(() => {
    throw new ApiError(400, "Mandá el archivo como formulario (multipart).");
  });
  const file = form.get("file");
  return Response.json({ document: await uploadBondDocument(id, form.get("category"), form.get("title"), file instanceof File ? file : null) }, { status: 201 });
});
