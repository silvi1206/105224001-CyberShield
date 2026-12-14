# Perbandingan Hasil Uji Sebelum & Sesudah terhadap Risiko Prioritas — CyberShield (`sec-0.3`)

Dokumen ini memenuhi kriteria evaluasi **Tugas 3 Bagian A — Poin 3 (Keamanan Komputasi dan Siber)** dengan membandingkan kondisi **sebelum (*baseline* v0.1/v0.2)** dan **sesudah pengerasan (*hardened* `sec-0.3`)** terhadap seluruh risiko prioritas pada [`security/risk-register.md`](risk-register.md) serta risiko jaringan, data, dan operasional yang diuji pada Milestone 3.

---

## 1. Perbandingan Risiko Prioritas Sebelum vs Sesudah Pengujian

Skor risiko memakai skala [`security/risk-register.md`](risk-register.md) (`Risk Score = Likelihood × Impact`, skala 1–25).

| ID Risiko | Ancaman | Kondisi Sebelum (v0.1 / v0.2) | Skor Awal (L×I) | Kontrol & Hasil Uji Sesudah (`sec-0.3`) | Skor Akhir (L×I) | Status Perubahan |
| :--- | :--- | :--- | :---: | :--- | :---: | :---: |
| **`R01` (`T10`)** | Manipulasi hasil analisis URL | Analisis hanya berjalan di browser tanpa verifikasi server maupun tanda tangan digital. | **20** (`4×5`) | Engine analisis berjalan server-side, dilengkapi HMAC-SHA-256 + tanda tangan digital publik **Ed25519** (`POST /api/v1/analyses/sign` & `/verify`). Uji `SIG-01..SIG-10` membuktikan modifikasi 1 digit `riskScore` langsung ditolak *fail-closed*. | **4** (`1×4`) | **Turun Signifikan (-80%)** |
| **`R02` (`T09`)** | Penyalahgunaan fungsi client-side & bypass akses | Logika bisnis dan validasi di browser; belum ada proteksi server-side menyeluruh. | **16** (`4×4`) | Seluruh operasi privat ditegakkan server-side melalui Server Actions & `/api/analysis/**` dengan validasi sesi PostgreSQL, RBAC 3 peran, dan CSRF `APP_ORIGIN`. Uji `SEC-01..SEC-08` lulus 100%. | **4** (`1×4`) | **Turun Signifikan (-75%)** |
| **`R03` (`T03`)** | Manipulasi aturan deteksi & catatan analis di DB | Tidak ada autentikasi integritas pada data sensitif & catatan di DB. | **15** (`3×5`) | Kolom `encryptedNotes` dilindungi **AES-256-GCM (AEAD)** ber-AAD per UUID baris (`enc:v1:...`); manipulasi 1 bit langsung memicu `CryptographicIntegrityError` dan alert `CRITICAL` (`RULE-03`). | **4** (`1×4`) | **Turun Signifikan (-73%)** |
| **`R04` (`T01`)** | Manipulasi input URL / injection API | Validasi input masih terbatas di sisi client. | **12** (`4×3`) | Validasi ketat Zod di semua Route Handler & Server Actions + parameterized query Prisma ORM; respons galat terstandar RFC 9457 Problem Details (`tests/api/analyses.test.ts` & `analyses-id.test.ts` lulus 100%). | **3** (`1×3`) | **Turun Signifikan (-75%)** |
| **`R05` (`T05`)** | Pengungkapan hasil analisis privat (IDOR & data in-transit) | Tidak ada isolasi pemilik `userId`; trafik HTTP polos & port internal rentan terekspos. | **12** (`3×4`) | Isolasi kepemilikan `userId` (`SEC-04`, `SEC-05`), enkripsi AEAD at-rest, serta **TLS 1.2/1.3 + HSTS** di reverse proxy Nginx (`security/tls-check.txt`: TLS 1.0/1.1 ditolak, TLS 1.2/1.3 diterima). | **3** (`1×3`) | **Turun Signifikan (-75%)** |
| **`NET-01`** | Eksposur port aplikasi (`3000`) & PostgreSQL (`5432`) | [`scan-before.txt`](scan-before.txt): port `3000` terpublikasi di `0.0.0.0:3000`, tanpa reverse proxy TLS & belum ada segmentasi 2 jaringan Compose. | **16** (`4×4`) | [`docker-compose.yml`](../docker-compose.yml) & [`scan-after.txt`](scan-after.txt): hanya `proxy` Nginx pada `80/443`; `app`, `migrator`, dan `db` di `internal-net` (`internal: true`) tanpa port publik + kebijakan UFW `default deny incoming` ([`firewall-rules.md`](firewall-rules.md)). | **4** (`1×4`) | **Turun Signifikan (-75%)** |
| **`DATA-01`** | Kebocoran rahasia di Git & kehilangan data DB | Tidak ada pemindaian otomatis riwayat Git; belum ada uji restore terukur. | **15** (`3×5`) | Pemindaian **Gitleaks 8.30.1** ([`gitleaks.json`](gitleaks.json)) mencatat `0` kebocoran kredensial nyata pada seluruh riwayat commit (hanya 1 FP contoh dummy lama di `README.md:169` yang kini juga telah diganti placeholder). Uji restore PostgreSQL 18 aktual ([`backup-restore.md`](backup-restore.md)): backup `957 ms`, restore `2.949 ms`, paritas 4 tabel 100%. | **4** (`1×4`) | **Turun Signifikan (-73%)** |
| **`OPS-01` (`T04`)** | Titik buta (*blind spot*) serangan & keterlambatan respons insiden | Tidak ada log keamanan terstruktur, tidak ada aturan deteksi, dan belum ada playbook insiden. | **12** (`3×4`) | Logger JSONL UTC teredaksi ([`lib/logging/security-logger.ts`](../lib/logging/security-logger.ts)), Fluent Bit terpusat, 4 aturan deteksi (`RULE-01..04`) pasca-tuning (**Precision 100%, Recall 100%**), 3 playbook (`pb-01..03`), dokumen [`bcp.md`](bcp.md), dan gladi [`tabletop-report.md`](tabletop-report.md). | **3** (`1×3`) | **Turun Signifikan (-75%)** |

---

## 2. Ringkasan Bukti Uji Sebelum vs Sesudah

| Aspek Uji | Bukti Sebelum (*Baseline*) | Bukti Sesudah (*Hardened* `sec-0.3`) | Referensi Berkas |
| :--- | :--- | :--- | :--- |
| **Segmentasi & Port Jaringan** | `app` dipublikasikan pada `0.0.0.0:3000`; tanpa TLS proxy. | Hanya `proxy` di `80/443`; `app` & `db` hanya di `internal-net` (`internal: true`), `0` port DB/app di host. | [`scan-before.txt`](scan-before.txt), [`scan-after.txt`](scan-after.txt), [`firewall-rules.md`](firewall-rules.md) |
| **Enkripsi In-Transit (TLS)** | HTTP polos tanpa redirect maupun HSTS. | OpenSSL live test: TLS 1.0 & 1.1 **REJECTED**, TLS 1.2 & 1.3 **ACCEPTED**, HTTP→HTTPS `301`, HSTS `max-age=31536000; includeSubDomains; preload`. | [`tls-check.txt`](tls-check.txt), [`deploy/nginx/cybershield.conf`](../deploy/nginx/cybershield.conf) |
| **Secrets & Kebersihan Git** | `.env*` rawan ikut commit; contoh hex 64-karakter di README memicu rule scanner. | `.gitignore` & `.dockerignore` mengecualikan `.env*`; `gitleaks` pada seluruh commit Tugas 3 menghasilkan **0 leaks**; contoh hex README diganti placeholder non-hex. | [`gitleaks.json`](gitleaks.json), [`secrets.md`](secrets.md) |
| **Backup & Pemulihan (RTO/RPO)** | Belum pernah dilakukan uji restore terukur. | Backup `957 ms`, restore ke DB bersih `2.949 ms` (jauh di bawah target RTO DB 2 jam), paritas 4 tabel 100% (`User 44`, `Session 46`, `Analysis 7`, `AnalysisIndicator 16`). | [`backup-restore.md`](backup-restore.md), [`bcp.md`](bcp.md) |
| **Deteksi & Tuning Alert** | Sebelum tuning: `6` alert (`4 TP`, `2 FP`, Precision `66,7%`). | Setelah tuning `RULE-01` & `RULE-02`: `4` alert (`4 TP`, `0 FP`, **Precision `100%`**, **Recall `100%`**). | [`alerts-analysis.md`](alerts-analysis.md), [`detection/alerts-output.json`](detection/alerts-output.json) |
| **Akses, IDOR & Kriptografi** | Belum ada uji otomatis gabungan RBAC + IDOR + Ed25519 di suite `tests/`. | Seluruh uji `tests/security/authz-security.test.ts` (`SEC-01..09`) dan `tests/crypto/signature.test.ts` (`SIG-01..10`) lulus 100% di DB terisolasi `produk_test`. | [`docs/keamanan.md`](../docs/keamanan.md), [`docs/kriptografi/checkpoint-2-main-flow.md`](../docs/kriptografi/checkpoint-2-main-flow.md) |

---

## 3. Risiko yang Masih Tersisa (*Residual Risks*) & Alasannya

Sesuai prinsip manajemen risiko yang jujur, risiko berikut **belum sepenuhnya nol** pada rilis `sec-0.3` dan menjadi fokus tindak lanjut Proyek Akhir:

1. **Kerentanan Image Container `CRITICAL` (Trivy — Risiko Tersisa: `Tinggi`, Skor `9`)**:
   - **Fakta**: Pemindaian Trivy aktual pada [`security/image-scanning.md`](image-scanning.md) mencatat 2 temuan `CRITICAL` pada Next.js `16.3.8` (`GHSA-2464-fhr4-w9xw`, `GHSA-673q-mjm6-r5xr`, fixed di `16.4.1`) dan 2 temuan `CRITICAL` pada `tinypool 1.1.1` di image `migrator`.
   - **Alasan Belum Ditutup di `sec-0.3`**: Upgrade mayor/minor framework Next.js dan rebuild image container memerlukan regresi penuh terhadap Cache Components dan seluruh dependensi Prisma 7 pada VM target.
2. **Verifikasi `nmap` Langsung pada VM Produksi (Risiko Tersisa: `Rendah–Sedang`, Skor `4`)**:
   - **Fakta**: [`scan-after.txt`](scan-after.txt) telah memverifikasi konfigurasi Compose, Nginx, dan `ufw`, namun pemindaian `nmap -sV -Pn` lintas jaringan terhadap IP publik VM `cybershield-server` perlu dieksekusi ulang setelah stack `docker-compose.yml` terbaru di-deploy ke VM.
   - **Alasan**: Pengujian lokal saat ini berjalan pada host pengembangan Windows tanpa akses SSH langsung ke VM kelas.
3. **Atomisitas Skrip Rotasi Kunci AEAD (`prisma/rotate-key.ts` — Risiko Tersisa: `Sedang`, Skor `6`)**:
   - **Fakta**: Sesuai temuan [`docs/milestone-2/AEAD-ROTATION-FINAL-AUDIT.md`](../docs/milestone-2/AEAD-ROTATION-FINAL-AUDIT.md), pembaruan baris saat rotasi kunci AEAD masih berjalan dalam loop sekuensial tanpa pembungkus `prisma.$transaction()`.
   - **Alasan**: Dijadwalkan bersama migrasi format ciphertext multi-key `enc:v2:<kid>:...` dan snapshot backup pra-rotasi otomatis di Proyek Akhir.
4. **Rate Limiting di Layer Reverse Proxy & Sertifikat CA Publik (Risiko Tersisa: `Sedang`, Skor `6`)**:
   - **Fakta**: `deploy/nginx/cybershield.conf` saat ini menyiapkan TLS 1.2/1.3 + HSTS (uji lokal memakai sertifikat self-signed OpenSSL), sementara `limit_req_zone` Nginx dan sertifikat Let's Encrypt memerlukan domain publik aktif pada deployment akhir.
   - **Alasan**: Belum ada domain DNS publik terikat ke VM pada tahap Milestone 3.
5. **Jejak Historis Dummy Hex pada Commit Lama `README.md` (Risiko Tersisa: `Sangat Rendah`, Skor `2`)**:
   - **Fakta**: Commit Milestone 2 sempat mencantumkan contoh hex dummy (`01234567...`) di dokumentasi `README.md` (tercatat sebagai 1 False Positive pada [`gitleaks.json`](gitleaks.json)).
   - **Alasan**: Nilai tersebut bukan kunci asli (hanya pola contoh berurutan) dan telah diganti placeholder non-hex pada commit `v0.3` tanpa perlu menulis ulang riwayat Git publik (*force-push*).
