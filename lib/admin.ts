// Sayım ve yönetim ekranları için OKUMA işlemleri.
// (Sayım gönderme ve onay/red işlemleri veritabanı fonksiyonlarıyla, rpc üzerinden yapılır.)

import { getSupabase } from "./supabase";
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

function locLabel(loc: Obj): string {
  if (!loc) return "";
  const w = one(loc.warehouses);
  return `${str(w?.name)} / ${str(loc.code)}`;
}

// ---------- Kritik stok ----------

export type CriticalItem = {
  id: number;
  code: string;
  name: string;
  unit: string;
  critical_level: number;
  total_quantity: number;
};

async function getCriticalStockOnline(): Promise<CriticalItem[]> {
  const { data, error } = await getSupabase()
    .from("critical_stock")
    .select("id, code, name, unit, critical_level, total_quantity")
    .order("code");
  if (error) throw error;
  return ((data ?? []) as unknown as Row[]).map((r) => ({
    id: Number(r.id),
    code: str(r.code),
    name: str(r.name),
    unit: str(r.unit),
    critical_level: Number(r.critical_level),
    total_quantity: Number(r.total_quantity),
  }));
}

async function getPendingTransferCountOnline(): Promise<number> {
  const { count, error } = await getSupabase()
    .from("transfers")
    .select("id", { count: "exact", head: true })
    .eq("status", "yolda");
  if (error) throw error;
  return count ?? 0;
}

// ---------- Sayımlar ----------

export type CountStatus = "bekliyor" | "onaylandi" | "reddedildi";

export type StockCount = {
  id: number;
  status: CountStatus;
  system_qty: number;
  counted_qty: number;
  diff: number;
  note: string | null;
  counted_at: string;
  approved_at: string | null;
  product_code: string;
  product_name: string;
  unit: string;
  location_label: string;
  counter_name: string | null;
  approver_name: string | null;
};

export const COUNT_STATUS_LABELS: Record<CountStatus, string> = {
  bekliyor: "Onay bekliyor",
  onaylandi: "Onaylandı",
  reddedildi: "Reddedildi",
};

// RLS: personel sadece kendi sayımlarını, sorumlu hepsini görür
async function getCountsOnline(limit: number): Promise<StockCount[]> {
  const { data, error } = await getSupabase()
    .from("stock_counts")
    .select(
      "id, status, system_qty, counted_qty, note, counted_at, approved_at, " +
        "products(code, name, unit), " +
        "locations(code, warehouses(name)), " +
        "counter:profiles!stock_counts_counted_by_fkey(full_name), " +
        "approver:profiles!stock_counts_approved_by_fkey(full_name)"
    )
    .order("counted_at", { ascending: false })
    .limit(limit);
  if (error) throw error;

  return ((data ?? []) as unknown as Row[]).map((c) => {
    const p = one(c.products);
    const counter = one(c.counter);
    const approver = one(c.approver);
    const system = Number(c.system_qty);
    const counted = Number(c.counted_qty);
    return {
      id: Number(c.id),
      status: str(c.status) as CountStatus,
      system_qty: system,
      counted_qty: counted,
      diff: counted - system,
      note: c.note ? str(c.note) : null,
      counted_at: str(c.counted_at),
      approved_at: c.approved_at ? str(c.approved_at) : null,
      product_code: str(p?.code),
      product_name: str(p?.name),
      unit: str(p?.unit),
      location_label: locLabel(one(c.locations)),
      counter_name: counter?.full_name ? str(counter.full_name) : null,
      approver_name: approver?.full_name ? str(approver.full_name) : null,
    };
  });
}

// ---------- Kullanıcılar ve hareket geçmişi (sorumlu) ----------

export type UserOption = { id: string; full_name: string; role: string };

async function getUsersOnline(): Promise<UserOption[]> {
  const { data, error } = await getSupabase()
    .from("profiles")
    .select("id, full_name, role")
    .order("full_name");
  if (error) throw error;
  return ((data ?? []) as unknown as Row[]).map((u) => ({
    id: str(u.id),
    full_name: str(u.full_name),
    role: str(u.role),
  }));
}

export type MovementRow = {
  id: number;
  type: string;
  quantity: number;
  created_at: string;
  note: string | null;
  product_code: string;
  product_name: string;
  unit: string;
  user_name: string | null;
  from_label: string | null;
  to_label: string | null;
};

async function getMovementsOnline(filters: { userId?: string; type?: string }, limit: number): Promise<MovementRow[]> {
  let query = getSupabase()
    .from("stock_movements")
    .select(
      "id, type, quantity, created_at, note, " +
        "products(code, name, unit), profiles(full_name), " +
        "from_loc:locations!stock_movements_from_location_id_fkey(code, warehouses(name)), " +
        "to_loc:locations!stock_movements_to_location_id_fkey(code, warehouses(name))"
    )
    .order("created_at", { ascending: false })
    .limit(limit);

  if (filters.userId) query = query.eq("user_id", filters.userId);
  if (filters.type) query = query.eq("type", filters.type);

  const { data, error } = await query;
  if (error) throw error;

  return ((data ?? []) as unknown as Row[]).map((m) => {
    const p = one(m.products);
    const u = one(m.profiles);
    const from = one(m.from_loc);
    const to = one(m.to_loc);
    return {
      id: Number(m.id),
      type: str(m.type),
      quantity: Number(m.quantity),
      created_at: str(m.created_at),
      note: m.note ? str(m.note) : null,
      product_code: str(p?.code),
      product_name: str(p?.name),
      unit: str(p?.unit),
      user_name: u?.full_name ? str(u.full_name) : null,
      from_label: from ? locLabel(from) : null,
      to_label: to ? locLabel(to) : null,
    };
  });
}

// ---------- Çevrimdışı destekli sürümler ----------

export async function getCriticalStock(): Promise<CriticalItem[]> {
  return cachedRead("admin:critical", getCriticalStockOnline);
}

export async function getPendingTransferCount(): Promise<number> {
  return cachedRead("admin:pending-transfers", getPendingTransferCountOnline);
}

export async function getCounts(limit = 30): Promise<StockCount[]> {
  return cachedRead(`counts:${limit}`, () => getCountsOnline(limit));
}

export async function getUsers(): Promise<UserOption[]> {
  return cachedRead("admin:users", getUsersOnline);
}

export async function getMovements(filters: { userId?: string; type?: string }, limit = 50): Promise<MovementRow[]> {
  return cachedRead(`admin:movements:${filters.userId ?? ""}:${filters.type ?? ""}:${limit}`, () =>
    getMovementsOnline(filters, limit)
  );
}
