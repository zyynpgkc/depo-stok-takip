-- =====================================================================
-- Adım 6: Örnek veriyi SIFIRLA ve "Eczane & Kozmetik Dağıtım Deposu"
--         senaryosuna göre yeniden doldur.
-- DİKKAT: Depo, raf, ürün, stok, hareket, transfer ve sayım kayıtlarının
-- TAMAMINI siler. Kullanıcı hesapları ve şifreler SİLİNMEZ.
-- Demo öncesi veriyi temiz başlatmak için tekrar çalıştırılabilir.
-- =====================================================================

-- 1) Eski verileri temizle (numaralar 1'den başlasın)
truncate table
  public.stock_counts,
  public.stock_movements,
  public.transfers,
  public.stock,
  public.user_warehouses,
  public.locations,
  public.warehouses,
  public.products
restart identity;

-- 2) Kullanıcı adları ve roller (hesaplar Authentication > Users'ta zaten var)
update public.profiles p set full_name = 'Ayşe Yılmaz', role = 'sorumlu'
  from auth.users u where u.id = p.id and u.email = 'sorumlu@example.com';
update public.profiles p set full_name = 'Ali Demir', role = 'personel'
  from auth.users u where u.id = p.id and u.email = 'personel1@example.com';
update public.profiles p set full_name = 'Veli Kaya', role = 'personel'
  from auth.users u where u.id = p.id and u.email = 'personel2@example.com';

-- 3) Depolar
insert into public.warehouses (code, name) values
  ('ANK', 'Ankara Merkez Depo'),
  ('DNZ', 'Denizli Şube Depo'),
  ('IST', 'İstanbul Şube Depo'),
  ('IZM', 'İzmir Şube Depo');

-- 4) Raflar
--    A = Kişisel bakım & kozmetik, B = Hijyen & medikal sarf, C = Dökme hammadde (kg)
insert into public.locations (warehouse_id, code)
select w.id, x.code
from (values
  ('ANK', 'A-01'), ('ANK', 'A-02'), ('ANK', 'B-01'), ('ANK', 'B-02'), ('ANK', 'C-01'),
  ('DNZ', 'A-01'), ('DNZ', 'B-01'),
  ('IST', 'A-01'), ('IST', 'B-01'),
  ('IZM', 'A-01'), ('IZM', 'B-01')
) as x(wh, code)
join public.warehouses w on w.code = x.wh;

-- 5) Kim hangi depoda çalışır (sorumlu her yeri zaten görür)
insert into public.user_warehouses (user_id, warehouse_id)
select u.id, w.id
from (values
  ('personel1@example.com', 'ANK'),
  ('personel2@example.com', 'DNZ'),
  ('personel2@example.com', 'IST'),
  ('personel2@example.com', 'IZM')
) as x(email, wh)
join auth.users u on u.email = x.email
join public.warehouses w on w.code = x.wh;

-- 6) Ürünler
insert into public.products (code, name, unit, critical_level) values
  ('SMP-400',  'Şampuan 400 ml',                'adet', 100),
  ('SMP-BEBE', 'Bebek şampuanı 250 ml',         'adet', 60),
  ('KRM-NEM',  'Nemlendirici krem 50 ml',       'adet', 80),
  ('KRM-GNS',  'Güneş kremi SPF50 200 ml',      'adet', 50),
  ('SRM-VTC',  'Vitamin C serumu 30 ml',        'adet', 30),
  ('DUS-500',  'Duş jeli 500 ml',               'adet', 80),
  ('DEO-ROL',  'Roll-on deodorant 50 ml',       'adet', 60),
  ('DDK-KRY',  'Dudak koruyucu stick',          'adet', 50),
  ('DIS-MCN',  'Diş macunu 75 ml',              'adet', 100),
  ('DIS-FRC',  'Diş fırçası orta sertlik',      'adet', 120),
  ('DZF-500',  'El dezenfektanı 500 ml',        'adet', 50),
  ('BND-20',   'Yara bandı 20''li paket',       'adet', 100),
  ('TRM-DJT',  'Dijital ateş ölçer',            'adet', 15),
  ('VTM-D3',   'D vitamini damla 20 ml',        'adet', 40),
  ('ISL-100',  'Islak mendil 100''lü (24 paket)', 'koli', 10),
  ('MSK-CRP',  'Cerrahi maske 50''li (20 kutu)',  'koli', 8),
  ('ELD-NTR',  'Nitril eldiven 100''lü (10 kutu)', 'koli', 6),
  ('PMK-HDR',  'Hidrofil pamuk',                'kg',   10),
  ('GLS-DKM',  'Gliserin (dökme)',              'kg',   20),
  ('VZL-DKM',  'Vazelin (dökme)',               'kg',   15);

-- 7) Başlangıç stokları (bazıları bilerek kritik seviyenin altında / hiç yok)
insert into public.stock (product_id, location_id, quantity)
select p.id, l.id, x.qty
from (values
  ('SMP-400',  'ANK', 'A-01', 640), ('SMP-400',  'DNZ', 'A-01', 90),
  ('SMP-400',  'IST', 'A-01', 150), ('SMP-400',  'IZM', 'A-01', 80),
  ('SMP-BEBE', 'ANK', 'A-01', 210), ('SMP-BEBE', 'IST', 'A-01', 40),
  ('KRM-NEM',  'ANK', 'A-01', 300), ('KRM-NEM',  'IST', 'A-01', 60),
  ('KRM-NEM',  'IZM', 'A-01', 45),
  ('KRM-GNS',  'ANK', 'A-02', 180), ('KRM-GNS',  'IZM', 'A-01', 25),
  ('SRM-VTC',  'ANK', 'A-02', 14),  ('SRM-VTC',  'IST', 'A-01', 8),
  ('DUS-500',  'ANK', 'A-02', 260), ('DUS-500',  'DNZ', 'A-01', 70),
  ('DEO-ROL',  'ANK', 'A-02', 150),
  ('DIS-MCN',  'ANK', 'A-02', 480), ('DIS-MCN',  'DNZ', 'A-01', 60),
  ('DIS-FRC',  'ANK', 'A-02', 520),
  ('DZF-500',  'ANK', 'B-01', 220), ('DZF-500',  'IST', 'B-01', 35),
  ('BND-20',   'ANK', 'B-01', 400),
  ('TRM-DJT',  'ANK', 'B-02', 9),
  ('VTM-D3',   'ANK', 'B-02', 75),
  ('ISL-100',  'ANK', 'B-01', 24),  ('ISL-100',  'IZM', 'B-01', 6),
  ('MSK-CRP',  'ANK', 'B-02', 5),
  ('ELD-NTR',  'ANK', 'B-02', 12),  ('ELD-NTR',  'DNZ', 'B-01', 3),
  ('PMK-HDR',  'ANK', 'C-01', 32.5),
  ('GLS-DKM',  'ANK', 'C-01', 12),
  ('VZL-DKM',  'ANK', 'C-01', 40)
) as x(code, wh, raf, qty)
join public.products   p on p.code = x.code
join public.warehouses w on w.code = x.wh
join public.locations  l on l.warehouse_id = w.id and l.code = x.raf;
-- Not: DDK-KRY (dudak koruyucu) bilerek hiçbir rafta yok.

-- 8) Açılış stoklarını hareket geçmişine yaz (geçmiş ile stok tutarlı olsun)
insert into public.stock_movements
  (request_id, type, product_id, to_location_id, quantity, user_id, note, created_at)
select gen_random_uuid(), 'giris', s.product_id, s.location_id, s.quantity,
       u.id, 'Açılış stoğu', now() - interval '7 days'
from public.stock s
join auth.users u on u.email = 'sorumlu@example.com';

-- 9) KONTROL
select 'depo' as kayit, count(*)::text as deger from public.warehouses
union all select 'raf',           count(*)::text from public.locations
union all select 'ürün',          count(*)::text from public.products
union all select 'stok satırı',   count(*)::text from public.stock
union all select 'hareket',       count(*)::text from public.stock_movements
union all select 'depo yetkisi',  count(*)::text from public.user_warehouses
union all select 'kritik ürün',   count(*)::text from public.critical_stock
union all select 'sorumlu',       string_agg(full_name, ', ') from public.profiles where role = 'sorumlu';
