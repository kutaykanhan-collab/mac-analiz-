// Canlı veri kaynakları (tarayıcıdan doğrudan okunur; hepsi CORS'a izin veriyor — "Kaynak kontrolü" iş akışı ile doğrulandı).
//  - Maçkolik livedata: bültendeki bütün maçlar; dakika, skor, ilk yarı, kırmızı kart, maç öncesi iddaa oranları.
//  - ESPN: büyük liglerde canlı şut, isabetli şut, topa sahip olma, korner.
//  - Sofascore: canlı xG (deneysel; veri merkezlerinden engelli, telefondan çalışabilir; çalışmazsa sessizce kapanır).

export interface LiveStats {
  shots: [number, number] | null;
  sot: [number, number] | null;
  possession: [number, number] | null;
  corners: [number, number] | null;
  xg: [number, number] | null;
  source: string[];
}

export interface LiveMatch {
  id: string; // "mk:<maçkolik id>" — sitedeki analizlerle aynı kimlik
  home: string;
  away: string;
  competition: string;
  status: "1H" | "HT" | "2H" | "ET" | "FT" | "NS" | "OTHER";
  minute: number;
  minuteLabel: string;
  half: 1 | 2;
  gh: number;
  ga: number;
  htH: number | null;
  htA: number | null;
  redH: number;
  redA: number;
  kickoff: string;
  odds: { o1: number; ox: number; o2: number; under: number; over: number } | null;
  stats: LiveStats;
}

const MK = "https://vd.mackolik.com/livedata?group=0";
const ESPN = "https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard";
const SOFA = "https://api.sofascore.com/api/v1";

const num = (x: unknown) => {
  const v = Number(x);
  return Number.isFinite(v) ? v : 0;
};

// ---------------------------------------------------------------- ad eşleştirme (pipeline/name_match.py ile aynı fikir)
const DROP = /\b(fc|cf|sc|ac|afc|sk|fk|as|ss|us|ssc|acf|ogc|losc|rc|rcd|cd|sl|kaa|krc|rsc|vfb|vfl|tsg|bc|jk|1|04|05|96|98)\b/g;
function tokens(s: string) {
  return s
    .replace(/ı/g, "i")
    .replace(/İ/g, "I")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(DROP, " ")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}
export function similarity(a: string, b: string) {
  const ta = tokens(a);
  const tb = tokens(b);
  const na = ta.join("");
  const nb = tb.join("");
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  let s = 0;
  if (na.includes(nb) || nb.includes(na)) s = 0.9;
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const cand = short.filter((t) => t.length >= 3);
  if (cand.length && cand.every((t) => long.some((l) => l.startsWith(t) || t.startsWith(l)))) s = Math.max(s, 0.85);
  if (na.length >= 4 && na.slice(0, 4) === nb.slice(0, 4)) s = Math.max(s, 0.8);
  // bigram Dice benzerliği
  const bg = (x: string) => new Set(Array.from({ length: Math.max(x.length - 1, 0) }, (_, i) => x.slice(i, i + 2)));
  const A = bg(na);
  const B = bg(nb);
  let inter = 0;
  A.forEach((x) => B.has(x) && inter++);
  return Math.max(s, (2 * inter) / Math.max(A.size + B.size, 1));
}

// ---------------------------------------------------------------- Maçkolik
function parseMinute(text: string): number {
  const m = String(text).match(/(\d+)/);
  return m ? Math.min(Number(m[1]), 90) : 0;
}

export async function fetchMackolik(signal?: AbortSignal, includeFinished = false): Promise<LiveMatch[]> {
  const r = await fetch(MK, { cache: "no-store", signal });
  if (!r.ok) throw new Error(`Maçkolik ${r.status}`);
  const d = (await r.json()) as { m?: unknown[][] };
  const out: LiveMatch[] = [];
  for (const m of d.m ?? []) {
    if (!Array.isArray(m) || m.length < 37 || m[23] !== 1) continue; // yalnızca futbol
    const code = num(m[5]);
    const status = code === 1 ? "1H" : code === 2 ? "HT" : code === 3 ? "2H" : code === 5 || code === 6 ? "ET" : code === 4 ? "FT" : code === 0 ? "NS" : "OTHER";
    if (!["1H", "HT", "2H"].includes(status) && !(includeFinished && status === "FT")) continue;
    const det = (m[15] ?? {}) as Record<string, unknown>;
    const info = (m[36] ?? []) as unknown[];
    const minute = status === "HT" ? 45 : parseMinute(String(m[6]));
    const o = [m[18], m[19], m[20], m[21], m[22]].map(num);
    out.push({
      id: `mk:${m[0]}`,
      home: String(m[2]),
      away: String(m[4]),
      competition: `${info[1] ?? ""} ${info[3] ?? ""}`.trim(),
      status: status as LiveMatch["status"],
      minute,
      minuteLabel: status === "HT" ? "İY" : `${String(m[6])}'`,
      half: status === "2H" || status === "HT" ? 2 : 1,
      gh: num(m[12]),
      ga: num(m[13]),
      htH: det.h1 !== undefined && status !== "1H" ? num(det.h1) : null,
      htA: det.h2 !== undefined && status !== "1H" ? num(det.h2) : null,
      redH: num(det.k1),
      redA: num(det.k2),
      kickoff: `${String(m[35])} ${String(m[16])}`,
      odds: (o[0] ?? 0) >= 1 && (o[1] ?? 0) > 1 && (o[2] ?? 0) >= 1
        ? { o1: o[0] ?? 0, ox: o[1] ?? 0, o2: o[2] ?? 0, under: o[3] ?? 0, over: o[4] ?? 0 }
        : null,
      stats: { shots: null, sot: null, possession: null, corners: null, xg: null, source: ["Maçkolik"] },
    });
  }
  // Devre arasında "45" dakika ikinci yarının başı sayılır (model kalan süreyi buna göre hesaplar)
  return out;
}

// ---------------------------------------------------------------- ESPN
interface EspnStat {
  name: string;
  displayValue: string;
}
interface EspnEvent {
  id: string;
  date: string;
  status: { type: { state: string } };
  competitions: { competitors: { homeAway: string; team: { displayName: string; shortDisplayName?: string }; statistics?: EspnStat[] }[] }[];
}

export interface EspnLive {
  id: string;
  home: string;
  away: string;
  date: string;
  stats: Record<string, [number, number]>;
}

function ymd(d: Date) {
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
}

export async function fetchEspn(signal?: AbortSignal): Promise<EspnLive[]> {
  const r = await fetch(`${ESPN}?dates=${ymd(new Date())}`, { cache: "no-store", signal });
  if (!r.ok) throw new Error(`ESPN ${r.status}`);
  const d = (await r.json()) as { events?: EspnEvent[] };
  const out: EspnLive[] = [];
  for (const e of d.events ?? []) {
    if (e.status?.type?.state !== "in") continue;
    const comp = e.competitions?.[0];
    const h = comp?.competitors.find((c) => c.homeAway === "home");
    const a = comp?.competitors.find((c) => c.homeAway === "away");
    if (!h || !a) continue;
    const get = (c: typeof h) => Object.fromEntries((c.statistics ?? []).map((s) => [s.name, Number(s.displayValue)]));
    const sh = get(h);
    const sa = get(a);
    const stats: Record<string, [number, number]> = {};
    for (const k of ["totalShots", "shotsOnTarget", "possessionPct", "wonCorners"]) {
      if (Number.isFinite(sh[k]) && Number.isFinite(sa[k])) stats[k] = [sh[k] as number, sa[k] as number];
    }
    out.push({ id: e.id, home: h.team.displayName, away: a.team.displayName, date: e.date, stats });
  }
  return out;
}

// ---------------------------------------------------------------- Sofascore (deneysel)
let sofaDisabled = false;
interface SofaEvent {
  id: number;
  homeTeam: { name: string };
  awayTeam: { name: string };
}

export async function fetchSofascore(signal?: AbortSignal): Promise<SofaEvent[]> {
  if (sofaDisabled) return [];
  try {
    const r = await fetch(`${SOFA}/sport/football/events/live`, { cache: "no-store", signal });
    if (!r.ok) {
      sofaDisabled = true;
      return [];
    }
    const d = (await r.json()) as { events?: SofaEvent[] };
    return d.events ?? [];
  } catch {
    sofaDisabled = true;
    return [];
  }
}

export async function fetchSofaXg(eventId: number, signal?: AbortSignal): Promise<[number, number] | null> {
  if (sofaDisabled) return null;
  try {
    const r = await fetch(`${SOFA}/event/${eventId}/statistics`, { cache: "no-store", signal });
    if (!r.ok) return null;
    const d = (await r.json()) as { statistics?: { period: string; groups: { statisticsItems: { key: string; homeValue: number; awayValue: number }[] }[] }[] };
    const all = d.statistics?.find((s) => s.period === "ALL");
    for (const g of all?.groups ?? []) {
      for (const it of g.statisticsItems) if (it.key === "expectedGoals") return [Number(it.homeValue), Number(it.awayValue)];
    }
  } catch {
    /* yok */
  }
  return null;
}

export const sofascoreAvailable = () => !sofaDisabled;

/** ESPN / Sofascore maçını Maçkolik maçına bağlar (iki takım adının benzerliği). */
export function bestMatch<T extends { home: string; away: string }>(m: LiveMatch, list: T[], min = 1.45): T | null {
  let best: T | null = null;
  let bs = 0;
  for (const x of list) {
    const s = similarity(m.home, x.home) + similarity(m.away, x.away);
    if (s > bs) {
      bs = s;
      best = x;
    }
  }
  return bs >= min ? best : null;
}
