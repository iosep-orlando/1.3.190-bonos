"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { api, errorMessage } from "@/lib/fetcher";
import FormError from "./FormError";
import { button } from "./ui";

/**
 * Un formulario que manda sus campos a la API (como JSON, o multipart si
 * lleva un archivo), muestra el error del servidor tal cual y, si sale bien,
 * vuelve a pedir la página (router.refresh) para ver el cambio.
 */
export default function ActionForm({
  action,
  method = "POST",
  submit,
  pendingLabel = "Guardando…",
  done,
  redirectTo,
  confirm,
  multipart = false,
  resetOnDone = false,
  className = "space-y-4",
  buttonClass = button,
  children,
}: {
  action: string;
  method?: "POST" | "PUT" | "DELETE";
  submit: string;
  pendingLabel?: string;
  /** Mensaje cuando sale bien. */
  done?: string;
  /** Adónde ir si sale bien; ":ruta.al.campo" se reemplaza con la respuesta (ej. "/admin/bonos/:bond.id"). */
  redirectTo?: string;
  confirm?: string;
  multipart?: boolean;
  resetOnDone?: boolean;
  className?: string;
  buttonClass?: string;
  children?: ReactNode;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (confirm && !window.confirm(confirm)) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      const result = await api<Record<string, unknown>>(action, multipart ? { method, body: data } : { method, json: Object.fromEntries(data.entries()) });
      if (redirectTo) {
        router.push(redirectTo.replace(/:([\w.]+)/g, (_, path: string) => String(path.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], result))));
        return;
      }
      if (resetOnDone) form.reset();
      setMessage(done ?? null);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className={className}>
      {children}
      <FormError message={error} />
      {message && (
        <p role="status" className="text-sm text-sube">
          {message}
        </p>
      )}
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? pendingLabel : submit}
      </button>
    </form>
  );
}
