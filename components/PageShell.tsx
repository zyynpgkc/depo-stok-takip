"use client";

// Tüm korumalı sayfaların ortak çerçevesi:
//  - giriş kontrolü (useAuth)
//  - üst bilgi çubuğu: kullanıcı adı, rol, Çıkış butonu
//  - sayfa başlığı ve "Ana sayfaya dön" linki
//  - isteğe bağlı rol kontrolü (örn. sadece sorumlu)
//  - çevrimdışı durum çubuğu ve işlem kuyruğu (OfflineBar)

import Link from "next/link";
import type { ReactNode } from "react";
import { useAuth, roleLabel, type Profile, type Role } from "../lib/useAuth";
import OfflineBar from "./OfflineBar";
import PwaRegister from "./PwaRegister";

type Props = {
  title: string;
  showBackLink?: boolean;
  requireRole?: Role;
  children: (profile: Profile) => ReactNode;
};

export default function PageShell({ title, showBackLink = true, requireRole, children }: Props) {
  const { profile, loading, error, signOut } = useAuth();

  if (loading) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <p className="text-gray-500">Yükleniyor...</p>
      </main>
    );
  }

  if (error || !profile) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-4 p-6">
        <p className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-700">
          {error ?? "Oturum bulunamadı."}
        </p>
        <button onClick={signOut} className="rounded-lg border px-4 py-3">
          Giriş sayfasına dön
        </button>
      </main>
    );
  }

  const allowed = !requireRole || profile.role === requireRole;

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="flex items-center justify-between gap-3 border-b bg-white px-4 py-3">
        <div className="min-w-0">
          <p className="truncate font-semibold text-gray-900">{profile.full_name}</p>
          <p className="text-sm text-gray-500">{roleLabel(profile.role)}</p>
        </div>
        <button
          onClick={signOut}
          className="shrink-0 rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 active:bg-gray-100"
        >
          Çıkış
        </button>
      </header>

      <PwaRegister />
      <OfflineBar profile={profile} />

      <main className="mx-auto w-full max-w-md p-4">
        <h1 className="mb-6 mt-2 text-center text-2xl font-bold text-gray-900">{title}</h1>

        {allowed ? (
          children(profile)
        ) : (
          <p className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-700">
            Bu sayfayı görüntüleme yetkiniz yok. Bu ekran sadece depo sorumlusu içindir.
          </p>
        )}

        {showBackLink && (
          <div className="mt-8 text-center">
            <Link href="/" className="text-blue-600 underline">
              Ana sayfaya dön
            </Link>
          </div>
        )}
      </main>
    </div>
  );
}
