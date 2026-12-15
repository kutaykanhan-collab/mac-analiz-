import { cn } from "@/lib/utils";

/** Yatay olasılık çubuğu. Birden fazla parça verilirse yığılmış gösterilir (ör. 1-X-2). */
export function ProbBar({
  parts,
  className,
}: {
  parts: { value: number; label?: string; className?: string }[];
  className?: string;
}) {
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return (
    <div className={cn("flex h-2 w-full overflow-hidden rounded-full bg-muted", className)}>
      {parts.map((p, i) => (
        <div
          key={i}
          title={p.label ? `${p.label}: %${((p.value / total) * 100).toFixed(0)}` : undefined}
          className={cn("h-full", p.className ?? "bg-primary")}
          style={{ width: `${(p.value / total) * 100}%` }}
        />
      ))}
    </div>
  );
}
