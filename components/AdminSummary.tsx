"use client";

// Yönetim > Özet: kritik stoktaki ürünler + yolda bekleyen transfer sayısı.

import Link from "next/link";
import { useEffect, useState } from "react";
import { getCriticalStock, getPendingTransferCount, type CriticalItem } from "../lib/admin";
import { formatQty, friendlyError } from "../lib/helpers";

export default function AdminSummary() {
  const [critical, setCritical] = useState<CriticalItem[]>([]);
  const [pendingTransfers, setPendingTransfers] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([getCriticalStock(), getPendingTransferCount()])
      .then(([c, t]) => {
        if (!active) return;
        setCritical(c);
        setPendingTransfers(t);
      })
      .catch((e) => {
        if (active) setError(friendlyError(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) return <p className="text-gray-500">Yükleniyor...</p>;
  if (error) return <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</p>;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl border bg-white p-4 text-center">
          <p className="text-3xl font-bold text-red-600">{critical.length}</p>
          <p className="text-sm text-gray-600">Kritik stokta ürün</p>
        </div>
        <Link href="/transfer" className="rounded-xl border bg-white p-4 text-center active:bg-gray-100">
          <p className="text-3xl font-bold text-amber-600">{pendingTransfers}</p>
          <p className="text-sm text-gray-600">Yolda transfer</p>
        </Link>
      </div>

      <section className="space-y-2">
        <h2 className="font-semibold text-gray-900">Kritik stok uyarıları</h2>
        {critical.length === 0 ? (
          <p className="rounded-lg border border-green-300 bg-green-50 p-3 text-sm text-green-800">
            Kritik seviyenin altında ürün yok.
          </p>
        ) : (
          <ul className="divide-y rounded-lg border border-red-200 bg-white">
            {critical.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-xs text-gray-500">{c.code}</p>
                  <p className="truncate font-medium">{c.name}</p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-bold text-red-600">{formatQty(c.total_quantity, c.unit)}</p>
                  <p className="text-xs text-gray-500">kritik: {formatQty(c.critical_level, c.unit)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
