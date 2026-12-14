# Strategi Backup, Retensi, dan Uji Pemulihan (Restore) — CyberShield

Dokumen ini merupakan artefak **Checkpoint 2 Tugas 3** yang menetapkan jadwal backup PostgreSQL, lokasi penyimpanan salinan, skrip otomasi, serta catatan **uji restore aktual dengan pengukuran waktu nyata**.

---

## 1. Strategi & Jadwal Backup (Prinsip 3-2-1)

| Jenis Backup | Frekuensi & Jadwal (WIB) | Format & Perintah | Lokasi Salinan | Masa Retensi |
| :--- | :--- | :--- | :--- | :--- |
| **Backup Harian Penuh (Logical Dump)** | Setiap hari pukul `02:00 WIB` (`cron` / systemd timer) | `pg_dump -F c -Z 6` (format custom terkompresi) + checksum SHA-256 + enkripsi GPG/AES-256 sebelum transfer | 1) Volume lokal host `/var/backups/cybershield/daily/` (`chmod 700`)<br>2) Salinan offsite terenkripsi (object storage / server cadangan terpisah) | 14 hari (harian) |
| **Backup Mingguan** | Setiap Minggu pukul `03:00 WIB` | Salinan konsisten dari dump penuh mingguan + arsip konfigurasi non-secret (`docker-compose.yml`, `deploy/nginx/`, `prisma/migrations/`) | Offsite terenkripsi terpisah dari host VM `cybershield-server` | 4 minggu |
| **Backup Bulanan (Arsip)** | Tanggal 1 setiap bulan pukul `04:00 WIB` | Dump terenkripsi + verifikasi restore bulanan | Penyimpanan arsip terpisah (*immutable bucket* / offline encrypted backup) | 6 bulan |
| **Backup Pra-Mutasi / Pra-Rotasi** | Ad-hoc sebelum `prisma migrate deploy` atau `npm run crypto:rotate` | `pg_dump -F c -Z 6` sebelum perubahan skema atau rotasi kunci AEAD | `/var/backups/cybershield/pre-change/` | 30 hari |

> **Catatan Kriptografi Backup**: Karena kolom `Analysis.encryptedNotes` terenkripsi menggunakan `AEAD_ENCRYPTION_KEY_HEX`, salinan backup kunci enkripsi **wajib disimpan di brankas rahasia (secret vault) terpisah dari lokasi file dump database**. Tanpa kunci AEAD, dump database tidak dapat didekripsi oleh pihak yang mencuri file backup; sebaliknya, tanpa salinan kunci di vault terpisah, catatan terenkripsi tidak dapat dipulihkan.

---

## 2. Contoh Konfigurasi Cron & Skrip Operasional

Skrip verifikasi backup & restore otomatis tersedia di [`scripts/security/backup-restore-test.mjs`](../scripts/security/backup-restore-test.mjs).

Contoh jadwal `cron` pada host VM Linux (`cybershield-server`):
```cron
# Backup harian PostgreSQL pukul 02:00 WIB (19:00 UTC)
0 19 * * * /usr/local/bin/cybershield-backup.sh >> /var/log/cybershield-backup.log 2>&1
```

Perintah inti backup pada container Docker PostgreSQL (`cybershield-db`):
```bash
TS=$(date -u +"%Y%m%dT%H%M%SZ")
OUT="/var/backups/cybershield/daily/cybershield-${TS}.dump"
docker exec -t cybershield-db pg_dump -U "$POSTGRES_USER" -F c -Z 6 "$POSTGRES_DB" > "$OUT"
sha256sum "$OUT" > "${OUT}.sha256"
```

---

## 3. Catatan Uji Restore Aktual (Timed Restore Drill)

Uji backup dan pemulihan dijalankan secara nyata terhadap instance **PostgreSQL 18** lokal menggunakan [`scripts/security/backup-restore-test.mjs`](../scripts/security/backup-restore-test.mjs) menuju basis data uji terisolasi **`cybershield_restore_test`** (tanpa mengubah satu baris pun pada basis data aktif `cybershield`, lalu membersihkan DB sementara setelah verifikasi).

### A. Ringkasan Waktu & Integritas

| Parameter Pengujian | Hasil Aktual Terukur |
| :--- | :--- |
| **Waktu Mulai Uji (UTC / WIB)** | `2026-12-14T15:12:56.301Z` (`22:12:56 WIB`) |
| **Waktu Selesai Uji (UTC / WIB)** | `2026-12-14T15:13:01.039Z` (`22:13:01 WIB`) |
| **Basis Data Sumber** | `cybershield` (PostgreSQL 18) |
| **Basis Data Target Restore** | `cybershield_restore_test` (dibuat bersih via `createdb`, dihapus via `dropdb` pasca-uji) |
| **Ukuran File Backup (`pg_dump -F c -Z 6`)** | `28.777 bytes` (~28,1 KiB) |
| **Checksum SHA-256 Backup** | `bbeae76c407bfa53edaac69b53dd2aee9884cf1771a6d0ed8c6a44c9aa71ab72` |
| **Durasi Backup (`pg_dump`)** | **`957 ms` (~0,96 detik)** |
| **Durasi Restore (`createdb` + `pg_restore`)** | **`2.949 ms` (~2,95 detik)** |
| **Status Paritas Data** | **PASS (100% cocok pada seluruh 4 tabel)** |

### B. Verifikasi Paritas Jumlah Baris (Sumber vs Hasil Restore)

| Nama Tabel | Baris di `cybershield` (Sumber) | Baris di `cybershield_restore_test` (Hasil Restore) | Status |
| :--- | :---: | :---: | :---: |
| `"User"` | `44` | `44` | **MATCH** |
| `"Session"` | `46` | `46` | **MATCH** |
| `"Analysis"` | `7` | `7` | **MATCH** |
| `"AnalysisIndicator"` | `16` | `16` | **MATCH** |

### C. Evaluasi Terhadap Target RTO/RPO
- Waktu pemulihan basis data terukur **`2,95 detik`**, jauh di bawah target **RTO 2 jam** yang ditetapkan pada [`security/bcp.md`](bcp.md) (memberikan ruang memadai untuk diagnosa insiden, penyediaan host baru, unduh arsip offsite, dekripsi backup, dan verifikasi pasca-pulih).
- Basis data produksi/pengembangan `cybershield` terverifikasi tidak terpengaruh sedikit pun selama simulasi.
