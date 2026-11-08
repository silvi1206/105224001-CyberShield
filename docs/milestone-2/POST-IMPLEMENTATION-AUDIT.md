# Laporan Audit Lanjutan (Post-Implementation Audit) CyberShield Milestone 2 (v0.2)

**Tanggal Audit**: 7 November 2026  
**Auditor**: Tim Audit Teknis & Verifikasi Antigravity  
**Target Repository**: `CyberShield` (Cabang `main`, Status Pra-Commit Milestone 2)  
**Tujuan Audit**: Memverifikasi secara objektif kesesuaian antara *source code* aktual, pengujian otomatis, dan dokumentasi yang telah disusun tanpa bias atau asumsi.

---

## 1. Matriks Evaluasi Kepatuhan Implementasi

| ID | Persyaratan & Aspek Evaluasi | File / Lokasi Implementasi | Bukti / Catatan Audit Aktual | Status |
|:---:|---|---|---|:---:|
| **WEB-01** | Operasi CRUD Entitas 1 (`Analysis`) melalui UI | `app/history/page.tsx`<br>`app/history/[id]/page.tsx`<br>`components/UrlAnalyzer.tsx` | - Read List: Tersedia di `/history`<br>- Read Detail: Tersedia di `/history/[id]`<br>- Update: Tersedia form edit di `/history/[id]`<br>- Delete: Tombol hapus di `/history` & `/history/[id]`<br>- Create: Tersedia di `/analyze` via `UrlAnalyzer.tsx` | **VERIFIED** |
| **WEB-02** | Operasi CRUD Entitas 2 (`AnalysisIndicator`) melalui UI | `app/history/[id]/page.tsx` | - Create: Form "Tambah Indikator Baru" tersedia<br>- Read: Tabel & badge indikator tampil di detail<br>- Update: Modal/form "Edit Indikator" tersedia<br>- Delete: Tombol hapus per-indikator tersedia | **VERIFIED** |
| **WEB-03** | Seluruh operasi menggunakan Server Actions yang benar | `app/actions/analysis.ts`<br>`app/actions/indicators.ts`<br>`components/UrlAnalyzer.tsx` | - Read/Update/Delete Analysis & seluruh CRUD Indicator di UI menggunakan Server Actions.<br>- **Catatan Kritis**: Pembuatan data analisis di `UrlAnalyzer.tsx` menggunakan `fetch('/api/analysis')` (API route), bukan memanggil langsung `createAnalysisAction`. | **PARTIAL** |
| **WEB-04** | Validasi skema Zod ketat di sisi server | `lib/validation.ts`<br>`app/actions/analysis.ts`<br>`app/actions/indicators.ts` | Server Actions dan API Routes memanggil `createAnalysisSchema.safeParse`, `updateAnalysisSchema.safeParse`, `createIndicatorSchema.safeParse`, `updateIndicatorSchema.safeParse`, dan `uuidSchema.safeParse` sebelum menyentuh database. | **VERIFIED** |
| **WEB-05** | Minimal 10 skenario pengujian web | `test/web-crud.test.ts` | Terdapat 12 skenario pengujian automated (10 fungsional CRUD + 3 invalid input) yang semuanya lulus 100%. | **VERIFIED** |
| **WEB-06** | Pengujian database langsung vs Server Actions vs UI | `test/web-crud.test.ts` | `test/web-crud.test.ts` menguji **Server Actions secara langsung** (yang berinteraksi ke database nyata). **Bukan** pengujian UI React (tidak menggunakan React Testing Library/Cypress/Playwright), dan bukan panggilan `prisma.*` mentah. | **VERIFIED** |
| **WEB-07** | Dua pengujian relasi menguji relasi database | `test/web-crud.test.ts` (Skenario WEB-08 & WEB-09) | - WEB-08 menguji pembuatan parent dengan nested child indicators.<br>- WEB-09 menguji cascade deletion (penghapusan parent menghapus child tanpa orphan). | **VERIFIED** |
| **WEB-08** | Tiga uji input tidak valid ditolak dengan benar | `test/web-crud.test.ts` (Skenario WEB-INVALID 01-03) | Menolak URL tanpa protokol http/https, riskScore > 100, dan format string non-UUID dengan pesan validasi Zod presisi. | **VERIFIED** |
| **WEB-09** | Migrasi database PostgreSQL dapat diterapkan | `prisma/schema.prisma`<br>`prisma/migrations/` | Perintah `npx prisma migrate status` mengonfirmasi: "2 migrations found in prisma/migrations, Database schema is up to date!". | **VERIFIED** |
| **WEB-10** | Skrip seeding database idempoten dan berhasil | `prisma/seed.ts`<br>`prisma.config.ts` | `npx prisma db seed` berhasil mengeksekusi seeding: 6 Analysis dan 12 Indicator. Eksekusi kedua meng-update data lama tanpa duplikasi data. | **VERIFIED** |
| **WEB-11** | Data UI benar-benar berasal dari PostgreSQL | `app/history/page.tsx`<br>`app/actions/analysis.ts`<br>`lib/prisma.ts` | Data dibaca melalui query `prisma.analysis.findMany` yang terhubung ke PostgreSQL lokal port 5432. | **VERIFIED** |
| **CRYP-01** | Algoritma AES-256-GCM digunakan | `lib/crypto/aead.ts` | Menggunakan parameter Web Crypto `{ name: "AES-GCM", length: 256 }`. | **VERIFIED** |
| **CRYP-02** | Validasi panjang kunci 256-bit | `lib/crypto/aead.ts` | Fungsi `importAesKeyFromHex` memvalidasi `hexKey.length === 64` (64 karakter hex = 32 byte = 256 bit). | **VERIFIED** |
| **CRYP-03** | IV 96-bit dihasilkan via CSPRNG per enkripsi | `lib/crypto/aead.ts` | `new Uint8Array(12)` (96 bit) digenerate dengan `crypto.getRandomValues(ivBytes)` pada setiap panggilan `encryptAesGcm`. | **VERIFIED** |
| **CRYP-04** | Kebijakan keunikan nonce aman | `lib/crypto/aead.ts` | Tidak ada hardcoded/reused nonce; nonce selalu dihasilkan secara acak dan segar. | **VERIFIED** |
| **CRYP-05** | Additional Authenticated Data (AAD) terikat pada data | `lib/crypto/aead.ts` | String AAD di-encode ke Uint8Array dan dimasukkan ke `algorithmParams.additionalData` baik saat enkripsi maupun dekripsi. | **VERIFIED** |
| **CRYP-06** | Verifikasi authentication tag 128-bit | `lib/crypto/aead.ts` | Tag 16-byte (128-bit) dipisahkan saat enkripsi dan disatukan kembali saat dekripsi untuk diverifikasi oleh Web Crypto API. | **VERIFIED** |
| **CRYP-07** | Penolakan ciphertext, tag, AAD, dan key rusak | `lib/crypto/test/aead.test.ts` | Unit test membuktikan dekripsi melempar error penolakan (*fail-closed*) pada modifikasi 1 karakter hex pada ciphertext, tag, AAD, atau key. | **VERIFIED** |
| **CRYP-08** | Integrasi AEAD ke data produk (`encryptedNotes`) | `app/actions/analysis.ts`<br>`app/history/[id]/page.tsx` | **Temuan Kritis**: Kolom `encryptedNotes` di database saat ini diisi dan dibaca langsung sebagai **plaintext biasa**. Modul `encryptAesGcm` dan `decryptAesGcm` tidak dipanggil di Server Actions maupun di halaman UI. | **NOT IMPLEMENTED** |
| **CRYP-09** | Secret disimpan di luar repository | `.gitignore`<br>`.env.example` | File `.env` masuk dalam `.gitignore` dan tidak ter-commit ke git. File `.env.example` hanya berisi variabel placeholder tanpa secret nyata. | **VERIFIED** |
| **CRYP-10** | Kesesuaian dokumen `KEPUTUSAN.md` dengan kode | `KEPUTUSAN.md` | Karakteristik algoritma dan parameter akurat, namun klaim bahwa catatan reviewer telah terenkripsi di database tidak sesuai dengan kode riil. | **PARTIAL** |
| **SEC-01** | Penegakan RBAC pada Server Actions | `app/actions/analysis.ts`<br>`app/actions/indicators.ts` | **Temuan Kritis**: Tidak ada pemanggilan fungsi `hasPermission` atau `requirePermission` pada Server Actions. Semua fungsi dapat dipanggil tanpa cek role. | **NOT IMPLEMENTED** |
| **SEC-02** | Proteksi endpoint dan operasi sensitif | `app/api/analysis/route.ts`<br>`app/actions/analysis.ts` | Siapa saja dapat memanggil API `POST`, `DELETE`, atau Server Actions tanpa mengirimkan token autentikasi atau identitas pengguna. | **NOT IMPLEMENTED** |
| **SEC-03** | Pemisahan izin nyata antara guest, user, dan admin | `lib/auth/rbac.ts`<br>`test/security.test.ts` | Pemisahan izin hanya terbukti dalam skenario pengujian logika unit test (`test/security.test.ts`), namun belum terpasang pada layer HTTP/Server Action runtime. | **PARTIAL** |
| **SEC-04** | Autentikasi nyata vs simulasi peran | `lib/auth/rbac.ts` | Hanya simulasi peran / pustaka logika murni. Belum terdapat tabel `User`, session cookies, JWT, atau middleware Next.js. | **PARTIAL** |
| **SEC-05** | Akses data tanpa otorisasi | `app/history/page.tsx` | Rute `/history` dan `/history/[id]` dapat diakses dan dimutasi secara anonim tanpa login. | **FAILED** |
| **SEC-06** | Algoritma Scrypt untuk password hashing lambat | `lib/auth/password.ts` | Menggunakan `node:crypto.scrypt` dengan $N=16384, r=8, p=1$, output 64 byte. | **VERIFIED** |
| **SEC-07** | Salt acak dari CSPRNG | `lib/auth/password.ts` | Menghasilkan 16-byte random salt melalui `crypto.randomBytes(16)`. | **VERIFIED** |
| **SEC-08** | Verifikasi password dengan `timingSafeEqual` | `lib/auth/password.ts` | Menggunakan `crypto.timingSafeEqual` untuk mencegah kebocoran informasi melalui *timing side-channel attacks*. | **VERIFIED** |
| **SEC-09** | Password tidak disimpan plaintext | `lib/auth/password.ts` | Fungsi hanya menghasilkan string terformat `scrypt$N$r$p$salt$hash`. (Belum ada tabel User untuk penyimpanan persistensinya). | **VERIFIED** |
| **SEC-10** | Kesesuaian pemetaan Risk ID dengan Tugas 1 | `security/security-controls.md`<br>`security/risk-register.md` | Risk ID T01 s/d T12 merujuk secara akurat ke item pada Risk Register Tugas 1. Namun status efektivitas kontrol T03 dan T05 di laporan sebelumnya berlebihan (*overstated*). | **PARTIAL** |
| **DOCK-01** | Dockerfile multi-stage dan non-root USER | `Dockerfile` | Multi-stage (deps, builder, runner). User non-root `nextjs:1001` aktif dengan `USER nextjs`. | **VERIFIED** |
| **DOCK-02** | Pengerasan compose (`cap_drop`, `no-new-privileges`) | `docker-compose.yml` | `cap_drop: [ALL]` dan `security_opt: ["no-new-privileges:true"]` terpasang pada service `app` dan `db`. | **VERIFIED** |
| **DOCK-03** | Isolasi port database PostgreSQL | `docker-compose.yml` | Port 5432 database PostgreSQL **tidak dipublikasikan** ke host machine (`ports` ditiadakan pada service `db`). | **VERIFIED** |
| **DOCK-04** | Segmentasi jaringan internal kontainer | `docker-compose.yml` | Menggunakan bridge network `cybershield-net`. Database hanya dapat dijangkau oleh kontainer `app`. | **VERIFIED** |
| **DOCK-05** | Pembatasan sumber daya (Resource Limits) | `docker-compose.yml` | `deploy.resources.limits` dan `reservations` untuk CPU dan memori terpasang pada kontainer `app` dan `db`. | **VERIFIED** |
| **EVID-01** | Status bukti audit Lynis (`lynis-before.txt`, `lynis-after.txt`) | `security/evidence/lynis-before.txt`<br>`security/evidence/lynis-after.txt` | **Template / Placeholder**. Diberi tanda jelas `STATUS: NOT TESTED - MANUAL`. Belum pernah dieksekusi di server Linux sungguhan. | **NOT TESTED - MANUAL** |
| **EVID-02** | Status bukti pemindaian Trivy (`image-scan-before/after.txt`) | `security/evidence/image-scan-before.txt`<br>`security/evidence/image-scan-after.txt` | **Template Referensi Mock**. Diberi tanda `STATUS: NOT TESTED - MANUAL`. Belum pernah dieksekusi langsung terhadap daemon Docker lokal. | **NOT TESTED - MANUAL** |
| **EVID-03** | Status Software Bill of Materials (SBOM) | `security/evidence/sbom.cdx.json` | **Synthesized Reference Artifact**. File valid berformat CycloneDX 1.5 JSON yang dibuat berdasarkan dependensi riil `package.json`, bukan diekspor langsung dari Trivy CLI. | **VERIFIED** |

---

## 2. Temuan Kritis (Critical Findings)

### Temuan Kritis 1: AEAD Belum Terintegrasi ke Alur Produk (`encryptedNotes`)
- **Fakta**: Modul `lib/crypto/aead.ts` telah diimplementasikan dengan sangat baik, lulus 6 skenario unit test (termasuk manipulasi bit, AAD, dan kunci salah).
- **Masalah**: Kolom `encryptedNotes` pada entitas `Analysis` di PostgreSQL ditulis dan dibaca sebagai **string plaintext biasa** oleh Server Action (`app/actions/analysis.ts`) dan antarmuka UI (`app/history/[id]/page.tsx`). Tidak ada enkripsi saat disimpan ke database dan tidak ada dekripsi saat ditampilkan kembali ke layar.
- **Dampak**: Kerahasiaan catatan reviewer di database PostgreSQL belum terjamin secara kriptografis pada tingkat aplikasi.

### Temuan Kritis 2: Kontrol Akses RBAC Belum Dipasang pada Server Actions dan UI
- **Fakta**: Fungsi logika RBAC (`lib/auth/rbac.ts`) dan fungsi password hashing Scrypt (`lib/auth/password.ts`) telah lulus 9 unit test di `test/security.test.ts`.
- **Masalah**: Server Actions (`app/actions/analysis.ts` dan `app/actions/indicators.ts`) serta route API (`app/api/analysis/route.ts`) **sama sekali tidak memeriksa hak akses atau konteks pengguna**. Rute `/history` dan seluruh operasi modifikasi (UPDATE, DELETE, CREATE) dapat dipicu oleh siapapun secara anonim tanpa login.
- **Dampak**: Hak akses guest, user, dan admin yang dijelaskan pada dokumentasi saat ini hanya berupa simulasi pustaka (*standalone library*), bukan penegakan otorisasi nyata (*enforced access control*).

### Temuan Kritis 3: Pembuatan Analisis di Form UI Menggunakan API Route, Bukan Server Action
- **Fakta**: Server Action `createAnalysisAction` telah dibuat di `app/actions/analysis.ts` dan diuji di `test/web-crud.test.ts`.
- **Masalah**: Komponen UI `components/UrlAnalyzer.tsx` (yang digunakan pada halaman `/` dan `/analyze`) memanggil `fetch('/api/analysis', { method: 'POST', ... })` via API route, bukannya memanggil Server Action `createAnalysisAction`.
- **Dampak**: Ketidakkonsistenan arsitektur mutasi data frontend; sebagian UI menggunakan Server Actions (detail history, update, delete, indicator CRUD), namun halaman utama masih menggunakan endpoint REST API internal.

---

## 3. Ketidaksesuaian Dokumentasi dengan Kode

1. **Klaim Enkripsi Catatan Reviewer pada `README.md` dan `KEPUTUSAN.md`**:
   - *Dokumen menyatakan*: "Kolom encryptedNotes dienkripsi dengan kunci 256-bit dan IV acak 96-bit untuk melindungi informasi sensitif reviewer".
   - *Kondisi Riil*: Kolom tersebut saat ini menyimpan plaintext apa adanya.
2. **Klaim Proteksi RBAC pada `security/security-controls.md` (Risk T03)**:
   - *Dokumen menyatakan*: "Manajemen indikator melalui entitas kedua AnalysisIndicator dengan proteksi otorisasi RBAC peran Admin (Status: PASS)".
   - *Kondisi Riil*: Siapapun dapat menambah, mengedit, atau menghapus indikator di `/history/[id]` tanpa autentikasi peran Admin.
3. **Klaim Pengujian UI pada Laporan Sebelumnya**:
   - *Dokumen menyatakan*: "Pengujian fungsional web CRUD menyeluruh".
   - *Kondisi Riil*: File `test/web-crud.test.ts` menguji fungsi Server Actions backend dan validasi Zod secara langsung pada database. Pengujian interaksi komponen visual di browser (seperti simulasi klik form UI via React Testing Library) belum dilakukan melalui automated test.

---

## 4. Pengujian yang Belum Terbukti (Unverified Tests)

1. **Uji Penolakan Otorisasi pada Level HTTP / Runtime**:
   - Belum ada pengujian yang membuktikan bahwa pemanggilan Server Action oleh pengguna berstatus "guest" akan menghasilkan error 403, karena parameter konteks otorisasi belum dipasang pada signature fungsi Server Action.
2. **Uji Hardening VM (Lynis Audit)**:
   - File `lynis-before.txt` dan `lynis-after.txt` belum berisi output audit riil dari VM Ubuntu/Debian. Keduanya masih berstatus `NOT TESTED - MANUAL`.
3. **Uji Pemindaian Citra Kontainer (Trivy Scanner)**:
   - File `image-scan-before.txt` dan `image-scan-after.txt` adalah model referensi manual karena lingkungan lokal ini tidak memiliki daemon Docker Engine aktif untuk mengeksekusi biner Trivy.

---

## 5. Pekerjaan yang Harus Dilakukan Pemilik Project

Sebelum project ini dipresentasikan atau dikumpulkan sebagai pemenuhan akhir Milestone 2, pemilik project perlu mengambil keputusan atau melakukan langkah-langkah berikut:

1. **Integrasi Enkripsi AEAD pada Catatan**:
   - Jika ingin memenuhi klaim enkripsi database secara penuh: Sambungkan fungsi `encryptAesGcm` di `app/actions/analysis.ts` sebelum data disimpan ke database, dan panggil `decryptAesGcm` saat data ditampilkan di `/history/[id]`.
   - *Alternatif*: Perjelas pada laporan bahwa AEAD telah diimplementasikan dan diuji sebagai modul kriptografi terisolasi, namun integrasi otomatis ke persistensi database merupakan target Milestone 3.
2. **Konsistensi Mutasi UI Analyzer**:
   - Ubah pemanggilan `fetch('/api/analysis')` di `components/UrlAnalyzer.tsx` menjadi pemanggilan langsung Server Action `createAnalysisAction`.
3. **Eksekusi Pengujian Manual pada Server Produksi / VM**:
   - Jalankan `sudo lynis audit system --quick` pada mesin Linux asli tempat aplikasi di-host, lalu gantikan isi `security/evidence/lynis-before.txt` dan `security/evidence/lynis-after.txt` dengan log terminal mentah.
   - Jalankan `trivy image cybershield:latest` pada mesin yang terpasang Docker untuk mengambil laporan scan CVE riil.

---

## 6. Rekomendasi Sebelum Commit dan Tagging

> [!WARNING]
> **Status Tagging Milestone 2 (`sec-0.2`)**: **HOLD / PENDING REVIEW PEMILIK PROJECT**
> 
> Jangan langsung membuat tag git `sec-0.2` sebelum pemilik project menyetujui salah satu dari dua opsi di bawah:

### Opsi A (Rekomendasi Terbaik — Lakukan Penyesuaian Minor Kode Terlebih Dahulu):
1. Sambungkan fungsi `encryptAesGcm` dan `decryptAesGcm` ke Server Action analisis untuk membuktikan integrasi nyata data terenkripsi di PostgreSQL.
2. Tambahkan pengecekan otorisasi sederhana pada Server Actions (misalnya memeriksa header role atau context parameter) agar RBAC tidak hanya berupa file terisolasi.
3. Ubah `UrlAnalyzer.tsx` agar menggunakan `createAnalysisAction`.
4. Jalankan kembali test suite, lalu lakukan commit dan tagging.

### Opsi B (Pengumpulan Berbasis Status Saat Ini dengan Transparansi Penuh):
1. Jangan mengubah kode.
2. Pertahankan dokumen `POST-IMPLEMENTATION-AUDIT.md` ini apa adanya sebagai bukti transparansi dan kejujuran akademik bahwa modul kriptografi AEAD, password hashing Scrypt, dan RBAC telah berhasil dibuat dan lulus 100% unit test, namun layer integrasi otorisasi UI dan enkripsi live DB masih berstatus *Partial / Scaffolding*.
3. Pemilik project dapat melakukan commit manual:
   ```bash
   git add .
   git commit -m "feat(milestone-2): implementation with comprehensive post-audit report"
   git tag -a sec-0.2 -m "Milestone 2 v0.2: Relational DB, Cryptography Primitives, and Security Controls"
   ```

---

## 7. Rangkuman Verifikasi Ulang Perintah Teknis

Semua perintah verifikasi teknis lokal telah dijalankan ulang dengan hasil:

```text
1. npx tsc --noEmit        --> PASS (0 errors)
2. npm run lint            --> PASS (0 errors, 0 warnings)
3. npm test                --> PASS (5 test files, 35 tests passed)
4. npm run build           --> PASS (19 routes teroptimasi sukses)
5. npx prisma migrate status --> PASS (Database schema is up to date, 2 migrations)
6. npx prisma db seed      --> PASS (Idempoten: 6 analysis, 12 indicators)
```
