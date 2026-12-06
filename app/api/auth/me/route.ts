import { requireUser } from "@/lib/auth";
import { handle } from "@/lib/api";
import { getMe } from "@/lib/store/profile";

// Quién soy: lo lee el GlobalContext.
export const GET = handle(async () => Response.json(await getMe(await requireUser())));
