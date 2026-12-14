# Rancangan Fitur Kriptografi Kunci Publik & Manajemen Kunci — CyberShield `v0.3` (Tugas 3 Bagian B)

Dokumen ini memaparkan rancangan fitur **Verifikasi Laporan Analisis URL Bertanda Tangan Digital Ed25519** (*Publicly Verifiable Security Reports*) beserta pengelolaan siklus hidup kunci dan penanganan kompromi untuk **CyberShield `v0.3`**.

---

## 1. Masalah Pengguna & Latar Belakang

Pada CyberShield **v0.1–v0.2**, integritas laporan hasil analisis URL hanya dilindungi oleh **HMAC-SHA-256** (kunci simetris rahasia milik server). Mekanisme simetris tersebut memiliki keterbatasan nyata bagi pengguna produk:

1. **Pengguna akhir / penerima laporan** yang menerima hasil pemindaian URL (misalnya salinan JSON laporan dari tim IT atau rekan kerja) tidak dapat memverifikasi sendiri apakah laporan tersebut benar-benar diterbitkan oleh CyberShield atau sudah dimodifikasi (`riskScore: 95` diubah menjadi `0`, `isSafe: false` diubah menjadi `true`).
2. **Pihak ketiga / auditor** tidak mungkin diberi kunci rahasia HMAC server, karena siapa pun yang memegang kunci HMAC dapat **memalsukan** laporan baru atas nama CyberShield (*no non-repudiation*).

---

## 2. Pengguna Target & Model Ancaman

### A. Pengguna Target
1. **Pengguna Akhir CyberShield**: Membutuhkan jaminan bahwa laporan keamanan URL yang dibagikan kepadanya autentik dan tidak diubah di tengah jalan.
2. **Auditor Keamanan / Sistem Integrasi Eksternal**: Membutuhkan cara memverifikasi laporan secara independen menggunakan kunci publik (`GET /api/v1/public-key`) tanpa perlu akses ke rahasia internal server.
3. **Administrator Keamanan CyberShield**: Membutuhkan mekanisme rotasi kunci berkala (*zero-downtime*) dan respons pencabutan cepat apabila terjadi dugaan kebocoran kunci privat.

### B. Model Ancaman (*Threat Model*)
| ID Ancaman | Deskripsi Ancaman | Mitigasi Kriptografis |
| :--- | :--- | :--- |
| **`CR-01`** | **Pemalsuan & Manipulasi Laporan (*Tampering*)**: Penyerang mengubah `riskScore`, `isSafe`, `url`, atau `recommendation` pada laporan hasil analisis agar korban mengklik tautan phishing. | Penandatanganan **Ed25519 (RFC 8032)** atas payload JSON kanonikal deterministik (`canonicalizePayload`); perubahan 1 karakter langsung menggagalkan verifikasi (*fail-closed*). |
| **`CR-02`** | **Impersonation / Kunci Palsu**: Penyerang membuat pasangan kunci sendiri untuk menandatangani laporan palsu. | Verifikasi memakai kunci publik resmi dari registri server (`GET /api/v1/public-key`) dengan pencocokan fingerprint `keyId = ed25519-<sha256-spki-16hex>` melalui kanal HTTPS/TLS 1.2–1.3. |
| **`CR-03`** | **Kebocoran Kunci Privat (*Key Compromise*)**: Kunci privat server diduga terekspos pada host atau proses. | Prosedur `handleKeyCompromise(keyId, reason)` pada `KeyLifecycleManager`: mencabut `keyId` secara instan, melakukan zeroisasi buffer memori (`Buffer.fill(0)` → `destroyed`), dan menerbitkan pasangan kunci pengganti baru. |
| **`CR-04`** | **Gangguan Verifikasi Saat Rotasi Kunci**: Penggantian kunci statis membatalkan seluruh laporan sah yang baru saja diterbitkan. | Rotasi *zero-downtime* (`rotateKey()`): kunci baru menjadi `active`, kunci lama bergeser ke `verify_only` selama masa tenggang 7 hari sebelum dicabut/dimusnahkan. |

---

## 3. Cara Kerja Fitur & Verifikasi Keaslian Kunci Publik

### A. Alur End-to-End Fitur
1. **Penerbitan Laporan Bertanda Tangan (`POST /api/v1/analyses/sign`)**:
   - Server memvalidasi URL input dengan Zod (`urlSchema`), menjalankan engine `analyzeUrl(url)` + `sha256(url)`, menyusun objek `SignableAnalysisReport`, menkanonisasinya secara deterministik (`canonicalizePayload`), lalu menandatanganinya dengan kunci privat Ed25519 aktif (`SIGNING_PRIVATE_KEY_PEM`).
   - Output menyertakan `digitalSignature: { algorithm: "Ed25519", keyId, signature, signedAt }`.
2. **Distribusi & Verifikasi Keaslian Kunci Publik (`GET /api/v1/public-key`)**:
   - Klien/auditor mengambil daftar kunci publik dan `activeKeyId` melalui HTTPS (TLS 1.2/1.3 + HSTS di reverse proxy Nginx).
   - **Cara Memverifikasi Keaslian Kunci Publik**:
     1. **Pengikatan Kanal TLS**: Klien memperoleh kunci publik langsung dari endpoint resmi `GET /api/v1/public-key` di atas TLS 1.2/1.3 (mencegah substitusi kunci *in-transit* oleh MitM).
     2. **Fingerprint Deterministik (`keyId`)**: Setiap kunci publik memiliki identitas kriptografis deterministik `keyId = ed25519-<16 hex pertama dari SHA-256(SPKI DER)>` (`derivePublicKeyId`). Klien/auditor dapat menghitung ulang hash SPKI DER dari `publicKeyPem` dan membandingkannya dengan `keyId` pada laporan maupun catatan fingerprint resmi yang dipublikasikan administrator.
     3. **Pemeriksaan Status Siklus Hidup**: Registri mengekspos status setiap kunci (`active`, `verify_only`, `revoked`, `destroyed`), sehingga auditor langsung menolak kunci yang berstatus `revoked` atau `destroyed`.
3. **Verifikasi Independen (`POST /api/v1/analyses/verify` atau Lokal)**:
   - Verifikator memastikan panjang tanda tangan tepat `64` byte (512-bit Ed25519), memeriksa status `keyId`, menkanonisasi ulang laporan, dan memanggil `crypto.verify(null, canonicalBytes, publicKey, sigBuf)`. Hasil bersifat *fail-closed* (`valid: false` beserta `reason` pada setiap kegagalan).

---

## 4. Asumsi Keamanan & Batasan Eksplisit

### Asumsi Keamanan
1. **Kerahasiaan Kunci Privat Host**: Kunci privat `SIGNING_PRIVATE_KEY_PEM` hanya disimpan pada environment server (`chmod 600` di host/secret manager), tidak masuk Git, image Docker, maupun client bundle.
2. **Integritas Kanal Distribusi Kunci Publik**: Pada lingkungan produksi, endpoint `GET /api/v1/public-key` disajikan melalui reverse proxy HTTPS TLS 1.2/1.3 ([`deploy/nginx/cybershield.conf`](../../deploy/nginx/cybershield.conf)) dengan sertifikat TLS valid.
3. **Sumber Keacakan OS (CSPRNG)**: Pembangkitan pasangan kunci Ed25519 mengandalkan CSPRNG kriptografis bawaan OpenSSL / Node.js `node:crypto`.

### Batasan Eksplisit
1. **Tanda Tangan Digital Bukan Enkripsi**: Ed25519 menjamin **keaslian (*authenticity*)**, **integritas (*integrity*)**, dan **anti-penyangkalan (*non-repudiation*)**, tetapi **tidak menyembunyikan isi laporan**. Kerahasiaan catatan analis privat tetap ditangani terpisah oleh **AES-256-GCM (AEAD)** (`lib/crypto/aead.ts`).
2. **Persistensi Registri Kunci In-Memory**: Pada `v0.3`, state `KeyLifecycleManager` (termasuk status `revoked`/`destroyed` hasil rotasi runtime) berjalan dalam memori proses server tunggal (`single-VM Docker Compose`). Untuk arsitektur multi-node/horizontal scaling, state registri kunci perlu dipindahkan ke penyimpanan terpusat (tabel DB / KMS / HSM).
3. **Tanpa PKI / X.509 CA Internal**: CyberShield memakai model *key registry + SHA-256 SPKI fingerprint + TLS* (bukan penerbitan sertifikat X.509 internal) agar sesuai skala aplikasi dan menghindari kompleksitas CA mandiri.

---

## 5. Bukti Manfaat Sebelum vs Sesudah

| Aspek | Sebelum (`v0.2` — HMAC-SHA-256 Simetris) | Sesudah (`v0.3` — Ed25519 + `KeyLifecycleManager`) | Bukti Uji Otomatis |
| :--- | :--- | :--- | :--- |
| **Verifikasi oleh Pengguna / Auditor Eksternal** | Tidak mungkin tanpa membagikan kunci rahasia server. | Dapat memverifikasi secara independen hanya memakai `publicKeyPem` dari `GET /api/v1/public-key`. | `SIG-07`, `SIG-10` |
| **Anti-Pemalsuan oleh Pihak Verifikator** | Pemegang kunci verifikasi HMAC sekaligus bisa memalsukan tag baru. | Pemegang `publicKeyPem` **tidak dapat** menandatangani laporan palsu (`signAnalysisReport` melempar galat). | `SIG-10` |
| **Deteksi Manipulasi Laporan** | Hanya terdeteksi di sisi server internal. | Terdeteksi baik di server maupun oleh verifikator publik (`riskScore`, `recommendation`, `url`). | `SIG-02`, `SIG-03`, `SIG-07` |
| **Penanganan Kompromi & Rotasi Kunci** | Penggantian kunci statis memutus seluruh verifikasi lama. | Rotasi *zero-downtime* (`verify_only`) & respons kompromi atomik `handleKeyCompromise` (`destroyed` + kunci baru aktif). | `SIG-08`, `SIG-09` |
