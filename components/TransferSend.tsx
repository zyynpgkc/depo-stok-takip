"use client";

// Transfer gönderme formu.
// Akış: ürün -> kaynak raf (kendi deposu) -> hedef raf (herhangi bir depo) -> miktar -> Gönder
// Gönderilince stok kaynaktan düşer, transfer "Yolda" olur; hedef depo teslim alınca stoğa eklenir.

import { useEffect, useRef, useState, type FormEvent } from "react";
import ProductPicker from "./ProductPicker";
import { submitOrQueue } from "../lib/offline";
import { getMyLocations, getStockForProduct, type Location, type Product, type StockRow } from "../lib/data";
import { getAllLocations } from "../lib/transfers";
import { formatQty, friendlyError, newRequestId, parseQuantity } from "../lib/helpers";
import type { Profile } from "../lib/useAuth";

type Success = {
  transferId: number;
  text: string;
  before: number;
  after: number;
  unit: string;
};

export default function TransferSend({ profile, onSent }: { profile: Profile; onSent: () => void }) {
  const [myLocations, setMyLocations] = useState<Location[]>([]);
  const [allLocations, setAllLocations] = useState<Location[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [stockRows, setStockRows] = useState<StockRow[]>([]);
  const [fromId, setFromId] = useState<number | "">("");
  const [toId, setToId] = useState<number | "">("");
  const [qtyText, setQtyText] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<Success | null>(null);
  const [queued, setQueued] = useState<string | null>(null);
  const requestIdRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([getMyLocations(profile), getAllLocations()])
      .then(([mine, all]) => {
        if (!active) return;
        setMyLocations(mine);
        setAllLocations(all);
      })
      .catch((e) => {
        if (active) setLoadError(friendlyError(e));
      });
    return () => {
      active = false;
    };
  }, [profile]);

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

  const qtyAt = (locId: number) => stockRows.find((r) => r.location_id === locId)?.quantity ?? 0;
  const label = (l: Location) => `${l.warehouse_name} / ${l.code}`;

  function handleProductSelect(p: Product | null) {
    setProduct(p);
    setStockRows([]);
    setError(null);
    setSuccess(null);
    setQueued(null);
    requestIdRef.current = null;
  }

  async function submit() {
    setError(null);
    setSuccess(null);
    setQueued(null);

    if (!product) return setError("Önce bir ürün seçin.");
    if (fromId === "") return setError("Kaynak rafı seçin.");
    if (toId === "") return setError("Hedef rafı seçin.");
    if (fromId === toId) return setError("Kaynak ve hedef raf aynı olamaz.");

    const quantity = parseQuantity(qtyText);
    if (quantity === null || quantity <= 0) {
      return setError("Geçerli bir miktar girin (sıfırdan büyük bir sayı).");
    }
    if ((product.unit === "adet" || product.unit === "koli") && !Number.isInteger(quantity)) {
      return setError(`Bu ürünün birimi "${product.unit}". Miktar tam sayı olmalı.`);
    }

    if (!requestIdRef.current) requestIdRef.current = newRequestId();

    const from = myLocations.find((l) => l.id === fromId);
    const to = allLocations.find((l) => l.id === toId);
    const text = `${formatQty(quantity, product.unit)} ${product.name}: ${from ? label(from) : ""} → ${
      to ? label(to) : ""
    }`;

    setSubmitting(true);
    try {
      const before = qtyAt(fromId);
      const result = await submitOrQueue(
        requestIdRef.current,
        "transfer_send",
        {
          p_request_id: requestIdRef.current,
          p_product_id: product.id,
          p_from_location_id: fromId,
          p_to_location_id: toId,
          p_quantity: quantity,
          p_note: note.trim() || null,
        },
        `Transfer gönder: ${text}`
      );

      if (result.queued) {
        setQueued(text);
        requestIdRef.current = null;
        setQtyText("");
        setNote("");
        return;
      }

      setSuccess({
        transferId: Number(result.data),
        text,
        before,
        after: before - quantity,
        unit: product.unit,
      });

      requestIdRef.current = null;
      setQtyText("");
      setNote("");
      setStockRows(await getStockForProduct(product.id));
      onSent();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSubmitting(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!submitting) submit();
  }

  const targetOptions = allLocations.filter((l) => l.id !== fromId);

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {loadError && (
        <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700">{loadError}</p>
      )}

      <section className="space-y-2">
        <h2 className="font-semibold text-gray-900">1. Ürün</h2>
        <ProductPicker selected={product} onSelect={handleProductSelect} />
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold text-gray-900">2. Nereden (kaynak raf)</h2>
        <select
          value={fromId}
          onChange={(e) => {
            const v = e.target.value ? Number(e.target.value) : "";
            setFromId(v);
            if (v !== "" && v === toId) setToId("");
          }}
          disabled={myLocations.length === 0}
          className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-base"
        >
          <option value="">Kaynak raf seçin</option>
          {myLocations.map((l) => (
            <option key={l.id} value={l.id}>
              {label(l)}
              {product ? ` (mevcut: ${formatQty(qtyAt(l.id), product.unit)})` : ""}
            </option>
          ))}
        </select>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold text-gray-900">3. Nereye (hedef raf)</h2>
        <select
          value={toId}
          onChange={(e) => setToId(e.target.value ? Number(e.target.value) : "")}
          disabled={allLocations.length === 0}
          className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-base"
        >
          <option value="">Hedef raf seçin</option>
          {targetOptions.map((l) => (
            <option key={l.id} value={l.id}>
              {label(l)}
            </option>
          ))}
        </select>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold text-gray-900">4. Miktar</h2>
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
        {product && fromId !== "" && (
          <p className="text-sm text-gray-500">Kaynak rafta mevcut: {formatQty(qtyAt(fromId), product.unit)}</p>
        )}
        <input
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Açıklama (isteğe bağlı)"
          className="w-full rounded-lg border border-gray-300 px-4 py-3 text-base"
        />
      </section>

      {error && (
        <div role="alert" className="space-y-3 rounded-lg border border-red-300 bg-red-50 p-4 text-red-700">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => submit()}
            disabled={submitting}
            className="rounded-lg border border-red-400 bg-white px-4 py-2 text-sm font-medium disabled:opacity-60"
          >
            Tekrar dene
          </button>
        </div>
      )}

      {queued && (
        <div role="status" className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900">
          <p className="font-semibold">Çevrimdışı: transfer sıraya alındı ⏳</p>
          <p>{queued}</p>
          <p className="text-sm">İnternet gelince otomatik gönderilecek ve &quot;Yolda&quot; durumuna geçecek.</p>
        </div>
      )}

      {success && (
        <div role="status" className="space-y-1 rounded-lg border border-green-300 bg-green-50 p-4 text-green-800">
          <p className="font-semibold">Transfer #{success.transferId} gönderildi, durum: Yolda ✓</p>
          <p>{success.text}</p>
          <p className="font-medium">
            Kaynak raf: Önce {formatQty(success.before, success.unit)} → Sonra {formatQty(success.after, success.unit)}
          </p>
          <p className="text-sm">Hedef depo teslim aldığında stok hedef rafa eklenecek.</p>
        </div>
      )}

      <button
        type="submit"
        disabled={submitting || !product || fromId === "" || toId === ""}
        className="w-full rounded-xl bg-gray-900 py-4 text-lg font-semibold text-white disabled:opacity-50"
      >
        {submitting ? "Gönderiliyor..." : "Transferi gönder"}
      </button>
    </form>
  );
}
