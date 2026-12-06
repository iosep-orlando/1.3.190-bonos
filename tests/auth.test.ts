import { NextRequest } from "next/server";
import { formatDateTime, plural, timeLeft } from "@/lib/format";
import { escapeHtml } from "@/lib/html";
import { SESSION_COOKIE, getSecret, signSession, verifySession } from "@/lib/jwt";
import { homeFor, safeNext } from "@/lib/next-url";
import { adminEmails, roleFor } from "@/lib/roles";
import { proxy } from "@/proxy";

describe("roles por ADMIN_EMAILS", () => {
  const env = { ADMIN_EMAILS: " Admin@Lenga.test, otra@x.co ,," };
  it("lee la lista sin espacios ni mayúsculas", () => {
    expect(adminEmails(env)).toEqual(["admin@lenga.test", "otra@x.co"]);
    expect(adminEmails({})).toEqual([]);
  });
  it("admin si está en la lista; si no, apostador", () => {
    expect(roleFor("ADMIN@lenga.test", env)).toBe("admin");
    expect(roleFor("ana@lenga.test", env)).toBe("user");
    expect(roleFor("admin@lenga.test", {})).toBe("user");
  });
});

describe("sesión con rol (jose)", () => {
  it("firma y verifica", async () => {
    const jwt = await signSession({ sub: "u1", email: "a@b.co", role: "admin" });
    expect(await verifySession(jwt)).toEqual({ sub: "u1", email: "a@b.co", role: "admin" });
  });
  it("rechaza un token alterado o con un rol inventado", async () => {
    const jwt = await signSession({ sub: "u1", email: "a@b.co", role: "user" });
    expect(await verifySession(jwt.slice(0, -2) + "xx")).toBeNull();
    const fake = await signSession({ sub: "u1", email: "a@b.co", role: "superadmin" as "admin" });
    expect(await verifySession(fake)).toBeNull();
  });
  it("en producción el secreto es obligatorio", () => {
    expect(() => getSecret({ NODE_ENV: "production" })).toThrow(/JWT_SECRET/);
    expect(getSecret({ NODE_ENV: "development" }).length).toBeGreaterThan(10);
  });
});

describe("adónde ir después de entrar", () => {
  it("cada rol a su inicio, y solo a páginas que le tocan", () => {
    expect(homeFor("admin")).toBe("/admin");
    expect(homeFor("user")).toBe("/cartera");
    expect(safeNext("/bonos/64f0c0ffee00000000000001", "user")).toBe("/bonos/64f0c0ffee00000000000001");
    expect(safeNext("/admin/bonos/x", "admin")).toBe("/admin/bonos/x");
    expect(safeNext("/admin", "user")).toBe("/cartera");
    expect(safeNext("/cartera", "admin")).toBe("/admin");
    expect(safeNext("https://malo.test", "user")).toBe("/cartera");
    expect(safeNext("//malo.test/bonos", "user")).toBe("/cartera");
    expect(safeNext(undefined, "admin")).toBe("/admin");
  });
});

describe("proxy.ts", () => {
  const request = (path: string, cookie?: string) =>
    new NextRequest(new URL(path, "http://localhost:3000"), { headers: cookie ? { cookie: `${SESSION_COOKIE}=${cookie}` } : {} });
  const location = (r: Response) => r.headers.get("location");

  it("sin sesión, al login recordando adónde iba", async () => {
    expect(location(await proxy(request("/cartera")))).toBe("http://localhost:3000/login?next=%2Fcartera");
    expect(location(await proxy(request("/admin/bonos/1")))).toContain("/login?next=%2Fadmin%2Fbonos%2F1");
  });
  it("un inversor no entra a /admin; el admin no tiene cartera", async () => {
    const user = await signSession({ sub: "u1", email: "a@b.co", role: "user" });
    const admin = await signSession({ sub: "u2", email: "c@d.co", role: "admin" });
    expect(location(await proxy(request("/admin", user)))).toBe("http://localhost:3000/cartera");
    expect(location(await proxy(request("/cartera", user)))).toBeNull();
    expect(location(await proxy(request("/admin", admin)))).toBeNull();
    expect(location(await proxy(request("/cartera", admin)))).toBe("http://localhost:3000/admin");
  });
  it("con sesión, el login lleva al inicio del rol; una sesión alterada se borra", async () => {
    const admin = await signSession({ sub: "u1", email: "a@b.co", role: "admin" });
    expect(location(await proxy(request("/login", admin)))).toBe("http://localhost:3000/admin");
    expect(location(await proxy(request("/login")))).toBeNull();
    const r = await proxy(request("/cartera", "basura"));
    expect(location(r)).toContain("/login");
    expect(r.headers.get("set-cookie")).toContain(`${SESSION_COOKIE}=;`);
  });
  it("una sesión bien firmada de un usuario que no existe no da vueltas: el login la borra", async () => {
    const ghost = await signSession({ sub: "u9", email: "fantasma@b.co", role: "user" });
    const r = await proxy(request("/login?sinSesion=1&next=%2Fcartera", ghost));
    expect(location(r)).toBeNull();
    expect(r.headers.get("set-cookie")).toContain(`${SESSION_COOKIE}=;`);
    expect(SESSION_COOKIE).toBe("lenga_session");
  });
});

describe("formatos", () => {
  it("fechas en hora de Buenos Aires (UTC−3 todo el año), plurales y escapado", () => {
    expect(formatDateTime(null)).toBe("—");
    expect(formatDateTime("2026-12-06T21:00:00Z")).toMatch(/6 dic 2026.*18:00/);
    expect(formatDateTime("2026-07-06T21:00:00Z")).toMatch(/6 jul 2026.*18:00/);
    expect(plural(1, "orden", "órdenes")).toBe("1 orden");
    expect(plural(3, "orden", "órdenes")).toBe("3 órdenes");
    expect(timeLeft(65 * 60_000)).toBe("1 h 5 min");
    expect(timeLeft(30_000)).toBe("menos de 1 min");
    expect(timeLeft(-1)).toBe("0 min");
    expect(timeLeft(26 * 3600_000)).toBe("1 d 2 h");
    expect(timeLeft(8 * 60_000)).toBe("8 min");
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe("&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;");
  });
});
