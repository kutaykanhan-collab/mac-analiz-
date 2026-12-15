"use client";

import { KeyRound, Play, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select, Textarea } from "@/components/ui/input";
import { API_URL } from "@/lib/api";
import { STATIC } from "@/lib/data";
import { MARKET_LABEL } from "@/lib/labels";
import type { ApiKeyOut, JobRun, MatchSummary, ParamsVersion } from "@/lib/types";
import { time, todayIso } from "@/lib/utils";

const TOKEN_KEY = "admin_token";

function readToken() {
  try {
    return sessionStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}

function useAdminApi(token: string) {
  return useCallback(
    async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
      const res = await fetch(`${API_URL}${path}`, {
        ...init,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(init.headers ?? {}) },
      });
      if (!res.ok) {
        let msg = `${res.status} ${res.statusText}`;
        try {
          const b = (await res.json()) as { detail?: unknown };
          if (b.detail) msg = typeof b.detail === "string" ? b.detail : JSON.stringify(b.detail);
        } catch {
          /* yok */
        }
        throw new Error(msg);
      }
      return (await res.json()) as T;
    },
    [token],
  );
}

export default function AdminPage() {
  if (STATIC) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight">Admin</h1>
        <Alert title="Sunucusuz modda admin paneli yok">
          Site GitHub Actions ile her gün otomatik güncellenir. Elle güncellemek için: GitHub → repo → Actions → &quot;Günlük
          analiz&quot; → Run workflow. Model parametreleri apps/api/app/analysis/params.py dosyasındadır.
        </Alert>
      </div>
    );
  }
  return <AdminFull />;
}

function AdminFull() {
  const [token, setToken] = useState("");
  const [draft, setDraft] = useState("");
  const [ok, setOk] = useState<boolean | null>(null);

  useEffect(() => {
    const t = readToken();
    setToken(t);
    setDraft(t);
  }, []);

  const call = useAdminApi(token);

  useEffect(() => {
    if (!token) return;
    call<JobRun[]>("/api/admin/jobs?limit=1")
      .then(() => setOk(true))
      .catch(() => setOk(false));
  }, [token, call]);

  function save() {
    try {
      sessionStorage.setItem(TOKEN_KEY, draft);
    } catch {
      /* depolama kapalı: yalnızca bu sekmede bellekte kalır */
    }
    setToken(draft);
  }

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold tracking-tight">Admin</h1>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="h-4 w-4" /> Giriş
          </CardTitle>
          <CardDescription>.env dosyasındaki ADMIN_TOKEN. Yalnızca bu tarayıcı sekmesinde saklanır.</CardDescription>
        </CardHeader>
        <CardContent className="flex gap-2">
          <Input type="password" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="ADMIN_TOKEN" />
          <Button onClick={save}>Kaydet</Button>
        </CardContent>
        {ok === false && (
          <CardContent>
            <Alert tone="error" title="Token geçersiz ya da API'ye ulaşılamıyor" />
          </CardContent>
        )}
      </Card>
      {ok && (
        <>
          <Jobs call={call} />
          <ManualCoupon call={call} />
          <Params call={call} />
          <Keys call={call} />
        </>
      )}
    </div>
  );
}

type Call = ReturnType<typeof useAdminApi>;

function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    fn()
      .then((d) => {
        setData(d);
        setErr(null);
      })
      .catch((e: Error) => setErr(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(load, [load]);
  return { data, err, load };
}

function Jobs({ call }: { call: Call }) {
  const { data, err, load } = useLoad(() => call<JobRun[]>("/api/admin/jobs?limit=15"), [call]);
  const [msg, setMsg] = useState<string | null>(null);
  async function run(name: string) {
    const extra = name === "backfill" ? "?days=365" : "";
    try {
      const r = await call<{ task_id: string }>(`/api/admin/jobs/${name}${extra}`, { method: "POST" });
      setMsg(`${name} kuyruğa alındı (${r.task_id.slice(0, 8)})`);
    } catch (e) {
      setMsg((e as Error).message);
    }
  }
  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <div>
          <CardTitle>İşler</CardTitle>
          <CardDescription>Zamanlanmış işleri elle çalıştır</CardDescription>
        </div>
        <Button variant="ghost" size="icon" onClick={load} aria-label="Yenile">
          <RefreshCw className="h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {[
            ["ingest_results", "Sonuçları çek"],
            ["analyze", "Analiz + kupon"],
            ["settle", "Sonuçlandır"],
            ["backfill", "Geçmişi doldur (365 gün)"],
          ].map(([k, l]) => (
            <Button key={k} variant="outline" size="sm" onClick={() => run(k!)}>
              <Play className="h-3.5 w-3.5" /> {l}
            </Button>
          ))}
        </div>
        {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
        {err && <Alert tone="error" title={err} />}
        <ul className="divide-y text-sm">
          {data?.map((j) => (
            <li key={j.id} className="flex flex-wrap items-center gap-2 py-1.5">
              <Badge tone={j.ok === null ? "outline" : j.ok ? "good" : "bad"}>{j.ok === null ? "sürüyor" : j.ok ? "tamam" : "hata"}</Badge>
              <span className="font-medium">{j.job}</span>
              <span className="text-xs text-muted-foreground">{new Date(j.started_at).toLocaleString("tr-TR")}</span>
              <span className="w-full truncate text-xs text-muted-foreground" title={j.error ?? JSON.stringify(j.stats)}>
                {j.error ? j.error.split("\n")[0] : JSON.stringify(j.stats)}
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

interface LegDraft {
  match_id: number;
  market: string;
  selection: string;
  line: string;
  odds: string;
  p: string;
}

function ManualCoupon({ call }: { call: Call }) {
  const [day, setDay] = useState(todayIso());
  const { data: matches } = useLoad(
    () => fetch(`${API_URL}/api/matches?day=${day}`).then((r) => r.json() as Promise<MatchSummary[]>),
    [day],
  );
  const [name, setName] = useState("Manuel kupon");
  const [note, setNote] = useState("");
  const [legs, setLegs] = useState<LegDraft[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  const add = () => setLegs((l) => [...l, { match_id: Number(matches?.[0]?.id ?? 0), market: "1X2", selection: "1", line: "", odds: "", p: "" }]);
  const upd = (i: number, k: keyof LegDraft, v: string) =>
    setLegs((l) => l.map((x, j) => (j === i ? { ...x, [k]: k === "match_id" ? Number(v) : v } : x)));

  async function submit() {
    try {
      const body = {
        day,
        name,
        note: note || null,
        legs: legs.map((l) => {
          const m = matches?.find((x) => x.id === l.match_id);
          const line = l.line ? Number(l.line) : null;
          return {
            match_id: l.match_id,
            market: l.market,
            selection: l.selection,
            line,
            odds: Number(l.odds),
            p: Number(l.p) / 100,
            label: `${MARKET_LABEL[l.market] ?? l.market}: ${line !== null ? `${line} ` : ""}${l.selection}${m ? ` (${m.home.name} – ${m.away.name})` : ""}`,
          };
        }),
      };
      const r = await call<{ id: number; total_odds: number }>("/api/admin/coupons", { method: "POST", body: JSON.stringify(body) });
      setMsg(`Kupon #${r.id} eklendi, toplam oran ${r.total_odds}`);
      setLegs([]);
    } catch (e) {
      setMsg((e as Error).message);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Manuel kupon</CardTitle>
        <CardDescription>Kendi kuponunu ekle; arşiv ve performansta ayrıca izlenir</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-3">
          <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Kupon adı" />
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Not (opsiyonel)" />
        </div>
        {legs.map((l, i) => (
          <div key={i} className="grid grid-cols-2 gap-2 rounded-md border p-2 sm:grid-cols-[2fr_1fr_1fr_5rem_5rem_5rem_auto]">
            <Select value={l.match_id} onChange={(e) => upd(i, "match_id", e.target.value)} className="col-span-2 sm:col-span-1">
              {matches?.map((m) => (
                <option key={m.id} value={m.id}>
                  {time(m.kickoff)} {m.home.name} – {m.away.name}
                </option>
              ))}
            </Select>
            <Select value={l.market} onChange={(e) => upd(i, "market", e.target.value)}>
              {["1X2", "DC", "OU", "BTTS", "HT_OU", "CORNERS_OU", "CARDS_OU", "ML", "SPREAD", "TOTAL"].map((k) => (
                <option key={k} value={k}>
                  {MARKET_LABEL[k]}
                </option>
              ))}
            </Select>
            <Input value={l.selection} onChange={(e) => upd(i, "selection", e.target.value)} placeholder="1 / X / Üst…" />
            <Input value={l.line} onChange={(e) => upd(i, "line", e.target.value)} placeholder="Çizgi" inputMode="decimal" />
            <Input value={l.odds} onChange={(e) => upd(i, "odds", e.target.value)} placeholder="Oran" inputMode="decimal" />
            <Input value={l.p} onChange={(e) => upd(i, "p", e.target.value)} placeholder="Olas. %" inputMode="decimal" />
            <Button variant="ghost" size="icon" onClick={() => setLegs((x) => x.filter((_, j) => j !== i))} aria-label="Sil">
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        ))}
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={add} disabled={!matches?.length}>
            <Plus className="h-3.5 w-3.5" /> Seçim ekle
          </Button>
          <Button size="sm" onClick={submit} disabled={!legs.length}>
            Kaydet
          </Button>
        </div>
        {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
      </CardContent>
    </Card>
  );
}

function Params({ call }: { call: Call }) {
  const { data, err, load } = useLoad(() => call<ParamsVersion[]>("/api/admin/params"), [call]);
  const active = data?.find((p) => p.active) ?? data?.[0];
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (active) setText(JSON.stringify(active.params, null, 2));
  }, [active]);

  async function create() {
    try {
      const params = JSON.parse(text) as Record<string, unknown>;
      await call(`/api/admin/params?note=${encodeURIComponent(note)}`, { method: "POST", body: JSON.stringify(params) });
      setMsg("Yeni versiyon etkin. Sonraki analizde kullanılır.");
      load();
    } catch (e) {
      setMsg(e instanceof SyntaxError ? "JSON geçersiz" : (e as Error).message);
    }
  }

  async function activate(v: string) {
    await call(`/api/admin/params/${encodeURIComponent(v)}/activate`, { method: "POST" });
    load();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Model parametreleri</CardTitle>
        <CardDescription>
          Versiyonlu. Yeni versiyon için &quot;version&quot; alanını değiştirin. Önemli alanlar: blend.model_weight_*, football.time_decay,
          adjust.*, coupon.kelly_fraction
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {err && <Alert tone="error" title={err} />}
        <div className="flex flex-wrap gap-2">
          {data?.map((p) => (
            <Button key={p.version} size="sm" variant={p.active ? "default" : "outline"} onClick={() => !p.active && activate(p.version)}>
              {p.version}
              {p.note ? ` · ${p.note}` : ""}
            </Button>
          ))}
        </div>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={18} spellCheck={false} />
        <div className="flex gap-2">
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Değişiklik notu" />
          <Button onClick={create}>Yeni versiyon olarak kaydet</Button>
        </div>
        {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
      </CardContent>
    </Card>
  );
}

function Keys({ call }: { call: Call }) {
  const { data, err, load } = useLoad(() => call<ApiKeyOut[]>("/api/admin/keys"), [call]);
  const [provider, setProvider] = useState("the-odds-api");
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  async function save() {
    try {
      await call("/api/admin/keys", { method: "PUT", body: JSON.stringify({ provider, key, enabled: true }) });
      setKey("");
      setMsg("Kaydedildi (şifreli).");
      load();
    } catch (e) {
      setMsg((e as Error).message);
    }
  }

  async function remove(p: string) {
    await call(`/api/admin/keys/${p}`, { method: "DELETE" });
    load();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>API anahtarları</CardTitle>
        <CardDescription>{"Veritabanında SECRET_KEY ile şifrelenir. .env'deki değer varsa o önceliklidir."}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {err && <Alert tone="error" title={err} />}
        <ul className="divide-y text-sm">
          {data?.map((k) => (
            <li key={k.provider} className="flex items-center justify-between py-1.5">
              <span>
                <b>{k.provider}</b> <span className="font-mono text-muted-foreground">{k.masked}</span>
              </span>
              <Button variant="ghost" size="icon" onClick={() => remove(k.provider)} aria-label="Sil">
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
          {!data?.length && <li className="py-1.5 text-muted-foreground">Kayıtlı anahtar yok.</li>}
        </ul>
        <div className="grid gap-2 sm:grid-cols-[12rem_1fr_auto]">
          <Select value={provider} onChange={(e) => setProvider(e.target.value)}>
            <option value="the-odds-api">The Odds API</option>
            <option value="api-football">API-Football</option>
            <option value="sportmonks">SportMonks</option>
            <option value="openweather">OpenWeatherMap</option>
          </Select>
          <Input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="Anahtar" />
          <Button onClick={save} disabled={key.length < 8}>
            Kaydet
          </Button>
        </div>
        {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
      </CardContent>
    </Card>
  );
}
