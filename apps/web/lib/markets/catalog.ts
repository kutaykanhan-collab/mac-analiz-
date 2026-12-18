/**
 * Geniş market kataloğu: bahis sitelerindeki market türlerinin (maç, toplamlar, handikaplar, yarılar,
 * dakika, kombolar, korner, kart, isabetli şut, şut, penaltı) modelden hesaplanan olasılıkları ve adil oranları.
 *
 * Kaynaklar:
 *  - Gol marketleri: maçın skor matrisi (Dixon-Coles Poisson).
 *  - Yarı ve dakika marketleri: aynı gol beklentisi + canlı modeldeki dakika profili (goller maç ilerledikçe
 *    artar; g parametresi geri testle bulundu).
 *  - Korner/kart/şut/isabetli şut: takım bazında negatif binom (dağılım parametresi modelden).
 *  - Penaltı: lig ortalaması varsayımı (maç başı ~0.27 penaltı), takımlara gol beklentisi oranında bölünür.
 * Modellenmeyenler (oyuncu, taç, pas/asist) ayrıca listelenir.
 */
import type { Analysis, Distribution } from "../types";

export interface Row {
  key: string;
  label: string;
  p: number; // kazanma olasılığı (Asya marketlerinde yarım kazanç/kayıplar adil orana yansır)
  fair: number;
  note?: string;
}

export interface Group {
  id: string;
  cat: Cat;
  title: string;
  rows: Row[];
  note?: string;
}

export type Cat =
  | "mac"
  | "toplam"
  | "handikap"
  | "yari"
  | "dakika"
  | "kombo"
  | "korner"
  | "kart"
  | "isabetli"
  | "sut"
  | "penalti";

export const CATS: { key: Cat; label: string }[] = [
  { key: "mac", label: "Maç" },
  { key: "toplam", label: "Toplamlar" },
  { key: "handikap", label: "Handikaplar" },
  { key: "yari", label: "Yarılar" },
  { key: "dakika", label: "Dakika" },
  { key: "kombo", label: "Kombolar" },
  { key: "korner", label: "Korner" },
  { key: "kart", label: "Kart" },
  { key: "isabetli", label: "İsabetli şut" },
  { key: "sut", label: "Şut" },
  { key: "penalti", label: "Penaltı" },
];

export const NOT_MODELLED = [
  { title: "Oyuncu marketleri", why: "Gol atar, ilk/son golcü, asist: ücretsiz kaynaklarda oyuncu bazında güvenilir veri yok." },
  { title: "Taç atışları", why: "Ücretsiz veri kaynaklarında taç istatistiği yok." },
  { title: "Takım asist sayısı", why: "Asist verisi yok; gol beklentisinden kabaca türetilebilir ama doğrulanamaz." },
];

const fair = (p: number) => (p > 0 ? 1 / p : Infinity);
const row = (key: string, label: string, p: number, note?: string): Row => ({ key, label, p, fair: fair(p), note });

// ---------------------------------------------------------------- dağılımlar
function poisPmf(l: number, n = 15): number[] {
  const out = [Math.exp(-l)];
  for (let k = 1; k <= n; k++) out.push((out[k - 1]! * l) / k);
  return out;
}

/** Negatif binom (ortalama m, dağılım katsayısı phi = varyans/ortalama). */
export function nbPmf(m: number, phi: number, n = Math.ceil(m * 3 + 12)): number[] {
  if (phi <= 1.05) return poisPmf(m, n);
  const r = m / (phi - 1);
  const q = 1 / phi;
  const out = [Math.pow(q, r)];
  for (let k = 1; k <= n; k++) out.push((out[k - 1]! * (k + r - 1) * (1 - q)) / k);
  return out;
}

const conv = (a: number[], b: number[]) => {
  const out = new Array(a.length + b.length - 1).fill(0) as number[];
  a.forEach((x, i) => b.forEach((y, j) => (out[i + j]! += x * y)));
  return out;
};
const pOver = (pmf: number[], line: number) => pmf.reduce((s, v, k) => (k > line ? s + v : s), 0);
const pBetween = (pmf: number[], lo: number, hi: number) => pmf.reduce((s, v, k) => (k >= lo && k <= hi ? s + v : s), 0);

/** İki takımın sayıları (korner/kart vb.) için ortak dağılımdan: A>B, A=B, A<B ve fark dağılımı. */
function diffDist(a: number[], b: number[]) {
  const d = new Map<number, number>();
  a.forEach((x, i) => b.forEach((y, j) => d.set(i - j, (d.get(i - j) ?? 0) + x * y)));
  return d;
}

// ---------------------------------------------------------------- dakika profili
/** Maç içi gol yoğunluğu doğrusal artar (canlı modelle aynı): oyun dakikası u için birikimli pay. */
export function timeShare(g = 0.3, st1 = 2, st2 = 6) {
  const T = 90 + st1 + st2;
  const W = (u: number) => u + g * ((u * u) / (2 * T) - 0.5 * u);
  // normal dakikayı (1-90) oyun zamanına çevir: ilk yarı uzatmaları 45'ten sonra eklenir
  const U = (min: number) => (min <= 45 ? min : min + st1);
  const G = (min: number) => Math.min(1, Math.max(0, W(Math.min(T, U(min))) / T));
  return { G, ht: W(45 + st1) / T, end: (min: number) => (min >= 90 ? 1 : G(min)) };
}

// ---------------------------------------------------------------- yardımcılar: skor matrisi
type Pred = (h: number, a: number) => boolean;

function matrixProb(M: number[][], f: Pred) {
  let s = 0;
  let t = 0;
  M.forEach((r, i) => r.forEach((v, j) => {
    t += v;
    if (f(i, j)) s += v;
  }));
  return t > 0 ? s / t : 0;
}

/** Asya handikap/alt-üst adil oranı: çeyrek çizgiler iki yarım bahse bölünür, tam çizgide iade. */
function asianFair(win: number, halfWin: number, push: number, halfLose: number, lose: number) {
  const den = win + halfWin / 2;
  if (den <= 0) return { p: 0, fair: Infinity };
  const o = 1 + (lose + halfLose / 2) / den;
  return { p: 1 / o, fair: o };
}

function asianFromMargin(dist: Map<number, number>, line: number) {
  // dist: değer (ör. gol farkı + çizgi) → olasılık; line = eklenen handikap. Sonuç = x + line
  let w = 0;
  let hw = 0;
  let pu = 0;
  let hl = 0;
  let l = 0;
  for (const [x, p] of dist) {
    const v = x + line;
    if (v > 0.25 + 1e-9) w += p;
    else if (Math.abs(v - 0.25) < 1e-9) hw += p;
    else if (Math.abs(v) < 1e-9) pu += p;
    else if (Math.abs(v + 0.25) < 1e-9) hl += p;
    else l += p;
  }
  return asianFair(w, hw, pu, hl, l);
}

const fmt = (x: number) => (Number.isInteger(x) ? x.toFixed(0) : x.toString());
const sgn = (x: number) => (x > 0 ? `+${fmt(x)}` : fmt(x));

// ---------------------------------------------------------------- katalog
export function buildCatalog(a: Analysis, home: string, away: string, g = 0.3): Group[] {
  const groups: Group[] = [];
  const M = a.score_matrix;
  const lh = a.exp_home ?? 1.3;
  const la = a.exp_away ?? 1.1;
  const P = (f: Pred) => (M ? matrixProb(M, f) : 0);
  const ts = timeShare(g);

  if (M) {
    // --- Maç
    const p1 = P((h, x) => h > x);
    const pX = P((h, x) => h === x);
    const p2 = P((h, x) => h < x);
    groups.push({ id: "ms", cat: "mac", title: "Maç sonucu", rows: [row("1", home, p1), row("X", "Beraberlik", pX), row("2", away, p2)] });
    groups.push({ id: "cs", cat: "mac", title: "Çifte şans", rows: [row("1X", "1X", p1 + pX), row("12", "12", p1 + p2), row("X2", "X2", pX + p2)] });
    groups.push({
      id: "dnb",
      cat: "mac",
      title: "Beraberlikte iade",
      rows: [row("1", home, p1 / (p1 + p2)), row("2", away, p2 / (p1 + p2))],
    });
    groups.push({
      id: "kg",
      cat: "mac",
      title: "Karşılıklı gol",
      rows: [row("var", "Var", P((h, x) => h > 0 && x > 0)), row("yok", "Yok", P((h, x) => !(h > 0 && x > 0)))],
    });

    // --- Toplamlar
    const tot = [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5];
    groups.push({
      id: "ou",
      cat: "toplam",
      title: "Toplam gol",
      rows: tot.flatMap((l) => [row(`o${l}`, `${l} Üst`, P((h, x) => h + x > l)), row(`u${l}`, `${l} Alt`, P((h, x) => h + x < l))]),
    });
    const totDist = new Map<number, number>();
    M.forEach((r, i) => r.forEach((v, j) => totDist.set(i + j, (totDist.get(i + j) ?? 0) + v)));
    const asianTot = [1.75, 2.25, 2.75, 3.25, 3.75].flatMap((l) => {
      const over = asianFromMargin(new Map([...totDist].map(([k, v]) => [k, v])), -l);
      const under = asianFromMargin(new Map([...totDist].map(([k, v]) => [-k, v])), l);
      return [
        { key: `ao${l}`, label: `${l} Üst (Asya)`, p: over.p, fair: over.fair },
        { key: `au${l}`, label: `${l} Alt (Asya)`, p: under.p, fair: under.fair },
      ];
    });
    groups.push({ id: "aou", cat: "toplam", title: "Asya alt/üst", rows: asianTot, note: "Çeyrek çizgilerde bahsin yarısı iade/yarım kazanç olur; adil oran buna göre." });
    for (const [side, name, idx] of [
      ["h", home, 0],
      ["a", away, 1],
    ] as const) {
      groups.push({
        id: `tt${side}`,
        cat: "toplam",
        title: `${name}: toplam gol`,
        rows: [0.5, 1.5, 2.5, 3.5].flatMap((l) => [
          row(`o${l}`, `${l} Üst`, P((h, x) => (idx === 0 ? h : x) > l)),
          row(`u${l}`, `${l} Alt`, P((h, x) => (idx === 0 ? h : x) < l)),
        ]),
      });
    }
    groups.push({
      id: "exact",
      cat: "toplam",
      title: "Kesin toplam gol",
      rows: [0, 1, 2, 3, 4, 5].map((k) => row(`e${k}`, `${k} gol`, P((h, x) => h + x === k))).concat(row("e6", "6+ gol", P((h, x) => h + x >= 6))),
    });
    groups.push({
      id: "ou3",
      cat: "toplam",
      title: "Toplam gol (3 ihtimalli)",
      rows: [2, 3, 4].flatMap((k) => [
        row(`o${k}`, `${k}: Üst`, P((h, x) => h + x > k)),
        row(`k${k}`, `${k}: Kesin`, P((h, x) => h + x === k)),
        row(`u${k}`, `${k}: Alt`, P((h, x) => h + x < k)),
      ]),
    });

    // --- Handikaplar
    const marg = new Map<number, number>();
    M.forEach((r, i) => r.forEach((v, j) => marg.set(i - j, (marg.get(i - j) ?? 0) + v)));
    const tm = [...marg.values()].reduce((s, v) => s + v, 0);
    for (const k of marg.keys()) marg.set(k, (marg.get(k) ?? 0) / tm);
    groups.push({
      id: "eh",
      cat: "handikap",
      title: "Handikap (3 ihtimalli, ev sahibine göre)",
      rows: [-2, -1, 1, 2].flatMap((h) => [
        row(`1${h}`, `${home} ${sgn(h)}`, P((x, y) => x - y + h > 0)),
        row(`x${h}`, `Beraberlik ${sgn(h)}`, P((x, y) => x - y + h === 0)),
        row(`2${h}`, `${away} ${sgn(-h)}`, P((x, y) => x - y + h < 0)),
      ]),
    });
    const ahLines = [-2.25, -1.75, -1.25, -0.75, -0.25, 0, 0.25, 0.75, 1.25, 1.75, 2.25];
    groups.push({
      id: "ah",
      cat: "handikap",
      title: "Asya handikap",
      rows: ahLines.flatMap((l) => {
        const h = asianFromMargin(marg, l);
        const aw = asianFromMargin(new Map([...marg].map(([k, v]) => [-k, v])), -l);
        return [
          { key: `h${l}`, label: `${home} ${sgn(l)}`, p: h.p, fair: h.fair },
          { key: `a${l}`, label: `${away} ${sgn(-l)}`, p: aw.p, fair: aw.fair },
        ];
      }),
    });

    // --- Yarılar (ilk yarı payı dakika profilinden)
    const f = ts.ht;
    const ph = poisPmf(lh * f);
    const pa = poisPmf(la * f);
    const ht1 = ph.reduce((s, x, i) => s + x * pa.reduce((t, y, j) => (j < i ? t + y : t), 0), 0);
    const htX = ph.reduce((s, x, i) => s + x * (pa[i] ?? 0), 0);
    const ht2 = 1 - ht1 - htX;
    groups.push({ id: "ht", cat: "yari", title: "İlk yarı sonucu", rows: [row("1", home, ht1), row("X", "Beraberlik", htX), row("2", away, ht2)] });
    groups.push({ id: "htdc", cat: "yari", title: "İlk yarı çifte şans", rows: [row("1X", "1X", ht1 + htX), row("12", "12", ht1 + ht2), row("X2", "X2", htX + ht2)] });
    const htTot = poisPmf((lh + la) * f);
    const shTot = poisPmf((lh + la) * (1 - f));
    groups.push({
      id: "htou",
      cat: "yari",
      title: "İlk yarı toplam gol",
      rows: [0.5, 1.5, 2.5].flatMap((l) => [row(`o${l}`, `${l} Üst`, pOver(htTot, l)), row(`u${l}`, `${l} Alt`, 1 - pOver(htTot, l))]),
    });
    groups.push({
      id: "shou",
      cat: "yari",
      title: "İkinci yarı toplam gol",
      rows: [0.5, 1.5, 2.5].flatMap((l) => [row(`o${l}`, `${l} Üst`, pOver(shTot, l)), row(`u${l}`, `${l} Alt`, 1 - pOver(shTot, l))]),
    });
    for (const [side, name, lam] of [
      ["h", home, lh],
      ["a", away, la],
    ] as const) {
      const t = poisPmf(lam * f);
      groups.push({
        id: `httt${side}`,
        cat: "yari",
        title: `İlk yarı ${name} gol`,
        rows: [0.5, 1.5].flatMap((l) => [row(`o${l}`, `${l} Üst`, pOver(t, l)), row(`u${l}`, `${l} Alt`, 1 - pOver(t, l))]),
      });
    }
    let first = 0;
    let eq = 0;
    htTot.forEach((x, i) => shTot.forEach((y, j) => {
      if (i > j) first += x * y;
      else if (i === j) eq += x * y;
    }));
    groups.push({
      id: "mgh",
      cat: "yari",
      title: "En çok gol atılan yarı",
      rows: [row("1", "1. yarı", first), row("=", "Eşit", eq), row("2", "2. yarı", 1 - first - eq)],
    });
    groups.push({
      id: "both",
      cat: "yari",
      title: "Her iki yarıda gol",
      rows: [row("y", "Evet", (1 - (htTot[0] ?? 0)) * (1 - (shTot[0] ?? 0))), row("n", "Hayır", 1 - (1 - (htTot[0] ?? 0)) * (1 - (shTot[0] ?? 0)))],
    });

    // --- Dakika
    const L = lh + la;
    const firstIn = (a0: number, b0: number) => Math.exp(-L * ts.G(a0)) - Math.exp(-L * ts.end(b0));
    const iv10: [number, number, string][] = [
      [0, 10, "1-10"],
      [10, 20, "11-20"],
      [20, 30, "21-30"],
      [30, 40, "31-40"],
      [40, 50, "41-50"],
      [50, 60, "51-60"],
      [60, 70, "61-70"],
      [70, 80, "71-80"],
      [80, 90, "81-90+"],
    ];
    groups.push({
      id: "fg10",
      cat: "dakika",
      title: "İlk gol zamanı (10 dk)",
      rows: iv10.map(([a0, b0, lab]) => row(lab, lab, firstIn(a0, b0))).concat(row("none", "Gol yok", Math.exp(-L))),
      note: "Bu market bahis sitelerinde çok yüksek kesintiyle sunulur (örnekte ~%37).",
    });
    const iv15: [number, number, string][] = [
      [0, 15, "1-15"],
      [15, 30, "16-30"],
      [30, 45, "31-45+"],
      [45, 60, "46-60"],
      [60, 75, "61-75"],
      [75, 90, "76-90+"],
    ];
    groups.push({
      id: "fg15",
      cat: "dakika",
      title: "İlk gol zamanı (15 dk)",
      rows: iv15
        .map(([a0, b0, lab]) => {
          // 31-45+: ilk yarı uzatmaları dahil
          const end = b0 === 45 ? ts.ht : ts.end(b0);
          const start = a0 === 45 ? ts.ht : ts.G(a0);
          return row(lab, lab, Math.exp(-L * start) - Math.exp(-L * end));
        })
        .concat(row("none", "Gol yok", Math.exp(-L))),
    });
    for (const [side, name, lam] of [
      ["h", home, lh],
      ["a", away, la],
    ] as const) {
      // takımın ilk golü: o takımın gol süreci (rakip golü bu marketi etkilemez)
      groups.push({
        id: `tfg${side}`,
        cat: "dakika",
        title: `${name}: ilk golünün zamanı`,
        rows: iv10.map(([a0, b0, lab]) => row(lab, lab, Math.exp(-lam * ts.G(a0)) - Math.exp(-lam * ts.end(b0)))).concat(row("none", "Gol yok", Math.exp(-lam))),
      });
    }
    const g10 = 1 - Math.exp(-L * ts.G(10));
    groups.push({ id: "g10", cat: "dakika", title: "İlk 10 dakikada gol", rows: [row("o", "0.5 Üst", g10), row("u", "0.5 Alt", 1 - g10)] });
    const s15 = ts.G(15);
    const p15h = poisPmf(lh * s15, 8);
    const p15a = poisPmf(la * s15, 8);
    let w15 = 0;
    let d15 = 0;
    p15h.forEach((x, i) => p15a.forEach((y, j) => {
      if (i > j) w15 += x * y;
      else if (i === j) d15 += x * y;
    }));
    groups.push({ id: "r15", cat: "dakika", title: "1-15 dakika sonucu", rows: [row("1", home, w15), row("X", "Beraberlik", d15), row("2", away, 1 - w15 - d15)] });
    const late = 1 - Math.exp(-L * (1 - ts.G(75)));
    groups.push({ id: "late", cat: "dakika", title: "75. dakikadan sonra gol", rows: [row("y", "Olur", late), row("n", "Olmaz", 1 - late)] });

    // --- Kombolar
    const ms: [string, string, Pred][] = [
      ["1", home, (h, x) => h > x],
      ["X", "Beraberlik", (h, x) => h === x],
      ["2", away, (h, x) => h < x],
    ];
    const dc: [string, string, Pred][] = [
      ["1X", "1X", (h, x) => h >= x],
      ["12", "12", (h, x) => h !== x],
      ["X2", "X2", (h, x) => h <= x],
    ];
    const kg: [string, Pred][] = [
      ["KG Var", (h, x) => h > 0 && x > 0],
      ["KG Yok", (h, x) => !(h > 0 && x > 0)],
    ];
    groups.push({
      id: "mskg",
      cat: "kombo",
      title: "Maç sonucu + karşılıklı gol",
      rows: ms.flatMap(([k, n, f1]) => kg.map(([kn, f2]) => row(`${k}${kn}`, `${n} ve ${kn}`, P((h, x) => f1(h, x) && f2(h, x))))),
    });
    groups.push({
      id: "dckg",
      cat: "kombo",
      title: "Çifte şans + karşılıklı gol",
      rows: dc.flatMap(([k, n, f1]) => kg.map(([kn, f2]) => row(`${k}${kn}`, `${n} ve ${kn}`, P((h, x) => f1(h, x) && f2(h, x))))),
    });
    for (const l of [1.5, 2.5, 3.5]) {
      groups.push({
        id: `msou${l}`,
        cat: "kombo",
        title: `Maç sonucu / çifte şans + ${l} alt/üst`,
        rows: [...ms, ...dc].flatMap(([k, n, f1]) => [
          row(`${k}o`, `${n} ve ${l} Üst`, P((h, x) => f1(h, x) && h + x > l)),
          row(`${k}u`, `${n} ve ${l} Alt`, P((h, x) => f1(h, x) && h + x < l)),
        ]),
      });
    }
    for (const [side, name] of [
      ["h", home],
      ["a", away],
    ] as const) {
      const sc: Pred = side === "h" ? (h) => h > 0 : (_h, x) => x > 0;
      groups.push({
        id: `tsms${side}`,
        cat: "kombo",
        title: `${name} gol atar + maç sonucu`,
        rows: ms.flatMap(([k, n, f1]) => [
          row(`e${k}`, `Atar ve ${n}`, P((h, x) => sc(h, x) && f1(h, x))),
          row(`h${k}`, `Atmaz ve ${n}`, P((h, x) => !sc(h, x) && f1(h, x))),
        ]).filter((r) => r.p > 0.001),
      });
    }
    groups.push({
      id: "msorcs",
      cat: "kombo",
      title: "Maç sonucu veya skor",
      rows: [
        row("h00", `${home} veya 0-0`, P((h, x) => h > x || (h === 0 && x === 0))),
        row("a00", `${away} veya 0-0`, P((h, x) => h < x || (h === 0 && x === 0))),
        row("h11", `${home} veya 1-1`, P((h, x) => h > x || (h === 1 && x === 1))),
        row("a11", `${away} veya 1-1`, P((h, x) => h < x || (h === 1 && x === 1))),
        row("h01", `${home} veya 0-1`, P((h, x) => h > x || (h === 0 && x === 1))),
        row("a10", `${away} veya 1-0`, P((h, x) => h < x || (h === 1 && x === 0))),
      ],
    });

    // --- Penaltı (lig ortalaması varsayımı)
    const PEN = 0.27;
    const penH = (PEN * lh) / (lh + la);
    const penA = PEN - penH;
    const pAny = 1 - Math.exp(-PEN);
    groups.push({
      id: "pen",
      cat: "penalti",
      title: "Penaltı",
      note: "Takım verisi yok: maç başı ~0.27 penaltı lig ortalaması, takımlara gol beklentisi oranında bölündü.",
      rows: [
        row("y", "Maçta penaltı olur", pAny),
        row("n", "Maçta penaltı olmaz", 1 - pAny),
        row("h", `${home} penaltı kazanır`, 1 - Math.exp(-penH)),
        row("a", `${away} penaltı kazanır`, 1 - Math.exp(-penA)),
        row("2", "Maçta iki penaltı", 1 - Math.exp(-PEN) * (1 + PEN)),
        row("ht", "İlk yarıda penaltı", 1 - Math.exp(-PEN * ts.ht)),
      ],
    });
  }

  // --- Sayı marketleri: korner, kart, şut, isabetli şut
  const DEF: Record<string, { cat: Cat; title: string; lines: number[]; team: number[]; ranges?: [number, number][]; plus?: number[] }> = {
    corners: { cat: "korner", title: "Korner", lines: [7.5, 8.5, 9.5, 10.5, 11.5, 12.5], team: [2.5, 3.5, 4.5, 5.5, 6.5, 7.5], ranges: [[0, 5], [6, 8], [9, 11], [12, 14], [15, 99]] },
    cards: { cat: "kart", title: "Kart", lines: [2.5, 3.5, 4.5, 5.5, 6.5], team: [0.5, 1.5, 2.5, 3.5], ranges: [[0, 0], [1, 2], [3, 4], [5, 6], [7, 8], [9, 99]] },
    sot: { cat: "isabetli", title: "İsabetli şut", lines: [], team: [], plus: [6, 7, 8, 9, 10, 11, 12, 13] },
    shots: { cat: "sut", title: "Şut", lines: [], team: [], plus: [20, 22, 24, 26, 28, 30, 32] },
  };
  for (const d of a.distributions as Distribution[]) {
    const cfg = DEF[d.stat];
    if (!cfg) continue;
    const phi = Math.max(1, d.dispersion);
    const hp = nbPmf(d.exp_home, phi);
    const ap = nbPmf(d.exp_away, phi);
    const tp = conv(hp, ap);
    const t = cfg.title;
    if (cfg.lines.length) {
      groups.push({
        id: `${d.stat}-tot`,
        cat: cfg.cat,
        title: `${t}: toplam (beklenen ${d.exp_total.toFixed(1)})`,
        rows: cfg.lines.flatMap((l) => [row(`o${l}`, `${l} Üst`, pOver(tp, l)), row(`u${l}`, `${l} Alt`, 1 - pOver(tp, l))]),
      });
    }
    if (cfg.plus) {
      const plus = (pm: number[], ks: number[]) => ks.map((k) => row(`p${k}`, `${k}+`, pOver(pm, k - 0.5)));
      const tlo = Math.max(1, Math.round(d.exp_total * 0.7));
      const ks = Array.from({ length: 7 }, (_, i) => tlo + i);
      groups.push({ id: `${d.stat}-tot`, cat: cfg.cat, title: `${t}: toplam (beklenen ${d.exp_total.toFixed(1)})`, rows: plus(tp, ks) });
      for (const [side, name, pm, ex] of [
        ["h", home, hp, d.exp_home],
        ["a", away, ap, d.exp_away],
      ] as const) {
        const lo = Math.max(1, Math.round(ex * 0.6));
        groups.push({
          id: `${d.stat}-${side}`,
          cat: cfg.cat,
          title: `${name}: ${t.toLowerCase()} (beklenen ${ex.toFixed(1)})`,
          rows: plus(pm, Array.from({ length: 6 }, (_, i) => lo + i)),
        });
        // yarı bazında (ilk yarı ~%45)
        const h1 = nbPmf(ex * 0.45, phi);
        groups.push({
          id: `${d.stat}-${side}-h1`,
          cat: cfg.cat,
          title: `İlk yarı ${name}: ${t.toLowerCase()}`,
          rows: plus(h1, Array.from({ length: 5 }, (_, i) => Math.max(1, Math.round(ex * 0.45 * 0.6)) + i)),
        });
      }
    }
    if (cfg.team.length) {
      for (const [side, name, pm, ex] of [
        ["h", home, hp, d.exp_home],
        ["a", away, ap, d.exp_away],
      ] as const) {
        const ls = cfg.team.filter((l) => Math.abs(l - ex) < 3.2);
        groups.push({
          id: `${d.stat}-${side}`,
          cat: cfg.cat,
          title: `${name}: ${t.toLowerCase()} (beklenen ${ex.toFixed(1)})`,
          rows: ls.flatMap((l) => [row(`o${l}`, `${l} Üst`, pOver(pm, l)), row(`u${l}`, `${l} Alt`, 1 - pOver(pm, l))]),
        });
      }
    }
    if (d.stat === "corners" || d.stat === "cards") {
      const dd = diffDist(hp, ap);
      let w = 0;
      let x = 0;
      for (const [k, v] of dd) {
        if (k > 0) w += v;
        else if (k === 0) x += v;
      }
      groups.push({ id: `${d.stat}-1x2`, cat: cfg.cat, title: `${t}: hangi takım daha çok`, rows: [row("1", home, w), row("X", "Eşit", x), row("2", away, 1 - w - x)] });
      const lines = d.stat === "corners" ? [-3.5, -2.5, -1.5, -0.5, 0.5, 1.5, 2.5, 3.5] : [-1.5, -0.5, 0.5, 1.5];
      groups.push({
        id: `${d.stat}-hcp`,
        cat: cfg.cat,
        title: `${t}: handikap`,
        rows: lines.flatMap((l) => {
          let ph = 0;
          let pa2 = 0;
          for (const [k, v] of dd) {
            if (k + l > 0) ph += v;
            if (k + l < 0) pa2 += v;
          }
          return [row(`h${l}`, `${home} ${sgn(l)}`, ph), row(`a${l}`, `${away} ${sgn(-l)}`, pa2)];
        }),
      });
      if (cfg.ranges) {
        groups.push({
          id: `${d.stat}-rng`,
          cat: cfg.cat,
          title: `${t}: aralık`,
          rows: cfg.ranges.map(([lo, hi]) => row(`${lo}-${hi}`, hi >= 99 ? `${lo}+` : lo === hi ? `${lo}` : `${lo}-${hi}`, pBetween(tp, lo, hi))),
        });
      }
      const odd = tp.reduce((s, v, k) => (k % 2 ? s + v : s), 0);
      groups.push({ id: `${d.stat}-oe`, cat: cfg.cat, title: `${t}: tek/çift`, rows: [row("t", "Tek", odd), row("c", "Çift", 1 - odd)] });
      if (d.stat === "corners") {
        const ec = poisPmf(d.exp_total * (10 / 95), 6);
        groups.push({ id: "c10", cat: "korner", title: "İlk 10 dakikada korner", rows: [row("o0.5", "0.5 Üst", 1 - (ec[0] ?? 0)), row("o1.5", "1.5 Üst", pOver(ec, 1.5))] });
        const h1 = nbPmf(d.exp_total * 0.46, phi);
        groups.push({
          id: "c-h1",
          cat: "korner",
          title: "İlk yarı korner",
          rows: [3.5, 4.5, 5.5].flatMap((l) => [row(`o${l}`, `${l} Üst`, pOver(h1, l)), row(`u${l}`, `${l} Alt`, 1 - pOver(h1, l))]),
        });
      } else {
        const h1 = nbPmf(d.exp_total * 0.38, phi);
        groups.push({
          id: "k-h1",
          cat: "kart",
          title: "İlk yarı kart (kartların çoğu ikinci yarıda çıkar)",
          rows: [0.5, 1.5, 2.5].flatMap((l) => [row(`o${l}`, `${l} Üst`, pOver(h1, l)), row(`u${l}`, `${l} Alt`, 1 - pOver(h1, l))]),
        });
      }
    }
  }
  return groups;
}

// ---------------------------------------------------------------- patlama sigortası
export interface ShieldLeg {
  group: string;
  label: string;
  p: number;
  pIfNotWin: number; // favori kazanamazsa bu seçimin tutma olasılığı
}

export interface ShieldCombo {
  legs: ShieldLeg[];
  p: number;
  pIfNotWin: number;
  fair: number;
}

/**
 * Ağır favori maçında MS yerine "baskı senaryosu" seçimleri. Gol marketleri için "favori kazanamazsa"
 * olasılığı skor matrisinden koşullu hesaplanır; korner/şut/kart gibi sayılar sonuçtan bağımsız kabul edilir
 * (yaklaşım: favori geride kalınca daha çok bastırır, bu yüzden gerçek bağ bundan da zayıftır).
 */
export function shieldCombos(a: Analysis, home: string, away: string): { fav: "home" | "away"; pFav: number; legs: ShieldLeg[]; combos: ShieldCombo[] } | null {
  const M = a.score_matrix;
  if (!M) return null;
  const p1 = matrixProb(M, (h, x) => h > x);
  const p2 = matrixProb(M, (h, x) => h < x);
  const fav = p1 >= p2 ? "home" : "away";
  const pFav = Math.max(p1, p2);
  if (pFav < 0.55) return null;
  const favWin: Pred = fav === "home" ? (h, x) => h > x : (h, x) => h < x;
  const notWin = 1 - pFav;
  const cond = (f: Pred) => matrixProb(M, (h, x) => !favWin(h, x) && f(h, x)) / Math.max(1e-9, notWin);
  const favName = fav === "home" ? home : away;
  const dogName = fav === "home" ? away : home;
  const legs: ShieldLeg[] = [];
  const goal = (label: string, f: Pred) => legs.push({ group: "gol", label, p: matrixProb(M, f), pIfNotWin: cond(f) });
  goal("Maçta 1.5 Üst", (h, x) => h + x > 1.5);
  goal(fav === "home" ? "1X ve 1.5 Üst" : "X2 ve 1.5 Üst", (h, x) => (fav === "home" ? h >= x : h <= x) && h + x > 1.5);
  goal(`${favName} gol atar`, (h, x) => (fav === "home" ? h : x) > 0);
  goal("Karşılıklı gol var", (h, x) => h > 0 && x > 0);
  for (const d of a.distributions) {
    const phi = Math.max(1, d.dispersion);
    const favExp = fav === "home" ? d.exp_home : d.exp_away;
    const dogExp = fav === "home" ? d.exp_away : d.exp_home;
    const fp = nbPmf(favExp, phi);
    const dp = nbPmf(dogExp, phi);
    const fam = d.stat === "sot" || d.stat === "shots" ? "sut" : d.stat;
    const add = (label: string, p: number) => legs.push({ group: fam, label, p, pIfNotWin: p });
    if (d.stat === "corners") {
      for (const l of [3.5, 4.5, 5.5, 6.5]) add(`${favName} korner ${l} Üst`, pOver(fp, l));
      const dd = diffDist(fp, dp);
      for (const l of [-0.5, -1.5, -2.5]) {
        let p = 0;
        for (const [k, v] of dd) if (k + l > 0) p += v;
        add(`${favName} korner handikabı ${sgn(l)}`, p);
      }
    }
    if (d.stat === "sot") for (const k of [3, 4, 5, 6, 7]) add(`${favName} isabetli şut ${k}+`, pOver(fp, k - 0.5));
    if (d.stat === "shots") for (const k of [10, 12, 14, 16, 18]) add(`${favName} şut ${k}+`, pOver(fp, k - 0.5));
    if (d.stat === "cards") {
      for (const l of [0.5, 1.5, 2.5]) add(`${dogName} kart ${l} Üst`, pOver(dp, l));
      const dd = diffDist(dp, fp);
      let w = 0;
      for (const [k, v] of dd) if (k > 0) w += v;
      add(`${dogName} daha çok kart görür`, w);
    }
  }
  // Tek tek: 1.20–1.75 adil oran aralığı (çok düşük oranlar önerilmez)
  const pool = legs.filter((l) => l.p >= 0.57 && l.p <= 0.84).sort((x, y) => y.pIfNotWin - x.pIfNotWin);
  const combos: ShieldCombo[] = [];
  for (let i = 0; i < pool.length; i++)
    for (let j = i + 1; j < pool.length; j++) {
      const A = pool[i]!;
      const B = pool[j]!;
      if (A.group === B.group) continue; // aynı türden ikisi birbirine çok bağlı
      const p = A.p * B.p;
      const pn = A.pIfNotWin * B.pIfNotWin;
      if (p < 0.38 || p > 0.62) continue;
      combos.push({ legs: [A, B], p, pIfNotWin: pn, fair: 1 / p });
    }
  combos.sort((x, y) => y.pIfNotWin + y.p - (x.pIfNotWin + x.p));
  const uniq: ShieldCombo[] = [];
  const used = new Set<string>();
  for (const c of combos) {
    const k = c.legs.map((l) => l.group).sort().join("+");
    if (used.has(k)) continue;
    used.add(k);
    uniq.push(c);
    if (uniq.length >= 4) break;
  }
  return { fav, pFav, legs: legs.sort((x, y) => y.pIfNotWin - x.pIfNotWin), combos: uniq };
}
