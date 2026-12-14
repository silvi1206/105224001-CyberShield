# KEPUTUSAN ARSITEKTUR DAN KRIPTOGRAFI CYBERSHIELD (MILESTONE 2)

Dokumen ini mencatat keputusan teknis, arsitektur, dan kriptografi yang diambil dalam pengembangan CyberShield v0.2 untuk memenuhi capaian Milestone 2, termasuk integrasi penuh Authenticated Encryption with Associated Data (AEAD) ke layer persistensi basis data PostgreSQL.

---

## 1. Pemilihan Primitif Kriptografi

### A. SHA-256 (URL Fingerprinting)
- **Tujuan:** Menghasilkan representasi deterministik (fingerprint) berukuran tetap (64 karakter hexadecimal) dari setiap URL input pengguna.
- **Karakteristik:** Fungsi hash kriptografis satu arah (one-way cryptographic hash). Tidak menyembunyikan data dan tidak dapat didekripsi kembali ke string awal.
- **Implementasi:** Menggunakan `crypto.subtle.digest("SHA-256", ...)` bawaan Web Crypto API (`lib/crypto/hash.ts`).

### B. HMAC-SHA-256 (Message Authentication Code)
- **Tujuan:** Menjamin keaslian (authenticity) dan integritas (integrity) hasil analisis URL dan aturan deteksi agar manipulasi hasil atau skor risiko dapat segera terdeteksi.
- **Karakteristik:** Menggunakan kunci rahasia simetris (symmetric secret key). Pihak tanpa kunci rahasia tidak dapat memalsukan authentication tag yang valid.
- **Batasan Penting:** HMAC tidak mengenkripsi atau menyembunyikan plaintext data. Plaintext tetap terbaca, namun setiap perubahan pada plaintext akan membatalkan tag verifikasi.
- **Implementasi:** Menggunakan `crypto.subtle.sign("HMAC", ...)` dan `crypto.subtle.verify("HMAC", ...)` (`lib/crypto/hmac.ts`).

### C. AES-256-GCM (Authenticated Encryption with Associated Data - AEAD)
- **Tujuan:** Melindungi kerahasiaan (confidentiality) sekaligus integritas dan otentisitas data sensitif pada kolom `encryptedNotes` di tabel `analyses` PostgreSQL.
- **Alasan Pemilihan:** Mode GCM (Galois/Counter Mode) merupakan standar modern NIST SP 800-38D yang menggabungkan enkripsi aliran (counter mode) dengan otentikasi Galois. Mode ini mengeliminasi kerentanan pemalsuan ciphertext (bit-flipping attacks) dan padding oracle attacks yang ada pada mode CBC/CTR biasa.
- **Karakteristik Parameter Teknis:**
  - **Panjang Kunci:** 256-bit (32 byte), dimuat dari environment variable format hex 64 karakter (`AEAD_ENCRYPTION_KEY_HEX`).
  - **Panjang IV / Nonce:** 96-bit (12 byte), selalu digenerasikan segar menggunakan CSPRNG (`crypto.getRandomValues`).
  - **Kebijakan Keunikan Nonce:** Nonce tidak pernah digunakan ulang (*nonce reuse avoidance*) dengan kunci yang sama.
  - **Panjang Authentication Tag:** 128-bit (16 byte), diverifikasi secara ketat saat proses dekripsi.
  - **Additional Authenticated Data (AAD):** Terikat secara deterministik pada metadata record: `analysis:${analysisId}:encryptedNotes`. Mengikat ciphertext pada record tertentu untuk mencegah *ciphertext swapping attack* antar baris database.
- **Format Penyimpanan Berversi (Versioned Envelope):**
  Ciphertext disimpan di PostgreSQL dalam format string terstruktur:
  `enc:v1:<ivHex>:<tagHex>:<ciphertextHex>`
  - `enc:v1:`: Penanda format versi 1.
  - `<ivHex>`: 24 karakter hex (12 bytes / 96-bit IV CSPRNG).
  - `<tagHex>`: 32 karakter hex (16 bytes / 128-bit GCM Auth Tag).
  - `<ciphertextHex>`: Hexadecimal payload ciphertext.
- **Implementasi:**
  - Primitif & utilitas: `lib/crypto/aead.ts` (`encryptNote`, `decryptNote`, `packEncryptedPayload`, `unpackEncryptedPayload`).
  - Integrasi server: `app/actions/analysis.ts` dan `app/api/analysis/route.ts`.
  - Seeding & Backfill: `prisma/seed.ts` dan `prisma/backfill-notes.ts`.

### D. Penolakan Sandi Klasik
- CyberShield **tidak menggunakan sandi klasik** seperti Caesar Cipher, Vigenère Cipher, atau Substitution Cipher untuk melindungi data produk, karena algoritma tersebut tidak memiliki kekuatan komputasi modern dan rentan terhadap analisis frekuensi serta brute-force.

---

## 2. Manajemen Kunci (Key Management)

1. **Sumber Keacakan (CSPRNG):** Seluruh kunci dan IV dihasilkan menggunakan Cryptographically Secure Pseudo-Random Number Generator bawaan platform (`crypto.getRandomValues` pada Web Crypto API atau `node:crypto.randomBytes`).
2. **Penyimpanan Kunci & Isolasi Lingkungan:**
   - Kunci enkripsi server dikelola secara eksklusif melalui environment variable `AEAD_ENCRYPTION_KEY_HEX`.
   - Tidak ada kunci statis, password, atau secret yang di-hardcode ke dalam repository, database, atau image Docker.
   - Variabel `AEAD_ENCRYPTION_KEY_HEX` tidak memiliki prefix `NEXT_PUBLIC_`, sehingga Next.js secara otomatis mengisolasinya di server dan mencegahnya terkirim ke bundle browser client.
   - Repositori menyediakan template acuan `.env.example`.
3. **Prinsip Fail-Closed (Gagal Tertutup):**
   - Jika kunci tidak tersedia di environment atau ukurannya bukan tepat 64 karakter hex (256-bit), operasi enkripsi/dekripsi melempar error dan menolak melanjutkan transaksi.
   - Jika authentication tag GCM, ciphertext, atau AAD mengalami manipulasi 1 bit saja, dekripsi langsung gagal dengan error penolakan.
   - **TIDAK ADA FALLBACK KE PLAINTEXT**: Jika dekripsi gagal, sistem menolak menampilkan data mentah agar integritas dan kerahasiaan tetap terlindungi.
   - Data warisan plaintext yang belum dimigrasikan ditolak secara tegas (*fail-closed*) dan tidak dibaca diam-diam sebagai plaintext.

---

## 3. Alur Integrasi Persistensi Basis Data

### A. Alur Simpan (CREATE / UPDATE):
```text
Plaintext (Catatan Analis) + Context UUID (analysisId)
                     │
    [256-bit Key] + [96-bit CSPRNG IV]
                     │
    AAD: "analysis:${analysisId}:encryptedNotes"
                     │
                     ▼
          AES-256-GCM Engine
                     │
                     ▼
    Payload: { ivHex, tagHex, ciphertextHex }
                     │
                     ▼
   Format: "enc:v1:${iv}:${tag}:${ciphertext}"
                     │
                     ▼
       Simpan ke PostgreSQL (Analyses)
```

### B. Alur Baca (READ):
```text
       Baca dari PostgreSQL (Analyses)
                     │
                     ▼
   Validasi Format: Harus Berawalan "enc:v1:"
   (Jika bukan "enc:v1:" -> Lempar Error / Fail-Closed)
                     │
                     ▼
   Ekstrak: ivHex (24 char), tagHex (32 char), ciphertextHex
                     │
    AAD: "analysis:${analysisId}:encryptedNotes" + [256-bit Key]
                     │
                     ▼
       AES-256-GCM Decrypt & Tag Verification
                     │
         [Verifikasi Tag Sukses]
                     │
                     ▼
   Plaintext dikirim ke UI Client (Kunci Tetap di Server)
```

---

## 4. Penanganan Data Warisan (Legacy Data Migration)

1. Disediakan modul migrasi `prisma/backfill-notes.ts` yang dapat dijalankan melalui perintah `npm run crypto:backfill`.
2. Skrip memeriksa setiap baris pada tabel `analyses`:
   - Jika baris sudah berformat `enc:v1:`, baris dilewati (idempoten).
   - Jika baris masih berisi plaintext warisan, data dienkripsi dengan AAD yang sesuai dengan UUID baris tersebut dan diperbarui di PostgreSQL.
3. Seeding `prisma/seed.ts` selalu menyimpan catatan awal dalam format `enc:v1:` terenkripsi.


---

## 5. Tugas 3 Bagian A & B — Tanda Tangan Digital Ed25519 & Pengelolaan Siklus Hidup Kunci (Draf Eksperimen Pekan 11)

Seiring penambahan mekanisme kriptografi kunci publik **Ed25519 (RFC 8032)** untuk penandatanganan laporan analisis URL ([`lib/crypto/signature.ts`](lib/crypto/signature.ts)), CyberShield menetapkan rancangan formal **siklus hidup kunci** (*key lifecycle*) dan mengevaluasi alternatif pengelolaan kunci untuk fitur produk.

### A. Kebutuhan Pengelolaan Kunci CyberShield

1. **Integritas & Verifikasi Publik Berkelanjutan**: Laporan analisis yang sudah ditandatangani sebelumnya tetap harus dapat diverifikasi selama masa transisi rotasi kunci (*zero-downtime verification*) tanpa langsung memutus validasi laporan yang baru diterbitkan.
2. **Isolasi Kunci Privat**: Kunci privat Ed25519 (`SIGNING_PRIVATE_KEY_PEM`) dan kunci simetris AEAD (`AEAD_ENCRYPTION_KEY_HEX`) tidak boleh tersimpan di repositori Git, image Docker, atau bundle browser.
3. **Kemampuan Pencabutan Cepat (*Revocation*)**: Apabila suatu kunci privat diduga bocor, sistem harus dapat mencabut `keyId` terkait secara instan sehingga verifikasi baru menolaknya secara *fail-closed*.
4. **Pemusnahan Aman (*Destruction*)**: Setelah masa berlaku atau pencabutan selesai, material kunci privat harus dihapus/di-zeroisasi (`.fill(0)` di memori dan penghapusan aman di penyimpanan host) agar tidak dapat dipulihkan.
5. **Kesesuaian Skala Operasional**: Solusi harus realistis dijalankan pada arsitektur *single-VM Docker Compose* (`cybershield-server`) dengan kompleksitas dan biaya minimal.

### B. Rancangan Siklus Hidup Kunci (4 Fase)

| Fase Siklus Hidup | Kunci Publik/Privat Ed25519 (`SIGNING_*`) | Kunci Simetris AEAD (`AEAD_ENCRYPTION_KEY_HEX`) |
| :--- | :--- | :--- |
| **1. Pembangkitan (*Generation*)** | CSPRNG `crypto.generateKeyPairSync("ed25519")` (PKCS#8 privat + SPKI publik) disertai `keyId` deterministik (`ed25519-<sha256-spki-16hex>`). | CSPRNG `crypto.randomBytes(32).toString("hex")` (256-bit) dengan IV 96-bit segar tiap operasi enkripsi. |
| **2. Penyimpanan (*Storage*)** | Kunci privat disimpan pada secret environment host (`chmod 600`), diabaikan `.gitignore` & `.dockerignore`; kunci publik diekspos melalui `GET /api/v1/public-key`. | Variabel lingkungan server-only host; salinan cadangan disimpan di brankas rahasia terpisah dari file dump PostgreSQL. |
| **3. Rotasi & Pencabutan (*Rotation / Revocation*)** | **Rotasi terjadwal (90 hari)**: membangkitkan `kid` baru (`active`), memindahkan `kid` lama ke status `verify_only` selama masa tenggang (*grace period* 7 hari) agar laporan lama tetap terverifikasi.<br>**Pencabutan darurat**: ubah status `kid` menjadi `revoked` sehingga verifikasi langsung menolak secara *fail-closed*. | **Rotasi terjadwal (90 hari) / darurat**: menggunakan `prisma/rotate-key.ts` (`npm run crypto:rotate`) setelah backup pra-rotasi; rencana peningkatan ke format berversi `enc:v2:<kid>:...` untuk multi-key tanpa downtime. |
| **4. Pemusnahan (*Destruction*)** | Setelah masa tenggang/pencabutan selesai, buffer kunci privat di memori di-zeroisasi (`Buffer.fill(0)`, status `destroyed`) dan entri lama dihapus dari penyimpanan secret host. | Menghapus nilai kunci lama dari environment host dan menimpa arsip sementara pra-rotasi setelah validasi dekripsi 100% sukses. |

### C. Perbandingan Alternatif Pengelolaan Kunci

| Kriteria Evaluasi | Alternatif 1: Single Static Key di `.env` + Rotasi Manual | Alternatif 2: Host Secret Env + Multi-Key `kid` Registry (`KeyLifecycleManager`) *(Dipilih)* | Alternatif 3: Cloud KMS / Dedicated HSM (AWS KMS / HashiCorp Vault) |
| :--- | :--- | :--- | :--- |
| **1. Keamanan Penyimpanan** | Sedang (tergantung izin file `.env` host; risiko tinggi jika tidak ada pemisahan `kid`). | Tinggi untuk skala single-VM (isolasi env server-only, `chmod 600`, fail-closed di production, tanpa kunci di Git/Docker). | Sangat Tinggi (kunci privat tidak pernah meninggalkan modul HSM/KMS). |
| **2. Rotasi *Zero-Downtime* & Pencabutan** | Buruk — mengganti kunci langsung membatalkan verifikasi seluruh tanda tangan lama sekaligus; tidak ada status `revoked`. | **Baik** — mendukung status `active` → `verify_only` (masa tenggang) → `revoked` berdasarkan `keyId` (`kid`). | Sangat Baik — rotasi otomatis dan audit trail bawaan penyedia. |
| **3. Kemudahan Pemusnahan Kunci** | Manual penuh; rentan tertinggal di salinan/memori proses lama. | Terkontrol — zeroisasi memori (`Buffer.fill(0)` -> `destroyed`) + prosedur penghapusan secret host terdokumentasi. | Sangat Baik — jadwal penghapusan otomatis (*key deletion window*) terkelola. |
| **4. Kompleksitas & Biaya Operasional** | Sangat rendah (Rp 0, tanpa layanan tambahan). | **Rendah** (Rp 0, memakai `node:crypto` native tanpa vendor lock-in maupun layanan eksternal tambahan). | Tinggi (biaya berlangganan cloud/lisensi, ketergantungan jaringan ke KMS, konfigurasi IAM/TLS mTLS tambahan). |
| **5. Auditabilitas & Keterlacakan** | Rendah (tidak jelas versi kunci mana yang menandatangani laporan). | **Tinggi** — setiap tanda tangan membawa `keyId`, `signedAt`, dan status lifecycle tercatat jelas. | Sangat Tinggi (CloudTrail / Vault Audit Log bawaan). |
| **6. Kesesuaian Skala CyberShield** | Kurang memadai untuk skenario pencabutan & verifikasi publik. | **Optimal** untuk skala aplikasi CyberShield v0.3 pada VM Docker Compose mandiri. | Berlebihan (*over-engineered*) untuk skala prototipe/single-VM saat ini, namun cocok sebagai jalur migrasi produksi skala besar. |

### D. Keputusan Akhir & Bukti Eksperimen

- **Keputusan**: Memilih **Alternatif 2 — Host Secret Env + Multi-Key `kid` Registry (`KeyLifecycleManager`)** untuk **CyberShield v0.3**.
- **Alasan Utama**:
  1. Memenuhi seluruh 4 fase siklus hidup kunci (pembangkitan CSPRNG, penyimpanan terisolasi server-only, rotasi *zero-downtime* melalui status `verify_only`, pencabutan instan `revoked`, dan pemusnahan dengan zeroisasi buffer `destroyed`).
  2. Mengatasi kelemahan fatal Alternatif 1 (putusnya verifikasi saat rotasi) tanpa menimbulkan biaya cloud dan ketergantungan infrastruktur berat seperti Alternatif 3.
  3. Menyediakan antarmuka `KeyLifecycleManager` yang modular sehingga jika CyberShield kelak bermigrasi ke Cloud KMS/HSM (Alternatif 3), perubahan cukup dilakukan di adapter penyimpanan kunci tanpa mengubah alur aplikasi.
- **Bukti Eksperimen**: Diimplementasikan pada [`lib/crypto/key-lifecycle.ts`](lib/crypto/key-lifecycle.ts) dan diverifikasi melalui skenario uji otomatis **`SIG-08`** pada [`tests/crypto/signature.test.ts`](tests/crypto/signature.test.ts) (rotasi `v1` → `v2`, verifikasi sukses `v1` saat `verify_only`, penolakan `v1` pasca `revokeKey`, serta zeroisasi `destroyPrivateKey` → `destroyed`).
