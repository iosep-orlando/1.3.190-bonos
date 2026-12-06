import { expect, test, type Page } from "@playwright/test";

// Cada corrida usa sus propios emails y su propio ticker: la base de
// pruebas no hace falta vaciarla.
const run = Date.now().toString(36).slice(-5).toUpperCase();
const mail = (who: string) => `${who}-${run.toLowerCase()}@e2e.test`;
const ADMIN = "admin@e2e.test";
const TICKER = `E${run}`;

async function login(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Mandame el enlace" }).click();
  await expect(page.getByText("Revisá tu correo")).toBeVisible();
  const { mails } = await (await page.request.get(`/api/outbox?para=${encodeURIComponent(email)}`)).json();
  const html = await (await page.request.get(`/api/outbox/${mails[0].id}`)).text();
  await page.goto(html.match(/href="([^"]+auth\/verify[^"]+)"/)![1].replace(/&amp;/g, "&"));
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
}

async function deposit(page: Page, usd: string) {
  await page.goto("/cartera");
  await page.getByLabel("Monto (US$)").fill(usd);
  await page.getByRole("button", { name: "Depositar" }).click();
  await expect(page.getByText("Listo: ya está en tu efectivo.")).toBeVisible();
}

async function offer(page: Page, bondUrl: string, nominal: string, rate: string) {
  await page.goto(bondUrl);
  await page.getByLabel("Nominal (US$)").fill(nominal);
  await page.getByLabel("Tasa mínima que aceptás (%)").fill(rate);
  await page.getByRole("button", { name: /^Ofertar US\$/ }).click();
  await expect(page.getByText(/^Orden cargada/)).toBeVisible();
}

test("emisión, licitación por tasa, adjudicación, cartera, precio con alerta y secundario", async ({ browser }) => {
  // El admin da de alta el emisor y estructura la emisión.
  const admin = await (await browser.newContext()).newPage();
  admin.on("dialog", (d) => d.accept());
  await login(admin, ADMIN);
  await admin.goto("/admin/emisores");
  await admin.getByLabel("Razón social").fill(`Prueba ${run} S.A.`);
  await admin.getByLabel("Calificación", { exact: true }).selectOption("A");
  await admin.getByRole("button", { name: "Agregar" }).click();
  await expect(admin.getByText(`Prueba ${run} S.A.`).first()).toBeVisible();

  await admin.goto("/admin/nueva");
  await admin.getByLabel("Emisor").selectOption({ label: `Prueba ${run} S.A., Energía, A(arg)` });
  await admin.getByLabel("Nombre").fill("ON Clase 1");
  await admin.getByLabel("Ticker").fill(TICKER);
  await admin.getByLabel("Monto a licitar (US$)").fill("100.000");
  await admin.getByRole("button", { name: "Abrir la licitación" }).click();
  await admin.waitForURL(/\/admin\/bonos\/[0-9a-f]{24}$/);
  const bondUrl = new URL(admin.url()).pathname.replace("/admin", "");

  // Tres inversores ofertan: ana 60.000 a 7 %, beto 80.000 a 7,5 %, carla 50.000 a 8 %.
  const ana = await (await browser.newContext()).newPage();
  await login(ana, mail("ana"));
  await deposit(ana, "100.000");
  await ana.goto(bondUrl);
  await ana.getByLabel("Nominal (US$)").fill("200.000");
  await ana.getByLabel("Tasa mínima que aceptás (%)").fill("7");
  await ana.getByRole("button", { name: /^Ofertar/ }).click();
  await expect(ana.getByText(/^No te alcanza el efectivo/)).toBeVisible();
  await offer(ana, bondUrl, "60.000", "7,00");

  const beto = await (await browser.newContext()).newPage();
  await login(beto, mail("beto"));
  await deposit(beto, "100.000");
  await offer(beto, bondUrl, "80.000", "7,50");

  const carla = await (await browser.newContext()).newPage();
  await login(carla, mail("carla"));
  await deposit(carla, "60.000");
  await offer(carla, bondUrl, "50.000", "8");
  await carla.goto("/cartera");
  await expect(carla.getByTestId("disponible")).toHaveText("US$ 10.000,00");

  // El libro: 190 mil de demanda; 7,50 % cubre los 100 mil. Adjudica.
  await admin.goto(`/admin${bondUrl}`);
  await expect(admin.getByTestId("demanda")).toHaveText("US$ 190 mil");
  await expect(admin.getByTestId("emitiria")).toHaveText("US$ 100.000,00");
  await admin.getByRole("button", { name: "Adjudicar con 7,50 %" }).click();
  await expect(admin.getByText("Resultado de la licitación")).toBeVisible();

  // Ana entra entera; beto recibe lo que queda (40.000); carla queda afuera y recupera su efectivo.
  await ana.goto("/cartera");
  await expect(ana.getByTestId("disponible")).toHaveText("US$ 40.000,00");
  await expect(ana.getByRole("row", { name: new RegExp(TICKER) })).toContainText("US$ 60.000,00");
  await beto.goto("/cartera");
  await expect(beto.getByTestId("disponible")).toHaveText("US$ 60.000,00");
  await carla.goto("/cartera");
  await expect(carla.getByTestId("disponible")).toHaveText("US$ 60.000,00");
  await expect(carla.getByText("Afuera del corte")).toBeVisible();

  // El precio baja 3 %: alerta para los tenedores (avisan desde 2 %), no para carla.
  await admin.goto(`/admin${bondUrl}`);
  await admin.getByLabel("Precio", { exact: true }).fill("97");
  await admin.getByRole("button", { name: "Publicar precio" }).click();
  await expect(admin.getByTestId("precio-admin")).toHaveText("97,00");
  await beto.goto("/alertas");
  await expect(beto.getByText(`${TICKER} bajó 3,00 %`)).toBeVisible();
  await carla.goto("/alertas");
  await expect(carla.getByText(`${TICKER} bajó`)).toHaveCount(0);

  // Carla compra en el secundario a 97 + corrido (cero el día de la emisión).
  await carla.goto(bondUrl);
  await carla.getByLabel("Nominal (US$)").fill("10.000");
  await expect(carla.getByTestId("total")).toHaveText("US$ 9.700,00");
  await carla.getByRole("button", { name: "Comprar por US$ 9.700,00" }).click();
  await expect(carla.getByText(/^Compraste US\$ 10\.000,00/)).toBeVisible();
  await carla.goto("/cartera");
  await expect(carla.getByTestId("disponible")).toHaveText("US$ 50.300,00");
});

test("seguridad: la API de pagos pide admin o el secreto del cron, y un inversor no entra a /admin", async ({ page }) => {
  expect((await page.request.post("/api/pagos/procesar")).status()).toBe(401);
  expect((await page.request.post("/api/pagos/procesar", { headers: { authorization: "Bearer cualquiera" } })).status()).toBe(401);
  expect((await page.request.post("/api/emisiones", { data: {} })).status()).toBe(401);
  await login(page, mail("curioso"));
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/cartera$/);
  expect((await page.request.post("/api/emisiones", { data: {} })).status()).toBe(403);
});
