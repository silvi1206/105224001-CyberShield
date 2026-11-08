# LAPORAN PENGUJIAN KRIPTOGRAFI CYBERSHIELD (MILESTONE 2)

**Tanggal Pengujian**: 7 November 2026  
**Test Runner**: Vitest v3.2.7  
**Target Pengujian**:
1. Modul Primitif Kriptografi: `lib/crypto/hash.ts`, `lib/crypto/hmac.ts`, `lib/crypto/aead.ts`
2. Modul Integrasi Persistensi Basis Data & Server Actions: `app/actions/analysis.ts`, `test/aead-integration.test.ts`

---

## 1. Ringkasan Eksekusi Pengujian

Pengujian unit dan integrasi kriptografi dijalankan menggunakan Vitest:
```bash
npm test
```

### Hasil Ringkas Pengujian Kriptografi:
```text
 ✓ lib/crypto/test/hash.test.ts (4 tests)
 ✓ lib/crypto/test/hmac.test.ts (4 tests)
 ✓ lib/crypto/test/aead.test.ts (6 tests)
 ✓ test/aead-integration.test.ts (10 tests)

 Test Files  4 crypto suites passed (4)
      Tests  24 crypto tests passed (24)
     Status  PASS (100%)
```

---

## 2. Rincian Skenario Pengujian Kriptografi

### A. Modul AEAD Integrasi & Persistensi PostgreSQL (`test/aead-integration.test.ts`)
| ID Test | Kategori | Skenario Pengujian | Input & Kondisi | Expected Result | Actual Result | Status |
|---|---|---|---|---|---|:---:|
| **AEAD-INT-01** | Round-trip | Verifikasi enkripsi dan dekripsi catatan | Plaintext: `"Catatan rahasia..."`, AAD: `dummyAnalysisId` | Dekripsi menghasilkan plaintext asli | Cocok 100% | **PASS** |
| **AEAD-INT-02** | Format Ciphertext | Memastikan ciphertext berformat `enc:v1:` dan tidak memuat plaintext | Plaintext: `"Catatan rahasia..."` | Dimulai dengan `enc:v1:`, plaintext tidak ditemukan di string | Format terbukti valid | **PASS** |
| **AEAD-INT-03** | CSPRNG Nonce | Memastikan setiap enkripsi menghasilkan IV acak baru | 2x enkripsi dengan plaintext & kunci sama | `iv1 !== iv2` dan `ciphertext1 !== ciphertext2` | IV unik terbukti | **PASS** |
| **AEAD-INT-04** | Fail-Closed Ciphertext | Menolak ciphertext yang dimanipulasi 1 karakter hex | Ciphertext diubah byte akhirnya | Dekripsi melempar error penolakan integritas | Error thrown: fail-closed | **PASS** |
| **AEAD-INT-05** | Fail-Closed Tag | Menolak authentication tag yang dimanipulasi | Tag GCM diubah 1 byte | Dekripsi melempar error autentikasi tag | Error thrown: fail-closed | **PASS** |
| **AEAD-INT-06** | Fail-Closed Key | Menolak dekripsi menggunakan kunci yang salah | Enkripsi Key A, dekripsi Key B | Dekripsi gagal dan melempar error | Error thrown: fail-closed | **PASS** |
| **AEAD-INT-07** | AAD Context Binding | Menolak dekripsi dengan ID Analysis (AAD) yang salah | Enkripsi ID A, dekripsi ID B | Dekripsi melempar error penolakan AAD | Error thrown: fail-closed | **PASS** |
| **AEAD-INT-08** | Validasi Kunci | Menolak kunci dengan panjang tidak valid | Hex key panjang tidak sama dengan 64 karakter | Melempar error validasi ukuran kunci | Error thrown: fail-closed | **PASS** |
| **AEAD-INT-09** | Penolakan Data Warisan | Menolak data lama plaintext tanpa fallback diam-diam | String plaintext tanpa prefix `enc:v1:` | Melempar error penolakan data belum dimigrasikan | Error thrown: fail-closed | **PASS** |
| **AEAD-INT-10** | Database Persistence | Memastikan Server Action menyimpan ciphertext di PostgreSQL dan UI menerima plaintext | Eksekusi `createAnalysisAction` & query langsung Prisma ke DB | Kolom di DB berawalan `enc:v1:`, Server Action mengembalikan plaintext | Ciphertext tersimpan di DB & terdekripsi di Server Action | **PASS** |

### B. Modul Primitif AEAD AES-256-GCM (`lib/crypto/test/aead.test.ts`)
| ID Test | Skenario Pengujian | Hasil Pengujian | Status |
|---|---|---|:---:|
| **CRYPTO-01** | Enkripsi dan dekripsi payload AES-256-GCM dengan AAD | Plaintext cocok 100%, tag 128-bit terverifikasi | **PASS** |
| **CRYPTO-02** | Penolakan modifikasi ciphertext | Melempar error otentikasi integritas | **PASS** |
| **CRYPTO-03** | Penolakan modifikasi authentication tag | Melempar error penolakan tag palsu | **PASS** |
| **CRYPTO-04** | Penolakan dekripsi dengan kunci yang salah | Melempar error kunci tidak cocok | **PASS** |
| **CRYPTO-05** | Penolakan dekripsi dengan AAD yang dimanipulasi | Melempar error otentikasi data kontekstual | **PASS** |
| **CRYPTO-06** | Ekspor dan impor kunci 256-bit hexadecimal | Kunci impor sukses mendekripsi ciphertext asli | **PASS** |

### C. Modul Primitif HMAC-SHA-256 (`lib/crypto/test/hmac.test.ts`)
| ID Test | Skenario Pengujian | Hasil Pengujian | Status |
|---|---|---|:---:|
| **CRYPTO-07** | Panjang tag HMAC tepat 64 karakter hexadecimal | Tag hex 64 karakter regex `/^[0-9a-f]{64}$/` | **PASS** |
| **CRYPTO-08** | Verifikasi integritas data yang tidak dimodifikasi | `verifyHmac` mengembalikan `true` | **PASS** |
| **CRYPTO-09** | Penolakan data hasil analisis yang dimanipulasi | `verifyHmac` mengembalikan `false` | **PASS** |
| **CRYPTO-10** | Penolakan authentication tag palsu/rusak | `verifyHmac` mengembalikan `false` | **PASS** |

### D. Modul Primitif SHA-256 Fingerprint (`lib/crypto/test/hash.test.ts`)
| ID Test | Skenario Pengujian | Hasil Pengujian | Status |
|---|---|---|:---:|
| **CRYPTO-11** | Panjang fingerprint SHA-256 tepat 64 karakter hex | Output 64 karakter regex `/^[0-9a-f]{64}$/` | **PASS** |
| **CRYPTO-12** | Sifat deterministik (input sama menghasilkan hash sama) | `first === second` bernilai `true` | **PASS** |
| **CRYPTO-13** | Avalanche effect (perubahan 1 karakter merombak total hash) | `first !== second` bernilai `true` | **PASS** |
| **CRYPTO-14** | Boundary test pemrosesan string kosong `""` | Output hash valid sesuai NIST vector | **PASS** |

---

## 3. Bukti Verifikasi Penyimpanan Ciphertext di Basis Data PostgreSQL

Pengujian `AEAD-INT-10` mengeksekusi pemeriksaan ganda:
1. **Pemeriksaan Database Mentah**: Membaca kolom `encryptedNotes` langsung dari PostgreSQL melalui Prisma client:
   ```json
   {
     "id": "67946a79-17aa-4830-8b8b-8f7040e2f9b8",
     "encryptedNotes": "enc:v1:5673071e370b3776dbefd5fd:c52d6218e8c37830f9c9c719faa0abba:d079d9a6..."
   }
   ```
   *Terbukti bahwa database hanya menyimpan ciphertext berversi, bukan plaintext.*
2. **Pemeriksaan Server Action**: Memanggil `getAnalysisByIdAction` di sisi server:
   - Server Action mendekripsi payload secara internal menggunakan kunci `AEAD_ENCRYPTION_KEY_HEX`.
   - Mengembalikan plaintext asli ke UI tanpa mengekspos kunci enkripsi ke browser client.
