import { handle, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { markRead, myAlerts, saveSettings } from "@/lib/store/alerts";

// GET: mis alertas y mis ajustes. POST { id | "all" }: marcar como leída.
// PUT { priceMove, maxIssuerWeight }: los umbrales de aviso.
export const GET = handle(async () => Response.json(await myAlerts(await requireUser())));

export const POST = handle(async (request: Request) => {
  const caller = await requireUser();
  const body = await readJson(request);
  await markRead(caller, body.id === "all" ? "all" : String(body.id ?? ""));
  return Response.json({ ok: true });
});

export const PUT = handle(async (request: Request) => {
  const caller = await requireUser();
  return Response.json({ settings: await saveSettings(caller, await readJson(request)) });
});
