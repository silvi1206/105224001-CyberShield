# Laporan Gladi Tabletop (Tabletop Exercise Report) — CyberShield

Dokumen ini merupakan artefak **Checkpoint 4 Tugas 3 (Gladi Tabletop)** yang mendokumentasikan pelaksanaan simulasi respons insiden berdasarkan playbook pada [`security/playbooks/`](playbooks/) dan target pemulihan pada [`security/bcp.md`](bcp.md).

---

## 1. Informasi Pelaksanaan Gladi

- **Produk Target**: CyberShield (URL Security Analyzer — Next.js 16, Prisma 7, PostgreSQL 18, Docker Compose + Nginx TLS)
- **Skenario Gladi**: *Kombinasi Serangan Brute-Force Akun Admin (`RULE-01`), Probing IDOR (`RULE-02`), dan Indikasi Tampering Ciphertext AEAD (`RULE-03`)*
- **Playbook yang Diuji**: [`pb-01-credential-compromise.md`](playbooks/pb-01-credential-compromise.md) dan [`pb-02-aead-key-leak.md`](playbooks/pb-02-aead-key-leak.md)
- **Tanggal Pelaksanaan**: `14 Desember 2026` *(sesuaikan kembali bila terdapat sesi gladi tambahan di kelas)*
- **Peserta & Peran Gladi**:
  - **Incident Commander (IC)**: Silviana M Ginting (105224001)
  - **Security Analyst (SOC)**: [ISI: Nama anggota kelompok / rekan gladi di kelas]
  - **Backend / DevOps Engineer**: [ISI: Nama anggota kelompok / rekan gladi di kelas]
  - **Fasilitator / Pencatat**: [ISI: Nama anggota kelompok / rekan gladi di kelas]

---

## 2. Kronologi Skenario & Keputusan di Setiap Decision Point

| Waktu Simulasi (WIB) | Inject / Kejadian yang Muncul | Analisis Tim | Keputusan yang Diambil (*Decision Point*) | Playbook / Aksi |
| :--- | :--- | :--- | :--- | :--- |
| **`T+00 menit`** | Alert `ALR-001` (`RULE-01`, `HIGH`): 7 percobaan login gagal ke `admin@cybershield.local` dari IP `203.0.113.45` dalam 18 detik, bersamaan dengan `ALR-002` dari IP NAT kampus `192.0.2.10`. | SOC memeriksa `central-security-events.jsonl`: `ALR-001` menyasar 1 akun admin secara cepat (**TP**), sedangkan `ALR-002` berasal dari 5 akun berbeda masing-masing 1x salah ketik (**FP**). | **DP-1 (PB-01)**: Eskalasi `ALR-001` sebagai insiden aktif; tutup `ALR-002` sebagai FP dengan catatan tuning aturan. | Blokir IP `203.0.113.45` via `ufw insert 1 deny from 203.0.113.45`. |
| **`T+12 menit`** | Alert `ALR-003` (`RULE-02`, `HIGH`): Akun `usr-attacker-01` (`198.51.100.22`) mencoba mengakses 4 UUID `Analysis` milik pengguna lain dan ditolak `403`. | SOC mengonfirmasi bukan aktivitas QA bot (`usr-qa-bot`), melainkan pola enumerasi IDOR lintas pemilik (`reason: cross_owner_idor`). | **DP-2 (PB-01)**: Cabut segera seluruh sesi aktif `usr-attacker-01` dan blokir IP `198.51.100.22`; tidak perlu mencabut sesi seluruh pengguna lain karena akun `admin` belum tertembus. | Jalankan `revokeUserSessionsAction("usr-attacker-01")` dan verifikasi `Session.revokedAt` terisi. |
| **`T+25 menit`** | Alert `ALR-005` (`RULE-03`, `CRITICAL`): `CryptographicIntegrityError: GCM auth tag mismatch` muncul pada `analysis:6a1dae0c-...:encryptedNotes`. | SOC & Engineer mengecek apakah error terjadi pada semua baris (mismatch kunci) atau hanya 1 baris. Hasil pemeriksaan menunjukkan hanya 1 baris rusak/dimodifikasi, sementara `gitleaks` tidak menemukan kebocoran kunci di Git. | **DP-3 (PB-02)**: Aktifkan mode maintenance sementara di `cybershield-proxy`, ambil backup forensik `pg_dump`, dan putuskan **memulihkan data dari backup harian terverifikasi** (`PB-03`) sebelum melakukan rotasi kunci AEAD preventif. | Hentikan mutasi `app`, verifikasi checksum SHA-256 backup terakhir, dan siapkan `pg_restore`. |
| **`T+45 menit`** | Engineer menguji restore ke DB bersih dan menjalankan `npm run crypto:rotate` dengan kunci AEAD 256-bit CSPRNG baru. | Paritas 4 tabel terkonfirmasi 100% cocok (durasi restore < 3 detik); seluruh `encryptedNotes` berhasil didekripsi ulang dengan kunci baru tanpa error. | **DP-4 (PB-02 / BCP)**: Layanan dinyatakan aman untuk dibuka kembali; total downtime aktual **`50 menit`**, memenuhi target **RTO ≤ 2 jam** pada `bcp.md`. | Restart `cybershield-app` & `cybershield-proxy`, verifikasi `GET /api/health` (`200`), dan informasikan penutupan insiden. |

---

## 3. Evaluasi Hasil Gladi & Temuan Perbaikan (*Action Items*)

Selama simulasi gladi tabletop, tim mengidentifikasi 4 celah operasional yang perlu diperbaiki sebelum implementasi produksi penuh:

| No | Temuan / Celah yang Muncul | Dampak | Rencana Perbaikan Konkret | Target Penyelesaian |
| :-: | :--- | :--- | :--- | :--- |
| 1 | **`RULE-01` masih memicu False Positive pada IP NAT bersama** (`ALR-002`). | Menambah kebisingan alert (*alert fatigue*) saat jam sibuk kampus/kantor. | Ubah agregasi `RULE-01` agar mengelompokkan berdasarkan `(source_ip, targetEmail)` dan pisahkan aturan *password spraying*. | Sebelum pengumpulan akhir Pekan 13 |
| 2 | **Skrip `prisma/rotate-key.ts` belum membungkus mutasi DB dalam `prisma.$transaction()`**. | Risiko kondisi *partial mixed-key* bila terjadi crash koneksi saat rotasi darurat. | Bungkus update batch dalam `prisma.$transaction` dan tambahkan pembuatan snapshot pra-rotasi otomatis. | Iterasi hardening berikutnya |
| 3 | **Belum ada mekanisme *automated IP block* pada reverse proxy untuk serangan CSRF/IDOR**. | Penahanan awal pada `PB-01` masih memerlukan intervensi manual operator menjalankan `ufw deny`. | Tambahkan *rate limiting* `limit_req_zone` pada `deploy/nginx/cybershield.conf` serta jail `fail2ban` untuk log JSON Nginx/app. | Iterasi hardening berikutnya |
| 4 | **Ketergantungan manual pada pencatatan waktu gladi & pembagian peran kelompok**. | Memerlukan kejelasan delegasi pengganti jika Incident Commander tidak tersedia. | Tetapkan cadangan (*backup IC*) pada daftar kontak `security/bcp.md` dan simpan salinan offline playbook. | Sesi kelas Pekan 13 |

---

## 4. Kesimpulan Gladi

Gladi tabletop membuktikan bahwa:
1. Seluruh alur deteksi (`RULE-01` s.d. `RULE-03`) terhubung langsung ke prosedur penahanan dan pemulihan di `security/playbooks/`.
2. Target **RTO (≤ 2 jam)** pada [`security/bcp.md`](bcp.md) realistis dan dapat dipenuhi (simulasi pemulihan tuntas dalam ~50 menit termasuk investigasi & rotasi kunci, didukung uji `pg_restore` aktual 2,95 detik).
3. Seluruh perbaikan yang muncul telah didokumentasikan sebagai *action items* terukur.
