"use client";

import { timeLeft } from "@/lib/format";
import { useNow } from "@/lib/use-now";

/** "faltan 2 d 3 h", que se actualiza solo. */
export default function Countdown({ to }: { to: string }) {
  const now = useNow();
  if (now === null) return <span>&nbsp;</span>;
  const ms = new Date(to).getTime() - now;
  return <span>{ms > 0 ? `faltan ${timeLeft(ms)}` : "cerrada"}</span>;
}
