"use client";

// Bekleyen ve son transferler listesi.
//  - "Teslim al": hedef deposunda yetkili olan personel veya sorumlu
//  - "İptal et": sadece sorumlu (stok kaynak rafa geri döner)
// Kötü durum: Transfer gönderildi ama teslim alınmadı -> "Yolda" olarak kalır ve burada görünür.

import { useCallback, useEffect, useRef, useState } from "react";
import { submitOrQueue } from "../lib/offline";
import { getMyLocations } from "../lib/data";
import { getTransfers, STATUS_LABELS, type Transfer } from "../lib/transfers";
import { formatDate, formatQty, friendlyError, newRequestId } from "../lib/helpers";
import type { Profile } from "../lib/useAuth";

type Notice = { id: number; kind: "error" | "success" | "queued"; text: string };

const STATUS_STYLES: Record<string, string> = {
  yolda: "bg-amber-100 text-amber-800",
  teslim_alindi: "bg-green-100 text-green-800",
  iptal: "bg-gray-200 text-gray-700",
};

export default function TransferList({ profile, refreshKey }: { profile: Profile; refreshKey: number }) {
  const [transfers, setTransfers] = useState<Transfer[]>([]);
  const [myWarehouseIds, setMyWarehouseIds] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<number | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  // Her transfer işlemi için ayrı istek kimliği (tekrar denemede aynı kalır)
  const requestIds = useRef<Record<string, string>>({});

  const isManager = profile.role === "sorumlu";

  const load = useCallback(async () => {
    try {
      const [list, mine] = await Promise.all([getTransfers(), getMyLocations(profile)]);
      setTransfers(list);
      setMyWarehouseIds(Array.from(new Set(mine.map((l) => l.warehouse_id))));
      setLoadError(null);
    } catch (e) {
      setLoadError(friendlyError(e));
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  function requestIdFor(action: string, transferId: number): string {
    const key = `${action}-${transferId}`;
    if (!requestIds.current[key]) requestIds.current[key] = newRequestId();
    return requestIds.current[key];
  }

  async function runAction(action: "receive" | "cancel", t: Transfer) {
    setBusyId(t.id);
    setNotice(null);
    try {
      const requestId = requestIdFor(action, t.id);
      const result =
        action === "receive"
          ? await submitOrQueue(
              requestId,
              "transfer_receive",
              { p_request_id: requestId, p_transfer_id: t.id },
              `Transfer #${t.id} teslim al: ${formatQty(t.quantity, t.unit)} ${t.product_name} → ${t.to_label}`
            )
          : await submitOrQueue(
              requestId,
              "transfer_cancel",
              { p_request_id: requestId, p_transfer_id: t.id, p_note: null },
              `Transfer #${t.id} iptal: ${formatQty(t.quantity, t.unit)} ${t.product_name} → ${t.from_label} rafına iade`
            );

      delete requestIds.current[`${action}-${t.id}`];

      if (result.queued) {
        setNotice({
          id: t.id,
          kind: "queued",
          text: result.reason === "timeout"
              ? "Sunucu geç yanıt verdi: işlem sıraya alındı, otomatik tekrar denenecek."
              : "Çevrimdışı: işlem sıraya alındı. İnternet gelince otomatik gönderilecek.",
        });
        setConfirmCancelId(null);
        return;
      }

      setNotice({
        id: t.id,
        kind: "success",
        text:
          action === "receive"
            ? `Transfer #${t.id} teslim alındı. ${formatQty(t.quantity, t.unit)} ${t.to_label} rafına eklendi.`
            : `Transfer #${t.id} iptal edildi. ${formatQty(t.quantity, t.unit)} ${t.from_label} rafına geri döndü.`,
      });
      setConfirmCancelId(null);
      await load();
    } catch (e) {
      setNotice({ id: t.id, kind: "error", text: friendlyError(e) });
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <p className="text-gray-500">Transferler yükleniyor...</p>;

  if (loadError) {
    return <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700">{loadError}</p>;
  }

  const pending = transfers.filter((t) => t.status === "yolda");
  const finished = transfers.filter((t) => t.status !== "yolda").slice(0, 10);

  const canReceive = (t: Transfer) => isManager || myWarehouseIds.includes(t.to_warehouse_id);

  function renderCard(t: Transfer, actions: boolean) {
    return (
      <li key={t.id} className="space-y-2 rounded-xl border bg-white p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm text-gray-500">
              #{t.id} · {t.product_code}
            </p>
            <p className="font-semibold text-gray-900">{t.product_name}</p>
          </div>
          <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${STATUS_STYLES[t.status] ?? ""}`}>
            {STATUS_LABELS[t.status] ?? t.status}
          </span>
        </div>

        <p className="text-lg font-bold">{formatQty(t.quantity, t.unit)}</p>
        <p className="text-sm">
          <span className="text-gray-500">Nereden:</span> {t.from_label}
        </p>
        <p className="text-sm">
          <span className="text-gray-500">Nereye:</span> {t.to_label}
        </p>
        <p className="text-xs text-gray-500">
          Gönderim: {formatDate(t.created_at)}
          {t.sender_name ? ` · ${t.sender_name}` : ""}
          {t.received_at ? ` · Teslim: ${formatDate(t.received_at)}` : ""}
          {t.receiver_name ? ` · ${t.receiver_name}` : ""}
        </p>

        {notice && notice.id === t.id && (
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
        )}

        {actions && (
          <div className="space-y-2 pt-1">
            {canReceive(t) ? (
              <button
                type="button"
                onClick={() => runAction("receive", t)}
                disabled={busyId !== null}
                className="w-full rounded-xl bg-gray-900 py-3 font-semibold text-white disabled:opacity-50"
              >
                {busyId === t.id ? "İşleniyor..." : "Teslim al"}
              </button>
            ) : (
              <p className="text-sm text-gray-500">Hedef depoda teslim bekleniyor.</p>
            )}

            {isManager &&
              (confirmCancelId === t.id ? (
                <div className="space-y-2 rounded-lg border border-red-300 bg-red-50 p-3">
                  <p className="text-sm text-red-700">
                    İptal edilirse ürün kaynak rafa geri döner. Emin misiniz?
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => runAction("cancel", t)}
                      disabled={busyId !== null}
                      className="flex-1 rounded-lg bg-red-600 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      Evet, iptal et
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmCancelId(null)}
                      className="flex-1 rounded-lg border bg-white py-2 text-sm"
                    >
                      Vazgeç
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmCancelId(t.id)}
                  disabled={busyId !== null}
                  className="w-full rounded-xl border border-red-300 py-3 text-sm font-medium text-red-700 disabled:opacity-50"
                >
                  İptal et
                </button>
              ))}
          </div>
        )}
      </li>
    );
  }

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-semibold text-gray-900">Yolda olan transferler ({pending.length})</h2>
          <button type="button" onClick={() => load()} className="text-sm text-blue-600 underline">
            Yenile
          </button>
        </div>
        {pending.length === 0 ? (
          <p className="text-sm text-gray-500">Bekleyen transfer yok.</p>
        ) : (
          <ul className="space-y-3">
            {pending.map((t) => (
              renderCard(t, true)
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="font-semibold text-gray-900">Son tamamlanan / iptal edilen</h2>
        {finished.length === 0 ? (
          <p className="text-sm text-gray-500">Henüz kayıt yok.</p>
        ) : (
          <ul className="space-y-3">
            {finished.map((t) => (
              renderCard(t, false)
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
