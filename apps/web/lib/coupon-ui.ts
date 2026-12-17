import { CircleDot, Clock3, Crosshair, Flag, Goal, type LucideIcon, RectangleVertical, Scale, Shuffle, Trophy } from "lucide-react";

import type { Risk } from "./types";

export const RISK_UI: Record<Risk, { label: string; stripe: string; text: string; soft: string }> = {
  low: { label: "Güvenli", stripe: "bg-safe", text: "text-safe", soft: "bg-safe/10" },
  medium: { label: "Orta risk", stripe: "bg-mid", text: "text-mid", soft: "bg-mid/15" },
  high: { label: "Yüksek risk", stripe: "bg-high", text: "text-high", soft: "bg-high/10" },
};

const MARKET_FAMILY: Record<string, string> = {
  "1X2": "result", DC: "result", DNB: "result", ML: "result", EH: "handicap", SPREAD: "handicap",
  OU: "goals", TOTAL: "goals", BTTS: "btts", HT_OU: "first_half", HT_1X2: "first_half",
  CORNERS_OU: "corners", CARDS_OU: "cards", SHOTS_OU: "shots", SOT_OU: "shots",
};

export const FAMILY_UI: Record<string, { icon: LucideIcon; label: string; tint: string }> = {
  result: { icon: Trophy, label: "Maç sonucu", tint: "text-primary bg-primary/10" },
  goals: { icon: Goal, label: "Gol", tint: "text-safe bg-safe/10" },
  btts: { icon: Shuffle, label: "Karşılıklı gol", tint: "text-cyan bg-cyan/10" },
  corners: { icon: Flag, label: "Korner", tint: "text-mid bg-mid/15" },
  cards: { icon: RectangleVertical, label: "Kart", tint: "text-high bg-high/10" },
  shots: { icon: Crosshair, label: "Şut", tint: "text-cyan bg-cyan/10" },
  first_half: { icon: Clock3, label: "İlk yarı", tint: "text-primary bg-primary/10" },
  handicap: { icon: Scale, label: "Handikap", tint: "text-primary bg-primary/10" },
  other: { icon: CircleDot, label: "Diğer", tint: "text-muted-foreground bg-muted" },
};

export function familyOf(market: string, family?: string | null) {
  return FAMILY_UI[family ?? MARKET_FAMILY[market] ?? "other"] ?? FAMILY_UI.other!;
}
