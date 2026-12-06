import { ApiError, handle, readJson } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { createIssuer, listIssuers } from "@/lib/store/bonds";
import { validateIssuer } from "@/lib/validation";

// GET: los emisores (público). POST: alta de un emisor (admin).
export const GET = handle(async () => Response.json({ issuers: await listIssuers() }));

export const POST = handle(async (request: Request) => {
  await requireAdmin();
  const input = validateIssuer(await readJson(request));
  if (!input.ok) throw new ApiError(400, input.error);
  return Response.json({ issuer: await createIssuer(input.value) }, { status: 201 });
});
