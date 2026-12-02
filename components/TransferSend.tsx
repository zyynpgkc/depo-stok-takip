"use client";

// Transfer gönderme formu.
// Akış: ürün -> kaynak raf (kendi deposu) -> hedef raf (herhangi bir depo) -> miktar -> Gönder
// Gönderilince stok kaynaktan düşer, transfer "Yolda" olur; hedef depo teslim alınca stoğa eklenir.
// Kaydetmeden önce onay özeti gösterilir (yanlış raf/depo seçimine karşı).

import { useEffect, useRef, useState, type FormEvent } from "react";
import ProductPicker from "./ProductPicker";
import { submitOrQueue, type QueueReason } from "../lib/offline";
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
  const [queued, setQueued] = useState<{ text: string; reason: QueueReason } | null>(null);
  const [confirm, setConfirm] = useState<{ quantity: number; warnings: string[] } | null>(null);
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
    setConfirm(null);
    requestIdRef.current = null;
  }

  function fail(message: string): null {
    setError(message);
    return null;
  }

  // Formu kontrol eder; geçerliyse miktarı döndürür
  function validate(): number | null {
    if (!product) return fail("Önce bir ürün seçin.");
    if (fromId === "") return fail("Kaynak rafı seçin.");
    if (toId === "") return fail("Hedef rafı seçin.");
    if (fromId === toId) return fail("Kaynak ve hedef raf aynı olamaz.");
    const quantity = parseQuantity(qtyText);
    if (quantity === null || quantity <= 0) return fail("Geçerli bir miktar girin (sıfırdan büyük bir sayı).");
    if ((product.unit === "adet" || product.unit === "koli") && !Number.isInteger(quantity)) {
      return fail(`Bu ürünün birimi "${product.unit}". Miktar tam sayı olmalı.`);
    }
    return quantity;
  }

  function warningsFor(quantity: number): string[] {
    if (!product || fromId === "") return [];
    const current = qtyAt(fromId);
    const list: string[] = [];
    if (quantity > current) {
      list.push(
        `Kaynak raftaki mevcut miktar (${formatQty(current, product.unit)}) gönderilecek miktardan az. İşlem büyük ihtimalle reddedilecek. Raf doğru mu?`
      );
    } else if (current > 0 && quantity > current / 2) {
      list.push(`Kaynak raftaki stoğun yarısından fazlası gönderiliyor (mevcut: ${formatQty(current, product.unit)}).`);
    }
    const from = myLocations.find((l) => l.id === fromId);
    const to = allLocations.find((l) => l.id === toId);
    if (from && to && from.warehouse_id === to.warehouse_id) {
      list.push("Kaynak ve hedef aynı depoda (raflar arası taşıma). Başka bir depoya göndermek istiyorsanız hedefi kontrol edin.");
    }
    return list;
  }

  async function submit(quantity: number) {
    setError(null);
    setSuccess(null);
    setQueued(null);
    setConfirm(null);
    if (!product || fromId === "" || toId === "") return;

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
        setQueued({ text, reason: result.reason });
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
    if (submitting) return;
    setError(null);
    setSuccess(null);
    setQueued(null);
    const quantity = validate();
    if (quantity !== null) setConfirm({ quantity, warnings: warningsFor(quantity) });
  }

  function retry() {
    const quantity = validate();
    if (quantity !== null) submit(quantity);
  }

  const confirmFrom = myLocations.find((l) => l.id === fromId);
  const confirmTo = allLocations.find((l) => l.id === toId);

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
            setConfirm(null);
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
          onChange={(e) => {
            setToId(e.target.value ? Number(e.target.value) : "");
            setConfirm(null);
          }}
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
            onChange={(e) => {
              setQtyText(e.target.value);
              setConfirm(null);
            }}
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
            onClick={() => retry()}
            disabled={submitting}
            className="rounded-lg border border-red-400 bg-white px-4 py-2 text-sm font-medium disabled:opacity-60"
          >
            Tekrar dene
          </button>
        </div>
      )}

      {queued && (
        <div role="status" className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900">
          <p className="font-semibold">
            {queued.reason === "timeout"
              ? "Sunucu geç yanıt verdi: transfer sıraya alındı ⏳"
              : "Çevrimdışı: transfer sıraya alındı ⏳"}
          </p>
          <p>{queued.text}</p>
          <p className="text-sm">
            {queued.reason === "timeout" ? "Otomatik olarak tekrar denenecek" : "İnternet gelince otomatik gönderilecek"} ve
            &quot;Yolda&quot; durumuna geçecek. Aynı transfer iki kez oluşmaz.
          </p>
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

      {confirm && product && (
        <div className="space-y-3 rounded-xl border-2 border-gray-900 bg-white p-4">
          <p className="font-semibold text-gray-900">Lütfen kontrol edin</p>
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between gap-2">
              <dt className="text-gray-500">İşlem</dt>
              <dd className="font-semibold">TRANSFER</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-gray-500">Ürün</dt>
              <dd className="text-right">
                {product.code} · {product.name}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-gray-500">Nereden</dt>
              <dd className="text-right">{confirmFrom ? label(confirmFrom) : ""}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-gray-500">Nereye</dt>
              <dd className="text-right">{confirmTo ? label(confirmTo) : ""}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-gray-500">Miktar</dt>
              <dd className="text-lg font-bold">{formatQty(confirm.quantity, product.unit)}</dd>
            </div>
          </dl>
          {confirm.warnings.map((w) => (
            <p key={w} className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              ⚠️ {w}
            </p>
          ))}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => submit(confirm.quantity)}
              disabled={submitting}
              className="flex-1 rounded-xl bg-gray-900 py-3 font-semibold text-white disabled:opacity-50"
            >
              Evet, gönder
            </button>
            <button
              type="button"
              onClick={() => setConfirm(null)}
              className="flex-1 rounded-xl border border-gray-300 py-3 font-medium"
            >
              Vazgeç
            </button>
          </div>
        </div>
      )}

      <button
        type="submit"
        hidden={confirm !== null}
        disabled={submitting || !product || fromId === "" || toId === ""}
        className="w-full rounded-xl bg-gray-900 py-4 text-lg font-semibold text-white disabled:opacity-50"
      >
        {submitting ? "Gönderiliyor..." : "Transferi gönder"}
      </button>
    </form>
  );
}
