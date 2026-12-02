"use client";

// Çevrimdışı durum çubuğu (her sayfanın üstünde):
//  - İnternet yoksa sarı uyarı + verilerin ne zaman kaydedildiği
//  - Sırada bekleyen işlemler, "Şimdi gönder" butonu
//  - Gönderilemeyen (reddedilen) işlemler kırmızıyla, nedeniyle birlikte
// İnternet geri gelince sıradaki işlemler otomatik gönderilir.
// Giriş yapılınca (internet varsa) tüm ekranların ihtiyaç duyduğu veriler telefona kaydedilir;
// böylece uygulama daha sonra hiç internet olmadan açılıp her ekranda kullanılabilir.

// Tüm ekranların verisini önbelleğe alır (her okuma fonksiyonu sonucunu telefona kaydeder)
async function warmAllCaches(profile: Profile): Promise<void> {
  const tasks: Promise<unknown>[] = [
    refreshSnapshot(),
    getMyLocations(profile),
    getAllLocations(),
    getTransfers(),
    getCounts(10),
  ];
  if (profile.role === "sorumlu") {
    tasks.push(getCounts(40), getCriticalStock(), getPendingTransferCount(), getUsers(), getMovements({}));
  }
  await Promise.allSettled(tasks);
}

import { useCallback, useEffect, useState } from "react";
import { dismissQueueItem, getQueue, QUEUE_EVENT, syncQueue, type QueueItem } from "../lib/offline";
import { getMyLocations, refreshSnapshot, snapshotTime } from "../lib/data";
import { getAllLocations, getTransfers } from "../lib/transfers";
import { getCounts, getCriticalStock, getMovements, getPendingTransferCount, getUsers } from "../lib/admin";
import type { Profile } from "../lib/useAuth";
import { formatDate } from "../lib/helpers";

export default function OfflineBar({ profile }: { profile: Profile }) {
  const [online, setOnline] = useState(true);
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [open, setOpen] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);

  const refresh = useCallback(() => {
    setQueue(getQueue());
    setSavedAt(snapshotTime());
  }, []);

  const sync = useCallback(async () => {
    setSyncing(true);
    try {
      const { sent, rejected } = await syncQueue();
      if (sent > 0 || rejected > 0) {
        setMessage(
          `${sent} işlem gönderildi` + (rejected > 0 ? `, ${rejected} işlem reddedildi (aşağıda nedeni yazıyor).` : ".")
        );
        warmAllCaches(profile).then(refresh);
      }
    } finally {
      setSyncing(false);
      refresh();
    }
  }, [refresh, profile]);

  useEffect(() => {
    setOnline(typeof navigator === "undefined" ? true : navigator.onLine);
    refresh();

    const goOnline = () => {
      setOnline(true);
      sync();
    };
    const goOffline = () => setOnline(false);

    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    window.addEventListener(QUEUE_EVENT, refresh);

    // Sayfa açılırken internet varsa: bekleyenleri gönder, telefondaki veriyi güncelle
    if (typeof navigator === "undefined" || navigator.onLine) {
      sync();
      warmAllCaches(profile).then(refresh);
    }

    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      window.removeEventListener(QUEUE_EVENT, refresh);
    };
  }, [refresh, sync, profile]);

  // İnternet varken sırada işlem kaldıysa (örn. sunucu geç yanıt verdi) 20 saniyede bir tekrar dene
  const pendingTotal = queue.filter((q) => q.status === "bekliyor").length;
  useEffect(() => {
    if (!online || pendingTotal === 0) return;
    const timer = setInterval(() => sync(), 20000);
    return () => clearInterval(timer);
  }, [online, pendingTotal, sync]);

  const pending = queue.filter((q) => q.status === "bekliyor");
  const rejected = queue.filter((q) => q.status === "reddedildi");

  if (online && pending.length === 0 && rejected.length === 0 && !message) return null;

  return (
    <div className="space-y-2 border-b bg-white px-4 py-3 text-sm">
      {!online && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-900">
          <p className="font-semibold">Çevrimdışısınız</p>
          <p>
            Yaptığınız işlemler telefonda sıraya alınır ve internet gelince otomatik gönderilir.
            {savedAt ? ` Gösterilen stoklar ${formatDate(new Date(savedAt).toISOString())} itibarıyla.` : ""}
          </p>
        </div>
      )}

      {message && (
        <div className="flex items-start justify-between gap-2 rounded-lg border border-green-300 bg-green-50 p-3 text-green-800">
          <p>{message}</p>
          <button type="button" onClick={() => setMessage(null)} className="shrink-0 underline">
            Kapat
          </button>
        </div>
      )}

      {pending.length > 0 && (
        <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-blue-900">
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={() => setOpen((o) => !o)} className="text-left font-semibold underline">
              {pending.length} işlem gönderilmeyi bekliyor
            </button>
            {online && (
              <button
                type="button"
                onClick={() => sync()}
                disabled={syncing}
                className="shrink-0 rounded-lg bg-blue-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {syncing ? "Gönderiliyor..." : "Şimdi gönder"}
              </button>
            )}
          </div>
          {open && (
            <ul className="space-y-1">
              {pending.map((q) => (
                <li key={q.id} className="rounded bg-white px-2 py-1">
                  {q.label}
                  <span className="block text-xs text-gray-500">{formatDate(q.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs">Sıradaki işlemler, gösterilen stok rakamlarına henüz yansımadı.</p>
        </div>
      )}

      {rejected.length > 0 && (
        <div className="space-y-2 rounded-lg border border-red-300 bg-red-50 p-3 text-red-800">
          <p className="font-semibold">Gönderilemeyen işlemler ({rejected.length})</p>
          <ul className="space-y-2">
            {rejected.map((q) => (
              <li key={q.id} className="rounded bg-white p-2">
                <p className="font-medium">{q.label}</p>
                <p>Neden: {q.error}</p>
                <button type="button" onClick={() => dismissQueueItem(q.id)} className="mt-1 text-xs underline">
                  Gördüm, listeden kaldır
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
