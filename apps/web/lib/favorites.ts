"use client";

import { useEffect, useState } from "react";

/** Favori maçlar (bu cihazda saklanır). Canlı bildirimler favoriler için gönderilir. */
const KEY = "favori-v1";
const EVT = "favori-degisti";
let memory: string[] = [];

export function readFavs(): string[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) memory = JSON.parse(raw) as string[];
  } catch {
    /* depolama kapalı */
  }
  return memory;
}

export function toggleFav(id: string) {
  const cur = readFavs();
  memory = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id].slice(-60);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(memory));
  } catch {
    /* yok say */
  }
  window.dispatchEvent(new Event(EVT));
}

export function useFavs(): string[] {
  const [f, setF] = useState<string[]>([]);
  useEffect(() => {
    const u = () => setF(readFavs());
    u();
    window.addEventListener(EVT, u);
    window.addEventListener("storage", u);
    return () => {
      window.removeEventListener(EVT, u);
      window.removeEventListener("storage", u);
    };
  }, []);
  return f;
}
