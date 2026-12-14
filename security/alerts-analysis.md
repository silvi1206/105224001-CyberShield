# Analisis Peringatan (Alerts Analysis) & Arsitektur Logging — CyberShield

Dokumen ini merupakan artefak **Checkpoint 3 Tugas 3 (Security Logging dan Aturan Deteksi)** yang mendokumentasikan pengumpulan log terpusat dengan waktu tersinkron, hasil evaluasi 4 aturan deteksi pada [`security/detection/`](detection/), serta pemilahan **True Positive (TP)** dan **False Positive (FP)**.

---

## 1. Pengumpulan Log Terpusat & Sinkronisasi Waktu

1. **Format Log Aplikasi Terstruktur**:
   - Modul [`lib/logging/security-logger.ts`](../lib/logging/security-logger.ts) mencatat event keamanan (`auth.login.failed`, `auth.login.success`, `security.csrf.rejected`, `authz.access.denied`, `crypto.aead.integrity_error`, dll.) ke `stdout` dalam format **JSON Lines** dengan redaksi otomatis terhadap key sensitif (`password`, `token`, `secret`, `key`, `cookie`, `authorization`).
   - Terintegrasi langsung pada [`app/api/auth/login/route.ts`](../app/api/auth/login/route.ts).
2. **Pengumpulan Terpusat (Log Aplikasi + Proxy + Sistem Host)**:
   - Seluruh container di [`docker-compose.yml`](../docker-compose.yml) memakai `json-file` log driver dengan rotasi (`max-size: 10m`, `max-file: 5`, `tag: "{{.Name}}"`).
   - Reverse proxy [`deploy/nginx/cybershield.conf`](../deploy/nginx/cybershield.conf) menulis access log JSON (`$time_iso8601`, `$ssl_protocol`, `$status`, `$remote_addr`).
   - Konfigurasi kolektor [`deploy/logging/fluent-bit.conf`](../deploy/logging/fluent-bit.conf) menggabungkan log container Docker (`/var/lib/docker/containers/*/*-json.log`), log autentikasi SSH/sudo (`/var/log/auth.log`), dan log firewall (`/var/log/ufw.log`) ke satu berkas terpusat `/var/log/cybershield-central/central-security-events.jsonl`.
3. **Sinkronisasi Waktu**:
   - Seluruh container menetapkan `TZ: UTC` dan seluruh stempel waktu memakai standar **UTC ISO-8601** (`YYYY-MM-DDTHH:mm:ss.sssZ`).
   - Pada host VM `cybershield-server` (Ubuntu 24.04.5 LTS), sinkronisasi waktu NTP dikelola `systemd-timesyncd` (`timedatectl set-ntp true`, diverifikasi dengan `timedatectl status` -> `System clock synchronized: yes`).

---

## 2. Daftar Aturan Deteksi & Eksekusi Simulasi

Aturan deteksi tersimpan di folder [`security/detection/`](detection/):
1. [`rule-01-auth-bruteforce.yml`](detection/rule-01-auth-bruteforce.yml) — `RULE-01`: ≥ 5 `auth.login.failed` dari `source_ip` sama dalam 60 detik (`HIGH`).
2. [`rule-02-idor-access-denied.yml`](detection/rule-02-idor-access-denied.yml) — `RULE-02`: ≥ 3 `authz.access.denied` dari `actor_id`/`source_ip` sama dalam 120 detik (`HIGH`).
3. [`rule-03-aead-integrity-tamper.yml`](detection/rule-03-aead-integrity-tamper.yml) — `RULE-03`: ≥ 1 `crypto.aead.integrity_error` dalam 300 detik (`CRITICAL`).
4. [`rule-04-csrf-origin-violation.yml`](detection/rule-04-csrf-origin-violation.yml) — `RULE-04`: ≥ 2 `security.csrf.rejected` dari `source_ip` sama dalam 300 detik (`MEDIUM`).

Skrip evaluasi ([`engine.mjs`](detection/engine.mjs)) dan skrip simulasi ([`simulate-attacks.mjs`](detection/simulate-attacks.mjs)) dijalankan dengan perintah:

```bash
node security/detection/simulate-attacks.mjs
```

- **Total event simulasi**: `26` event pada [`security/detection/sample-events.jsonl`](detection/sample-events.jsonl).
- **Total peringatan muncul**: `6` alert pada [`security/detection/alerts-output.json`](detection/alerts-output.json).
- **True Negative terverifikasi**: Pengguna normal (`192.0.2.88`) yang salah ketik sandi 2 kali lalu login sukses **tidak memicu alert**.

---

## 3. Tabel Triage Peringatan: True Positive vs False Positive

| Alert ID | Rule ID | Severity | Group Key | Jumlah Event (Window) | Rentang Waktu (UTC) | Klasifikasi | Analisis Akar Masalah & Rekomendasi Tuning |
| :---: | :---: | :---: | :--- | :---: | :--- | :---: | :--- |
| **`ALR-001`** | `RULE-01` | `HIGH` | `203.0.113.45` | `5` (total `7` dalam `18s`) | `15:00:00Z` – `15:00:12Z` | **True Positive (TP)** | Serangan brute-force terfokus pada satu target akun privileged `admin@cybershield.local` dengan interval 3 detik. **Tindakan**: Blokir IP di UFW/proxy dan jalankan [`pb-01-credential-compromise.md`](playbooks/pb-01-credential-compromise.md). |
| **`ALR-002`** | `RULE-01` | `HIGH` | `192.0.2.10` | `5` dalam `45s` | `15:01:40Z` – `15:02:25Z` | **False Positive (FP)** | IP merupakan gateway NAT kantor/kampus bersama; 5 pengguna berbeda (`ani`, `budi`, `citra`, `deni`, `eka`) masing-masing salah ketik sandi 1 kali. **Tuning**: Ubah pengelompokan `RULE-01` menjadi pasangan `(source_ip, targetEmail)` untuk brute-force per akun, dan buat aturan terpisah *password spraying* dengan ambang lebih tinggi (`>= 10` akun unik). |
| **`ALR-003`** | `RULE-02` | `HIGH` | `usr-attacker-01` | `3` (total `4` dalam `39s`) | `15:05:00Z` – `15:05:24Z` | **True Positive (TP)** | Akun biasa `usr-attacker-01` (`198.51.100.22`) mencoba enumerasi/IDOR terhadap 4 UUID `Analysis` milik pengguna lain (`reason: cross_owner_idor`). **Tindakan**: Cabut sesi via `revokeUserSessionsAction` dan audit aktivitas akun tersebut. |
| **`ALR-004`** | `RULE-02` | `HIGH` | `usr-qa-bot` | `3` dalam `10s` | `15:06:40Z` – `15:06:50Z` | **False Positive (FP)** | Akun bot QA internal (`192.0.2.50`) menjalankan tes negatif otorisasi terjadwal (`reason: scheduled_qa_negative_test`). **Tuning**: Pindahkan eksekusi uji QA ke lingkungan staging/test (`produk_test`), atau tambahkan filter pengecualian (`exclude_actors`) hanya untuk IP/akun monitoring resmi yang terverifikasi. |
| **`ALR-005`** | `RULE-03` | `CRITICAL` | `analysis:6a1dae0c-...:encryptedNotes` | `1` | `15:08:20Z` | **True Positive (TP)** | `CryptographicIntegrityError: GCM auth tag mismatch` menandakan kemungkinan manipulasi langsung kolom `encryptedNotes` di PostgreSQL atau ketidaksesuaian kunci `AEAD_ENCRYPTION_KEY_HEX`. **Tindakan**: Eskalasi darurat dan jalankan [`pb-02-aead-key-leak.md`](playbooks/pb-02-aead-key-leak.md). |
| **`ALR-006`** | `RULE-04` | `MEDIUM` | `203.0.113.99` | `2` (total `3` dalam `32s`) | `15:10:00Z` – `15:10:15Z` | **True Positive (TP)** | Percobaan mutasi `POST /api/analysis` berulang dari origin eksternal jahat `https://evil-phish.example` yang berhasil ditolak CSRF guard (`403`). **Tindakan**: Pantau & blokir IP `203.0.113.99` bila pola berlanjut. |

---

## 4. Hasil Tuning Aturan Deteksi & Perbandingan Metrik (Sebelum vs Sesudah)

Berdasarkan hasil triage di atas, dua penyesuaian diterapkan langsung pada [`engine.mjs`](detection/engine.mjs), [`rule-01-auth-bruteforce.yml`](detection/rule-01-auth-bruteforce.yml), dan [`rule-02-idor-access-denied.yml`](detection/rule-02-idor-access-denied.yml):
1. **`RULE-01`**: Kunci pengelompokan diubah dari `source_ip` tunggal menjadi pasangan `(source_ip, details.targetEmail)` sehingga pengguna berbeda di balik NAT bersama (`192.0.2.10`) tidak lagi digabung menjadi satu bucket brute-force.
2. **`RULE-02`**: Pengecualian sempit ditambahkan hanya untuk kombinasi terverifikasi (`actor_id: "usr-qa-bot"`, `source_ip: "192.0.2.50"`, `reason: "scheduled_qa_negative_test"`).

Hasil verifikasi ulang `node security/detection/simulate-attacks.mjs` (tersimpan pada [`alerts-output.json`](detection/alerts-output.json)):

| Metrik Evaluasi | Sebelum Tuning (*Baseline*) | Sesudah Tuning (*Active*) |
| :--- | :---: | :---: |
| **Total Event Simulasi** | `26` | `26` |
| **Total Alert Muncul** | `6` | `4` |
| **True Positive (TP)** | `4` (`ALR-001`, `ALR-003`, `ALR-005`, `ALR-006`) | `4` (`ALR-001` s.d. `ALR-004`) |
| **False Positive (FP)** | `2` (`ALR-002` NAT typos, `ALR-004` QA bot) | **`0`** |
| **True Negative (TN)** | `1` (`192.0.2.88`, 2x salah ketik) | `1` (`192.0.2.88`, 2x salah ketik) |
| **Precision (`TP / (TP + FP)`)** | `66,7%` | **`100,0%`** |
| **Recall Skenario Serangan** | `100,0%` (`4/4`) | **`100,0%` (`4/4`)** |
