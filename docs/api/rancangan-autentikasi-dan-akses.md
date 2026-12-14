# Checkpoint 3B — Matriks Akses dan Rancangan Autentikasi (CyberShield)

Dokumen ini merupakan rancangan resmi **Checkpoint 3B (Pengembangan Aplikasi Web — Pekan 11)** pada cabang **`checkpoint-3b`** untuk produk **CyberShield** (*URL Security Analyzer*).

---

## 1. Matriks Akses Produk CyberShield (Tamu + 2 Peran)

Resource yang dilindungi mencakup `analysis` (`Analysis`), `indicator` (`AnalysisIndicator`), `session` (`Session`), dan `cuaca` (`GET /api/v1/cuaca`).

| Izin (`resource:aksi`) | Tamu (`guest`) | Pengguna (`user`) | Admin (`admin`) |
| :--- | :---: | :---: | :---: |
| `analysis:read_public` *(daftar analisis publik tanpa `encryptedNotes`)* | **Ya** | **Ya** | **Ya** |
| `analysis:read_own` *(detail & `encryptedNotes` milik sendiri)* | **401** | **Ya** | **Ya** |
| `analysis:read_other` *(detail & `encryptedNotes` milik pengguna lain)* | **401** | **403** *(atau **404** anti-enumerasi)* | **Ya** |
| `analysis:read_all` *(seluruh data termasuk data warisan `userId = null`)* | **401** | **403** | **Ya** |
| `analysis:create` *(menyimpan analisis URL baru)* | **401** | **Ya** | **Ya** |
| `analysis:update_own` *(memperbarui analisis milik sendiri)* | **401** | **Ya** | **Ya** |
| `analysis:update_other` *(memperbarui analisis milik pengguna lain)* | **401** | **403** | **Ya** |
| `analysis:delete_own` *(menghapus analisis milik sendiri)* | **401** | **Ya** | **Ya** |
| `analysis:delete_other` *(menghapus analisis milik pengguna lain)* | **401** | **403** | **Ya** |
| `indicator:read_own` *(membaca indikator pada analisis milik sendiri)* | **401** | **Ya** | **Ya** |
| `indicator:manage_own` *(CRUD indikator pada analisis milik sendiri)* | **401** | **Ya** | **Ya** |
| `indicator:manage_other` *(CRUD indikator pada analisis milik pengguna lain)* | **401** | **403** | **Ya** |
| `session:revoke_any` *(mencabut paksa sesi pengguna lain)* | **401** | **403** | **Ya** |
| `cuaca:read` *(membaca `GET /api/v1/cuaca`)* | **Ya** | **Ya** | **Ya** |

### Aturan Kepemilikan Data
- **Kolom Pemilik**: `userId` (`String? @db.Uuid` pada model `Analysis`, `String @db.Uuid` pada model `Session`; pada `AnalysisIndicator` diperiksa melalui relasi `analysisId -> Analysis.userId`).
- **Data Privat Pemilik**: `Analysis` pribadi (khususnya kolom terenkripsi AEAD `encryptedNotes`), `AnalysisIndicator` terkait, dan `Session` aktif.
- **Peran Pengecualian**: **`admin`** diperbolehkan melewati batas kepemilikan untuk moderasi, audit menyeluruh (`history:read_all`), akses data warisan (`userId = null`), dan pencabutan sesi darurat.

---

## 2. Pilihan Pustaka Autentikasi & Alasannya

- **Pilihan**: **Better Auth 1.x** *(dibandingkan dengan Auth.js v5)*
- **Alasan Pemilihan**:
  1. ***TypeScript-First* dengan Adaptor Prisma + PostgreSQL & Sesi *Server-Side* Bawaan**: Better Auth 1.x mendukung penyimpanan sesi langsung di PostgreSQL secara default (memudahkan *session revocation*, pencatatan `expiresAt`/`revokedAt`, dan penambahan kolom `role` pada tabel `User`), selaras dengan stack **Next.js 16 + Prisma 7 + PostgreSQL 18** milik CyberShield.
  2. **Rilis Stabil (`1.x`) dengan Fitur Keamanan & RBAC Lengkap**: Berbeda dari Auth.js v5 yang memiliki keterbatasan pada alur email-password berbasis sesi database dan masih dalam transisi panjang, Better Auth 1.x sudah stabil dan menyediakan plugin resmi untuk autentikasi email-password, admin/RBAC, proteksi CSRF, serta *rate limiting* tanpa banyak *workaround* manual.
- **Catatan Transisi Arsitektur Eksisting**: Pada Milestone 2, CyberShield telah membangun fondasi sesi server-side PostgreSQL ([`lib/auth/session.ts`](../../lib/auth/session.ts)), password hashing Scrypt ([`lib/auth/password.ts`](../../lib/auth/password.ts)), validasi CSRF berbasis `APP_ORIGIN` ([`lib/auth/csrf.ts`](../../lib/auth/csrf.ts)), dan RBAC ([`lib/auth/rbac.ts`](../../lib/auth/rbac.ts)). Pada implementasi Modul 10, lapisan autentikasi diarahkan untuk mengadopsi **Better Auth 1.x** (atau menyelaraskan kontrak sesi + RBAC pada seluruh `/api/v1/analyses/**`).

---

## 3. Rencana Pemeriksaan Sesi dan Izin Berlapis (*Defense in Depth*)

Mengingat kasus **CVE-2025-29927** (*middleware authorization bypass* lewat pemalsuan header `x-middleware-subrequest`), pemeriksaan di `proxy.ts` hanya diperlakukan sebagai penyaring routing awal (*optimistic redirect*) dan **tidak pernah dijadikan satu-satunya kontrol keamanan**. Verifikasi wajib ditegakkan pada tiga lapisan berikut:

### A. Data Access Layer (DAL) — `lib/auth/` & `lib/layanan/`
1. **`getAuthContext()` / `requireSession()`**: Membaca cookie sesi `HttpOnly`, memvalidasi hash token terhadap tabel `Session` di PostgreSQL (memeriksa belum `revokedAt`, belum `expiresAt`, dan `User` masih aktif), serta tidak pernah mempercayai `role` atau `userId` dari input klien.
2. **Pemisahan Fungsi Data Publik vs Privat**:
   - `daftarAnalysesPublik()` ([`lib/layanan/analyses.ts`](../../lib/layanan/analyses.ts)): memakai `"use cache"` (`cacheLife("hours")`, `cacheTag("analyses")`), hanya mengembalikan kolom publik dan **tidak pernah menyertakan `encryptedNotes`** atau membaca `cookies()`.
   - Fungsi baca/tulis privat (berbasis sesi): selalu menerapkan `where: { id, ...(role !== "admin" ? { userId: session.userId } : {}) }` dan mengisolasi data warisan `userId = null` dari peran `user`.

### B. Server Actions — `app/actions/`
1. Setiap Server Action (`createAnalysisAction`, `updateAnalysisAction`, `deleteAnalysisAction`, `getIndicatorByIdAction`, `createIndicatorAction`, `updateIndicatorAction`, `deleteIndicatorAction`, `revokeUserSessionsAction`) wajib:
   - Memanggil `const auth = await getAuthContext()` langsung di baris awal (tanpa parameter `overrideAuth` dari klien).
   - Memeriksa izin peran melalui `hasPermission(auth.role, ...)` (`403` jika tidak berhak).
   - Memeriksa kepemilikan baris pada parent `Analysis` sebelum membaca, mengubah, atau menghapus record maupun indikatornya.
   - Memvalidasi payload dengan skema Zod sebelum menyentuh Prisma.

### C. Route Handlers — `app/api/v1/**` & `app/api/analysis/**`
1. **Validasi CSRF**: Seluruh Route Handler mutasi berbasis cookie (`POST`, `PATCH`, `DELETE`) memvalidasi `Origin`/`Referer` terhadap canonical `APP_ORIGIN` secara *fail-closed* ([`lib/auth/csrf.ts`](../../lib/auth/csrf.ts)).
2. **Pemetaan Kode Status Standar (RFC 9457 `application/problem+json`)**:
   - Belum login / sesi tidak valid / dicabut → **`401 Unauthorized`** (`unauthorizedProblem`).
   - Sudah login, tetapi peran tidak berizin atau bukan pemilik → **`403 Forbidden`** (`forbiddenProblem`) atau **`404 Not Found`** untuk mencegah enumerasi UUID data privat.
   - Resource tidak ada → **`404 Not Found`** (`notFoundProblem`).
3. **Pengujian Otorisasi**: Setiap jalur mutasi dan pembacaan privat diuji otomatis untuk skenario `guest` (`401`), `user A` vs data milik `user B` (IDOR → `403`/`404`), data warisan `userId = null`, manipulasi peran, dan `admin` (`200`/`201`/`204`).
