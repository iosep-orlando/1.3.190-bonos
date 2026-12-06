import { MongoClient, ObjectId, type Binary, type Db, type WithId } from "mongodb";
import type { Rating, Sector } from "./ratings";
import type { AlertKind, BondStatus, CouponType, CovenantStatus, DocumentCategory, MovementKind, OrderStatus, Role } from "./types";

// ---------------------------------------------------------------------------
// MongoDB: UN cliente por proceso (singleton), las colecciones y sus índices.
// Ninguna ruta crea su propio MongoClient: todas pasan por collections().
// ---------------------------------------------------------------------------

declare global {
  var _mongoClientPromise: Promise<MongoClient> | undefined;
}

function getClient(): Promise<MongoClient> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('Falta la variable de entorno "MONGODB_URI"');
  // En globalThis: en desarrollo la recarga en caliente vuelve a ejecutar
  // los módulos, y sin esto abriría una conexión nueva en cada cambio.
  global._mongoClientPromise ??= new MongoClient(uri).connect();
  return global._mongoClientPromise;
}

/** MONGODB_DB, si no el nombre de la URI, si no "bonos". */
export function databaseName(uri: string | undefined, explicit: string | undefined): string {
  if (explicit) return explicit;
  const match = uri?.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]+)/);
  return match?.[1] ? decodeURIComponent(match[1]) : "bonos";
}

export async function getDb(): Promise<Db> {
  return (await getClient()).db(databaseName(process.env.MONGODB_URI, process.env.MONGODB_DB));
}

/** Para los scripts: cierra la conexión y deja terminar el proceso. */
export async function closeDb(): Promise<void> {
  const client = await global._mongoClientPromise;
  await client?.close();
  global._mongoClientPromise = undefined;
}

// --- Documentos --------------------------------------------------------------

export interface UserDoc {
  email: string;
  name: string;
  /** Se recalcula en cada ingreso con ADMIN_EMAILS (lib/roles.ts). */
  role: Role;
  createdAt: Date;
  alertSettings?: { priceMoveBp: number; maxIssuerWeightBp: number };
  /** Candado de la cuenta de efectivo (lib/store/cash.ts). */
  cashLockUntil?: Date;
}

/** Un enlace para entrar. Solo se guarda el hash del token: la base no sirve para entrar. */
export interface MagicLinkDoc {
  email: string;
  tokenHash: string;
  expiresAt: Date;
  used: boolean;
  usedAt: Date | null;
  createdAt: Date;
}

export interface IssuerDoc {
  name: string;
  sector: Sector;
  rating: Rating;
  description: string;
  ratingHistory: { rating: Rating; at: Date; note: string }[];
  createdAt: Date;
}

/**
 * La emisión: la entidad central. Lo que se usa para filtrar en el
 * screener (calificación, sector, TIR, vencimiento) está copiado acá
 * desde el emisor, para buscar con un índice y sin cruces.
 */
export interface BondDoc {
  issuerId: ObjectId;
  issuerName: string;
  sector: Sector;
  rating: Rating;
  ratingRank: number;
  ticker: string;
  name: string;
  couponType: CouponType;
  rateBp: number | null;
  frequencyMonths: number;
  termMonths: number;
  amountCents: number;
  issuedCents: number;
  minOrderCents: number;
  offerEnd: Date;
  issueDate: Date | null;
  maturity: Date | null;
  status: BondStatus;
  priceBp: number | null;
  ytmBp: number | null;
  useOfFunds: { concept: string; pctBp: number }[];
  covenants: { text: string; status: CovenantStatus; reviewedAt: Date | null }[];
  createdAt: Date;
  adjudicatedAt: Date | null;
}

/** Una orden del libro: cuánto nominal y la tasa mínima que acepta. */
export interface OrderDoc {
  bondId: ObjectId;
  userId: ObjectId;
  email: string;
  nominalCents: number;
  bidBp: number;
  status: OrderStatus;
  allocatedCents: number;
  createdAt: Date;
}

/** Una tenencia: cada compra es un lote, con su propio calendario de pagos. */
export interface HoldingDoc {
  userId: ObjectId;
  bondId: ObjectId;
  nominalCents: number;
  source: "primary" | "secondary";
  priceBp: number;
  accruedCents: number;
  costCents: number;
  acquiredAt: Date;
  /** El id de la orden (primario) o de la compra: único, para no duplicar el lote. */
  ref: string;
}

/** Un pago programado a un inversor. Se guarda al emitir (o comprar), no se calcula al vuelo. */
export interface PaymentDoc {
  bondId: ObjectId;
  holdingId: ObjectId;
  userId: ObjectId;
  email: string;
  date: Date;
  couponCents: number;
  principalCents: number;
  rateBp: number;
  status: "scheduled" | "paid";
  paidAt: Date | null;
}

/** El libro de la cuenta de efectivo: el saldo es la suma de los movimientos. */
export interface MovementDoc {
  userId: ObjectId;
  kind: MovementKind;
  amountCents: number;
  description: string;
  bondId: ObjectId | null;
  /** Clave única de la operación que lo generó: un mismo pago no se acredita dos veces. */
  ref: string;
  at: Date;
}

export interface PriceDoc {
  bondId: ObjectId;
  priceBp: number;
  ytmBp: number | null;
  at: Date;
}

export interface AlertDoc {
  userId: ObjectId;
  kind: AlertKind;
  title: string;
  body: string;
  bondId: ObjectId | null;
  issuerId: ObjectId | null;
  read: boolean;
  createdAt: Date;
}

export interface DocumentDoc {
  bondId: ObjectId | null;
  /** Solo los fiscales tienen dueño: los demás son de la emisión. */
  userId: ObjectId | null;
  category: DocumentCategory;
  title: string;
  filename: string;
  contentType: string;
  size: number;
  key: string;
  createdAt: Date;
}

/** Los archivos, cuando no hay S3 configurado (tests y demo sin bucket). */
export interface FileDoc {
  key: string;
  data: Binary;
  contentType: string;
  createdAt: Date;
}

/** La tasa de referencia de las ON de tasa variable. */
export interface SettingDoc {
  _id: string;
  rateBp: number;
  updatedAt: Date;
}

/** Un mail guardado en la bandeja de demo (MAIL_TRANSPORT=outbox) en vez de enviarse. */
export interface OutboxDoc {
  to: string;
  from: string;
  subject: string;
  html: string;
  text: string;
  attachments: { filename: string; size: number; contentType: string }[];
  createdAt: Date;
}

let indexes: Promise<unknown> | undefined;

export async function collections() {
  const db = await getDb();
  const c = {
    users: db.collection<UserDoc>("users"),
    magicLinks: db.collection<MagicLinkDoc>("magic_links"),
    issuers: db.collection<IssuerDoc>("issuers"),
    bonds: db.collection<BondDoc>("bonds"),
    orders: db.collection<OrderDoc>("orders"),
    holdings: db.collection<HoldingDoc>("holdings"),
    payments: db.collection<PaymentDoc>("payments"),
    movements: db.collection<MovementDoc>("movements"),
    prices: db.collection<PriceDoc>("prices"),
    alerts: db.collection<AlertDoc>("alerts"),
    documents: db.collection<DocumentDoc>("documents"),
    files: db.collection<FileDoc>("files"),
    settings: db.collection<SettingDoc>("settings"),
    outbox: db.collection<OutboxDoc>("outbox"),
  };
  indexes ??= Promise.all([
    c.users.createIndex({ email: 1 }, { unique: true }),
    c.magicLinks.createIndex({ tokenHash: 1 }, { unique: true }),
    c.magicLinks.createIndex({ email: 1, createdAt: -1 }),
    // MongoDB borra solo los enlaces vencidos (índice TTL).
    c.magicLinks.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    c.issuers.createIndex({ name: 1 }, { unique: true }),
    c.bonds.createIndex({ ticker: 1 }, { unique: true }),
    // El screener filtra por estado y ordena por TIR, calificación o vencimiento.
    c.bonds.createIndex({ status: 1, ytmBp: -1 }),
    c.bonds.createIndex({ status: 1, ratingRank: 1, maturity: 1 }),
    c.orders.createIndex({ bondId: 1, status: 1, bidBp: 1 }),
    c.orders.createIndex({ userId: 1, createdAt: -1 }),
    c.holdings.createIndex({ ref: 1 }, { unique: true }),
    c.holdings.createIndex({ userId: 1, bondId: 1 }),
    c.payments.createIndex({ holdingId: 1, date: 1 }, { unique: true }),
    c.payments.createIndex({ status: 1, date: 1 }),
    c.payments.createIndex({ userId: 1, date: 1 }),
    // Cada operación acredita o debita una sola vez.
    c.movements.createIndex({ ref: 1 }, { unique: true }),
    c.movements.createIndex({ userId: 1, at: -1 }),
    c.prices.createIndex({ bondId: 1, at: 1 }),
    c.alerts.createIndex({ userId: 1, createdAt: -1 }),
    c.documents.createIndex({ bondId: 1, createdAt: -1 }),
    c.documents.createIndex({ userId: 1, createdAt: -1 }),
    c.files.createIndex({ key: 1 }, { unique: true }),
    // La bandeja de demo se vacía sola: cada mail dura 3 días.
    c.outbox.createIndex({ createdAt: 1 }, { expireAfterSeconds: 3 * 24 * 60 * 60 }),
    c.outbox.createIndex({ to: 1, createdAt: -1 }),
  ]);
  await indexes;
  return c;
}

export type Collections = Awaited<ReturnType<typeof collections>>;

/** ObjectId de un texto, o null si no es un id válido (evita un 500 con ids basura). */
export function toObjectId(id: unknown): ObjectId | null {
  return typeof id === "string" && ObjectId.isValid(id) && String(new ObjectId(id)) === id ? new ObjectId(id) : null;
}

/** Error de índice único (código 11000). */
export function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}

export type { WithId };
