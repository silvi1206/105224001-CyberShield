# Checkpoint 1 Tugas 3 (Kriptografi) — Latihan Pekan 9: Integrasi Kunci Publik

- **Produk**: CyberShield (URL Security Analyzer)
- **Mekanisme Kunci Publik Dipilih**: **Tanda Tangan Digital Ed25519 (RFC 8032)** menggunakan pustaka standar bawaan Node.js (`node:crypto`)
- **Kode Implementasi & Skrip Latihan**:
  - Primitif tanda tangan digital: [`lib/crypto/signature.ts`](../../lib/crypto/signature.ts)
  - Pengelola siklus hidup kunci: [`lib/crypto/key-lifecycle.ts`](../../lib/crypto/key-lifecycle.ts)
  - Skrip latihan mandiri: [`scripts/crypto/demo-ed25519.mjs`](../../scripts/crypto/demo-ed25519.mjs)

---

## 1. Alasan Pemilihan Ed25519 untuk CyberShield

Pada Milestone 2, CyberShield menggunakan **HMAC-SHA-256** (simetris) untuk integritas internal laporan analisis URL. Kekurangan HMAC adalah verifikator eksternal (auditor atau pengguna akhir) harus mengetahui kunci rahasia bersama untuk memverifikasi laporan.

Dengan menambahkan **Tanda Tangan Digital Ed25519**:
1. **Verifikasi Publik & *Non-Repudiation***: Server CyberShield menandatangani laporan hasil analisis (`url`, `riskScore`, `isSafe`, `recommendation`, `sha256`, `createdAt`) menggunakan **kunci privat**, sementara siapa pun dapat memverifikasi keaslian dan integritas laporan menggunakan **kunci publik** tanpa membocorkan kunci privat.
2. **Keamanan Modern & Tanpa Dependensi Tambahan**: Ed25519 (RFC 8032) tersedia langsung di `node:crypto`, bersifat deterministik (kebal terhadap serangan *nonce reuse* seperti pada ECDSA), berukuran kecil (64 byte), dan cepat.

---

## 2. Tabel Peran Kunci Produk CyberShield

| Jenis / Nama Kunci | Kunci Publik | Kunci Privat / Rahasia | Pemilik | Tempat Simpan | Peran & Cakupan Penggunaan |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Kunci Tanda Tangan Laporan Analisis (Ed25519)** | `SIGNING_PUBLIC_KEY_PEM` (SPKI PEM + `keyId` SHA-256) | `SIGNING_PRIVATE_KEY_PEM` (PKCS#8 PEM) | Server Aplikasi CyberShield | **Privat**: Environment variabel server-only (`.env` / secret vault host, tidak masuk Git/Docker image).<br>**Publik**: Dipublikasikan melalui endpoint `GET /api/v1/public-key`. | **Privat** menandatangani laporan kanonikal hasil analisis URL.<br>**Publik** memverifikasi keaslian & integritas laporan oleh pengguna/auditor eksternal. |
| **Sertifikat & Kunci TLS Reverse Proxy (X.509 RSA-2048 / ECDSA)** | `fullchain.pem` (Sertifikat publik X.509) | `privkey.pem` (Kunci privat TLS) | Host Infrastruktur (`cybershield-proxy` Nginx) | Volume host read-only `./deploy/certs:/etc/nginx/certs:ro` (`chmod 600`, diblokir `.gitignore` & `.dockerignore`). | **Publik** mengautentikasi identitas server HTTPS ke browser.<br>**Privat** menyelesaikan jabat tangan TLS 1.2/1.3. |
| **Kunci Enkripsi Catatan Privat (AEAD AES-256-GCM)** | *(Tidak ada — simetris)* | `AEAD_ENCRYPTION_KEY_HEX` (256-bit / 64 hex) | Server Aplikasi CyberShield | Environment variabel server-only host; salinan cadangan terpisah dari dump DB. | Melindungi kerahasiaan & integritas kolom `Analysis.encryptedNotes` di PostgreSQL. |
| **Kunci Integritas Internal & Sesi (HMAC / Session)** | *(Tidak ada — simetris)* | `HMAC_SECRET_KEY`, `SESSION_SECRET` | Server Aplikasi CyberShield | Environment variabel server-only host (wajib pada `docker-compose.yml`). | Tanda tangan internal HMAC-SHA-256 dan pengamanan token sesi server-side. |

---

## 3. Hasil Eksekusi Alur Latihan (`scripts/crypto/demo-ed25519.mjs`)

Perintah: `node scripts/crypto/demo-ed25519.mjs`

```text
=== DEMO TANDA TANGAN DIGITAL Ed25519 CYBERSHIELD (PEKAN 9) ===
Algorithm           : Ed25519 (RFC 8032, Node.js node:crypto)
Key ID (kid)        : ed25519-9e8f6dc9a75eb1ea
Signature (64 byte) : JuZOOHAtAUEpJQ_XVwesL7L_xRLtXt0ImIZrZfOyzMbbnoNeRfP4Iyizbgr6G_aQutjFh9IFerneFpPjQCiIAw
1. Verify asli      : PASS (VALID)
2. Verify tampered  : PASS (DITOLAK)
3. Verify wrong key : PASS (DITOLAK)
```
