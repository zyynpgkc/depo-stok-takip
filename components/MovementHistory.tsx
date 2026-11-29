"use client";

// Yönetim > Hareketler: tüm stok hareketleri, kullanıcıya ve işlem türüne göre filtrelenebilir.
// ("Kullanıcı bazlı işlem geçmişi" gereksinimi)

import { useEffect, useState } from "react";
import { getMovements, getUsers, type MovementRow, type UserOption } from "../lib/admin";
import { MOVEMENT_LABELS } from "../lib/data";
import { formatDate, formatQty, friendlyError } from "../lib/helpers";

export default function MovementHistory() {
  const [users, setUsers] = useState<UserOption[]>([]);
  const [userId, setUserId] = useState("");
  const [type, setType] = useState("");
  const [rows, setRows] = useState<MovementRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getUsers()
      .then(setUsers)
      .catch(() => setUsers([]));
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getMovements({ userId: userId || undefined, type: type || undefined })
      .then((list) => {
        if (active) {
          setRows(list);
          setError(null);
        }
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
  }, [userId, type]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-2">
        <select
          value={userId}
          onChange={(e) => setUserId(e.target.value)}
          className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-base"
        >
          <option value="">Tüm kullanıcılar</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.full_name} ({u.role === "sorumlu" ? "Sorumlu" : "Personel"})
            </option>
          ))}
        </select>
        <select
          value={type}
          onChange={(e) => setType(e.target.value)}
          className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-base"
        >
          <option value="">Tüm işlem türleri</option>
          {Object.entries(MOVEMENT_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {loading && <p className="text-gray-500">Yükleniyor...</p>}
      {error && <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {!loading && !error && (
        <>
          <p className="text-sm text-gray-500">Son {rows.length} hareket gösteriliyor.</p>
          {rows.length === 0 ? (
            <p className="text-sm text-gray-500">Bu filtreye uyan hareket yok.</p>
          ) : (
            <ul className="divide-y rounded-lg border bg-white text-sm">
              {rows.map((m) => (
                <li key={m.id} className="space-y-1 px-4 py-3">
                  <div className="flex justify-between gap-2">
                    <span className="font-medium">{MOVEMENT_LABELS[m.type] ?? m.type}</span>
                    <span className="shrink-0">{formatQty(m.quantity, m.unit)}</span>
                  </div>
                  <p>
                    {m.product_code} · {m.product_name}
                  </p>
                  <p className="text-gray-600">
                    {m.from_label ? `Çıkan raf: ${m.from_label}` : ""}
                    {m.to_label ? `Giren raf: ${m.to_label}` : ""}
                  </p>
                  <div className="flex justify-between gap-2 text-xs text-gray-500">
                    <span>{m.user_name ?? ""}</span>
                    <span>{formatDate(m.created_at)}</span>
                  </div>
                  {m.note && <p className="text-xs text-gray-500">Not: {m.note}</p>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
