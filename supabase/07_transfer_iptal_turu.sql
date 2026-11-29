-- =====================================================================
-- Adım 7: Transfer iptali için ayrı hareket türü
-- Sorun: İptal edilen transferin iadesi hareket geçmişinde "transfer_giris"
--        (Transfer teslimi) olarak görünüyordu; bu yanıltıcıydı.
-- Çözüm: Yeni tür "transfer_iptal" eklendi, transfer_cancel fonksiyonu bunu
--        kullanacak şekilde güncellendi, eski iptal kayıtları düzeltildi.
-- Tekrar çalıştırmak zararsızdır.
-- =====================================================================

-- 1) İzin verilen hareket türlerine "transfer_iptal" ekle
alter table public.stock_movements drop constraint if exists stock_movements_type_check;
alter table public.stock_movements add constraint stock_movements_type_check
  check (type in ('giris', 'cikis', 'transfer_cikis', 'transfer_giris', 'transfer_iptal', 'duzeltme'));

-- İade hedef rafa yazılır ve mutlaka bir transfere bağlıdır
alter table public.stock_movements drop constraint if exists stock_movements_transfer_iptal_check;
alter table public.stock_movements add constraint stock_movements_transfer_iptal_check
  check (type <> 'transfer_iptal' or (to_location_id is not null and transfer_id is not null));

-- 2) Daha önce yapılmış iptal kayıtlarını düzelt
update public.stock_movements m
   set type = 'transfer_iptal'
  from public.transfers t
 where m.transfer_id = t.id
   and t.status = 'iptal'
   and m.type = 'transfer_giris';

-- 3) transfer_cancel fonksiyonunu yeni türü kullanacak şekilde güncelle
create or replace function public.transfer_cancel(p_request_id uuid, p_transfer_id bigint, p_note text default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  t transfers%rowtype;
begin
  if not is_manager() then
    raise exception 'Transfer iptali için sorumlu yetkisi gerekiyor.';
  end if;
  if exists (select 1 from stock_movements where request_id = p_request_id) then
    return;
  end if;

  select * into t from transfers where id = p_transfer_id for update;
  if not found then
    raise exception 'Transfer bulunamadı.';
  end if;
  if t.status <> 'yolda' then
    raise exception 'Sadece "yolda" olan transfer iptal edilebilir. Şu anki durum: %', t.status;
  end if;

  insert into stock (product_id, location_id, quantity)
  values (t.product_id, t.from_location_id, t.quantity)
  on conflict (product_id, location_id)
  do update set quantity = stock.quantity + excluded.quantity, updated_at = now();

  update transfers set status = 'iptal' where id = t.id;

  insert into stock_movements (request_id, type, product_id, to_location_id, quantity, user_id, transfer_id, note)
  values (p_request_id, 'transfer_iptal', t.product_id, t.from_location_id, t.quantity, auth.uid(), t.id,
          coalesce(p_note, 'Transfer iptal: kaynağa iade'));
exception
  when unique_violation then
    raise exception 'Bu işlem zaten kaydedildi (çift gönderim engellendi).';
end;
$$;

-- Fonksiyon yeniden oluşturulduğu için yetkileri tekrar ayarla
revoke execute on function public.transfer_cancel(uuid, bigint, text) from public, anon;
grant  execute on function public.transfer_cancel(uuid, bigint, text) to authenticated;

-- 4) KONTROL: hareket türlerine göre kayıt sayısı
select type as hareket_turu, count(*) as adet
from public.stock_movements
group by type
order by type;
