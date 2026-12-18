"use client";

import { Check, Plus } from "lucide-react";

import { legId, type SlipLeg, toggleLeg, useSlip } from "@/lib/slip";
import { cn } from "@/lib/utils";

/** Bir seçimi "Kuponum"a ekler/çıkarır. */
export function AddToSlip({ leg, className, compact = false }: { leg: SlipLeg; className?: string; compact?: boolean }) {
  const slip = useSlip();
  const inSlip = slip.some((x) => legId(x) === legId(leg));
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleLeg(leg);
      }}
      aria-pressed={inSlip}
      aria-label={inSlip ? "Kupondan çıkar" : "Kupona ekle"}
      className={cn(
        "inline-flex items-center justify-center gap-1 rounded-full font-semibold transition-colors",
        compact ? "h-7 w-7" : "px-3 py-1.5 text-xs",
        inSlip ? "bg-primary text-primary-foreground" : "border bg-card text-foreground hover:bg-muted",
        className,
      )}
    >
      {inSlip ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
      {!compact && (inSlip ? "Kuponda" : "Kupona ekle")}
    </button>
  );
}
