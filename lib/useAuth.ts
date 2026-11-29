"use client";

// Giriş kontrolü: sayfayı açan kişi giriş yapmış mı, adı ve rolü ne?
// Giriş yapmamışsa /login sayfasına yönlendirir.
// Çevrimdışıyken: telefonda kayıtlı oturum ve profil kullanılır (giriş sayfasına atmaz).
// Not: Bu sadece arayüz kolaylığıdır. Asıl yetki kontrolü veritabanında (RLS) yapılır.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabase } from "./supabase";
import { cachedRead, clearOfflineData, isNetworkError, pendingCount } from "./offline";

export type Role = "personel" | "sorumlu";

export type Profile = {
  id: string;
  full_name: string;
  role: Role;
};

export function roleLabel(role: Role): string {
  return role === "sorumlu" ? "Depo Sorumlusu" : "Personel";
}

async function fetchProfile(userId: string): Promise<Profile> {
  const { data, error } = await getSupabase()
    .from("profiles")
    .select("id, full_name, role")
    .eq("id", userId)
    .single();
  if (error) throw error;
  if (!data) throw new Error("Profil bulunamadı.");
  return data as Profile;
}

export function useAuth() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const supabase = getSupabase();

    async function load() {
      try {
        // Önce sunucuya sor; internet yoksa telefondaki oturumu kullan
        const { data, error: userError } = await supabase.auth.getUser();
        let userId = data.user?.id ?? null;

        if (!userId && userError && isNetworkError(userError)) {
          const { data: sessionData } = await supabase.auth.getSession();
          userId = sessionData.session?.user.id ?? null;
        }

        if (!userId) {
          router.replace("/login");
          return;
        }

        const p = await cachedRead(`profile:${userId}`, () => fetchProfile(userId as string));
        if (active) setProfile(p);
      } catch (e) {
        if (!active) return;
        setError(
          isNetworkError(e)
            ? "Çevrimdışısınız ve bu cihazda kayıtlı oturum bilgisi yok. İnternete bağlanıp giriş yapın."
            : "Profil bilgisi alınamadı. Çıkış yapıp tekrar giriş yapın."
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    load();

    // Başka bir sekmede çıkış yapılırsa bu sekme de giriş sayfasına döner
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") router.replace("/login");
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [router]);

  async function signOut() {
    const waiting = pendingCount();
    if (
      waiting > 0 &&
      !window.confirm(
        `${waiting} işlem henüz gönderilmedi. Çıkış yaparsanız bu işlemler SİLİNECEK. Yine de çıkmak istiyor musunuz?`
      )
    ) {
      return;
    }
    clearOfflineData();
    await getSupabase().auth.signOut({ scope: "local" });
    router.replace("/login");
  }

  return { profile, loading, error, signOut };
}
