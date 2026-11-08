# Laporan Implementasi Autentikasi dan Role-Based Access Control (RBAC) CyberShield

**Project**: CyberShield (Milestone 2 - v0.2)  
**Tanggal**: 7 November 2026  
**Status**: **IMPLEMENTED & VERIFIED (75/75 Tests Passed, Production Build Clean)**  
**Cakupan**: Basis Data Relasional, Modul Sesi Kriptografis, Server Actions, API Routes, UI Client, dan Automated Test Suite.

---

## 1. Ringkasan Eksekutif

Implementasi Autentikasi dan Kontrol Akses Berbasis Peran (*Role-Based Access Control* / RBAC) pada CyberShield Milestone 2 telah selesai dikerjakan secara menyeluruh. Fitur ini mengintegrasikan modul *slow password hashing* Scrypt (NIST SP 800-132), manajemen token sesi berbasis HMAC-SHA-256 yang aman di sisi server (*HTTP-only cookies*), model pengguna relasional di PostgreSQL, serta pembatasan hak akses ketat (*least privilege* & *IDOR protection*) pada seluruh Server Actions dan Route Handlers.

### Ringkasan Status Verifikasi Kualitas:
- **Prisma Schema & Database**: Sinkron dengan PostgreSQL, model `User` dan relasi `Analysis.userId` aktif tanpa merusak data yang sudah ada (*zero data loss*).
- **Automated Tests**: **75 passed** dari 8 berkas pengujian vitest (termasuk 27 skenario baru pada `test/rbac-auth.test.ts`).
- **TypeScript**: `npx tsc --noEmit` lulus dengan **0 kesalahan**.
- **ESLint**: `npm run lint` lulus dengan **0 error dan 0 warning**.
- **Production Build**: `next build` berhasil mengompilasi **25 rute** aplikasi tanpa kendala.

---

## 2. Model Basis Data & Relasi Pengguna

Skema Prisma diperbarui pada [`prisma/schema.prisma`](file:///d:/Project%20CyberShield/cybershield/prisma/schema.prisma) untuk menambahkan entitas `User` dan mengaitkannya dengan `Analysis`:

```prisma
model User {
  id           String     @id @default(uuid()) @db.Uuid
  email        String     @unique
  name         String
  passwordHash String
  role         String     @default("user") // "user" | "admin"
  createdAt    DateTime   @default(now())
  updatedAt    DateTime   @updatedAt
  analyses     Analysis[]
}

model Analysis {
  id             String              @id @default(uuid()) @db.Uuid
  url            String
  riskScore      Int
  isSafe         Boolean
  recommendation String
  sha256         String
  hmac           String
  encryptedNotes String?
  userId         String?             @db.Uuid
  createdAt      DateTime            @default(now())
  user           User?               @relation(fields: [userId], references: [id], onDelete: SetNull)
  indicators     AnalysisIndicator[]

  @@index([userId])
}
```

### Karakteristik Desain Basis Data:
1. **Pencegahan Kehilangan Data**: Kolom `userId` dibuat opsional (`String? @db.Uuid`), sehingga seluruh baris analisis yang telah ada sebelumnya tetap aman dan tidak terhapus.
2. **Penanganan Integritas Referensial**: Relasi menggunakan `onDelete: SetNull`. Jika suatu akun pengguna dihapus, data riwayat analisis tidak langsung musnah, melainkan dialihkan menjadi data audit publik tanpa pemilik.
3. **Index Khusus**: Diberikan `@@index([userId])` pada tabel `analyses` untuk memastikan performa query filter data per pengguna berjalan dengan kompleksitas waktu optimal $O(\log n)$.

---

## 3. Arsitektur Manajemen Sesi & Kriptografi Token

Modul manajemen sesi diimplementasikan pada [`lib/auth/session.ts`](file:///d:/Project%20CyberShield/cybershield/lib/auth/session.ts):

### 3.1. Struktur Token Sesi (HMAC-SHA-256 Signed Token)
Format token sesi:
```text
<Base64UrlPayload>.<HmacSignature>
```
- **Payload**: Berisi `{ userId, email, name, role, exp, iat }`.
- **Integritas & Autentisitas**: Ditandatangani menggunakan `HMAC-SHA-256` dari secret kunci lingkungan server.
- **Fail-Closed Verification**: Verifikasi tanda tangan menggunakan `crypto.timingSafeEqual` untuk mencegah *side-channel timing attacks*. Token yang dimanipulasi 1 bit saja atau telah kedaluwarsa akan langsung ditolak (`null`).

### 3.2. Pengamanan Cookie HTTP
- `httpOnly: true`: Mencegah akses script JavaScript berbahaya di browser (mitigasi XSS).
- `secure: true`: Diaktifkan pada lingkungan produksi untuk memastikan cookie hanya dikirim melalui koneksi HTTPS terenkripsi.
- `sameSite: "lax"`: Melindungi dari serangan *Cross-Site Request Forgery* (CSRF).
- `maxAge: 7 * 24 * 60 * 60` (Masa kedaluwarsa 7 hari).

---

## 4. Matriks Role-Based Access Control (RBAC) & Isolasi Data

Matriks kontrol akses diterapkan secara konsisten pada [`lib/auth/rbac.ts`](file:///d:/Project%20CyberShield/cybershield/lib/auth/rbac.ts), Server Actions ([`app/actions/analysis.ts`](file:///d:/Project%20CyberShield/cybershield/app/actions/analysis.ts), [`app/actions/indicators.ts`](file:///d:/Project%20CyberShield/cybershield/app/actions/indicators.ts)), dan API Routes:

| Operasi / Endpoint | Guest (Tamu) | User (Terdaftar) | Admin (Keamanan) | Penegakan Keamanan & Isolasi Data |
|---|:---:|:---:|:---:|---|
| **Pemeriksaan URL** (`analyze:url`) | ✅ Diizinkan | ✅ Diizinkan | ✅ Diizinkan | Analisis URL diizinkan untuk seluruh pengunjung. |
| **Simpan Analisis** (`analysis:create`) | ❌ 403 Forbidden | ✅ Diizinkan | ✅ Diizinkan | Disimpan dengan `userId` pemilik aktif. |
| **Daftar Riwayat** (`getAnalysesAction`) | ✅ Publik Saja | ✅ Milik Sendiri Saja | ✅ Seluruh Riwayat | **Isolasi Data**: User hanya menerima data miliknya sendiri. Catatan terenkripsi disembunyikan dari Guest. |
| **Detail Analisis** (`getAnalysisByIdAction`) | ✅ Publik Saja | ✅ Milik Sendiri Saja | ✅ Seluruh Data | **IDOR Protection**: Jika User mencoba mengakses ID milik pengguna lain, sistem menolak dengan `403 Forbidden`. |
| **Edit Rekomendasi/Skor** (`analysis:update`) | ❌ 403 Forbidden | ❌ 403 Forbidden | ✅ Diizinkan | Mencegah manipulasi integritas skor risiko oleh pengguna biasa. |
| **Hapus Analisis** (`analysis:delete`) | ❌ 403 Forbidden | ❌ 403 Forbidden | ✅ Diizinkan | Hanya Administrator Keamanan yang berhak menghapus data historis. |
| **Tambah Indikator** (`indicator:create`) | ❌ 403 Forbidden | ❌ 403 Forbidden | ✅ Diizinkan | Indikator deteksi hanya dapat ditambah oleh peran Admin. |
| **Edit Indikator** (`indicator:update`) | ❌ 403 Forbidden | ❌ 403 Forbidden | ✅ Diizinkan | Mencegah sabotase aturan deteksi. |
| **Hapus Indikator** (`indicator:delete`) | ❌ 403 Forbidden | ❌ 403 Forbidden | ✅ Diizinkan | Hanya Admin yang berwenang mencabut indikator. |

---

## 5. Fitur Antarmuka Pengguna (UI)

1. **Halaman Masuk (`/login`)**:
   - Form autentikasi email & kata sandi dengan penanganan kesalahan informatif.
   - Tombol pintas pengujian cepat (*demo switcher*) untuk akun sintetis `user.demo@cybershield.test` dan `admin.sec@cybershield.test` guna mempermudah demonstrasi.
2. **Halaman Pendaftaran (`/register`)**:
   - Form pendaftaran akun baru dengan validasi kata sandi kuat (minimal 8 karakter, huruf besar, huruf kecil, dan angka).
   - Password di-hash menggunakan algoritma lambat Scrypt sebelum disimpan ke database.
3. **Komponen Navbar Dinamis (`Navbar.tsx`)**:
   - Menampilkan status pengguna aktif secara *real-time*.
   - Badge peran visual: `USER` (dusty pink `#F8E5EB`) dan `ADMIN` (purple `bg-purple-100`).
   - Tombol Logout yang menghapus sesi cookie dan memperbarui tampilan secara reaktif.

---

## 6. Bukti Pengujian Otomatis (Automated Test Suite)

Pengujian komprehensif dijalankan melalui vitest dengan total **75 skenario sukses (PASS)** pada 8 berkas:

```text
 ✓ lib/crypto/test/hmac.test.ts (4 tests)
 ✓ lib/crypto/test/hash.test.ts (4 tests)
 ✓ lib/crypto/test/aead.test.ts (6 tests)
 ✓ test/security.test.ts (9 tests)
 ✓ test/aead-rotation.test.ts (3 tests)
 ✓ test/aead-integration.test.ts (10 tests)
 ✓ test/web-crud.test.ts (12 tests)
 ✓ test/rbac-auth.test.ts (27 tests)

Test Files: 8 passed (8)
Tests:      75 passed (75)
```

### Rincian Uji Khusus Autentikasi & RBAC (`test/rbac-auth.test.ts`):
1. **Integritas Sesi Token Kriptografis (4 Uji)**:
   - `AUTH-TOK-01`: Pembangkitan dan verifikasi token bertanda tangan HMAC.
   - `AUTH-TOK-02`: Penolakan token yang termanipulasi perannya (tampered token -> `null`).
   - `AUTH-TOK-03`: Penolakan token dengan signature palsu.
   - `AUTH-TOK-04`: Penolakan otomatis terhadap token yang telah kedaluwarsa.
2. **Alur Pendaftaran dan Login (7 Uji)**:
   - `AUTH-ACT-01`: Registrasi akun baru berhasil dan password tersimpan sebagai Scrypt hash (bukan plaintext).
   - `AUTH-ACT-02`: Penolakan pendaftaran dengan alamat email duplikat.
   - `AUTH-ACT-03`: Penolakan pendaftaran dengan kata sandi lemah oleh Zod schema.
   - `AUTH-ACT-04`: Login berhasil dengan kredensial valid.
   - `AUTH-ACT-05`: Penolakan login saat kata sandi salah (*fail-closed*).
   - `AUTH-ACT-06`: Penolakan login saat email tidak ditemukan di database.
   - `AUTH-ACT-07`: Logout berhasil menghapus cookie sesi.
3. **Penerapan Hak Akses Peran / RBAC (10 Uji Positif & Negatif)**:
   - `RBAC-GST-01` s/d `RBAC-GST-03`: Tamu (Guest) ditolak menyimpan analisis, menghapus analisis, dan menambah indikator (403 Forbidden).
   - `RBAC-USR-01`: Pengguna (User) berhasil membuat analisis dengan keterikatan `userId`.
   - `RBAC-USR-02` s/d `RBAC-USR-05`: Pengguna (User) ditolak memperbarui analisis, menghapus analisis, menambah indikator, dan menghapus indikator (403 Forbidden).
   - `RBAC-ADM-01` s/d `RBAC-ADM-02`: Administrator (Admin) diizinkan memperbarui analisis, menambah indikator, mengedit indikator, dan menghapus indikator.
4. **Isolasi Data & Proteksi IDOR (6 Uji)**:
   - `ISOL-01`: User A berhasil membaca catatan analisis miliknya sendiri.
   - `ISOL-02`: User B ditolak saat mencoba membaca ID analisis milik User A (**Proteksi IDOR 403 Forbidden**).
   - `ISOL-03`: Tamu (Guest) ditolak saat mencoba mengakses analisis milik pengguna terdaftar.
   - `ISOL-04`: Query `getAnalysesAction` hanya mengembalikan data kepemilikan user aktif.
   - `ISOL-05`: Admin diizinkan mengaudit dan membaca seluruh data analisis sistem.
   - `ISOL-06`: Pembersihan data analisis uji coba oleh Admin.

---

## 7. Verifikasi Build & Kompatibilitas Kode

1. **Pemeriksaan Tipe TypeScript**:
   ```bash
   npx tsc --noEmit
   # Exit code: 0 (Zero errors)
   ```
2. **Pemeriksaan Linter (ESLint)**:
   ```bash
   npm run lint
   # Exit code: 0 (Zero errors, zero warnings)
   ```
3. **Kompilasi Produksi Next.js**:
   ```bash
   npm run build
   # ✓ Generating static pages using 7 workers (25/25) in 2.7s
   # Exit code: 0 (All 25 routes compiled)
   ```

---

## 8. Kesimpulan

Seluruh kriteria implementasi Autentikasi dan RBAC CyberShield Milestone 2 telah berhasil diselesaikan dengan standar keamanan tinggi:
1. Tidak ada data warisan yang hilang atau rusak.
2. Tidak ada perubahan pada implementasi AEAD AES-256-GCM yang sudah lulus audit.
3. Pengamanan kata sandi menggunakan Scrypt lambat dengan salt CSPRNG dan timing-safe compare.
4. Isolasi data antarpengguna telah terbukti mampu mencegah serangan IDOR.
5. Kualitas kode diverifikasi bersih 100% pada level compiler, linter, test suite, dan production bundle.
