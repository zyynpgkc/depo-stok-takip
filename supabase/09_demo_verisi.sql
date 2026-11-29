-- =====================================================================
-- Adım 9: DEMO VERİSİ
-- ÖNCE 06_veri_sifirla.sql çalıştırılmalı (temiz başlangıç).
-- Bu dosya, gerçek veritabanı fonksiyonlarını kullanıcılar adına çağırarak
-- demo için gerçekçi bir durum oluşturur:
--   * birkaç stok giriş/çıkış hareketi
--   * teslim alınmış bir transfer
--   * YOLDA bekleyen bir transfer (Yönetim > Özet ve Transfer > Bekleyenler dolu görünsün)
--   * ONAY BEKLEYEN bir sayım (Yönetim > Sayımlar dolu görünsün)
-- =====================================================================

do $$
declare
  v_ali   uuid := (select id from auth.users where email = 'personel1@example.com');
  v_veli  uuid := (select id from auth.users where email = 'personel2@example.com');
  v_tid   bigint;

begin
  if v_ali is null or v_veli is null then
    raise exception 'Test kullanıcıları bulunamadı. Authentication > Users bölümünü kontrol edin.';
  end if;

  -- ---------- Ali Demir (Ankara Merkez) ----------
  perform set_config('request.jwt.claim.sub', v_ali::text, true);

  perform public.stock_in(gen_random_uuid(),
    (select id from products where code = 'DZF-500'),
    (select l.id from locations l join warehouses w on w.id = l.warehouse_id where w.code = 'ANK' and l.code = 'B-01'),
    120, 'Tedarikçi teslimatı - İrsaliye 4471');

  perform public.stock_out(gen_random_uuid(),
    (select id from products where code = 'SMP-400'),
    (select l.id from locations l join warehouses w on w.id = l.warehouse_id where w.code = 'ANK' and l.code = 'A-01'),
    40, 'Eczane siparişi #1024');

  -- Teslim alınacak transfer: Ankara -> Denizli (diş macunu)
  v_tid := public.transfer_send(gen_random_uuid(),
    (select id from products where code = 'DIS-MCN'),
    (select l.id from locations l join warehouses w on w.id = l.warehouse_id where w.code = 'ANK' and l.code = 'A-02'),
    (select l.id from locations l join warehouses w on w.id = l.warehouse_id where w.code = 'DNZ' and l.code = 'A-01'),
    20, 'Şube talebi');

  -- YOLDA kalacak transfer: Ankara -> İzmir (güneş kremi)
  perform public.transfer_send(gen_random_uuid(),
    (select id from products where code = 'KRM-GNS'),
    (select l.id from locations l join warehouses w on w.id = l.warehouse_id where w.code = 'ANK' and l.code = 'A-02'),
    (select l.id from locations l join warehouses w on w.id = l.warehouse_id where w.code = 'IZM' and l.code = 'A-01'),
    50, 'Yaz sezonu takviyesi');

  -- ONAY BEKLEYEN sayım: Vitamin C serumu (sistem 14, sayılan 12)
  perform public.count_submit(
    (select id from products where code = 'SRM-VTC'),
    (select l.id from locations l join warehouses w on w.id = l.warehouse_id where w.code = 'ANK' and l.code = 'A-02'),
    12, '2 kutu hasarlı bulundu');

  -- ---------- Veli Kaya (şubeler) ----------
  perform set_config('request.jwt.claim.sub', v_veli::text, true);

  perform public.transfer_receive(gen_random_uuid(), v_tid);

  perform public.stock_out(gen_random_uuid(),
    (select id from products where code = 'KRM-NEM'),
    (select l.id from locations l join warehouses w on w.id = l.warehouse_id where w.code = 'IST' and l.code = 'A-01'),
    10, 'Kadıköy şubesi siparişi');

  perform set_config('request.jwt.claim.sub', '', true);
end;
$$;

-- KONTROL
select 'hareket'                 as kayit, count(*)::text as deger from public.stock_movements
union all select 'yolda transfer',      count(*)::text from public.transfers where status = 'yolda'
union all select 'teslim alınan',       count(*)::text from public.transfers where status = 'teslim_alindi'
union all select 'onay bekleyen sayım', count(*)::text from public.stock_counts where status = 'bekliyor'
union all select 'kritik ürün',         count(*)::text from public.critical_stock;
