"use client";

import { Ticket } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { useSlip } from "@/lib/slip";

/** Kuponda seçim varken sağ altta duran kısayol. */
export function SlipFab() {
  const legs = useSlip();
  const path = usePathname();
  if (!legs.length || path.startsWith("/kupon")) return null;
  const total = legs.reduce((a, l) => a * l.odds, 1);
  return (
    <Link
      href="/kupon"
      className="fixed bottom-20 right-4 z-40 flex items-center gap-2 rounded-full bg-primary px-4 py-3 text-sm font-bold text-primary-foreground shadow-lift md:bottom-6"
    >
      <Ticket className="h-4 w-4" />
      Kuponum · {legs.length} · {total.toFixed(2)}
    </Link>
  );
}
