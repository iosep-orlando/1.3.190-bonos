import type { Caller } from "@/lib/auth";
import { freshCollections } from "./helpers/db";

// El circuito completo con la base en memoria (con sus índices únicos) y el
// correo anotado: emisor → emisión → órdenes → adjudicación → pagos →
// secundario → precio y calificación (alertas) → documentos.

let mockCols = freshCollections();
const mockMails: { to: string; subject: string }[] = [];
jest.mock("@/lib/db", () => ({ ...jest.requireActual("@/lib/db"), collections: async () => mockCols }));
jest.mock("@/lib/mail", () => ({ sendMail: async (m: { to: string; subject: string }) => void mockMails.push(m) }));

import { adjudicate, bookOf, cancelOrder, declareVoid, placeOrder, previewAllocation } from "@/lib/store/book";
import { createBond, createIssuer, getBond, getIssuer, listAllBonds, listByStatus, listIssuers, priceHistory, screen, setReferenceBp } from "@/lib/store/bonds";
import { bondSchedule, describeResult } from "@/lib/store/payments";
import { formatUSDCompact, formatUSDShort, formatChange } from "@/lib/money";
import { availableCash, cashBalance, deposit } from "@/lib/store/cash";
import { bondDocuments, download, generateFiscal, generatePaymentsReport, myDocuments, uploadBondDocument } from "@/lib/store/documents";
import { changeRating, setCovenant, setPrice } from "@/lib/store/market";
import { processDuePayments } from "@/lib/store/payments";
import { myAlerts, markRead, saveSettings } from "@/lib/store/alerts";
import { portfolio } from "@/lib/store/portfolio";
import { buy, quote } from "@/lib/store/trading";
import { getBondDoc } from "@/lib/store/bonds";
import { addMonths, civil } from "@/lib/finance";
import { validateBond } from "@/lib/validation";

const USD = 100;
const DAY = 24 * 3600_000;
let ana: Caller, beto: Caller, carla: Caller, admin: Caller;

async function person(email: string, role: "admin" | "user" = "user"): Promise<Caller> {
  const { insertedId } = await mockCols.users.insertOne({ email, name: email.split("@")[0], role, createdAt: new Date() });
  return { userId: insertedId, email, name: email.split("@")[0], role } as Caller;
}

const offerEnd = () => {
  const d = new Date(Date.now() + 2 * DAY - 3 * 3600_000);
  return d.toISOString().slice(0, 16);
};

async function newBond(ticker = "LNG1O", extra: Record<string, unknown> = {}) {
  const issuer = (await mockCols.issuers.findOne({ name: "Eólica Cabo Blanco S.A." })) ?? null;
  const issuerId = issuer ? issuer._id.toString() : (await createIssuer({ name: "Eólica Cabo Blanco S.A.", sector: "Energía", rating: "A+", description: "" })).id;
  const input = validateBond({ issuerId, ticker, name: "ON Clase 1", couponType: "fixed", frequencyMonths: 6, termMonths: 36, amount: "1.000.000", minOrder: "1.000", offerEnd: offerEnd(), useOfFunds: "Parque eólico 70 %\nCapital de trabajo 30 %", covenants: "Deuda / EBITDA menor a 3,5", ...extra }, new Date());
  if (!input.ok) throw new Error(input.error);
  return createBond(input.value);
}

beforeEach(async () => {
  mockCols = freshCollections();
  mockMails.length = 0;
  admin = await person("admin@lenga.test", "admin");
  ana = await person("ana@lenga.test");
  beto = await person("beto@lenga.test");
  carla = await person("carla@lenga.test");
});

describe("validación de la emisión", () => {
  it("rechaza lo que no cierra", () => {
    const base = { issuerId: "64f0c0ffee00000000000001", ticker: "LNG1O", name: "ON Clase 1", couponType: "fixed", frequencyMonths: 6, termMonths: 36, amount: "1.000.000", minOrder: "1.000", offerEnd: offerEnd() };
    expect(validateBond(base, new Date()).ok).toBe(true);
    expect(validateBond({ ...base, termMonths: 18, frequencyMonths: 12 }, new Date())).toMatchObject({ ok: false, error: expect.stringContaining("múltiplo") });
    expect(validateBond({ ...base, amount: "5.000" }, new Date())).toMatchObject({ ok: false });
    expect(validateBond({ ...base, ticker: "x" }, new Date())).toMatchObject({ ok: false });
    expect(validateBond({ ...base, useOfFunds: "Obra 60 %\nDeuda 30 %" }, new Date())).toMatchObject({ ok: false, error: expect.stringContaining("100 %") });
    expect(validateBond({ ...base, offerEnd: "2020-01-01T10:00" }, new Date())).toMatchObject({ ok: false });
  });
});

describe("licitación y adjudicación", () => {
  it("órdenes con efectivo comprometido, corte, prorrata, débitos y calendario", async () => {
    const bond = await newBond();
    await deposit(ana.userId, 600_000 * USD);
    await deposit(beto.userId, 500_000 * USD);
    await deposit(carla.userId, 500_000 * USD);

    // Sin efectivo suficiente, no.
    await expect(placeOrder(ana, bond.id, { nominal: "700.000", bid: "7" })).rejects.toThrow(/No te alcanza/);
    await expect(placeOrder(admin, bond.id, { nominal: "1.000", bid: "7" })).rejects.toThrow(/admin/);
    await expect(placeOrder(ana, bond.id, { nominal: "500", bid: "7" })).rejects.toThrow(/mínima/);

    await placeOrder(ana, bond.id, { nominal: "400.000", bid: "7,00" });
    await placeOrder(beto, bond.id, { nominal: "500.000", bid: "7,50" });
    await placeOrder(carla, bond.id, { nominal: "300.000", bid: "7,50" });
    const extra = await placeOrder(carla, bond.id, { nominal: "100.000", bid: "9" });
    expect(await availableCash(carla.userId)).toBe(100_000 * USD);
    await cancelOrder(carla, extra.id);
    expect(await availableCash(carla.userId)).toBe(200_000 * USD);

    const book = await bookOf(bond.id);
    expect(book.demandCents).toBe(1_200_000 * USD);
    expect(book.clearingBp).toBe(750);
    expect(book.coverBp).toBe(12_000);

    await expect(adjudicate(bond.id, 900)).rejects.toThrow(/tasas del libro/);
    const preview = await previewAllocation(bond.id, 750);
    expect(preview.issuedCents).toBe(1_000_000 * USD);

    const result = await adjudicate(bond.id, 750);
    expect(result.issuedCents).toBe(1_000_000 * USD);
    await expect(adjudicate(bond.id, 750)).rejects.toThrow(/ya se adjudicó/);

    // Ana todo (pidió menos que el corte); beto y carla, 600.000 en proporción 5:3.
    expect(await cashBalance(ana.userId)).toBe(200_000 * USD);
    expect(await cashBalance(beto.userId)).toBe((500_000 - 375_000) * USD);
    expect(await cashBalance(carla.userId)).toBe((500_000 - 225_000) * USD);

    const issued = await getBond(bond.id);
    expect(issued).toMatchObject({ status: "issued", rateBp: 750, priceBp: 10_000, ytmBp: 750 });
    // 3 años semestral: 6 pagos por lote; el último con el capital.
    const anaPayments = await mockCols.payments.find({ userId: ana.userId }).sort({ date: 1 }).toArray();
    expect(anaPayments).toHaveLength(6);
    expect(anaPayments[0].couponCents).toBe(15_000 * USD); // 400.000 × 7,5 % / 2
    expect(anaPayments[5].principalCents).toBe(400_000 * USD);
    expect(mockMails.map((m) => m.subject)).toEqual(expect.arrayContaining(["LNG1O: te adjudicaron US$ 400.000,00"]));
  });

  it("desierta: se liberan las órdenes", async () => {
    const bond = await newBond();
    await deposit(ana.userId, 10_000 * USD);
    await placeOrder(ana, bond.id, { nominal: "10.000", bid: "12" });
    await declareVoid(bond.id);
    expect((await getBond(bond.id)).status).toBe("void");
    expect(await availableCash(ana.userId)).toBe(10_000 * USD);
    expect(mockMails.at(-1)!.subject).toMatch(/quedó afuera/);
  });
});

describe("después de emitir", () => {
  async function issuedBond() {
    const bond = await newBond();
    await deposit(ana.userId, 500_000 * USD);
    await deposit(beto.userId, 500_000 * USD);
    await placeOrder(ana, bond.id, { nominal: "100.000", bid: "8" });
    await placeOrder(beto, bond.id, { nominal: "200.000", bid: "8" });
    await adjudicate(bond.id, 800);
    return bond;
  }

  it("los pagos vencidos se acreditan una sola vez, y al final vence", async () => {
    const bond = await issuedBond();
    const firstDate = (await mockCols.payments.find({}).sort({ date: 1 }).toArray())[0].date;
    const r1 = await processDuePayments(new Date(firstDate.getTime() + DAY));
    expect(r1.paid).toBe(2);
    expect(r1.couponCents).toBe(12_000 * USD); // 300.000 × 8 % / 2
    const again = await processDuePayments(new Date(firstDate.getTime() + DAY));
    expect(again.paid).toBe(0);
    expect(await cashBalance(ana.userId)).toBe((400_000 + 4_000) * USD);

    const all = await processDuePayments(addMonths(civil(new Date()), 40));
    expect(all.paid).toBe(10);
    expect(all.principalCents).toBe(300_000 * USD);
    expect(all.matured).toEqual(["LNG1O"]);
    expect((await getBond(bond.id)).status).toBe("matured");
    expect(await cashBalance(ana.userId)).toBe((500_000 + 6 * 4_000) * USD);
  });

  it("las variables cobran con la referencia del día del pago", async () => {
    const bond = await newBond("LNG2O", { couponType: "floating" });
    await setReferenceBp(400);
    await deposit(ana.userId, 100_000 * USD);
    await placeOrder(ana, bond.id, { nominal: "100.000", bid: "3" });
    await adjudicate(bond.id, 300);
    expect((await getBond(bond.id)).currentCouponBp).toBe(700);
    await setReferenceBp(500);
    const first = (await mockCols.payments.find({}).sort({ date: 1 }).toArray())[0];
    await processDuePayments(new Date(first.date.getTime() + DAY));
    expect((await mockCols.payments.findOne({ _id: first._id }))!.couponCents).toBe(4_000 * USD); // 100.000 × 8 % / 2
  });

  it("compra en el secundario: precio limpio + corrido, y el calendario desde hoy", async () => {
    const bond = await issuedBond();
    await deposit(carla.userId, 50_000 * USD);
    await setPrice(bond.id, 9_800);
    const doc = await getBondDoc(bond.id);
    const later = new Date(Date.now() + 60 * DAY);
    const q = quote(doc, 10_000 * USD, 0, later);
    expect(q.cleanCents).toBe(9_800 * USD);
    expect(q.accruedCents).toBeGreaterThan(0);
    await expect(buy(carla, bond.id, { nominal: "10.000", priceBp: 9_900 })).rejects.toThrow(/precio cambió/);
    const bought = await buy(carla, bond.id, { nominal: "10.000", priceBp: 9_800 });
    expect(await cashBalance(carla.userId)).toBe(50_000 * USD - bought.totalCents);
    expect(await mockCols.payments.countDocuments({ userId: carla.userId })).toBe(6);
    await expect(buy(carla, bond.id, { nominal: "100.000" })).rejects.toThrow(/No te alcanza/);
  });

  it("alertas: precio, calificación y rebalanceo", async () => {
    const bond = await issuedBond();
    await saveSettings(ana, { priceMove: "5", maxIssuerWeight: "100" });
    await setPrice(bond.id, 9_700); // −3 %: beto (aviso en 2 %) sí, ana (5 %) no
    expect((await myAlerts(beto)).alerts.some((a) => a.kind === "price")).toBe(true);
    expect((await myAlerts(ana)).alerts.some((a) => a.kind === "price")).toBe(false);

    const issuer = await mockCols.issuers.findOne({});
    await changeRating(issuer!._id.toString(), "BBB+", "Mayor endeudamiento");
    const anaAlerts = await myAlerts(ana);
    expect(anaAlerts.alerts.find((a) => a.kind === "rating")!.title).toMatch(/bajó a BBB\+\(arg\)/);
    expect((await getBond(bond.id)).rating).toBe("BBB+");
    await expect(changeRating(issuer!._id.toString(), "BBB+", "")).rejects.toThrow(/ya es/);

    // Beto tiene todo en un emisor (100 % > 40 %): rebalanceo, una sola vez.
    expect((await myAlerts(beto)).alerts.filter((a) => a.kind === "rebalance")).toHaveLength(1);
    await setPrice(bond.id, 9_650);
    expect((await myAlerts(beto)).alerts.filter((a) => a.kind === "rebalance")).toHaveLength(1);
    await markRead(beto, "all");
    expect((await myAlerts(beto)).unread).toBe(0);
  });

  it("listados, historial de precios, calendario agregado y duplicados", async () => {
    const bond = await issuedBond();
    await expect(newBond()).rejects.toThrow(/ticker LNG1O/);
    await expect(createIssuer({ name: "Eólica Cabo Blanco S.A.", sector: "Energía", rating: "A", description: "" })).rejects.toThrow(/Ya hay un emisor/);
    expect((await listIssuers()).map((i) => i.name)).toEqual(["Eólica Cabo Blanco S.A."]);
    expect((await getIssuer(bond.issuerId)).ratingHistory).toHaveLength(1);
    await expect(getIssuer("nada")).rejects.toThrow(/No existe/);
    await expect(getBond("64f0c0ffee00000000000001")).rejects.toThrow(/No existe/);
    expect((await listAllBonds()).map((b) => b.ticker)).toEqual(["LNG1O"]);
    expect(await listByStatus(["offering"])).toHaveLength(0);
    await setPrice(bond.id, 9_900);
    const doc = await getBondDoc(bond.id);
    expect((await priceHistory(doc._id)).map((p) => p.priceBp)).toEqual([10_000, 9_900]);
    const schedule = await bondSchedule(doc._id);
    expect(schedule).toHaveLength(6);
    expect(schedule[0]).toMatchObject({ couponCents: 12_000 * USD, holders: 2, paid: false });
    expect(schedule[5].principalCents).toBe(300_000 * USD);
    expect(describeResult({ paid: 0, couponCents: 0, principalCents: 0, matured: [] })).toBe("No había pagos vencidos.");
    expect(describeResult({ paid: 2, couponCents: 100, principalCents: 0, matured: [] })).toMatch(/2 pagos/);
    expect(formatUSDCompact(12_500_000 * USD)).toBe("US$ 12,5 M");
    expect(formatUSDCompact(850_000 * USD)).toBe("US$ 850 mil");
    expect(formatUSDCompact(500 * USD)).toBe("US$ 500,00");
    expect(formatUSDShort(123_456)).toBe("US$ 1.235");
    expect(formatChange(-125)).toBe("−1,25 %");
  });

  it("el screener filtra en MongoDB y el tablero suma", async () => {
    const bond = await issuedBond();
    expect((await screen({ maxRatingRank: 5 })).bonds.map((b) => b.ticker)).toEqual(["LNG1O"]);
    expect((await screen({ maxRatingRank: 3 })).bonds).toHaveLength(0);
    expect((await screen({ minYtmBp: 900 })).bonds).toHaveLength(0);
    expect((await screen({ tenor: "medio" })).bonds).toHaveLength(1);
    expect((await screen({ tenor: "corto" })).bonds).toHaveLength(0);
    expect((await screen({ sectors: ["Minería"] })).bonds).toHaveLength(0);
    expect((await screen({})).sectors).toEqual([{ sector: "Energía", count: 1 }]);

    await setPrice(bond.id, 10_200);
    const p = await portfolio(beto);
    expect(p.marketValueCents).toBe(204_000 * USD);
    expect(p.cashCents).toBe(300_000 * USD);
    expect(p.holdings[0]).toMatchObject({ ticker: "LNG1O", weightBp: 10_000 });
    expect(p.nextPayments[0].couponCents).toBe(8_000 * USD);
    expect(p.upcoming.reduce((s, u) => s + u.couponCents, 0)).toBe(16_000 * USD); // dos cupones en 12 meses
    expect(p.history).toHaveLength(12);
    expect(p.history.at(-1)!.valueCents).toBe(204_000 * USD);
  });

  it("covenants, documentos y constancia fiscal", async () => {
    const bond = await issuedBond();
    await setCovenant(bond.id, 0, "en-revision");
    expect((await getBondDoc(bond.id)).covenants[0].status).toBe("en-revision");

    const pdf = new File([Buffer.from("%PDF-1.4 prueba")], "prospecto.pdf", { type: "application/pdf" });
    const doc = await uploadBondDocument(bond.id, "prospecto", "Prospecto", pdf);
    await expect(uploadBondDocument(bond.id, "prospecto", "", new File([Buffer.from("hola")], "x.pdf"))).rejects.toThrow(/PDF/);
    expect((await bondDocuments((await getBondDoc(bond.id))._id)).map((d) => d.title)).toEqual(["Prospecto"]);
    expect((await download(ana, doc.id)).body.toString()).toBe("%PDF-1.4 prueba");

    const report = await generatePaymentsReport(bond.id);
    await expect(download(ana, report.id)).rejects.toThrow(/No existe/);
    expect((await download(admin, report.id)).body.subarray(0, 5).toString()).toBe("%PDF-");

    const firstDate = (await mockCols.payments.find({}).sort({ date: 1 }).toArray())[0].date;
    await processDuePayments(new Date(firstDate.getTime() + DAY));
    const year = new Date(firstDate).getUTCFullYear();
    const fiscal = await generateFiscal(ana, Math.min(year, new Date().getUTCFullYear()));
    expect((await myDocuments(ana)).map((d) => d.id)).toEqual([fiscal.id]);
    await expect(download(beto, fiscal.id)).rejects.toThrow(/No existe/);
    await expect(generateFiscal(ana, 1999)).rejects.toThrow(/año/);
  });
});
