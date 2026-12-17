import { cn } from "@/lib/utils";

/** Güç göstergesi: 1-5 arası, form ve istatistik sinyallerinin desteği. Beş bölmeli çubuk. */
export function Strength({ value, className, showLabel = true }: { value: number | null | undefined; className?: string; showLabel?: boolean }) {
  if (value === null || value === undefined) return null;
  const v = Math.max(0, Math.min(5, value));
  const tone = v >= 4 ? "bg-safe" : v >= 3 ? "bg-mid" : "bg-high";
  const word = v >= 4.5 ? "çok güçlü" : v >= 3.5 ? "güçlü" : v >= 2.5 ? "orta" : "zayıf";
  return (
    <span className={cn("inline-flex items-center gap-2", className)} title={`Güç göstergesi ${v.toFixed(1)} / 5`}>
      <span className="flex gap-[3px]" aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => (
          <span
            key={i}
            className={cn("h-2 w-3.5 rounded-full", i <= Math.round(v) ? tone : "bg-muted-foreground/20")}
          />
        ))}
      </span>
      {showLabel && <span className="text-xs text-muted-foreground">{word}</span>}
      <span className="sr-only">Güç göstergesi {v.toFixed(1)} / 5</span>
    </span>
  );
}
