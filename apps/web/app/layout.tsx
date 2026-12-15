import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";

import { SiteHeader } from "@/components/site-header";

import "./globals.css";

const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: { default: "Maç Analiz", template: "%s · Maç Analiz" },
  description: "Futbol ve basketbol maç analizleri, olasılıklar ve günlük kupon önerileri.",
};

export const viewport: Viewport = { themeColor: "#0b1018", width: "device-width", initialScale: 1 };

// Tema: varsayılan koyu; kullanıcı seçimi localStorage'da. İlk boyamadan önce uygulanır (yanıp sönmesin).
const themeScript = `try{if(localStorage.getItem('theme')==='light')document.documentElement.classList.remove('dark')}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" className="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className={`${inter.variable} font-sans`}>
        <SiteHeader />
        <main className="container pb-24 pt-6 md:pb-12">{children}</main>
        <footer className="container hidden pb-8 text-xs text-muted-foreground md:block">
          İstatistiksel analizdir, bahis tavsiyesi değildir; kazanç garantisi yoktur. 18 yaş altına uygun değildir.
          Kumar bağımlılığı için destek: YEDAM 115.
        </footer>
      </body>
    </html>
  );
}
