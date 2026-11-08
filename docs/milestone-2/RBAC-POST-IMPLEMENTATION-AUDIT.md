# Laporan Audit Keamanan Pasca-Implementasi: Autentikasi dan RBAC CyberShield

**Project**: CyberShield (Milestone 2 - v0.2)  
**Tanggal Pelaksanaan**: 7 November 2026  
**Auditor**: Tim Audit Kriptografi & Keamanan Komputasi Siber CyberShield  
**Sifat Audit**: Strict Read-Only Security Audit (Tanpa Modifikasi Kode, Basis Data, Lingkungan, maupun Git)  
**Tujuan**: Memverifikasi arsitektur keamanan sesi, cakupan otorisasi endpoint & Server Actions, proteksi IDOR, kepatuhan matriks RBAC, pengelolaan akun demo, dan cakupan automated test suite.

---

## 1. Ringkasan Status dan Temuan Utama

Audit dilakukan dengan mengacu pada lima status evaluasi standar:
- **`VERIFIED`**: Sesuai dengan spesifikasi keamanan, terbukti aman melalui pengujian dan audit kode sumber.
- **`PARTIAL`**: Berfungsi dalam kondisi normal (*happy path*), namun memiliki celah arsitektural atau penanganan batas yang belum tuntas.
- **`NOT IMPLEMENTED`**: Fitur/mekanisme keamanan belum ada dalam implementasi sistem saat ini.
- **`NOT TESTED`**: Skenario belum dicakup dalam automated test suite.
- **`FAILED`**: Ditemukan kerentanan atau ketidaksesuaian kritis yang melanggar prinsip keamanan.

### Matriks Evaluasi Ringkas

| Aspek Keamanan | Status | Keterangan & Catatan Kritis |
|---|:---:|---|
| **Penyimpanan Sesi di Basis Data** | **`NOT IMPLEMENTED`** | Sesi bersifat **stateless signed token** (HMAC-SHA-256 cookie); tidak ada tabel `Session` di PostgreSQL / Prisma. |
| **Pembangkitan Token via CSPRNG** | **`NOT IMPLEMENTED`** | Token tidak menyertakan nonce acak atau CSPRNG JTI (hanya merangkai data profil + timestamp). |
| **Penyimpanan Hash Token di Database** | **`NOT IMPLEMENTED`** | Tidak ada token yang disimpan di database (baik mentah maupun hash). |
| **Masa Berlaku Token (Expiry)** | **`VERIFIED`** | Token menyertakan field `exp` (7 hari) dan diverifikasi secara ketat (*fail-closed*). |
| **Pencabutan Sesi Server-Side saat Logout** | **`NOT IMPLEMENTED`** | Logout hanya menghapus cookie di browser. Server tidak dapat membatalkan token yang telah diekstrak/dicuri penyerang. |
| **Pencabutan Sesi oleh Administrator** | **`NOT IMPLEMENTED`** | Admin tidak memiliki kemampuan untuk me-revoke sesi aktif seorang user. |
| **Header `Authorization: Bearer`** | **`PARTIAL`** | Didukung untuk REST API, namun berbagi keterbatasan stateless revocation yang sama dengan cookie. |
| **Atribut Keamanan Cookie HTTP** | **`VERIFIED`** | `httpOnly: true`, `secure: production`, `sameSite: "lax"`, `path: "/"`. |
| **Proteksi CSRF pada Operasi Mutasi** | **`PARTIAL`** | Server Actions dilindungi origin check bawaan Next.js; REST API Routes (`/api/*`) hanya mengandalkan SameSite Lax. |
| **Proteksi IDOR pada Entitas Utama (Analysis)** | **`VERIFIED`** | User ditolak mengakses analisis milik pengguna lain (403 Forbidden). |
| **Proteksi IDOR pada Entitas Kedua (Indicator)** | **`FAILED`** | `getIndicatorByIdAction` tidak memvalidasi kepemilikan parent analysis (bisa dibaca lintas user). |
| **Isolasi Catatan pada Data Warisan (`userId: null`)** | **`PARTIAL`** | User terdaftar dapat membaca analisis dengan `userId: null` (meskipun saat ini seluruh record `userId: null` tidak memiliki notes). |
| **Kepatuhan Matriks RBAC** | **`VERIFIED`** | Hak akses konsisten dengan matriks ancaman di `security/access-tests.md`. |
| **Kemampuan User Melakukan CRUD Mandiri** | **`PARTIAL`** | User hanya dapat CREATE dan READ analisis miliknya; UPDATE dan DELETE ditutup rapat hanya untuk Admin. |
| **Isolasi Akun Demo di Lingkungan Client** | **`FAILED`** | Kredensial akun demo di-*hardcode* pada form login client (`app/login/page.tsx`) tanpa pembatas lingkungan non-produksi. |

---

## 2. Audit Keamanan Sesi (*Session Security*)

### 2.1. Arsitektur Sesi: Stateless Signed Token vs Database Session
- **Kondisi Aktual Kode**:
  Pada [`lib/auth/session.ts`](file:///d:/Project%20CyberShield/cybershield/lib/auth/session.ts) dan [`prisma/schema.prisma`](file:///d:/Project%20CyberShield/cybershield/prisma/schema.prisma), tidak ditemukan model atau tabel sesi. Sesi diimplementasikan murni sebagai token bertanda tangan HMAC-SHA-256 (`<payloadB64>.<hmacSignature>`).
- **Klarifikasi Dokumentasi**:
  Laporan implementasi sebelumnya tidak boleh menyebut sistem ini sebagai *server-side session storage*, melainkan **stateless cryptographic signed token session**.
- **Kelemahan Inheren Stateless Token**:
  1. **Ketiadaan Revocation Mechanism**: Pemanggilan `logoutAction()` hanya menghapus cookie di sisi klien melalui `cookieStore.delete()`. Token itu sendiri tetap valid secara kriptografis di server hingga waktu kedaluwarsa 7 hari berakhir. Jika penyerang menyalin token sebelum logout, penyerang tetap dapat menggunakannya.
  2. **Ketiadaan Admin Invalidation**: Administrator tidak dapat memaksa *logout* seorang pengguna yang terindikasi mencurigakan karena server tidak memiliki *blacklist* atau kolom versi token (`tokenVersion`) pada tabel `User`.
  3. **Pembangkitan Non-CSPRNG**: Payload token dibuat secara deterministik tanpa `jti` acak (UUID/CSPRNG bytes), sehingga jika ada dua sesi dibuat di detik yang sama untuk user yang sama, tokennya akan identik.

### 2.2. Validasi Kunci Rahasia Sesi (*Secret Fallback Analysis*)
Pada fungsi `getSessionSecret()`:
```typescript
const secretStr =
  process.env.SESSION_SECRET ||
  process.env.HMAC_SECRET_KEY ||
  process.env.AEAD_ENCRYPTION_KEY_HEX ||
  "cybershield-secret-session-salt-fallback-2026";
```
- **Temuan**: Saat ini sistem bergantung pada `AEAD_ENCRYPTION_KEY_HEX` di `.env` karena `SESSION_SECRET` belum didefinisikan secara eksplisit.
- **Risiko**: Terdapat nilai string fallback hardcoded jika seluruh environment variables kosong. Dalam lingkungan produksi ketat, fungsi ini wajib melempar exception (*fail-closed*) alih-alih menggunakan fallback.

### 2.3. Pengamanan Cookie & Proteksi CSRF
- **Cookie Flags**:
  - `httpOnly: true`: Mencegah pembacaan via JavaScript (Mitigasi serangan XSS).
  - `secure: process.env.NODE_ENV === "production"`: Enkripsi transit HTTPS saat produksi.
  - `sameSite: "lax"`: Mencegah pengiriman cookie pada request *cross-site* tipe POST konvensional.
- **Proteksi CSRF**:
  - **Server Actions**: Aman karena Next.js 15/16 secara otomatis memvalidasi header `Host` dan `Origin` untuk seluruh pemanggilan Server Actions.
  - **REST API Routes (`app/api/*`)**: Tidak memiliki token anti-CSRF custom. Meskipun SameSite Lax memberikan mitigasi dasar, API yang menerima mutasi dari browser pihak ketiga rentan jika SameSite diabaikan oleh browser lama atau melalui skenario tertentu.

---

## 3. Cakupan Otorisasi (*Authorization Coverage*)

Audit komprehensif dilakukan pada seluruh Server Actions dan API Routes:

### Tabel Audit Cakupan Otorisasi

| Komponen / Endpoint | Peran Guest | Peran User | Peran Admin | Session Check | Ownership Check | Status Audit |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| `createAnalysisAction` | ❌ 403 Forbidden | ✅ Diizinkan | ✅ Diizinkan | ✅ `getAuthContext` | ✅ Terikat `auth.userId` | **`VERIFIED`** |
| `getAnalysesAction` | ✅ Publik Saja | ✅ Milik Sendiri | ✅ Seluruh Data | ✅ `getAuthContext` | ✅ Filter `where: { userId }` | **`VERIFIED`** |
| `getAnalysisByIdAction` | ✅ Publik Saja | ✅ Milik Sendiri | ✅ Seluruh Data | ✅ `getAuthContext` | ⚠️ Celah data `userId: null` | **`PARTIAL`** |
| `updateAnalysisAction` | ❌ 403 Forbidden | ❌ 403 Forbidden | ✅ Diizinkan | ✅ `getAuthContext` | N/A (Admin Only) | **`VERIFIED`** |
| `deleteAnalysisAction` | ❌ 403 Forbidden | ❌ 403 Forbidden | ✅ Diizinkan | ✅ `getAuthContext` | N/A (Admin Only) | **`VERIFIED`** |
| `createIndicatorAction` | ❌ 403 Forbidden | ❌ 403 Forbidden | ✅ Diizinkan | ✅ `getAuthContext` | N/A (Admin Only) | **`VERIFIED`** |
| `getIndicatorByIdAction` | ⚠️ Diizinkan | ⚠️ Diizinkan | ✅ Diizinkan | ⚠️ Context diabaikan | ❌ **TIDAK ADA PEMERIKSAAN** | **`FAILED`** |
| `updateIndicatorAction` | ❌ 403 Forbidden | ❌ 403 Forbidden | ✅ Diizinkan | ✅ `getAuthContext` | N/A (Admin Only) | **`VERIFIED`** |
| `deleteIndicatorAction` | ❌ 403 Forbidden | ❌ 403 Forbidden | ✅ Diizinkan | ✅ `getAuthContext` | N/A (Admin Only) | **`VERIFIED`** |
| `GET /api/analysis` | ✅ Publik Saja | ✅ Milik Sendiri | ✅ Seluruh Data | ✅ `getAuthContext` | ✅ Filter `whereClause` | **`VERIFIED`** |
| `POST /api/analysis` | ❌ 403 Forbidden | ✅ Diizinkan | ✅ Diizinkan | ✅ `getAuthContext` | ✅ Terikat `auth.userId` | **`VERIFIED`** |
| `GET /api/analysis/[id]` | ✅ Publik Saja | ✅ Milik Sendiri | ✅ Seluruh Data | ✅ `getAuthContext` | ⚠️ Celah data `userId: null` | **`PARTIAL`** |
| `PATCH /api/analysis/[id]` | ❌ 403 Forbidden | ❌ 403 Forbidden | ✅ Diizinkan | ✅ `getAuthContext` | N/A (Admin Only) | **`VERIFIED`** |
| `DELETE /api/analysis/[id]`| ❌ 403 Forbidden | ❌ 403 Forbidden | ✅ Diizinkan | ✅ `getAuthContext` | N/A (Admin Only) | **`VERIFIED`** |
| `POST /api/auth/register` | ✅ Terbuka | ✅ Terbuka | ✅ Terbuka | N/A | N/A | **`VERIFIED`** |
| `POST /api/auth/login` | ✅ Terbuka | ✅ Terbuka | ✅ Terbuka | N/A | N/A | **`VERIFIED`** |
| `POST /api/auth/logout` | ✅ Terbuka | ✅ Terbuka | ✅ Terbuka | N/A | N/A | **`VERIFIED`** |
| `GET /api/auth/me` | ❌ 401 Unauth | ✅ Data Sesi | ✅ Data Sesi | ✅ `getSessionUser` | N/A | **`VERIFIED`** |

---

## 4. Evaluasi IDOR dan Kepemilikan Data (*Data Ownership*)

### 4.1. Proteksi IDOR pada Entitas Pertama (Analysis): Berfungsi Baik
- Pengujian `ISOL-02` membuktikan bahwa ketika User B meminta detail analisis milik User A via `getAnalysisByIdAction(analysisIdUserA)`, sistem melempar penolakan **`403 Forbidden`**.
- Hal serupa terjadi pada `GET /api/analysis/[id]`.

### 4.2. Kerentanan IDOR pada Entitas Kedua (Indicator): FAILED
- **Lokasi Kode**: [`app/actions/indicators.ts`](file:///d:/Project%20CyberShield/cybershield/app/actions/indicators.ts) baris 94–132 (`getIndicatorByIdAction`).
- **Analisis Masalah**:
  ```typescript
  export async function getIndicatorByIdAction(id: string, overrideAuth?: AuthContext) {
    await getAuthContext(overrideAuth); // Context dipanggil tetapi tidak dievaluasi!
    ...
    const indicator = await prisma.analysisIndicator.findUnique({ where: { id } });
    return { success: true, data: indicator };
  }
  ```
  Fungsi ini tidak melakukan *join* ke tabel `Analysis` untuk memeriksa apakah analisis induknya milik pengguna yang sedang login. Akibatnya, pengguna mana pun (termasuk Guest) yang mengetahui atau menebak UUID sebuah indikator dapat membaca data indikator tersebut tanpa hambatan.

### 4.3. Penanganan Data Warisan / Publik (`userId: null`): PARTIAL
- **Lokasi Kode**: [`app/actions/analysis.ts`](file:///d:/Project%20CyberShield/cybershield/app/actions/analysis.ts) baris 234–240:
  ```typescript
  if (auth.role === "user") {
    if (analysis.userId && analysis.userId !== auth.userId) {
      return { success: false, message: "Akses ditolak (403 Forbidden)..." };
    }
  }
  ```
- **Analisis Dampak**:
  Jika suatu record memiliki `userId: null`, kondisi `analysis.userId && ...` bernilai `null` (falsy), sehingga verifikasi otorisasi lolos. Selanjutnya, pada baris 251:
  `if (analysis.encryptedNotes && auth.role !== "guest")`
  Karena perannya adalah `user`, catatan terenkripsi akan didekripsi dan diserahkan kepada pengguna. Meskipun saat ini database hanya memiliki `encryptedNotes` pada record milik admin, secara logika arsitektur ini membuka celah di mana data `userId: null` dapat diakses bebas oleh pengguna terdaftar.

---

## 5. Audit Matriks RBAC & Paradigma Hak Akses

### 5.1. Kepatuhan terhadap Spesifikasi Keamanan (`security/access-tests.md`)
Matriks permission yang dikodekan pada [`lib/auth/rbac.ts`](file:///d:/Project%20CyberShield/cybershield/lib/auth/rbac.ts) telah **100% konsisten** dengan matriks ancaman tugas:
- Peran `guest` hanya memiliki `analyze:url` dan `history:read_public`.
- Peran `user` hanya memiliki `analyze:url`, `history:read_public`, dan `analysis:create`.
- Peran `admin` memiliki seluruh wewenang CRUD untuk kedua entitas.

### 5.2. Kesenjangan Paradigma: CRUD Mandiri vs Audit Immutability
- **Temuan**:
  Pada aplikasi web berbasis CRUD konvensional, pengguna terdaftar biasanya diharapkan dapat memperbarui (UPDATE) atau menghapus (DELETE) data yang ia buat sendiri (*own resource management*).
- **Kondisi CyberShield**:
  Saat ini peran `user` **TIDAK DAPAT** mengubah atau menghapus data analisis miliknya sendiri. Begitu analisis dibuat, data tersebut terkunci rapat dan hanya dapat dimodifikasi atau dihapus oleh `admin`.
- **Rasional Keamanan**: Dalam pemodelan ancaman keamanan siber (*audit trail integrity*), hasil pemeriksaan keamanan URL diperlakukan sebagai bukti digital (*digital forensics evidence*) yang tidak boleh diubah secara sepihak oleh pengguna agar jejak forensik URL berbahaya tidak dapat dimanipulasi (*anti-tampering*).

---

## 6. Audit Akun Demo & Higienitas Kredensial

### 6.1. Pemaparan Kredensial pada Client Bundle (CRITICAL)
- **Lokasi**: [`app/login/page.tsx`](file:///d:/Project%20CyberShield/cybershield/app/login/page.tsx) baris 68–75.
- **Temuan**:
  Komponen UI `LoginPage` menyematkan tombol pintas demo switcher yang langsung mengisi nilai email dan password akun `user.demo@cybershield.test` dan `admin.sec@cybershield.test` secara literal di kode JavaScript client:
  ```tsx
  onClick={() => fillDemoAccount("admin.sec@cybershield.test", "[REDACTED_PASSWORD]")}
  ```
- **Dampak Keamanan**:
  Kode ini masuk ke dalam JavaScript client bundle produksi (`.next/static/chunks/...`). Setiap pengunjung situs dapat mengekstrak kredensial administrator ini dan masuk ke sistem jika database disemai menggunakan data seed default.

### 6.2. Eksekusi Seeding di Produksi
- **Temuan**:
  Container Docker tidak menjalankan `npm run db:seed` secara otomatis saat booting kontainer. Namun, dokumentasi `README.md` mencantumkan perintah `npm run prisma:seed` sebagai langkah instalasi standar tanpa peringatan untuk mengganti password di lingkungan produksi.

---

## 7. Audit Cakupan Pengujian Otomatis (*Test Coverage*)

Pengujian vitest saat ini mencakup 75 skenario sukses (PASS) di 8 berkas tes. Namun, audit terhadap berkas tes mengidentifikasi beberapa skenario pengujian penting yang **belum dicakup**:

| Skenario Pengujian | Status Saat Ini | Keterangan & Kesenjangan |
|---|:---:|---|
| **Session Revocation Test** | **`NOT TESTED`** | `AUTH-ACT-07` hanya menguji keberhasilan pemanggilan `logoutAction()`, belum menguji penolakan penggunaan ulang token lama pasca-logout. |
| **Session Expiration Test** | **`VERIFIED`** | Telah diuji dengan baik pada `AUTH-TOK-04` (token bertanggal lampau ditolak). |
| **CSRF Attack Simulation** | **`NOT TESTED`** | Tidak ada automated test yang mensimulasikan request lintas domain pada REST API `/api/*`. |
| **IDOR pada READ Analysis** | **`VERIFIED`** | Telah diuji pada `ISOL-02` (User B ditolak membaca analisis User A). |
| **IDOR pada READ Indicator** | **`NOT TESTED`** | Tidak ada test yang memverifikasi penolakan akses `getIndicatorByIdAction` lintas pengguna. |
| **Akses API Anonim via HTTP** | **`NOT TESTED`** | Seluruh pengujian mengeksekusi Server Action di lingkungan runtime vitest, belum menguji raw HTTP request ke endpoint Next.js API. |
| **Manipulasi Role pada Token** | **`VERIFIED`** | Telah diuji pada `AUTH-TOK-02` (token dengan role termanipulasi ditolak karena signature mismatch). |
| **Akses Data Lama (`userId: null`)** | **`NOT TESTED`** | Belum ada automated test yang memverifikasi isolasi catatan privat pada record tanpa pemilik. |

---

## 8. Daftar Masalah Berdasarkan Tingkat Risiko (*Risk-Ranked Issues*)

### 🔴 CRITICAL RISK
1. **Pemaparan Kredensial Administrator pada Client Bundle (`app/login/page.tsx`)**:
   - *Masalah*: Kredensial admin di-hardcode pada komponen React client untuk fitur *demo switcher*.
   - *Dampak*: Pengunjung situs dapat langsung memperoleh hak akses Administrator Keamanan.
   - *Rekomendasi*: Hapus tombol demo switcher pada build produksi atau bungkus dengan pengecekan `process.env.NODE_ENV !== "production"`.

### 🟠 HIGH RISK
2. **Celah IDOR pada Pembacaan Indikator (`getIndicatorByIdAction`)**:
   - *Masalah*: `getIndicatorByIdAction` tidak memverifikasi otorisasi peran maupun kepemilikan parent analysis.
   - *Dampak*: Tamu maupun pengguna lain dapat membaca detail temuan indikator keamanan milik pengguna lain.
   - *Rekomendasi*: Tambahkan verifikasi relasi: pastikan pengguna adalah Admin atau pemilik dari `indicator.analysis.userId`.
3. **Stateless Session Tanpa Mekanisme Revocation Server-Side**:
   - *Masalah*: Sesi tidak disimpan di database dan tidak ada *revocation list*. Logout hanya menghapus cookie di browser.
   - *Dampak*: Token yang dicuri/di-intercept tetap berlaku selama 7 hari penuh meskipun pengguna telah melakukan logout.
   - *Rekomendasi*: Tambahkan kolom `tokenVersion: Int @default(0)` pada model `User` atau tabel `Session` di PostgreSQL agar sesi dapat dibatalkan secara server-side.

### 🟡 MEDIUM RISK
4. **Kebocoran Data Privat pada Record Warisan (`userId: null`)**:
   - *Masalah*: Logika `getAnalysisByIdAction` mengizinkan User terdaftar untuk membaca data yang memiliki `userId: null`.
   - *Dampak*: Jika di masa depan ada data warisan atau data sistem tanpa pemilik yang memiliki catatan terenkripsi, pengguna biasa dapat mendekripsinya.
   - *Rekomendasi*: Batasi pembacaan data `userId: null` hanya untuk publik tanpa catatan terenkripsi, atau hanya untuk peran Admin.
5. **Ketiadaan Hak CRUD Mandiri bagi Pengguna Biasa**:
   - *Masalah*: Pengguna tidak dapat mengedit atau menghapus data analisis miliknya sendiri.
   - *Dampak*: Fitur CRUD terasa tidak lengkap dari perspektif aplikasi web, meskipun sesuai dengan perspektif integritas audit forensik.
   - *Rekomendasi*: Definisikan permission bersyarat kepemilikan (misal: `analysis:update_own` dan `analysis:delete_own`).
6. **Ketiadaan Validasi CSRF Kustom pada REST API Routes**:
   - *Masalah*: Endpoint `/api/analysis` dan `/api/auth/*` tidak memvalidasi token anti-CSRF custom.
   - *Dampak*: Potensi risiko request pemalsuan dari situs eksternal jika SameSite cookie terkompromi.

### 🔵 LOW / INFORMATIONAL RISK
7. **String Fallback Secret pada `getSessionSecret()`**:
   - *Masalah*: Terdapat string fallback hardcoded jika environment variable tidak terpasang.
   - *Rekomendasi*: Terapkan prinsip *fail-closed* yang melempar error saat secret lingkungan tidak ditemukan.
8. **Ketiadaan Nonce CSPRNG pada Token Payload**:
   - *Rekomendasi*: Tambahkan field `jti: crypto.randomBytes(16).toString("hex")` pada token payload untuk menjamin entropi unik pada setiap sesi yang diterbitkan.
