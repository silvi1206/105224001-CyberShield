# AI_LOG — Catatan Penggunaan Kecerdasan Buatan (AI) pada CyberShield

## 1. Ikhtisar Penggunaan AI

Pengembangan CyberShield pada **Milestone 1 (v0.1)** dan **Milestone 2 (v0.2)** memanfaatkan AI (*Large Language Model Assistant*) sebagai rekan berpasangan (*pair programmer*) untuk analisis kebutuhan, perancangan arsitektur, akselerasi implementasi kode, penyusunan skenario pengujian otomatis, dan penulisan dokumentasi teknis.

Prinsip utama yang dipegang teguh:
- **Human Oversight**: Seluruh keputusan arsitektur, parameter algoritma, penanganan data sensitif, dan penerimaan fungsional diverifikasi secara langsung oleh pengembang.
- **No Secret Injection**: AI dilarang keras menyematkan secret, credential, private key, atau informasi sensitif secara hardcoded ke dalam source code.
- **Evidence-Based Validation**: Setiap output kode dari AI wajib diverifikasi melalui build compiler (`tsc`), linter (`eslint`), dan suite pengujian otomatis (`vitest`).

---

## 2. Kontribusi AI pada Milestone 1 (v0.1)

Pada Milestone 1, AI digunakan sebagai alat bantu untuk:
1. **Perancangan Kriptografi Dasar**:
   - SHA-256 untuk fingerprint URL (`lib/crypto/hash.ts`).
   - HMAC-SHA-256 untuk integritas hasil analisis pada client runtime (`lib/crypto/hmac.ts`).
2. **Penyusunan Pengujian Awal**:
   - 4 skenario test hash (`lib/crypto/test/hash.test.ts`).
   - 4 skenario test HMAC (`lib/crypto/test/hmac.test.ts`).
3. **Dokumentasi Awal**:
   - Menjelaskan representasi data, encoding UTF-8, dan konversi hexadecimal.

---

## 3. Kontribusi AI pada Milestone 2 (v0.2)

Pada Milestone 2, cakupan diperluas mencakup pemenuhan target tiga mata kuliah secara komprehensif:

### A. Mata Kuliah Pengembangan Aplikasi Web (PAW)
- **Desain Skema Relasional**: Membantu merancang skema relasional 1-ke-banyak antara `Analysis` dan `AnalysisIndicator` dengan `onDelete: Cascade` pada [`prisma/schema.prisma`](file:///d:/Project%20CyberShield/cybershield/prisma/schema.prisma).
- **Automasi Seeding**: Menyusun skrip seeding idempoten [`prisma/seed.ts`](file:///d:/Project%20CyberShield/cybershield/prisma/seed.ts) menggunakan data sintetik realistis dan Node.js crypto primitives.
- **Server Actions & Validasi Zod**:
  - Mengimplementasikan skema validasi ketat per-field di [`lib/validation.ts`](file:///d:/Project%20CyberShield/cybershield/lib/validation.ts).
  - Mengimplementasikan Server Actions lengkap (CRUD) di [`app/actions/analysis.ts`](file:///d:/Project%20CyberShield/cybershield/app/actions/analysis.ts) dan [`app/actions/indicators.ts`](file:///d:/Project%20CyberShield/cybershield/app/actions/indicators.ts).
- **Pengembangan UI Relasional**:
  - Halaman riwayat terpusat di [`app/history/page.tsx`](file:///d:/Project%20CyberShield/cybershield/app/history/page.tsx) dengan visual tema dusty pink, statistik indikator, pencarian, dan filtering.
  - Halaman detail relasional di [`app/history/[id]/page.tsx`](file:///d:/Project%20CyberShield/cybershield/app/history/[id]/page.tsx) dengan form edit analisis dan manajemen indikator (tambah, edit status, hapus).
- **Penyusunan Automated Test Suite Web**:
  - 12 skenario pengujian relasional dan validasi Zod pada [`test/web-crud.test.ts`](file:///d:/Project%20CyberShield/cybershield/test/web-crud.test.ts).

### B. Mata Kuliah Kriptografi
- **Implementasi Authenticated Encryption with Associated Data (AEAD)**:
  - Merancang modul [`lib/crypto/aead.ts`](file:///d:/Project%20CyberShield/cybershield/lib/crypto/aead.ts) berbasis AES-256-GCM standar NIST SP 800-38D.
  - Implementasi IV 96-bit unik dari CSPRNG Web Crypto API per operasi enkripsi.
  - Autentikasi integritas data kontekstual (AAD) dan mekanisme *fail-closed* saat tag atau ciphertext dirusak.
  - **Integrasi Penuh ke Persistensi Basis Data (`encryptedNotes`)**: Menghubungkan fungsi `encryptNote` dan `decryptNote` ke Server Actions (`app/actions/analysis.ts`) dan API Routes (`app/api/analysis/route.ts`).
  - **Format Penyimpanan Berversi**: Menerapkan format `enc:v1:<ivHex>:<tagHex>:<ciphertextHex>` dengan AAD deterministik `analysis:${analysisId}:encryptedNotes`.
  - **Skrip Backfill & Migrasi Data Warisan**: Membuat `prisma/backfill-notes.ts` untuk mengonversi data plaintext lama ke format `enc:v1:` secara aman tanpa menghapus data.
  - **Penyempurnaan Seeding**: Memperbarui `prisma/seed.ts` agar menyimpan catatan awal dalam kondisi terenkripsi AES-256-GCM.
  - **Remediasi & Prosedur Rotasi Kunci**: Mengidentifikasi dan membersihkan string kunci fallback hardcoded, menyusun skrip rotasi atomik `prisma/rotate-key.ts`, memensiunkan kunci lama dan menghasilkan kunci baru CSPRNG di `.env`, serta menyusun test suite rotasi `test/aead-rotation.test.ts`.
- **Penyempurnaan HMAC & Ekspor-Impor Kunci**:
  - Serialisasi format hex untuk kunci kriptografi di environment variables (`AEAD_ENCRYPTION_KEY_HEX`).
  - Template konfigurasi aman pada [`.env.example`](file:///d:/Project%20CyberShield/cybershield/.env.example).
- **Penyusunan Dokumen Keputusan & Pengujian**:
  - Penyusunan log pertimbangan arsitektur pada [`KEPUTUSAN.md`](file:///d:/Project%20CyberShield/cybershield/KEPUTUSAN.md).
  - 6 skenario automated unit testing AEAD pada [`lib/crypto/test/aead.test.ts`](file:///d:/Project%20CyberShield/cybershield/lib/crypto/test/aead.test.ts).
  - 10 skenario automated integration testing pada [`test/aead-integration.test.ts`](file:///d:/Project%20CyberShield/cybershield/test/aead-integration.test.ts) yang memverifikasi round-trip, CSPRNG nonce, fail-closed, penolakan plaintext lama, dan bukti raw ciphertext di PostgreSQL.

### C. Mata Kuliah Keamanan Komputasi dan Siber (KKS)
- **Implementasi Autentikasi Pengguna & Manajemen Sesi Kriptografis**:
  - Model entitas `User` dan relasi relasional opsional pada tabel `Analysis` (`userId`) di [`prisma/schema.prisma`](file:///d:/Project%20CyberShield/cybershield/prisma/schema.prisma).
  - Manajemen sesi berbasis signed token HMAC-SHA-256 dengan timing-safe verification dan cookie HTTP-only pada [`lib/auth/session.ts`](file:///d:/Project%20CyberShield/cybershield/lib/auth/session.ts).
  - Server Actions pendaftaran, login, logout, dan verifikasi sesi pada [`app/actions/auth.ts`](file:///d:/Project%20CyberShield/cybershield/app/actions/auth.ts).
  - REST API Routes untuk autentikasi di [`app/api/auth/`](file:///d:/Project%20CyberShield/cybershield/app/api/auth/).
  - Halaman antarmuka pengguna [`app/login/page.tsx`](file:///d:/Project%20CyberShield/cybershield/app/login/page.tsx) dan [`app/register/page.tsx`](file:///d:/Project%20CyberShield/cybershield/app/register/page.tsx) dengan quick demo switcher dan tema dusty pink.
- **Role-Based Access Control (RBAC) & Isolasi Data**:
  - Penegakan matriks hak akses 3 peran (`guest`, `user`, `admin`) pada seluruh Server Actions dan Route Handlers.
  - **Pencegahan IDOR (Insecure Direct Object Reference)**: Memastikan user hanya dapat mengakses data miliknya sendiri.
- **Slow Password Hashing**:
  - Implementasi fungsi hashing password lambat tahan GPU/ASIC menggunakan algoritma Scrypt (N=16384, r=8, p=1) dengan salt 16-byte dari CSPRNG dan komparasi waktu konstan `timingSafeEqual` pada [`lib/auth/password.ts`](file:///d:/Project%20CyberShield/cybershield/lib/auth/password.ts).
- **Pengujian Keamanan Perangkat Lunak**:
  - 9 skenario automated unit testing RBAC & Scrypt pada [`test/security.test.ts`](file:///d:/Project%20CyberShield/cybershield/test/security.test.ts).
  - 27 skenario automated integration testing pada [`test/rbac-auth.test.ts`](file:///d:/Project%20CyberShield/cybershield/test/rbac-auth.test.ts) yang menguji sesi, login/register, penolakan 403, dan proteksi IDOR.
- **Container Hardening & Orchestration**:
  - Multi-stage [`Dockerfile`](file:///d:/Project%20CyberShield/cybershield/Dockerfile) dengan non-root user (`nextjs:1001`), `dumb-init`, dan pembersihan attack surface.
  - Hardened [`docker-compose.yml`](file:///d:/Project%20CyberShield/cybershield/docker-compose.yml) dengan `cap_drop: [ALL]`, `no-new-privileges: true`, resource limits, dan isolasi jaringan PostgreSQL (port 5432 tidak diekspos ke host).
- **Dokumentasi Hardening, Scanning & SBOM**:
  - Penyusunan panduan VM hardening SSH & Lynis di [`security/vm-hardening.md`](file:///d:/Project%20CyberShield/cybershield/security/vm-hardening.md).
  - Penyusunan panduan container hardening di [`security/container-hardening.md`](file:///d:/Project%20CyberShield/cybershield/security/container-hardening.md).
  - Panduan pemindaian Trivy di [`security/image-scanning.md`](file:///d:/Project%20CyberShield/cybershield/security/image-scanning.md).
  - Template artefak scan dan CycloneDX 1.5 JSON SBOM di [`security/evidence/`](file:///d:/Project%20CyberShield/cybershield/security/evidence/).

### D. Implementasi Server-Side Session Management & Proteksi CSRF (Post-Audit Hardening)
- **Model Basis Data `Session`**:
  - Penambahan entitas `Session` pada [`prisma/schema.prisma`](file:///d:/Project%20CyberShield/cybershield/prisma/schema.prisma) dengan foreign key ke `User` (`onDelete: Cascade`), index `tokenHash`, `userId`, dan `expiresAt`.
  - Migrasi terkontrol Prisma (`20261107122000_add_session_model`) dengan persistensi penuh terhadap seluruh data existing.
- **Penyimpanan Token Kriptografis Zero-Trust**:
  - Pembangkitan token 32-byte acak dari CSPRNG (`randomBytes(32).toString('hex')`).
  - Penyimpanan eksklusif hash SHA-256 di PostgreSQL; token mentah tidak pernah masuk ke basis data.
  - Pengiriman token mentah hanya via HttpOnly, Secure, SameSite=Lax cookie.
- **Siklus Hidup Sesi & Pencabutan (Revocation)**:
  - Validasi sesi database per-request dengan verifikasi status pencabutan (`revokedAt`), masa berlaku (`expiresAt`), dan eksistensi user aktif.
  - Alur logout atomik yang menandai `revokedAt = new Date()` di database dan menghapus cookie klien.
  - Mekanisme pencabutan sesi oleh administrator (`revokeUserSessionsAction`).
- **Proteksi CSRF untuk API Routes Mutasi**:
  - Validasi kesesuaian header `Origin` vs `Host` pada modul [`lib/auth/csrf.ts`](file:///d:/Project%20CyberShield/cybershield/lib/auth/csrf.ts) untuk seluruh rute API mutasi (POST, PATCH, DELETE).
- **Pengujian & Dokumentasi**:
  - 13 skenario automated test siklus hidup sesi dan CSRF (`SESS-01` s/d `SESS-13`) pada [`test/rbac-auth.test.ts`](file:///d:/Project%20CyberShield/cybershield/test/rbac-auth.test.ts).
  - Laporan implementasi lengkap pada [`docs/milestone-2/SESSION-IMPLEMENTATION-REPORT.md`](file:///d:/Project%20CyberShield/cybershield/docs/milestone-2/SESSION-IMPLEMENTATION-REPORT.md).

---

## 4. Kontribusi AI pada Milestone 3 / Tugas 3 (`v0.3` & `sec-0.3`)

Pada Milestone 3, AI digunakan sebagai asisten pengembangan, perancangan dokumentasi teknis, dan verifikasi otomatis untuk ketiga mata kuliah terpadu:

### A. Pengembangan Aplikasi Web (`v0.3`)
- **REST API v1 & OpenAPI 3.1**: Merancang dan mengimplementasikan 5 endpoint CRUD `/api/v1/analyses` & `/api/v1/analyses/[id]` plus `/api/v1/cuaca` dengan respons galat terstandar **RFC 9457 Problem Details** (`lib/api/problem.ts`), spesifikasi [`docs/api/openapi.yaml`](docs/api/openapi.yaml), dan dokumentasi statis Redocly [`docs/api/index.html`](docs/api/index.html).
- **Layanan Eksternal & Cache Components**: Integrasi Open-Meteo (`lib/eksternal/cuaca.ts`) dengan `server-only`, timeout 3 detik (`AbortSignal.timeout`), validasi Zod, fallback aman, `<Suspense>` (`components/KartuCuaca.tsx`), `loading.tsx`, `error.tsx`, serta Next.js Cache Components (`"use cache"`, `cacheLife("hours")`, `cacheTag("analyses")`, `revalidateTag("analyses", "max")`).
- **Pengujian API & Keamanan Terisolasi**: Menyusun konfigurasi [`vitest.config.mts`](vitest.config.mts) yang menargetkan basis data uji terpisah `produk_test`, suite uji API (`tests/api/*.test.ts`, `tests/eksternal/cuaca.test.ts`), suite uji keamanan RBAC/IDOR/sesi/CSRF (`tests/security/authz-security.test.ts`), serta laporan [`docs/keamanan.md`](docs/keamanan.md).

### B. Kriptografi (`v0.3`)
- **Tanda Tangan Digital Kunci Publik Ed25519 (RFC 8032)**: Mengimplementasikan [`lib/crypto/signature.ts`](lib/crypto/signature.ts) dengan kanonisasi JSON deterministik dan verifikasi *fail-closed*, serta mengintegrasikannya ke alur utama melalui `/api/v1/public-key`, `/api/v1/analyses/sign`, dan `/api/v1/analyses/verify`.
- **Manajemen Siklus Hidup Kunci & Kompromi**: Mengimplementasikan [`lib/crypto/key-lifecycle.ts`](lib/crypto/key-lifecycle.ts) (`KeyLifecycleManager`: `active` → `verify_only` → `revoked` → `destroyed` via `Buffer.fill(0)`, ditambah `handleKeyCompromise`), 10 skenario uji otomatis (`SIG-01` s.d. `SIG-10` di `tests/crypto/signature.test.ts`), skrip demo `scripts/crypto/demo-ed25519.mjs`, dokumen [`docs/kriptografi/rancangan-fitur-bagian-b.md`](docs/kriptografi/rancangan-fitur-bagian-b.md), dan pembaruan [`KEPUTUSAN.md`](KEPUTUSAN.md).

### C. Keamanan Komputasi dan Siber (`sec-0.3`)
- **Segmentasi Jaringan, Firewall & TLS**: Memperbarui [`docker-compose.yml`](docker-compose.yml) (2 jaringan: `frontend-net` untuk `proxy` Nginx 80/443 dan `internal-net` `internal: true` untuk `app`/`migrator`/`db`), [`deploy/nginx/cybershield.conf`](deploy/nginx/cybershield.conf) (TLS 1.2/1.3 + HSTS), serta bukti uji OpenSSL [`security/tls-check.txt`](security/tls-check.txt) dan [`security/firewall-rules.md`](security/firewall-rules.md).
- **Data Classification, Secrets Scan & Backup/Restore**: Menyusun [`security/data-classification.md`](security/data-classification.md), [`security/secrets.md`](security/secrets.md), pemindaian nyata `gitleaks` ([`security/gitleaks.json`](security/gitleaks.json)), uji backup/restore PostgreSQL 18 terukur ([`security/backup-restore.md`](security/backup-restore.md)), serta perbandingan risiko sebelum vs sesudah ([`security/risk-comparison.md`](security/risk-comparison.md)).
- **Logging Terpusat, Deteksi, Tuning & Incident Response**: Mengimplementasikan [`lib/logging/security-logger.ts`](lib/logging/security-logger.ts), [`deploy/logging/fluent-bit.conf`](deploy/logging/fluent-bit.conf), 4 aturan deteksi + engine & skrip simulasi (`security/detection/`), tuning aturan (`Precision 66,7% -> 100%`, `Recall 100%`), 3 playbook insiden (`security/playbooks/`), [`security/bcp.md`](security/bcp.md), dan [`security/tabletop-report.md`](security/tabletop-report.md).

---

## 5. Hasil Verifikasi Akhir (`v0.3` / `sec-0.3`)

Seluruh kode dan dokumentasi yang disusun dengan bantuan AI telah diverifikasi langsung melalui eksekusi lokal:

| Perintah Verifikasi | Status | Keterangan |
| :--- | :---: | :--- |
| `npx tsc --noEmit` | **PASS** | 0 error kompilasi TypeScript |
| `npm run lint` | **PASS** | 0 error, 0 warning ESLint |
| `npm run test:run` | **PASS** | 6 test files, 43 tests lulus 100% pada DB terisolasi `produk_test` |
| `npx @redocly/cli lint docs/api/openapi.yaml` | **PASS** | Valid (exit code 0, 1 warning non-blocking `operation-4xx-response`) |
| `node scripts/crypto/demo-ed25519.mjs` | **PASS** | Demo penandatanganan, verifikasi valid, dan deteksi tampering Ed25519 lulus |
| `node security/detection/simulate-attacks.mjs` | **PASS** | Baseline 6 alert (4 TP, 2 FP) → Tuned 4 alert (4 TP, 0 FP, Precision 100%, Recall 100%) |
| `gitleaks git` (commit Tugas 3) | **PASS** | 0 kebocoran secret pada seluruh commit Tugas 3 |

---

## 6. Ringkasan Peran AI

AI bertindak sebagai akselerator teknis untuk draf implementasi, pengujian otomatis, dan dokumentasi terstruktur. Seluruh keputusan keamanan, verifikasi hasil uji nyata, pemisahan basis data uji (`produk_test`), dan pengelolaan rahasia tetap berada sepenuhnya di bawah kendali dan validasi pengembang CyberShield.
