import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import LoginForm from "@/components/LoginForm";
import { isOutbox } from "@/lib/mail";

export const metadata: Metadata = { title: "Entrar" };

export default function LoginPage() {
  return (
    <main className="mx-auto w-full max-w-md px-4 py-12">
      <h1 className="titulo text-4xl text-bosque">Entrá con tu email</h1>
      <p className="mt-2 text-muted">Sin contraseña: te mandamos un enlace que vale 15 minutos. Si es tu primera vez, se abre tu cuenta de inversor.</p>
      {/* useSearchParams (?next=) va en Suspense. */}
      <Suspense>
        <LoginFormForMode />
      </Suspense>
    </main>
  );
}

/** En la demo publicada (bandeja), el formulario lo explica y lleva a /bandeja. */
async function LoginFormForMode() {
  await connection(); // MAIL_TRANSPORT se lee al pedir la página, no al compilar
  return <LoginForm demo={isOutbox()} />;
}
