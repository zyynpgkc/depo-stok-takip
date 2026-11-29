# Mobil Depo ve Stok Takip Sistemi

**CENG 409 – Sistem Analizi ve Tasarımı · 2026-2027 Dönem Projesi**
Pamukkale Üniversitesi, Endüstri Mühendisliği Bölümü

Bir **eczane ve kozmetik dağıtım firmasının** depolarında ürün giriş, çıkış, transfer, sayım ve stok
sorgulama işlemlerinin telefondan yapılabildiği web uygulaması.

---

## 🔗 Canlı sistem

**https://depo-stok-takip-gamma.vercel.app**

Telefon veya bilgisayar tarayıcısından açılabilir. Kurulum gerekmez.

## 👤 Test hesapları

| Rol | E-posta | Şifre | Yetkili depolar |
|---|---|---|---|
| Depo Sorumlusu | `sorumlu@example.com` | `12335.z` | Tüm depolar + Yönetim ekranı |
| Personel | `personel1@example.com` | `12335.zz` | Ankara Merkez Depo |
| Personel | `personel2@example.com` | `12335.zzz` | Denizli, İstanbul, İzmir şube depoları |

> Hesaplar ve tüm veriler **sentetik (örnek) veridir**. Gerçek işletme veya kişisel veri kullanılmamıştır.

---
## Senaryo

| Depo | Raflar |
|---|---|
| Ankara Merkez Depo (ANK) | A-01, A-02, B-01, B-02, C-01 |
| Denizli Şube Depo (DNZ) | A-01, B-01 |
| İstanbul Şube Depo (IST) | A-01, B-01 |
| İzmir Şube Depo (IZM) | A-01, B-01 |

Raf düzeni: **A** = kişisel bakım ve kozmetik, **B** = hijyen ve medikal sarf, **C** = dökme hammadde (kg).
20 ürün; birimler **adet**, **koli** ve **kg**.

## Özellikler

| Ekran | Personel | Sorumlu |
|---|:-:|:-:|
| Giriş (e-posta / şifre) | ✅ | ✅ |
| Ürün arama (kod veya ad) ve stok sorgulama | ✅ | ✅ |
| Stok giriş / stok çıkış | ✅ (kendi depoları) | ✅ |
| Transfer gönder / teslim al | ✅ (kendi depoları) | ✅ |
| Transfer iptal | – | ✅ |
| Sayım girişi | ✅ | ✅ |
| Sayım onayı / reddi (stok düzeltme) | – | ✅ |
| Yönetim: kritik stok, bekleyen transferler, tüm hareketler (kullanıcı/tür filtresi) | – | ✅ |

## Ele alınan kötü / alternatif durumlar (canlı sistemde gösterilebilir)

| Durum | Sistem davranışı |
|---|---|
| Ürün kodu/adı bulunamadı | "Ürün bulunamadı" uyarısı |
| Çıkış miktarı mevcut stoktan büyük | İşlem reddedilir: "Yetersiz stok. Bu rafta mevcut: X" |
| Yanlış birim (adet/koli ürüne ondalık miktar) | İşlem reddedilir |
| Aynı işlem iki kez gönderildi | Buton kilitlenir + her işlemin benzersiz `request_id`'si sayesinde ikinci kayıt oluşmaz |
| İnternet bağlantısı kesildi | "Bağlantı sorunu" + "Tekrar dene"; aynı `request_id` ile tekrar denendiği için çift kayıt olmaz |
| İki kullanıcı aynı anda son stoktan çıkış yapıyor | Satır kilidi (`SELECT … FOR UPDATE`): biri başarılı, diğeri "Yetersiz stok" alır |
| Yetkisiz depoda işlem | Personel sadece kendi raflarını görür; veritabanı da reddeder |
| Transfer gönderildi ama teslim alınmadı | "Yolda" durumunda kalır, Yönetim ekranında görünür; sorumlu iptal edebilir (stok kaynağa döner) |
| Fiziksel stok ile sistem stoğu uyuşmuyor | Sayım → fark gösterilir → sorumlu onaylarsa düzeltme hareketi yazılır |
| Yetkisiz kullanıcı stok düzeltmesi yapmaya çalışıyor | Yönetim ekranı ve onay fonksiyonu sadece sorumluya açık |

---

## Teknolojiler

- **Next.js** (App Router, TypeScript) + **Tailwind CSS**: mobil öncelikli arayüz
- **Supabase**: PostgreSQL veritabanı, kullanıcı girişi (Auth), Row Level Security
- **Vercel**: canlı yayın (GitHub `main` dalına her push'ta otomatik)
- **GitHub**: kaynak kod ve sürüm geçmişi
- Yapay zekâ destekli geliştirme: Cursor, Claude (ayrıntılar raporda "AI Development Log" bölümünde)

## Güvenlik

- İş kuralları **veritabanı fonksiyonlarında** uygulanır (stok sadece `stock_in`, `stock_out`, `transfer_*`, `count_*` fonksiyonlarıyla değişir). Arayüzdeki kontroller sadece kullanıcı kolaylığı içindir.
- Tüm tablolarda **Row Level Security** açıktır. Uygulama tablolara **sadece okuma** iznine sahiptir.
- Tarayıcıda yalnızca Supabase **publishable** anahtarı kullanılır. **Secret / service_role anahtarı hiçbir yerde kullanılmaz** ve depoda bulunmaz.
- Ortam değişkenleri `.env.local` (yerel) ve Vercel ayarlarında tutulur; `.env*` dosyaları `.gitignore` ile depoya alınmaz.

---

## Yerelde çalıştırma

Gereksinimler: Node.js (LTS), Git

```bash
git clone https://github.com/zyynpgkc/depo-stok-takip.git
cd depo-stok-takip
npm install
```

Proje klasöründe `.env.local` dosyası oluşturun:

```
NEXT_PUBLIC_SUPABASE_URL=https://<proje-kimliği>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable anahtar>
```

```bash
npm run dev      # geliştirme: http://localhost:3000
npm run build    # Vercel'deki derlemenin aynısı (push öncesi kontrol)
```

## Veritabanı kurulumu

`supabase/` klasöründeki SQL dosyaları, Supabase SQL Editor'da sırayla çalıştırılır:

| Dosya | İçerik |
|---|---|
| `01_tablolar.sql` | Tablolar ve veri bütünlüğü kuralları |
| `02_guvenlik.sql` | RLS politikaları, yeni kullanıcıya otomatik profil |
| `03_stok_fonksiyonlari.sql` | Stok giriş/çıkış, transfer, sayım fonksiyonları, kritik stok görünümü |
| `04_ornek_veri.sql` | (İlk sürüm örnek verisi – artık 06 kullanılıyor) |
| `05_yetkiler.sql` | Tablo erişim izinleri (en az yetki) |
| `06_veri_sifirla.sql` | **Veriyi sıfırla** ve eczane/kozmetik senaryosunu yükle |
| `07_transfer_iptal_turu.sql` | Transfer iptali için ayrı hareket türü |
| `09_demo_verisi.sql` | Demo için örnek hareketler, bekleyen transfer ve sayım (06'dan sonra) |

Test kullanıcıları Supabase panelinde **Authentication → Users → Add user** ile oluşturulur (Auto Confirm açık).

## Proje yapısı

```
app/            Sayfalar (login, giris, cikis, transfer, sorgu, sayim, yonetim)
components/     Ortak bileşenler (sayfa çerçevesi, ürün seçici, formlar, listeler)
lib/            Supabase istemcisi, oturum kontrolü, veri okuma ve yardımcılar
supabase/       Veritabanı kurulum SQL dosyaları
PROJE.md        Proje tarifi (AI asistanı ve ekip için kurallar)
```
