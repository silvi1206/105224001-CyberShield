# Dokumentasi Keamanan Aplikasi — CyberShield `v0.3`

Dokumen ini merupakan artefak wajib **Tugas 3 Bagian B (Pengembangan Aplikasi Web — Autentikasi, Otorisasi, dan Pengujian Keamanan Aplikasi)** untuk produk **CyberShield (URL Security Analyzer)**. Seluruh uraian merujuk langsung pada implementasi kode aktual, basis data PostgreSQL + Prisma 7, serta hasil pengujian otomatis yang berjalan di repositori ini.

---

## 1. Arsitektur Autentikasi & Manajemen Sesi

### 1.1 Mekanisme Autentikasi Terimplementasi
CyberShield menerapkan autentikasi berbasis **Server-Side Session di PostgreSQL** yang dikelola pada [`lib/auth/session.ts`](../lib/auth/session.ts) dan [`app/actions/auth.ts`](../app/actions/auth.ts):

1. **Hashing Kata Sandi Lambat ([`lib/auth/password.ts`](../lib/auth/password.ts))**:
   - Menggunakan algoritma **Scrypt** (`N = 16384`, `r = 8`, `p = 1`, `keylen = 64 byte`) dengan *salt* acak 16-byte per akun dari CSPRNG (`crypto.randomBytes(16)`).
   - Verifikasi menggunakan perbandingan waktu konstan (`crypto.timingSafeEqual`) untuk mencegah *timing side-channel attack*.
2. **Sesi Server-Side & Penyimpanan Hash Token**:
   - Saat registrasi/login berhasil, server membangkitkan token mentah 32-byte (`64` karakter hex) via `crypto.randomBytes(32)`.
   - Basis data PostgreSQL (tabel `Session`) **hanya menyimpan hash SHA-256** (`tokenHash`, `@unique`) beserta `userId` (FK `onDelete: Cascade`), `expiresAt`, dan `revokedAt`. Token mentah tidak pernah disimpan di basis data maupun dicetak ke log.
   - Token mentah dikirim eksklusif melalui cookie `cybershield_session` dengan atribut `HttpOnly: true`, `Secure: process.env.NODE_ENV === "production"`, `SameSite: "lax"`, `Path: "/"`, dan `Max-Age: 604800` (7 hari).
3. **Validasi Per-Permintaan & Pencabutan Instan (*Revocation*)**:
   - Setiap Server Action dan Route Handler terproteksi memanggil `getAuthContext()` → `validateSessionToken()` langsung ke PostgreSQL (tanpa mempercayai payload cookie maupun header klien).
   - `logoutAction()` menandai `revokedAt = new Date()` di PostgreSQL dan menghapus cookie klien.
   - Administrator dapat mencabut seluruh sesi aktif pengguna target melalui `revokeUserSessionsAction(targetUserId)`.
4. **Proteksi CSRF ([`lib/auth/csrf.ts`](../lib/auth/csrf.ts))**:
   - Seluruh endpoint API mutasi (`POST`, `PATCH`, `DELETE`) pada `/api/analysis/**` dan `/api/auth/logout` memvalidasi kesesuaian `Origin` (atau `Referer` ketat sebagai fallback) terhadap daftar *canonical origin* dari `APP_ORIGIN` (tidak mempercayai `X-Forwarded-Host` mentah dari klien). Permintaan tanpa `Origin` atau dengan `Origin: null` ditolak secara *fail-closed* (`403 Forbidden`).

### 1.2 Evaluasi Pustaka Autentikasi (Better Auth 1.x vs Implementasi Server-Side Session)
Sesuai rancangan pada [`docs/api/rancangan-autentikasi-dan-akses.md`](api/rancangan-autentikasi-dan-akses.md), **Better Auth 1.x** dipilih sebagai pustaka acuan arsitektural apabila fitur autentikasi diperluas ke OAuth/SSO/passkey pada fase proyek akhir karena dukungan native Prisma adapter, TypeScript end-to-end, dan sesi database. Pada rilis **`v0.3`**, CyberShield mempertahankan dan mengeraskan implementasi **Server-Side Session PostgreSQL + Scrypt + RBAC + CSRF** yang telah diaudit penuh di Milestone 2–3 agar tidak mematahkan skema `User`/`Session` Prisma, pengujian regresi, dan fitur AEAD yang sudah stabil.

---

## 2. Matriks Hak Akses (RBAC) & Aturan Kepemilikan Data

CyberShield menegakkan tiga peran pada [`lib/auth/rbac.ts`](../lib/auth/rbac.ts): `guest` (tamu tanpa sesi), `user` (pengguna terdaftar), dan `admin` (administrator keamanan).

| Sumber Daya / Operasi | Endpoint / Server Action | `guest` | `user` | `admin` | Cek Kepemilikan (`userId`) |
| :--- | :--- | :---: | :---: | :---: | :--- |
| Analisis URL interaktif | `POST /api/v1/analyses/sign`, `POST /api/v1/analyses/verify`, `GET /api/v1/public-key` | Ya | Ya | Ya | Publik (tanpa data privat) |
| Daftar analisis terproteksi | `GET /api/analysis`, `getAnalysesAction` | Publik saja (`userId = null`, tanpa catatan) | Milik sendiri (`userId = session.userId`) | Semua data | Ya (filter server-side) |
| Detail analisis terproteksi | `GET /api/analysis/[id]`, `getAnalysisByIdAction` | `403` untuk data privat | Ya (hanya milik sendiri; `403` lintas pemilik & warisan) | Ya (semua data) | Ya (`analysis.userId === auth.userId`) |
| Simpan analisis baru | `POST /api/analysis`, `createAnalysisAction` | `403` | Ya (otomatis terikat `userId` sesi) | Ya | Server menetapkan `userId` |
| Ubah / hapus analisis | `PATCH/DELETE /api/analysis/[id]`, `update/deleteAnalysisAction` | `403` | `403` | Ya | Khusus `admin` (`analysis:update/delete`) |
| Baca detail indikator | `getIndicatorByIdAction` | `403` (indikator privat) | Ya (hanya milik sendiri; `403` lintas pemilik) | Ya | Ya (via `indicator.analysis.userId`) |
| Tambah / ubah / hapus indikator | `create/update/deleteIndicatorAction` | `403` | `403` | Ya | Khusus `admin` (`indicator:*`) |
| Cabut seluruh sesi pengguna | `revokeUserSessionsAction` | `403` | `403` | Ya | Khusus `admin` |
| Registrasi / Login / Logout | `POST /api/auth/register`, `/login`, `/logout`, `app/actions/auth.ts` | Ya (register/login) | Ya (logout sesi sendiri) | Ya | Berbasis cookie `HttpOnly` |

**Prinsip Pertahanan Berlapis (*Defense-in-Depth*)**: Pemeriksaan autentikasi, peran, dan kepemilikan tidak bergantung pada `middleware.ts`/`proxy.ts` semata (untuk menghindari kelas kerentanan bypass middleware seperti **CVE-2025-29927**), melainkan ditegakkan langsung di setiap Server Action dan Route Handler.

---

## 3. Pemetaan Risiko OWASP Top 10:2025 & Kontrol Keamanan

CyberShield memetakan **7 kategori OWASP Top 10:2025** terhadap ancaman nyata produk beserta kontrol yang telah diimplementasikan dan dibuktikan:

| Kategori OWASP 2025 | Ancaman pada CyberShield | Kontrol yang Diimplementasikan | Bukti Kode & Pengujian |
| :--- | :--- | :--- | :--- |
| **`A01:2025` — Broken Access Control** | IDOR membaca/mengubah `Analysis` dan `AnalysisIndicator` milik pengguna lain, eskalasi peran `user` ke `admin`, akses data warisan `userId = null`, serta serangan CSRF cross-origin. | Penegakan RBAC `hasPermission()` + verifikasi kepemilikan `analysis.userId === auth.userId` di seluruh Server Actions & `/api/analysis/**`; penghapusan total bypass `overrideAuth`; validasi CSRF berbasis `APP_ORIGIN` (`validateCsrf`). | [`lib/auth/rbac.ts`](../lib/auth/rbac.ts), [`lib/auth/csrf.ts`](../lib/auth/csrf.ts), [`app/api/analysis/[id]/route.ts`](../app/api/analysis/[id]/route.ts), [`app/actions/indicators.ts`](../app/actions/indicators.ts), uji `SEC-01` s.d. `SEC-08`. |
| **`A02:2025` — Security Misconfiguration** | Kebocoran kredensial demo di client bundle, port database 5432 terbuka ke internet, kontainer berjalan sebagai `root`, atau protokol TLS lawas aktif. | Kredensial demo dihapus dari client production; kontainer non-root `uid=1001`, `ReadonlyRootfs=true`, `cap_drop: [ALL]`, `no-new-privileges:true`; `app` & `db` di `internal-net` tanpa port publik; Nginx hanya mengizinkan TLS 1.2/1.3 + HSTS. | [`Dockerfile`](../Dockerfile), [`docker-compose.yml`](../docker-compose.yml), [`deploy/nginx/cybershield.conf`](../deploy/nginx/cybershield.conf), [`security/tls-check.txt`](../security/tls-check.txt), [`security/container-hardening.md`](../security/container-hardening.md). |
| **`A03:2025` — Software Supply Chain Failures** | Kerentanan pada dependensi pihak ketiga / citra dasar kontainer yang tidak terpantau. | Pemindaian rutin Trivy terhadap image `app` & `migrator` dan pembuatan SBOM CycloneDX 1.7 JSON; pin `package-lock.json` dan audit `gitleaks` riwayat Git. | [`security/image-scanning.md`](../security/image-scanning.md), [`security/gitleaks.json`](../security/gitleaks.json), [`security/evidence/container-security/`](../security/evidence/container-security/). |
| **`A04:2025` — Cryptographic Failures** | Kebocoran catatan analis di database, manipulasi ciphertext/AAD, pemalsuan laporan analisis URL, atau penyimpanan sandi lemah. | Enkripsi `encryptedNotes` memakai **AES-256-GCM (AEAD)** dengan 96-bit CSPRNG IV dan AAD terikat UUID baris (*fail-closed*); tanda tangan digital **Ed25519 (RFC 8032)** + `KeyLifecycleManager`; hashing sandi **Scrypt**. | [`lib/crypto/aead.ts`](../lib/crypto/aead.ts), [`lib/crypto/signature.ts`](../lib/crypto/signature.ts), [`lib/crypto/key-lifecycle.ts`](../lib/crypto/key-lifecycle.ts), [`lib/auth/password.ts`](../lib/auth/password.ts), uji `SIG-01..SIG-10` & `SEC-09`. |
| **`A05:2025` — Injection** | SQL Injection melalui parameter URL/query/ID, atau payload JSON rusak/tipe tidak sesuai. | Seluruh kueri basis data memakai **Prisma ORM** terparameterisasi tanpa raw SQL concatenation; seluruh input body, query, dan UUID divalidasi ketat dengan skema **Zod**. | [`lib/validation.ts`](../lib/validation.ts), [`lib/api/analyses-schema.ts`](../lib/api/analyses-schema.ts), uji `tests/api/analyses.test.ts` & `analyses-id.test.ts`. |
| **`A07:2025` — Authentication Failures** | Pembajakan sesi, penggunaan ulang token setelah logout, pencurian cookie via XSS, atau brute-force login. | Token 32-byte CSPRNG disimpan sebagai hash SHA-256 di PostgreSQL (`Session`), cookie `HttpOnly + SameSite=Lax + Secure`, pencabutan sesi instan (`revokedAt`) pada logout & admin revoke, serta aturan deteksi brute-force `RULE-01`. | [`lib/auth/session.ts`](../lib/auth/session.ts), [`app/actions/auth.ts`](../app/actions/auth.ts), [`security/detection/rule-01-auth-bruteforce.yml`](../security/detection/rule-01-auth-bruteforce.yml), uji `SEC-06` & `SEC-07`. |
| **`A09:2025` — Security Logging & Alerting Failures** | Serangan brute-force, probing IDOR, tampering AEAD, atau CSRF tidak terdeteksi karena log tidak terstruktur atau berisi rahasia. | Logger keamanan terstruktur JSONL UTC (`lib/logging/security-logger.ts`) dengan redaksi otomatis field sensitif, konfigurasi Fluent Bit terpusat, dan 4 aturan deteksi otomatis yang telah diuji & disetel. | [`lib/logging/security-logger.ts`](../lib/logging/security-logger.ts), [`deploy/logging/fluent-bit.conf`](../deploy/logging/fluent-bit.conf), [`security/alerts-analysis.md`](../security/alerts-analysis.md). |

---

## 4. Ringkasan Pengujian Keamanan Otomatis

Seluruh pengujian otomatis dijalankan terisolasi terhadap basis data uji **`produk_test`** (memiliki pengaman `assertTestDatabase()` agar tidak pernah menyentuh basis data pengembangan `cybershield`) menggunakan data sintetis murni yang dibersihkan kembali pada `afterAll`.

Berkas pengujian keamanan baru: [`tests/security/authz-security.test.ts`](../tests/security/authz-security.test.ts) (`npm run test:run`):

| Kode Uji | Skenario Keamanan | Hasil Harapan | Status |
| :---: | :--- | :--- | :---: |
| **`SEC-01`** | Tamu (`guest`) mencoba membuat analisis via Server Action & `POST /api/analysis` | Ditolak `403 Forbidden` | **LULUS** |
| **`SEC-02`** | Tamu (`guest`) membaca `Analysis` privat dan `AnalysisIndicator` privat milik User A | Ditolak `403 Forbidden` | **LULUS** |
| **`SEC-03`** | Salah peran (`user`) mencoba `PATCH`/`DELETE` analisis, `createIndicatorAction`, dan `revokeUserSessionsAction` | Seluruhnya ditolak `403 Forbidden` | **LULUS** |
| **`SEC-04`** | Uji IDOR lintas pemilik: User A membaca data miliknya vs data `Analysis` & `Indicator` milik User B | Milik sendiri `200`/sukses; milik User B ditolak `403` | **LULUS** |
| **`SEC-05`** | Isolasi data warisan (`userId = null`): User biasa vs Admin | User biasa ditolak `403`; Admin diizinkan `200` | **LULUS** |
| **`SEC-06`** | Admin terautentikasi membaca/memperbarui data lintas pemilik dan mencabut sesi User B | Operasi sukses; token User B langsung tidak valid | **LULUS** |
| **`SEC-07`** | Verifikasi hash SHA-256 di tabel `Session`, `logoutAction`, replay token lama, dan token palsu | Raw token tidak ada di DB; replay & token palsu ditolak (`guest`) | **LULUS** |
| **`SEC-08`** | Uji CSRF pada mutasi cross-origin (`https://evil-attacker.example`) dan tanpa header `Origin` | Ditolak `403 Forbidden` | **LULUS** |
| **`SEC-09`** | Hashing sandi Scrypt dengan salt acak unik & verifikasi sandi benar/salah | Dua hash berbeda; verifikasi benar `true`, salah `false` | **LULUS** |

Selain suite `tests/security/`, repositori ini juga memiliki pengujian API REST (`tests/api/analyses.test.ts`, `analyses-id.test.ts`, `cuaca.test.ts`), pengujian layanan eksternal (`tests/eksternal/cuaca.test.ts`), dan pengujian tanda tangan digital Ed25519 + siklus hidup kunci (`tests/crypto/signature.test.ts`).

---

## 5. Batasan Sistem & Risiko Tersisa (Untuk Tahap Proyek Akhir)

Sesuai prinsip transparansi keamanan, beberapa batasan yang masih ada pada rilis **`v0.3`** dicatat secara eksplisit untuk ditindaklanjuti pada Proyek Akhir:

1. **Pemisahan Kontrak `/api/v1/analyses/**` vs `/api/analysis/**`**:
   - Endpoint REST publik `/api/v1/analyses/**` mengikuti kontrak OpenAPI Modul 8–9 (`security: []`) agar kompatibel dengan pengujian praktikum API dan klien anonim tanpa sesi. Sementara seluruh alur data privat pengguna (`encryptedNotes`, kepemilikan `userId`, manajemen indikator) diamankan penuh di `/api/analysis/**` dan Server Actions (`app/actions/**`). Pada Proyek Akhir, seluruh endpoint mutasi `/api/v1/analyses/**` disarankan disatukan di bawah autentikasi sesi + RBAC.
2. **Kerentanan Dependensi Image Container (Trivy)**:
   - Hasil pemindaian Trivy aktual mencatat 2 temuan `CRITICAL` pada Next.js `16.3.8` (`GHSA-2464-fhr4-w9xw`, `GHSA-673q-mjm6-r5xr`, perbaikan di `16.4.1`) dan 2 temuan `CRITICAL` tambahan pada `tinypool 1.1.1` di image `migrator` (lihat [`security/image-scanning.md`](../security/image-scanning.md)). Pembaruan versi dependensi dan build ulang image dijadwalkan sebelum deployment produksi publik.
3. **Rate Limiting di Reverse Proxy & Atomisitas Rotasi Kunci AEAD**:
   - Pembatasan laju permintaan (*rate limiting*) berbasis IP/akun pada Nginx serta pembungkusan `prisma.$transaction()` pada skrip [`prisma/rotate-key.ts`](../prisma/rotate-key.ts) dicatat sebagai prioritas peningkatan Proyek Akhir.
4. **Halaman Dashboard Admin Khusus**:
   - Peran `admin` sudah ditegakkan penuh pada sisi backend (RBAC & `revokeUserSessionsAction`), namun antarmuka panel administrasi terdedikasi di frontend belum dibuat pada `v0.3`.
