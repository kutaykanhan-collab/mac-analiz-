import { CheckCircle2, CircleDashed, MinusCircle, XCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { QUALITY, RISK } from "@/lib/labels";
import type { LegOutcome, Quality, Risk } from "@/lib/types";

export function QualityBadge({ q }: { q: Quality | null }) {
  if (!q) return null;
  const d = QUALITY[q];
  return (
    <Badge tone={d.tone} title={d.hint}>
      {d.label}
    </Badge>
  );
}

export function RiskBadge({ risk }: { risk: Risk }) {
  const d = RISK[risk] ?? RISK.medium;
  return <Badge tone={d.tone}>{d.label}</Badge>;
}

export function OutcomeIcon({ outcome, className = "h-4 w-4" }: { outcome: LegOutcome; className?: string }) {
  if (outcome === "won") return <CheckCircle2 className={`${className} text-win`} aria-label="Tuttu" />;
  if (outcome === "lost") return <XCircle className={`${className} text-loss`} aria-label="Yattı" />;
  if (outcome === "void") return <MinusCircle className={`${className} text-muted-foreground`} aria-label="İade" />;
  return <CircleDashed className={`${className} text-muted-foreground`} aria-label="Bekliyor" />;
}

export function OutcomeBadge({ outcome }: { outcome: LegOutcome }) {
  const map = {
    won: { tone: "good", label: "Tuttu" },
    lost: { tone: "bad", label: "Yattı" },
    void: { tone: "muted", label: "İade" },
    pending: { tone: "outline", label: "Bekliyor" },
  } as const;
  const d = map[outcome];
  return <Badge tone={d.tone}>{d.label}</Badge>;
}
