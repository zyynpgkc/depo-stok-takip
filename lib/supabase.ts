// Supabase istemcisi: uygulamanın veritabanı ile konuştuğu TEK yer.
// Sadece "publishable" anahtar kullanılır; secret/service_role anahtar ASLA buraya gelmez.
// Veri güvenliği bu anahtara değil, veritabanındaki RLS kurallarına ve fonksiyonlara dayanır.

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (client) return client;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !key) {
    throw new Error(
      "Supabase ortam değişkenleri eksik. .env.local (bilgisayarda) veya Vercel ayarlarını kontrol edin."
    );
  }

  client = createBrowserClient(url, key);
  return client;
}
