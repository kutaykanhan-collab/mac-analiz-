"use client";

import { loadMeta, STATIC, useLoad } from "@/lib/data";

export function UpdatedAt() {
  const meta = useLoad(loadMeta, []);
  if (!STATIC || !meta.data) return null;
  const t = new Date(meta.data.generated_at);
  return (
    <span className="text-xs text-muted-foreground">
      Son güncelleme: {t.toLocaleString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" })}
    </span>
  );
}
