"use client";

import { formatMonth } from "@/lib/format";
import { formatUSDShort } from "@/lib/money";
import LineChart from "./LineChart";

export default function PortfolioChart({ history }: { history: { month: string; valueCents: number; cashCents: number }[] }) {
  if (history.every((h) => h.valueCents + h.cashCents === 0)) return <p className="text-sm text-muted">Cuando deposites y compres, acá vas a ver cómo cambia tu patrimonio.</p>;
  return (
    <LineChart
      label="Patrimonio (bonos a precio de mercado más efectivo) a fin de cada mes"
      points={history.map((h) => ({ x: h.month, y: h.valueCents + h.cashCents }))}
      format={(y) => formatUSDShort(y)}
      formatX={formatMonth}
    />
  );
}
