# Laporan Remediasi dan Rotasi Kunci Enkripsi AEAD CyberShield

**Tanggal Pelaksanaan**: 7 November 2026  
**Auditor / Pelaksana**: Tim Keamanan Kriptografi CyberShield  
**Status Tindakan**: **REMEDIATED & ROTATED (Zero Secrets in Git, All Tests Passed)**

---

## 1. Latar Belakang dan Lokasi Kebocoran

Selama proses audit dan integrasi AEAD AES-256-GCM pada Milestone 2, teridentifikasi potensi risiko keamanan berupa paparan nilai kunci enkripsi (*credential exposure*):
1. **Nilai Fallback Hardcoded pada Kode Sumber**: Terdapat nilai kunci literal sebagai nilai *fallback* pada skrip `prisma/seed.ts` dan `prisma/backfill-notes.ts`.
2. **Kutipan Output Teks**: Nilai variabel kunci sempat tercantum secara literal dalam ringkasan teks laporan dan log output di terminal sebelum proses remediasi ini.
3. **Keterpaparan Kunci Aktif**: Kunci simetris 256-bit yang sempat terpapar pada lingkungan pengembangan lokal tersebut dikategorikan sebagai **kunci terkompromi (compromised key)** dan wajib dipensiunkan segera melalui prosedur rotasi kunci (*key rotation*).

> [!NOTE]
> Sesuai prinsip *responsible disclosure* dan aturan audit, nilai literal dari secret yang telah dipensiunkan tidak dicetak kembali dalam laporan ini dan diberi label **`[REDACTED]`**.

---

## 2. Berkas-Berkas yang Dibersihkan

| Berkas | Jenis Perubahan / Remediasi | Status Pembersihan |
|---|---|:---:|
| `prisma/seed.ts` | Menghapus string kunci fallback literal; menggantinya dengan validasi ketat environment variable `AEAD_ENCRYPTION_KEY_HEX` yang melempar error (*fail-closed*) jika kunci tidak ditemukan. | **BERSIH** |
| `prisma/backfill-notes.ts` | Menghapus string kunci fallback literal; mewajibkan kunci dari environment server dan menolak eksekusi tanpa kunci valid. | **BERSIH** |
| `docs/milestone-2/AEAD-INTEGRATION-REPORT.md` | Mensanitasi seluruh kutipan output ciphertext dan variabel lingkungan menjadi `[REDACTED]`. | **BERSIH** |
| `.env` | Mengganti nilai kunci lama yang terkompromi dengan kunci baru 256-bit segar dari CSPRNG. File ini diverifikasi berada dalam `.gitignore` dan **tidak pernah terlacak Git**. | **BERSIH** |
| `.env.example` | Diverifikasi hanya berisi nilai placeholder publik dummy (`0123456789abcdef...`), bebas dari credential nyata. | **BERSIH** |

---

## 3. Prosedur Rotasi Kunci (*Key Rotation Procedure*)

Rotasi kunci diimplementasikan melalui skrip otomatis berprinsip atomik dan *fail-closed* pada [`prisma/rotate-key.ts`](file:///d:/Project%20CyberShield/cybershield/prisma/rotate-key.ts) yang dapat dieksekusi melalui perintah:
```bash
npm run crypto:rotate
```

### Tahapan Eksekusi Rotasi:
1. **Pembangkitan Kunci Baru Secara Kriptografis (CSPRNG)**:
   - Kunci baru 256-bit dihasilkan segar menggunakan `crypto.randomBytes(32).toString("hex")`.
   - Nilai kunci baru **tidak pernah dicetak ke terminal atau log stdout/stderr**.
2. **Pembacaan Seluruh Data Terenkripsi**:
   - Membaca seluruh baris pada tabel `analyses` di PostgreSQL yang memiliki `encryptedNotes IS NOT NULL`.
3. **Dekripsi dengan Kunci Lama di Memori**:
   - Setiap baris didekripsi menggunakan kunci lama dengan konteks AAD `analysis:${record.id}:encryptedNotes`.
   - Jika terdapat 1 baris saja yang gagal didekripsi, seluruh proses rotasi dibatalkan (*aborted*) sebelum menyentuh basis data.
4. **Enkripsi Ulang dengan Kunci Baru**:
   - Plaintext dienkripsi ulang menggunakan kunci baru.
   - Setiap baris menghasilkan **Initialization Vector (IV) 96-bit baru** dari CSPRNG.
   - Tag autentikasi 128-bit baru dihitung ulang oleh mode GCM.
   - Data dikemas ke dalam format `enc:v1:<newIv>:<newTag>:<newCiphertext>`.
5. **Verifikasi Internal di Memori (*Pre-Commit Test-Decrypt*)**:
   - Sebelum melakukan pembaruan ke database, seluruh ciphertext baru diuji dekripsi secara lokal di memori menggunakan kunci baru.
   - Memastikan bahwa hasil dekripsi cocok 100% dengan plaintext asli.
6. **Pembaruan Basis Data Secara Atomik**:
   - Menerapkan pembaruan ciphertext baru ke PostgreSQL.
7. **Verifikasi Pasca-Penulisan (*Post-Commit DB Verification*)**:
   - Membaca ulang setiap baris langsung dari PostgreSQL dan mendekripsinya dengan kunci baru.
   - Memastikan data di database benar-benar valid dan tidak mengalami korupsi data.
8. **Pembaruan Environment Server**:
   - Memperbarui variabel `AEAD_ENCRYPTION_KEY_HEX` di file `.env` server secara terisolasi. Kunci lama resmi dipensiunkan.

---

## 4. Hasil Pengujian dan Bukti Verifikasi

Pengujian rotasi kunci diintegrasikan ke dalam test runner automated pada [`test/aead-rotation.test.ts`](file:///d:/Project%20CyberShield/cybershield/test/aead-rotation.test.ts).

### Rekapitulasi Test Suite (Vitest v3.2.7):
```text
 ✓ lib/crypto/test/hmac.test.ts (4 tests)
 ✓ lib/crypto/test/hash.test.ts (4 tests)
 ✓ lib/crypto/test/aead.test.ts (6 tests)
 ✓ test/security.test.ts (9 tests)
 ✓ test/aead-rotation.test.ts (3 tests)
   ✓ AEAD-ROT-01: Prosedur rotasi kunci berhasil mengenkripsi ulang data dengan kunci baru
   ✓ AEAD-ROT-02: Rotasi mendeteksi kegagalan dan membatalkan jika kunci lama salah
   ✓ AEAD-ROT-03: Kunci aktif server di environment dapat mendekripsi seluruh baris database saat ini
 ✓ test/aead-integration.test.ts (10 tests)
 ✓ test/web-crud.test.ts (12 tests)

 Test Files  7 passed (7)
      Tests  48 passed (48)
   Duration  2.90s
```

### Hasil Verifikasi Kode & Lingkungan:
- **`npx tsc --noEmit`**: **PASS** (0 errors).
- **`npm run lint`**: **PASS** (0 errors, 0 warnings).
- **`git grep -E "[0-9a-fA-F]{64}"`**: **PASS** (Hanya menemukan placeholder contoh di `README.md` dan test vector di unit test).
- **Git Tracking Check**: File `.env` terbukti **tidak terlacak di Git**.

---

## 5. Status Verifikasi Basis Data PostgreSQL

1. **Dekripsi dengan Kunci Baru**: Seluruh baris di database PostgreSQL terbukti berhasil didekripsi menggunakan kunci baru yang tersimpan di `.env`.
2. **Penolakan Kunci Lama**: Pengujian `AEAD-ROT-01` membuktikan bahwa kunci lama yang telah dipensiunkan **ditolak secara aman (fail-closed)** saat mencoba membaca data yang telah dirotasi.
3. **Ketiadaan Plaintext**: Kolom `encryptedNotes` di seluruh baris tabel `analyses` PostgreSQL terbukti 100% tersimpan dalam format ciphertext `enc:v1:...`. Tidak ada plaintext yang tertinggal.
4. **Isolasi Client**: Variabel kunci enkripsi tidak pernah dikirimkan ke antarmuka web / browser client.

---

## 6. Kekurangan yang Masih Ada dan Rekomendasi Lanjutan

1. **Dukungan Key ID Multi-Kunci di Envelope Format (Target Milestone 3)**:
   - Format saat ini (`enc:v1:<iv>:<tag>:<ciphertext>`) mengasumsikan rotasi kunci dilakukan secara *bulk re-encryption* di mana seluruh baris dienkripsi ulang sekaligus ke kunci aktif terbaru.
   - Untuk skenario skala besar (jutaan baris) di masa mendatang, format penyimpanan dapat ditingkatkan menjadi `enc:v2:<keyId>:<iv>:<tag>:<ciphertext>` untuk mendukung masa transisi di mana beberapa kunci valid dapat aktif secara bersamaan (*grace period key rotation*).
2. **Penyimpanan Kunci di Cloud KMS**:
   - Pada lingkungan produksi cloud berskala enterprise, `AEAD_ENCRYPTION_KEY_HEX` direkomendasikan untuk diintegrasikan dengan layanan Key Management Service eksternal (seperti AWS KMS, Google Cloud KMS, atau HashiCorp Vault) alih-alih file `.env`.
