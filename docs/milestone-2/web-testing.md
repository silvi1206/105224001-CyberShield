# LAPORAN PENGUJIAN PENGEMBANGAN APLIKASI WEB (MILESTONE 2)

Tanggal Pengujian: 7 November 2026  
Test Runner: Vitest v3.2.7 & Automated Integration Suite (`test/web-crud.test.ts`)  
Database: PostgreSQL v15+ via Prisma ORM 7.10.1 (`@prisma/adapter-pg`)  
Target: Server Actions, Relational Persistence (1-to-N), Zod Validation

---

## 1. Ringkasan Eksekusi Pengujian

Pemeriksaan fungsionalitas CRUD dan relasi database dijalankan menggunakan suite otomatis terhadap basis data PostgreSQL lokal:

```bash
npm test
# atau
npx vitest run test/web-crud.test.ts
```

### Hasil Ringkas:
```text
Test Files  1 passed (1)
Tests       12 passed (12)
Status      PASS (100% — 12 dari 12 skenario berhasil)
```

---

## 2. Tabel 10 Skenario Pengujian Wajib (Milestone 2)

| ID Skenario | Kategori | Tujuan Pengujian | Input Sintetis | Expected Result | Actual Result | Status |
|---|---|---|---|---|---|---|
| **WEB-01** | CREATE Entitas 1 | Membuat record analisis baru di database PostgreSQL | `url`: `"https://test-bank-official-simulation.example.com"`, `riskScore`: `10`, `isSafe`: `true`, `recommendation`: `"Tautan simulasi aman."`, `sha256`: 64 char hex, `hmac`: 64 char hex | Server Action mengembalikan `success: true`, record tersimpan dengan UUID unik di tabel `Analysis` | `res.success === true`, `id` UUID terbit, record masuk ke database | **PASS** |
| **WEB-02** | READ Entitas 1 | Membaca record analisis berdasarkan ID dan list riwayat | UUID dari `WEB-01` | Data analisis berhasil dimuat dengan data identik; fungsi list mengembalikan array data | `res.success === true`, `data.url` cocok, `getAnalysesAction` mengembalikan array | **PASS** |
| **WEB-03** | UPDATE Entitas 1 | Memperbarui atribut rekomendasi dan risk score analisis | `recommendation`: `"Rekomendasi telah diperbarui oleh reviewer otomatis."`, `riskScore`: `25` | Data di tabel `Analysis` terupdate sesuai nilai baru | `data.recommendation` dan `data.riskScore` berhasil berubah menjadi 25 | **PASS** |
| **WEB-04** | CREATE Entitas 2 | Menambahkan record `AnalysisIndicator` yang berelasi dengan `Analysis` | `analysisId`: UUID dari `WEB-01`, `type`: `"CUSTOM"`, `status`: `"Verifikasi Manual"`, `isAlert`: `false`, `detail`: `"Indikator simulasi."` | Record indikator tersimpan di tabel `AnalysisIndicator` dengan foreign key `analysisId` valid | `res.success === true`, `data.analysisId === createdAnalysisId` | **PASS** |
| **WEB-05** | READ Entitas 2 | Membaca detail record indikator tertentu berdasarkan ID | UUID indikator dari `WEB-04` | Data indikator berhasil dimuat dengan tipe dan detail yang sesuai | `res.success === true`, `data.status === "Verifikasi Manual"` | **PASS** |
| **WEB-06** | UPDATE Entitas 2 | Memperbarui status dan deskripsi pada record indikator | `status`: `"Tinjauan Ulang"`, `detail`: `"Detail indikator telah dimodifikasi."`, `isAlert`: `true` | Nilai kolom `status`, `detail`, dan `isAlert` pada tabel `AnalysisIndicator` terupdate | `data.status === "Tinjauan Ulang"`, `data.isAlert === true` | **PASS** |
| **WEB-07** | DELETE Entitas 2 | Menghapus record indikator tunggal tanpa merusak data induk | UUID indikator dari `WEB-04` | Indikator terhapus dari database; `Analysis` induk tetap bertahan | Indikator dihapus (`getIndicatorByIdAction` gagal), induk `Analysis` tetap ada | **PASS** |
| **WEB-08** | Pengujian Relasi 1 | Membuat `Analysis` lengkap bersama kumpulan nested child `AnalysisIndicator` | `Analysis` dengan array 2 `indicators` (`PROTOCOL` dan `KEYWORD`) | Kedua entitas tersimpan dalam satu operasi transaksi relasional | `data.indicators.length === 2`, tersimpan berelasi sempurna | **PASS** |
| **WEB-09** | Pengujian Relasi 2 (Cascade) | Memastikan penghapusan `Analysis` otomatis menghapus seluruh `AnalysisIndicator` | UUID `Analysis` dari `WEB-08` | `Analysis` terhapus, dan seluruh baris anak di `AnalysisIndicator` terhapus tanpa orphan | Penghapusan berhasil, verifikasi data induk dan anak bersih dari DB | **PASS** |
| **WEB-10** | DELETE Entitas 1 | Menghapus record analisis utama dari database | UUID `Analysis` dari `WEB-01` | Record analisis terhapus permanen dari PostgreSQL | Record terhapus, `getAnalysisByIdAction` mengembalikan `success: false` | **PASS** |

---

## 3. Skenario Pengujian Penolakan Input Tidak Sah (Zod Validation)

Terdapat 3 skenario pengujian invalid input yang diverifikasi untuk membuktikan bahwa server menolak input yang tidak sah sebelum diproses ke database:

| ID Skenario | Parameter Diuji | Nilai Input Tidak Sah | Expected Error Message | Actual Error Result | Status |
|---|---|---|---|---|---|
| **WEB-INVALID-01** | Skema Protokol URL | `"ftp://contoh-domain.com"` (Bukan HTTP/HTTPS) | `"URL harus diawali dengan http:// atau https://"` | Field `url` error: `"URL harus diawali dengan http:// atau https://"` | **PASS** |
| **WEB-INVALID-02** | Batas Rentang Risk Score | `150` (Melebihi nilai maksimum 100) | `"riskScore maksimal 100"` | Field `riskScore` error: `"riskScore maksimal 100"` | **PASS** |
| **WEB-INVALID-03** | Format Identifier UUID | `"bukan-uuid-12345"` (Format string acak) | `"ID analisis tidak valid."` | Error message: `"ID analisis tidak valid."` | **PASS** |

---

## 4. Bukti Mutasi Basis Data Nyata

Pemeriksaan mutasi data dilakukan secara otomatis:
1. **CREATE:** Sebelum eksekusi, entitas belum ada. Setelah `createAnalysisAction`, `prisma.analysis.findUnique()` menemukan baris baru.
2. **UPDATE:** Kolom `recommendation` dan `riskScore` berubah dari nilai awal 10 menjadi 25.
3. **DELETE:** Setelah `deleteAnalysisAction`, query pencarian menghasilkan `null` / `success: false`.
4. **CASCADE DELETE:** Ketika entitas `Analysis` dihapus, seluruh foreign key pada tabel `AnalysisIndicator` otomatis dibersihkan oleh PostgreSQL constraint `ON DELETE CASCADE`.
