"use client";

import { Activity, Archive, BarChart3, Home, ListOrdered, Radio, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { ThemeToggle } from "@/components/theme-toggle";
import { STATIC } from "@/lib/data";
import { cn } from "@/lib/utils";

const ALL_NAV = [
  { href: "/", label: "Bugün", icon: Home },
  { href: "/live", label: "Canlı", icon: Radio },
  { href: "/matches", label: "Maçlar", icon: ListOrdered },
  { href: "/archive", label: "Arşiv", icon: Archive },
  { href: "/performance", label: "Performans", icon: BarChart3 },
  { href: "/admin", label: "Admin", icon: Settings },
];
// Sunucusuz modda admin paneli yok; menüde yer kaplamasın
export const NAV = STATIC ? ALL_NAV.filter((n) => n.href !== "/admin") : ALL_NAV;

function active(path: string, href: string) {
  return href === "/" ? path === "/" : path.startsWith(href);
}

export function SiteHeader() {
  const path = usePathname();
  return (
    <>
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur">
        <div className="container flex h-14 items-center gap-6">
          <Link href="/" className="flex items-center gap-2 font-semibold">
            <Activity className="h-5 w-5 text-primary" />
            <span>Maç Analiz</span>
          </Link>
          <nav className="hidden flex-1 items-center gap-1 md:flex">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={cn(
                  "rounded-md px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground",
                  active(path, n.href) && "bg-accent text-foreground",
                )}
              >
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto md:ml-0">
            <ThemeToggle />
          </div>
        </div>
      </header>
      {/* Mobil alt menü */}
      <nav
        style={{ gridTemplateColumns: `repeat(${NAV.length}, minmax(0, 1fr))` }}
        className="fixed inset-x-0 bottom-0 z-40 grid border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        {NAV.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            className={cn(
              "flex flex-col items-center gap-0.5 py-2 text-[11px] text-muted-foreground",
              active(path, n.href) && "text-primary",
            )}
          >
            <n.icon className="h-5 w-5" />
            {n.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
