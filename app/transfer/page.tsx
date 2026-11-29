"use client";

// Transfer ekranı: iki sekme
//  - "Gönder": yeni transfer başlat
//  - "Bekleyenler": yolda olan transferleri teslim al / (sorumlu) iptal et

import { useState } from "react";
import PageShell from "../../components/PageShell";
import TransferSend from "../../components/TransferSend";
import TransferList from "../../components/TransferList";
import type { Profile } from "../../lib/useAuth";

type Tab = "gonder" | "bekleyen";

function TransferScreen({ profile }: { profile: Profile }) {
  const [tab, setTab] = useState<Tab>("gonder");
  const [refreshKey, setRefreshKey] = useState(0);

  const tabClass = (t: Tab) =>
    `flex-1 rounded-lg py-3 text-center font-semibold ${
      tab === t ? "bg-gray-900 text-white" : "bg-white text-gray-700 border"
    }`;

  return (
    <div className="space-y-5">
      <div className="flex gap-2">
        <button type="button" onClick={() => setTab("gonder")} className={tabClass("gonder")}>
          Gönder
        </button>
        <button type="button" onClick={() => setTab("bekleyen")} className={tabClass("bekleyen")}>
          Bekleyenler
        </button>
      </div>

      {tab === "gonder" ? (
        <TransferSend profile={profile} onSent={() => setRefreshKey((k) => k + 1)} />
      ) : (
        <TransferList profile={profile} refreshKey={refreshKey} />
      )}
    </div>
  );
}

export default function Page() {
  return <PageShell title="Transfer">{(profile) => <TransferScreen profile={profile} />}</PageShell>;
}
