import { randomUUID } from "node:crypto";
import type { ObjectId } from "mongodb";
import { ApiError } from "../api";
import type { Caller } from "../auth";
import { collections, toObjectId, type DocumentDoc, type WithId } from "../db";
import { formatDate } from "../format";
import { formatRate, formatUSD } from "../money";
import { tablePdf } from "../pdf";
import { getObject, putObject } from "../storage";
import type { DocumentCategory, DocumentDTO } from "../types";
import { getBondDoc } from "./bonds";

// ---------------------------------------------------------------------------
// Cumplimiento y reportes: los documentos de cada emisión (prospecto, uso de
// fondos, covenants), el reporte de pagos que arma el sistema y la
// constancia fiscal anual de cada inversor. Los archivos van al storage
// (S3/RustFS); acá solo se guarda la ficha.
// ---------------------------------------------------------------------------

export const CATEGORY_LABEL: Record<DocumentCategory, string> = {
  prospecto: "Prospecto",
  "uso-de-fondos": "Uso de fondos",
  covenants: "Covenants",
  reporte: "Reporte de pagos",
  fiscal: "Constancia fiscal",
};

export const UPLOAD_CATEGORIES: DocumentCategory[] = ["prospecto", "uso-de-fondos", "covenants"];
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export function documentToDTO(d: WithId<DocumentDoc>): DocumentDTO {
  return { id: d._id.toString(), bondId: d.bondId?.toString() ?? null, category: d.category, title: d.title, filename: d.filename, size: d.size, createdAt: d.createdAt.toISOString() };
}

async function store(doc: Omit<DocumentDoc, "key" | "size" | "createdAt">, body: Buffer): Promise<DocumentDTO> {
  const key = `${doc.bondId ?? `usuarios/${doc.userId}`}/${doc.category}/${randomUUID()}-${doc.filename}`;
  await putObject(key, body, doc.contentType);
  const { documents } = await collections();
  const full: DocumentDoc = { ...doc, key, size: body.length, createdAt: new Date() };
  const { insertedId } = await documents.insertOne(full);
  return documentToDTO({ _id: insertedId, ...full });
}

/** El admin sube un PDF a una emisión. */
export async function uploadBondDocument(bondId: string, category: unknown, title: unknown, file: File | null): Promise<DocumentDTO> {
  const bond = await getBondDoc(bondId);
  if (!UPLOAD_CATEGORIES.includes(category as DocumentCategory)) throw new ApiError(400, "Elegí qué documento es.");
  if (!file || file.size === 0) throw new ApiError(400, "Elegí un archivo PDF.");
  if (file.size > MAX_UPLOAD_BYTES) throw new ApiError(400, "El archivo pesa más de 5 MB.");
  const body = Buffer.from(await file.arrayBuffer());
  // Se mira el contenido, no la extensión: un PDF empieza con "%PDF-".
  if (body.subarray(0, 5).toString("latin1") !== "%PDF-") throw new ApiError(400, "Solo se aceptan archivos PDF.");
  const name = (typeof title === "string" && title.trim()) || CATEGORY_LABEL[category as DocumentCategory];
  const filename = `${bond.ticker}-${category}.pdf`;
  return store({ bondId: bond._id, userId: null, category: category as DocumentCategory, title: name.slice(0, 80), filename, contentType: "application/pdf" }, body);
}

export async function bondDocuments(bondId: ObjectId): Promise<DocumentDTO[]> {
  const { documents } = await collections();
  return (await documents.find({ bondId, userId: null }).sort({ createdAt: -1 }).toArray()).map(documentToDTO);
}

/** Reporte de pagos de una emisión: lo pagado y lo programado, por fecha. */
export async function generatePaymentsReport(bondId: string, now = new Date()): Promise<DocumentDTO> {
  const bond = await getBondDoc(bondId);
  if (!bond.issueDate) throw new ApiError(409, "La emisión todavía no se adjudicó: no hay pagos.");
  const { payments } = await collections();
  const rows = await payments
    .aggregate<{ _id: Date; couponCents: number; principalCents: number; paid: number; count: number }>([
      { $match: { bondId: bond._id } },
      { $group: { _id: "$date", couponCents: { $sum: "$couponCents" }, principalCents: { $sum: "$principalCents" }, paid: { $sum: { $cond: [{ $eq: ["$status", "paid"] }, 1, 0] } }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ])
    .toArray();
  const pdf = await tablePdf({
    title: `Reporte de pagos ${bond.ticker}`,
    subtitle: `${bond.name} · ${bond.issuerName} · emitido el ${formatDate(bond.issueDate.toISOString())}`,
    intro: [`Valor nominal emitido: ${formatUSD(bond.issuedCents)}. Tasa: ${formatRate(bond.rateBp)}${bond.couponType === "floating" ? " sobre la referencia" : ""}.`, `Generado el ${formatDate(now.toISOString())}.`],
    columns: [
      { label: "Fecha", width: 110 },
      { label: "Cupones", width: 120, align: "right" },
      { label: "Amortización", width: 120, align: "right" },
      { label: "Estado", width: 133 },
    ],
    rows: rows.map((r) => [formatDate(r._id.toISOString()), formatUSD(r.couponCents), formatUSD(r.principalCents), r.paid === r.count ? "Pagado" : r.paid ? "En curso" : "Programado"]),
    totals: ["Total", formatUSD(rows.reduce((s, r) => s + r.couponCents, 0)), formatUSD(rows.reduce((s, r) => s + r.principalCents, 0)), ""],
    footer: "Sitio de práctica (CodeCrypto Academy): emisor inventado y montos simulados.",
  });
  return store({ bondId: bond._id, userId: null, category: "reporte", title: `Reporte de pagos (${formatDate(now.toISOString())})`, filename: `${bond.ticker}-reporte-pagos.pdf`, contentType: "application/pdf" }, pdf);
}

/** Constancia fiscal del año: los cupones y amortizaciones cobrados, uno por uno. */
export async function generateFiscal(caller: Caller, year: number, now = new Date()): Promise<DocumentDTO> {
  if (!Number.isInteger(year) || year < 2000 || year > now.getUTCFullYear()) throw new ApiError(400, "Elegí un año que ya haya empezado.");
  const { movements, bonds, documents } = await collections();
  const from = new Date(Date.UTC(year, 0, 1, 3));
  const to = new Date(Date.UTC(year + 1, 0, 1, 3));
  const list = await movements.find({ userId: caller.userId, kind: { $in: ["coupon", "principal"] }, at: { $gte: from, $lt: to } }).sort({ at: 1 }).toArray();
  const tickers = new Map((await bonds.find({ _id: { $in: list.map((m) => m.bondId!).filter(Boolean) } }).toArray()).map((b) => [b._id.toString(), b]));
  const coupons = list.filter((m) => m.kind === "coupon").reduce((s, m) => s + m.amountCents, 0);
  const principal = list.filter((m) => m.kind === "principal").reduce((s, m) => s + m.amountCents, 0);
  const pdf = await tablePdf({
    title: `Constancia de cobros ${year}`,
    subtitle: `${caller.email} · emitida el ${formatDate(now.toISOString())}`,
    intro: [`Intereses (cupones) cobrados en ${year}: ${formatUSD(coupons)}.`, `Capital devuelto al vencimiento: ${formatUSD(principal)}.`, "Para tu declaración: los cupones son renta; la devolución de capital no."],
    columns: [
      { label: "Fecha", width: 90 },
      { label: "Emisión", width: 90 },
      { label: "Emisor", width: 170 },
      { label: "Concepto", width: 70 },
      { label: "Importe", width: 63, align: "right" },
    ],
    rows: list.map((m) => {
      const b = m.bondId ? tickers.get(m.bondId.toString()) : undefined;
      return [formatDate(m.at.toISOString()), b?.ticker ?? "—", b?.issuerName ?? "—", m.kind === "coupon" ? "Cupón" : "Capital", formatUSD(m.amountCents)];
    }),
    totals: ["Total", "", "", "", formatUSD(coupons + principal)],
    footer: "Sitio de práctica (CodeCrypto Academy): no es una constancia válida ante ARCA.",
  });
  // Una sola constancia por año: la nueva reemplaza a la anterior en la lista.
  await documents.deleteMany({ userId: caller.userId, category: "fiscal", title: `Constancia de cobros ${year}` });
  return store({ bondId: null, userId: caller.userId, category: "fiscal", title: `Constancia de cobros ${year}`, filename: `constancia-${year}.pdf`, contentType: "application/pdf" }, pdf);
}

export async function myDocuments(caller: Caller): Promise<DocumentDTO[]> {
  const { documents } = await collections();
  return (await documents.find({ userId: caller.userId }).sort({ createdAt: -1 }).toArray()).map(documentToDTO);
}

/**
 * Descarga con control de acceso: los documentos de una emisión los ve
 * cualquiera con sesión (menos el reporte de pagos, solo el admin); la
 * constancia fiscal, solo su dueño o el admin.
 */
export async function download(caller: Caller, id: string): Promise<{ doc: DocumentDTO; body: Buffer; contentType: string }> {
  const _id = toObjectId(id);
  const { documents } = await collections();
  const doc = _id && (await documents.findOne({ _id }));
  if (!doc) throw new ApiError(404, "No existe ese documento.");
  const allowed = caller.role === "admin" || (doc.userId ? doc.userId.equals(caller.userId) : doc.category !== "reporte");
  if (!allowed) throw new ApiError(404, "No existe ese documento.");
  const object = await getObject(doc.key);
  if (!object) throw new ApiError(404, "El archivo ya no está en el almacenamiento.");
  return { doc: documentToDTO(doc), body: object.body, contentType: object.contentType };
}
