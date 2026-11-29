// Uygulama tanıtım dosyası: telefonda "Ana ekrana ekle" ile uygulama gibi kurulmasını sağlar.

import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Depo Stok Takip",
    short_name: "Depo Stok",
    description: "Eczane ve kozmetik deposu için mobil stok takip uygulaması",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f9fafb",
    theme_color: "#111827",
    lang: "tr",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
