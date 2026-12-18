import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";

import { SiteHeader } from "@/components/site-header";
import { PwaRegister } from "@/components/pwa";
import { SlipFab } from "@/components/slip-fab";

import "./globals.css";

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const sans = Manrope({ subsets: ["latin", "latin-ext"], variable: "--font-sans", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Maç Analiz", template: "%s · Maç Analiz" },
  description: "Futbol ve basketbol maç analizleri, olasılıklar ve günlük kupon önerileri.",
  manifest: `${BASE_PATH}/manifest.webmanifest`,
  icons: { apple: `${BASE_PATH}/apple-touch-icon.png` },
  appleWebApp: { capable: true, title: "Maç Analiz", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#EEF3F8", width: "device-width", initialScale: 1 };

// Tema: varsayılan açık; kullanıcı koyu seçtiyse ilk boyamadan önce uygulanır (yanıp sönmesin).
const themeScript = `try{if(localStorage.getItem('theme')==='dark')document.documentElement.classList.add('dark')}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className={`${sans.variable} font-sans`}>
        <SiteHeader />
        <main className="container max-w-6xl pb-28 pt-5 md:pb-14 md:pt-8">{children}</main>
        <SlipFab />
        <PwaRegister />
        <footer className="container max-w-6xl hidden pb-10 text-xs leading-relaxed text-muted-foreground md:block">
          İstatistiksel analizdir, bahis tavsiyesi değildir; kazanç garantisi yoktur. 18 yaş altına uygun değildir.
          Kumar bağımlılığı için destek: YEDAM 115.
        </footer>
      </body>
    </html>
  );
}
