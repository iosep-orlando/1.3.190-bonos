// Tipos que comparten el servidor y el navegador (los DTO de la API).
// Dinero en centavos de dólar; tasas y precios en puntos básicos; fechas en ISO.

import type { Rating, Sector } from "./ratings";

export type Role = "admin" | "user";

export interface MeDTO {
  id: string;
  email: string;
  name: string;
  role: Role;
}

/** fixed: cupón fijo · floating: tasa de referencia + margen. */
export type CouponType = "fixed" | "floating";

/**
 * offering: en licitación (se reciben órdenes) · issued: emitida, cotiza y
 * paga · matured: vencida y pagada · void: desierta (no se adjudicó nada).
 */
export type BondStatus = "offering" | "issued" | "matured" | "void";

export interface IssuerDTO {
  id: string;
  name: string;
  sector: Sector;
  rating: Rating;
  description: string;
  ratingHistory: { rating: Rating; at: string; note: string }[];
}

export interface BondDTO {
  id: string;
  ticker: string;
  name: string;
  issuerId: string;
  issuerName: string;
  sector: Sector;
  rating: Rating;
  couponType: CouponType;
  /** Fija: la tasa del cupón. Variable: el margen sobre la referencia. null hasta adjudicar. */
  rateBp: number | null;
  frequencyMonths: number;
  termMonths: number;
  amountCents: number;
  issuedCents: number;
  minOrderCents: number;
  offerEnd: string;
  issueDate: string | null;
  maturity: string | null;
  status: BondStatus;
  /** Precio limpio en pb de la par (10000 = 100 %). */
  priceBp: number | null;
  ytmBp: number | null;
  /** La tasa anual que paga hoy (en las variables: referencia + margen). */
  currentCouponBp: number | null;
}

export type OrderStatus = "pending" | "allocated" | "rejected" | "cancelled";

export interface OrderDTO {
  id: string;
  bondId: string;
  ticker: string;
  bondName: string;
  email: string;
  nominalCents: number;
  bidBp: number;
  status: OrderStatus;
  allocatedCents: number;
  createdAt: string;
}

export interface HoldingDTO {
  bondId: string;
  ticker: string;
  bondName: string;
  issuerName: string;
  rating: Rating;
  status: BondStatus;
  nominalCents: number;
  costCents: number;
  priceBp: number | null;
  ytmBp: number | null;
  marketValueCents: number;
  /** Peso en la cartera (sin el efectivo), en pb. */
  weightBp: number;
}

export interface PaymentDTO {
  id: string;
  bondId: string;
  ticker: string;
  date: string;
  couponCents: number;
  principalCents: number;
  status: "scheduled" | "paid";
  /** Tasa del período (en las variables, estimada hasta el pago). */
  rateBp: number;
}

export type MovementKind = "deposit" | "purchase" | "coupon" | "principal";

export interface MovementDTO {
  id: string;
  kind: MovementKind;
  amountCents: number;
  description: string;
  at: string;
}

export interface PortfolioDTO {
  cashCents: number;
  /** Efectivo menos lo comprometido en órdenes de licitación. */
  availableCents: number;
  committedCents: number;
  marketValueCents: number;
  costCents: number;
  receivedCents: number;
  holdings: HoldingDTO[];
  upcoming: { month: string; couponCents: number; principalCents: number }[];
  nextPayments: PaymentDTO[];
  /** A fin de cada mes: los bonos a precio de ese día y el efectivo. */
  history: { month: string; valueCents: number; cashCents: number; receivedCents: number }[];
  orders: OrderDTO[];
  movements: MovementDTO[];
}

export type AlertKind = "rating" | "price" | "rebalance";

export interface AlertDTO {
  id: string;
  kind: AlertKind;
  title: string;
  body: string;
  bondId: string | null;
  read: boolean;
  createdAt: string;
}

export interface AlertSettingsDTO {
  /** Aviso cuando un precio se mueve al menos esto (pb), en un sentido u otro. */
  priceMoveBp: number;
  /** Aviso de rebalanceo cuando un emisor pesa más que esto en la cartera (pb). */
  maxIssuerWeightBp: number;
}

export type DocumentCategory = "prospecto" | "uso-de-fondos" | "covenants" | "reporte" | "fiscal";

export interface DocumentDTO {
  id: string;
  bondId: string | null;
  category: DocumentCategory;
  title: string;
  filename: string;
  size: number;
  createdAt: string;
}

export type CovenantStatus = "cumple" | "en-revision" | "incumple";

export interface ComplianceDTO {
  useOfFunds: { concept: string; pctBp: number }[];
  covenants: { text: string; status: CovenantStatus; reviewedAt: string | null }[];
}
