"use client";

// Stok giriş ve stok çıkış formu (ikisi aynı akışı paylaşır).
// Akış: ürün seç -> raf seç -> miktar -> Kaydet -> veritabanı fonksiyonu (stock_in / stock_out)
//
// Kötü durumlar:
//  - Yetersiz stok, yetkisiz depo, yanlış birim: veritabanı reddeder, mesaj kırmızı kutuda gösterilir
//  - Çift gönderim: buton işlem sürerken kilitlenir + her işlem tek bir request_id taşır
//  - Yanlış raf/ürün/birim: kaydetmeden önce onay özeti + büyük miktar uyarısı
//  - Sunucu geç yanıt verirse (10 sn): işlem sıraya alınır, otomatik tekrar denenir
//  - Bağlantı kesilmesi / çevrimdışı: işlem telefonda sıraya alınır, internet gelince otomatik gönderilir;
//    aynı request_id kullanıldığı için kayıt iki kez oluşmaz

import { useEffect, useRef, useState, type FormEvent } from "react";
import ProductPicker from "./ProductPicker";
import { submitOrQueue, type QueueReason } from "../lib/offline";
import { getMyLocations, getStockForProduct, type Location, type Product, type StockRow } from "../lib/data";
import { formatQty, friendlyError, newRequestId, parseQuantity } from "../lib/helpers";
import type { Profile } from "../lib/useAuth";

type Mode = "giris" | "cikis";

type Success = {
  productName: string;
  unit: string;
  locationLabel: string;
  quantity: number;
  before: number;
  after: number;
};

export default function StockForm({ mode, profile }: { mode: Mode; profile: Profile }) {
  const [locations, setLocations] = useState<Location[]>([]);
  const [locationsError, setLocationsError] = useState<string | null>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [stockRows, setStockRows] = useState<StockRow[]>([]);
  const [locationId, setLocationId] = useState<number | "">("");
  const [qtyText, setQtyText] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<Success | null>(null);
  const [queued, setQueued] = useState<{ label: string; reason: QueueReason } | null>(null);
  const [confirm, setConfirm] = useState<{ quantity: number; warnings: string[] } | null>(null);

  // Bu işlemin kimliği: hata/tekrar denemede aynı kalır, başarıdan sonra sıfırlanır
  const requestIdRef = useRef<string | null>(null);

  // Kullanıcının yetkili olduğu rafları yükle
  useEffect(() => {
    let active = true;
    getMyLocations(profile)
      .then((list) => {
        if (active) setLocations(list);
      })
      .catch((e) => {
        if (active) setLocationsError(friendlyError(e));
      });
    return () => {
      active = false;
    };
  }, [profile]);

  // Ürün seçilince raflardaki mevcut stoğu yükle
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

  function qtyAt(locId: number): number {
    return stockRows.find((r) => r.location_id === locId)?.quantity ?? 0;
  }

  function locationLabel(l: Location): string {
    return `${l.warehouse_name} / ${l.code}`;
  }

  function handleProductSelect(p: Product | null) {
    setProduct(p);
    setStockRows([]);
    setError(null);
    setSuccess(null);
    setQueued(null);
    setConfirm(null);
    requestIdRef.current = null;
  }

  // Formu kontrol eder; geçerliyse miktarı döndürür, değilse hata gösterir
  function validate(): number | null {
    if (!product) {
      setError("Önce bir ürün seçin.");
      return null;
    }
    if (locationId === "") {
      setError("Raf seçin.");
      return null;
    }
    const quantity = parseQuantity(qtyText);
    if (quantity === null || quantity <= 0) {
      setError("Geçerli bir miktar girin (sıfırdan büyük bir sayı).");
      return null;
    }
    if ((product.unit === "adet" || product.unit === "koli") && !Number.isInteger(quantity)) {
      setError(`Bu ürünün birimi "${product.unit}". Miktar tam sayı olmalı.`);
      return null;
    }
    return quantity;
  }

  // Onay ekranında gösterilecek dikkat uyarıları
  function warningsFor(quantity: number): string[] {
    if (!product || locationId === "") return [];
    const current = qtyAt(locationId);
    const unit = product.unit;
    const list: string[] = [];
    if (mode === "cikis") {
      if (quantity > current) {
        list.push(
          `Bu raftaki mevcut miktar (${formatQty(current, unit)}) çıkış miktarından az. İşlem büyük ihtimalle reddedilecek. Raf doğru mu?`
        );
      } else if (current > 0 && quantity > current / 2) {
        list.push(`Bu raftaki stoğun yarısından fazlası çıkarılıyor (mevcut: ${formatQty(current, unit)}).`);
      }
    } else {
      if (current > 0 && quantity > current * 2) {
        list.push(`Giriş miktarı, raftaki mevcut stoğun (${formatQty(current, unit)}) iki katından fazla.`);
      }
      if (unit === "adet" && quantity >= 500) {
        list.push(`Büyük miktar. Birim "adet" — koli sayısını mı girdiniz? Lütfen kontrol edin.`);
      }
    }
    return list;
  }

  async function submit(quantity: number) {
    setError(null);
    setSuccess(null);
    setQueued(null);
    setConfirm(null);
    if (!product || locationId === "") return;

    if (!requestIdRef.current) requestIdRef.current = newRequestId();

    const loc = locations.find((l) => l.id === locationId);
    const label = `${mode === "giris" ? "Stok giriş" : "Stok çıkış"}: ${formatQty(quantity, product.unit)} ${
      product.name
    } (${loc ? locationLabel(loc) : ""})`;

    setSubmitting(true);
    try {
      const result = await submitOrQueue(
        requestIdRef.current,
        mode === "giris" ? "stock_in" : "stock_out",
        {
          p_request_id: requestIdRef.current,
          p_product_id: product.id,
          p_location_id: locationId,
          p_quantity: quantity,
          p_note: note.trim() || null,
        },
        label
      );

      if (result.queued) {
        setQueued({ label, reason: result.reason });
        requestIdRef.current = null;
        setQtyText("");
        setNote("");
        return;
      }

      const after = Number(result.data);
      setSuccess({
        productName: `${product.code} ${product.name}`,
        unit: product.unit,
        locationLabel: loc ? locationLabel(loc) : "",
        quantity,
        before: mode === "giris" ? after - quantity : after + quantity,
        after,
      });

      // Yeni işlem için hazırla
      requestIdRef.current = null;
      setQtyText("");
      setNote("");
      setStockRows(await getStockForProduct(product.id));
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setSubmitting(false);
    }
  }

  // "Kaydet": önce kontrol, sonra onay özeti göster (asıl gönderim onaydan sonra)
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

  const confirmLocation = locations.find((l) => l.id === locationId);

  const actionLabel = mode === "giris" ? "Girişi kaydet" : "Çıkışı kaydet";

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <section className="space-y-2">
        <h2 className="font-semibold text-gray-900">1. Ürün</h2>
        <ProductPicker selected={product} onSelect={handleProductSelect} />
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold text-gray-900">2. Raf</h2>
        {locationsError && (
          <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700">{locationsError}</p>
        )}
        {!locationsError && locations.length === 0 && (
          <p className="text-sm text-gray-500">Yetkili olduğunuz depo bulunamadı.</p>
        )}
        <select
          value={locationId}
          onChange={(e) => {
            setLocationId(e.target.value ? Number(e.target.value) : "");
            setConfirm(null);
          }}
          disabled={locations.length === 0}
          className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-base"
        >
          <option value="">Raf seçin</option>
          {locations.map((l) => (
            <option key={l.id} value={l.id}>
              {locationLabel(l)}
              {product ? ` (mevcut: ${formatQty(qtyAt(l.id), product.unit)})` : ""}
            </option>
          ))}
        </select>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold text-gray-900">3. Miktar</h2>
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
        {mode === "cikis" && product && locationId !== "" && (
          <p className="text-sm text-gray-500">
            Bu rafta mevcut: {formatQty(qtyAt(locationId), product.unit)}
          </p>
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
              ? "Sunucu geç yanıt verdi: işlem sıraya alındı ⏳"
              : "Çevrimdışı: işlem sıraya alındı ⏳"}
          </p>
          <p>{queued.label}</p>
          <p className="text-sm">
            {queued.reason === "timeout"
              ? "Otomatik olarak tekrar denenecek; aynı işlem iki kez kaydedilmez."
              : "İnternet gelince otomatik gönderilecek; aynı işlem iki kez kaydedilmez."}{" "}
            Stok yetersiz çıkarsa işlem reddedilir ve sayfanın üstünde
            kırmızıyla gösterilir.
          </p>
        </div>
      )}

      {success && (
        <div role="status" className="space-y-1 rounded-lg border border-green-300 bg-green-50 p-4 text-green-800">
          <p className="font-semibold">İşlem kaydedildi ✓</p>
          <p>{success.productName}</p>
          <p>{success.locationLabel}</p>
          <p>
            {mode === "giris" ? "Eklenen" : "Çıkan"}: {formatQty(success.quantity, success.unit)}
          </p>
          <p className="font-medium">
            Önce {formatQty(success.before, success.unit)} → Sonra {formatQty(success.after, success.unit)}
          </p>
        </div>
      )}

      {confirm && product && (
        <div className="space-y-3 rounded-xl border-2 border-gray-900 bg-white p-4">
          <p className="font-semibold text-gray-900">Lütfen kontrol edin</p>
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between gap-2">
              <dt className="text-gray-500">İşlem</dt>
              <dd className="font-semibold">{mode === "giris" ? "STOK GİRİŞİ" : "STOK ÇIKIŞI"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-gray-500">Ürün</dt>
              <dd className="text-right">
                {product.code} · {product.name}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-gray-500">Raf</dt>
              <dd className="text-right">{confirmLocation ? locationLabel(confirmLocation) : ""}</dd>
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
              Evet, kaydet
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
        disabled={submitting || !product || locationId === ""}
        className="w-full rounded-xl bg-gray-900 py-4 text-lg font-semibold text-white disabled:opacity-50"
      >
        {submitting ? "Kaydediliyor..." : actionLabel}
      </button>
    </form>
  );
}
