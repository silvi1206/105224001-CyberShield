# Aturan Firewall (UFW), Segmentasi Jaringan, dan Konfigurasi TLS — CyberShield

Dokumen ini merupakan artefak **Checkpoint 1 Tugas 3 (Firewall, Segmentasi, dan TLS)** untuk host VM **CyberShield** (`cybershield-server`, Ubuntu 24.04.5 LTS) dan arsitektur container `docker-compose.yml`.

---

## 1. Kebijakan & Aturan Firewall Host (UFW)

### A. Prinsip Default-Deny
Seluruh lalu lintas masuk (*incoming*) ditolak secara default, lalu lintas keluar (*outgoing*) diizinkan secara terkontrol, dan forwarding antar-antarmuka (*routed*) dinonaktifkan pada host VM:

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw default deny routed
sudo ufw logging on
```

### B. Tabel Aturan UFW Produksi CyberShield

| No | Port / Protokol | Arah | Aksi | Sumber (`From`) | Tujuan & Alasan |
| :-: | :--- | :---: | :---: | :--- | :--- |
| 1 | `22/tcp` | IN | `LIMIT` / `ALLOW` | Subnet admin / host pengelola *(atau terbatas dengan `ufw limit 22/tcp` + `fail2ban`)* | Administrasi SSH dengan autentikasi public key (`PasswordAuthentication no`, `PermitRootLogin no`). |
| 2 | `80/tcp` | IN | `ALLOW` | `Anywhere` | Endpoint HTTP pada `cybershield-proxy` semata-mata untuk redirect permanen `301` ke HTTPS (`443/tcp`) dan tantangan ACME Let's Encrypt. |
| 3 | `443/tcp` | IN | `ALLOW` | `Anywhere` | Lalu lintas aplikasi CyberShield terenkripsi **TLS 1.2 / TLS 1.3** melalui `cybershield-proxy` (Nginx). |
| 4 | `3000/tcp` | IN | `DENY` (default) | `Anywhere` | Port internal Next.js **tidak boleh** diakses langsung dari luar host; seluruh akses wajib melalui TLS proxy. |
| 5 | `5432/tcp` | IN | `DENY` (default) | `Anywhere` | Port PostgreSQL **tidak boleh** diakses dari jaringan eksternal; terisolasi di Docker `internal-net`. |

### C. Perintah Penerapan UFW di VM (`cybershield-server`)

```bash
# 1. Reset atau atur kebijakan dasar
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw logging low

# 2. Izinkan SSH dengan rate limiting (didukung fail2ban jail sshd)
sudo ufw limit 22/tcp comment 'SSH hardened with key-only + fail2ban'

# 3. Izinkan HTTP (redirect 301) dan HTTPS (TLS 1.2/1.3)
sudo ufw allow 80/tcp comment 'HTTP redirect to HTTPS'
sudo ufw allow 443/tcp comment 'CyberShield HTTPS reverse proxy'

# 4. Pastikan port internal tidak pernah diizinkan
sudo ufw deny 3000/tcp comment 'Block direct Next.js port'
sudo ufw deny 5432/tcp comment 'Block direct PostgreSQL port'

# 5. Aktifkan dan verifikasi
sudo ufw enable
sudo ufw status verbose
```

> **Catatan Bukti VM Eksisting**: Tangkapan layar [`security/evidence/vm-hardening/04-ufw-fail2ban.png`](evidence/vm-hardening/04-ufw-fail2ban.png) membuktikan UFW pada `cybershield-server` sudah berstatus `active` (`Default: deny (incoming), allow (outgoing), disabled (routed)`) dengan `22/tcp` dan `fail2ban` jail `sshd` aktif. Penambahan `80/tcp` dan `443/tcp` diterapkan saat `cybershield-proxy` aktif melayani HTTPS.

### D. Mitigasi Bypass UFW oleh Docker (`DOCKER-USER`)
Secara default, Docker memanipulasi rantai iptables `DOCKER` yang dievaluasi sebelum aturan `UFW` input. CyberShield memitigasinya secara berlapis:
1. Service `app` (port `3000`) dan `db` (port `5432`) **tidak memiliki deklarasi `ports:`** pada [`docker-compose.yml`](../docker-compose.yml), sehingga Docker tidak membuat aturan DNAT/publish ke host untuk kedua port tersebut.
2. Hanya `proxy` yang mempublikasikan `80:80` dan `443:443`.
3. Pada host VM Linux, rantai `DOCKER-USER` dapat diperketat agar hanya port `80` dan `443` dari antarmuka eksternal (`eth0`/`enp0s3`) yang diizinkan menuju kontainer.

---

## 2. Segmentasi Jaringan Docker Compose

Konfigurasi [`docker-compose.yml`](../docker-compose.yml) memisahkan jaringan menjadi dua segmen:

| Jaringan | Properti | Layanan Terhubung | Fungsi Keamanan |
| :--- | :--- | :--- | :--- |
| **`frontend-net`** | `driver: bridge`, `internal: false` | `proxy` | Satu-satunya titik masuk publik (port `80` → redirect `301`, port `443` → HTTPS). |
| **`internal-net`** | `driver: bridge`, **`internal: true`** | `proxy`, `app`, `migrator`, `db` | Segmen terisolasi tanpa rute keluar/masuk publik. `app` (`expose: 3000`) dan `db` (`5432`) hanya dapat berkomunikasi di dalam segmen ini. |

```text
[Klien / Internet]
       │  TCP 80 (301 -> 443) & TCP 443 (TLS 1.2/1.3 + HSTS)
       ▼
┌──────────────────────────────┐
│  cybershield-proxy (Nginx)   │  <-- frontend-net + internal-net
└──────────────┬───────────────┘
               │  HTTP internal (app:3000) — internal-net (internal: true)
               ▼
┌──────────────────────────────┐     ┌──────────────────────────────┐
│  cybershield-app (Next.js)   │────▶│ cybershield-db (Postgres 18) │
│  (No host ports, non-root)   │5432 │ (No host ports, internal)    │
└──────────────────────────────┘     └──────────────────────────────┘
```

---

## 3. Konfigurasi TLS 1.2/1.3 & HSTS

Konfigurasi reverse proxy tersimpan pada [`deploy/nginx/cybershield.conf`](../deploy/nginx/cybershield.conf):
- **Protokol Diizinkan**: `ssl_protocols TLSv1.2 TLSv1.3;` (TLS 1.0 dan TLS 1.1 ditolak).
- **Cipher Suite**: hanya AEAD modern (`ECDHE-*` dengan `AES256-GCM`, `CHACHA20-POLY1305`, `AES128-GCM`).
- **HSTS**: `add_header Strict-Transport-Security "max-age=31536000; includeSubDomains; preload" always;`.
- **Redirect HTTP**: seluruh permintaan `http://` di port `80` dialihkan permanen (`301`) ke `https://`.
- **Header Keamanan Tambahan**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `server_tokens off`.

---

## 4. Referensi Berkas Bukti Verifikasi

1. **Pemindaian Port Sebelum Hardening**: [`security/scan-before.txt`](scan-before.txt)
2. **Pemindaian Port Sesudah Hardening**: [`security/scan-after.txt`](scan-after.txt)
3. **Pemeriksaan Protokol TLS & HSTS**: [`security/tls-check.txt`](tls-check.txt)
4. **Perintah Reproduksi di VM (`cybershield-server`)**:
   ```bash
   # Pemindaian port dari host luar ke IP VM sebelum & sesudah UFW + Compose segmentasi
   nmap -sT -Pn -p 22,80,443,3000,5432 <IP_VM> -oN security/scan-after.txt

   # Pemeriksaan TLS 1.0/1.1 ditolak, TLS 1.2/1.3 diterima, dan header HSTS aktif
   openssl s_client -connect <IP_VM>:443 -tls1_1 </dev/null
   openssl s_client -connect <IP_VM>:443 -tls1_2 </dev/null
   openssl s_client -connect <IP_VM>:443 -tls1_3 </dev/null
   curl -kI https://<IP_VM>/
   ```
