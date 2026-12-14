# Playbook IR-02: Kebocoran Kunci Kriptografi AEAD / Tampering Database — CyberShield

- **ID Playbook**: `PB-02`
- **Pemicu Deteksi**: `RULE-03` (`crypto.aead.integrity_error` — `CryptographicIntegrityError`), temuan True Positive `gitleaks` pada repositori, atau akses tak sah ke file `.env` host.
- **Tingkat Keparahan**: `CRITICAL`

---

## 1. Peran & Tanggung Jawab (Roles)

| Peran | Tanggung Jawab Utama |
| :--- | :--- |
| **Incident Commander (IC)** | Mengaktifkan mode darurat, menyetujui *maintenance window* untuk rotasi kunci, dan memimpin eskalasi. |
| **Security Engineer / Crypto Owner** | Memverifikasi integritas ciphertext AEAD AES-256-GCM, membangkitkan kunci baru CSPRNG 256-bit, dan mengaudit `gitleaks`. |
| **Database / DevOps Engineer** | Mengambil snapshot backup forensik sebelum rotasi, menjalankan `npm run crypto:rotate`, memperbarui secret host, dan me-restart container. |

---

## 2. Alur Penanganan & Decision Points

### Tahap 1 — Deteksi & Verifikasi (Target: ≤ 10 menit)
1. Periksa detail alert `RULE-03`: identifikasi `analysisId` mana yang mengalami `GCM auth tag mismatch` dan cek apakah terjadi pada 1 baris (indikasi tampering DB) atau seluruh baris (indikasi mismatch/rotasi kunci parsial).
2. Periksa log sistem (`/var/log/auth.log`), daftar sesi SSH aktif, dan hasil `gitleaks git`.

### Tahap 2 — Penahanan (*Containment*, Target: ≤ 20 menit)
1. **Bekukan Mutasi Sementara**: Hentikan sementara container `cybershield-app` atau alihkan `cybershield-proxy` ke halaman maintenance `503` agar tidak ada ciphertext baru tertulis dengan kunci yang diduga bocor.
2. **Ambil Snapshot Forensik & Backup Pra-Rotasi**:
   ```bash
   docker exec -t cybershield-db pg_dump -U "$POSTGRES_USER" -F c -Z 6 "$POSTGRES_DB" > /var/backups/cybershield/pre-change/forensic-$(date -u +%Y%m%dT%H%M%SZ).dump
   ```
3. **Decision Point 1 — Apakah Terjadi Manipulasi Data (Tampering) di PostgreSQL?**
   - *Jika YA (tag autentikasi GCM rusak atau HMAC tidak cocok)*: pulihkan baris/database dari backup bersih terakhir yang lolos checksum SHA-256 sebelum melanjutkan rotasi kunci (rujuk [`pb-03-database-ransomware-outage.md`](pb-03-database-ransomware-outage.md)).
   - *Jika TIDAK (hanya kebocoran kunci, data masih utuh)*: langsung lanjut ke Tahap 3 (Rotasi Kunci).

### Tahap 3 — Eradikasi & Pemulihan (*Recovery*)
1. Jalankan rotasi kunci AEAD menggunakan [`prisma/rotate-key.ts`](../../prisma/rotate-key.ts) (`npm run crypto:rotate`) untuk mendekripsi ulang seluruh `Analysis.encryptedNotes` di memori dan mengenkripsinya dengan kunci CSPRNG 256-bit baru + IV acak 96-bit baru.
2. Perbarui `AEAD_ENCRYPTION_KEY_HEX` pada penyimpanan secret host (dan rotasi `POSTGRES_PASSWORD` serta `SESSION_SECRET` jika akses host terkompromi).
3. **Decision Point 2 — Apakah Kunci Lama Sempat Masuk Riwayat Git?**
   - *Jika YA*: bersihkan riwayat Git (`git filter-repo`), *force-push* terkoordinasi, dan jalankan ulang `gitleaks git` hingga 0 temuan True Positive.
   - *Jika TIDAK*: lanjutkan restart layanan.
4. Nyalakan kembali `cybershield-app` & `cybershield-proxy`, verifikasi `/api/health` (`200`), dan lakukan uji dekripsi baca-saja terhadap seluruh catatan aktif.

### Tahap 4 — Pasca-Insiden
- Evaluasi rekomendasi hardening `prisma/rotate-key.ts` (pembungkusan `prisma.$transaction` & snapshot otomatis) serta pembaruan audit keamanan.
