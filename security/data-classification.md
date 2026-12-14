# Klasifikasi Data dan Kontrol Perlindungan — CyberShield

Dokumen ini merupakan artefak **Checkpoint 2 Tugas 3 (Secrets, Perlindungan Data, Backup, dan Pemulihan)** yang mendefinisikan tingkat klasifikasi seluruh aset data pada aplikasi **CyberShield** beserta kontrol perlindungan saat disimpan (*at rest*), saat dikirim (*in transit*), kontrol akses (*RBAC*), retensi, dan pemusnahannya.

---

## 1. Skala Klasifikasi Data

| Kelas Data | Definisi | Dampak jika Bocor / Dimodifikasi |
| :--- | :--- | :--- |
| **Restricted (Sangat Rahasia)** | Kunci kriptografi, kredensial database, password hash, hash token sesi, dan catatan privat terenkripsi. | Kompromi penuh kerahasiaan data pengguna, pembajakan akun admin, atau dekripsi massal database. |
| **Confidential (Rahasia)** | Identitas pribadi pengguna (email, nama), riwayat analisis milik pengguna tertentu (`userId != null`), dan audit security log. | Pelanggaran privasi pengguna (PII) dan pengungkapan pola ancaman spesifik klien. |
| **Internal (Internal)** | Skema konfigurasi infrastruktur, hasil scan internal, aturan deteksi, dan indikator keamanan sistem. | Membantu penyerang memetakan arsitektur internal dan celah kontrol. |
| **Public (Publik)** | Halaman landing, data analisis publik (`userId = null` tanpa `encryptedNotes`), sampel URL latihan, respons cuaca Open-Meteo, dan spesifikasi OpenAPI. | Dampak minimal karena memang dimaksudkan untuk diakses publik. |

---

## 2. Matriks Klasifikasi & Perlindungan Data CyberShield

| No | Aset Data & Lokasi (`schema.prisma` / Konfigurasi) | Kelas Data | Perlindungan *At Rest* | Perlindungan *In Transit* | Kontrol Akses | Retensi & Pemusnahan |
| :-: | :--- | :---: | :--- | :--- | :--- | :--- |
| 1 | **Kunci Kriptografi & Secrets** (`AEAD_ENCRYPTION_KEY_HEX`, `SESSION_SECRET`, `HMAC_SECRET_KEY`, `DATABASE_URL`, `POSTGRES_PASSWORD`) | **Restricted** | Hanya di environment server/host (`.env`, `.env.local` dengan izin `chmod 600`), dikecualikan oleh `.gitignore` dan `.dockerignore`. | Tidak pernah dikirim ke klien (`server-only`); tidak ada prefix `NEXT_PUBLIC_`. | Hanya admin infrastruktur & proses server runtime (`nextjs` non-root). | Rotasi berkala (90 hari) atau segera saat insiden menggunakan `prisma/rotate-key.ts`. |
| 2 | **Kredensial Pengguna** (`User.passwordHash`) | **Restricted** | Password hashing lambat **Scrypt** dengan salt acak CSPRNG 16-byte ([`lib/auth/password.ts`](../lib/auth/password.ts)); plaintext tidak pernah disimpan. | HTTPS TLS 1.2/1.3 + HSTS melalui `cybershield-proxy`; body login tidak pernah dicatat di log. | Tidak pernah diekspos pada respons API mana pun. | Dihapus permanen saat penghapusan akun pengguna. |
| 3 | **Token Sesi Pengguna** (`Session.tokenHash`, `expiresAt`, `revokedAt`) | **Restricted** | Hanya hash **SHA-256** dari token CSPRNG 32-byte yang disimpan di PostgreSQL ([`lib/auth/session.ts`](../lib/auth/session.ts)); token mentah tidak pernah masuk DB. | Cookie `HttpOnly`, `SameSite=Lax`, `Secure` (production) di atas TLS 1.2/1.3. | Validasi server-side setiap request; `admin` dapat mencabut paksa via `revokeUserSessionsAction`. | Kedaluwarsa otomatis 7 hari (`expiresAt`) atau dicabut segera (`revokedAt`) saat logout. |
| 4 | **Catatan Analis Privat** (`Analysis.encryptedNotes`) | **Restricted** | Enkripsi terautentikasi **AEAD AES-256-GCM** (`enc:v1:<iv>:<tag>:<ct>`) dengan IV 96-bit CSPRNG unik dan AAD deterministik `analysis:${id}:encryptedNotes` ([`lib/crypto/aead.ts`](../lib/crypto/aead.ts)). | TLS 1.2/1.3 + HSTS; dekripsi hanya terjadi di server setelah lolos cek RBAC & kepemilikan. | Hanya pemilik (`analysis.userId === session.userId`) atau `admin`; **selalu `null` untuk `guest`**. | Dihapus/di-overwrite saat catatan dihapus atau analisis dihapus. |
| 5 | **Data Identitas Pengguna (PII)** (`User.email`, `User.name`, `User.role`) | **Confidential** | Tersimpan di PostgreSQL internal (`pgdata` volume terisolasi pada `internal-net`, tanpa port host). | TLS 1.2/1.3 + HSTS; dilindungi validasi CSRF berbasis `APP_ORIGIN`. | Hanya pemilik sesi (`/api/auth/me`) dan `admin`. | Disimpan selama akun aktif; backup terenkripsi kedaluwarsa sesuai siklus retensi 30 hari. |
| 6 | **Riwayat Analisis & Bukti Integritas** (`Analysis`: `url`, `riskScore`, `isSafe`, `recommendation`, `sha256`, `hmac`, `userId`) | **Confidential** *(jika `userId != null`)* / **Public** *(jika publik)* | PostgreSQL internal + integritas diverifikasi melalui fingerprint **SHA-256** dan tanda tangan **HMAC-SHA-256**. | TLS 1.2/1.3 + HSTS. | RBAC + kepemilikan `userId` (data warisan `userId = null` terisolasi dari `user` biasa; penuh untuk `admin`). | Retensi operasional; dapat dihapus pemilik/admin (terproteksi `409 Conflict` bila berelasi pada `/api/v1`). |
| 7 | **Indikator Keamanan** (`AnalysisIndicator`: `type`, `status`, `isAlert`, `detail`) | **Confidential** *(mengikuti induk `Analysis`)* | PostgreSQL internal dengan relasi `onDelete: Cascade` ke `Analysis`. | TLS 1.2/1.3 + HSTS. | Memeriksa kepemilikan `Analysis` induk (mitigasi IDOR pada `app/actions/indicators.ts`). | Dihapus otomatis saat `Analysis` induk dihapus. |
| 8 | **Log Keamanan Terpusat** (`lib/logging/security-logger.ts`, Nginx JSON logs) | **Confidential / Internal** | File log JSON terstruktur (rotasi `max-size: 10m`, `max-file: 5`) bebas dari password, token mentah, dan kunci enkripsi. | Pengiriman log internal melalui daemon kolektor lokal / TLS ke penyimpanan log. | Hanya `admin` / tim keamanan (read-only audit). | Retensi aktif 30 hari, arsip 90 hari. |
| 9 | **Data Cuaca & Sampel Latihan** (`GET /api/v1/cuaca`, `data/latihan-routing.ts`, `docs/api/openapi.yaml`) | **Public** | Tidak menyimpan PII; cuaca tidak di-cache (`Cache-Control: no-store`). | TLS 1.2/1.3 + HSTS; panggilan ke Open-Meteo memakai HTTPS dengan timeout 3 detik. | Terbuka untuk `guest`, `user`, dan `admin`. | Ephemeral / dokumentasi publik. |

---

## 3. Prinsip Penegakan Perlindungan Data

1. **Fail-Closed Cryptography**: Kegagalan verifikasi authentication tag AES-256-GCM atau ketiadaan `AEAD_ENCRYPTION_KEY_HEX` langsung melempar `CryptographicIntegrityError` tanpa fallback plaintext.
2. **Pemisahan Basis Data**: Basis data uji (`produk_test`) terpisah sepenuhnya dari basis data operasional (`cybershield`) dan menggunakan kunci dummy khusus uji pada `.env.test`.
3. **Minimisasi Eksposur Klien**: Wrapper sensitif memakai `import "server-only"`, tidak ada secret berawalan `NEXT_PUBLIC_`, dan kredensial demo dinonaktifkan pada `NODE_ENV=production`.
