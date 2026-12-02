"use client";

// Sayım ekranı (personel ve sorumlu):
//  Ürün + raf seçilir, sistemdeki miktar gösterilir, fiziksel olarak sayılan miktar girilir.
//  Sayım "Onay bekliyor" durumuna geçer; stok ANCAK sorumlu onayladığında düzeltilir.
// Kötü durum: Fiziksel stok ile sistem stoğu uyuşmuyor -> fark gösterilir ve onaya gönderilir.

import { useCallback, useEffect, useState, type FormEvent } from "react";
import PageShell from "../../components/PageShell";
import ProductPicker from "../../components/ProductPicker";
import { submitOrQueue } from "../../lib/offline";
import { getMyLocations, getStockForProduct, type Location, type Product, type StockRow } from "../../lib/data";
import { COUNT_STATUS_LABELS, getCounts, type StockCount } from "../../lib/admin";
import { formatDate, formatQty, friendlyError, newRequestId, parseQuantity } from "../../lib/helpers";
import type { Profile } from "../../lib/useAuth";

const STATUS_STYLES: Record<string, string> = {
  bekliyor: "bg-amber-100 text-amber-800",
  onaylandi: "bg-green-100 text-green-800",
  reddedildi: "bg-gray-200 text-gray-700",
};

function diffText(diff: number, unit: string): string {
  if (diff === 0) return "Fark yok";
  return `${diff > 0 ? "+" : "−"}${formatQty(Math.abs(diff), unit)}`;
}

function CountScreen({ profile }: { profile: Profile }) {
  const [locations, setLocations] = useState<Location[]>([]);
  const [product, setProduct] = useState<Product | null>(null);
  const [stockRows, setStockRows] = useState<StockRow[]>([]);
  const [locationId, setLocationId] = useState<number | "">("");
  const [qtyText, setQtyText] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [myCounts, setMyCounts] = useState<StockCount[]>([]);

  const loadCounts = useCallback(async () => {
    try {
      setMyCounts(await getCounts(10));
    } catch {
      setMyCounts([]);
    }
  }, []);

  useEffect(() => {
    let active = true;
    getMyLocations(profile)
      .then((list) => {
        if (active) setLocations(list);
      })
      .catch((e) => {
        if (active) setError(friendlyError(e));
      });
    loadCounts();
    return () => {
      active = false;
    };
  }, [profile, loadCounts]);

  useEffect(() => {
    if (!product) return;
    let active = true;
    getStockForProduct(product.id)
      .then((rows) => {
        if (active) setStockRows(rows);
      })
      .catch(() => {
        if (active) setStockRows([]);
      });
    return () => {
      active = false;
    };
  }, [product]);

  const systemQty = (locId: number) => stockRows.find((r) => r.location_id === locId)?.quantity ?? 0;

  const counted = parseQuantity(qtyText);
  const previewDiff = product && locationId !== "" && counted !== null ? counted - systemQty(locationId) : null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSuccess(null);

    if (!product) return setError("Önce bir ürün seçin.");
    if (locationId === "") return setError("Sayılan rafı seçin.");
    if (counted === null || counted < 0) return setError("Sayılan miktarı girin (0 veya daha büyük bir sayı).");
    if ((product.unit === "adet" || product.unit === "koli") && !Number.isInteger(counted)) {
      return setError(`Bu ürünün birimi "${product.unit}". Sayılan miktar tam sayı olmalı.`);
    }

    const loc = locations.find((l) => l.id === locationId);
    const sysNow = systemQty(locationId);

    setSubmitting(true);
    try {
      const result = await submitOrQueue(
        newRequestId(),
        "count_submit",
        {
          p_product_id: product.id,
          p_location_id: locationId,
          p_counted_qty: counted,
          p_note: note.trim() || null,
        },
        `Sayım: ${product.name} (${loc ? `${loc.warehouse_name} / ${loc.code}` : ""}), sayılan ${formatQty(
          counted,
          product.unit
        )}, fark ${diffText(counted - sysNow, product.unit)}`
      );

      if (result.queued) {
        setSuccess(
          result.reason === "timeout"
            ? "Sunucu geç yanıt verdi: sayım sıraya alındı ⏳ Otomatik tekrar denenecek, sonra sorumlunun onayına düşecek."
            : "Çevrimdışı: sayım sıraya alındı ⏳ İnternet gelince otomatik gönderilecek, sonra sorumlunun onayına düşecek."
        );
        setQtyText("");
        setNote("");
        return;
      }
      const data = result.data;

      const sys = systemQty(locationId);
      setSuccess(
        `Sayım #${Number(data)} gönderildi. Sistemde ${formatQty(sys, product.unit)}, sayılan ${formatQty(
          counted,
          product.unit
        )} (${diffText(counted - sys, product.unit)}). Stok, sorumlu onayladığında düzeltilecek.`
      );
      setQtyText("");
      setNote("");
      loadCounts();
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-8">
      <form onSubmit={handleSubmit} className="space-y-5">
        <section className="space-y-2">
          <h2 className="font-semibold text-gray-900">1. Ürün</h2>
          <ProductPicker
            selected={product}
            onSelect={(p) => {
              setProduct(p);
              setStockRows([]);
              setError(null);
              setSuccess(null);
            }}
          />
        </section>

        <section className="space-y-2">
          <h2 className="font-semibold text-gray-900">2. Sayılan raf</h2>
          <select
            value={locationId}
            onChange={(e) => setLocationId(e.target.value ? Number(e.target.value) : "")}
            disabled={locations.length === 0}
            className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-base"
          >
            <option value="">Raf seçin</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.warehouse_name} / {l.code}
              </option>
            ))}
          </select>
          {product && locationId !== "" && (
            <p className="text-sm text-gray-600">
              Sistemde görünen: <strong>{formatQty(systemQty(locationId), product.unit)}</strong>
            </p>
          )}
        </section>

        <section className="space-y-2">
          <h2 className="font-semibold text-gray-900">3. Fiziksel olarak saydığınız miktar</h2>
          <div className="flex items-center gap-2">
            <input
              type="text"
              inputMode="decimal"
              value={qtyText}
              onChange={(e) => setQtyText(e.target.value)}
              placeholder="0"
              className="w-full rounded-lg border border-gray-300 px-4 py-3 text-lg"
            />
            <span className="w-14 shrink-0 text-gray-600">{product?.unit ?? ""}</span>
          </div>
          {previewDiff !== null && product && (
            <p
              className={`rounded-lg p-3 text-sm font-medium ${
                previewDiff === 0 ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-800"
              }`}
            >
              Fark: {diffText(previewDiff, product.unit)}
            </p>
          )}
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Açıklama (örn. hasarlı ürün bulundu)"
            className="w-full rounded-lg border border-gray-300 px-4 py-3 text-base"
          />
        </section>

        {error && (
          <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-700">
            {error}
          </p>
        )}
        {success && (
          <p role="status" className="rounded-lg border border-green-300 bg-green-50 p-4 text-green-800">
            {success}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting || !product || locationId === ""}
          className="w-full rounded-xl bg-gray-900 py-4 text-lg font-semibold text-white disabled:opacity-50"
        >
          {submitting ? "Gönderiliyor..." : "Sayımı onaya gönder"}
        </button>
      </form>

      <section className="space-y-3">
        <h2 className="font-semibold text-gray-900">
          {profile.role === "sorumlu" ? "Son sayımlar" : "Sayımlarım"}
        </h2>
        {myCounts.length === 0 ? (
          <p className="text-sm text-gray-500">Henüz sayım yok.</p>
        ) : (
          <ul className="space-y-2">
            {myCounts.map((c) => (
              <li key={c.id} className="space-y-1 rounded-xl border bg-white p-4 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium">
                    #{c.id} · {c.product_name}
                  </span>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${STATUS_STYLES[c.status] ?? ""}`}>
                    {COUNT_STATUS_LABELS[c.status] ?? c.status}
                  </span>
                </div>
                <p className="text-gray-600">{c.location_label}</p>
                <p>
                  Sistem {formatQty(c.system_qty, c.unit)} · Sayılan {formatQty(c.counted_qty, c.unit)} ·{" "}
                  <strong>{diffText(c.diff, c.unit)}</strong>
                </p>
                <p className="text-xs text-gray-500">{formatDate(c.counted_at)}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function Page() {
  return <PageShell title="Sayım">{(profile) => <CountScreen profile={profile} />}</PageShell>;
}
