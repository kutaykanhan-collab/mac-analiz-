"use client";

import { Bell, BellOff, Flame, Radio, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { FavButton } from "@/components/fav-button";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ProbBar } from "@/components/ui/prob-bar";
import { BASE, loadDay, loadMeta, matchHref } from "@/lib/data";
import { DEFAULT_PARAMS } from "@/lib/live/model";
import { compute, fair, highlights, type ParamSet, type Row } from "@/lib/live/opportunities";
import {
  bestMatch,
  fetchEspn,
  fetchMackolik,
  fetchSofascore,
  fetchSofaXg,
  type LiveMatch,
  sofascoreAvailable,
} from "@/lib/live/sources";
import { useFavs } from "@/lib/favorites";
import { type Momentum, momentum, type Snap, snap } from "@/lib/live/momentum";
import type { MatchSummary } from "@/lib/types";
import { cn, pct, todayIso } from "@/lib/utils";

export default function LivePage() {
  const [P, setP] = useState<ParamSet>({ shots: DEFAULT_PARAMS, xg: DEFAULT_PARAMS, base: { ...DEFAULT_PARAMS, use_tempo: false } });
  const [pre, setPre] = useState<Map<string, MatchSummary>>(new Map());
  const [matches, setMatches] = useState<LiveMatch[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [updated, setUpdated] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  const [onlyAnalysed, setOnlyAnalysed] = useState(false);
  const [q, setQ] = useState("");
  const [sources, setSources] = useState<string[]>([]);
  const stats = useRef(new Map<string, LiveMatch["stats"]>());
  const hist = useRef(new Map<string, Snap[]>());
  const [moms, setMoms] = useState<Map<string, Momentum>>(new Map());
  const [goals, setGoals] = useState<{ id: string; text: string; t: number }[]>([]);
  const [notif, setNotif] = useState(false);
  const favs = useFavs();
  const favRef = useRef<string[]>([]);
  favRef.current = favs;
  const notifRef = useRef(false);
  notifRef.current = notif;
  useEffect(() => {
    try {
      setNotif(typeof Notification !== "undefined" && Notification.permission === "granted" && localStorage.getItem("canli-bildirim") === "1");
    } catch {
      /* yok say */
    }
  }, []);
  const lastStats = useRef(0);

  // Ayarlar (geri testle bulunan) ve günün maç öncesi analizleri
  useEffect(() => {
    fetch(`${BASE}/live/params.json`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: ParamSet | null) => j && setP(j))
      .catch(() => undefined);
    (async () => {
      const meta = await loadMeta().catch(() => null);
      const days = new Set([todayIso(), meta?.today ?? todayIso()]);
      const map = new Map<string, MatchSummary>();
      for (const d of days) {
        const data = await loadDay(d).catch(() => null);
        for (const m of data?.matches ?? []) map.set(String(m.id), m);
      }
      setPre(map);
    })();
  }, []);

  const refresh = useCallback(async () => {
    setBusy(true);
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 20000);
    try {
      const live = await fetchMackolik(ctl.signal);
      const used = ["Maçkolik"];
      // İstatistikler dakikada bir (kaynakları yormamak için)
      if (Date.now() - lastStats.current > 55000) {
        lastStats.current = Date.now();
        const [espn, sofa] = await Promise.all([fetchEspn(ctl.signal).catch(() => []), fetchSofascore(ctl.signal)]);
        const next = new Map<string, LiveMatch["stats"]>();
        let nSofa = 0;
        for (const m of live) {
          const st: LiveMatch["stats"] = { shots: null, sot: null, possession: null, corners: null, xg: null, source: [] };
          const e = bestMatch(m, espn);
          if (e) {
            st.shots = e.stats.totalShots ?? null;
            st.sot = e.stats.shotsOnTarget ?? null;
            st.possession = e.stats.possessionPct ?? null;
            st.corners = e.stats.wonCorners ?? null;
            st.source.push("ESPN");
          }
          const s = sofa.length ? bestMatch(m, sofa.map((x) => ({ id: x.id, home: x.homeTeam.name, away: x.awayTeam.name }))) : null;
          if (s && nSofa < 25) {
            nSofa++;
            const xg = await fetchSofaXg(s.id, ctl.signal);
            if (xg) {
              st.xg = xg;
              st.source.push("Sofascore");
            }
          }
          next.set(m.id, st);
        }
        stats.current = next;
        if (espn.length) used.push("ESPN");
        if (sofascoreAvailable() && sofa.length) used.push("Sofascore");
        setSources(used);
      }
      for (const m of live) {
        const st = stats.current.get(m.id);
        if (st) m.stats = { ...st, source: ["Maçkolik", ...st.source] };
      }
      // Momentum ve gol bildirimleri
      const mm = new Map<string, Momentum>();
      const newGoals: { id: string; text: string; t: number }[] = [];
      for (const m of live) {
        const h = [...(hist.current.get(m.id) ?? []), snap(m)].slice(-60);
        hist.current.set(m.id, h);
        const mo = momentum(h);
        if (mo) {
          mm.set(m.id, mo);
          if (mo.goalNow) {
            const scorer = mo.goalNow === "home" ? m.home : m.away;
            const text = `GOL! ${scorer} · ${m.home} ${m.gh}-${m.ga} ${m.away} (${m.minuteLabel})`;
            newGoals.push({ id: m.id, text, t: Date.now() });
            if (notifRef.current && favRef.current.includes(m.id)) {
              try {
                new Notification("Maç Analiz", { body: text, tag: `${m.id}-${m.gh}-${m.ga}` });
                navigator.vibrate?.(200);
              } catch {
                /* bildirim desteklenmiyor */
              }
            }
          }
        }
      }
      setMoms(mm);
      if (newGoals.length) setGoals((g) => [...newGoals, ...g].slice(0, 6));
      setMatches(live);
      setUpdated(new Date());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      clearTimeout(t);
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const iv = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 30000);
    return () => clearInterval(iv);
  }, [refresh]);

  const rows = useMemo(() => {
    const ql = q.toLocaleLowerCase("tr");
    return matches
      .map((m) => compute(m, pre.get(m.id), P))
      .filter((r) => (!onlyAnalysed || r.hasAnalysis) && (!ql || `${r.m.home} ${r.m.away} ${r.m.competition}`.toLocaleLowerCase("tr").includes(ql)))
      .sort(
        (a, b) =>
          Number(favs.includes(b.m.id)) - Number(favs.includes(a.m.id)) ||
          Number(b.hasAnalysis) - Number(a.hasAnalysis) ||
          b.m.minute - a.m.minute,
      );
  }, [matches, pre, P, onlyAnalysed, q, favs]);

  const toggleNotif = async () => {
    if (notif) {
      setNotif(false);
      try {
        localStorage.setItem("canli-bildirim", "0");
      } catch {
        /* yok say */
      }
      return;
    }
    if (typeof Notification === "undefined") return;
    const perm = await Notification.requestPermission();
    if (perm === "granted") {
      setNotif(true);
      try {
        localStorage.setItem("canli-bildirim", "1");
      } catch {
        /* yok say */
      }
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Radio className="h-5 w-5 text-loss" /> Canlı
          </h1>
          <p className="text-sm text-muted-foreground">
            {matches.length} canlı maç · {updated ? `güncellendi ${updated.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}` : "yükleniyor"} · 30 sn&apos;de bir yenilenir
          </p>
          {sources.length > 0 && <p className="text-xs text-muted-foreground">Kaynaklar: {sources.join(", ")}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Input type="search" placeholder="Takım ya da lig ara…" className="h-9 w-48" value={q} onChange={(e) => setQ(e.target.value)} />
          <Button variant={onlyAnalysed ? "default" : "outline"} size="sm" onClick={() => setOnlyAnalysed((x) => !x)}>
            Analizli maçlar
          </Button>
          <Button variant={notif ? "default" : "outline"} size="sm" onClick={toggleNotif}>
            {notif ? <Bell className="mr-1 h-4 w-4" /> : <BellOff className="mr-1 h-4 w-4" />}
            Gol bildirimi
          </Button>
          <Button variant="ghost" size="icon" onClick={refresh} aria-label="Yenile" disabled={busy}>
            <RefreshCw className={cn("h-4 w-4", busy && "animate-spin")} />
          </Button>
        </div>
      </div>

      {error && <Alert tone="error" title="Canlı veri alınamadı">{error}</Alert>}
      {notif && (
        <p className="text-xs text-muted-foreground">
          Yıldızladığın maçlarda gol olunca bildirim gelir ({favs.length} favori). Bildirimler bu sayfa açıkken çalışır.
        </p>
      )}
      {goals.length > 0 && (
        <ul className="space-y-1">
          {goals.map((g) => (
            <li key={g.t + g.id} className="rounded-xl bg-win/10 px-3 py-2 text-sm font-semibold text-win">
              {g.text}
            </li>
          ))}
        </ul>
      )}
      <Alert title="Nasıl okunur?">
        Olasılıklar maç öncesi beklentiden başlar; dakika, skor, kırmızı kart ve (varsa) şut/xG temposuyla güncellenir. Canlı iddaa
        oranı alınamadığı için &quot;adil oran&quot; gösterilir: oynayacağın oran bunun belirgin üstünde değilse değer yoktur. Canlı
        bahiste marj maç öncesinden de yüksektir.
      </Alert>
      {!error && updated && rows.length === 0 && <Alert title="Şu an canlı maç yok" />}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {rows.map((r) => (
          <LiveCard key={r.m.id} r={r} mo={moms.get(r.m.id)} />
        ))}
      </div>
    </div>
  );
}

function LiveCard({ r, mo }: { r: Row; mo?: Momentum }) {
  const { m, out } = r;
  const hot = out.p_next10 >= 0.3 || (mo?.label && mo.label !== "Karşılıklı tempo" && mo.home + mo.away >= 6);
  const hl = highlights(r);
  const st = m.stats;
  return (
    <Card>
      <CardHeader className="pb-1">
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="truncate">{m.competition}</span>
          <span className="flex items-center gap-1">
            {hot && (
              <span className="flex items-center gap-0.5 rounded-full bg-high/15 px-2 py-0.5 font-semibold text-high">
                <Flame className="h-3 w-3" /> Gol kokusu
              </span>
            )}
            <Badge tone={m.status === "HT" ? "muted" : "bad"}>{m.minuteLabel}</Badge>
            <FavButton id={m.id} className="-mr-1.5" />
          </span>
        </div>
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 pt-1 text-center">
          <p className="truncate font-semibold">
            {m.home}
            {m.redH > 0 && <span className="ml-1 inline-block h-3 w-2 rounded-sm bg-loss align-middle" title={`${m.redH} kırmızı kart`} />}
          </p>
          <p className="text-2xl font-bold tabular">
            {m.gh} - {m.ga}
          </p>
          <p className="truncate font-semibold">
            {m.away}
            {m.redA > 0 && <span className="ml-1 inline-block h-3 w-2 rounded-sm bg-loss align-middle" title={`${m.redA} kırmızı kart`} />}
          </p>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {(st.shots || st.xg || st.possession) && (
          <div className="grid grid-cols-3 gap-1 text-center text-xs tabular">
            {st.xg && <Stat label="xG" v={st.xg.map((x) => x.toFixed(2)) as [string, string]} />}
            {st.shots && <Stat label="Şut" v={[String(st.shots[0]), String(st.shots[1])]} />}
            {st.sot && <Stat label="İsabetli" v={[String(st.sot[0]), String(st.sot[1])]} />}
            {st.possession && !st.xg && <Stat label="Topa sahip" v={[`%${Math.round(st.possession[0])}`, `%${Math.round(st.possession[1])}`]} />}
          </div>
        )}

        {mo && mo.home + mo.away > 0 && (
          <div>
            <div className="mb-1 flex justify-between text-[11px] text-muted-foreground">
              <span>Son 10 dk baskı</span>
              {mo.label && <span className="font-semibold text-foreground">{mo.label}</span>}
            </div>
            <div className="flex h-2 overflow-hidden rounded-full bg-muted">
              <div className="bg-primary" style={{ width: `${mo.share * 100}%` }} />
              <div className="bg-sky-500" style={{ width: `${(1 - mo.share) * 100}%` }} />
            </div>
          </div>
        )}

        <div className="space-y-1.5 text-sm">
          <Line label="Maçta başka gol" p={out.p_goal} />
          <Line label="Başka gol olmaz" p={out.p_no_goal} />
          <Line label="Sonraki 10 dk gol" p={out.p_next10} />
        </div>

        <div>
          <p className="mb-1 text-xs text-muted-foreground">Sonraki golü kim atar?</p>
          <ProbBar
            className="h-2.5"
            parts={[
              { value: out.next_home, className: "bg-primary", label: m.home },
              { value: out.p_no_goal, className: "bg-muted-foreground/40", label: "Gol yok" },
              { value: out.next_away, className: "bg-sky-500", label: m.away },
            ]}
          />
          <div className="mt-1 flex justify-between text-xs tabular">
            <span>{pct(out.next_home)}</span>
            <span className="text-muted-foreground">yok {pct(out.p_no_goal)}</span>
            <span>{pct(out.next_away)}</span>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-1 text-center text-xs tabular">
          {(["1", "X", "2"] as const).map((k) => (
            <div key={k} className="rounded-md border px-1 py-1">
              <p className="font-semibold">{pct(out.result[k])}</p>
              <p className="text-[10px] text-muted-foreground">MS {k} · {fair(out.result[k])}</p>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-1 text-xs">
          {out.over.map(([line, p]) => (
            <Badge key={line} tone="outline">
              {line} Üst {pct(p)}
            </Badge>
          ))}
          {out.top_scores.slice(0, 3).map(([s, p]) => (
            <Badge key={s} tone="muted">
              {s} · {pct(p)}
            </Badge>
          ))}
        </div>

        {hl.length > 0 && (
          <div className="rounded-md bg-muted/60 p-2 text-xs">
            <p className="mb-1 font-medium">Olasılığı yüksek seçenekler</p>
            <ul className="space-y-0.5">
              {hl.map((h) => (
                <li key={h.label} className="flex justify-between gap-2">
                  <span>{h.label}</span>
                  <span className="tabular text-muted-foreground">
                    {pct(h.p)} · adil {fair(h.p)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="text-[11px] text-muted-foreground">
          Başlangıç beklentisi: {r.prior[0].toFixed(2)} - {r.prior[1].toFixed(2)} ({r.priorSource}) · tempo: {r.tempo}
          {r.hasAnalysis && (
            <>
              {" · "}
              <Link href={matchHref(m.id)} className="underline">
                maç analizi
              </Link>
            </>
          )}
        </p>
      </CardContent>
    </Card>
  );
}

function Line({ label, p }: { label: string; p: number }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-36 shrink-0 text-muted-foreground">{label}</span>
      <ProbBar className="h-2 flex-1" parts={[{ value: p }, { value: 1 - p, className: "bg-transparent" }]} />
      <span className="w-20 text-right tabular">
        {pct(p)} <span className="text-xs text-muted-foreground">({fair(p)})</span>
      </span>
    </div>
  );
}

function Stat({ label, v }: { label: string; v: [string, string] }) {
  return (
    <div className="rounded-md border px-1 py-1">
      <p className="font-semibold">
        {v[0]} – {v[1]}
      </p>
      <p className="text-[10px] text-muted-foreground">{label}</p>
    </div>
  );
}
