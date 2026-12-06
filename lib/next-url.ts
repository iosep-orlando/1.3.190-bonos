import type { Role } from "./types";

/** La página de inicio de cada rol. */
export function homeFor(role: Role): string {
  return role === "admin" ? "/admin" : "/cartera";
}

const USER_PAGES = /^\/(bonos|cartera|alertas|documentos)(\/|\?|$)|^\/(\?|$)/;
const ADMIN_PAGES = /^\/(admin|bonos)(\/|\?|$)|^\/(\?|$)/;

/**
 * Adónde ir después de entrar: el `next` que dejó proxy.ts (o el botón
 * «Invertir» de una emisión), solo si es una página de la app que le toca
 * al rol, y nunca otra web (sería un redireccionador abierto).
 */
export function safeNext(next: unknown, role: Role): string {
  if (typeof next !== "string" || next.startsWith("//")) return homeFor(role);
  return (role === "admin" ? ADMIN_PAGES : USER_PAGES).test(next) ? next : homeFor(role);
}
