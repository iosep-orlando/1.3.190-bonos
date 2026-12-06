import { isInvestmentGrade, ratingLabel, type Rating } from "@/lib/ratings";
import type { BondStatus, CovenantStatus, OrderStatus } from "@/lib/types";

/** La calificación: grado de inversión en verde bosque; especulativo en latón. Siempre con el texto. */
export function RatingBadge({ rating }: { rating: Rating }) {
  const ig = isInvestmentGrade(rating);
  return (
    <span
      title={ig ? "Grado de inversión" : "Grado especulativo"}
      className={`inline-block rounded-sm border px-1.5 py-0.5 text-xs font-medium tabular ${ig ? "border-bosque/30 text-bosque" : "border-laton/50 text-aviso"}`}
    >
      {ratingLabel(rating)}
    </span>
  );
}

const STATUS: Record<BondStatus, [string, string]> = {
  offering: ["En licitación", "bg-laton/15 text-aviso"],
  issued: ["Vigente", "bg-bosque/10 text-bosque"],
  matured: ["Vencida", "bg-tinta/5 text-muted"],
  void: ["Desierta", "bg-tinta/5 text-muted"],
};

export function StatusBadge({ status }: { status: BondStatus }) {
  const [text, cls] = STATUS[status];
  return <span className={`inline-block rounded-sm px-1.5 py-0.5 text-xs font-medium ${cls}`}>{text}</span>;
}

const ORDER: Record<OrderStatus, [string, string]> = {
  pending: ["En el libro", "bg-laton/15 text-aviso"],
  allocated: ["Adjudicada", "bg-bosque/10 text-bosque"],
  rejected: ["Afuera del corte", "bg-tinta/5 text-muted"],
  cancelled: ["Retirada", "bg-tinta/5 text-muted"],
};

export function OrderBadge({ status }: { status: OrderStatus }) {
  const [text, cls] = ORDER[status];
  return <span className={`inline-block rounded-sm px-1.5 py-0.5 text-xs font-medium ${cls}`}>{text}</span>;
}

const COVENANT: Record<CovenantStatus, [string, string]> = {
  cumple: ["Cumple", "text-sube"],
  "en-revision": ["En revisión", "text-aviso"],
  incumple: ["Incumple", "text-baja"],
};

export function CovenantBadge({ status }: { status: CovenantStatus }) {
  const [text, cls] = COVENANT[status];
  return <span className={`text-sm font-medium ${cls}`}>{text}</span>;
}
