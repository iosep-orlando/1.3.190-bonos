import type { Metadata } from "next";
import localFont from "next/font/local";
import { Suspense } from "react";
import Session from "@/components/Session";
import "./globals.css";

// Dos familias con licencia OFL, servidas desde el propio sitio: compilar no
// depende de la red.
const newsreader = localFont({ src: "./fonts/newsreader-variable.woff2", variable: "--font-newsreader", weight: "200 800", display: "swap" });
const instrument = localFont({ src: "./fonts/instrument-sans-variable.woff2", variable: "--font-instrument", weight: "400 700", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Lenga · Renta fija", template: "%s · Lenga" },
  description: "Obligaciones negociables en dólares: licitaciones por tasa, screener, cartera con cobros programados y alertas.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es-AR" className={`${newsreader.variable} ${instrument.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col bg-crema font-sans text-tinta">
        {/* La sesión se lee en cada petición: va en Suspense (Cache Components). */}
        <Suspense fallback={<div className="h-16 bg-bosque" />}>
          <Session>{children}</Session>
        </Suspense>
        <footer className="mt-auto border-t border-line">
          <p className="mx-auto max-w-6xl px-5 py-6 text-xs text-muted">
            Lenga es un sitio de práctica (proyecto 1.3.190 de CodeCrypto Academy): los emisores son inventados, el dinero es simulado y nada de esto es una recomendación de inversión.
          </p>
        </footer>
      </body>
    </html>
  );
}
