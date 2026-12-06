import { memoryDb } from "./memory-db";

// Los mismos índices únicos que crea lib/db.ts.
export const UNIQUE = {
  users: [["email"]],
  magic_links: [["tokenHash"]],
  issuers: [["name"]],
  bonds: [["ticker"]],
  holdings: [["ref"]],
  payments: [["holdingId", "date"]],
  movements: [["ref"]],
  files: [["key"]],
};

export function freshCollections() {
  const db = memoryDb(UNIQUE);
  const names = { users: "users", magicLinks: "magic_links", issuers: "issuers", bonds: "bonds", orders: "orders", holdings: "holdings", payments: "payments", movements: "movements", prices: "prices", alerts: "alerts", documents: "documents", files: "files", settings: "settings", outbox: "outbox" } as const;
  return Object.fromEntries(Object.entries(names).map(([k, v]) => [k, db.collection(v)])) as unknown as Record<keyof typeof names, ReturnType<typeof db.collection>>;
}
