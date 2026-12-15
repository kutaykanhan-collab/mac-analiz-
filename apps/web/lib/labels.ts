import type { MarketPrediction, Quality, Risk } from "./types";

export const MARKET_LABEL: Record<string, string> = {
  "1X2": "Maç Sonucu",
  DC: "Çifte Şans",
  DNB: "Beraberlikte İade",
  OU: "Alt / Üst",
  HOME_OU: "Ev Sahibi Gol",
  AWAY_OU: "Deplasman Gol",
  BTTS: "Karşılıklı Gol",
  EH: "Handikap",
  HT_OU: "İlk Yarı Alt / Üst",
  HT_1X2: "İlk Yarı Sonucu",
  CS: "Skor",
  BTTS_OU: "KG + 2.5 Üst",
  "1X2_OU": "Sonuç + 2.5 Üst",
  CORNERS_OU: "Korner Alt / Üst",
  CORNERS_1X2: "Daha Çok Korner",
  CORNERS_HOME_OU: "Ev Korner",
  CORNERS_AWAY_OU: "Dep. Korner",
  CARDS_OU: "Kart Alt / Üst",
  CARDS_HOME_OU: "Ev Kart",
  CARDS_AWAY_OU: "Dep. Kart",
  SHOTS_OU: "Şut Alt / Üst",
  SHOTS_HOME_OU: "Ev Şut",
  SHOTS_AWAY_OU: "Dep. Şut",
  SOT_OU: "İsabetli Şut Alt / Üst",
  SOT_HOME_OU: "Ev İsabetli Şut",
  SOT_AWAY_OU: "Dep. İsabetli Şut",
  ML: "Maç Sonucu",
  SPREAD: "Handikap",
  TOTAL: "Toplam Sayı",
  TEAM_HOME_TOTAL: "Ev Sayı",
  TEAM_AWAY_TOTAL: "Dep. Sayı",
};

export const MARKET_GROUPS: { title: string; markets: string[] }[] = [
  { title: "Sonuç", markets: ["1X2", "DC", "DNB", "EH", "ML", "SPREAD"] },
  { title: "Goller", markets: ["OU", "BTTS", "HOME_OU", "AWAY_OU", "BTTS_OU", "1X2_OU", "TOTAL", "TEAM_HOME_TOTAL", "TEAM_AWAY_TOTAL"] },
  { title: "İlk Yarı", markets: ["HT_1X2", "HT_OU"] },
  { title: "Korner", markets: ["CORNERS_OU", "CORNERS_1X2", "CORNERS_HOME_OU", "CORNERS_AWAY_OU"] },
  { title: "Kart", markets: ["CARDS_OU", "CARDS_HOME_OU", "CARDS_AWAY_OU"] },
  { title: "Şut", markets: ["SHOTS_OU", "SOT_OU", "SHOTS_HOME_OU", "SHOTS_AWAY_OU", "SOT_HOME_OU", "SOT_AWAY_OU"] },
];

export const QUALITY: Record<Quality, { label: string; hint: string; tone: "good" | "ok" | "weak" | "muted" }> = {
  rich: { label: "Tam veri", hint: "Gol modeli + korner/kart/şut istatistikleri", tone: "good" },
  thin: { label: "Skor verisi", hint: "Gol modeli yalnızca skorlardan", tone: "ok" },
  cold: { label: "Az veri", hint: "Takımlardan birinin maç sayısı az; tahmin ortalamaya yakın", tone: "weak" },
  odds_only: { label: "Yalnızca oran", hint: "Geçmiş veri yok; olasılıklar iddaa oranından", tone: "muted" },
  none: { label: "Analiz yok", hint: "Veri ve oran yok", tone: "muted" },
};

export const RISK: Record<Risk, { label: string; tone: "good" | "ok" | "weak" }> = {
  low: { label: "Düşük risk", tone: "good" },
  medium: { label: "Orta risk", tone: "ok" },
  high: { label: "Yüksek risk", tone: "weak" },
};

export const STAT_LABEL: Record<string, string> = { corners: "Korner", cards: "Kart", shots: "Şut", sot: "İsabetli şut" };

export function selectionLabel(m: Pick<MarketPrediction, "market" | "selection" | "line">, home?: string, away?: string) {
  const s = m.selection;
  if (["1X2", "HT_1X2", "ML", "CORNERS_1X2"].includes(m.market)) {
    if (s === "1") return home ?? "1";
    if (s === "2") return away ?? "2";
    if (s === "X") return "Beraberlik";
  }
  if (m.market === "DC") return { "1X": "1X", X2: "X2", "12": "12" }[s] ?? s;
  if (m.market === "SPREAD" || m.market === "EH") {
    const side = s === "1" ? home ?? "Ev" : s === "2" ? away ?? "Dep" : "X";
    const ln = s === "2" && m.line !== null ? -m.line : m.line;
    return ln === null ? side : `${side} ${ln > 0 ? "+" : ""}${ln}`;
  }
  return m.line !== null ? `${m.line} ${s}` : s;
}
