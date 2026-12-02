-- =====================================================================
-- Adım 8: Aynı ürün + raf için birden fazla "onay bekleyen" sayımı engelle
-- Sorun: Aynı raf için iki sayım gönderilebiliyordu. Sorumlu ikisini de
--        onaylarsa stok iki kez düzeltilip yanlış değere düşüyordu.
-- Çözüm: Bir ürün-raf için aynı anda tek bekleyen sayım olabilir (benzersiz
--        kısmi indeks). Mevcut mükerrer bekleyen sayımlar otomatik reddedilir.
-- Tekrar çalıştırmak zararsızdır.
-- =====================================================================

-- 1) Mevcut mükerrer bekleyen sayımları temizle (her ürün-raf için en eskisi kalır)
update public.stock_counts c
   set status = 'reddedildi',
       approved_at = now(),
       note = coalesce(c.note || ' · ', '') || 'Otomatik red: aynı raf için mükerrer sayım'
 where c.status = 'bekliyor'
   and exists (
     select 1 from public.stock_counts d
      where d.status = 'bekliyor'
        and d.product_id = c.product_id
        and d.location_id = c.location_id
        and d.id < c.id
   );

-- 2) Kural: bir ürün-raf için aynı anda en fazla bir bekleyen sayım
create unique index if not exists stock_counts_one_pending
  on public.stock_counts (product_id, location_id)
  where status = 'bekliyor';

-- 3) count_submit: kural ihlalinde anlaşılır Türkçe mesaj ver
create or replace function public.count_submit(
  p_product_id bigint, p_location_id bigint, p_counted_qty numeric, p_note text default null)
returns bigint
language plpgsql security definer set search_path = public
as $$
declare
  v_system numeric;
  v_id     bigint;
begin
  if auth.uid() is null then
    raise exception 'Oturum açmanız gerekiyor.';
  end if;
  if p_counted_qty is null or p_counted_qty < 0 then
    raise exception 'Sayılan miktar negatif olamaz.';
  end if;
  if not exists (select 1 from products where id = p_product_id and is_active) then
    raise exception 'Ürün bulunamadı veya pasif durumda.';
  end if;
  if not has_location_access(p_location_id) then
    raise exception 'Bu depoda işlem yapma yetkiniz yok.';
  end if;

  select quantity into v_system from stock
   where product_id = p_product_id and location_id = p_location_id;

  insert into stock_counts (product_id, location_id, system_qty, counted_qty, note, counted_by)
  values (p_product_id, p_location_id, coalesce(v_system, 0), p_counted_qty, p_note, auth.uid())
  returning id into v_id;

  return v_id;
exception
  when unique_violation then
    raise exception 'Bu ürün ve raf için zaten onay bekleyen bir sayım var. Önce sorumlunun karar vermesi gerekiyor.';
end;
$$;

revoke execute on function public.count_submit(bigint, bigint, numeric, text) from public, anon;
grant  execute on function public.count_submit(bigint, bigint, numeric, text) to authenticated;

-- 4) KONTROL: sayımların durumu
select id, status as durum, system_qty as sistem, counted_qty as sayilan, note as aciklama
from public.stock_counts
order by id;
