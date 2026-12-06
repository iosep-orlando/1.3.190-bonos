import nextJest from "next/jest.js";

// Jest con la configuración de Next.js (compila TypeScript con SWC, igual
// que la app). Los tests unitarios de lib/ viven en tests/; los de punta a
// punta, con Playwright, en e2e/.
const createJestConfig = nextJest({ dir: "./" });

const custom = {
  testEnvironment: "node",
  testMatch: ["<rootDir>/tests/**/*.test.ts"],
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/$1" },
  // La lógica (lib/) y el proxy; no el cableado con Next.js y MongoDB (db.ts, api.ts,
  // page-auth.ts), que se prueba de punta a punta con Playwright.
  collectCoverageFrom: ["lib/**/*.ts", "proxy.ts", "!lib/context/**", "!lib/use-now.ts", "!lib/fetcher.ts", "!lib/db.ts", "!lib/api.ts", "!lib/page-auth.ts", "!lib/store/profile.ts", "!lib/simdb.ts"],
  coverageReporters: ["text", "text-summary", "cobertura"],
};

// jose y mingo se publican solo como módulos ES: Jest los tiene que
// compilar (next/jest, por defecto, no compila nada de node_modules).
export default async function config() {
  const result = await createJestConfig(custom)();
  result.transformIgnorePatterns = ["/node_modules/(?!(jose|mingo)/)", "^.+\\.module\\.(css|sass|scss)$"];
  return result;
}
