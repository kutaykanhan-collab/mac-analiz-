import type { CompetitionOut, CouponOut, MatchDetail, MatchSummary, Performance } from "./types";

// Sunucu tarafında (Docker içinde) API_URL, tarayıcıda NEXT_PUBLIC_API_URL kullanılır.
export const API_URL =
  (typeof window === "undefined" ? process.env.API_URL : undefined) ??
  process.env.NEXT_PUBLIC_API_URL ??
  "http://localhost:8000";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

type Query = Record<string, string | number | undefined | null>;

function qs(q?: Query) {
  if (!q) return "";
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}

export async function api<T>(path: string, opts: { query?: Query; init?: RequestInit; revalidate?: number } = {}): Promise<T> {
  const res = await fetch(`${API_URL}${path}${qs(opts.query)}`, {
    ...opts.init,
    headers: { "Content-Type": "application/json", ...(opts.init?.headers ?? {}) },
    next: opts.init?.method && opts.init.method !== "GET" ? undefined : { revalidate: opts.revalidate ?? 60 },
  });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (body.detail) msg = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch {
      /* gövde JSON değil */
    }
    throw new ApiError(res.status, msg);
  }
  return (await res.json()) as T;
}

export const getCoupons = (q: { day?: string; risk?: string; strategy?: string; sport?: string; market?: string }) =>
  api<CouponOut[]>("/api/coupons", { query: q });

export const getArchive = (q: { start?: string; end?: string; status?: string; strategy?: string }) =>
  api<CouponOut[]>("/api/coupons/archive", { query: q, revalidate: 300 });

export const getMatches = (q: { day?: string; sport?: string; competition?: string; quality?: string; q?: string }) =>
  api<MatchSummary[]>("/api/matches", { query: q });

export const getMatch = (id: number | string) => api<MatchDetail>(`/api/matches/${id}`);

export const getPerformance = (days = 90) => api<Performance>("/api/performance", { query: { days }, revalidate: 600 });

export const getCompetitions = (day?: string) =>
  api<CompetitionOut[]>("/api/competitions", { query: { day }, revalidate: 300 });

/** Sunucu bileşenlerinde: hata olursa boş değer döner, sayfa çökmez. */
export async function safe<T>(p: Promise<T>, fallback: T): Promise<{ data: T; error: string | null }> {
  try {
    return { data: await p, error: null };
  } catch (e) {
    return { data: fallback, error: e instanceof Error ? e.message : "Bilinmeyen hata" };
  }
}
