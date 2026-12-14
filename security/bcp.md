# Business Continuity Plan (BCP) — CyberShield

Dokumen ini merupakan artefak **Checkpoint 4 Tugas 3 (Gladi Tabletop)** yang menetapkan analisis dampak bisnis, target **RTO (Recovery Time Objective)** dan **RPO (Recovery Point Objective)** yang realistis untuk **CyberShield**, serta strategi keberlangsungan layanan saat terjadi gangguan berat.

---

## 1. Profil Produk & Business Impact Analysis (BIA)

**CyberShield** adalah aplikasi web analisis keamanan URL (*URL Security Analyzer*) berbasis Next.js 16 + Prisma 7 + PostgreSQL 18 dengan fitur autentikasi/RBAC, penyimpanan riwayat analisis, indikator keamanan, enkripsi catatan AEAD AES-256-GCM, serta integrasi cuaca eksternal (Open-Meteo).

| Komponen / Fungsi Bisnis | Prioritas | Dampak Jika Tidak Tersedia | Ketergantungan Teknis |
| :--- | :---: | :--- | :--- |
| **Tier 1 — Pemeriksaan URL & Antarmuka Web Utama** (`/`, `/analyze`, `/api/health`) | **Tinggi** | Pengguna tidak dapat memeriksa tautan phishing mencurigakan secara real-time. | `cybershield-proxy` (Nginx TLS), `cybershield-app` (Next.js) |
| **Tier 1 — Autentikasi, RBAC, & Penyimpanan Riwayat Analisis** (`/login`, `/history`, `/api/v1/analyses`, `/api/analysis`) | **Tinggi** | Pengguna/admin tidak dapat login, menyimpan analisis baru, atau meninjau catatan terenkripsi AEAD. | `cybershield-app`, `cybershield-db` (PostgreSQL 18), `AEAD_ENCRYPTION_KEY_HEX`, `SESSION_SECRET` |
| **Tier 2 — Layanan Cuaca Kampus** (`/api/v1/cuaca`, `KartuCuaca`) | **Rendah** | Informasi suhu kampus tidak tampil; **fungsi utama CyberShield tetap berjalan normal** berkat *partial degradation* (`<Suspense>` + fallback status amber). | API eksternal Open-Meteo (bukan dependensi kritis) |

---

## 2. Target RTO dan RPO CyberShield

Target berikut ditetapkan secara realistis sesuai skala arsitektur single-VM Docker Compose + backup harian terenkripsi:

| Layanan / Komponen | Target **RTO** *(Maks. Downtime)* | Target **RPO** *(Maks. Kehilangan Data)* | Justifikasi & Keterkaitan Bukti |
| :--- | :---: | :---: | :--- |
| **Aplikasi Web & Proxy (`app` + `proxy`)** | **1 jam** | **0 (stateless)** | Kode dan konfigurasi seluruhnya berada di Git; rebuild/redeploy container dari image/Compose membutuhkan < 15 menit. |
| **Basis Data PostgreSQL (`cybershield-db`) & Pemulihan Penuh** | **2 jam** | **24 jam** *(backup harian penuh `02:00 WIB`; dapat diperkecil menjadi **1 jam** jika WAL archiving aktif)* | Uji restore aktual pada [`security/backup-restore.md`](backup-restore.md) hanya memakan **`2,95 detik`** untuk `pg_restore` 4 tabel; sisa waktu ~119 menit dialokasikan untuk deteksi, penyediaan VM bersih bila perlu, pengunduhan dump offsite, dan verifikasi pasca-pulih. |
| **Layanan Eksternal Open-Meteo (`KartuCuaca`)** | **Tidak memblokir** *(degradasi anggun < 3 detik)* | **N/A (non-persisten)** | `AbortSignal.timeout(3000)` memastikan gangguan Open-Meteo tidak menurunkan ketersediaan katalog maupun analisis URL. |

---

## 3. Strategi Keberlangsungan & Degradasi Layanan

1. **Degradasi Sebagian (*Graceful Degradation*)**:
   - Jika layanan eksternal Open-Meteo gagal, `/history` tetap disajikan dari Cache Components (`cacheLife("hours")`) sementara `KartuCuaca` menampilkan peringatan non-blocking.
   - Jika basis data sedang dalam pemulihan, analisis URL rule-based lokal pada halaman `/analyze` masih dapat melakukan inspeksi heuristik sebelum penyimpanan diaktifkan kembali.
2. **Ketersediaan Kunci Pemulihan**:
   - Arsip konfigurasi infrastruktur disimpan di GitHub (`https://github.com/silvi1206/105224001-CyberShield.git`).
   - File dump backup terenkripsi disimpan terpisah dari host produksi (`offsite`), sedangkan salinan `AEAD_ENCRYPTION_KEY_HEX`, `SESSION_SECRET`, dan kredensial DB disimpan di brankas rahasia terpisah agar tidak terjadi *single point of failure*.
3. **Daftar Kontak & Jalur Eskalasi**:
   - **Incident Commander**: Pemilik Proyek / Administrator Sistem (`SILVIANA M GINTING`)
   - **Tim Teknis / Respons Insiden**: Anggota kelompok praktikum / administrator VM `cybershield-server`
   - **Jalur Komunikasi**: Status pemeliharaan ditampilkan via halaman `503` pada `cybershield-proxy` dan notifikasi saluran tim internal.

---

## 4. Jadwal Pemeliharaan & Pengujian BCP

- **Uji Restore Terukur**: Minimal 1 kali per bulan menggunakan [`scripts/security/backup-restore-test.mjs`](../scripts/security/backup-restore-test.mjs).
- **Gladi Tabletop (*Tabletop Exercise*)**: Minimal 1 kali per semester / setiap perubahan arsitektur besar (hasil dicatat pada [`security/tabletop-report.md`](tabletop-report.md)).
- **Review BCP & Playbook**: Diperbarui setiap ada perubahan skema database, penambahan layanan pihak ketiga, atau insiden nyata.
