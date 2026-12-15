import { pct } from "@/lib/utils";

/** Skor olasılık ısı haritası (satır: ev sahibi golü, sütun: deplasman golü). */
export function ScoreMatrix({ m, home, away }: { m: number[][]; home: string; away: string }) {
  const n = Math.min(m.length, 6);
  const max = Math.max(...m.slice(0, n).flatMap((r) => r.slice(0, n)));
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-1 text-center text-xs tabular">
        <thead>
          <tr>
            <th className="text-left font-normal text-muted-foreground">
              <span className="block max-w-[6rem] truncate">{home} ↓</span>
              <span className="block max-w-[6rem] truncate">{away} →</span>
            </th>
            {Array.from({ length: n }, (_, j) => (
              <th key={j} className="font-medium text-muted-foreground">
                {j}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: n }, (_, i) => (
            <tr key={i}>
              <th className="font-medium text-muted-foreground">{i}</th>
              {Array.from({ length: n }, (_, j) => {
                const v = m[i]?.[j] ?? 0;
                const a = max ? v / max : 0;
                return (
                  <td
                    key={j}
                    className="rounded px-1 py-1.5"
                    style={{ backgroundColor: `hsl(var(--primary) / ${0.06 + a * 0.75})` }}
                    title={`${i}-${j}: ${pct(v, 1)}`}
                  >
                    {v >= 0.005 ? pct(v, v >= 0.1 ? 0 : 1) : ""}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
