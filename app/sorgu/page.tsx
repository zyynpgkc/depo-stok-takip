"use client";

// Stok sorgulama: ürün seç -> hangi rafta kaç tane var, toplam, kritik uyarı, son hareketler.

import { useEffect, useState } from "react";
import PageShell from "../../components/PageShell";
import ProductPicker from "../../components/ProductPicker";
import {
  getRecentMovements,
  getStockForProduct,
  MOVEMENT_LABELS,
  type Movement,
  type Product,
  type StockRow,
} from "../../lib/data";
import { formatDate, formatQty, friendlyError } from "../../lib/helpers";
import type { Profile } from "../../lib/useAuth";

function StockQuery({ profile }: { profile: Profile }) {
  const [product, setProduct] = useState<Product | null>(null);
  const [rows, setRows] = useState<StockRow[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!product) return;
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([getStockForProduct(product.id), getRecentMovements(product.id)])
      .then(([s, m]) => {
        if (!active) return;
        setRows(s);
        setMovements(m);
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
  }, [product]);

  const total = rows.reduce((sum, r) => sum + r.quantity, 0);
  const isCritical = product !== null && total <= product.critical_level;

  return (
    <div className="space-y-5">
      <ProductPicker
        selected={product}
        onSelect={(p) => {
          setProduct(p);
          setRows([]);
          setMovements([]);
        }}
      />

      {loading && <p className="text-gray-500">Yükleniyor...</p>}

      {error && (
        <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</p>
      )}

      {product && !loading && !error && (
        <>
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold text-gray-900">Toplam stok</h2>
              <span className="text-xl font-bold">{formatQty(total, product.unit)}</span>
            </div>

            {isCritical && (
              <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm font-medium text-red-700">
                Kritik stok! Toplam miktar kritik seviyenin ({formatQty(product.critical_level, product.unit)})
                altında veya eşit.
              </p>
            )}

            {rows.length === 0 ? (
              <p className="text-sm text-gray-500">Bu ürün hiçbir rafta bulunmuyor.</p>
            ) : (
              <ul className="divide-y rounded-lg border bg-white">
                {rows.map((r) => (
                  <li key={r.location_id} className="flex items-center justify-between px-4 py-3">
                    <span>
                      {r.warehouse_name} / <strong>{r.location_code}</strong>
                    </span>
                    <span className="font-medium">{formatQty(r.quantity, product.unit)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-2">
            <h2 className="font-semibold text-gray-900">Son hareketler</h2>
            {profile.role !== "sorumlu" && (
              <p className="text-xs text-gray-500">Personel olarak sadece kendi işlemlerinizi görürsünüz.</p>
            )}
            {movements.length === 0 ? (
              <p className="text-sm text-gray-500">Kayıtlı hareket yok.</p>
            ) : (
              <ul className="divide-y rounded-lg border bg-white text-sm">
                {movements.map((m) => (
                  <li key={m.id} className="space-y-1 px-4 py-3">
                    <div className="flex justify-between">
                      <span className="font-medium">{MOVEMENT_LABELS[m.type] ?? m.type}</span>
                      <span>{formatQty(m.quantity, product.unit)}</span>
                    </div>
                    <div className="flex justify-between text-gray-500">
                      <span>
                        {m.from_code ? `Raf ${m.from_code}` : ""}
                        {m.to_code ? `Raf ${m.to_code}` : ""}
                        {m.user_name ? ` · ${m.user_name}` : ""}
                      </span>
                      <span>{formatDate(m.created_at)}</span>
                    </div>
                    {m.note && <p className="text-gray-500">{m.note}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default function Page() {
  return <PageShell title="Sorgula">{(profile) => <StockQuery profile={profile} />}</PageShell>;
}
