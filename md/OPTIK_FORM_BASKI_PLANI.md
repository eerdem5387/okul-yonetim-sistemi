# Optik Forma Öğrenci Bilgisi Basma Modülü — Plan

> Durum: İlk sürüm yayında (17.12.2026) · Ekran: Bursluluk Başvuruları → "Optik Form Baskısı" (`/basvurular/optik-baski`)
>
> **Yapılanlar:** iki hazır şablon (Eyotek TURTEK-201, Özdebir LGS 5-8; 200 dpi taramadan ölçüldü), sınav bazlı baskı ayarı
> (form eşleme, oturum, sınav no, kitapçık, salon/sıra, alan aç/kapa, kurum kodu), yazıcı profili + kalibrasyon sayfası,
> taramalı önizleme, "düz kağıda deneme" PDF'i, baskı PDF'i, baskı kaydı, birim testleri (`npm run test:optik`).
>
> **Sıradakiler:** 300 dpi yeni taramalarla şablon ince ayarı (Özdebir sağ kenar) · gerçek form + okuyucu testi ·
> şablon editörü (yeni form yükleme, Aşama 3) · okuyucu TXT doğrulaması (Aşama 5) · salon listesi çıktısı · lise formu.
> Amaç: Bursluluk sınavına girecek öğrencilerin bilgilerini, elimizdeki farklı optik formların
> üzerine yazıcıyla basmak. Yeni form tiplerini kod yazmadan panelden eklemek.

---

## 1. Özet

1. Her optik form tipi için bir **baskı şablonu** tanımlanır. Şablon, formdaki her alanın kağıttaki yerini milimetre olarak tutar.
2. Baskı ekranında form, dönem, oturum ve öğrenciler seçilir.
3. Sistem her öğrenci için bir sayfa olan tek bir PDF üretir.
4. Boş optik formlar yazıcıya takılır ve PDF %100 ölçekte basılır.
5. Basılan birkaç form optik okuyucudan geçirilir. Okuyucunun verdiği TXT sisteme yüklenir, sistem doğru okunup okunmadığını kendisi kontrol eder.

### Elimizde zaten olanlar

- **`basvurular` tablosu:** Ad soyad, TC, okul, sınıf, şube, sınav günü ve oturum burada.
- **Sekonic MarkView `.fmt` ayrıştırıcı** (`src/lib/exams/sekonic-fmt-parser.ts`): Bir `.fmt` dosyası formdaki her alanın hangi satır ve sütun aralığında olduğunu ve hangi karakterleri içerdiğini zaten tanımlıyor. Örnek: `ADI` → 10 karakter × 29 harf (A, B, C, Ç…). Formun `.fmt` dosyası varsa baloncuk alanlarının hepsi buradan **otomatik** çıkar. Elle yapılacak tek iş, formun ızgarasını taranmış görüntüye oturtmak (2–3 tıklama).
- **MarkView TXT ayrıştırıcı** (`src/lib/exams/device-txt-parser.ts`): Test baskısını okuyucudan geçirince çıkan TXT'yi kontrol etmek için kullanılacak.
- **`pdf-lib`:** PDF üretimi için. **`@vercel/blob`:** Taranmış form görüntülerini saklamak için.

---

## 2. Şablon nasıl tanımlanacak

Bir şablonun iki yolu var. İkisi aynı editörde birleşir.

### Yol A — `.fmt` dosyası varsa (önerilen, en hızlı ve en doğru)

1. Formun boş hâlinin A4, 300 dpi taraması yüklenir.
2. Formun Sekonic `.fmt` dosyası yüklenir. Okuyucu bilgisayarında MarkView'da tanımlı olarak durur ya da yayınevi verir.
3. Kalibrasyon için ekranda formun ilk hücresine (sol üst köşedeki zamanlama işaretiyle aynı hizadaki ilk baloncuk) ve son hücresine tıklanır. Form hafif eğik taranmışsa üçüncü bir köşe de işaretlenir.
4. Sistem `.fmt`'deki bütün alanları forma yerleştirir. Ekranda her baloncuğun üstünde kırmızı bir nokta görünür; kayan varsa hemen fark edilir.
5. Her alana hangi öğrenci bilgisinin basılacağı seçilir. Örnek: `[TC KİMLİK NO]` → TC, `[ADI]` → ad, `[SOYADI]` → soyad, `[SINIF]` → sınıf.

### Yol B — `.fmt` yoksa (elle tanımlama)

1. Tarama yüklenir ve kağıt boyutu seçilir (A4). Taramanın 300 dpi olduğu biliniyorsa ölçek otomatik hesaplanır; değilse iki köşe işaretlenip ölçü girilir.
2. **Baloncuk ızgarası** eklenir: ilk ve son baloncuğa tıklanır, sütun ve satır sayısı ile satırların karşılığı girilir (`0123456789`, `ABCÇDEFGĞHIİJ…`, `A B` gibi). Izgaranın yönü (dikey veya yatay) seçilir.
3. **Yazı alanı** eklenir: kutu çizilir, içine yazılacak bilgi, yazı boyutu, hizalama ve büyük harf seçenekleri belirlenir.
4. Önizleme kontrolü Yol A ile aynı.

### Her iki yolda ortak

- **Örnek öğrenciyle önizleme:** Seçilen bir başvurunun bilgileri formun üstüne basılmış gibi gösterilir.
- **Kopyala, düzenle, pasife al:** Benzer formlarda eski şablon kopyalanıp düzeltilir.
- **Baloncuk dolgu ayarı:** Dolgu oranı baloncuğun %70–85'i arasında ayarlanabilir. Okuyucunun hassasiyetine göre değiştirilir.

---

## 3. Veri eşleme ve dönüşümler

| Form alanı | Kaynak | Dönüşüm |
|---|---|---|
| Ad | `ogrenciAdSoyad` | Son kelime hariç her şey ad olur. Elle düzeltme imkânı var (bkz. §6). |
| Soyad | `ogrenciAdSoyad` | Son kelime soyad olur. |
| TC | `ogrenciTc` | 11 hane, rakam dışındakiler atılır. |
| Sınıf | `ogrenciSinifi` | "4. Sınıf" → `4`. Formun karakter setine eşlenir (ör. `9012M` gibi özel sıralar). |
| Şube | `ogrenciSube` | "Belirtilmedi" ise boş bırakılır. |
| Okul | `okul` | Yazı alanına basılır. "İl - İlçe - Okul" biçiminden sadece okul adı alınabilir. |
| Oturum / sınav günü | `oturum`, `sinavGunu` | Yazı alanına basılır. |
| Öğrenci / sınav no | **Yeni** | Otomatik üretilir (bkz. §6). |
| Kitapçık türü | **Yeni** | Sıra numarasına göre A/B dönüşümlü ya da sabit (bkz. §6). |
| Salon / sıra | **Yeni (isteğe bağlı)** | Bkz. §6. |

Kodlama kuralları:
- Türkçe karakterler formun harf setinde yoksa en yakın harfe çevrilir (Ğ→G gibi). Bunun için şablon başına bir ayar olur.
- Alan sığmazsa kesilir ve baskı öncesi **"sığmayanlar" listesi** gösterilir.
- Kodlama alanlarında harfler büyük, boşluklar atlanmış ya da boş sütun olarak bırakılır. Formun yazım kuralına göre şablonda seçilir.

---

## 4. Baskı motoru

- PDF `pdf-lib` ile üretilir. Sayfa tam A4 (210 × 297 mm), koordinatlar milimetre. Her öğrenci bir sayfa.
- Türkçe karakter desteği için PDF'e bir yazı tipi gömülür (Noto Sans veya DejaVu).
- Baloncuklar dolu elips olarak çizilir. Yazılar siyah, sade yazı tipiyle basılır.
- **Yazıcı profili:** X/Y kaydırma (mm) ve gerekirse çok küçük bir ölçek düzeltmesi. Şablondan ayrı tutulur, böylece aynı şablon farklı yazıcılarla kullanılabilir.
- Baskı ekranında bulunacaklar:
  - Şablon ve yazıcı profili seçimi
  - Filtreler: dönem, sınav günü/oturum, okul, sınıf, (varsa) salon
  - Sıralama: salon/sıra, ad, okul
  - "Sadece seçili öğrenciler" seçeneği (eksik veya bozulan formları tekrar basmak için)
  - Baskı öncesi kontrol listesi: kaç öğrenci, sığmayan alanlar, eksik TC vb.
  - Büyük bir uyarı: **"Yazdırırken ölçek %100 / Gerçek boyut seçin, 'Sayfaya sığdır' kapalı olsun"**
- Baskı kaydı tutulur: kim, ne zaman, hangi şablonla, kaç sayfa basmış.

### Deneme baskıları

1. **Kalibrasyon sayfası:** Bilinen milimetrelerde artı işaretleri basar. Cetvelle ölçülüp yazıcı kaydırması girilir.
2. **Arka planlı deneme:** Taranmış formu ve üstüne basılacak işaretleri birlikte düz kağıda basar. Ekranda göremeyeceğiniz hataları görmek için.
3. **Işık testi:** İşaretler düz kağıda basılır, boş formla üst üste konup ışığa tutulur.

---

## 5. Okuyucu doğrulaması

1. 5–10 gerçek form basılır ve Sekonic okuyucudan geçirilir.
2. MarkView'ın verdiği TXT dosyası baskı ekranındaki **"Doğrula"** bölümüne yüklenir.
3. Sistem TXT'deki her satırı mevcut ayrıştırıcıyla okur ve basılan öğrenciyle alan alan karşılaştırır: TC, ad, soyad, sınıf…
4. Sonuç tablo olarak gösterilir: ✓ doğru okunan alanlar, ✗ hatalı olanlar ve nedenleri (ör. "TC 3. hane okunmadı → baloncuk dolgusu yetersiz veya kayma").
5. Hata varsa dolgu oranı veya kaydırma düzeltilip tekrar denenir. Bu adım her yeni şablon ve her yeni yazıcı için **bir kez** yapılır.

---

## 6. Sınavdan sınava değişen ayarlar (sabit karar yok)

Kitapçık türü, sınav numarası, salon/sıra gibi şeyler her sınavda farklı olabildiği için sabit karar verilmez;
her baskı (sınav) için ayrı **baskı ayarı** tutulur:

| Ayar | Seçenekler |
|---|---|
| Form seçimi | Sınıf düzeyine göre şablon eşleme (ör. 3–4 → Eyotek, 5–8 → Özdebir); eşlenmeyen sınıflar "basılamaz" listesinde |
| Kitapçık türü | Yok · Hepsi aynı (A/B/C/D) · Sıraya göre dönüşümlü (A,B,A,B…) |
| Sınav / öğrenci numarası | Yok · 1'den sıralı · Başlangıç numarası verilerek sıralı |
| Salon / sıra | Yok · Var (salonlar ve kapasite girilir, öğrenciler sırayla dağıtılır) |
| Basılacak alanlar | Şablondaki her alan ayrı ayrı açılıp kapatılır (kapalı alanı öğrenci doldurur) |
| Yazı alanı içerikleri | Aç/kapa (ad, soyad, okul, sınıf/şube, ilçe/il, oturum…) |

Sıralama: oturum → salon/sıra (varsa) → okul → ad. Sınav numarası ve kitapçık bu sıraya göre verilir; aynı ayarla
tekrar basıldığında aynı öğrenci aynı numarayı alır (sıralama deterministik).

Ad/soyad ayrımı: başvuruda tek alan var → son kelime soyad, kalanı ad. Baskı öncesi listede "sığmayan / şüpheli"
isimler işaretlenir.

---

## 6.1 Elimizdeki formlar (17.12.2026 incelemesi)

| | Eyotek – TURTEK-201 İlköğretim | Özdebir – 5-6-7-8 LGS |
|---|---|---|
| İsim | ADI 10 + SOYADI 10 harf (ayrı) | SOYADI-ADI tek alan ~21 harf, önce soyad, arada 1 boşluk |
| Sınıf | Sınıf adı: 1–8 + şube A–S | Sınıf 5–8 + Şube A–Z |
| Diğer kodlamalar | TC 11, Öğrenci no 5, Sınıf kodu 5, Telefon 0+10, Kitapçık A–D, Cinsiyet | TC 11, MEB/Kurum kodu 8, Öğrenci no 5, Kitapçık A/B, Cinsiyet, Sınav kodu |
| Yazı alanı | Adı-Soyadı, Sınıfı | Adı, Soyadı, Kurum, Sınıf/Şube, İlçe/İl (İmza boş kalır) |
| Kapsadığı sınıflar | 1–8 | 5–8 |

- Form mürekkebi pembe (okuyucunun görmediği renk) → yazıcının siyahı okunur, form çizgileri karışmaz. Uygun.
- 9–11. sınıflar için ikisi de uygun değil → lise formu gerekecek.
- Cinsiyet başvuruda yok → boş kalır.
- Taramalar 200 dpi (1654×2338) geldi; ilk şablonlar bunlarla kuruldu. Özdebir taramasında sağ kenar kesik
  (Soyadı-Adı son sütunu) → 300 dpi ve dört kenarı görünen yeni tarama ile şablon düzeltilecek.

---

## 7. Teknik yapı (geliştirici notu)

**Yeni tablolar** (eklemeli migration, mevcut veriye dokunmaz):

- `OptikBaskiSablonu`
  - id, ad, kağıt (A4), taramaUrl (Vercel Blob), taramaDpi
  - kaynak (`FMT` | `MANUEL`), fmtRaw?, kalibrasyon (JSON: ızgara köşeleri → mm dönüşümü)
  - alanlar (JSON: tür, konum, karakter seti, veri kaynağı, dönüşümler)
  - dolguOrani, aktif, oluşturan, tarihler
- `OptikYaziciProfili`: id, ad, kaydirmaX, kaydirmaY, olcekX, olcekY
- `OptikBaskiKaydi`: şablon, profil, filtreler, öğrenci sayısı, basan, tarih
- (Karar 1'e göre) `SinavSalonu`, `SinavYerlesimi`: basvuruId, salon, sıra, sınavNo, kitapçık

**Kod:**
- `src/lib/optik-baski/`: koordinat dönüşümü (ızgara ↔ mm), `.fmt` → baskı alanları, veri dönüşümleri, PDF üretimi. Saf fonksiyonlar, birim testli.
- `src/app/basvurular/optik-baski/`: baskı ekranı ve doğrulama.
- `src/app/basvurular/optik-baski/sablonlar/`: şablon listesi ve editör (canvas üzerinde tıklama, sürükleme, yakınlaştırma).
- API: şablon CRUD, tarama yükleme, PDF üretimi (öğrenci verisi sunucudan, sayfaya yalnızca yetkililer erişir), TXT doğrulama.
- Yetki: mevcut bursluluk başvuruları yetkisi kullanılır. Şablon düzenleme için ayrı bir yetki eklenebilir.
- Mobil: yok. Baskı bilgisayardan yapılır.

---

## 8. Aşamalar ve sıra

| # | Aşama | Çıktı | Tahmini süre |
|---|---|---|---|
| 0 | Formların toplanması | Taramalar, `.fmt` dosyaları, yazıcı/okuyucu bilgisi, §6 kararları | Sizden |
| 1 | Altyapı | Tablolar, koordinat/`.fmt` dönüşümü, PDF üretimi + birim testleri | 1 oturum |
| 2 | İlk şablon (kodla) | Elinizdeki bir formla uçtan uca ilk PDF; düz kağıt + ışık testi | 1 oturum |
| 3 | Şablon editörü | Tarama yükleme, kalibrasyon, `.fmt` içe aktarma, elle ızgara/yazı alanı, önizleme | 1–2 oturum |
| 4 | Baskı ekranı | Filtreler, sıralama, kontrol listesi, yazıcı profili, kalibrasyon sayfası, baskı kaydı | 1 oturum |
| 5 | Okuyucu doğrulaması | TXT yükleyip karşılaştırma | 1 oturum |
| 6 | (İsteğe bağlı) Salon/sıra | Salon tanımı, otomatik yerleştirme, salon listeleri | 1 oturum |
| 7 | Gerçek test | Her form tipi için 5–10 gerçek form okutma, ayar, sonra canlı kullanım | Birlikte |

Önerilen sıra 0 → 1 → 2 → 5 → 3 → 4 → 6.
Gerekçe: Okuyucunun yazıcı baskısını gerçekten okuyup okumadığını **en baştan, tek bir formla** kanıtlamak. Editöre emek vermeden önce bu riski kapatmış oluruz.

---

## 9. Riskler

| Risk | Önlem |
|---|---|
| Okuyucu yazıcı mürekkebini okumuyor (özellikle kızılötesi okuyucu + mürekkep püskürtmeli yazıcı) | Aşama 2'de ilk iş test; lazer yazıcı tercih edilir |
| Yazıcı kağıdı kaydırarak çekiyor veya her seferinde farklı çekiyor | Yazıcı profili; elle besleme tepsisi; tutarlılık için 10 formluk tekrar testi |
| Tarama eğik veya ölçeksiz | Üç noktalı kalibrasyon; tarayıcıda "gerçek boyut, 300 dpi" ayarı |
| Tarayıcı veya PDF görüntüleyici sayfayı küçültüyor | Ekranda uyarı + kalibrasyon sayfasıyla kontrol |
| Ad/soyad yanlış ayrılıyor | Baskı öncesi liste ve elle düzeltme |
| Form kalın, yazıcıda sıkışıyor | Elle besleme; küçük partiler halinde baskı |

---

## 10. Sizden istenenler (Aşama 0)

- [ ] Her optik form tipinden **boş** bir form, **A4, 300 dpi, renkli** taranmış olarak (PDF veya PNG).
      Tarayıcıda "sayfaya sığdır / otomatik kırp" kapalı olsun.
- [ ] Varsa bu formların **Sekonic `.fmt` dosyaları** (okuyucu bilgisayarında MarkView şablonları).
- [ ] Okuyucu cihazın marka ve modeli.
- [ ] Baskıda kullanılacak yazıcının marka ve modeli; lazer mi, mürekkep püskürtmeli mi.
- [ ] §6'daki kararlar.
