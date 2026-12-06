"use client";

import { useSyncExternalStore } from "react";

const STEP = 15_000;
const subscribe = (onChange: () => void) => {
  const id = setInterval(onChange, STEP);
  return () => clearInterval(id);
};
// La hora redondeada a 15 s: el mismo valor entre ticks, así React no re-renderiza de más.
const getSnapshot = () => Math.floor(Date.now() / STEP) * STEP;
// En el servidor no se sabe la hora del navegador.
const getServerSnapshot = () => null;

/** La hora del navegador, actualizada cada 15 segundos (null al renderizar en el servidor). */
export function useNow(): number | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
