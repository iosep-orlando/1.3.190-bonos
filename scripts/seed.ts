// Datos de ejemplo de Lenga (emisores inventados):
//   - el admin, tres inversores (ana, beto, carla) y tres cuentas
//     institucionales que completan los libros;
//   - 8 emisores con su calificación;
//   - 7 emisiones vigentes con historia: precios de cada mes desde la
//     emisión, cupones ya cobrados y documentos (prospecto en PDF);
//   - 1 vencida (pagó todo) y 2 licitaciones abiertas con órdenes;
//   - un cupón que vence HOY sin acreditar (BLS5O), para mostrar el
//     proceso de pagos, y alertas de calificación y de precio.
//
//   npm run seed
//
// Lee .env.local. El admin es SEED_ADMIN_EMAIL, o el primero de
// ADMIN_EMAILS, o admin@lenga.test; para que entre como admin, su email
// tiene que estar en ADMIN_EMAILS.
//
// Las fechas son relativas a hoy. Se puede correr las veces que haga falta:
// rehace solo estos emisores, sus emisiones y las cuentas @lenga.test.

import { existsSync } from "node:fs";
import type { ObjectId } from "mongodb";
import { closeDb, collections, type BondDoc } from "../lib/db";
import { addDays } from "../lib/dates";
import { addMonths, civil } from "../lib/finance";
import { tablePdf } from "../lib/pdf";
import { formatRate, formatUSD } from "../lib/money";
import { ratingRank, type Rating, type Sector } from "../lib/ratings";
import { adminEmails, roleFor } from "../lib/roles";
import { checkConcentration } from "../lib/store/alerts";
import { adjudicate } from "../lib/store/book";
import { getBondDoc, setReferenceBp, ytmOf } from "../lib/store/bonds";
import { record } from "../lib/store/cash";
import { uploadBondDocument } from "../lib/store/documents";
import { changeRating, setPrice } from "../lib/store/market";
import { processDuePayments } from "../lib/store/payments";
import { validateEmail } from "../lib/validation";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const USD = 100;
const M = 1_000_000 * USD;

const ISSUERS: { name: string; sector: Sector; rating: Rating; description: string }[] = [
  { name: "Eólica Cabo Blanco S.A.", sector: "Energía", rating: "AA-", description: "Parques eólicos en la costa patagónica, con contratos de venta de energía en dólares a 20 años." },
  { name: "Petrolera Meseta Norte S.A.", sector: "Petróleo y gas", rating: "AA", description: "Producción de petróleo no convencional; exporta cerca de la mitad de lo que produce." },
  { name: "Andes Litio Austral S.A.", sector: "Minería", rating: "A-", description: "Proyecto de carbonato de litio en la Puna, en su segunda etapa de expansión." },
  { name: "Ruta Sur Logística S.A.", sector: "Infraestructura", rating: "BBB+", description: "Transporte de cargas y centros de distribución en el corredor Bahía Blanca–Neuquén." },
  { name: "Agro Las Tunas S.A.", sector: "Agroindustria", rating: "A", description: "Acopio y molienda de soja; ingresos atados a exportaciones." },
  { name: "Banco del Litoral Sur S.A.", sector: "Finanzas", rating: "AA+", description: "Banco regional con foco en pymes y crédito agropecuario." },
  { name: "Conecta Patagonia S.A.", sector: "Telecomunicaciones", rating: "BBB", description: "Fibra óptica y conectividad para ciudades medianas del sur." },
  { name: "Almacenes La Paloma S.A.", sector: "Consumo", rating: "BB+", description: "Cadena de supermercados de cercanía en el conurbano." },
];

interface PastBond {
  ticker: string;
  name: string;
  issuer: string;
  couponType: "fixed" | "floating";
  rateBp: number;
  frequencyMonths: number;
  termMonths: number;
  amountCents: number;
  /** Hace cuántos meses (y días) se emitió. */
  ago: [months: number, days: number];
  finalPriceBp: number;
  retail: [who: "ana" | "beto" | "carla", usd: number][];
  useOfFunds: { concept: string; pctBp: number }[];
  covenants: string[];
}

const PAST: PastBond[] = [
  { ticker: "ECB1O", name: "ON Clase 1", issuer: "Eólica Cabo Blanco S.A.", couponType: "fixed", rateBp: 725, frequencyMonths: 6, termMonths: 36, amountCents: 15 * M, ago: [21, 9], finalPriceBp: 10_120, retail: [["ana", 50_000], ["beto", 40_000]], useOfFunds: [{ concept: "Parque eólico Cabo Blanco II", pctBp: 8_000 }, { concept: "Refinanciación de deuda", pctBp: 2_000 }], covenants: ["Deuda neta / EBITDA menor a 3,5", "Cobertura de intereses mayor a 2,5"] },
  { ticker: "MNN2O", name: "ON Clase 2", issuer: "Petrolera Meseta Norte S.A.", couponType: "fixed", rateBp: 850, frequencyMonths: 6, termMonths: 60, amountCents: 30 * M, ago: [29, 14], finalPriceBp: 9_840, retail: [["ana", 60_000]], useOfFunds: [{ concept: "Perforación de pozos", pctBp: 7_000 }, { concept: "Oleoducto de evacuación", pctBp: 3_000 }], covenants: ["Deuda neta / EBITDA menor a 2,5", "Sin venta de activos esenciales"] },
  { ticker: "LTS1O", name: "ON Clase 1 (variable)", issuer: "Andes Litio Austral S.A.", couponType: "floating", rateBp: 350, frequencyMonths: 3, termMonths: 48, amountCents: 10 * M, ago: [14, 20], finalPriceBp: 9_700, retail: [["ana", 40_000]], useOfFunds: [{ concept: "Planta de carbonato, etapa 2", pctBp: 10_000 }], covenants: ["Liquidez corriente mayor a 1,2"] },
  { ticker: "RSL3O", name: "ON Clase 3", issuer: "Ruta Sur Logística S.A.", couponType: "fixed", rateBp: 975, frequencyMonths: 6, termMonths: 24, amountCents: 8 * M, ago: [22, 4], finalPriceBp: 9_910, retail: [["beto", 80_000]], useOfFunds: [{ concept: "Renovación de flota", pctBp: 6_000 }, { concept: "Centro de distribución Neuquén", pctBp: 4_000 }], covenants: ["Deuda neta / EBITDA menor a 3,0"] },
  { ticker: "LTU1O", name: "ON Clase 1", issuer: "Agro Las Tunas S.A.", couponType: "fixed", rateBp: 790, frequencyMonths: 3, termMonths: 36, amountCents: 12 * M, ago: [10, 17], finalPriceBp: 10_060, retail: [["beto", 30_000]], useOfFunds: [{ concept: "Capital de trabajo para la cosecha", pctBp: 10_000 }], covenants: [] },
  // Emitida hace exactamente 6 meses: su primer cupón vence hoy y queda sin acreditar.
  { ticker: "BLS5O", name: "ON Clase 5", issuer: "Banco del Litoral Sur S.A.", couponType: "fixed", rateBp: 640, frequencyMonths: 6, termMonths: 18, amountCents: 20 * M, ago: [6, 0], finalPriceBp: 10_015, retail: [["ana", 25_000], ["beto", 25_000]], useOfFunds: [{ concept: "Préstamos a pymes exportadoras", pctBp: 10_000 }], covenants: ["Capital regulatorio por encima del mínimo"] },
  { ticker: "LPA1O", name: "ON Clase 1", issuer: "Almacenes La Paloma S.A.", couponType: "fixed", rateBp: 1_150, frequencyMonths: 6, termMonths: 84, amountCents: 6 * M, ago: [7, 22], finalPriceBp: 9_280, retail: [], useOfFunds: [{ concept: "Apertura de 12 locales", pctBp: 7_500 }, { concept: "Capital de trabajo", pctBp: 2_500 }], covenants: ["No distribuir dividendos con atrasos en el pago"] },
  // Ya vencida: pagó cupón y capital.
  { ticker: "CNP2O", name: "ON Clase 2", issuer: "Conecta Patagonia S.A.", couponType: "fixed", rateBp: 800, frequencyMonths: 12, termMonths: 12, amountCents: 5 * M, ago: [17, 3], finalPriceBp: 10_000, retail: [["ana", 20_000]], useOfFunds: [{ concept: "Tendido de fibra", pctBp: 10_000 }], covenants: [] },
];

const INSTITUTIONS = ["fci.aurora@lenga.test", "aseguradora.sur@lenga.test", "tesoreria.delta@lenga.test", "fondo.meridiano@lenga.test"];

/** Un azar con semilla: el mismo seed da siempre los mismos precios. */
function random(seed: number) {
  let s = seed;
  return () => ((s = (s * 1_103_515_245 + 12_345) % 2 ** 31) / 2 ** 31);
}

async function main() {
  const adminEmail = validateEmail(process.env.SEED_ADMIN_EMAIL || adminEmails()[0] || "admin@lenga.test");
  if (!adminEmail.ok) throw new Error("SEED_ADMIN_EMAIL no es un email válido.");
  const c = await collections();
  const now = new Date();
  const today = civil(now);
  const seedStart = now;

  // --- Limpiar lo de una corrida anterior ----------------------------------------
  const tickers = [...PAST.map((p) => p.ticker), "ECB2O", "CNP3O"];
  const oldBonds = await c.bonds.find({ ticker: { $in: tickers } }).toArray();
  const oldIds = oldBonds.map((b) => b._id);
  const oldDocs = await c.documents.find({ bondId: { $in: oldIds } }).toArray();
  await Promise.all([
    c.orders.deleteMany({ bondId: { $in: oldIds } }),
    c.holdings.deleteMany({ bondId: { $in: oldIds } }),
    c.payments.deleteMany({ bondId: { $in: oldIds } }),
    c.prices.deleteMany({ bondId: { $in: oldIds } }),
    c.files.deleteMany({ key: { $in: oldDocs.map((d) => d.key) } }),
    c.documents.deleteMany({ bondId: { $in: oldIds } }),
  ]);
  await c.bonds.deleteMany({ _id: { $in: oldIds } });
  await c.issuers.deleteMany({ name: { $in: ISSUERS.map((i) => i.name) } });

  const user = async (email: string, name: string) =>
    (await c.users.findOneAndUpdate({ email }, { $set: { name, role: roleFor(email) }, $setOnInsert: { email, createdAt: now } }, { upsert: true, returnDocument: "after" }))!;
  await user(adminEmail.value, "Administración");
  const people = { ana: await user("ana@lenga.test", "Ana"), beto: await user("beto@lenga.test", "Beto"), carla: await user("carla@lenga.test", "Carla") };
  const inst = await Promise.all(INSTITUTIONS.map((e) => user(e, e.split("@")[0])));
  const seeded = [...Object.values(people), ...inst].map((u) => u._id);
  await Promise.all([
    c.movements.deleteMany({ userId: { $in: seeded } }),
    c.alerts.deleteMany({ userId: { $in: seeded } }),
    c.orders.deleteMany({ userId: { $in: seeded } }),
    c.holdings.deleteMany({ userId: { $in: seeded } }),
    c.payments.deleteMany({ userId: { $in: seeded } }),
    c.documents.deleteMany({ userId: { $in: seeded } }),
    c.users.updateMany({ _id: { $in: seeded } }, { $unset: { alertSettings: "", cashLockUntil: "" } }),
  ]);
  await setReferenceBp(430);

  // --- Emisores ---------------------------------------------------------------------
  const start = addMonths(today, -32);
  const issuerIds = new Map<string, ObjectId>();
  for (const i of ISSUERS) {
    const { insertedId } = await c.issuers.insertOne({ ...i, ratingHistory: [{ rating: i.rating, at: start, note: "Calificación inicial" }], createdAt: start });
    issuerIds.set(i.name, insertedId);
  }

  // --- Efectivo inicial ---------------------------------------------------------------
  const deposit = (userId: ObjectId, cents: number, at: Date, n: string) => record({ userId, kind: "deposit", amountCents: cents, description: "Depósito (simulado)", bondId: null, ref: `seed:deposit:${userId}:${n}`, at });
  await deposit(people.ana._id, 250_000 * USD, start, "1");
  await deposit(people.beto._id, 300_000 * USD, start, "1");
  await deposit(people.carla._id, 100_000 * USD, addMonths(today, -1), "1");
  for (const u of inst) await deposit(u._id, 80 * M, start, "1");

  // --- Emisiones con historia ------------------------------------------------------------
  const rand = random(7);
  for (const p of PAST) {
    const issuedAt = addDays(addMonths(today, -p.ago[0]), -p.ago[1]);
    const issuer = ISSUERS.find((i) => i.name === p.issuer)!;
    const doc: BondDoc = {
      issuerId: issuerIds.get(p.issuer)!,
      issuerName: issuer.name,
      sector: issuer.sector,
      rating: issuer.rating,
      ratingRank: ratingRank(issuer.rating),
      ticker: p.ticker,
      name: p.name,
      couponType: p.couponType,
      rateBp: null,
      frequencyMonths: p.frequencyMonths,
      termMonths: p.termMonths,
      amountCents: p.amountCents,
      issuedCents: 0,
      minOrderCents: 1_000 * USD,
      offerEnd: addDays(issuedAt, -1),
      issueDate: null,
      maturity: null,
      status: "offering",
      priceBp: null,
      ytmBp: null,
      useOfFunds: p.useOfFunds,
      covenants: p.covenants.map((text) => ({ text, status: "cumple", reviewedAt: addMonths(issuedAt, 3) })),
      createdAt: addDays(issuedAt, -7),
      adjudicatedAt: null,
    };
    const { insertedId: bondId } = await c.bonds.insertOne(doc);

    // El libro: institucionales por debajo, en y por encima del corte, más los minoristas.
    const orderAt = addDays(issuedAt, -3);
    const book: [ObjectId, string, number, number][] = [
      [inst[0]._id, inst[0].email, Math.round((p.amountCents * 0.55) / USD) * USD, p.rateBp - 25],
      [inst[1]._id, inst[1].email, Math.round((p.amountCents * 0.35) / USD) * USD, p.rateBp],
      [inst[2]._id, inst[2].email, Math.round((p.amountCents * 0.3) / USD) * USD, p.rateBp],
      [inst[3]._id, inst[3].email, Math.round((p.amountCents * 0.25) / USD) * USD, p.rateBp + 75],
      ...p.retail.map(([who, usd]): [ObjectId, string, number, number] => [people[who]._id, people[who].email, usd * USD, p.rateBp - 50]),
    ];
    for (const [userId, email, nominalCents, bidBp] of book) await c.orders.insertOne({ bondId, userId, email, nominalCents, bidBp, status: "pending", allocatedCents: 0, createdAt: orderAt });
    await adjudicate(bondId.toString(), p.rateBp, issuedAt);

    // Precios de cada mes, con un camino al azar que termina en el precio de hoy.
    const bond = await getBondDoc(bondId.toString());
    await c.prices.deleteMany({ bondId });
    const months: Date[] = [];
    for (let d = issuedAt; d.getTime() < today.getTime(); d = addMonths(d, 1)) months.push(d);
    let price = 10_000;
    for (let i = 0; i < months.length; i++) {
      const left = months.length - i;
      price = i === 0 ? 10_000 : Math.round(price + (p.finalPriceBp - price) / left + (rand() - 0.5) * 120);
      await c.prices.insertOne({ bondId, priceBp: price, ytmBp: ytmOf(bond, price, 430, months[i]), at: months[i] });
    }
    const final = p.ticker === "CNP2O" ? 10_000 : p.finalPriceBp;
    await c.prices.insertOne({ bondId, priceBp: final, ytmBp: ytmOf(bond, final, 430, now), at: now });
    await c.bonds.updateOne({ _id: bondId }, { $set: { priceBp: final, ytmBp: ytmOf(bond, final, 430, now) } });
  }

  // --- Los cupones del pasado, en su fecha (los de hoy quedan sin acreditar) ---------------
  const pastDates = (await c.payments.distinct("date", { status: "scheduled", date: { $lt: today } })) as Date[];
  for (const d of pastDates.sort((a, b) => a.getTime() - b.getTime())) await processDuePayments(d);

  // --- Prospectos en PDF (van al storage) -----------------------------------------------
  for (const ticker of ["ECB1O", "MNN2O", "LTS1O"]) {
    const b = (await c.bonds.findOne({ ticker }))!;
    const pdf = await tablePdf({
      title: `Prospecto resumido ${b.ticker}`,
      subtitle: `${b.name} de ${b.issuerName}`,
      intro: ["Documento de práctica: emisor inventado, sin validez legal."],
      columns: [{ label: "Término", width: 200 }, { label: "Condición", width: 283 }],
      rows: [
        ["Moneda", "Dólares estadounidenses"],
        ["Monto emitido", formatUSD(b.issuedCents)],
        [b.couponType === "fixed" ? "Tasa fija" : "Margen sobre la referencia", formatRate(b.rateBp)],
        ["Frecuencia de pago", `Cada ${b.frequencyMonths} meses`],
        ["Amortización", "Íntegra al vencimiento"],
        ...b.useOfFunds.map((u) => [`Uso de fondos: ${u.concept}`, formatRate(u.pctBp)]),
        ...b.covenants.map((cv, i) => [`Covenant ${i + 1}`, cv.text]),
      ],
      footer: "Lenga · sitio de práctica de CodeCrypto Academy.",
    });
    await uploadBondDocument(b._id.toString(), "prospecto", "Prospecto resumido", new File([new Uint8Array(pdf)], `${ticker}.pdf`, { type: "application/pdf" }));
  }

  // --- Dos licitaciones abiertas --------------------------------------------------------
  const closeAt = (days: number) => {
    const d = addDays(now, days);
    d.setUTCHours(21, 0, 0, 0); // 18:00 en Buenos Aires
    return d;
  };
  const offering = async (ticker: string, name: string, issuer: string, couponType: "fixed" | "floating", frequencyMonths: number, termMonths: number, amountCents: number, days: number, useOfFunds: BondDoc["useOfFunds"], covenants: string[]) => {
    const i = ISSUERS.find((x) => x.name === issuer)!;
    const { insertedId } = await c.bonds.insertOne({
      issuerId: issuerIds.get(issuer)!,
      issuerName: i.name,
      sector: i.sector,
      rating: i.rating,
      ratingRank: ratingRank(i.rating),
      ticker,
      name,
      couponType,
      rateBp: null,
      frequencyMonths,
      termMonths,
      amountCents,
      issuedCents: 0,
      minOrderCents: 1_000 * USD,
      offerEnd: closeAt(days),
      issueDate: null,
      maturity: null,
      status: "offering",
      priceBp: null,
      ytmBp: null,
      useOfFunds,
      covenants: covenants.map((text) => ({ text, status: "cumple", reviewedAt: null })),
      createdAt: addDays(now, -2),
      adjudicatedAt: null,
    });
    return insertedId;
  };
  const ecb2 = await offering("ECB2O", "ON Clase 2", "Eólica Cabo Blanco S.A.", "fixed", 6, 36, 20 * M, 4, [{ concept: "Parque eólico Cabo Blanco III", pctBp: 9_000 }, { concept: "Capital de trabajo", pctBp: 1_000 }], ["Deuda neta / EBITDA menor a 3,5"]);
  const ecbBook: [ObjectId, string, number, number][] = [
    [inst[0]._id, inst[0].email, 8 * M, 700],
    [inst[1]._id, inst[1].email, 6 * M, 725],
    [people.beto._id, people.beto.email, 100_000 * USD, 725],
    [inst[2]._id, inst[2].email, 5 * M, 750],
    [people.ana._id, people.ana.email, 50_000 * USD, 750],
    [inst[3]._id, inst[3].email, 4 * M, 800],
  ];
  for (const [k, [userId, email, nominalCents, bidBp]] of ecbBook.entries()) await c.orders.insertOne({ bondId: ecb2, userId, email, nominalCents, bidBp, status: "pending", allocatedCents: 0, createdAt: addDays(now, -1 + k * 0.1) });
  const cnp3 = await offering("CNP3O", "ON Clase 3 (variable)", "Conecta Patagonia S.A.", "floating", 3, 24, 10 * M, 2, [{ concept: "Fibra óptica, etapa 3", pctBp: 10_000 }], ["Liquidez corriente mayor a 1,1"]);
  await c.orders.insertOne({ bondId: cnp3, userId: inst[1]._id, email: inst[1].email, nominalCents: 4 * M, bidBp: 300, status: "pending", allocatedCents: 0, createdAt: addDays(now, -1) });
  await c.orders.insertOne({ bondId: cnp3, userId: inst[2]._id, email: inst[2].email, nominalCents: 3 * M, bidBp: 325, status: "pending", allocatedCents: 0, createdAt: addDays(now, -1) });

  // Los avisos de rebalanceo que saltaron mientras se armaba la historia no sirven: se recalculan al final.
  await c.alerts.deleteMany({ createdAt: { $gte: seedStart }, kind: "rebalance" });

  // --- Novedades recientes que generan alertas -----------------------------------------
  await changeRating(issuerIds.get("Ruta Sur Logística S.A.")!.toString(), "BBB", "Mayor endeudamiento por la renovación de flota");
  await changeRating(issuerIds.get("Eólica Cabo Blanco S.A.")!.toString(), "AA", "Entró en operación el parque Cabo Blanco II");
  const lts = (await c.bonds.findOne({ ticker: "LTS1O" }))!;
  await setPrice(lts._id.toString(), 9_450);

  for (const p of Object.values(people)) await checkConcentration(p._id);

  // Sin los mails de cupones y adjudicaciones de la historia: en la bandeja quedan solo las alertas.
  await c.outbox.deleteMany({ createdAt: { $gte: seedStart }, subject: { $not: /^Alerta/ } });

  const due = await c.payments.countDocuments({ status: "scheduled", date: { $lte: today } });
  console.log(`Listo. Admin: ${adminEmail.value}. Inversores: ana, beto y carla @lenga.test.`);
  console.log(`8 emisores, ${PAST.length} emisiones con historia (CNP2O ya vencida), 2 licitaciones abiertas (ECB2O, CNP3O). Pagos que vencen hoy sin acreditar: ${due}.`);
  if (roleFor(adminEmail.value) !== "admin") console.warn(`OJO: ${adminEmail.value} no está en ADMIN_EMAILS: entrará como inversor. Agregalo en .env.local.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
    process.exit(); // que no quede esperando conexiones abiertas
  });
