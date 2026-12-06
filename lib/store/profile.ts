import type { Caller } from "../auth";
import type { MeDTO } from "../types";

export async function getMe(caller: Caller): Promise<MeDTO> {
  return { id: caller.userId.toString(), email: caller.email, name: caller.name, role: caller.role };
}
