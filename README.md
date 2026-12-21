# AI Sohbet

Türkçe arayüzlü, yerel masaüstü yapay zekâ sohbet uygulaması.
**Electron + React + TypeScript + Vite + Tailwind CSS + SQLite (better-sqlite3)** ile geliştirilmiştir.
OpenAI uyumlu herhangi bir API ile çalışır; varsayılan sağlayıcı **NVIDIA Nemotron** (`https://integrate.api.nvidia.com/v1`) olarak ayarlıdır.

---

## Özellikler

### Sohbet
- Geçmiş sohbetler kenar çubuğunda: yeni sohbet, yeniden adlandır, sil, sabitle, listede arama
- İlk mesajdan otomatik sohbet başlığı üretimi (API yoksa ilk satırdan kısaltma)
- Markdown görünümü (başlık, liste, tablo, bağlantı), kod bloklarında syntax highlight ve her blokta **Kopyala** butonu
- Her mesajda: kopyala, yeniden oluştur, düzenle ve tekrar gönder, sil
- Sohbeti **Markdown** veya **JSON** olarak dışa aktarma; **JSON** dosyasından içe aktarma
- Koyu/açık tema ve ayarlanabilir yazı boyutu
- Streaming yanıtlar ve **Durdur** butonu (kısmi yanıt korunur)

### Dosya ve medya
- Ekle butonu + **pencere geneline sürükle-bırak** (bırakırken tam ekran görsel uyarı)
- **Ctrl+V** ile resim ve dosya yapıştırma (pano)
- Desteklenen türler: txt, md, pdf, docx, csv, json, yaygın kod dosyaları ve resimler (png, jpg, jpeg, gif, webp, bmp)
- Dosyalardan metin çıkar (pdf-parse, mammoth), büyük dosyalar ~4000 karakterlik bölümlere bölünür
- Model görsel desteklemiyorsa (Ayarlar > Genel > "Görsel destekli model" kapalıysa) resim eklerken uyarı gösterilir
- Ekler mesajın üstünde küçük kartlar olarak görünür, göndermeden önce kaldırılabilir
- Model, `dosya_bolumu_oku` aracıyla büyük dosyanın istediği bölümünü kendisi okuyabilir

### Bellek sistemi
- Uzun süreli bellek SQLite'ta saklanır
- Model kalıcı değeri olan bir bilgi fark edince **bellek önerisi** sunar; onayla/reddet pencereleriyle yönetilir
- "Bellek" sayfası: listeleme, arama, düzenleme, silme, elle ekleme, bekleyenleri onaylama
- İlgili kayıtlar her yeni sohbette sistem promptuna otomatik eklenir (anahtar kelime puanlaması + en yeniler)
- Ayarlarda aç/kapat anahtarı ve "tüm belleği sil" butonu
- **SQLite FTS5** ile tüm sohbetlerde tam metin arama (Ctrl+K)

### Klasörler
- Sohbetleri klasörlere ayırma
- Klasör bazında **özel sistem promptu** (kenar çubuğu > klasör menüsü > "Sistem Promptu Düzenle")

### Kısayollar ve rahatlık
| Kısayol | İşlev |
| --- | --- |
| Ctrl+N | Yeni sohbet |
| Ctrl+K | Tüm sohbetlerde arama |
| Ctrl+, | Ayarlar |
| Enter | Gönder |
| Shift+Enter | Yeni satır |
| Ctrl+V | Resim/dosya yapıştır |
| `/` | Şablon menüsü (girdi kutusunda) |
| Ctrl+Shift+Space | Pencereyi her yerden aç/gizle (global) |

- Sistem tepsisine küçülme (Ayarlar'da açılıp kapatılabilir), tepsi menüsü, global kısayol
- Pencere boyutu ve konumu hatırlanır
- Girdi kutusunda karakter + tahmini token sayacı

### Araçlar (function calling)
Model, araçları çağırabilir. Yerleşik araçlar: **tarih_saat**, **hesap_makinesi**, **dosya_bolumu_oku** (iç araç: kalici_bellege_ekle).

### Prompt şablonları
Ayarlar > Şablonlar'dan kaydet/düzenle/sil; girdi kutusunda `/` yazınca listeden seç.

---

## Terminal (CLI) — Freebuff benzeri kodlama ajanı

Masaüstü uygulamasındaki NVIDIA API bağlantısını kullanan, terminalde çalışan bir kodlama ajanı: `cli/chat.mjs` ve `cli/src/*.mjs`. Ek bağımlılık gerektirmez (Node.js 18+).

### Hızlı başlangıç
```bash
cd C:/projeler/ai-sohbet
npm run cli
```
İlk açılışta NVIDIA API anahtarı istenir (`nvapi-...`). Anahtar `~/.ai-sohbet-cli/config.json` içine kaydedilir. İsterseniz ortam değişkeni kullanın:
```bash
export NVIDIA_API_KEY=nvapi-...
npm run cli
```
Anahtarı sonradan değiştirmek için sohbet içinde `/key nvapi-...` yazın. Anahtar almak için: https://build.nvidia.com

Komutu global hale getirmek için (bir kez):
```bash
npm link
fb
```
Artık herhangi bir proje klasöründe `fb` yazınca ajan o klasörde çalışır (`fb --continue`, `fb "görev"`, `fb --help`).

### Kullanım
```bash
fb                                          # etkileşimli ajan (bulunduğun klasörde)
fb "package.json dosyasını incele"           # tek seferlik görev; yanıt stdout'a, günlük stderr'e
fb -p "testleri çalıştır ve hataları düzelt" --yolo --model moonshotai/kimi-k3.1-pro
fb --continue                               # son oturumu sürdür
fb --resume <oturum-id>                     # belirli oturumu sürdür
```

Seçenekler: `--key`, `--save`, `--model`, `--base-url`, `--yolo`/`--yes`, `--continue`, `--resume`, `--no-color`, `-p`.
Ayrıntılı yardım: `fb --help`

### Ajan yetenekleri
- **Akışlı yanıt:** SSE ile parça parça gelir; Markdown başlık, liste, kod bloğu ve satır içi biçimler terminalde renklendirilir. Düşünme metni varsa ayrı gösterilir.
- **Araçlar:** `read_file`, `write_file`, `edit_file`, `list_dir`, `search_files`, `run_command`, `fetch_url`, `todo_write`.
- **Onay sistemi:** dosya yazma/düzenleme ve komut çalıştırma için `[e]vet / [h]ayır / [t]ümü` sorulur. `--yolo` veya `/approvals auto` ile oturum boyunca atlanır. Reddedilen işlem modele bildirilir.
- **Görev planı:** model `todo_write` ile plan tutar; `/todos` ile görülür.
- **Oturumlar:** her sohbet `~/.ai-sohbet-cli/sessions/<id>.json` olarak kaydedilir; `/sessions`, `/resume`, `/delete`, `/rename`, `/export` vardır.
- **Bağlam yönetimi:** eski mesajlar kırpılır; `/compact` eski kısmı modelle özetler.
- **Bellek ve proje talimatı:** `/memory add ...` kalıcı bellek; çalışma alanındaki `AGENTS.md` otomatik okunur; `/init` projeyi inceleyip `AGENTS.md` üretir.
- **Dayanıklılık:** geçici 429/5xx ve ağ hatalarında 2 kez otomatik tekrar dener; `Ctrl+C` akışı durdurur ve kısmi yanıtı korur.

### Sohbet içi komutlar
| Komut | İşlev |
| --- | --- |
| `/help` | Komut listesi |
| `/model [id]`, `/models [filtre]` | Model seç / API'deki modelleri listele |
| `/key [anahtar]`, `/test` | Anahtarı göster/kaydet, bağlantıyı test et |
| `/new`, `/clear` | Yeni oturum |
| `/sessions`, `/resume [no\|id]`, `/delete [no\|id]`, `/rename <başlık>` | Oturum yönetimi |
| `/compact`, `/export [dosya]`, `/todos` | Bağlamı özetle, Markdown dışa aktar, planı göster |
| `/approvals [auto\|ask]`, `/thinking [on\|off]` | Onay ve düşünme modu |
| `/set [ayar] [değer]` | `temperature`, `maxtokens`, `maxrounds`, `baseurl`, `reasoning`, `autoapprove`, `thinking` |
| `/memory [list\|add\|remove]` | Kalıcı bellek |
| `/status`, `/tools`, `/init` | Durum, araç listesi, `AGENTS.md` üretimi |
| `!komut` | Kabukta doğrudan komut çalıştır (onayla) |
| `/exit`, `/quit` | Çıkış |

### Notlar
- Komutlar çalışma alanı kökünde çalışır; Windows'ta Git Bash varsa komutlar onunla, yoksa `cmd.exe` ile yürütülür.
- Araçlar yalnızca başlatıldığı klasörün içine erişebilir; dışarıdaki yollar reddedilir.
- Tek seferlik modda stdin terminal değilse onay istenemez; yazma/komut için `--yolo` kullanın.
- Yapılandırma: `~/.ai-sohbet-cli/config.json` (anahtar düz metin olarak tutulur; dosya iznini kısıtlı tutun veya `NVIDIA_API_KEY` kullanın).

---

## PowerShell ile Çalıştırma (Windows)

1. **Node.js 18+ kurulu olmalı** (önerilen: LTS, https://nodejs.org). Kontrol:
```powershell
node -v
```

2. Proje klasörüne girin ve bağımlılıkları kurun:
```powershell
cd C:\projeler\ai-sohbet
npm install
```
Bu adım `electron-builder install-app-deps` ile `better-sqlite3`'ü Electron için otomatik derler.
Derleme başarısız olursa **Visual Studio Build Tools** ("Desktop development with C++" iş yükü) kurun ve `npm run rebuild` çalıştırın.

3. Geliştirme modunda açın:
```powershell
npm run dev
```
İlk açılışta Ayarlar (Ctrl+,) > API sekmesinden anahtarınızı kaydedin ve "Kaydet ve Bağlantıyı Test Et" ile doğrulayın.

4. Windows kurulum paketi (.exe) üretin:
```powershell
npm run build
```
Çıktı: `release\AI Sohbet-Kurulum-1.0.0.exe` (NSIS kurulum sihirbazı; masaüstü ve Başlat menüsü kısayolu oluşturur).
Sadece hızlı test için klasörlü sürüm: `npm run build:dir` (çıktı: `release\win-unpacked\AI Sohbet.exe`).

### API anahtarı nasıl alınır?
- https://build.nvidia.com adresine girin, bir model seçin ve "Get API Key" ile ücretsiz anahtar oluşturun (`nvapi-...` ile başlar).
- Anahtar **Electron safeStorage** ile işletim sistemi seviyesinde şifrelenip `%APPDATA%\AI Sohbet\api-key.bin` içinde saklanır; koda veya düz metin dosyaya yazılmaz.
- Base URL / model / anahtar değiştirerek başka OpenAI uyumlu servisler (vLLM, LM Studio, OpenRouter vb.) de kullanılabilir.

---

## Mimari

```
src/
  main/                       Ana süreç (Node tarafı)
    index.ts                  Uygulama girişi, tek örnek kilidi, CI smoke testi
    window.ts                 Pencere oluşturma, boyut/konum hafızası, tepsiye küçülme
    tray.ts                   Sistem tepsisi + Ctrl+Shift+Space global kısayolu
    ipc.ts                    Tüm IPC kanalları (preload ile birebir eşleşir)
    appContext.ts             Bağlam kurulumu (db, servisler, araçlar, emit)
    db/
      database.ts             SQLite açılışı + şema (WAL, FTS5 sanal tablosu)
      store.ts                Tüm veri erişimi (sohbet, mesaj, klasör, bellek, şablon, ayar, arama)
    services/
      chatService.ts          Akış döngüsü: bağlam kurma, araç yürütme, durdurma, başlık üretimi
      contextBuilder.ts       Sistem promptu, bellek seçimi, mesaj → API formatı, ek dosya bütçesi
      fileExtract.ts          Metin/görsel çıkarma + parçalama (pdf, docx, metin, resim)
      settingsService.ts      Ayarlar + API anahtarı yönetimi
      safeStore.ts            safeStorage ile şifreli anahtar saklama
      exportImport.ts         MD/JSON dışa aktarma, JSON içe aktarma
    providers/
      types.ts                Provider arayüzü (chatStream, complete, testConnection)
      openai-compat.ts        OpenAI uyumlu SSE akış + tool_calls toplama
      errors.ts               Türkçe hata mesajı eşleme (401, 429, ağ, 5xx...)
      registry.ts             Provider kayıt defteri
    tools/                    Araç klasörü — HER DOSYA BİR ARAÇTIR (otomatik yüklenir)
      types.ts                ToolDef / ToolContext arayüzleri
      datetime.ts, calculator.ts, file-chunk.ts
      memoryTool.ts           İç araç: bellek önerisi (kullanıcı onayına sunulur)
      registry.ts             dist/electron/tools klasörünü tarayıp araçları yükler
  preload/index.ts            contextBridge ile güvenli API köprüsü
  renderer/                   React arayüzü
    src/store.ts              Zustand durum yönetimi + tüm eylemler + olay yönlendirme
    src/components/           Sidebar, ChatView, MessageItem, Markdown, Composer,
                              SettingsDialog, MemoryPage, SearchOverlay, DropOverlay...
  shared/                     Ana/arayüz ortak tipleri ve API sözleşmesi
scripts/
  build-main.mjs              esbuild ile main+preload+araçlar derlemesi
  test-core.mjs, test-entry.ts  Çekirdek birim testleri (npm run test:core)
  make_icons.py               İkon üretimi
```

### Veri akışı
1. Arayüz `window.api.sendMessage(...)` çağırır (contextBridge → ipcRenderer.invoke).
2. `chatService` kullanıcı mesajını kaydeder, boş asistan mesajı açar ve akışı başlatır.
3. `contextBuilder` sistem promptunu oluşturur: kullanıcı promptu + klasör promptu + ilgili bellek kayıtları + tarih.
4. `openai-compat` provider SSE ile akışı okur; her parça `chat:event` üzerinden arayüze iletilir.
5. Yanıt içinde `tool_calls` varsa araçlar çalıştırılır, sonuçlar modele geri verilir ve akış sürer (en fazla 6 tur).
6. Bitince mesaj kaydedilir, FTS dizinlenir; ilk mesajsa başlık üretilir.

### Veritabanı
Dosya: `%APPDATA%\AI Sohbet\sohbet.db` (WAL modu).
Tablolar: `folders`, `chats`, `messages`, `memories`, `templates`, `settings` ve tam metin arama için `messages_fts` (FTS5; mesaj ekleme/güncelleme/silme ile senkron tutulur).

---

## Yeni Özellik Nasıl Eklenir?

### Yeni araç eklemek (tek dosya)
1. `src/main/tools/ornek.ts` adında dosya oluşturun:
```ts
import type { ToolDef } from './types'

export const tool: ToolDef = {
  name: 'ornek_arac',
  description: 'Modelin ne zaman kullanacağını açıklayan Türkçe açıklama',
  parameters: {
    type: 'object',
    properties: { girdi: { type: 'string', description: '...' } },
    required: ['girdi'],
  },
  execute: async (args, ctx) => `Sonuç: ${args.girdi}`,
}
```
2. Bitti. Derleme her araç dosyasını otomatik olarak `dist/electron/tools` altına çıkarır ve kayıt defteri çalışma anında bu klasörü tarar. Ekstra kayıt gerekmez.

### Yeni provider eklemek (tek dosya + tek satır)
1. `src/main/providers/yeni-provider.ts` içinde `Provider` arayüzünü uygulayın (`chatStream`, `complete`, isteğe bağlı `testConnection`).
2. `src/main/providers/registry.ts` içine bir satır ekleyin: `registry.set('yeni-provider', new YeniProvider())`.
3. Sağlayıcıyı kullanmak için `chatService` içindeki `getProvider('openai-compat')` çağrısını değiştirin (ileride ayarlardan seçilebilir hale getirmek için `AppSettings`'e alan eleyebilirsiniz).

### Yeni prompt şablonu
Ayarlar > Şablonlar > "Şablon Ekle" (kod gerekmez, veritabanında saklanır).

### Yeni IPC özelliği
1. `src/main/ipc.ts` içine `handle('kanal:adi', ...)` ekleyin.
2. `src/shared/api.ts` ve `src/preload/index.ts` içine karşılık gelen metodu ekleyin.
3. Arayüzde `window.api.kanalAdi(...)` ile kullanın.

---

## Güvenlik Notları
- `contextIsolation: true`, `nodeIntegration: false`; arayüz yalnızca preload üzerinden açılan sınırlı API'ye erişir.
- API anahtarı safeStorage (Windows'ta DPAPI) ile şifrelenir.
- Araç çalıştırma ana süreçte, beyaz liste mantığıyla yapılır; hesap makinesi ifadeleri karakter beyaz listesiyle doğrulanır.

## Bilinen Sınırlar
- İmzasız kurulum .exe'si SmartScreen uyarısı verebilir ("Yine de çalıştır" gerekir). İmzalamak için kod imzalama sertifikası gerekir.
- `npm install` sırasında `better-sqlite3` ön derlemesi (prebuild) eşleşmezse Visual Studio Build Tools gerekebilir.
- Ctrl+Shift+Space başka bir uygulama tarafından kullanılıyorsa kaydedilemez; tepsi menüsü her zaman çalışır.
- "Görsel destekli model" seçeneği varsayılan kapalıdır; görsel göndermek için Ayarlar > Genel'den açın.
- Tam metin arama FTS5 token tabanlıdır; çok kısa/kesik parçalar LIKE yedeğiyle bulunur.
- Görüntüler mesajla birlikte veritabanına data URL olarak kaydedilir (tek görsel için üst sınır 8 MB).
