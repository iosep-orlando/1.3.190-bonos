import { allocate, clearingBp, demandCurve, type BookOrder } from "@/lib/allocation";
import {
  accruedCents,
  addMonths,
  civil,
  civilFrom,
  cleanPriceBpForYield,
  couponCents,
  currentPeriod,
  paymentDates,
  tenorOf,
  yieldBpForCleanPrice,
} from "@/lib/finance";
import { formatPrice, formatRate, formatUSD, parseRateBp, parseUSD } from "@/lib/money";
import { isInvestmentGrade, ratingDirection, ratingRank } from "@/lib/ratings";

const d = (iso: string) => civilFrom(iso)!;

describe("fechas y calendario", () => {
  it("una fecha civil es el día de Buenos Aires, a las 12:00 UTC", () => {
    // 01:00 UTC del 6 es todavía el 5 en Buenos Aires (UTC−3).
    expect(civil(new Date("2026-12-06T01:00:00Z")).toISOString()).toBe("2026-12-05T12:00:00.000Z");
    expect(civil(new Date("2026-12-06T04:00:00Z")).toISOString()).toBe("2026-12-06T12:00:00.000Z");
    expect(civilFrom("2026-02-30")).toBeNull();
  });

  it("sumar meses respeta fin de mes", () => {
    expect(addMonths(d("2026-01-31"), 1).toISOString().slice(0, 10)).toBe("2026-02-28");
    expect(addMonths(d("2026-08-31"), -6).toISOString().slice(0, 10)).toBe("2026-02-28");
    expect(addMonths(d("2026-12-05"), 12).toISOString().slice(0, 10)).toBe("2027-12-05");
  });

  it("el calendario va del vencimiento hacia atrás: todos los períodos iguales", () => {
    const dates = paymentDates(d("2026-12-05"), d("2029-12-05"), 6).map((x) => x.toISOString().slice(0, 10));
    expect(dates).toEqual(["2027-06-05", "2027-12-05", "2028-06-05", "2028-12-05", "2029-06-05", "2029-12-05"]);
    expect(paymentDates(d("2026-12-05"), d("2027-12-05"), 3)).toHaveLength(4);
    expect(paymentDates(d("2026-12-05"), d("2027-12-05"), 12)).toHaveLength(1);
  });
});

describe("cupones e interés corrido", () => {
  it("cupón = nominal × tasa × meses / 12, en centavos", () => {
    expect(couponCents(1_000_000, 800, 6)).toBe(40_000); // US$ 10.000 al 8 % semestral: US$ 400
    expect(couponCents(100_000, 725, 3)).toBe(1_813); // US$ 1.000 al 7,25 % trimestral: 18,125 → 18,13
    expect(couponCents(100_000, 0, 6)).toBe(0);
  });

  it("el corrido crece con los días del período y nunca pasa el cupón", () => {
    const period = { start: d("2026-12-05"), end: d("2027-06-05") };
    expect(accruedCents(1_000_000, 800, 6, period, d("2026-12-05"))).toBe(0);
    const mid = accruedCents(1_000_000, 800, 6, period, d("2027-03-06"));
    expect(mid).toBeGreaterThan(19_000);
    expect(mid).toBeLessThan(21_000);
    expect(accruedCents(1_000_000, 800, 6, period, d("2027-07-01"))).toBe(40_000);
  });

  it("el período en curso", () => {
    const dates = paymentDates(d("2026-12-05"), d("2028-12-05"), 6);
    expect(currentPeriod(dates, d("2026-12-05"), d("2027-01-10"))!.end.toISOString().slice(0, 10)).toBe("2027-06-05");
    // El día del pago ya empieza el período siguiente.
    expect(currentPeriod(dates, d("2026-12-05"), d("2027-06-05"))!.start.toISOString().slice(0, 10)).toBe("2027-06-05");
    expect(currentPeriod(dates, d("2026-12-05"), d("2029-01-01"))).toBeNull();
  });
});

describe("TIR", () => {
  const terms = { issueDate: d("2026-12-05"), maturity: d("2029-12-05"), frequencyMonths: 6, couponBp: 800 };

  it("a la par, en una fecha de pago, la TIR es la tasa del cupón", () => {
    expect(yieldBpForCleanPrice(terms, 10_000, d("2026-12-05"))).toBe(800);
    expect(yieldBpForCleanPrice(terms, 10_000, d("2027-06-05"))).toBe(800);
  });

  it("bajo la par rinde más; sobre la par, menos", () => {
    expect(yieldBpForCleanPrice(terms, 9_500, d("2027-02-01"))!).toBeGreaterThan(800);
    expect(yieldBpForCleanPrice(terms, 10_500, d("2027-02-01"))!).toBeLessThan(800);
  });

  it("precio → TIR → precio vuelve al mismo precio (±1 pb)", () => {
    for (const [price, at] of [[9_237, "2027-02-17"], [10_312, "2028-09-30"], [8_100, "2029-11-01"]] as const) {
      const y = yieldBpForCleanPrice(terms, price, d(at))!;
      expect(Math.abs(cleanPriceBpForYield(terms, y, d(at))! - price)).toBeLessThanOrEqual(1);
    }
  });

  it("vencida no tiene TIR", () => {
    expect(yieldBpForCleanPrice(terms, 10_000, d("2030-01-01"))).toBeNull();
  });

  it("el plazo que le queda", () => {
    expect(tenorOf(d("2028-06-01"), d("2026-12-05"))).toBe("corto");
    expect(tenorOf(d("2030-12-05"), d("2026-12-05"))).toBe("medio");
    expect(tenorOf(d("2034-12-05"), d("2026-12-05"))).toBe("largo");
  });
});

describe("licitación por tasa", () => {
  const t0 = new Date("2026-12-01T12:00:00Z");
  const o = (id: string, usd: number, bidBp: number, minutes = 0): BookOrder => ({ id, nominalCents: usd * 100, bidBp, createdAt: new Date(t0.getTime() + minutes * 60_000) });
  const book = [o("a", 400_000, 700), o("b", 300_000, 725, 1), o("c", 500_000, 750, 2), o("d", 200_000, 750, 3), o("e", 600_000, 800, 4)];
  const amount = 1_000_000 * 100;

  it("la curva acumula la demanda de la tasa más baja a la más alta", () => {
    expect(demandCurve(book).map((l) => [l.bidBp, l.cumulativeCents / 100])).toEqual([
      [700, 400_000],
      [725, 700_000],
      [750, 1_400_000],
      [800, 2_000_000],
    ]);
    expect(clearingBp(book, amount)).toBe(750);
    expect(clearingBp(book, 5_000_000 * 100)).toBe(800); // no se cubre: la más alta
    expect(clearingBp([], amount)).toBeNull();
  });

  it("por debajo del corte, todo; en el corte, prorrata; arriba, nada", () => {
    const r = allocate(book, amount, 750);
    const got = Object.fromEntries(r.allocations.map((a) => [a.id, a.allocatedCents / 100]));
    // Quedan US$ 300.000 para 700.000 pedidos a 7,50 %: 3/7 de cada orden.
    expect(got).toEqual({ a: 400_000, b: 300_000, c: 214_286, d: 85_714, e: 0 });
    expect(r.issuedCents).toBe(amount);
    expect(r.cutoffBp).toBe(750);
  });

  it("un corte más bajo emite menos, sin prorrata", () => {
    const r = allocate(book, amount, 725);
    expect(r.issuedCents).toBe(700_000 * 100);
    expect(r.allocations.find((a) => a.id === "c")!.allocatedCents).toBe(0);
  });

  it("si no se cubre, todos adentro y se emite lo demandado", () => {
    const r = allocate(book, 5_000_000 * 100, 800);
    expect(r.issuedCents).toBe(2_000_000 * 100);
    expect(r.allocations.every((a) => a.allocatedCents === book.find((b) => b.id === a.id)!.nominalCents)).toBe(true);
  });

  it("el dólar que sobra en la prorrata va a la orden más antigua si los restos empatan", () => {
    const r = allocate([o("x", 1_000, 500), o("y", 1_000, 500, 1), o("z", 1_000, 500, 2)], 1_000 * 100, 500);
    expect(r.allocations.map((a) => a.allocatedCents / 100)).toEqual([334, 333, 333]);
  });

  it("300 libros al azar: nunca se adjudica más que el monto ni más de lo pedido, y en dólares enteros", () => {
    let seed = 42;
    const rand = () => ((seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31) / 2 ** 31);
    for (let round = 0; round < 300; round++) {
      const orders = Array.from({ length: 1 + Math.floor(rand() * 12) }, (_, i) => o(`o${i}`, 100 + Math.floor(rand() * 50_000), 500 + 25 * Math.floor(rand() * 8), i));
      const amountCents = (1_000 + Math.floor(rand() * 200_000)) * 100;
      const cutoff = clearingBp(orders, amountCents)!;
      const r = allocate(orders, amountCents, cutoff);
      const demandInside = orders.filter((x) => x.bidBp <= cutoff).reduce((s, x) => s + x.nominalCents, 0);
      expect(r.issuedCents).toBe(Math.min(amountCents, demandInside));
      for (const a of r.allocations) {
        const order = orders.find((x) => x.id === a.id)!;
        expect(a.allocatedCents % 100).toBe(0);
        expect(a.allocatedCents).toBeLessThanOrEqual(order.nominalCents);
        if (order.bidBp < cutoff) expect(a.allocatedCents).toBe(order.nominalCents);
        if (order.bidBp > cutoff) expect(a.allocatedCents).toBe(0);
      }
    }
  });
});

describe("formatos y calificaciones", () => {
  it("dólares, tasas y precios en formato argentino", () => {
    expect(formatUSD(123_456)).toBe("US$ 1.234,56");
    expect(formatRate(725)).toBe("7,25 %");
    expect(formatPrice(9_850)).toBe("98,50");
    expect(parseUSD("10.000")).toBe(1_000_000);
    expect(parseUSD("1.000,50")).toBe(100_050);
    expect(parseUSD("US$ 250")).toBe(25_000);
    expect(parseUSD("1,234")).toBeNull();
    expect(parseRateBp("7,25")).toBe(725);
    expect(parseRateBp("7.5 %")).toBe(750);
  });

  it("escala de calificación", () => {
    expect(ratingRank("AAA")).toBe(1);
    expect(isInvestmentGrade("BBB-")).toBe(true);
    expect(isInvestmentGrade("BB+")).toBe(false);
    expect(ratingDirection("A", "AA-")).toBe("sube");
    expect(ratingDirection("A", "A-")).toBe("baja");
  });
});
