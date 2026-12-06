import { expect, test } from "@playwright/test";
import { SESSION_COOKIE, signSession } from "../lib/jwt";

// Una sesión bien firmada de un usuario que no está en la base (por ejemplo,
// después de vaciarla) tiene que llevar al login y borrarse, no dar vueltas
// entre /login y /cartera.
test("sesión de un usuario que no existe: muestra el login, sin dar vueltas", async ({ page, context, baseURL }) => {
  const jwt = await signSession({ sub: "64f0c0ffee00000000000009", email: "viejo@otro-proyecto.test", role: "user" });
  await context.addCookies([{ name: SESSION_COOKIE, value: jwt, url: baseURL! }]);
  await page.goto("/cartera");
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page).toHaveURL(/\/login\?sinSesion=1&next=%2Fcartera/);
  expect((await context.cookies()).some((c) => c.name === SESSION_COOKIE)).toBe(false);
});
