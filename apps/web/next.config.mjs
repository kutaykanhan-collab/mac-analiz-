const isStatic = process.env.NEXT_PUBLIC_DATA_MODE === "static";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Lint ve tip kontrolü CI'da ayrı adım olarak çalışır; yayın derlemesini durdurmasın.
  eslint: { ignoreDuringBuilds: true },
  typescript: { ignoreBuildErrors: isStatic },
  // Statik mod: GitHub Pages için düz HTML/JS çıktısı (out/). API modu: Node sunucusu (Docker/Vercel).
  ...(isStatic
    ? {
        output: "export",
        basePath: process.env.NEXT_PUBLIC_BASE_PATH || "",
        trailingSlash: true,
        images: { unoptimized: true },
      }
    : { output: "standalone" }),
};
export default nextConfig;
