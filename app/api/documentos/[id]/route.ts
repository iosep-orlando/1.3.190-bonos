import { handle } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { download } from "@/lib/store/documents";

// Descarga de un documento, con control de acceso (lib/store/documents.ts).
export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/documentos/[id]">) => {
  const caller = await requireUser();
  const { id } = await ctx.params;
  const { doc, body, contentType } = await download(caller, id);
  return new Response(new Uint8Array(body), {
    headers: {
      "content-type": contentType,
      "content-disposition": `inline; filename="${doc.filename.replace(/[^\w.-]/g, "_")}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
});
