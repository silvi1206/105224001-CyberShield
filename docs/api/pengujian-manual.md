# Pengujian Manual API v1 — CyberShield (`Analysis` & `AnalysisIndicator`)

Dokumen ini berisi **15 skenario uji `curl`** (mengikuti urutan Tabel Step 6 Panduan Modul 8) dan **6 kasus uji Bruno / Thunder Client** dengan assertion status untuk seluruh operasi pada [docs/api/openapi.yaml](./openapi.yaml) di bawah `/api/v1`.

> **Status Eksekusi**:
> - **15 skenario `curl -i`**: **Sudah dijalankan secara nyata** terhadap server lokal (`http://localhost:3000`) dan PostgreSQL dummy lokal pada **4 Desember 2026** — hasil **15/15 Lulus (100%)**.
> - **6 skenario Bruno / Thunder Client**: Belum dijalankan melalui UI aplikasi Bruno/Thunder Client; kolom **Actual** & **Pass/Fail** dikosongkan sampai Anda menjalankannya langsung.

---

## Prasyarat & ID Aktual saat Pengujian

1. PostgreSQL lokal aktif dan server lokal dijalankan (`npm run dev`).
2. ID nyata yang digunakan pada eksekusi `curl -i`:
   - `<ID_BERELASI>`: `6a1dae0c-be3d-46a9-bd0b-ca706d804ea5` (`http://bca-klaim-hadiah-gebyar.xyz/login.php`, memiliki 4 indikator).
   - `<CREATED_ID>`: `cc94ef64-cd43-4da6-8c0d-b8c6a9c71679` (record baru tanpa relasi hasil **No. 6**, lalu dihapus pada **No. 11**).
   - `<MISSING_UUID>`: `00000000-0000-4000-8000-000000000000`.

---

## A. Tabel 15 Skenario Uji `curl` (Sesuai Step 6 Modul 8)

| No. | Permintaan | Target / Expected | Actual | Pass/Fail |
| :-: | :--- | :--- | :--- | :---: |
| **1** | `GET /api/v1/analyses?batas=2` | **`200 OK`**; maks. 2 item, `meta.limit == 2`, `meta.total` tersedia | `200 OK`; 2 item dikembalikan, `meta: { page: 1, limit: 2, total: 7, totalPages: 4 }` | **Pass** |
| **2** | `GET /api/v1/analyses?batas=500` | **`400 Bad Request`**; `application/problem+json`; `batas` > 50 | `400 Bad Request`; `content-type: application/problem+json`; `errors[0].field: "batas"` | **Pass** |
| **3** | `GET /api/v1/analyses/6a1dae0c-be3d-46a9-bd0b-ca706d804ea5` | **`200 OK`**; detail analisis + array `indicators` | `200 OK`; detail valid lengkap dengan 4 `indicators` | **Pass** |
| **4** | `GET /api/v1/analyses/abc` | **`400 Bad Request`**; `application/problem+json`; `Invalid Parameter` | `400 Bad Request`; `content-type: application/problem+json`; `title: "Invalid Parameter"` | **Pass** |
| **5** | `GET /api/v1/analyses/00000000-0000-4000-8000-000000000000` | **`404 Not Found`**; `application/problem+json`; `Not Found` | `404 Not Found`; `content-type: application/problem+json`; `detail: "Data analisis tidak ditemukan."` | **Pass** |
| **6** | `POST /api/v1/analyses` (body valid tanpa relasi indikator) | **`201 Created`**; header `Location`; body `data.id` terisi | `201 Created`; `location: /api/v1/analyses/cc94ef64-cd43-4da6-8c0d-b8c6a9c71679` | **Pass** |
| **7** | `POST /api/v1/analyses` (JSON rusak) | **`400 Bad Request`**; `application/problem+json`; `Invalid JSON` | `400 Bad Request`; `content-type: application/problem+json`; `title: "Invalid JSON"` | **Pass** |
| **8** | `POST /api/v1/analyses` (isi invalid: `ftp://`, `riskScore: 150`) | **`422 Unprocessable Content`**; `application/problem+json`; `errors` | `422 Unprocessable Entity`; `content-type: application/problem+json`; 5 field error | **Pass** |
| **9** | `PATCH /api/v1/analyses/cc94ef64-cd43-4da6-8c0d-b8c6a9c71679` (parsial valid) | **`200 OK`**; `riskScore` & `recommendation` terbarui | `200 OK`; `riskScore: 70`, `recommendation` terbarui, `encryptedNotes` tetap terjaga | **Pass** |
| **10** | `PATCH /api/v1/analyses/cc94ef64-cd43-4da6-8c0d-b8c6a9c71679` (`{}`) | **`422 Unprocessable Content`**; `application/problem+json` | `422 Unprocessable Entity`; `content-type: application/problem+json`; `_root` error | **Pass** |
| **11** | `DELETE /api/v1/analyses/cc94ef64-cd43-4da6-8c0d-b8c6a9c71679` (tanpa relasi) | **`204 No Content`**; body kosong | `204 No Content`; body kosong | **Pass** |
| **12** | `DELETE /api/v1/analyses/cc94ef64-cd43-4da6-8c0d-b8c6a9c71679` (ulang ID) | **`404 Not Found`**; `application/problem+json` | `404 Not Found`; `content-type: application/problem+json` | **Pass** |
| **13** | `DELETE /api/v1/analyses/6a1dae0c-be3d-46a9-bd0b-ca706d804ea5` (dengan relasi) | **`409 Conflict`**; `application/problem+json` (`count relasi > 0`) | `409 Conflict`; `content-type: application/problem+json`; masih memiliki 4 indikator | **Pass** |
| **14** | `GET /api/v1/analyses/6a1dae0c-be3d-46a9-bd0b-ca706d804ea5/indicators` | **`200 OK`**; array `AnalysisIndicator` milik induk | `200 OK`; 4 indikator, `meta.analysisId == 6a1dae0c-...`, `meta.total: 4` | **Pass** |
| **15** | `PUT /api/v1/analyses/6a1dae0c-be3d-46a9-bd0b-ca706d804ea5` | **`405 Method Not Allowed`** | `405 Method Not Allowed` *(cek `OPTIONS`: `allow: DELETE, GET, HEAD, OPTIONS, PATCH`)* | **Pass** |

**Ringkasan `curl -i`**: **15 / 15 Lulus (100%)**.

---

## B. Perintah `curl` Lengkap (No. 1 s.d. 15)

```bash
# 1. GET koleksi dengan batas=2 (Target: 200)
curl -i "http://localhost:3000/api/v1/analyses?batas=2"

# 2. GET koleksi dengan batas=500 (Target: 400 application/problem+json)
curl -i "http://localhost:3000/api/v1/analyses?batas=500"

# 3. GET detail valid (Target: 200)
curl -i "http://localhost:3000/api/v1/analyses/<ID_BERELASI>"

# 4. GET detail ID abc (Target: 400 application/problem+json)
curl -i "http://localhost:3000/api/v1/analyses/abc"

# 5. GET detail ID tidak ada (Target: 404 application/problem+json)
curl -i "http://localhost:3000/api/v1/analyses/00000000-0000-4000-8000-000000000000"

# 6. POST valid — tanpa indikator agar dapat dihapus pada skenario No. 11 (Target: 201 + Location)
curl -i -X POST "http://localhost:3000/api/v1/analyses" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "http://promo-hadiah-kilat.xyz/verifikasi.php",
    "riskScore": 85,
    "isSafe": false,
    "recommendation": "Hindari membuka tautan ini karena terindikasi phishing.",
    "sha256": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    "hmac": "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90",
    "encryptedNotes": "Item uji POST Modul 8 tanpa relasi indikator."
  }'

# 7. POST JSON rusak (Target: 400 application/problem+json)
curl -i -X POST "http://localhost:3000/api/v1/analyses" \
  -H "Content-Type: application/json" \
  -d '{"url": "https://example.com"'

# 8. POST isi invalid (Target: 422 application/problem+json)
curl -i -X POST "http://localhost:3000/api/v1/analyses" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "ftp://tidak-didukung.example",
    "riskScore": 150,
    "isSafe": false,
    "recommendation": "",
    "sha256": "",
    "hmac": ""
  }'

# 9. PATCH valid pada <CREATED_ID> (Target: 200)
curl -i -X PATCH "http://localhost:3000/api/v1/analyses/<CREATED_ID>" \
  -H "Content-Type: application/json" \
  -d '{
    "riskScore": 70,
    "recommendation": "Perlu verifikasi manual lanjutan oleh tim keamanan."
  }'

# 10. PATCH body kosong {} (Target: 422 application/problem+json)
curl -i -X PATCH "http://localhost:3000/api/v1/analyses/<CREATED_ID>" \
  -H "Content-Type: application/json" \
  -d '{}'

# 11. DELETE tanpa relasi pada <CREATED_ID> (Target: 204 tanpa body)
curl -i -X DELETE "http://localhost:3000/api/v1/analyses/<CREATED_ID>"

# 12. DELETE ulang ID tersebut (Target: 404 application/problem+json)
curl -i -X DELETE "http://localhost:3000/api/v1/analyses/<CREATED_ID>"

# 13. DELETE dengan relasi pada <ID_BERELASI> (Target: 409 application/problem+json)
curl -i -X DELETE "http://localhost:3000/api/v1/analyses/<ID_BERELASI>"

# 14. GET relasi indikator pada <ID_BERELASI> (Target: 200)
curl -i "http://localhost:3000/api/v1/analyses/<ID_BERELASI>/indicators"

# 15. PUT detail (Target: 405 Method Not Allowed)
curl -i -X PUT "http://localhost:3000/api/v1/analyses/<ID_BERELASI>" \
  -H "Content-Type: application/json" \
  -d '{"riskScore": 20}'
```

---

## C. Enam Kasus Uji Bruno / Thunder Client (dengan Assertion Status)

Gunakan `baseUrl = http://localhost:3000/api/v1`.

| ID | Request | Assertion (Bruno / Thunder Client) | Expected | Actual | Pass/Fail |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **BT-01** | `GET {{baseUrl}}/analyses?batas=2` | `res.status == 200`, `res.body.data` is Array, `res.body.meta.limit == 2` | `200 OK` | | |
| **BT-02** | `POST {{baseUrl}}/analyses` (body valid tanpa `indicators`) | `res.status == 201`, `res.headers['location']` contains `/api/v1/analyses/`, set `createdId = res.body.data.id` | `201 Created` + `Location` | | |
| **BT-03** | `POST {{baseUrl}}/analyses` (body invalid: `riskScore: 999`) | `res.status == 422`, `res.headers['content-type']` contains `application/problem+json` | `422 Unprocessable Content` | | |
| **BT-04** | `PATCH {{baseUrl}}/analyses/{{createdId}}` (`{"riskScore": 65}`) | `res.status == 200`, `res.body.data.riskScore == 65` | `200 OK` | | |
| **BT-05** | `DELETE {{baseUrl}}/analyses/{{createdId}}` (tanpa relasi) | `res.status == 204`, `res.body` empty | `204 No Content` | | |
| **BT-06** | `DELETE {{baseUrl}}/analyses/{{relatedId}}` (dengan relasi) | `res.status == 409`, `res.headers['content-type']` contains `application/problem+json` | `409 Conflict` | | |
