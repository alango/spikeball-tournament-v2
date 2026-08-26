"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const tabs = [
  { href: "/", label: "Standings" },
  { href: "/round", label: "Round" },
  { href: "/past", label: "Past" },
  { href: "/admin", label: "Admin" },
];

export function Nav() {
  const path = usePathname();
  return (
    <nav className="sticky top-0 z-10 border-b border-amber-200 bg-amber-50">
      <div className="mx-auto flex max-w-2xl gap-1 px-2">
        {tabs.map((t) => {
          const active = t.href === "/" ? path === "/" : path.startsWith(t.href);
          return (
            <Link
              key={t.href}
              href={t.href}
              className={`px-3 py-3 text-sm font-medium transition-colors ${
                active
                  ? "border-b-2 border-teal-700 text-teal-800"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {t.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
