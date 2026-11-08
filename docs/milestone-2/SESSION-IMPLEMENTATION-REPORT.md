# Laporan Implementasi: Server-Side Session Management & Proteksi CSRF CyberShield

**Project**: CyberShield (Milestone 2 - v0.2)  
**Tanggal Implementasi**: 7 November 2026  
**Dokumen Rujukan**: [`docs/milestone-2/RBAC-POST-IMPLEMENTATION-AUDIT.md`](file:///d:/Project%20CyberShield/cybershield/docs/milestone-2/RBAC-POST-IMPLEMENTATION-AUDIT.md)  
**Status**: `VERIFIED & FULLY IMPLEMENTED`  

---

## 1. Latar Belakang & Analisis Temuan Audit

Audit keamanan pasca-implementasi sebelumnya (`RBAC-POST-IMPLEMENTATION-AUDIT.md`) mengidentifikasi celah arsitektural pada manajemen sesi pengguna:
1. **Status Sesi Sebelumnya**: Bersifat *stateless signed token* (HMAC-SHA-256 cookie) tanpa representasi baris sesi di basis data PostgreSQL.
2. **Ketiadaan Server-Side Revocation**: Pemanggilan *logout* hanya menghapus cookie di sisi browser klien. Jika token dicuri sebelum logout, token tersebut tetap valid hingga kedaluwarsa 7 hari.
3. **Ketiadaan Admin Force Invalidation**: Administrator tidak memiliki mekanisme untuk mencabut sesi pengguna yang dicurigai atau disusupi.
4. **Proteksi CSRF**: API Routes mutasi (`/api/*`) hanya bergantung pada atribut SameSite Lax tanpa validasi origin yang ketat.
5. **Dukungan Bearer Token**: Header `Authorization: Bearer` mengevaluasi stateless token tanpa verifikasi persistensi basis data.

Untuk mengatasi seluruh temuan tersebut secara tuntas, sistem sesi dirombak menjadi **Server-Side Session Management** berbasis PostgreSQL dan Prisma dengan proteksi CSRF berlapis.

---

## 2. Arsitektur dan Skema Basis Data

### 2.1. Model Prisma `Session`
Model `Session` ditambahkan pada [`prisma/schema.prisma`](file:///d:/Project%20CyberShield/cybershield/prisma/schema.prisma) dengan relasi langsung ke model `User`:

```prisma
model User {
  id           String     @id @default(uuid()) @db.Uuid
  email        String     @unique
  name         String
  passwordHash String
  role         String     @default("user") // "user" | "admin"
  createdAt    DateTime   @default(now())
  updatedAt    DateTime   @updatedAt
  analyses     Analysis[]
  sessions     Session[]
}

model Session {
  id        String    @id @default(uuid()) @db.Uuid
  userId    String    @db.Uuid
  tokenHash String    @unique
  expiresAt DateTime
  revokedAt DateTime?
  createdAt DateTime  @default(now())
  user      User      @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([tokenHash])
  @@index([userId])
  @@index([expiresAt])
}
```

### 2.2. Integritas Relasi dan Kebijakan Cascade
- **Foreign Key**: `userId` mereferensikan `User.id` dengan tipe UUID.
- **Cascade Policy**: `onDelete: Cascade` memastikan jika record pengguna dihapus, seluruh sesi aktif milik pengguna tersebut secara otomatis terhapus dari basis data (*fail-closed*).
- **Indexing**: Indeks ditambahkan pada kolom `tokenHash` (pencarian instan per request), `userId` (pencabutan massal oleh admin), dan `expiresAt` (pembersihan berkala).

### 2.3. Migrasi Aman Tanpa Kehilangan Data
Migrasi diterapkan secara terkelola melalui Prisma Migration (`20261107122000_add_session_model`):
- Seluruh 20 baris data `User`, 6 baris data `Analysis`, dan 12 baris data `AnalysisIndicator` tetap utuh 100%.
- Verifikasi `npx prisma migrate status` menunjukkan: `4 migrations found in prisma/migrations. Database schema is up to date!`.

---

## 3. Siklus Hidup Token & Penyimpanan Hash (Token Lifecycle)

### 3.1. Pembangkitan Token Kriptografis (CSPRNG)
Token sesi mentah (*raw token*) dibangkitkan menggunakan generator angka acak kriptografis (CSPRNG) Node.js:
```typescript
export function generateRawToken(): string {
  return randomBytes(32).toString("hex"); // 64 karakter heksadesimal (256-bit entropy)
}
```

### 3.2. Penyimpanan Hash SHA-256 (Anti-Database Leak)
- **Prinsip**: Token mentah **TIDAK PERNAH** disimpan ke dalam basis data PostgreSQL.
- Server hanya menyimpan hash kriptografis SHA-256 dari token mentah:
  $$\text{tokenHash} = \text{SHA-256}(\text{rawToken})$$
- Jika basis data bocor (*database breach*), penyerang tidak dapat merekonstruksi *raw token* untuk memalsukan sesi pengguna.

### 3.3. Pengiriman Token via HttpOnly Secure Cookie
Token mentah dikirimkan ke peramban secara eksklusif melalui cookie HTTP dengan parameter keamanan ketat:
- `httpOnly: true`: Mencegah akses token oleh skrip berbahaya di sisi klien (Mitigasi XSS).
- `secure: process.env.NODE_ENV === "production"`: Enkripsi transit TLS/HTTPS pada lingkungan produksi.
- `sameSite: "lax"`: Mencegah kebocoran cookie pada request cross-site standard.
- `path: "/"`: Cakupan aplikasi.
- `maxAge: 7 * 24 * 60 * 60` (7 hari).

### 3.4. Validasi Sesi Terhadap Basis Data (Zero-Trust Cookie)
Setiap permintaan yang memerlukan konteks autentikasi mengekstrak token dari cookie dan memvalidasinya langsung ke tabel `Session`:
```typescript
const tokenHash = hashSessionToken(rawToken);
const session = await prisma.session.findUnique({
  where: { tokenHash },
  include: { user: { select: { id: true, email: true, name: true, role: true } } },
});
```
Evaluasi status keamanan (*fail-closed*):
1. **Session Not Found**: Jika hash tidak ditemukan, request dianggap sebagai Guest (`role: "guest"`).
2. **Revocation Check**: Jika `session.revokedAt !== null`, sesi ditolak (HTTP 401/403).
3. **Expiration Check**: Jika `session.expiresAt <= now`, sesi ditolak.
4. **User Existence**: Jika record pengguna terkait telah dihapus (`!session.user`), sesi ditolak.

Identitas pengguna (`userId`, `role`, `email`, `name`) **sepenuhnya diambil dari hasil query basis data**, bukan dari payload cookie yang dapat dimanipulasi.

---

## 4. Alur Kerja Login, Logout, dan Pencabutan Sesi (Revocation)

### 4.1. Alur Login (`loginAction`)
```mermaid
sequenceDiagram
    autonumber
    actor User as Pengguna / Browser
    participant Action as Server Action (loginAction)
    participant Scrypt as Password Verifier (Scrypt)
    participant CSPRNG as Crypto CSPRNG
    participant DB as PostgreSQL (Session Table)
    participant Cookie as HttpOnly Cookie Store

    User->>Action: Kirim email & password
    Action->>Action: Validasi skema Zod (loginSchema)
    Action->>DB: Query User berdasarkan email
    Action->>Scrypt: verifyPassword(password, user.passwordHash)
    Scrypt-->>Action: Valid (True)
    Action->>CSPRNG: randomBytes(32).toString('hex') -> rawToken
    Action->>Action: SHA-256(rawToken) -> tokenHash
    Action->>DB: INSERT INTO Session (userId, tokenHash, expiresAt)
    Action->>Cookie: Set cookie cybershield_session = rawToken (HttpOnly, Secure)
    Action-->>User: Return user data profile (JSON tanpa token mentah)
```

### 4.2. Alur Logout (`logoutAction`)
```mermaid
sequenceDiagram
    autonumber
    actor User as Pengguna / Browser
    participant Action as Server Action (logoutAction)
    participant DB as PostgreSQL (Session Table)
    participant Cookie as HttpOnly Cookie Store

    User->>Action: Klik Logout
    Action->>Cookie: Ambil rawToken dari cookie
    Action->>Action: SHA-256(rawToken) -> tokenHash
    Action->>DB: UPDATE Session SET revokedAt = NOW() WHERE tokenHash = tokenHash
    Action->>Cookie: Hapus cookie cybershield_session
    Action-->>User: Sesi diakhiri (Logout sukses)
```

### 4.3. Mekanisme Admin Invalidation (`revokeUserSessionsAction`)
Administrator memiliki wewenang untuk memaksa keluar (*force logout*) seorang pengguna jika terdeteksi anomali:
```typescript
export async function revokeUserSessionsAction(
  targetUserId: string,
  callerAuth?: AuthContext
): Promise<ActionResult<{ revokedCount: number }>> {
  const auth = await getAuthContext(callerAuth);
  if (auth.role !== "admin") {
    return { success: false, message: "Akses ditolak (403 Forbidden): Hanya administrator..." };
  }
  const count = await revokeAllUserSessions(targetUserId);
  return { success: true, data: { revokedCount: count } };
}
```
Seluruh baris sesi aktif milik `targetUserId` diubah menjadi `revokedAt = new Date()`, seketika membatalkan semua token aktif pengguna tersebut di semua perangkat.

---

## 5. Keamanan API & Perlindungan CSRF

### 5.1. Evaluasi & Pengutamaan Cookie Sesi atas Bearer Token
- **Analisis**: Aplikasi CyberShield merupakan aplikasi web modern Next.js berbasis peramban di mana seluruh komunikasi client-server berlangsung melalui Server Actions dan API Routes berbasis cookie.
- **Keputusan**: Dukungan header `Authorization: Bearer` stateless yang tidak terdaftar di database **dihapus dari fungsi `getSessionUser()`**. Semua autentikasi wajib divalidasi ke basis data melalui token sesi cookie.

### 5.2. Perlindungan CSRF untuk API Routes Mutasi
Next.js secara bawaan melindungi Server Actions melalui verifikasi header Origin dan Host. Namun, untuk endpoint REST API (`/api/analysis`, `/api/analysis/[id]`, `/api/auth/*`), modul proteksi CSRF diimplementasikan pada [`lib/auth/csrf.ts`](file:///d:/Project%20CyberShield/cybershield/lib/auth/csrf.ts):

1. **Metode Mutasi Terproteksi**: POST, PATCH, DELETE.
2. **Pemeriksaan Header**:
   - Jika `Origin` ada: Host dari `new URL(origin).host` wajib sama persis dengan header `Host` atau `X-Forwarded-Host`.
   - Jika `Origin` tidak ada: Host dari `new URL(referer).host` wajib sama persis dengan `Host`.
   - Header kustom anti-CSRF (`X-CSRF-Protection` atau `X-Requested-With`) diverifikasi jika dipanggil dari klien non-browser terotorisasi.
3. **Respon Penolakan**: Permintaan lintas asal yang tidak sah (*cross-origin request*) langsung ditolak dengan status **HTTP 403 Forbidden** (*fail-closed*).

---

## 6. Hasil Pengujian Otomatis

Rangkaian 13 skenario pengujian komprehensif ditambahkan ke [`test/rbac-auth.test.ts`](file:///d:/Project%20CyberShield/cybershield/test/rbac-auth.test.ts):

| ID Uji | Skenario Pengujian | Hasil Pengujian | Status |
|---|---|---|:---:|
| **SESS-01** | `loginAction` membuat sesi baru di basis data PostgreSQL | Sesi tersimpan dengan `userId` dan `revokedAt === null` | **PASS** |
| **SESS-02** | Basis data hanya menyimpan hash token SHA-256 (64 hex characters) | Format `tokenHash` divalidasi 64-karakter heksadesimal | **PASS** |
| **SESS-03** | Token mentah tidak tersimpan di basis data | Query token mentah di DB mengembalikan `null` | **PASS** |
| **SESS-04** | Sesi valid diterima dan profil pengguna dimuat dari basis data | Berhasil mengembalikan `userId`, `email`, dan `role` | **PASS** |
| **SESS-05** | Sesi kedaluwarsa (*expired*) otomatis ditolak | `validateSessionToken` mengembalikan `null` (*fail-closed*) | **PASS** |
| **SESS-06** | Sesi yang telah dicabut (*revoked*) otomatis ditolak | `validateSessionToken` mengembalikan `null` (*fail-closed*) | **PASS** |
| **SESS-07** | `logoutAction` mencabut sesi pada basis data | Kolom `revokedAt` terisi timestamp pencabutan | **PASS** |
| **SESS-08** | Token lama ditolak setelah logout (tidak dapat digunakan kembali) | Validasi pasca-logout mengembalikan `null` | **PASS** |
| **SESS-09** | Token acak yang tidak dikenal otomatis ditolak | Validasi token asing mengembalikan `null` | **PASS** |
| **SESS-10** | Manipulasi string cookie dan format heksadesimal invalid ditolak | Input kosong, karakter non-hex, dan malformed string ditolak | **PASS** |
| **SESS-11** | Pengguna yang dihapus tidak dapat menggunakan sesi aktif | Validasi sesi mengembalikan `null` setelah user dihapus | **PASS** |
| **SESS-12** | API mutasi menolak permintaan *cross-origin* tidak sah (CSRF) | Request dengan header Origin attacker ditolak HTTP 403 | **PASS** |
| **SESS-13** | Administrator dapat mencabut seluruh sesi pengguna aktif (*force logout*) | Sesi multi-perangkat user dicabut sekaligus oleh admin | **PASS** |

### Ringkasan Eksekusi Suite Pengujian:
```text
 ✓ lib/crypto/test/hmac.test.ts (4 tests)
 ✓ lib/crypto/test/aead.test.ts (6 tests)
 ✓ test/security.test.ts (9 tests)
 ✓ test/aead-rotation.test.ts (3 tests)
 ✓ lib/crypto/test/hash.test.ts (4 tests)
 ✓ test/aead-integration.test.ts (10 tests)
 ✓ test/web-crud.test.ts (12 tests)
 ✓ test/rbac-auth.test.ts (53 tests)

 Test Files  8 passed (8)
      Tests  101 passed (101)
   Duration  4.37s
```

---

## 7. Status Verifikasi Perangkat Lunak

- **`npx prisma migrate status`**: `4 migrations found in prisma/migrations. Database schema is up to date!` (Exit Code: 0).
- **`npx tsc --noEmit`**: **0 errors** (Static typing TypeScript lolos).
- **`npm run lint`**: **0 errors, 0 warnings** (ESLint bersih).
- **`npm test`**: **101 tests passed (100%)** pada 8 file pengujian.
- **`npm run build`**: **25 rute Next.js terkompilasi sukses** (Prerender dan SSG lulus sempurna).

---

## 8. Kesimpulan

Dengan implementasi **Server-Side Session Management** berbasis PostgreSQL dan Prisma ini, seluruh temuan `NOT IMPLEMENTED` pada audit pasca-implementasi Milestone 2 telah **selesai diperbaiki secara tuntas**. Sesi kini sepenuhnya terlacak di server, memiliki kontrol pencabutan instan (*revocation*), terlindung dari pencurian database (*token hash storage*), dan terlindung dari serangan *cross-origin* (CSRF).
