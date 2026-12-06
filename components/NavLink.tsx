"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const path = usePathname();
  const active = href === "/" ? path === "/" || path.startsWith("/bonos") : href === "/admin" ? path === "/admin" || path.startsWith("/admin/bonos") || path === "/admin/nueva" : path.startsWith(href);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`rounded-md px-3 py-1.5 font-medium ${active ? "bg-crema/12 text-crema" : "text-crema/70 hover:text-crema"}`}
    >
      {children}
    </Link>
  );
}
