"use client";

import { createContext, useContext } from "react";
import type { MeDTO } from "../types";

// ---------------------------------------------------------------------------
// Estado global: quién está conectado (y con qué rol), o null si nadie. Lo
// carga el servidor una vez por página, en el layout raíz, y lo leen la
// cabecera y lo que cambia según quién mira (el botón de comprar, el
// aviso de completar el CBU) sin pedirlo cada uno.
// ---------------------------------------------------------------------------

const GlobalContext = createContext<{ me: MeDTO | null }>({ me: null });

export function GlobalProvider({ me, children }: { me: MeDTO | null; children: React.ReactNode }) {
  return <GlobalContext.Provider value={{ me }}>{children}</GlobalContext.Provider>;
}

export function useGlobal() {
  return useContext(GlobalContext);
}
