# Playbook IR-01: Kompromi Kredensial, Brute-Force, dan Probing IDOR — CyberShield

- **ID Playbook**: `PB-01`
- **Pemicu Deteksi**: `RULE-01` (Brute-Force Login), `RULE-02` (Probing IDOR berulang), `RULE-04` (CSRF berulang), atau laporan pengguna akun dibajak.
- **Tingkat Keparahan**: `HIGH`

---

## 1. Peran & Tanggung Jawab (Roles)

| Peran | Tanggung Jawab Utama |
| :--- | :--- |
| **Incident Commander (IC)** | Memimpin koordinasi insiden, mengambil keputusan di setiap *decision point*, dan menyetujui komunikasi ke pengguna. |
| **Security Analyst (SOC)** | Menganalisis log JSON terpusat (`central-security-events.jsonl`), memverifikasi TP/FP, dan menentukan cakupan akun/IP terdampak. |
| **Backend / Infrastructure Engineer** | Mengeksekusi pencabutan sesi di PostgreSQL, pemblokiran IP di UFW/Nginx, dan rotasi `SESSION_SECRET` bila diperlukan. |
| **Communications Lead** | Menginformasikan pengguna terdampak untuk penggantian kata sandi serta mendokumentasikan kronologi insiden. |

---

## 2. Alur Penanganan & Decision Points

### Tahap 1 — Deteksi & Triage (Target: ≤ 15 menit)
1. Validasi alert `ALR-*` dari log terpusat (periksa `source_ip`, `actor_id`, `targetEmail`, dan `timestamp` UTC).
2. **Decision Point 1 — Apakah True Positive?**
   - *Jika False Positive* (mis. IP NAT bersama pada `RULE-01` atau QA terjadwal): tutup alert sebagai FP dan catat usulan tuning aturan.
   - *Jika True Positive*: naikkan status menjadi Insiden Aktif dan lanjut ke Tahap 2.

### Tahap 2 — Penahanan (*Containment*, Target: ≤ 30 menit)
1. **Blokir Sumber Serangan**:
   ```bash
   sudo ufw insert 1 deny from <ATTACKER_IP> to any comment 'IR-01 containment'
   ```
2. **Cabut Sesi Akun Terdampak**:
   - Gunakan Server Action admin `revokeUserSessionsAction(targetUserId)` atau eksekusi langsung di PostgreSQL:
     ```sql
     UPDATE "Session" SET "revokedAt" = NOW()
     WHERE "userId" = '<TARGET_USER_UUID>' AND "revokedAt" IS NULL;
     ```
3. **Decision Point 2 — Apakah Akun `admin` Terindikasi Berhasil Ditembus?**
   - *Jika YA*: segera cabut **seluruh sesi aktif** sistem, rotasi `SESSION_SECRET`, dan periksa log mutasi tabel `Analysis` & `AnalysisIndicator` sejak waktu kompromi.
   - *Jika TIDAK (gagal login / hanya probing user biasa)*: pertahankan isolasi IP dan akun pelaku saja.

### Tahap 3 — Eradikasi & Pemulihan (*Recovery*)
1. Paksa reset kata sandi (hash ulang dengan Scrypt CSPRNG salt baru) untuk akun yang terindikasi bocor.
2. Pastikan tidak ada record `Analysis` atau `AnalysisIndicator` milik korban yang diubah/dihapus tanpa izin (bandingkan tanda tangan `hmac` dan `sha256`).
3. Cabut aturan pembatasan sementara hanya jika lalu lintas telah normal dan *rate limiting* aktif.

### Tahap 4 — Pasca-Insiden (*Lessons Learned*)
- Perbarui aturan deteksi (`RULE-01`/`RULE-02`) dan catat akar masalah pada laporan pasca-insiden dalam 48 jam.
