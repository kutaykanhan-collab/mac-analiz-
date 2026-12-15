"use client";

import { Suspense } from "react";

import Loading from "@/app/loading";

/** useSearchParams kullanan istemci sayfaları için Suspense sarmalayıcı (statik dışa aktarımda gerekli). */
export function PageShell({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<Loading />}>{children}</Suspense>;
}
