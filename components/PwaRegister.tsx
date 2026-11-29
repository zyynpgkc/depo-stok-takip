"use client";

// Service worker'ı kaydeder: uygulamanın sayfaları telefona kaydedilir,
// internet yokken de açılabilir. Sadece canlı (production) sürümde çalışır.

import { useEffect } from "react";

export default function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // kayıt başarısız olursa uygulama yine çevrimiçi çalışır
    });
  }, []);

  return null;
}
