# Laporan Integrasi AEAD (AES-256-GCM) CyberShield Milestone 2

**Tanggal Penyelesaian**: 7 November 2026  
**Topik**: Perbaikan Integrasi Kriptografi AEAD ke Persistensi Basis Data PostgreSQL  
**Status**: **VERIFIED & TESTED (45/45 Tests Passed, 0 Plaintext in PostgreSQL)**

---

## 1. Latar Belakang Masalah

Pada audit Milestone 2 sebelumnya (`docs/milestone-2/POST-IMPLEMENTATION-AUDIT.md`), ditemukan ketidaksesuaian kritis:
- Primitif AES-256-GCM telah dibuat pada `lib/crypto/aead.ts` dan lulus 6 skenario unit test.
- Namun, modul tersebut belum tersambung ke alur produk (*Server Actions* dan database).
- Kolom `encryptedNotes` pada tabel `analyses` di PostgreSQL masih diisi dan dibaca sebagai **string plaintext biasa**.

Laporan ini mendokumentasikan perbaikan tuntas yang mengintegrasikan enkripsi terautentikasi AES-256-GCM sebelum data masuk ke PostgreSQL dan mendekripsinya hanya di server saat dibutuhkan oleh UI client.

---

## 2. Berkas yang Diubah dan Ditambahkan

| Path Berkas | Peran / Perubahan |
|---|---|
| [`lib/crypto/aead.ts`](file:///d:/Project%20CyberShield/cybershield/lib/crypto/aead.ts) | Menambahkan format penyimpanan berversi (`enc:v1:`), fungsi `packEncryptedPayload`, `unpackEncryptedPayload`, `getServerAeadKey`, `encryptNote`, dan `decryptNote`. |
| [`app/actions/analysis.ts`](file:///d:/Project%20CyberShield/cybershield/app/actions/analysis.ts) | Mengintegrasikan `encryptNote` pada `createAnalysisAction` & `updateAnalysisAction`; mengintegrasikan `decryptNote` pada `getAnalysesAction` & `getAnalysisByIdAction`. |
| [`app/api/analysis/route.ts`](file:///d:/Project%20CyberShield/cybershield/app/api/analysis/route.ts) | Mengintegrasikan `encryptNote` pada POST dan `decryptNote` pada GET. |
| [`app/api/analysis/[id]/route.ts`](file:///d:/Project%20CyberShield/cybershield/app/api/analysis/[id]/route.ts) | Mengintegrasikan `decryptNote` pada GET dan `encryptNote` pada PATCH. |
| [`prisma/seed.ts`](file:///d:/Project%20CyberShield/cybershield/prisma/seed.ts) | Memperbarui fungsi seeding agar mengenkripsi catatan default menggunakan AES-256-GCM (`enc:v1:...`) sebelum disimpan. |
| [`prisma/backfill-notes.ts`](file:///d:/Project%20CyberShield/cybershield/prisma/backfill-notes.ts) | *(Baru)* Skrip migrasi idempoten untuk memindai dan mengenkripsi seluruh data warisan plaintext yang ada di PostgreSQL. |
| [`test/aead-integration.test.ts`](file:///d:/Project%20CyberShield/cybershield/test/aead-integration.test.ts) | *(Baru)* Suite pengujian 10 skenario mencakup round-trip, CSPRNG nonce, fail-closed, penolakan plaintext lama, dan query raw DB. |
| [`.env.example`](file:///d:/Project%20CyberShield/cybershield/.env.example) | Menambahkan variabel acuan `AEAD_ENCRYPTION_KEY_HEX` (256-bit / 64 hex characters). |
| [`KEPUTUSAN.md`](file:///d:/Project%20CyberShield/cybershield/KEPUTUSAN.md) | Memperbarui dokumentasi keputusan arsitektur enkripsi, format berversi, dan manajemen kunci. |
| [`docs/milestone-2/crypto-testing.md`](file:///d:/Project%20CyberShield/cybershield/docs/milestone-2/crypto-testing.md) | Memperbarui dokumentasi hasil pengujian kriptografi menjadi 24 tests. |
| [`AI_LOG.md`](file:///d:/Project%20CyberShield/cybershield/AI_LOG.md) | Mencatat detail perbaikan integrasi AEAD. |
| [`package.json`](file:///d:/Project%20CyberShield/cybershield/package.json) | Menambahkan script `"crypto:backfill": "node --experimental-strip-types prisma/backfill-notes.ts"`. |

---

## 3. Format Penyimpanan Ciphertext (Versioned Envelope)

Ciphertext disimpan di kolom `encryptedNotes` tabel `analyses` PostgreSQL menggunakan format string berversi standar:

```text
enc:v1:<ivHex>:<tagHex>:<ciphertextHex>
```

Komponen format:
1. **`enc:v1:`** *(Prefix)*: Penanda format versi 1. Digunakan untuk membedakan secara tegas antara data terenkripsi baru dan data warisan yang belum dimigrasikan.
2. **`<ivHex>`** *(24 karakter hex)*: Initialization Vector (IV) berukuran 96-bit (12 bytes) yang dihasilkan segar dari CSPRNG (`crypto.getRandomValues`).
3. **`<tagHex>`** *(32 karakter hex)*: Authentication Tag berukuran 128-bit (16 bytes) hasil perhitungan Galois Counter Mode untuk verifikasi integritas data.
4. **`<ciphertextHex>`** *(hexadecimal)*: Muatan terenkripsi dari plaintext catatan reviewer.

---

## 4. Alur Enkripsi dan Dekripsi

### A. Alur Enkripsi (CREATE & UPDATE di Server Action):
```text
1. Form UI mengirimkan catatan teks biasa (misal: "Catatan internal perbankan") ke Server Action.
2. Server Action memvalidasi input via Zod (updateAnalysisSchema / createAnalysisSchema).
3. Server Action menentukan ID analisis (analysisId).
4. Server Action memuat kunci simetris 256-bit dari env (AEAD_ENCRYPTION_KEY_HEX).
5. Server Action membangkitkan IV 96-bit baru menggunakan CSPRNG.
6. AAD disusun deterministik: "analysis:${analysisId}:encryptedNotes".
7. Web Crypto API mengeksekusi AES-256-GCM: menghasilkan ciphertext + tag 128-bit.
8. Dikemas menjadi: "enc:v1:${ivHex}:${tagHex}:${ciphertextHex}".
9. PostgreSQL menyimpan string terenkripsi tersebut ke kolom encryptedNotes.
10. UI menerima konfirmasi; kunci enkripsi TIDAK PERNAH dikirim ke browser client.
```

### B. Alur Dekripsi (READ di Server Action):
```text
1. Client meminta data riwayat (/history/[id] memanggil getAnalysisByIdAction).
2. Server Action mengambil baris data dari PostgreSQL melalui Prisma Client.
3. Server Action memeriksa kolom encryptedNotes:
   - Jika bernilai null: mengembalikan null.
   - Jika TIDAK berawalan "enc:v1:": Server Action MENOLAK data (fail-closed, melempar error dan tidak mengembalikan plaintext secara diam-diam).
4. Server Action membongkar ivHex, tagHex, dan ciphertextHex.
5. Server Action memuat kunci dari env (AEAD_ENCRYPTION_KEY_HEX).
6. AAD disusun: "analysis:${analysisId}:encryptedNotes".
7. Web Crypto API memverifikasi tag 128-bit dan mendekripsi ciphertext:
   - Jika tag, ciphertext, AAD, atau kunci dimanipulasi: dekripsi melempar error (fail-closed).
   - Jika valid: mengembalikan plaintext asli.
8. Plaintext dikirim ke UI untuk ditampilkan; kunci tetap aman berada di lingkungan server.
```

---

## 5. Pengelolaan Kunci (Key Management)

1. **Variabel Lingkungan Khusus**:
   - Dikelola melalui variabel `AEAD_ENCRYPTION_KEY_HEX` pada `.env` (server-side only).
   - Format wajib: Tepat 64 karakter hexadecimal (32 bytes = 256-bit key) yang dibangkitkan dari CSPRNG.
   - Contoh pembuatan kunci: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
2. **Isolasi Keamanan (No Leak to Browser)**:
   - Karena variabel ini tidak memiliki awalan `NEXT_PUBLIC_`, bundler Next.js tidak menyertakannya ke dalam file JavaScript client.
   - Operasi kriptografi hanya terjadi di server runtime (Server Actions / Node.js).
3. **Validasi & Fail-Closed**:
   - Jika variabel `AEAD_ENCRYPTION_KEY_HEX` tidak terdefinisi di server, modul melempar error: `"Kunci enkripsi AEAD server tidak ditemukan di environment"`.
   - Jika panjang kunci bukan 64 karakter, modul melempar error: `"Format kunci AEAD_ENCRYPTION_KEY_HEX harus tepat 64 karakter hexadecimal"`.
   - Tidak ada hardcoded key di dalam repository Git.

---

## 6. Penanganan Data Lama dan Hasil Backfill

Database diperiksa sebelum dan sesudah migrasi:

### Sebelum Backfill:
Pemeriksaan baris database lama menunjukkan catatan tersimpan dalam teks mentah:
```json
{
  "id": "67946a79-17aa-4830-8b8b-8f7040e2f9b8",
  "url": "https://klikbca.com/login",
  "encryptedNotes": "Domain perbankan resmi terdaftar dalam whitelist internal CyberShield."
}
```

### Eksekusi Backfill:
Dijalankan skrip `prisma/backfill-notes.ts` (`npm run crypto:backfill`) dan `prisma/seed.ts`:
```text
=== Memulai Pemeriksaan dan Backfill Catatan Terenkripsi ===
- Mengenkripsi data warisan plaintext untuk URL: https://klikbca.com/login (ID: 67946a79-17aa-4830-8b8b-8f7040e2f9b8)
- Mengenkripsi data warisan plaintext untuk URL: http://bca-klaim-hadiah-gebyar.xyz/login.php (ID: 0759d5f6-224a-4767-b7ac-c334417fbf3c)
- Mengenkripsi data warisan plaintext untuk URL: http://surat-undangan-nikah-digital.online/update.apk (ID: 12a70ad2-5f5b-4222-8b25-3f7ae017d980)
=== Selesai: Total Diperiksa: 3, Berhasil Dienkripsi: 3, Sudah Terenkripsi: 0 ===
```

### Sesudah Backfill (Kondisi Nyata di PostgreSQL):
Query langsung ke basis data PostgreSQL (`localhost:5432`):
```json
[
  {
    "id": "67946a79-17aa-4830-8b8b-8f7040e2f9b8",
    "url": "https://klikbca.com/login",
    "encryptedNotes": "enc:v1:[REDACTED_IV]:[REDACTED_TAG]:[REDACTED_CIPHERTEXT]"
  },
  {
    "id": "0759d5f6-224a-4767-b7ac-c334417fbf3c",
    "url": "http://bca-klaim-hadiah-gebyar.xyz/login.php",
    "encryptedNotes": "enc:v1:[REDACTED_IV]:[REDACTED_TAG]:[REDACTED_CIPHERTEXT]"
  },
  {
    "id": "12a70ad2-5f5b-4222-8b25-3f7ae017d980",
    "url": "http://surat-undangan-nikah-digital.online/update.apk",
    "encryptedNotes": "enc:v1:[REDACTED_IV]:[REDACTED_TAG]:[REDACTED_CIPHERTEXT]"
  }
]
```
**Bukti Kongkret**: Database PostgreSQL saat ini **TIDAK LAGI MENYIMPAN PLAINTEXT**.

---

## 7. Hasil Seluruh Pengujian

Eksekusi `npm test` (Vitest v3.2.7):
```text
 ✓ lib/crypto/test/hash.test.ts (4 tests)
 ✓ lib/crypto/test/hmac.test.ts (4 tests)
 ✓ lib/crypto/test/aead.test.ts (6 tests)
 ✓ test/security.test.ts (9 tests)
 ✓ test/aead-integration.test.ts (10 tests)
 ✓ test/web-crud.test.ts (12 tests)

 Test Files  6 passed (6)
      Tests  45 passed (45)
   Duration  2.47s
```

Verifikasi Ulang Compiler dan Linter:
- `npx tsc --noEmit`: **PASS** (0 error kompilasi).
- `npm run lint`: **PASS** (0 error, 0 warning).
- `npm run build`: **PASS** (19 rute Next.js teroptimasi).
- `npx prisma db seed`: **PASS** (Idempoten).
- `npm run crypto:backfill`: **PASS** (0 unmigrated records tersisa).

---

## 8. Kekurangan yang Belum Diselesaikan (Konteks Non-AEAD)

1. **Autentikasi Pengguna & Sesi RBAC**:
   - Sesuai batasan pengerjaan tugas ini, kontrol akses RBAC dan hashing password Scrypt tetap berada di level pustaka logika (`lib/auth/rbac.ts` dan `lib/auth/password.ts`) dan belum dipasangkan middleware login wajib di halaman `/history`.
2. **Pengujian Eksternal VM & Docker Daemon**:
   - Pengujian Lynis pada server Linux host dan pemindaian Trivy tetap berstatus `NOT TESTED - MANUAL` karena keterbatasan lingkungan pengujian dev lokal tanpa host Linux VM dan Docker daemon aktif.
