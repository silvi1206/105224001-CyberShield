# Checkpoint 3A — Rancangan API, Layanan Eksternal, dan Kontrak Antarmuka (CyberShield)

Dokumen ini merupakan berkas rancangan **Checkpoint 3A (Pengembangan Aplikasi Web — Pekan 9)** untuk produk **CyberShield** (*URL Security Analyzer*).

---

## 1. Daftar Endpoint yang Diturunkan dari Kebutuhan Produk

Entitas utama CyberShield adalah **`Analysis`** (`prisma.analysis`, hasil analisis keamanan URL) beserta entitas relasi 1-ke-banyak **`AnalysisIndicator`** (`prisma.analysisIndicator`), layanan informasi cuaca kampus (`Cuaca`), serta layanan tanda tangan digital laporan (`Ed25519`).

| No | Kebutuhan Fungsional Produk | Metode | Path Endpoint | Respons Sukses | Respons Galat (RFC 9457) |
| :-: | :--- | :---: | :--- | :--- | :--- |
| 1 | **F-01**: Membaca riwayat analisis URL dengan filter (`isSafe`, `minRiskScore`, `maxRiskScore`, `q`), pengurutan, dan paginasi (`halaman`/`batas` maks. 50) | `GET` | `/api/v1/analyses` | `200 OK` (`{ data, meta }`) | `400`, `500` |
| 2 | **F-02**: Menyimpan hasil analisis URL baru (beserta indikator opsional & enkripsi AEAD `encryptedNotes`) | `POST` | `/api/v1/analyses` | `201 Created` + header `Location` | `400`, `409`, `422`, `500` |
| 3 | **F-03**: Membaca detail satu analisis URL berdasarkan UUID beserta indikatornya | `GET` | `/api/v1/analyses/{id}` | `200 OK` (`{ data }`) | `400`, `404`, `500` |
| 4 | **F-04**: Memperbarui sebagian atribut analisis URL (parsial, menolak body kosong `{}`) | `PATCH` | `/api/v1/analyses/{id}` | `200 OK` (`{ data }`) | `400`, `404`, `409`, `422`, `500` |
| 5 | **F-05**: Menghapus record analisis URL tanpa relasi indikator (menolak jika masih berelasi) | `DELETE` | `/api/v1/analyses/{id}` | `204 No Content` | `400`, `404`, `409`, `500` |
| 6 | **F-06**: Membaca daftar indikator keamanan (`AnalysisIndicator`) milik suatu analisis | `GET` | `/api/v1/analyses/{id}/indicators` | `200 OK` (`{ data, meta }`) | `400`, `404`, `500` |
| 7 | **F-07**: Mengambil suhu terkini di sekitar kampus melalui proxy sisi server (tanpa cache) | `GET` | `/api/v1/cuaca` | `200 OK` + `Cache-Control: no-store` | `503` |
| 8 | **F-08 (Integrasi Kriptografi)**: Distribusi kunci publik Ed25519, penandatanganan laporan analisis, dan verifikasi independen | `GET` / `POST` | `/api/v1/public-key`, `/api/v1/analyses/sign`, `/api/v1/analyses/verify` | `200 OK` | `400`, `422` |

---

## 2. Spesifikasi OpenAPI 3.1.0

- **Berkas Spesifikasi**: [`docs/api/openapi.yaml`](openapi.yaml)
- **Konfigurasi Linter**: [`redocly.yaml`](../../redocly.yaml)
- **Dokumentasi HTML Statis**: [`docs/api/index.html`](index.html)
- **Format Error Standar**: Seluruh respons error memakai **Problem Details RFC 9457** (`Content-Type: application/problem+json`, skema `ProblemDetails` & `ProblemFieldError`) melalui helper [`lib/api/problem.ts`](../../lib/api/problem.ts).
- **Validasi**: Terverifikasi valid menggunakan `npx @redocly/cli lint docs/api/openapi.yaml` (exit code `0`).

---

## 3. Layanan Eksternal Pilihan & Alasannya

- **Layanan Terpilih**: **Open-Meteo Weather Forecast API** (`https://api.open-meteo.com/v1/forecast`, dokumentasi: https://open-meteo.com/en/docs).
- **Alasan Pemilihan**:
  1. **Gratis & Tanpa Kunci API untuk Keperluan Akademik/Non-Komersial**: Menghilangkan risiko kebocoran API key pihak ketiga saat pengembangan, sekaligus tetap menyediakan placeholder `CUACA_API_KEY=` pada `.env.example` bila kelak berpindah ke layanan berbayar/berkunci.
  2. **Protokol HTTPS & Payload JSON Ringan**: Mendukung parameter kueri spesifik (`latitude`, `longitude`, `current=temperature_2m`, `timezone=Asia/Jakarta`) sehingga respons kecil dan cepat divalidasi dengan skema Zod.
  3. **Mendukung Uji Kegagalan Terisolasi**: Alamat dasar dibaca dari `CUACA_API_URL`, sehingga pada `.env.test` dapat diarahkan ke `https://api.open-meteo.invalid/v1/forecast` untuk memastikan seluruh uji otomatis tidak memanggil layanan asli.
- **Strategi Ketahanan (*Resilience*)** di [`lib/eksternal/cuaca.ts`](../../lib/eksternal/cuaca.ts):
  - `import "server-only"` agar panggilan hanya terjadi di server.
  - Batas waktu ketat **`AbortSignal.timeout(3000)`** (3 detik).
  - Validasi struktur respons menggunakan `skemaCuaca.safeParse(...)`.
  - *Fail-safe fallback*: mengembalikan `null` tanpa melempar galat → endpoint mengembalikan `503 Service Unavailable` (`application/problem+json`) dan komponen UI [`components/KartuCuaca.tsx`](../../components/KartuCuaca.tsx) menampilkan pesan degradasi sebagian di dalam `<Suspense>` agar halaman daftar `/history` tetap beroperasi.

---

## 4. Kontrak Antarmuka dengan Komponen Kriptografi & KKS

Komponen aplikasi web (PAW), **Kriptografi**, dan **Keamanan Komputer & Siber (KKS)** pada CyberShield berjalan dalam bahasa dan runtime yang sama (**TypeScript / Node.js 24 / Next.js 16**), namun tetap dipisahkan melalui kontrak antarmuka modul dan HTTP/JSON yang tegas agar longgar ketergantungannya (*loosely coupled*):

| Batas Integrasi | Modul / Endpoint Kontrak | Format Pertukaran Data | Jaminan Keamanan |
| :--- | :--- | :--- | :--- |
| **PAW ↔ Kriptografi (AEAD & HMAC)** | [`lib/crypto/aead.ts`](../../lib/crypto/aead.ts), [`lib/crypto/hmac.ts`](../../lib/crypto/hmac.ts), [`lib/crypto/hash.ts`](../../lib/crypto/hash.ts) | Input plaintext + `analysisId` (AAD) → ciphertext envelope `enc:v1:<iv>:<tag>:<ct>` (UTF-8 string) | *Fail-closed* (`CryptographicIntegrityError`), kunci 256-bit hanya di environment server. |
| **PAW ↔ Kriptografi (Kunci Publik Ed25519)** | `GET /api/v1/public-key`, `POST /api/v1/analyses/sign`, `POST /api/v1/analyses/verify` ([`lib/crypto/signature.ts`](../../lib/crypto/signature.ts)) | JSON kanonikal `{ report, digitalSignature: { algorithm: "Ed25519", keyId, signature } }` & SPKI PEM publik | Kunci privat PKCS#8 tidak pernah keluar dari server; mendukung multi-key `keyId` & status `revoked`. |
| **PAW ↔ KKS (Security Logging & Deteksi)** | [`lib/logging/security-logger.ts`](../../lib/logging/security-logger.ts) → [`deploy/logging/fluent-bit.conf`](../../deploy/logging/fluent-bit.conf) → [`security/detection/engine.mjs`](../../security/detection/engine.mjs) | JSON Lines (`timestamp` UTC ISO-8601, `service`, `event_type`, `severity`, `outcome`, `source_ip`, `actor_id`, `resource`, `details`) | Redaksi otomatis field sensitif (`password`, `token`, `secret`, `cookie`, `aead`); seluruh kontainer `TZ=UTC`. |
| **PAW ↔ KKS (Segmentasi & TLS Proxy)** | [`docker-compose.yml`](../../docker-compose.yml) & [`deploy/nginx/cybershield.conf`](../../deploy/nginx/cybershield.conf) | HTTP internal `proxy -> app:3000` di atas `internal-net` (`internal: true`); HTTPS TLS 1.2/1.3 + HSTS pada `frontend-net` | Port `3000` dan `5432` tidak dipublikasikan ke host; hanya `proxy` yang menerima lalu lintas publik. |
