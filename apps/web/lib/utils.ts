import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const TZ = "Europe/Istanbul";

export const pct = (p: number | null | undefined, digits = 0) =>
  p === null || p === undefined ? "–" : `%${(p * 100).toFixed(digits)}`;

export const odds = (o: number | null | undefined) => (o === null || o === undefined ? "–" : o.toFixed(2));

export const signedPct = (x: number | null | undefined, digits = 1) =>
  x === null || x === undefined ? "–" : `${x > 0 ? "+" : ""}${(x * 100).toFixed(digits)}%`;

export const time = (iso: string) =>
  new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: TZ }).format(new Date(iso));

export const dayLabel = (iso: string) =>
  new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", weekday: "long", timeZone: TZ }).format(
    new Date(iso.length === 10 ? `${iso}T12:00:00+03:00` : iso),
  );

export const todayIso = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export function shiftDay(iso: string, days: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
