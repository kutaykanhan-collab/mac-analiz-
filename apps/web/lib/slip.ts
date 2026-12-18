"use client";

import { useEffect, useState } from "react";

/** Kendi kuponun: seçimler tarayıcıda saklanır (yalnızca bu cihaz). */
export interface SlipLeg {
  match_id: string;
  home: string;
  away: string;
  kickoff: string;
  market: string;
  selection: string;
  line: number | null;
  label: string;
  odds: number;
  odds_estimated: boolean;
  p: number;
  family?: string | null;
}

const KEY = "kupon-v1";
const EVT = "kupon-degisti";
let memory: SlipLeg[] = [];

export const legId = (l: Pick<SlipLeg, "match_id" | "market" | "selection" | "line">) =>
  `${l.match_id}|${l.market}|${l.selection}|${l.line ?? ""}`;

export function readSlip(): SlipLeg[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) memory = JSON.parse(raw) as SlipLeg[];
  } catch {
    /* depolama kapalıysa bellekteki liste kullanılır */
  }
  // Başlamış maçlar otomatik düşer
  const now = Date.now();
  return memory.filter((l) => new Date(l.kickoff).getTime() > now - 3 * 3600_000);
}

function write(legs: SlipLeg[]) {
  memory = legs;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(legs));
  } catch {
    /* yok say */
  }
  window.dispatchEvent(new Event(EVT));
}

export function toggleLeg(l: SlipLeg) {
  const cur = readSlip();
  const id = legId(l);
  write(cur.some((x) => legId(x) === id) ? cur.filter((x) => legId(x) !== id) : [...cur, l]);
}

export const removeLeg = (id: string) => write(readSlip().filter((x) => legId(x) !== id));
export const clearSlip = () => write([]);

export function useSlip(): SlipLeg[] {
  const [legs, setLegs] = useState<SlipLeg[]>([]);
  useEffect(() => {
    const f = () => setLegs(readSlip());
    f();
    window.addEventListener(EVT, f);
    window.addEventListener("storage", f);
    return () => {
      window.removeEventListener(EVT, f);
      window.removeEventListener("storage", f);
    };
  }, []);
  return legs;
}

export { groupProbability } from "./joint";
