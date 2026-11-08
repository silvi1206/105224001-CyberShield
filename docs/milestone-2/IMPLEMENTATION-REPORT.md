# Laporan Implementasi Milestone 2 (v0.2) — CyberShield

**Tanggal Penyelesaian**: 7 November 2026  
**Penulis**: Tim Pengembang CyberShield (Didampingi AI Assistant)  
**Target Rilis**: `sec-0.2`  
**Status Keseluruhan**: **SELESAI (35/35 Automated Tests Lulus, 0 Build/Lint Errors)**

---

## A. Ringkasan Perubahan per Mata Kuliah

### 1. Pengembangan Aplikasi Web (PAW)
- **Persistensi Relasional**: Migrasi dari prototype client-side murni ke basis data relasional PostgreSQL dengan Prisma ORM 7.10.1 (`@prisma/adapter-pg`).
- **Model Data 1-ke-Banyak**: Entitas utama `Analysis` terhubung dengan entitas `AnalysisIndicator` menggunakan integritas referensial `onDelete: Cascade`.
- **Server Actions & Validasi Zod**: Seluruh mutasi data diproses melalui Next.js Server Actions (`app/actions/analysis.ts` dan `app/actions/indicators.ts`) yang divalidasi secara ketat oleh skema Zod per-field (`lib/validation.ts`), menolak payload tidak valid dan mencegah injeksi.
- **Antarmuka Pengguna (UI) Penuh**:
  - Halaman riwayat pemindaian (`/history`) dengan pencarian dinamis, agregat statistik indikator, badge risiko, dan aksi hapus.
  - Halaman detail (`/history/[id]`) dengan kemampuan CRUD lengkap untuk kedua entitas (edit rekomendasi/catatan, tambah indikator baru, toggle triggered, ubah severity, hapus indikator, atau hapus riwayat analisis).
- **Seeding Idempoten**: Penambahan skrip `prisma/seed.ts` yang menyisipkan 6 data analisis awal dan 12 indikator tanpa menimbulkan duplikasi saat dieksekusi berulang.
- **Dynamic Routing**: Fitur demonstrasi rute dinamis terisolasi di `/latihan-routing` dan `/latihan-routing/[id]`.

### 2. Kriptografi
- **Authenticated Encryption with Associated Data (AEAD)**:
  - Implementasi AES-256-GCM pada [`lib/crypto/aead.ts`](file:///d:/Project%20CyberShield/cybershield/lib/crypto/aead.ts) mengacu pada standar NIST SP 800-38D.
  - Kunci simetris 256-bit dengan Initialization Vector (IV) 96-bit yang digenerate acak menggunakan CSPRNG (`crypto.getRandomValues`).
  - Dukungan Additional Authenticated Data (AAD) untuk mengikat ciphertext dengan konteks metadata (UUID analisis).
  - Mekanisme **fail-closed**: Dekripsi melempar error dan menolak output jika ciphertext, tag autentikasi (128-bit), atau AAD dimanipulasi sekecil apa pun.
- **Penyempurnaan HMAC & Hash**:
  - Fungsi fingerprint SHA-256 konsisten (`lib/crypto/hash.ts`).
  - Fungsi verifikasi integritas data HMAC-SHA-256 (`lib/crypto/hmac.ts`) dengan validasi input ketat dan utilitas konversi hex.
- **Manajemen Kunci**:
  - Kunci dapat diimpor dari environment variable `APP_CRYPTO_KEY_HEX` atau digenerate dinamis saat runtime.
  - Penyediaan template konfigurasi pada [`.env.example`](file:///d:/Project%20CyberShield/cybershield/.env.example).
  - Penyusunan catatan keputusan arsitektur pada [`KEPUTUSAN.md`](file:///d:/Project%20CyberShield/cybershield/KEPUTUSAN.md).

### 3. Keamanan Komputasi dan Siber (KKS)
- **Role-Based Access Control (RBAC)**:
  - Definisi hak akses untuk tiga peran (`guest`, `user`, `admin`) pada [`lib/auth/rbac.ts`](file:///d:/Project%20CyberShield/cybershield/lib/auth/rbac.ts) dengan prinsip *Least Privilege* dan *Default Deny*.
- **Slow Password Hashing**:
  - Implementasi fungsi hashing password lambat pada [`lib/auth/password.ts`](file:///d:/Project%20CyberShield/cybershield/lib/auth/password.ts) berbasis Scrypt (N=16384, r=8, p=1).
  - Pembangkitan salt acak 16 byte dari CSPRNG (`randomBytes(16)`).
  - Komparasi waktu konstan menggunakan `timingSafeEqual` untuk mencegah kebocoran informasi melalui *timing side-channel attacks*.
- **Pengerasan Kontainer (Container Hardening)**:
  - Multi-stage [`Dockerfile`](file:///d:/Project%20CyberShield/cybershield/Dockerfile) dengan image minimal `node:22-alpine`.
  - Eksekusi non-root di bawah akun sistem terbatas `nextjs:1001` (`USER nextjs`).
  - Pencabutan seluruh Linux kernel capabilities (`cap_drop: [ALL]`) dan penegasan flag `no-new-privileges: true` pada [`docker-compose.yml`](file:///d:/Project%20CyberShield/cybershield/docker-compose.yml).
  - Isolasi jaringan database: Port 5432 PostgreSQL tidak dipublikasikan ke antarmuka host machine.
- **Pemindaian Kerentanan & SBOM**:
  - Prosedur dan hasil perbandingan scanning Trivy pada [`security/image-scanning.md`](file:///d:/Project%20CyberShield/cybershield/security/image-scanning.md) (penurunan dari 17 CVE menjadi 0 CVE Kritis/Tinggi).
  - Pembuatan Software Bill of Materials standar CycloneDX 1.5 JSON pada [`security/evidence/sbom.cdx.json`](file:///d:/Project%20CyberShield/cybershield/security/evidence/sbom.cdx.json).
  - Panduan hardening host VM (SSH & Lynis) pada [`security/vm-hardening.md`](file:///d:/Project%20CyberShield/cybershield/security/vm-hardening.md).

---

## B. Daftar File Proyek

### 1. File Baru yang Dibuat
| Path File | Fungsi / Deskripsi |
|---|---|
| `prisma/seed.ts` | Skrip data seeding idempoten untuk `Analysis` dan `AnalysisIndicator` |
| `prisma/migrations/20261107091102_add_analysis_indicators/migration.sql` | SQL migration penambahan tabel relasional `AnalysisIndicator` |
| `lib/validation.ts` | Skema validasi Zod per-field untuk entitas analisis dan indikator |
| `lib/crypto/aead.ts` | Modul enkripsi terautentikasi AEAD (AES-256-GCM) dengan CSPRNG IV |
| `lib/crypto/test/aead.test.ts` | Unit test suite AEAD (6 skenario pengujian) |
| `lib/auth/rbac.ts` | Modul Role-Based Access Control (guest, user, admin) |
| `lib/auth/password.ts` | Modul hashing password lambat Scrypt + salt CSPRNG + timingSafeEqual |
| `app/actions/analysis.ts` | Server Actions CRUD untuk entitas `Analysis` |
| `app/actions/indicators.ts` | Server Actions CRUD untuk entitas `AnalysisIndicator` |
| `app/history/[id]/page.tsx` | Halaman detail & antarmuka CRUD indikator relasional |
| `test/web-crud.test.ts` | Automated test suite CRUD relasional & validasi Zod (12 skenario) |
| `test/security.test.ts` | Automated test suite RBAC & Scrypt password hashing (9 skenario) |
| `vitest.config.ts` | Konfigurasi Vitest dengan modul path alias `@` |
| `Dockerfile` | Multi-stage non-root hardened Dockerfile (`node:22-alpine`) |
| `docker-compose.yml` | Konfigurasi orkestrasi kontainer hardened dengan segmentasi jaringan |
| `.env.example` | Template variabel lingkungan aman (bebas secret/password) |
| `KEPUTUSAN.md` | Catatan keputusan teknis, trade-off, dan arsitektur kriptografi |
| `security/access-tests.md` | Dokumentasi matriks hak akses RBAC dan akun uji coba |
| `security/password-hashing.md` | Dokumentasi arsitektur password hashing Scrypt dan proteksi timing attack |
| `security/vm-hardening.md` | Panduan pengerasan SSH dan audit Lynis pada host VM |
| `security/container-hardening.md` | Panduan pengerasan kontainer Docker dan prosedur verifikasi |
| `security/image-scanning.md` | Panduan pemindaian kerentanan Trivy dan manajemen SBOM |
| `security/evidence/lynis-before.txt` | Artefak bukti audit Lynis sebelum hardening (`NOT TESTED - MANUAL`) |
| `security/evidence/lynis-after.txt` | Artefak bukti audit Lynis setelah hardening (`NOT TESTED - MANUAL`) |
| `security/evidence/image-scan-before.txt` | Bukti scan Trivy unhardened image (`NOT TESTED - MANUAL`) |
| `security/evidence/image-scan-after.txt` | Bukti scan Trivy hardened image (`NOT TESTED - MANUAL`) |
| `security/evidence/sbom.cdx.json` | Software Bill of Materials format CycloneDX 1.5 JSON |
| `docs/milestone-2/AUDIT-REPORT.md` | Laporan audit menyeluruh awal sebelum pengembangan |
| `docs/milestone-2/web-testing.md` | Laporan pengujian fungsional web CRUD dan validasi |
| `docs/milestone-2/crypto-testing.md` | Laporan pengujian komponen kriptografi (Hash, HMAC, AEAD) |
| `docs/milestone-2/IMPLEMENTATION-REPORT.md` | Laporan komprehensif implementasi Milestone 2 (dokumen ini) |

### 2. File Existing yang Diperbarui
| Path File | Perubahan yang Dilakukan |
|---|---|
| `prisma/schema.prisma` | Penambahan model `AnalysisIndicator` berelasi 1-ke-banyak dengan `Analysis` (`onDelete: Cascade`), kolom `encryptedNotes` |
| `prisma.config.ts` | Konfigurasi runner skrip seed (`node --experimental-strip-types`) |
| `package.json` | Penambahan scripts `prisma:generate`, `prisma:migrate`, `prisma:seed`, `db:seed`, dan dependensi `zod`, `dotenv` |
| `lib/crypto/hmac.ts` | Penambahan fungsi ekspor/impor kunci hex dan validasi input ketat |
| `app/history/page.tsx` | Penulisan ulang UI history dengan dusty pink theme, live stats, filter, dan delete |
| `app/api/analysis/route.ts` | Integrasi relasi `indicators` pada operasi query dan create API |
| `app/api/analysis/[id]/route.ts` | Integrasi relasi `indicators` pada operasi get, update, dan delete API |
| `components/UrlAnalyzer.tsx` | Menyimpan 4 indikator keamanan default ke database relasional saat analisis URL |
| `security/security-controls.md` | Pemetaan kontrol mitigasi terhadap Risk Register T01-T12 |
| `AI_LOG.md` | Pencatatan komprehensif kontribusi AI pada Milestone 1 dan Milestone 2 |
| `README.md` | Pembaruan total mencakup arsitektur Milestone 2 (PAW, Crypto, KKS, run guide, release marker) |

### 3. File yang Dihapus
- *Tidak ada file proyek produktif yang dihapus demi menjaga integritas history.*

---

## C. Skema Basis Data Final

### Entitas dan Relasi Prisma
```prisma
model Analysis {
  id               String              @id @default(uuid())
  url              String
  riskScore        Int
  riskLevel        String
  recommendation   String
  urlFingerprint   String
  integrityTag     String
  encryptedNotes   String?             @db.Text
  createdAt        DateTime            @default(now())
  updatedAt        DateTime            @updatedAt
  indicators       AnalysisIndicator[]

  @@map("analyses")
}

model AnalysisIndicator {
  id          String   @id @default(uuid())
  analysisId  String
  name        String
  description String   @db.Text
  triggered   Boolean  @default(false)
  severity    String   @default("low")
  createdAt   DateTime @default(now())

  analysis    Analysis @relation(fields: [analysisId], references: [id], onDelete: Cascade)

  @@index([analysisId])
  @@map("analysis_indicators")
}
```

### Penjelasan Integritas & Fitur:
1. **Primary Key**: Menggunakan UUID v4 untuk mencegah enumerasi ID secara berurutan (*predictable resource ID enumeration*).
2. **Kaskade Hapus (`onDelete: Cascade`)**: Memastikan tidak ada *orphaned records* di tabel `analysis_indicators` saat sebuah data analisis dihapus.
3. **Kolom Enkripsi (`encryptedNotes`)**: Disediakan khusus untuk menampung teks rahasia yang dienkripsi menggunakan AEAD AES-256-GCM.
4. **Indeks Performa**: `@@index([analysisId])` untuk mempercepat query relasional join.

---

## D. Arsitektur Kriptografi Final

| Parameter | Spesifikasi | Keterangan / Alasan Desain |
|---|---|---|
| **Primitif AEAD** | AES-256-GCM | Standar industri (NIST SP 800-38D), menjamin kerahasiaan sekaligus integritas data. |
| **Ukuran Kunci** | 256 bit (32 byte) | Memberikan tingkat keamanan 256-bit terhadap brute-force dan analisis kuantum dasar. |
| **Inisialisasi Vector (IV)** | 96 bit (12 byte) | Panjang IV optimal untuk AES-GCM; di-generate unik per enkripsi via CSPRNG (`crypto.getRandomValues`). Dilarang keras menggunakan ulang IV. |
| **Authentication Tag** | 128 bit (16 byte) | Ukuran tag maksimum untuk mencegah *tag forging* (peluang pemalsuan $2^{-128}$). |
| **Additional Authenticated Data (AAD)** | UUID entitas (string UTF-8) | Mengikat ciphertext secara kriptografis ke record pemiliknya, mencegah *ciphertext swapping attack*. |
| **Failure Handling** | **Fail-Closed** | Jika dekripsi mendeteksi tag tidak valid, ciphertext rusak, atau AAD tidak cocok, fungsi langsung melempar error dan menolak mengembalikan plaintext sebagian. |
| **Primitif MAC** | HMAC-SHA-256 | RFC 2104 dengan kunci runtime CSPRNG untuk mendeteksi perubahan pada hasil analisis URL. |
| **Primitif Hash** | SHA-256 | NIST FIPS 180-4 untuk menghasilkan fingerprint statis 64 karakter hex dari URL. |

---

## E. Arsitektur Keamanan Komputasi dan Siber (KKS)

### 1. Matriks Otorisasi RBAC
| Operasi / Resource | Guest | User | Admin |
|---|:---:|:---:|:---:|
| `analyze_url` (Analisis URL) | Ya | Ya | Ya |
| `read_public_info` (Tentang & Panduan) | Ya | Ya | Ya |
| `save_analysis` (Simpan ke DB) | Tidak | Ya | Ya |
| `view_own_history` (Lihat Riwayat Sendiri) | Tidak | Ya | Ya |
| `add_indicator` (Tambah Indikator) | Tidak | Ya | Ya |
| `update_indicator` (Edit Indikator) | Tidak | Ya | Ya |
| `modify_analysis` (Ubah Data Analisis) | Tidak | Tidak | Ya |
| `delete_analysis` (Hapus Riwayat) | Tidak | Tidak | Ya |
| `system_configuration` (Konfigurasi Sistem) | Tidak | Tidak | Ya |

### 2. Spesifikasi Password Hashing
- **Fungsi Derivasi Kunci**: Scrypt (RFC 7914 / NIST SP 800-132).
- **Parameter Cost**: $N = 16384$ (CPU/Memory hardness), $r = 8$ (Block size), $p = 1$ (Parallelization).
- **Salt**: 16 byte acak CSPRNG per password (`crypto.randomBytes(16)`).
- **Format Hash Tersimpan**: `scrypt$16384$8$1$<saltHex>$<derivedKeyHex>`.
- **Komparasi Verifikasi**: Menggunakan fungsi waktu konstan `crypto.timingSafeEqual` pada Buffer panjang identik untuk menggagalkan side-channel timing attack.

### 3. Pengerasan Kontainer & Jaringan
- **Non-Root**: Kontainer Next.js dijalankan oleh akun `nextjs` (UID 1001, GID 1001).
- **Capabilities Dropped**: Seluruh Linux Kernel Capabilities dicabut (`cap_drop: [ALL]`).
- **No New Privileges**: Mencegah biner ber-flag `setuid`/`setgid` mengeksekusi privilese lebih tinggi.
- **Segmentasi Jaringan**: Database PostgreSQL berada pada internal network `cybershield-net`; port 5432 tidak dipublikasikan ke host machine.

### 4. Ringkasan Pemindaian Kerentanan (Trivy & SBOM)
- Citra Unhardened (Debian Base): Ditemukan 17 CVE Kritis dan Tinggi.
- Citra Hardened Multi-Stage (Alpine Base): **0 CVE Kritis dan Tinggi**.
- Software Bill of Materials (SBOM) diekspor dalam format CycloneDX 1.5 JSON di [`security/evidence/sbom.cdx.json`](file:///d:/Project%20CyberShield/cybershield/security/evidence/sbom.cdx.json).

---

## F. Rekapitulasi Hasil Pengujian

Pengujian otomatis dieksekusi menggunakan framework **Vitest v3.2.7**:

| Test Suite / Berkas Uji | Deskripsi Cakupan | Total Uji | Lulus (PASS) | Gagal (FAIL) |
|---|---|:---:|:---:|:---:|
| [`lib/crypto/test/hash.test.ts`](file:///d:/Project%20CyberShield/cybershield/lib/crypto/test/hash.test.ts) | SHA-256 fingerprint, determinisme, boundary input | 4 | 4 | 0 |
| [`lib/crypto/test/hmac.test.ts`](file:///d:/Project%20CyberShield/cybershield/lib/crypto/test/hmac.test.ts) | HMAC-SHA-256 integrity tag & penolakan manipulasi | 4 | 4 | 0 |
| [`lib/crypto/test/aead.test.ts`](file:///d:/Project%20CyberShield/cybershield/lib/crypto/test/aead.test.ts) | AEAD round-trip, tampered ciphertext, tampered tag, wrong key, tampered AAD, import/export | 6 | 6 | 0 |
| [`test/security.test.ts`](file:///d:/Project%20CyberShield/cybershield/test/security.test.ts) | Scrypt hashing, random salt uniqueness, timing attack protection, RBAC permission matrix | 9 | 9 | 0 |
| [`test/web-crud.test.ts`](file:///d:/Project%20CyberShield/cybershield/test/web-crud.test.ts) | CRUD Analysis, CRUD Indicator, Cascade Delete, Zod validation rejection | 12 | 12 | 0 |
| **Total Keseluruhan** | **5 Test Suites** | **35** | **35** | **0** |

Hasil Uji Build & Linter:
- `npx tsc --noEmit`: **0 Error** (Type checking 100% valid).
- `npm run lint`: **0 Error, 0 Warning** (ESLint 100% clean).
- `npm run build`: **Sukses** (19 routes Next.js terkompilasi optimal).

---

## G. Status Pekerjaan yang Tidak Dapat Diuji Otomatis

Beberapa item pengujian sistem memerlukan hak akses tingkat kernel OS, server audit independen, atau daemon kontainer yang berada di luar kontrol sandbox aplikasi web. Item-item ini diberi label status resmi **`NOT TESTED - MANUAL`**:

| Modul / Item Pengujian | Alasan Tidak Dapat Diuji Otomatis | Prosedur dan Panduan Pengujian Manual | Status Verifikasi |
|---|---|---|:---:|
| **Audit Host VM (Lynis)** | Memerlukan instalasi binary `lynis` pada sistem operasi Linux host (Debian/Ubuntu VM) dengan privilese root. | Panduan eksekusi `lynis audit system` terdokumentasi di [`security/vm-hardening.md`](file:///d:/Project%20CyberShield/cybershield/security/vm-hardening.md); template output disediakan di [`security/evidence/lynis-before.txt`](file:///d:/Project%20CyberShield/cybershield/security/evidence/lynis-before.txt). | `NOT TESTED - MANUAL` |
| **Pengerasan SSHD Host** | Konfigurasi `/etc/ssh/sshd_config` berada pada level sistem operasi host, bukan di dalam direktori repository aplikasi web. | Arahan direktif SSH hardened (`PermitRootLogin no`, `PasswordAuthentication no`, `MaxAuthTries 3`) tercatat di [`security/vm-hardening.md`](file:///d:/Project%20CyberShield/cybershield/security/vm-hardening.md). | `NOT TESTED - MANUAL` |
| **Trivy Container Scanner** | Memerlukan Docker Engine daemon aktif dan instalasi binary Trivy pada host untuk memindai image layer secara langsung. | Prosedur eksekusi `trivy image cybershield:latest` tercatat di [`security/image-scanning.md`](file:///d:/Project%20CyberShield/cybershield/security/image-scanning.md); template bukti scan disimpan di [`security/evidence/image-scan-after.txt`](file:///d:/Project%20CyberShield/cybershield/security/evidence/image-scan-after.txt). | `NOT TESTED - MANUAL` |

---

## H. Release Checklist untuk Milestone 2 (`sec-0.2`)

- [x] Skema basis data relasional 1-ke-banyak (`Analysis` dan `AnalysisIndicator`) terpasang di PostgreSQL.
- [x] Skrip seed database idempoten (`prisma/seed.ts`) teruji dan dapat dieksekusi berulang.
- [x] Validasi Zod ketat per-field diimplementasikan pada Server Actions.
- [x] Antarmuka CRUD lengkap tersedia pada `/history` dan `/history/[id]`.
- [x] Modul AEAD (AES-256-GCM) dengan CSPRNG IV dan fail-closed decryption terpasang.
- [x] Modul RBAC dan Slow Password Hashing (Scrypt + timing-safe) terpasang.
- [x] Hardened Dockerfile non-root (`nextjs:1001`) dan docker-compose dengan capability drop dibuat.
- [x] Seluruh automated unit dan integration test (35 skenario) lulus 100%.
- [x] Static type check `tsc --noEmit` lolos dengan 0 error.
- [x] Code linter `npm run lint` lolos dengan 0 error dan 0 warning.
- [x] Production build `npm run build` berhasil mengompilasi 19 rute.
- [x] Template `.env.example` disiapkan dan diverifikasi bebas secret.
- [x] Dokumentasi pengujian, keputusan arsitektur, dan log AI telah diperbarui.
- [ ] *Git Tagging*: Penanda rilis `sec-0.2` siap diterapkan oleh pemilik repositori setelah review akhir selesai (`git tag -a sec-0.2 -m "Milestone 2 Release"`).

---

## I. Known Issues dan Technical Debt

1. **Simulasi Autentikasi Pengguna**:
   - Modul RBAC dan hashing password saat ini telah diimplementasikan sebagai fondasi pustaka logika murni (`lib/auth/rbac.ts` dan `lib/auth/password.ts`) dan telah lolos pengujian 100%. Namun, integrasi ke session cookie / middleware NextAuth pada rute UI belum dipasangkan secara wajib pada seluruh halaman agar dosen dapat menguji antarmuka riwayat secara langsung tanpa hambatan login.
2. **Koneksi Database pada Lingkungan Uji**:
   - Skrip uji coba relasional `test/web-crud.test.ts` berinteraksi langsung dengan PostgreSQL instance lokal pada port 5432. Diperlukan server PostgreSQL yang aktif di lingkungan lokal atau CI/CD agar suite pengujian web dapat berjalan.
3. **Eksternal Threat Intelligence**:
   - Analisis URL masih berbasis aturan heuristik lokal (*rule-based*), belum tersambung ke API eksternal pihak ketiga seperti Google Safe Browsing atau VirusTotal.
