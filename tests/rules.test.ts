import { cronAuthorized } from "@/lib/cron";
import { pdfSafe, tablePdf } from "@/lib/pdf";
import { parseScreener } from "@/lib/screener";
import { s3Config } from "@/lib/storage";
import {
  parseLocalDateTime,
  validateAlertSettings,
  validateBuy,
  validateCovenant,
  validateDeposit,
  validateIssuer,
  validateOrder,
  validatePrice,
  validateRatingChange,
  validateReference,
} from "@/lib/validation";

describe("validación de lo que llega del navegador", () => {
  it("órdenes y compras: dólares enteros, mínimos y tasas razonables", () => {
    expect(validateOrder({ nominal: "10.000", bid: "7,25" }, 100_000)).toEqual({ ok: true, value: { nominalCents: 1_000_000, bidBp: 725 } });
    expect(validateOrder({ nominal: "500", bid: "7" }, 100_000)).toMatchObject({ ok: false, error: expect.stringContaining("mínima") });
    expect(validateOrder({ nominal: "1.000,50", bid: "7" }, 100_000)).toMatchObject({ ok: false, error: expect.stringContaining("enteros") });
    expect(validateOrder({ nominal: "1.000", bid: "30" }, 100_000)).toMatchObject({ ok: false });
    expect(validateOrder({ nominal: "1.000", bid: "siete" }, 100_000)).toMatchObject({ ok: false });
    expect(validateBuy({ nominal: "50" })).toMatchObject({ ok: false });
    expect(validateBuy({ nominal: "100" })).toEqual({ ok: true, value: 10_000 });
  });

  it("depósitos, precios, referencia y umbrales de alerta", () => {
    expect(validateDeposit({ amount: "25.000" })).toEqual({ ok: true, value: 2_500_000 });
    expect(validateDeposit({ amount: "2.000.000" })).toMatchObject({ ok: false });
    expect(validateDeposit({ amount: "" })).toMatchObject({ ok: false });
    expect(validatePrice({ price: "98,75" })).toEqual({ ok: true, value: 9_875 });
    expect(validatePrice({ price: "5" })).toMatchObject({ ok: false });
    expect(validateReference({ rate: "4,3" })).toEqual({ ok: true, value: 430 });
    expect(validateReference({ rate: "25" })).toMatchObject({ ok: false });
    expect(validateAlertSettings({ priceMove: "2", maxIssuerWeight: "40" })).toEqual({ ok: true, value: { priceMoveBp: 200, maxIssuerWeightBp: 4_000 } });
    expect(validateAlertSettings({ priceMove: "0,1", maxIssuerWeight: "40" })).toMatchObject({ ok: false });
    expect(validateAlertSettings({ priceMove: "2", maxIssuerWeight: "2" })).toMatchObject({ ok: false });
  });

  it("emisores, calificaciones y covenants", () => {
    expect(validateIssuer({ name: "Viñedos del Cerro S.A.", sector: "Agroindustria", rating: "A", description: "" })).toMatchObject({ ok: true });
    expect(validateIssuer({ name: "X", sector: "Agroindustria", rating: "A" })).toMatchObject({ ok: false });
    expect(validateIssuer({ name: "Viñedos", sector: "Pesca", rating: "A" })).toMatchObject({ ok: false });
    expect(validateIssuer({ name: "Viñedos", sector: "Agroindustria", rating: "Z" })).toMatchObject({ ok: false });
    expect(validateRatingChange({ rating: "BBB" })).toEqual({ ok: true, value: { rating: "BBB", note: "Revisión de la calificadora" } });
    expect(validateRatingChange({ rating: "ZZ" })).toMatchObject({ ok: false });
    expect(validateCovenant({ index: "1", status: "incumple" })).toEqual({ ok: true, value: { index: 1, status: "incumple" } });
    expect(validateCovenant({ index: "-1", status: "cumple" })).toMatchObject({ ok: false });
    expect(validateCovenant({ index: "0", status: "quizás" })).toMatchObject({ ok: false });
  });

  it("la hora del formulario es la de Buenos Aires", () => {
    expect(parseLocalDateTime("2026-12-10T18:00")!.toISOString()).toBe("2026-12-10T21:00:00.000Z");
    expect(parseLocalDateTime("mañana")).toBeNull();
  });
});

describe("screener desde la URL", () => {
  it("toma lo válido e ignora lo demás", () => {
    expect(parseScreener({ calificacion: "A-", tirMin: "6", tirMax: "9,5", plazo: "medio", sector: "Energía,Pesca", orden: "vencimiento" })).toEqual({
      maxRatingRank: 7,
      minYtmBp: 600,
      maxYtmBp: 950,
      tenor: "medio",
      sectors: ["Energía"],
      sort: "maturity",
    });
    expect(parseScreener({ calificacion: "ZZ", plazo: "eterno", orden: "calificacion" })).toEqual({ sort: "rating" });
    expect(parseScreener({ sector: ["Minería", "Finanzas"] })).toEqual({ sectors: ["Minería", "Finanzas"], sort: "ytm" });
  });
});

describe("infraestructura", () => {
  it("el cron entra solo con el secreto exacto", () => {
    expect(cronAuthorized("Bearer s3cr3t", "s3cr3t")).toBe(true);
    expect(cronAuthorized("Bearer otro", "s3cr3t")).toBe(false);
    expect(cronAuthorized("Bearer s3cr3t", undefined)).toBe(false);
    expect(cronAuthorized(null, "s3cr3t")).toBe(false);
  });

  it("S3 solo con bucket; con endpoint propio (RustFS), rutas en vez de subdominios", () => {
    expect(s3Config({})).toBeNull();
    expect(s3Config({ S3_BUCKET: "docs", S3_ENDPOINT: "http://localhost:9000", S3_ACCESS_KEY_ID: "a", S3_SECRET_ACCESS_KEY: "b" })).toEqual({
      bucket: "docs",
      region: "us-east-1",
      endpoint: "http://localhost:9000",
      forcePathStyle: true,
      credentials: { accessKeyId: "a", secretAccessKey: "b" },
    });
    expect(s3Config({ S3_BUCKET: "docs", S3_REGION: "sa-east-1" })).toMatchObject({ region: "sa-east-1", forcePathStyle: false, credentials: undefined });
  });

  it("los PDF: texto seguro para las fuentes estándar y varias páginas", async () => {
    expect(pdfSafe("Cupón − 7,25 % ✓")).toBe("Cupón - 7,25 % ");
    const pdf = await tablePdf({ title: "Prueba", subtitle: "s", intro: ["i"], columns: [{ label: "A", width: 100 }, { label: "B", width: 100, align: "right" }], rows: Array.from({ length: 60 }, (_, i) => [`fila ${i}`, "US$ 1,00"]), totals: ["Total", "US$ 60,00"], footer: "f" });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  });
});
