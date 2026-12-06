import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// Pruebas de punta a punta: emisión → órdenes → adjudicación → cartera →
// precio y alertas → compra en el secundario, en un navegador de verdad
// contra la app compilada.
//
// Necesitan MongoDB (usan su propia base, bonos_e2e). El correo va a la
// bandeja de demo (MAIL_TRANSPORT=outbox), de donde se lee el enlace para
// entrar; los documentos, a MongoDB (sin S3_BUCKET). La app se compila y
// arranca sola en el puerto 3100. La cadena de MongoDB (con usuario, si tu
// Mongo lo pide) se toma de .env.local, como la app.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const PORT = 3100;
const BASE = `http://localhost:${PORT}`;

// El mismo secreto para la app y para las pruebas (e2e/sesion.spec.ts firma una sesión a mano).
const E2E_JWT_SECRET = "e2e-solo-para-pruebas-0123456789";
process.env.JWT_SECRET = E2E_JWT_SECRET;

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: BASE, trace: "retain-on-failure", ...devices["Desktop Chrome"] },
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: BASE,
    timeout: 240_000,
    reuseExistingServer: false,
    env: {
      MONGODB_URI: process.env.MONGODB_URI ?? "mongodb://localhost:27017",
      MONGODB_DB: "bonos_e2e",
      APP_URL: BASE,
      MAIL_TRANSPORT: "outbox",
      ADMIN_EMAILS: "admin@e2e.test",
      JWT_SECRET: E2E_JWT_SECRET,
      S3_BUCKET: "",
    },
  },
});
