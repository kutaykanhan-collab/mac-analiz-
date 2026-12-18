"use client";

import { useState } from "react";

import { AddToSlip } from "@/components/slip-button";
import { Badge } from "@/components/ui/badge";
import { MARKET_GROUPS, MARKET_LABEL, selectionLabel } from "@/lib/labels";
import type { MarketPrediction } from "@/lib/types";
import { cn, odds, pct, signedPct } from "@/lib/utils";

/** Market bazında model / piyasa / nihai olasılık, adil oran ve value. */
export function MarketTable({ markets, home, away, matchId, kickoff }: { markets: MarketPrediction[]; home: string; away: string; matchId?: string; kickoff?: string }) {
  const groups = MARKET_GROUPS.map((g) => ({ ...g, rows: markets.filter((m) => g.markets.includes(m.market)) })).filter(
    (g) => g.rows.length,
  );
  const [tab, setTab] = useState(groups[0]?.title ?? "");
  const cur = groups.find((g) => g.title === tab) ?? groups[0];
  if (!cur) return <p className="text-sm text-muted-foreground">Market yok.</p>;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1" role="tablist">
        {groups.map((g) => (
          <button
            key={g.title}
            role="tab"
            aria-selected={g.title === cur.title}
            onClick={() => setTab(g.title)}
            className={cn(
              "rounded-md px-3 py-1 text-sm text-muted-foreground",
              g.title === cur.title ? "bg-accent text-foreground" : "hover:text-foreground",
            )}
          >
            {g.title}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular">
          <thead className="text-xs text-muted-foreground">
            <tr className="border-b">
              <th className="py-2 text-left font-normal">Market</th>
              <th className="text-left font-normal">Seçim</th>
              <th className="text-right font-normal" title="Saf model olasılığı">Model</th>
              <th className="text-right font-normal" title="Marjı temizlenmiş piyasa olasılığı">Piyasa</th>
              <th className="text-right font-normal">Nihai</th>
              <th className="text-right font-normal">Adil oran</th>
              <th className="text-right font-normal">iddaa</th>
              <th className="text-right font-normal" title="Nihai olasılık × oran − 1">Value</th>
              {matchId && <th />}
            </tr>
          </thead>
          <tbody>
            {cur.rows.map((m, i) => (
              <tr key={i} className="border-b last:border-0">
                <td className="py-1.5 text-muted-foreground">{MARKET_LABEL[m.market] ?? m.market}</td>
                <td className="font-medium">{selectionLabel(m, home, away)}</td>
                <td className="text-right text-muted-foreground">{pct(m.p_model, 1)}</td>
                <td className="text-right text-muted-foreground">{m.p_market !== null ? pct(m.p_market, 1) : "–"}</td>
                <td className="text-right font-semibold">{pct(m.p_final, 1)}</td>
                <td className="text-right">{odds(m.fair_odds)}</td>
                <td className="text-right">{odds(m.odds)}</td>
                <td className="text-right">
                  {m.edge !== null ? (
                    <Badge tone={m.edge > 0 ? "good" : "muted"}>{signedPct(m.edge)}</Badge>
                  ) : (
                    <span className="text-muted-foreground">–</span>
                  )}
                </td>
                {matchId && kickoff && (
                  <td className="pl-2 text-right">
                    <AddToSlip
                      compact
                      leg={{
                        match_id: matchId,
                        home,
                        away,
                        kickoff,
                        market: m.market,
                        selection: m.selection,
                        line: m.line,
                        label: `${MARKET_LABEL[m.market] ?? m.market}: ${selectionLabel(m, home, away)}`,
                        odds: m.odds ?? m.fair_odds,
                        odds_estimated: m.odds === null,
                        p: m.p_final,
                      }}
                    />
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Oranı olmayan marketlerde &quot;adil oran&quot; gösterilir: bulduğun oran bunun üzerindeyse model açısından value vardır.
      </p>
    </div>
  );
}
