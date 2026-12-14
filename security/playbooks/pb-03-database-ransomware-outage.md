# Playbook IR-03: Gangguan Berat, Korupsi, atau Ransomware Basis Data PostgreSQL — CyberShield

- **ID Playbook**: `PB-03`
- **Pemicu Deteksi**: Healthcheck `cybershield-db` gagal (`unhealthy`), error koneksi/korupsi PostgreSQL berulang, atau penghapusan/enkripsi paksa volume `pgdata`.
- **Tingkat Keparahan**: `CRITICAL`
- **Target Pemulihan**: Rujuk [`security/bcp.md`](../bcp.md) (RTO Database & Layanan Penuh ≤ 2 jam, RPO ≤ 24 jam).

---

## 1. Peran & Tanggung Jawab (Roles)

| Peran | Tanggung Jawab Utama |
| :--- | :--- |
| **Incident Commander (IC)** | Mengaktifkan rencana kontinuitas bisnis (BCP), memutuskan pemulihan ke host cadangan/volume bersih, dan memantau batas waktu RTO. |
| **Database / DevOps Engineer** | Mengisolasi volume `pgdata` bermasalah, mengunduh arsip backup terverifikasi, memvalidasi checksum SHA-256, dan mengeksekusi `pg_restore`. |
| **QA / Application Owner** | Memverifikasi fungsi aplikasi (`/api/health`, `/history`, `/analyze`, login, dan dekripsi AEAD) sebelum layanan dibuka kembali. |

---

## 2. Alur Penanganan & Decision Points

### Tahap 1 — Deteksi & Penilaian Dampak (Target: ≤ 15 menit)
1. Periksa status layanan (`docker compose ps`) dan log container (`docker compose logs --tail=100 db app`).
2. **Decision Point 1 — Apakah Ini Gangguan Sementara (OOM/Crash) atau Korupsi/Serangan Ransomware?**
   - *Jika crash sementara tanpa kerusakan data*: restart terkendali `docker compose restart db`, verifikasi `pg_isready`, dan pantau penggunaan memori (limit 512M).
   - *Jika korupsi volume `pgdata` atau indikasi ransomware*: lanjut segera ke Tahap 2 (Penahanan & Pemulihan dari Backup).

### Tahap 2 — Penahanan (*Containment*, Target: ≤ 30 menit)
1. Hentikan container `app` dan `db` (`docker compose stop app db`) untuk mencegah kerusakan lanjutan atau penyebaran enkripsi ransomware.
2. Putuskan akses SSH non-darurat via UFW dan simpan salinan *read-only* volume/log untuk investigasi forensik.

### Tahap 3 — Pemulihan (*Recovery*, Target: ≤ 90 menit)
1. **Validasi Arsip Backup Terakhir**:
   - Ambil dump terbaru dari lokasi offsite terenkripsi, dekripsi dengan kunci backup vault, dan verifikasi integritas:
     ```bash
     sha256sum -c cybershield-<timestamp>.dump.sha256
     ```
2. **Decision Point 2 — Apakah Host VM Lama Masih Dapat Dipercaya?**
   - *Jika TIDAK (host terkompromi ransomware)*: siapkan host VM Ubuntu bersih baru dengan konfigurasi hardening UFW/SSH/Docker Compose dari repositori Git.
   - *Jika YA (hanya kerusakan storage/kesalahan operasional)*: buat volume `pgdata` baru yang bersih pada host yang sama.
3. **Eksekusi Restore PostgreSQL**:
   ```bash
   docker compose up -d db
   docker exec -i cybershield-db pg_restore -U "$POSTGRES_USER" --no-owner --no-privileges -d "$POSTGRES_DB" < cybershield-latest.dump
   ```
4. Pastikan variabel `AEAD_ENCRYPTION_KEY_HEX` dari brankas rahasia terpisah cocok dengan backup yang dipulihkan, jalankan `migrator` dan `app`, lalu verifikasi:
   - Jumlah baris 4 tabel (`User`, `Session`, `Analysis`, `AnalysisIndicator`).
   - Endpoint `GET /api/health` (`200`), `GET /api/v1/analyses` (`200`), dan dekripsi `encryptedNotes`.

### Tahap 4 — Pasca-Insiden
- Catat total *actual downtime* terhadap target RTO (2 jam) dan potensi kehilangan data terhadap target RPO (24 jam), lalu perbarui skrip backup dan playbook.
