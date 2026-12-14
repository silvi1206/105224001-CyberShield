# CyberShield (`v0.3` / `sec-0.3` — Milestone 3)

**CyberShield** adalah aplikasi web analisis keamanan URL (*URL Security Analyzer*) untuk deteksi dini tautan mencurigakan (phishing, domain tipuan, protokol tidak aman, dan ekstensi berbahaya), dikembangkan terpadu untuk tiga mata kuliah:

1. **Pengembangan Aplikasi Web (PAW — Tag `v0.3`)**: Next.js 16 (App Router + Cache Components), React 19, Prisma 7 + PostgreSQL 18, REST API v1 berstandar **RFC 9457 Problem Details** + **OpenAPI 3.1**, integrasi layanan eksternal **Open-Meteo** (*fail-safe* + `<Suspense>`/`loading.tsx`/`error.tsx`), autentikasi sesi server-side PostgreSQL, RBAC 3 peran, proteksi IDOR/CSRF, serta pengujian otomatis Vitest terisolasi pada basis data `produk_test`.
2. **Kriptografi (Tag `v0.3`)**: SHA-256 (fingerprint URL), HMAC-SHA-256 (integritas internal), **AEAD AES-256-GCM** (enkripsi `encryptedNotes` dengan 96-bit CSPRNG IV & AAD deterministik *fail-closed*), serta tanda tangan digital kunci publik **Ed25519 (RFC 8032)** + **`KeyLifecycleManager`** (4 fase siklus hidup kunci & penanganan kompromi darurat `handleKeyCompromise`).
3. **Keamanan Komputasi dan Siber (KKS — Tag `sec-0.3`)**: Segmentasi jaringan Docker 2-tier (`frontend-net` & `internal-net`), reverse proxy Nginx **TLS 1.2/1.3 + HSTS**, kebijakan UFW, klasifikasi data, audit rahasia **Gitleaks**, uji backup/restore PostgreSQL terukur, perbandingan risiko sebelum vs sesudah, logging keamanan terstruktur UTC JSONL + Fluent Bit, 4 aturan deteksi serangan yang disetel (*Precision 100%, Recall 100%*), 3 playbook respons insiden, BCP (RTO/RPO), dan laporan gladi tabletop.

---

## Daftar Isi
- [Fitur Utama `v0.3`](#fitur-utama-v03)
- [Arsitektur & Model Data Relasional](#arsitektur--model-data-relasional)
- [API REST v1 & Dokumentasi OpenAPI](#api-rest-v1--dokumentasi-openapi)
- [Komponen Kriptografi](#komponen-kriptografi)
- [Keamanan Aplikasi, Jaringan & Operasional](#keamanan-aplikasi-jaringan--operasional)
- [Tech Stack](#tech-stack)
- [Panduan Instalasi & Menjalankan Proyek](#panduan-instalasi--menjalankan-proyek)
- [Pengujian Otomatis & Simulasi Keamanan](#pengujian-otomatis--simulasi-keamanan)
- [Peta Dokumentasi Tugas 3](#peta-dokumentasi-tugas-3)

---

## Fitur Utama `v0.3`

1. **URL Security Analyzer & Signed Reports**:
   - Menganalisis protokol, TLD, pola *typosquatting*, kata kunci phishing, dan ekstensi berbahaya.
   - Mendukung penandatanganan digital **Ed25519** atas laporan hasil analisis (`POST /api/v1/analyses/sign`) yang dapat diverifikasi secara independen oleh pengguna maupun auditor pihak ketiga menggunakan kunci publik (`GET /api/v1/public-key` & `POST /api/v1/analyses/verify`).
2. **Relational History, Full CRUD & Cache Components (`/history`, `/history/[id]`)**:
   - Persistensi PostgreSQL dengan relasi `User` → `Analysis` → `AnalysisIndicator` (`onDelete: Cascade`).
   - Caching halaman katalog publik memakai `"use cache"`, `cacheLife("hours")`, `cacheTag("analyses")`, dan invalidasi mutasi dengan `revalidateTag("analyses", "max")`.
   - Kondisi antarmuka lengkap: `app/history/loading.tsx`, `app/history/error.tsx`, dan kartu cuaca real-time non-cached `components/KartuCuaca.tsx` di dalam `<Suspense>` (sumber Open-Meteo, timeout 3 detik, fallback aman jika layanan eksternal gagal).
3. **REST API v1 Terkontrak OpenAPI 3.1**:
   - Endpoint CRUD `/api/v1/analyses`, `/api/v1/analyses/[id]`, `/api/v1/cuaca`, `/api/v1/public-key`, `/api/v1/analyses/sign`, dan `/api/v1/analyses/verify`.
   - Galat dikembalikan dalam format `application/problem+json` (**RFC 9457**).
4. **Autentikasi Sesi Server-Side, RBAC & Proteksi IDOR/CSRF**:
   - Registrasi, login, logout, dan pencabutan sesi admin berbasis tabel `Session` di PostgreSQL (hash SHA-256 token 32-byte CSPRNG, cookie `HttpOnly + SameSite=Lax + Secure`, sandi **Scrypt**).
   - Tiga peran (`guest`, `user`, `admin`) ditegakkan langsung pada seluruh Server Actions (`app/actions/`) dan endpoint privat (`/api/analysis/**`) disertai pemeriksaan kepemilikan `userId` dan validasi CSRF berbasis `APP_ORIGIN`.

---

## Arsitektur & Model Data Relasional

Model relasional utama pada [`prisma/schema.prisma`](prisma/schema.prisma):

```text
User (1) ──────< (*) Session          (tokenHash @unique, expiresAt, revokedAt, onDelete: Cascade)
  │
  │ (1)
  ▼ (*)
Analysis                              (id UUID, url, riskScore, isSafe, recommendation, sha256, hmac, encryptedNotes [AEAD], userId)
  │
  │ (1)
  ▼ (*) (onDelete: Cascade)
AnalysisIndicator                     (id UUID, analysisId FK, type, status, isAlert, detail)
```

---

## API REST v1 & Dokumentasi OpenAPI

- Spesifikasi OpenAPI 3.1: [`docs/api/openapi.yaml`](docs/api/openapi.yaml)
- Dokumentasi HTML statis (Redocly): [`docs/api/index.html`](docs/api/index.html)

| Method & Path | Fungsi | Format Galat |
| :--- | :--- | :--- |
| `GET /api/v1/analyses` | Daftar analisis dengan paginasi, filter `isSafe`/`cari`, dan pengurutan | RFC 9457 (`400`) |
| `POST /api/v1/analyses` | Membuat record analisis baru (header `Location` + `revalidateTag`) | RFC 9457 (`400`/`422`) |
| `GET /api/v1/analyses/[id]` | Detail analisis berdasarkan UUID | RFC 9457 (`400`/`404`) |
| `PATCH /api/v1/analyses/[id]` | Pembaruan parsial `riskScore`, `isSafe`, `recommendation`, `encryptedNotes` | RFC 9457 (`400`/`404`/`422`) |
| `DELETE /api/v1/analyses/[id]` | Menghapus analisis & indikator terkait (`204 No Content`) | RFC 9457 (`400`/`404`) |
| `GET /api/v1/cuaca` | Mengambil suhu real-time Open-Meteo (`Cache-Control: no-store`) | RFC 9457 (`503`) |
| `GET /api/v1/public-key` | Publikasi kunci publik Ed25519 SPKI PEM, `activeKeyId`, & status lifecycle | JSON (`200`) |
| `POST /api/v1/analyses/sign` | Menganalisis URL & menandatangani laporan memakai kunci privat Ed25519 | JSON (`200`/`400`/`422`) |
| `POST /api/v1/analyses/verify` | Memverifikasi tanda tangan Ed25519 laporan secara *fail-closed* | JSON (`200`/`400`/`422`) |

---

## Komponen Kriptografi

| Primitif | Algoritma / Standar | Implementasi | Tujuan Keamanan |
| :--- | :--- | :--- | :--- |
| **Fingerprint** | SHA-256 (FIPS 180-4) | [`lib/crypto/hash.ts`](lib/crypto/hash.ts) | Fingerprint deterministik 64-hex dari URL |
| **MAC Internal** | HMAC-SHA-256 (RFC 2104) | [`lib/crypto/hmac.ts`](lib/crypto/hmac.ts) | Integritas internal hasil analisis |
| **AEAD** | AES-256-GCM (NIST SP 800-38D) | [`lib/crypto/aead.ts`](lib/crypto/aead.ts) | Kerahasiaan & integritas `encryptedNotes` (`enc:v1:<iv>:<tag>:<ct>`, AAD per UUID) |
| **Tanda Tangan Digital** | **Ed25519 (RFC 8032)** | [`lib/crypto/signature.ts`](lib/crypto/signature.ts) | Verifikasi keaslian & anti-penyangkalan laporan analisis oleh pihak ketiga |
| **Manajemen Kunci** | 4-Phase Key Lifecycle | [`lib/crypto/key-lifecycle.ts`](lib/crypto/key-lifecycle.ts) | Pembangkitan CSPRNG, rotasi *zero-downtime*, pencabutan, zeroisasi `Buffer.fill(0)`, dan `handleKeyCompromise` |
| **Password Hashing** | Scrypt (`N=16384, r=8, p=1`) | [`lib/auth/password.ts`](lib/auth/password.ts) | Hashing sandi lambat + 16-byte CSPRNG salt + `timingSafeEqual` |

---

## Keamanan Aplikasi, Jaringan & Operasional

- **Keamanan Aplikasi (`docs/keamanan.md`)**: Server-side session PostgreSQL, RBAC 3 peran, proteksi IDOR (termasuk `AnalysisIndicator` & data warisan `userId = null`), CSRF berbasis `APP_ORIGIN`, pemetaan 7 kategori OWASP Top 10:2025.
- **Jaringan, Firewall & TLS**: Reverse proxy Nginx ([`deploy/nginx/cybershield.conf`](deploy/nginx/cybershield.conf)) memaksa **TLS 1.2/1.3 + HSTS** dan HTTP→HTTPS 301; layanan `app`, `migrator`, dan `db` terisolasi penuh di `internal-net` (`internal: true`, tanpa port publik ke host); kontainer non-root `uid=1001`, `read_only: true`, `cap_drop: [ALL]`, `no-new-privileges:true`.
- **Logging, Deteksi & Respons Insiden**: Logger keamanan UTC JSONL teredaksi ([`lib/logging/security-logger.ts`](lib/logging/security-logger.ts)), Fluent Bit terpusat ([`deploy/logging/fluent-bit.conf`](deploy/logging/fluent-bit.conf)), 4 aturan deteksi (`RULE-01` s.d. `RULE-04`), 3 playbook (`security/playbooks/`), BCP (`security/bcp.md`), dan gladi tabletop (`security/tabletop-report.md`).

---

## Tech Stack

- **Framework**: Next.js `16.3.8` (App Router, Cache Components) & React `19.2.8`
- **Database & ORM**: PostgreSQL `18` & Prisma `7.10.1` (`@prisma/adapter-pg`)
- **Validasi & Spesifikasi**: Zod `4.6.7`, OpenAPI `3.1`, Redocly CLI
- **Kriptografi & Auth**: Node.js `node:crypto` (Ed25519, Scrypt, SHA-256, `timingSafeEqual`) & Web Crypto API (AES-256-GCM, HMAC-SHA-256)
- **Pengujian**: Vitest `3.2.7` + `vite-tsconfig-paths` + `dotenv-cli`
- **Kontainer & Keamanan**: Docker Compose, Nginx TLS Proxy, Fluent Bit, Trivy, Gitleaks

---

## Panduan Instalasi & Menjalankan Proyek

### 1. Clone & Instalasi Dependensi
```bash
git clone https://github.com/silvi1206/105224001-CyberShield.git
cd 105224001-CyberShield
npm install
```

### 2. Konfigurasi Lingkungan (Jangan Commit File `.env*`)
Salin `.env.example` menjadi `.env` (untuk aplikasi) dan `.env.test` (untuk pengujian terisolasi pada basis data `produk_test`):
```bash
cp .env.example .env
cp .env.example .env.test
```

Variabel lingkungan yang digunakan (lihat [`.env.example`](.env.example)):
```env
DATABASE_URL="postgresql://<user>:<password>@localhost:5432/cybershield?schema=public"
AEAD_ENCRYPTION_KEY_HEX="<generate-64-hex-with-csprng>"
SESSION_SECRET="<generate-random-secret>"
APP_ORIGIN="http://localhost:3000"
CUACA_API_URL="https://api.open-meteo.com/v1/forecast"
SIGNING_PRIVATE_KEY_PEM=""
SIGNING_PUBLIC_KEY_PEM=""
```
> Untuk membangkitkan kunci AEAD 256-bit secara aman, gunakan: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

### 3. Migrasi Database & Menjalankan Aplikasi
```bash
# Migrasi basis data pengembangan
npm run prisma:migrate

# Migrasi basis data uji terisolasi (produk_test)
npm run db:test
npx prisma generate

# Jalankan server pengembangan
npm run dev
```

### 4. Menjalankan Stack Produksi Terisolasi (Docker Compose + Nginx TLS)
```bash
docker compose up --build -d
```

---

## Pengujian Otomatis & Simulasi Keamanan

Seluruh uji Vitest dijalankan terhadap basis data uji terisolasi **`produk_test`** (tidak menyentuh data pengembangan):

```bash
# 1. Jalankan seluruh suite pengujian API, layanan eksternal, kriptografi & keamanan
npm run test:run

# 2. Pemeriksaan tipe TypeScript & linter ESLint
npx tsc --noEmit
npm run lint

# 3. Validasi kontrak OpenAPI 3.1
npx @redocly/cli lint docs/api/openapi.yaml

# 4. Demo end-to-end tanda tangan digital Ed25519
node scripts/crypto/demo-ed25519.mjs

# 5. Simulasi serangan & evaluasi aturan deteksi (baseline vs tuned)
node security/detection/simulate-attacks.mjs
```

---

## Peta Dokumentasi Tugas 3

### A. Pengembangan Aplikasi Web (`v0.3`)
- [`docs/api/openapi.yaml`](docs/api/openapi.yaml) & [`docs/api/index.html`](docs/api/index.html) — Spesifikasi OpenAPI 3.1 & dokumentasi API statis
- [`docs/api/rancangan-api.md`](docs/api/rancangan-api.md) — Rancangan API REST, layanan eksternal & kontrak antarmuka
- [`docs/api/rancangan-autentikasi-dan-akses.md`](docs/api/rancangan-autentikasi-dan-akses.md) — Matriks akses & rancangan autentikasi
- [`docs/api/pengujian-manual.md`](docs/api/pengujian-manual.md) — Panduan pengujian manual endpoint
- [`docs/keamanan.md`](docs/keamanan.md) — Dokumentasi keamanan aplikasi, OWASP Top 10:2025, hasil uji & risiko tersisa

### B. Kriptografi (`v0.3`)
- [`docs/kriptografi/checkpoint-1-public-key.md`](docs/kriptografi/checkpoint-1-public-key.md) — Integrasi kunci publik Ed25519 & tabel peran kunci
- [`docs/kriptografi/checkpoint-2-main-flow.md`](docs/kriptografi/checkpoint-2-main-flow.md) — Integrasi alur utama, verifikasi keaslian kunci publik & 10 skenario uji
- [`docs/kriptografi/rancangan-fitur-bagian-b.md`](docs/kriptografi/rancangan-fitur-bagian-b.md) — Rancangan fitur pengguna, ancaman, asumsi, batasan & bukti manfaat
- [`KEPUTUSAN.md`](KEPUTUSAN.md) — Keputusan kriptografi, perbandingan 3 alternatif, konsekuensi & *review triggers*
- [`AI_LOG.md`](AI_LOG.md) — Catatan lengkap pemanfaatan AI Milestone 1–3

### C. Keamanan Komputasi dan Siber (`sec-0.3`)
- [`security/firewall-rules.md`](security/firewall-rules.md), [`security/scan-before.txt`](security/scan-before.txt), [`security/scan-after.txt`](security/scan-after.txt), [`security/tls-check.txt`](security/tls-check.txt) — Firewall, segmentasi jaringan & verifikasi TLS 1.2/1.3 + HSTS
- [`security/data-classification.md`](security/data-classification.md), [`security/secrets.md`](security/secrets.md), [`security/gitleaks.json`](security/gitleaks.json), [`security/backup-restore.md`](security/backup-restore.md) — Klasifikasi data, kebersihan rahasia & uji restore terukur
- [`security/risk-comparison.md`](security/risk-comparison.md) — Perbandingan hasil uji sebelum vs sesudah terhadap risiko prioritas
- [`security/alerts-analysis.md`](security/alerts-analysis.md) & [`security/detection/`](security/detection/) — Logging terpusat, 4 aturan deteksi, simulasi & tuning alert
- [`security/playbooks/`](security/playbooks/), [`security/bcp.md`](security/bcp.md), [`security/tabletop-report.md`](security/tabletop-report.md) — Playbook insiden, BCP (RTO/RPO) & laporan gladi tabletop
- [`security/container-hardening.md`](security/container-hardening.md) & [`security/image-scanning.md`](security/image-scanning.md) — Hardening container, Trivy scan & SBOM CycloneDX 1.7
