# Proje Tarifi: Mobil Depo ve Stok Takip Sistemi (CENG409)

Bu dosya, projede çalışan AI asistanı ve ekip üyeleri içindir. Her görevden önce okuyun.

## Senaryo
**Eczane & Kozmetik Dağıtım Deposu.** Ankara'da merkez depo, Denizli, İstanbul ve İzmir'de şube depolar.
Ürünler: kişisel bakım/kozmetik, hijyen/medikal sarf ve dökme hammadde (kg).
Raf düzeni: **A** = kişisel bakım & kozmetik, **B** = hijyen & medikal sarf, **C** = dökme hammadde.

## Amaç
Bir deponun ürün giriş, çıkış, transfer, sayım ve stok sorgulama işlemlerinin
telefondan yapılabildiği bir web uygulaması. Arayüz dili **Türkçe**.

## Teknoloji
- Next.js (App Router), TypeScript, Tailwind CSS
- Supabase (PostgreSQL + Auth), istemci: `@supabase/supabase-js` ve `@supabase/ssr`
- Yayın: Vercel (GitHub `main` dalına push → otomatik deploy)

## Ortam değişkenleri (.env.local ve Vercel)
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

## GÜVENLİK KURALLARI (asla çiğneme)
- `service_role` / secret anahtar ASLA kullanılmaz, istenmez, koda yazılmaz.
- `.env*` dosyaları commit edilmez.
- Stok verisi **asla doğrudan** `insert/update/delete` ile değiştirilmez.
  Stok değiştiren her işlem aşağıdaki veritabanı fonksiyonlarıyla (`supabase.rpc`) yapılır.
- `supabase/` klasöründeki SQL dosyalarını ekibe sormadan değiştirme.
  Veritabanı değişikliği gerekirse önce açıkla ve onay iste.

## Roller
- `personel`: sadece yetkili olduğu depoda giriş, çıkış, transfer gönder/teslim al, sayım girer.
  Kendi hareket geçmişini görür.
- `sorumlu`: her şeyi görür; sayım onaylar/reddeder; transfer iptal eder; ürün ekler/düzenler.
- Rol `profiles.role` alanındadır. Arayüzde rolü gizlemek yetmez; asıl kontrol veritabanında (RLS + fonksiyonlar).

## Veri modeli (özet; ayrıntı: supabase/01_tablolar.sql)
- `profiles(id, full_name, role)`
- `warehouses(id, code, name, is_active)`
- `user_warehouses(user_id, warehouse_id)` – kim hangi depoda çalışır
- `locations(id, warehouse_id, code, is_active)` – raflar
- `products(id, code, name, unit['adet'|'koli'|'kg'], critical_level, is_active)`
- `stock(product_id, location_id, quantity)` – anlık stok
- `stock_movements(id, request_id, type, product_id, from_location_id, to_location_id, quantity, user_id, transfer_id, note, created_at)`
  - type: `giris` | `cikis` | `transfer_cikis` | `transfer_giris` | `transfer_iptal` | `duzeltme`
- `transfers(id, product_id, from_location_id, to_location_id, quantity, status['yolda'|'teslim_alindi'|'iptal'], created_by, received_by, ...)`
- `stock_counts(id, product_id, location_id, system_qty, counted_qty, status['bekliyor'|'onaylandi'|'reddedildi'], counted_by, approved_by, ...)`
- Görünüm: `critical_stock(id, code, name, unit, critical_level, total_quantity)`

## Veritabanı fonksiyonları (supabase.rpc ile çağrılır)
| Fonksiyon | Parametreler | Döndürür |
|---|---|---|
| `stock_in` | p_request_id, p_product_id, p_location_id, p_quantity, p_note? | yeni stok miktarı |
| `stock_out` | p_request_id, p_product_id, p_location_id, p_quantity, p_note? | yeni stok miktarı |
| `transfer_send` | p_request_id, p_product_id, p_from_location_id, p_to_location_id, p_quantity, p_note? | transfer id |
| `transfer_receive` | p_request_id, p_transfer_id | hedefteki yeni stok |
| `transfer_cancel` | p_request_id, p_transfer_id, p_note? (sadece sorumlu) | – |
| `count_submit` | p_product_id, p_location_id, p_counted_qty, p_note? | sayım id |
| `count_review` | p_request_id, p_count_id, p_approve (sadece sorumlu) | mesaj |

Fonksiyonlar hata durumunda **Türkçe** mesajla hata fırlatır (örn. "Yetersiz stok. Bu rafta mevcut: 5 adet.").
Arayüz bu mesajı (`error.message`) kullanıcıya olduğu gibi gösterir.

## Form kuralları (kötü durum senaryoları için önemli)
- Her işlem formu **açıldığında** `crypto.randomUUID()` ile bir `request_id` üretilir ve
  gönderimde o kullanılır. Başarılı işlemden sonra yeni form için yeni id üretilir.
  (Çift gönderim ve internet kesilip tekrar deneme durumunda kayıt iki kez oluşmaz.)
- Gönder butonu istek sürerken **devre dışı** olur ve "Kaydediliyor..." yazar.
- Hata: kırmızı kutuda mesaj + "Tekrar dene" (aynı request_id ile).
- Başarı: yeşil kutuda "Önce X → Sonra Y birim" gibi net bilgi.
- Miktar alanı sayısal klavye açar (`inputMode="decimal"`), yanında ürünün birimi yazar.
- Ağ hatası (fetch başarısız) için ayrı mesaj: "Bağlantı sorunu. İşlem kaydedilmemiş olabilir, tekrar deneyin."

## Arayüz ilkeleri
- Mobil öncelikli: büyük butonlar (en az 48px yükseklik), tek sütun, tek elle kullanım.
- Her ekranda üstte kullanıcı adı + rol + çıkış.
- Ürün her zaman kod + ad + birim ile gösterilir.
- Basit ve sade; gereksiz animasyon yok.

## Test kullanıcıları (şifreler README'de, burada yok)
- `sorumlu@example.com` – Ayşe Yılmaz, sorumlu, tüm depolar
- `personel1@example.com` – Ali Demir, personel, Ankara Merkez Depo (ANK)
- `personel2@example.com` – Veli Kaya, personel, Denizli (DNZ), İstanbul (IST), İzmir (IZM) şubeleri

Örnek veriyi sıfırlamak için: `supabase/06_veri_sifirla.sql`

## Çalışma şekli
- Küçük adımlarla ilerle; her adımdan sonra ne değiştiğini kısa ve Türkçe açıkla.
- Yeni paket eklersen nedenini söyle.
- Commit/push yapmadan önce ekibe sor.
