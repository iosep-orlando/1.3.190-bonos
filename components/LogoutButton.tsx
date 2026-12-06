"use client";

import { api } from "@/lib/fetcher";

export default function LogoutButton() {
  async function logout() {
    await api("/api/auth/logout", { method: "POST" });
    // Carga completa a propósito: la cabecera del layout raíz vuelve a leer la sesión.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/");
  }
  return (
    <button type="button" onClick={logout} className="rounded-md border border-crema/30 px-3 py-1.5 font-medium text-crema hover:border-crema">
      Cerrar sesión
    </button>
  );
}
