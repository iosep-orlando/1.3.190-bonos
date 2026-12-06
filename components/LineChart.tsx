"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";

/**
 * Una serie en el tiempo (precio de una emisión, valor de la cartera): línea
 * de 2 px, grilla tenue, eje con 3–4 marcas y un cursor con el valor al
 * pasar el mouse (o con las flechas del teclado).
 */
export default function LineChart({
  points,
  format,
  formatX,
  height = 180,
  label,
  baseline,
}: {
  points: { x: string; y: number }[];
  format: (y: number) => string;
  formatX: (x: string) => string;
  height?: number;
  label: string;
  /** Una referencia horizontal (la par, por ejemplo). */
  baseline?: { y: number; label: string };
}) {
  const id = useId();
  const [hover, setHover] = useState<number | null>(null);
  // El ancho real en píxeles: así el texto del eje mide siempre 11 px, en el celular y en la compu.
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setW(Math.max(280, Math.round(entry.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  if (points.length === 0) return <p className="text-sm text-muted">Todavía no hay datos.</p>;

  const H = height;
  const pad = { l: 8, r: 78, t: 14, b: 24 };
  const ys = points.map((p) => p.y).concat(baseline ? [baseline.y] : []);
  let min = Math.min(...ys);
  let max = Math.max(...ys);
  if (min === max) {
    min -= Math.abs(min) * 0.02 || 1;
    max += Math.abs(max) * 0.02 || 1;
  }
  const span = max - min;
  min -= span * 0.1;
  max += span * 0.1;
  const x = (i: number) => pad.l + (points.length === 1 ? (W - pad.l - pad.r) / 2 : (i * (W - pad.l - pad.r)) / (points.length - 1));
  const y = (v: number) => pad.t + ((max - v) * (H - pad.t - pad.b)) / (max - min);
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`).join(" ");
  const ticks = [max - (max - min) * 0.1, (max + min) / 2, min + (max - min) * 0.1];
  const xTicks = points.length > 2 ? [0, Math.floor((points.length - 1) / 2), points.length - 1] : points.map((_, i) => i);
  const last = points.length - 1;
  const active = hover ?? last;

  function move(clientX: number, rect: DOMRect) {
    const rel = ((clientX - rect.left) / rect.width) * W;
    let best = 0;
    for (let i = 0; i < points.length; i++) if (Math.abs(x(i) - rel) < Math.abs(x(best) - rel)) best = i;
    setHover(best);
  }

  return (
    <figure ref={box}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        className="block max-w-full touch-none select-none"
        role="img"
        aria-labelledby={`${id}-t`}
        tabIndex={0}
        onMouseMove={(e) => move(e.clientX, e.currentTarget.getBoundingClientRect())}
        onMouseLeave={() => setHover(null)}
        onTouchMove={(e) => move(e.touches[0].clientX, e.currentTarget.getBoundingClientRect())}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setHover(Math.max(0, active - 1));
          if (e.key === "ArrowRight") setHover(Math.min(last, active + 1));
        }}
      >
        <title id={`${id}-t`}>{label}</title>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--color-line)" strokeWidth={1} />
            <text x={W - pad.r + 8} y={y(t) + 4} fontSize={11} fill="var(--color-muted)">
              {format(t)}
            </text>
          </g>
        ))}
        {baseline && (
          <g>
            <line x1={pad.l} x2={W - pad.r} y1={y(baseline.y)} y2={y(baseline.y)} stroke="var(--color-laton)" strokeDasharray="3 4" strokeWidth={1} />
            <text x={W - pad.r - 4} y={y(baseline.y) - 5} fontSize={11} fill="var(--color-aviso)" textAnchor="end">
              {baseline.label}
            </text>
          </g>
        )}
        {xTicks.map((i) => (
          <text key={i} x={x(i)} y={H - 6} fontSize={11} fill="var(--color-muted)" textAnchor={i === 0 ? "start" : i === last ? "end" : "middle"}>
            {formatX(points[i].x)}
          </text>
        ))}
        <path d={path} fill="none" stroke="var(--color-bosque)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        <line x1={x(active)} x2={x(active)} y1={pad.t} y2={H - pad.b} stroke="var(--color-tinta)" strokeOpacity={hover === null ? 0 : 0.25} />
        <circle cx={x(active)} cy={y(points[active].y)} r={4.5} fill="var(--color-bosque)" stroke="var(--color-papel)" strokeWidth={2} />
      </svg>
      <figcaption className="mt-1 text-sm tabular" aria-live="polite">
        <span className="text-muted">{formatX(points[active].x)}: </span>
        <span className="font-medium">{format(points[active].y)}</span>
      </figcaption>
    </figure>
  );
}
