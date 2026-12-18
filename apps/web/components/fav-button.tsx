"use client";

import { Star } from "lucide-react";

import { toggleFav, useFavs } from "@/lib/favorites";
import { cn } from "@/lib/utils";

export function FavButton({ id, className }: { id: string; className?: string }) {
  const favs = useFavs();
  const on = favs.includes(id);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleFav(id);
      }}
      aria-pressed={on}
      aria-label={on ? "Favorilerden çıkar" : "Favorilere ekle"}
      className={cn("rounded-full p-1.5 transition-colors hover:bg-muted", className)}
    >
      <Star className={cn("h-[18px] w-[18px]", on ? "fill-mid text-mid" : "text-muted-foreground")} />
    </button>
  );
}
