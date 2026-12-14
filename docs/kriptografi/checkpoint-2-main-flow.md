# Checkpoint 2 Tugas 3 (Kriptografi) — Integrasi Alur Utama

- **Produk**: CyberShield (URL Security Analyzer)
- **Alur Utama Terintegrasi**: Masukan URL pengguna → Engine Analisis Keamanan (`analyzeUrl` + `sha256`) → Penandatanganan Digital **Ed25519** (`POST /api/v1/analyses/sign`) → Pengambilan Kunci Publik (`GET /api/v1/public-key`) → Verifikasi Independen (`POST /api/v1/analyses/verify`).
- **Catatan Rilis**: Sesuai ketentuan checkpoint, tag `v0.3` **belum dibuat** pada tahap ini (dibuat saat pengumpulan akhir Pekan 13).

---

## 1. Alur Data End-to-End (Masukan → Keluaran Terverifikasi)

```text
[1. Masukan Klien]
   POST /api/v1/analyses/sign { "url": "http://klaim-hadiah-kilat.xyz/verifikasi.php" }
          │
          ▼
[2. Validasi & Engine Analisis CyberShield (Server)]
   - Validasi Zod urlSchema (http:// atau https://)
   - analyzeUrl(url) -> riskScore, isSafe, recommendation, indicators[]
   - sha256(url)     -> fingerprint 64-hex
          │
          ▼
[3. Kanonisasi & Penandatanganan Digital Ed25519 (Server-Only)]
   - canonicalizePayload(report) -> JSON deterministik terurut kunci
   - signAnalysisReport(report) memakai SIGNING_PRIVATE_KEY_PEM (active keyId)
   - Output: { report, indicators, digitalSignature: { algorithm: "Ed25519", keyId, signature, signedAt } }
          │
          ▼
[4. Distribusi Kunci Publik]
   GET /api/v1/public-key -> { activeKeyId, publicKeyPem, keys: [...] }
   (Kunci privat TIDAK PERNAH diekspos ke klien)
          │
          ▼
[5. Verifikasi Keluaran (Klien / Auditor / Sistem Pihak Ketiga)]
   POST /api/v1/analyses/verify { report, signature, keyId, publicKeyPem? }
   - Memeriksa status keyId (menolak revoked/destroyed) & panjang tanda tangan 64 byte
   - crypto.verify(null, canonicalBytes, publicKey, sigBuf)
   - Output: { valid: true | false, algorithm: "Ed25519", keyId, reason? }
```

---

## 2. Tabel Peran Kunci pada Alur Utama

| Komponen Kunci | Format | Pemilik | Tempat Simpan | Digunakan di Endpoint |
| :--- | :--- | :--- | :--- | :--- |
| **Kunci Privat Ed25519** (`SIGNING_PRIVATE_KEY_PEM`) | PKCS#8 PEM | Server CyberShield | Env server-only / secret manager (fail-closed di production jika kosong; ephemeral CSPRNG di dev/test) | `POST /api/v1/analyses/sign` (hanya untuk `crypto.sign`) |
| **Kunci Publik Ed25519** (`SIGNING_PUBLIC_KEY_PEM`) | SPKI PEM + `keyId` | Publik / Auditor / Klien | Dipublikasikan dinamis via `GET /api/v1/public-key` | `GET /api/v1/public-key` & `POST /api/v1/analyses/verify` (`crypto.verify`) |

---

## 3. Hasil Skenario Uji (8 dari 8 Skenario Lulus — Target Minimal 5 Skenario / 4 Lulus)

Berkas uji otomatis: [`tests/crypto/signature.test.ts`](../../tests/crypto/signature.test.ts)  
Perintah eksekusi: `npx vitest run tests/crypto/signature.test.ts`

| Kode Uji | Skenario Uji | Ekspektasi | Hasil Aktual | Status |
| :---: | :--- | :--- | :--- | :---: |
| **`SIG-01`** | Pembangkitan pasangan kunci Ed25519, penandatanganan, dan verifikasi laporan `Analysis` valid | `algorithm === "Ed25519"`, panjang tanda tangan 64 byte, `valid: true` | Lulus (`valid: true`, `keyId` cocok) | **LULUS** |
| **`SIG-02`** | Deteksi *tampering* `riskScore` (`95` → `94`) setelah penandatanganan | Verifikasi gagal (`valid: false`) dengan alasan jelas | Lulus (`valid: false`) | **LULUS** |
| **`SIG-03`** | Deteksi *tampering* `recommendation` setelah penandatanganan | Verifikasi gagal (`valid: false`) | Lulus (`valid: false`) | **LULUS** |
| **`SIG-04`** | Deteksi *impersonation* (verifikasi memakai kunci publik pasangan kunci lain) | Verifikasi gagal (`valid: false`) | Lulus (`valid: false`) | **LULUS** |
| **`SIG-05`** | Penolakan *fail-closed* tanda tangan korup / panjang bukan 64 byte | Verifikasi gagal (`valid: false`, pesan panjang 64 byte) | Lulus (`valid: false`) | **LULUS** |
| **`SIG-06`** | Determinisme kanonisasi JSON (urutan properti objek diacak) | Tetap terverifikasi sah (`valid: true`) | Lulus (`valid: true`) | **LULUS** |
| **`SIG-07`** | Alur utama end-to-end Route Handlers: `GET /api/v1/public-key` → `POST /api/v1/analyses/sign` → `POST /api/v1/analyses/verify` (valid & tampered) + cek tanpa bocoran `PRIVATE KEY` | Valid `true`, tampered `false`, respons bebas `PRIVATE KEY` | Lulus seluruh asersi HTTP `200` | **LULUS** |
| **`SIG-08`** | Eksperimen siklus hidup kunci (`KeyLifecycleManager`: rotasi `active` → `verify_only`, pencabutan `revoked`, dan pemusnahan `destroyed`) | Selama grace period v1 tetap valid; setelah `revoked` ditolak; material privat dimusnahkan | Lulus seluruh transisi siklus hidup | **LULUS** |

### Ringkasan Keluaran Vitest

```text
 RUN  v3.2.7 D:/Project CyberShield/cybershield

 ✓ tests/crypto/signature.test.ts (8 tests) 78ms

 Test Files  1 passed (1)
      Tests  8 passed (8)
```
