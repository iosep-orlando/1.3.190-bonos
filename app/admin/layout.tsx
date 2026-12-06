import { Suspense } from "react";
import { pageAdmin } from "@/lib/page-auth";

// Todo /admin: proxy.ts ya frena a los inversores con el rol del JWT; acá
// se confirma con la base (un inversor ve un 404).
export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <main className="mx-auto w-full max-w-6xl px-5 py-10">
      <Suspense fallback={<p className="text-muted">Cargando…</p>}>
        <Gate>{children}</Gate>
      </Suspense>
    </main>
  );
}

async function Gate({ children }: { children: React.ReactNode }) {
  await pageAdmin();
  return <>{children}</>;
}
