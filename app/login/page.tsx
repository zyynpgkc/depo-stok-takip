"use client";

// Giriş sayfası: e-posta + şifre ile Supabase Auth üzerinden giriş.

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { getSupabase } from "../../lib/supabase";
import PwaRegister from "../../components/PwaRegister";
import { isNetworkError } from "../../lib/offline";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Zaten giriş yapmışsa doğrudan ana sayfaya gönder
  useEffect(() => {
    getSupabase()
      .auth.getSession()
      .then(({ data }) => {
        if (data.session) router.replace("/");
      })
      .catch(() => {});
  }, [router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError("E-posta ve şifre alanlarını doldurun.");
      return;
    }

    setSubmitting(true);
    try {
      const { error: signInError } = await getSupabase().auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (signInError && isNetworkError(signInError)) {
        setError("Bağlantı yok. Giriş yapmak için internet gerekir; giriş yaptıktan sonra uygulama çevrimdışı da çalışır.");
      } else if (signInError) {
        setError("E-posta veya şifre hatalı.");
      } else {
        router.replace("/");
      }
    } catch {
      setError("Bağlantı yok. Giriş yapmak için internet gerekir; giriş yaptıktan sonra uygulama çevrimdışı da çalışır.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-gray-50 p-4">
      <PwaRegister />
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm space-y-4 rounded-2xl border bg-white p-6 shadow-sm"
      >
        <h1 className="text-center text-2xl font-bold text-gray-900">Depo Stok Takip</h1>
        <p className="text-center text-sm text-gray-500">Devam etmek için giriş yapın</p>

        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700">E-posta</span>
          <input
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-4 py-3 text-base"
            placeholder="ornek@example.com"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700">Şifre</span>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full rounded-lg border border-gray-300 px-4 py-3 text-base"
          />
        </label>

        {error && (
          <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-xl bg-gray-900 py-4 text-lg font-semibold text-white disabled:opacity-60"
        >
          {submitting ? "Giriş yapılıyor..." : "Giriş yap"}
        </button>
      </form>
    </main>
  );
}
