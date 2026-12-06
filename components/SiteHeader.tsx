import Link from "next/link";
import type { MeDTO } from "@/lib/types";
import LogoutButton from "./LogoutButton";
import NavLink from "./NavLink";

/** La cabecera como membrete: banda verde bosque con el nombre en serif. */
export default function SiteHeader({ me, unread }: { me: MeDTO | null; unread: number }) {
  return (
    <header className="bg-bosque text-crema">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-6 px-5">
        <Link href="/" className="flex items-baseline gap-2">
          <span className="titulo text-2xl italic">Lenga</span>
          <span className="hidden text-xs text-crema/70 sm:inline">Renta fija</span>
        </Link>
        <nav aria-label="Principal" className="flex items-center gap-1 text-sm">
          <NavLink href="/">Mercado</NavLink>
          {me?.role === "user" && (
            <>
              <NavLink href="/cartera">Cartera</NavLink>
              <NavLink href="/alertas">
                Alertas
                {unread > 0 && <span className="ml-1.5 rounded-full bg-laton px-1.5 text-xs text-white tabular">{unread}</span>}
              </NavLink>
              <NavLink href="/documentos">Documentos</NavLink>
            </>
          )}
          {me?.role === "admin" && (
            <>
              <NavLink href="/admin">Emisiones</NavLink>
              <NavLink href="/admin/emisores">Emisores</NavLink>
            </>
          )}
          {me ? (
            <span className="ml-3 flex items-center gap-3 border-l border-crema/20 pl-4">
              <span className="hidden max-w-48 truncate text-crema/70 lg:inline">{me.email}</span>
              <LogoutButton />
            </span>
          ) : (
            <Link href="/login" className="ml-3 rounded-md bg-crema px-3.5 py-1.5 font-medium text-bosque hover:bg-white">
              Entrar
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
