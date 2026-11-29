"use client";

// Yönetim ekranı (sadece depo sorumlusu): Özet, Sayımlar, Hareketler sekmeleri.
// Personel bu adrese elle girerse "yetkiniz yok" mesajı görür; asıl koruma veritabanındadır.

import { useState } from "react";
import PageShell from "../../components/PageShell";
import AdminSummary from "../../components/AdminSummary";
import CountReview from "../../components/CountReview";
import MovementHistory from "../../components/MovementHistory";

type Tab = "ozet" | "sayim" | "hareket";

const TABS: { id: Tab; label: string }[] = [
  { id: "ozet", label: "Özet" },
  { id: "sayim", label: "Sayımlar" },
  { id: "hareket", label: "Hareketler" },
];

function AdminScreen() {
  const [tab, setTab] = useState<Tab>("ozet");

  return (
    <div className="space-y-5">
      <div className="flex gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`flex-1 rounded-lg py-3 text-center text-sm font-semibold ${
              tab === t.id ? "bg-gray-900 text-white" : "border bg-white text-gray-700"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "ozet" && <AdminSummary />}
      {tab === "sayim" && <CountReview />}
      {tab === "hareket" && <MovementHistory />}
    </div>
  );
}

export default function Page() {
  return (
    <PageShell title="Yönetim" requireRole="sorumlu">
      {() => <AdminScreen />}
    </PageShell>
  );
}
