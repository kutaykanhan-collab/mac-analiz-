"use client";

import { useEffect, useState } from "react";

import { api } from "./api";
import type { PoolPick } from "./wizard";
import type { Brief, CouponOut, LeagueTrend, TeamPage, DayData, MatchDetail, MatchSummary, Meta, Performance, PlansData, RollingData, SystemCouponOut } from "./types";
import { shiftDay, todayIso } from "./utils";

/**
 * Veri katmanı iki modda çalışır:
 *  - static (GitHub Pages): GitHub Actions'ın ürettiği JSON dosyaları okunur, sunucu gerekmez.
 *  - api: FastAPI arka ucu (Vercel + Railway gibi tam kurulum).
 * Mod derleme sırasında NEXT_PUBLIC_DATA_MODE ile seçilir.
 */
export const STATIC = process.env.NEXT_PUBLIC_DATA_MODE === "static";
export const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

async function file<T>(path: string): Promise<T | null> {
  const res = await fetch(`${BASE}/data/${path}`, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return (await res.json()) as T;
}

export const teamFile = (id: string) => id.replace(/[^A-Za-z0-9_-]/g, "_");
export const teamHref = (id: string) => `/team?id=${encodeURIComponent(id)}`;
export const leagueHref = (key: string) => `/ligler?lig=${encodeURIComponent(key)}`;

export async function loadTeam(id: string): Promise<TeamPage | null> {
  return STATIC ? file<TeamPage>(`team/${teamFile(id)}.json`) : null;
}

export async function loadLeagues(): Promise<{ day: string; leagues: LeagueTrend[] } | null> {
  return STATIC ? file<{ day: string; leagues: LeagueTrend[] }>("leagues.json") : null;
}

export async function loadPicks(): Promise<{ day: string; generated_at: string; picks: PoolPick[] } | null> {
  return STATIC ? file<{ day: string; generated_at: string; picks: PoolPick[] }>("picks.json") : null;
}

export async function loadBrief(): Promise<Brief | null> {
  return STATIC ? file<Brief>("brief.json") : null;
}

export const matchHref = (id: number | string) => `/match?id=${encodeURIComponent(String(id))}`;

export async function loadMeta(): Promise<Meta | null> {
  return STATIC ? file<Meta>("meta.json") : null;
}

export async function loadDay(day: string): Promise<DayData> {
  if (STATIC) return (await file<DayData>(`days/${day}.json`)) ?? { day, matches: [], coupons: [] };
  const [matches, coupons] = await Promise.all([
    api<MatchSummary[]>("/api/matches", { query: { day } }),
    api<CouponOut[]>("/api/coupons", { query: { day } }),
  ]);
  return { day, matches, coupons };
}

export async function loadMatch(id: string): Promise<MatchDetail | null> {
  if (STATIC) return file<MatchDetail>(`match/${id.replace(/:/g, "-")}.json`);
  return api<MatchDetail>(`/api/matches/${id}`);
}

export async function loadArchive(days: number): Promise<CouponOut[]> {
  const end = todayIso();
  const start = shiftDay(end, -days);
  if (STATIC) return ((await file<CouponOut[]>("archive.json")) ?? []).filter((c) => c.day >= start);
  return api<CouponOut[]>("/api/coupons/archive", { query: { start, end, limit: 500 } });
}

export async function loadSystemArchive(days: number): Promise<SystemCouponOut[]> {
  if (!STATIC) return [];
  const start = shiftDay(todayIso(), -days);
  return ((await file<SystemCouponOut[]>("systems.json")) ?? []).filter((s) => s.day >= start);
}

export async function loadRolling(): Promise<RollingData | null> {
  return STATIC ? file<RollingData>("rolling.json") : null;
}

export async function loadPlans(): Promise<PlansData | null> {
  return STATIC ? file<PlansData>("plans.json") : null;
}

export async function loadPerformance(days: number): Promise<Performance | null> {
  if (STATIC) return file<Performance>("performance.json");
  return api<Performance>("/api/performance", { query: { days } });
}

/** Basit veri yükleme kancası. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({
    data: null,
    error: null,
    loading: true,
  });
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    fn()
      .then((data) => alive && setState({ data, error: null, loading: false }))
      .catch((e: unknown) => alive && setState({ data: null, error: e instanceof Error ? e.message : String(e), loading: false }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

/** Varsayılan gün: statik modda son üretilen gün (meta.today), API modunda bugün. */
export function useDefaultDay(): string | null {
  const meta = useLoad(loadMeta, []);
  if (!STATIC) return todayIso();
  if (meta.loading) return null;
  return meta.data?.today ?? todayIso();
}
