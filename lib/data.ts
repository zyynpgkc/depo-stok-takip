// Veritabanından OKUMA işlemleri. (Stok değiştiren işlemler sadece rpc ile yapılır.)

import { getSupabase } from "./supabase";
import type { Profile } from "./useAuth";

export type Unit = "adet" | "koli" | "kg";

export type Product = {
  id: number;
  code: string;
  name: string;
  unit: Unit;
  critical_level: number;
};

export type Location = {
  id: number;
  code: string;
  warehouse_id: number;
  warehouse_code: string;
  warehouse_name: string;
};

export type StockRow = {
  location_id: number;
  quantity: number;
  location_code: string;
  warehouse_name: string;
};

export type Movement = {
  id: number;
  type: string;
  quantity: number;
  created_at: string;
  note: string | null;
  user_name: string | null;
  from_code: string | null;
  to_code: string | null;
};

type Row = Record<string, unknown>;

type Named = { code?: string; name?: string; full_name?: string } | null;

// İlişkili kayıt bazen nesne, bazen dizi olarak gelir; tek nesneye çevir
function one(value: unknown): Named {
  if (Array.isArray(value)) return (value[0] as Named) ?? null;
  return (value as Named) ?? null;
}

export async function searchProducts(term: string): Promise<Product[]> {
  const t = term.trim().replace(/[,()%*\\]/g, " ").trim();
  let query = getSupabase()
    .from("products")
    .select("id, code, name, unit, critical_level")
    .eq("is_active", true)
    .order("code")
    .limit(20);

  if (t) query = query.or(`code.ilike.%${t}%,name.ilike.%${t}%`);

  const { data, error } = await query;
  if (error) throw error;

  return ((data ?? []) as unknown as Row[]).map((p) => ({
    id: Number(p.id),
    code: String(p.code),
    name: String(p.name),
    unit: p.unit as Unit,
    critical_level: Number(p.critical_level),
  }));
}

// Kullanıcının işlem yapabileceği raflar (personel: kendi depoları, sorumlu: hepsi)
export async function getMyLocations(profile: Profile): Promise<Location[]> {
  const sb = getSupabase();
  let query = sb
    .from("locations")
    .select("id, code, warehouse_id, warehouses(code, name)")
    .eq("is_active", true)
    .order("warehouse_id")
    .order("code");

  if (profile.role !== "sorumlu") {
    const { data: rows, error: e1 } = await sb
      .from("user_warehouses")
      .select("warehouse_id")
      .eq("user_id", profile.id);
    if (e1) throw e1;
    const ids = ((rows ?? []) as unknown as Row[]).map((r) => Number(r.warehouse_id));
    if (ids.length === 0) return [];
    query = query.in("warehouse_id", ids);
  }

  const { data, error } = await query;
  if (error) throw error;

  return ((data ?? []) as unknown as Row[]).map((l) => {
    const w = one(l.warehouses);
    return {
      id: Number(l.id),
      code: String(l.code),
      warehouse_id: Number(l.warehouse_id),
      warehouse_code: w?.code ?? "",
      warehouse_name: w?.name ?? "",
    };
  });
}

export async function getStockForProduct(productId: number): Promise<StockRow[]> {
  const { data, error } = await getSupabase()
    .from("stock")
    .select("location_id, quantity, locations(code, warehouses(name))")
    .eq("product_id", productId);
  if (error) throw error;

  return ((data ?? []) as unknown as Row[])
    .map((s) => {
      const loc = s.locations as unknown;
      const l = one(loc) as ({ code?: string; warehouses?: unknown } | null);
      const w = one(l?.warehouses);
      return {
        location_id: Number(s.location_id),
        quantity: Number(s.quantity),
        location_code: l?.code ?? "",
        warehouse_name: w?.name ?? "",
      };
    })
    .sort((a, b) => (a.warehouse_name + a.location_code).localeCompare(b.warehouse_name + b.location_code));
}

export async function getRecentMovements(productId: number, limit = 10): Promise<Movement[]> {
  const { data, error } = await getSupabase()
    .from("stock_movements")
    .select(
      "id, type, quantity, created_at, note, profiles(full_name), " +
        "from_loc:locations!stock_movements_from_location_id_fkey(code), " +
        "to_loc:locations!stock_movements_to_location_id_fkey(code)"
    )
    .eq("product_id", productId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;

  return ((data ?? []) as unknown as Row[]).map((m) => ({
    id: Number(m.id),
    type: String(m.type),
    quantity: Number(m.quantity),
    created_at: String(m.created_at),
    note: m.note ? String(m.note) : null,
    user_name: one(m.profiles)?.full_name ?? null,
    from_code: one(m.from_loc)?.code ?? null,
    to_code: one(m.to_loc)?.code ?? null,
  }));
}

export const MOVEMENT_LABELS: Record<string, string> = {
  giris: "Giriş",
  cikis: "Çıkış",
  transfer_cikis: "Transfer gönderimi",
  transfer_giris: "Transfer teslimi",
  transfer_iptal: "Transfer iptali (kaynağa iade)",
  duzeltme: "Sayım düzeltmesi",
};
