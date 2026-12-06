import { handle } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { portfolio } from "@/lib/store/portfolio";

// El tablero del inversor: efectivo, tenencias, próximos cobros, historia.
export const GET = handle(async () => Response.json(await portfolio(await requireUser())));
