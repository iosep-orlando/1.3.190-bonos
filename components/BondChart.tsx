"use client";

import { formatDate } from "@/lib/format";
import { formatPrice } from "@/lib/money";
import LineChart from "./LineChart";

export default function BondChart({ prices }: { prices: { at: string; priceBp: number }[] }) {
  return (
    <LineChart
      label="Precio limpio en el tiempo, por cada 100 de nominal"
      points={prices.map((p) => ({ x: p.at, y: p.priceBp }))}
      format={(y) => formatPrice(Math.round(y))}
      formatX={(x) => formatDate(x)}
      baseline={{ y: 10_000, label: "Par (100)" }}
    />
  );
}
