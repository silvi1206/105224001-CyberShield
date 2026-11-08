# LAPORAN AUDIT AWAL CYBERSHIELD MILESTONE 2 (v0.2)

Tanggal Audit: 7 November 2026  
Auditor: Automated Agentic Assistant (Antigravity)  
Target: Repositori CyberShield (Transisi Milestone 1 ke Milestone 2)

---

## 1. Ringkasan Kondisi Project

CyberShield merupakan platform web security scanner yang dikembangkan sebagai prototipe edukatif dan analitis untuk mendeteksi potensi URL phishing dan malware. Pada Milestone 1 (v0.1), sistem berfokus pada client-side rule-based analysis, visualisasi risk score, evaluasi indikator keamanan, serta implementasi dasar fungsi kriptografi integritas (SHA-256 fingerprint dan HMAC-SHA-256).

Selama kegiatan praktikum lanjutan, repositori telah mengalami beberapa penambahan:
1. Modul dynamic routing demo (`app/latihan-routing/` dan `app/analyze/[id]/`).
2. Inisialisasi awal Prisma ORM v7 dengan PostgreSQL (`prisma/schema.prisma` dengan model tunggal `Analysis`).
3. Rute API awal (`app/api/analysis/route.ts` dan `app/api/analysis/[id]/route.ts`).
4. Halaman riwayat awal (`app/history/page.tsx`).

Namun, untuk memenuhi seluruh kriteria kelulusan **Milestone 2 (v0.2)** pada tiga mata kuliah (Pengembangan Aplikasi Web, Kriptografi, serta Keamanan Komputasi dan Siber), masih diperlukan penyesuaian arsitektural dan implementasi menyeluruh.

---

## 2. Struktur Project Aktual

```text
cybershield/
├── app/
│   ├── about/
│   │   └── page.tsx
│   ├── analyze/
│   │   ├── [id]/
│   │   │   └── page.tsx
│   │   └── page.tsx
│   ├── api/
│   │   └── analysis/
│   │       ├── [id]/
│   │       │   └── route.ts
│   │       └── route.ts
│   ├── history/
│   │   └── page.tsx
│   ├── latihan-routing/
│   │   ├── [id]/
│   │   │   └── page.tsx
│   │   └── page.tsx
│   ├── favicon.ico
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx
├── components/
│   ├── AnalysisResult.tsx
│   ├── FeatureCard.tsx
│   ├── Footer.tsx
│   ├── HeroSection.tsx
│   ├── Navbar.tsx
│   ├── RiskScore.tsx
│   ├── SampleUrl.tsx
│   ├── SecurityIndicator.tsx
│   └── UrlAnalyzer.tsx
├── data/
│   └── latihan-routing.ts
├── docs/
│   └── milestone-1/
├── lib/
│   ├── crypto/
│   │   ├── test/
│   │   │   ├── hash.test.ts
│   │   │   └── hmac.test.ts
│   │   ├── hash.ts
│   │   └── hmac.ts
│   ├── prisma.ts
│   ├── url-analyzer.ts
│   └── validation.ts
├── prisma/
│   ├── migrations/
│   │   └── 20261030093540_init/
│   │       └── migration.sql
│   ├── migration_lock.toml
│   └── schema.prisma
├── security/
│   ├── asset-inventory.md
│   ├── dfd.md
│   ├── risk-register.md
│   ├── security-controls.md
│   └── threat-model.md
├── .env
├── .gitignore
├── AI_LOG.md
├── package.json
├── prisma.config.ts
├── README.md
└── tsconfig.json
```

---

## 3. Teknologi dan Versi

| Komponen | Versi Terdeteksi | Catatan |
|---|---|---|
| Node.js | v24.21.0 | Lingkungan runtime dev |
| npm | 11.19.0 | Package manager |
| Next.js | 16.3.8 | App Router, Server Components, Turbopack |
| React / React-DOM | 19.2.8 | Versi React terbaru |
| TypeScript | 5.x | Strict mode aktif |
| Prisma ORM | 7.10.1 | Menggunakan `@prisma/client` dan `@prisma/adapter-pg` |
| Driver PostgreSQL | `pg` 8.23.1 | Node-postgres pool adapter |
| Zod | 4.6.7 | Skema validasi runtime data |
| Tailwind CSS | 4.x (`@tailwindcss/postcss`) | CSS engine modern |
| Vitest | 3.2.7 | Test runner automated unit/integration |

---

## 4. Hasil Audit Detail Berdasarkan Domain

### 4.1 Pengembangan Aplikasi Web (PAW)
- **Status Database:** PostgreSQL lokal (port 5432) terhubung dengan nama database `cybershield`. Status migration menunjukkan 1 migration aktif (`20261030093540_init`).
- **Status Entitas:** Saat ini hanya ada **SATU entitas** (`Analysis`). Entitas kedua yang berelasi (`AnalysisIndicator`) **BELUM TERSEDIA**.
- **Server Actions:** Belum ada Server Actions yang diimplementasikan; operasi simpan data saat ini masih mengandalkan client-side fetch ke API Route.
- **CRUD UI:** Antarmuka `/history` hanya mendukung operasi READ (daftar riwayat). Operasi CREATE hanya terhubung parsial dari formulir `/analyze`, sedangkan UPDATE dan DELETE belum tersedia di UI.
- **Prisma Seed:** Belum ada file `prisma/seed.ts` atau data sintetis awal yang konsisten.

### 4.2 Kriptografi
- **Status Implementasi:** `lib/crypto/hash.ts` (SHA-256) dan `lib/crypto/hmac.ts` (HMAC-SHA-256) telah memiliki 8 unit test yang berjalan dengan baik.
- **Kelemahan Key Management:** Kunci HMAC masih digenerate per sesi runtime di browser/komponen dan belum memanfaatkan secret key terkelola di server (`HMAC_SECRET_KEY`) dari environment variable.
- **AEAD (Kerahasiaan + Integritas):** Belum ada implementasi **AES-256-GCM** sebagai primitif AEAD modern terstandarisasi untuk melindungi kerahasiaan payload analisis/catatan sensitif.
- **Dokumentasi Kriptografi:** Belum ada `KEPUTUSAN.md` dan dokumentasi pengujian formal Milestone 2 (`docs/milestone-2/crypto-testing.md`).

### 4.3 Keamanan Komputasi dan Siber (KKS)
- **Access Control (RBAC):** Belum ada otorisasi berbasis peran (Guest, User, Admin) untuk membatasi operasi modifikasi data atau pembacaan data privat.
- **Password Hashing:** Belum ada modul hashing password yang lambat (slow hashing) seperti bcrypt/argon2/scrypt beserta pengujian verifikasi password benar vs salah.
- **Kontainerisasi & Hardening:** Belum ada `Dockerfile` multi-stage (non-root) dan `docker-compose.yml` dengan isolasi jaringan dan pembatasan kapabilitas Linux.
- **Dokumentasi & Bukti Keamanan:** Berkas checklist dan panduan VM Hardening, Container Hardening, Image Scanning (Trivy), serta SBOM (CycloneDX) belum disusun di folder `security/`.

---

## 5. Hasil Baseline Testing

Pemeriksaan awal dilakukan sebelum melakukan perubahan kode:

1. **Pemeriksaan TypeScript (`npx tsc --noEmit`):**  
   - Status: **PASS** (Exit code: 0)  
   - Catatan: Tidak ada kesalahan pengetikan tipe data.
2. **Pemeriksaan Lint (`npm run lint`):**  
   - Status: **PASS dengan 2 Peringatan** (Exit code: 0)  
   - Catatan: Variabel unused `e` pada `app/history/page.tsx:37` dan `components/UrlAnalyzer.tsx:88`.
3. **Pengujian Unit Otomatis (`npm test`):**  
   - Status: **PASS** (Exit code: 0)  
   - Catatan: 2 berkas pengujian, 8 tes lolos (`hash.test.ts` dan `hmac.test.ts`).
4. **Pemeriksaan Build Produksi (`npm run build`):**  
   - Status: **PASS** (Exit code: 0)  
   - Catatan: 19 rute teroptimasi tanpa kendala kompilasi.
5. **Konektivitas Database (`npx prisma migrate status`):**  
   - Status: **PASS** (Exit code: 0)  
   - Catatan: Terhubung ke PostgreSQL `cybershield` di `localhost:5432`.

---

## 6. Tabel Status Kesiapan Fitur

| Komponen / Persyaratan | Kategori | Status Saat Ini | Kebutuhan Tindakan |
|---|---|---|---|
| Model Entitas Relasional (Analysis & AnalysisIndicator) | PAW | **PARTIAL** | Tambahkan model `AnalysisIndicator` dengan relasi 1-to-many ke `Analysis`, jalankan migrasi database |
| Server Actions (Create, Read, Update, Delete) | PAW | **NOT IMPLEMENTED** | Buat `app/actions/analysis.ts` dan `app/actions/indicators.ts` dengan Prisma & revalidation |
| Validasi Server-Side Zod | PAW | **PARTIAL** | Perluas skema validasi untuk entitas kedua dan Server Actions di `lib/validation.ts` |
| UI CRUD Terintegrasi (History & Detail) | PAW | **PARTIAL** | Perbarui `/history` dan buat `/history/[id]` dengan kontrol CRUD lengkap di antarmuka web |
| Prisma Seed Data Sintetis | PAW | **NOT IMPLEMENTED** | Buat `prisma/seed.ts` dan script package.json untuk inisialisasi data berelasi |
| Pengujian Web (10 Skenario) | PAW | **NOT IMPLEMENTED** | Buat `docs/milestone-2/web-testing.md` dengan skenario CRUD dan relasi |
| AEAD (AES-256-GCM) & Key Management | Kriptografi | **NOT IMPLEMENTED** | Implementasikan `lib/crypto/aead.ts` dengan Web Crypto / Node crypto dan kunci via env/CSPRNG |
| HMAC-SHA-256 Server Keying | Kriptografi | **PARTIAL** | Tambahkan penanganan kunci rahasia server dan fallback CSPRNG di `lib/crypto/hmac.ts` |
| Pengujian Kriptografi 4 Skenario | Kriptografi | **PARTIAL** | Tambahkan unit test AEAD & MAC di `lib/crypto/test/` dan dokumentasikan di `crypto-testing.md` |
| KEPUTUSAN.md & Pembaruan AI_LOG.md | Kriptografi | **NOT IMPLEMENTED** | Buat `KEPUTUSAN.md` dan perbarui `AI_LOG.md` sesuai parameter implementasi aktual |
| Role-Based Access Control (RBAC) | KKS | **NOT IMPLEMENTED** | Buat modul otorisasi peran (Guest/User/Admin) dan dokumentasikan di `security/access-tests.md` |
| Password Hashing Aman (Slow Hashing) | KKS | **NOT IMPLEMENTED** | Buat modul hash password lambat (scrypt/bcrypt) dan dokumentasikan di `security/password-hashing.md` |
| Pemetaan Risiko ke Tugas 1 | KKS | **PARTIAL** | Perbarui `security/security-controls.md` merujuk ke ID risiko `T01-T12` |
| VM Hardening (SSH & Lynis) | KKS | **NEEDS MANUAL VERIFICATION** | Buat panduan dan template bukti di `security/vm-hardening.md` & `security/evidence/` |
| Kontainerisasi Hardened (Docker & Compose) | KKS | **NOT IMPLEMENTED** | Buat `Dockerfile` non-root dan `docker-compose.yml` minim hak akses |
| Vulnerability Scanning & SBOM | KKS | **NEEDS MANUAL VERIFICATION** | Buat checklist Trivy dan file SBOM CycloneDX di `security/` |
| Release Marker `sec-0.2` & Laporan Akhir | Terintegrasi | **NOT IMPLEMENTED** | Buat `docs/milestone-2/IMPLEMENTATION-REPORT.md` dan panduan release marker |

---

## 7. Rencana Pengembangan Terstruktur

1. **Fase 1 (Database & Backend PAW):**
   - Perbarui `prisma/schema.prisma` dengan entitas `Analysis` dan `AnalysisIndicator` (relasi 1-to-many, cascade delete).
   - Buat migrasi Prisma dan generate client.
   - Buat skrip seed `prisma/seed.ts` berisi data sintetis aman.
   - Buat Server Actions (`app/actions/analysis.ts`) untuk menangani operasi CRUD kedua entitas dengan validasi Zod.
2. **Fase 2 (Frontend & UI Integration PAW):**
   - Perbaiki halaman `/history` dengan tampilan tema dusty pink CyberShield yang konsisten.
   - Buat halaman dinamis `/history/[id]` untuk menampilkan detail analisis beserta daftar indikator dan tombol CRUD interaktif.
   - Hubungkan proses submit URL pada `/analyze` langsung ke Server Action.
3. **Fase 3 (Kriptografi Modern):**
   - Implementasikan modul AEAD (`lib/crypto/aead.ts`) menggunakan AES-256-GCM (256-bit key, 96-bit unique IV, 128-bit authentication tag, support AAD).
   - Sempurnakan HMAC-SHA-256 dengan manajemen kunci server-side.
   - Tambahkan unit test untuk skenario: data valid, modifikasi ciphertext, modifikasi authentication tag, dan kunci salah.
   - Buat berkas `KEPUTUSAN.md` dan `.env.example`.
4. **Fase 4 (Keamanan Komputasi dan Siber):**
   - Implementasikan modul otorisasi RBAC (`lib/auth/rbac.ts`) dengan simulasi peran Guest, User, dan Admin.
   - Implementasikan modul password hashing lambat (`lib/crypto/password.ts`) dengan salt CSPRNG dan verifikasi aman.
   - Buat `Dockerfile` (multi-stage, non-root user `nextjs:nodejs`, drop privileges) dan `docker-compose.yml` (internal bridge network, no published db port).
   - Susun panduan VM Hardening (SSH, Lynis) dan Container Scanning (Trivy, CycloneDX SBOM) dengan tanda manual yang jelas pada berkas evidence.
5. **Fase 5 (Pengujian & Dokumentasi Lengkap):**
   - Eksekusi pengujian otomatis (`tsc`, `lint`, `test`, `build`).
   - Buat `docs/milestone-2/web-testing.md` (10 skenario) dan `docs/milestone-2/crypto-testing.md`.
   - Perbarui `README.md` dan `AI_LOG.md`.
   - Buat `docs/milestone-2/IMPLEMENTATION-REPORT.md`.
