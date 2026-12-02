"use client";

// Yönetim > Sayımlar: onay bekleyen sayımları onayla / reddet (sadece sorumlu).
// Onaylanınca stok, sayımda bulunan fark kadar düzeltilir ve "Sayım düzeltmesi" hareketi yazılır.
// Kötü durum: Yetkisiz kullanıcı düzeltme yapmaya çalışırsa veritabanı reddeder.

import { useCallback, useEffect, useRef, useState } from "react";
import { submitOrQueue } from "../lib/offline";
import { COUNT_STATUS_LABELS, getCounts, type StockCount } from "../lib/admin";
import { formatDate, formatQty, friendlyError, newRequestId } from "../lib/helpers";

type Notice = { id: number; kind: "error" | "success" | "queued"; text: string };

function diffText(diff: number, unit: string): string {
  if (diff === 0) return "Fark yok";
  return `${diff > 0 ? "+" : "−"}${formatQty(Math.abs(diff), unit)}`;
}

export default function CountReview() {
  const [counts, setCounts] = useState<StockCount[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const requestIds = useRef<Record<number, string>>({});

  const load = useCallback(async () => {
    try {
      setCounts(await getCounts(40));
      setLoadError(null);
    } catch (e) {
      setLoadError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function review(c: StockCount, approve: boolean) {
    setBusyId(c.id);
    setNotice(null);
    if (!requestIds.current[c.id]) requestIds.current[c.id] = newRequestId();
    try {
      const requestId = requestIds.current[c.id];
      const result = await submitOrQueue(
        requestId,
        "count_review",
        { p_request_id: requestId, p_count_id: c.id, p_approve: approve },
        `Sayım #${c.id} ${approve ? "onay" : "red"}: ${c.product_name} (${c.location_label}), fark ${diffText(
          c.diff,
          c.unit
        )}`
      );
      delete requestIds.current[c.id];
      if (result.queued) {
        setNotice({
          id: c.id,
          kind: "queued",
          text: result.reason === "timeout"
              ? "Sunucu geç yanıt verdi: işlem sıraya alındı, otomatik tekrar denenecek."
              : "Çevrimdışı: işlem sıraya alındı. İnternet gelince otomatik gönderilecek.",
        });
        return;
      }
      setNotice({ id: c.id, kind: "success", text: `Sayım #${c.id}: ${String(result.data)}` });
      await load();
    } catch (e) {
      setNotice({ id: c.id, kind: "error", text: friendlyError(e) });
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <p className="text-gray-500">Sayımlar yükleniyor...</p>;
  if (loadError) {
    return <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700">{loadError}</p>;
  }

  const pending = counts.filter((c) => c.status === "bekliyor");
  const done = counts.filter((c) => c.status !== "bekliyor").slice(0, 10);

  const noticeBox = (c: StockCount) =>
    notice && notice.id === c.id ? (
      <p
        className={`rounded-lg border p-3 text-sm ${
          notice.kind === "error"
            ? "border-red-300 bg-red-50 text-red-700"
            : notice.kind === "queued"
              ? "border-amber-300 bg-amber-50 text-amber-900"
              : "border-green-300 bg-green-50 text-green-800"
        }`}
      >
        {notice.text}
      </p>
    ) : null;

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-gray-900">Onay bekleyen sayımlar ({pending.length})</h2>
          <button type="button" onClick={() => load()} className="text-sm text-blue-600 underline">
            Yenile
          </button>
        </div>

        {pending.length === 0 && <p className="text-sm text-gray-500">Onay bekleyen sayım yok.</p>}

        <ul className="space-y-3">
          {pending.map((c) => (
            <li key={c.id} className="space-y-2 rounded-xl border bg-white p-4">
              <p className="text-sm text-gray-500">
                #{c.id} · {c.product_code}
              </p>
              <p className="font-semibold">{c.product_name}</p>
              <p className="text-sm text-gray-600">{c.location_label}</p>
              <div className="grid grid-cols-3 gap-2 text-center text-sm">
                <div className="rounded-lg bg-gray-50 p-2">
                  <p className="text-gray-500">Sistem</p>
                  <p className="font-medium">{formatQty(c.system_qty, c.unit)}</p>
                </div>
                <div className="rounded-lg bg-gray-50 p-2">
                  <p className="text-gray-500">Sayılan</p>
                  <p className="font-medium">{formatQty(c.counted_qty, c.unit)}</p>
                </div>
                <div className={`rounded-lg p-2 ${c.diff === 0 ? "bg-green-50" : "bg-amber-50"}`}>
                  <p className="text-gray-500">Fark</p>
                  <p className="font-bold">{diffText(c.diff, c.unit)}</p>
                </div>
              </div>
              {c.note && <p className="text-sm text-gray-600">Not: {c.note}</p>}
              <p className="text-xs text-gray-500">
                {formatDate(c.counted_at)}
                {c.counter_name ? ` · Sayan: ${c.counter_name}` : ""}
              </p>

              {noticeBox(c)}

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => review(c, true)}
                  disabled={busyId !== null}
                  className="flex-1 rounded-xl bg-gray-900 py-3 font-semibold text-white disabled:opacity-50"
                >
                  {busyId === c.id ? "İşleniyor..." : "Onayla"}
                </button>
                <button
                  type="button"
                  onClick={() => review(c, false)}
                  disabled={busyId !== null}
                  className="flex-1 rounded-xl border border-red-300 py-3 font-medium text-red-700 disabled:opacity-50"
                >
                  Reddet
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold text-gray-900">Son karar verilen sayımlar</h2>
        {done.length === 0 ? (
          <p className="text-sm text-gray-500">Henüz yok.</p>
        ) : (
          <ul className="space-y-2">
            {done.map((c) => (
              <li key={c.id} className="space-y-1 rounded-xl border bg-white p-3 text-sm">
                <div className="flex justify-between gap-2">
                  <span className="font-medium">
                    #{c.id} · {c.product_name}
                  </span>
                  <span className="shrink-0 text-gray-600">{COUNT_STATUS_LABELS[c.status] ?? c.status}</span>
                </div>
                <p className="text-gray-600">
                  {c.location_label} · {diffText(c.diff, c.unit)}
                </p>
                {noticeBox(c)}
                <p className="text-xs text-gray-500">
                  {c.counter_name ? `Sayan: ${c.counter_name}` : ""}
                  {c.approver_name ? ` · Karar: ${c.approver_name}` : ""}
                  {c.approved_at ? ` · ${formatDate(c.approved_at)}` : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
