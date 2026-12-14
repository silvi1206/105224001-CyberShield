# Manajemen Secrets, Prosedur Rotasi, dan Audit Riwayat Git — CyberShield

Dokumen ini merupakan artefak **Checkpoint 2 Tugas 3** yang mendokumentasikan inventaris secrets, lokasi penyimpanan, mekanisme rotasi, serta hasil pemindaian riwayat Git menggunakan **Gitleaks** ([`security/gitleaks.json`](gitleaks.json)).

> **Kebijakan Kerahasiaan**: Dokumen ini **hanya mencantumkan nama variabel**, bukan nilai rahasia aktual.

---

## 1. Inventaris Secrets & Lokasi Penyimpanan

| Nama Variabel | Fungsi Kriptografi / Operasional | Lokasi Penyimpanan Runtime | Format & Standar Entropi | Status di Git & Docker |
| :--- | :--- | :--- | :--- | :--- |
| **`AEAD_ENCRYPTION_KEY_HEX`** | Kunci simetris 256-bit untuk enkripsi terautentikasi AES-256-GCM kolom `Analysis.encryptedNotes` ([`lib/crypto/aead.ts`](../lib/crypto/aead.ts)). | `.env` (dev) / Host environment secret manager -> disuntik ke `app` di `docker-compose.yml` (`${AEAD_ENCRYPTION_KEY_HEX:?...}`). | 64 karakter hex CSPRNG (`crypto.randomBytes(32).toString("hex")`). | Diabaikan `.gitignore` (`.env*`) & `.dockerignore`. |
| **`SESSION_SECRET`** | Kunci penandatanganan/salt server-side session ([`lib/auth/session.ts`](../lib/auth/session.ts)). | Host environment -> disuntik wajib ke `app` di `docker-compose.yml`. | Minimal 32 byte acak CSPRNG (64 hex). | Diabaikan `.gitignore` & `.dockerignore`. |
| **`HMAC_SECRET_KEY`** | Kunci untuk tanda tangan integritas HMAC-SHA-256 pada data analisis ([`lib/crypto/hmac.ts`](../lib/crypto/hmac.ts)). | `.env` / Host environment server-only. | 64 karakter hex CSPRNG (256-bit). | Diabaikan `.gitignore` & `.dockerignore`. |
| **`POSTGRES_PASSWORD`** | Kata sandi akun database PostgreSQL pada service `db`. | Host environment -> disuntik wajib ke `db` (`${POSTGRES_PASSWORD:?...}`); tanpa default hardcoded. | Minimal 24 karakter acak berentropi tinggi. | Tidak ada di repo; wajib disuplai operator. |
| **`DATABASE_URL`** | URI koneksi PostgreSQL internal (`postgresql://<user>:<encoded_pwd>@db:5432/<db>?schema=public`). | `.env` (dev), `.env.test` (khusus `produk_test`), host env (prod) -> disuntik wajib ke `app` & `migrator`. | Password wajib di-*percent-encode* (RFC 3986). | Diabaikan `.gitignore` & `.dockerignore`. |
| **`CUACA_API_KEY`** *(opsional)* | Cadangan kunci API jika beralih dari Open-Meteo (tanpa key) ke layanan cuaca berkunci. | `.env.local` (dikomentari) / server-only env (`lib/eksternal/cuaca.ts` memakai `import "server-only"`). | Mengikuti spesifikasi penyedia layanan. | Diabaikan `.gitignore` & `.dockerignore`. |
| **TLS Private Key (`privkey.pem`)** | Kunci privat sertifikat X.509 untuk terminasi HTTPS di `cybershield-proxy`. | Volume read-only host `./deploy/certs:/etc/nginx/certs:ro` (`chmod 600`). | RSA >= 2048-bit atau ECDSA P-256 (Let's Encrypt / CA). | Pola `*.pem`, `*.key` diblokir oleh `.gitignore` & `.dockerignore`. |

Template variabel tanpa nilai rahasia tersimpan di [`.env.example`](../.env.example) (diizinkan Git melalui `!.env.example`).

---

## 2. Prosedur Rotasi Secrets

### A. Rotasi Kunci AEAD (`AEAD_ENCRYPTION_KEY_HEX`)
CyberShield menyediakan skrip rotasi khusus [`prisma/rotate-key.ts`](../prisma/rotate-key.ts) (`npm run crypto:rotate`):
1. **Pra-Rotasi**: Ambil backup PostgreSQL terverifikasi terlebih dahulu (`scripts/security/backup-restore-test.mjs` / `pg_dump`) dan pastikan tidak ada mutasi aktif (*maintenance window* singkat).
2. **Pembangkitan Kunci Baru**: Skrip membangkitkan kunci 256-bit baru via CSPRNG `crypto.randomBytes(32).toString("hex")` dan memverifikasi kunci baru berbeda dari kunci lama.
3. **Verifikasi di Memori (*Pre-Verification*)**: Seluruh record `Analysis.encryptedNotes` didekripsi dengan kunci lama dan dienkripsi ulang dengan kunci baru + IV acak 96-bit baru di memori sebelum mutasi DB dijalankan.
4. **Pembaruan DB & Environment**: Ciphertext baru ditulis ke PostgreSQL, diikuti pembaruan `AEAD_ENCRYPTION_KEY_HEX` pada penyimpanan secret/environment, lalu restart container `cybershield-app`.
5. **Verifikasi Pasca-Rotasi**: Jalankan verifikasi dekripsi baca-saja terhadap seluruh baris `encryptedNotes` dan pastikan log aplikasi tidak pernah mencetak nilai kunci lama maupun baru.

### B. Rotasi `SESSION_SECRET` & Pencabutan Sesi Darurat
1. Bangkitkan nilai `SESSION_SECRET` baru (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
2. Bila terjadi indikasi kompromi sesi massal, tandai seluruh sesi aktif pada tabel `Session` sebagai dicabut (`UPDATE "Session" SET "revokedAt" = NOW() WHERE "revokedAt" IS NULL;`) atau per pengguna melalui `revokeUserSessionsAction`.
3. Perbarui variabel lingkungan dan restart `cybershield-app`.

### C. Rotasi `POSTGRES_PASSWORD` & `DATABASE_URL`
1. Jalankan `ALTER USER <postgres_user> WITH PASSWORD '<password_baru>';` pada instance PostgreSQL.
2. Perbarui `POSTGRES_PASSWORD` dan `DATABASE_URL` (dengan *percent-encoding* karakter khusus) secara serentak pada host environment.
3. Restart stack (`docker compose up -d`) dan verifikasi healthcheck `cybershield-db` serta `cybershield-app` (`/api/health`).

### D. Jadwal Rotasi Berkala
- **Kunci AEAD & HMAC**: Setiap 90 hari atau segera bila terindikasi paparan.
- **Password Database & `SESSION_SECRET`**: Setiap 90 hari atau segera setelah pergantian personel/insiden.
- **Sertifikat TLS**: Otomatis setiap 60 hari (Let's Encrypt / Certbot sebelum masa berlaku 90 hari habis).

---

## 3. Hasil Pemindaian Riwayat Git (`security/gitleaks.json`)

Pemindaian penuh seluruh riwayat commit Git dijalankan menggunakan **Gitleaks v8.30.1**:

```powershell
gitleaks git --report-format json --report-path security/gitleaks.json --redact --exit-code 0
```

### Ringkasan Eksekusi Aktual
- **Versi Scanner**: `gitleaks 8.30.1`
- **Cakupan**: **7 commits** (~3.01 MB total riwayat Git) dipindai dalam `952 ms`
- **Total Temuan**: **1 temuan** (tersimpan dalam bentuk teredaksi pada [`security/gitleaks.json`](gitleaks.json))

### Analisis Triage Temuan

| RuleID | Berkas & Baris | Commit | Klasifikasi Triage | Analisis & Tindak Lanjut |
| :--- | :--- | :--- | :---: | :--- |
| `generic-api-key` | `README.md:169` | `8fa53bb` | **False Positive (Dummy Placeholder)** | Baris tersebut hanya contoh dokumentasi variabel lama `APP_CRYPTO_KEY_HEX` dengan nilai hex berurutan dummy (bukan kunci riil dan bukan nama variabel aktif `AEAD_ENCRYPTION_KEY_HEX`). Tidak ada secret produksi yang pernah masuk ke riwayat Git. Rekomendasi pembersihan: ganti contoh di `README.md` menjadi `<generate-64-hex-with-csprng>` pada pembaruan dokumentasi berikutnya. |

### Konfirmasi Pengamanan Kebocoran Secret
- `.env`, `.env.local`, dan `.env.test` **tidak pernah ter-commit** dan diblokir oleh `.gitignore` (`.env*`) serta `.dockerignore`.
- Seluruh 7 commit riwayat Git bebas dari kredensial produksi nyata (`0 True Positive leaks`).
