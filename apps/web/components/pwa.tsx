"use client";

import { useEffect } from "react";

import { BASE } from "@/lib/data";

/** Service worker kaydı: ana ekrana eklenen uygulama çevrimdışıyken son veriyi gösterebilsin. */
export function PwaRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register(`${BASE}/sw.js`, { scope: `${BASE}/` }).catch(() => undefined);
  }, []);
  return null;
}
