import type { Metadata } from "next";
import { Suspense } from "react";
import VerifyLogin from "@/components/VerifyLogin";

export const metadata: Metadata = { title: "Entrar" };

export default function VerifyPage() {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-12">
      <Suspense>
        <VerifyLogin />
      </Suspense>
    </main>
  );
}
