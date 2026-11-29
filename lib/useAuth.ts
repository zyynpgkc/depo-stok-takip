"use client";

// Giriş kontrolü: sayfayı açan kişi giriş yapmış mı, adı ve rolü ne?
// Giriş yapmamışsa /login sayfasına yönlendirir.
// Not: Bu sadece arayüz kolaylığıdır. Asıl yetki kontrolü veritabanında (RLS) yapılır.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getSupabase } from "./supabase";

export type Role = "personel" | "sorumlu";

export type Profile = {
  id: string;
  full_name: string;
  role: Role;
};

export function roleLabel(role: Role): string {
  return role === "sorumlu" ? "Depo Sorumlusu" : "Personel";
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
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) {
          router.replace("/login");
          return;
        }

        const { data, error: profileError } = await supabase
          .from("profiles")
          .select("id, full_name, role")
          .eq("id", user.id)
          .single();

        if (!active) return;

        if (profileError || !data) {
          setError("Profil bilgisi alınamadı. Çıkış yapıp tekrar giriş yapın.");
        } else {
          setProfile(data as Profile);
        }
      } catch {
        if (active) {
          setError("Bağlantı sorunu. İnternetinizi kontrol edip sayfayı yenileyin.");
        }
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
    await getSupabase().auth.signOut();
    router.replace("/login");
  }

  return { profile, loading, error, signOut };
}
