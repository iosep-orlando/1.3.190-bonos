import { ApiError, handle, readJson } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { deposit } from "@/lib/store/cash";
import { validateDeposit } from "@/lib/validation";

// Depósito simulado { amount } en la cuenta de efectivo (inversor).
export const POST = handle(async (request: Request) => {
  const caller = await requireUser();
  if (caller.role === "admin") throw new ApiError(403, "El admin no tiene cuenta de efectivo.");
  const amount = validateDeposit(await readJson(request));
  if (!amount.ok) throw new ApiError(400, amount.error);
  return Response.json({ cashCents: await deposit(caller.userId, amount.value) }, { status: 201 });
});
