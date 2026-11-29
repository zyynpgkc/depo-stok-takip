-- =====================================================================
-- Adım 5: Uygulamanın (giriş yapmış kullanıcının) tablolara erişim izinleri
-- En az yetki ilkesi:
--   * Giriş yapmış kullanıcı (authenticated) tabloları sadece OKUYABİLİR.
--     Hangi satırları göreceğine RLS kuralları (Adım 2) karar verir.
--   * Stok, hareket, transfer ve sayım tablolarına doğrudan YAZMA izni YOK.
--     Bunlar sadece Adım 3'teki fonksiyonlarla değişir.
--   * Ürün ekleme/güncelleme izni var, ama RLS sadece sorumluya izin verir.
--   * Giriş yapmamış ziyaretçi (anon) hiçbir tabloya erişemez.
-- Bu dosyayı tekrar çalıştırmak zararsızdır.
-- =====================================================================

grant usage on schema public to authenticated;

grant select on
  public.profiles,
  public.warehouses,
  public.user_warehouses,
  public.locations,
  public.products,
  public.stock,
  public.stock_movements,
  public.transfers,
  public.stock_counts,
  public.critical_stock
to authenticated;

grant insert, update on public.products to authenticated;

revoke all on
  public.profiles,
  public.warehouses,
  public.user_warehouses,
  public.locations,
  public.products,
  public.stock,
  public.stock_movements,
  public.transfers,
  public.stock_counts,
  public.critical_stock
from anon;

-- Doğrudan yazmayı kesinleştir (Supabase varsayılan olarak vermiş olabilir)
revoke insert, update, delete on
  public.profiles,
  public.warehouses,
  public.user_warehouses,
  public.locations,
  public.stock,
  public.stock_movements,
  public.transfers,
  public.stock_counts,
  public.critical_stock
from authenticated;

revoke delete on public.products from authenticated;

-- Uygulamanın hiç ihtiyacı olmayan izinleri kaldır (TRUNCATE = tabloyu tamamen boşaltma)
revoke truncate, references, trigger on all tables in schema public from authenticated, anon;

-- KONTROL: giriş yapmış kullanıcının tablo izinleri
select table_name as tablo, string_agg(privilege_type, ', ' order by privilege_type) as izinler
from information_schema.role_table_grants
where grantee = 'authenticated' and table_schema = 'public'
group by table_name
order by table_name;
