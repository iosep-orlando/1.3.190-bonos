import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/jwt";
import { homeFor } from "@/lib/next-url";

// proxy.ts (el sustituto de middleware.ts en Next.js 16): antes de cada
// página privada mira la sesión, sin base de datos, para que sea rápido.
// Las páginas y la API vuelven a comprobar el rol contra la base: la
// comprobación de verdad siempre es en el servidor.
//
//   /cartera, /alertas,
//   /documentos             con sesión de inversor (el admin va a /admin)
//   /admin/…                solo admin (un inversor va a /cartera)
//   /login                  sin sesión (con sesión, al inicio de su rol)
//   /, /bonos/…             públicas: no pasan por aquí
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const jwt = request.cookies.get(SESSION_COOKIE)?.value;
  const session = jwt ? await verifySession(jwt) : null;

  const redirect = (to: string) => {
    const response = NextResponse.redirect(new URL(to, request.url));
    if (jwt && !session) response.cookies.delete(SESSION_COOKIE); // vencida o alterada
    return response;
  };

  if (pathname === "/login") {
    // La página dijo que la sesión no sirve (el usuario no existe): se borra y se muestra el login.
    if (request.nextUrl.searchParams.get("sinSesion") === "1") {
      const response = NextResponse.next();
      if (jwt) response.cookies.delete(SESSION_COOKIE);
      return response;
    }
    return session ? redirect(homeFor(session.role)) : NextResponse.next();
  }
  if (!session) return redirect(`/login?next=${encodeURIComponent(pathname + search)}`);
  if (pathname.startsWith("/admin") && session.role !== "admin") return redirect(homeFor(session.role));
  if (!pathname.startsWith("/admin") && session.role !== "user") return redirect(homeFor(session.role));
  return NextResponse.next();
}

export const config = {
  matcher: ["/login", "/cartera", "/alertas", "/documentos", "/admin", "/admin/:path*"],
};
