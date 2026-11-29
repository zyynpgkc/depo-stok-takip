// Transferlerle ilgili OKUMA işlemleri.
// (Gönder / teslim al / iptal işlemleri veritabanı fonksiyonlarıyla, rpc üzerinden yapılır.)

import { getSupabase } from "./supabase";
import type { Location } from "./data";
import { cachedRead } from "./offline";

type Row = Record<string, unknown>;
type Obj = Record<string, unknown> | null;

function one(value: unknown): Obj {
  if (Array.isArray(value)) return (value[0] as Obj) ?? null;
  return (value as Obj) ?? null;
}

function str(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}

export type TransferStatus = "yolda" | "teslim_alindi" | "iptal";

export type Transfer = {
  id: number;
  status: TransferStatus;
  quantity: number;
  created_at: string;
  received_at: string | null;
  product_code: string;
  product_name: string;
  unit: string;
  from_label: string;
  to_label: string;
  from_warehouse_id: number;
  to_warehouse_id: number;
  sender_name: string | null;
  receiver_name: string | null;
};

export const STATUS_LABELS: Record<TransferStatus, string> = {
  yolda: "Yolda",
  teslim_alindi: "Teslim alındı",
  iptal: "İptal edildi",
};

// Tüm aktif raflar (transfer hedefi olarak seçilebilir)
async function getAllLocationsOnline(): Promise<Location[]> {
  const { data, error } = await getSupabase()
    .from("locations")
    .select("id, code, warehouse_id, warehouses(code, name)")
    .eq("is_active", true)
    .order("warehouse_id")
    .order("code");
  if (error) throw error;

  return ((data ?? []) as unknown as Row[]).map((l) => {
    const w = one(l.warehouses);
    return {
      id: Number(l.id),
      code: str(l.code),
      warehouse_id: Number(l.warehouse_id),
      warehouse_code: str(w?.code),
      warehouse_name: str(w?.name),
    };
  });
}

// Kullanıcının görebildiği transferler (RLS: kaynak veya hedef deposunda yetkili olduğu transferler)
async function getTransfersOnline(limit: number): Promise<Transfer[]> {
  const { data, error } = await getSupabase()
    .from("transfers")
    .select(
      "id, status, quantity, created_at, received_at, " +
        "products(code, name, unit), " +
        "from_loc:locations!transfers_from_location_id_fkey(code, warehouse_id, warehouses(name)), " +
        "to_loc:locations!transfers_to_location_id_fkey(code, warehouse_id, warehouses(name)), " +
        "sender:profiles!transfers_created_by_fkey(full_name), " +
        "receiver:profiles!transfers_received_by_fkey(full_name)"
    )
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;

  return ((data ?? []) as unknown as Row[]).map((t) => {
    const p = one(t.products);
    const from = one(t.from_loc);
    const to = one(t.to_loc);
    const fromW = one(from?.warehouses);
    const toW = one(to?.warehouses);
    const sender = one(t.sender);
    const receiver = one(t.receiver);
    return {
      id: Number(t.id),
      status: str(t.status) as TransferStatus,
      quantity: Number(t.quantity),
      created_at: str(t.created_at),
      received_at: t.received_at ? str(t.received_at) : null,
      product_code: str(p?.code),
      product_name: str(p?.name),
      unit: str(p?.unit),
      from_label: `${str(fromW?.name)} / ${str(from?.code)}`,
      to_label: `${str(toW?.name)} / ${str(to?.code)}`,
      from_warehouse_id: Number(from?.warehouse_id),
      to_warehouse_id: Number(to?.warehouse_id),
      sender_name: sender?.full_name ? str(sender.full_name) : null,
      receiver_name: receiver?.full_name ? str(receiver.full_name) : null,
    };
  });
}

// Çevrimdışı destekli sürümler
export async function getAllLocations(): Promise<Location[]> {
  return cachedRead("locations:all", getAllLocationsOnline);
}

export async function getTransfers(limit = 30): Promise<Transfer[]> {
  return cachedRead(`transfers:${limit}`, () => getTransfersOnline(limit));
}
