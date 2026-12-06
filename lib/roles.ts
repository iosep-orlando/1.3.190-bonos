import type { Role } from "./types";

// ---------------------------------------------------------------------------
// Quién es admin: los emails de ADMIN_EMAILS (separados por comas). Los
// demás que entran son inversores. Nadie se puede hacer admin desde la web.
// ---------------------------------------------------------------------------

export function adminEmails(env: Record<string, string | undefined> = process.env): string[] {
  return (env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function roleFor(email: string, env: Record<string, string | undefined> = process.env): Role {
  return adminEmails(env).includes(email.trim().toLowerCase()) ? "admin" : "user";
}
