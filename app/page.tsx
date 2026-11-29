"use client";

// Ana sayfa: hızlı işlem seçimi. Sorumlu için ek olarak "Yönetim" butonu görünür.

import Link from "next/link";
import PageShell from "../components/PageShell";

const actions = [
  { href: "/giris", label: "Stok Giriş" },
  { href: "/cikis", label: "Stok Çıkış" },
  { href: "/transfer", label: "Transfer" },
  { href: "/sorgu", label: "Sorgula" },
  { href: "/sayim", label: "Sayım" },
];

const buttonClass =
  "block w-full rounded-xl bg-gray-900 py-5 text-center text-lg font-semibold text-white active:bg-gray-700";

export default function HomePage() {
  return (
    <PageShell title="Depo Stok Takip" showBackLink={false}>
      {(profile) => (
        <nav className="space-y-4">
          {actions.map((a) => (
            <Link key={a.href} href={a.href} className={buttonClass}>
              {a.label}
            </Link>
          ))}

          {profile.role === "sorumlu" && (
            <Link
              href="/yonetim"
              className="block w-full rounded-xl border-2 border-gray-900 bg-white py-5 text-center text-lg font-semibold text-gray-900 active:bg-gray-100"
            >
              Yönetim
            </Link>
          )}
        </nav>
      )}
    </PageShell>
  );
}
