import { notFound, redirect } from "next/navigation";
import { AuthError, requireUser, type Caller } from "./auth";

/** Para las páginas del servidor: el usuario de la sesión, o al login. */
export async function pageUser(next?: string): Promise<Caller> {
  try {
    return await requireUser();
  } catch (error) {
    // `sinSesion=1`: proxy.ts borra la cookie antes de mostrar el login. Sin
    // esto, una sesión con la firma bien pero de un usuario que ya no existe
    // (por ejemplo, después de vaciar la base) daba vueltas entre el login y
    // la página.
    if (error instanceof AuthError) redirect(`/login?sinSesion=1${next ? `&next=${encodeURIComponent(next)}` : ""}`);
    throw error;
  }
}

/**
 * Las páginas de /admin. proxy.ts ya frena a los inversores con el rol del
 * JWT; acá se confirma con la base. Un inversor ve un 404.
 */
export async function pageAdmin(): Promise<Caller> {
  const caller = await pageUser();
  if (caller.role !== "admin") notFound();
  return caller;
}
