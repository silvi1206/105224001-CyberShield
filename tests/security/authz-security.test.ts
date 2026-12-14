import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));

import { prisma } from "@/lib/prisma";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import {
  _setTestSessionCookie,
  createDatabaseSession,
  getAuthContext,
  hashSessionToken,
  validateSessionToken,
} from "@/lib/auth/session";
import {
  createAnalysisAction,
  deleteAnalysisAction,
  getAnalysisByIdAction,
  updateAnalysisAction,
} from "@/app/actions/analysis";
import {
  createIndicatorAction,
  getIndicatorByIdAction,
} from "@/app/actions/indicators";
import { logoutAction, revokeUserSessionsAction } from "@/app/actions/auth";
import { POST as postAnalysisApi } from "@/app/api/analysis/route";
import {
  DELETE as deleteAnalysisApi,
  GET as getAnalysisApi,
  PATCH as patchAnalysisApi,
} from "@/app/api/analysis/[id]/route";

function assertTestDatabase() {
  const dbUrl = process.env.DATABASE_URL ?? "";
  if (!dbUrl.includes("produk_test")) {
    throw new Error(
      `Pengaman aktif: DATABASE_URL wajib mengarah ke produk_test, bukan "${dbUrl}".`
    );
  }
}

const VALID_PAYLOAD = {
  url: "http://verifikasi-hadiah-kilat.xyz/login.php",
  riskScore: 85,
  isSafe: false,
  recommendation: "JANGAN KLIK! Tautan sintetis terindikasi phishing.",
  sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  hmac: "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90",
  encryptedNotes: "Catatan investigasi privat pengguna A.",
};

describe("Pengujian Keamanan Aplikasi — Autentikasi, RBAC, IDOR, Sesi & CSRF (PAW Tugas 3 Bagian B)", () => {
  const createdUserIds: string[] = [];
  const createdAnalysisIds: string[] = [];

  let userAId = "";
  let userBId = "";
  let adminId = "";
  let userAToken = "";
  let userBToken = "";
  let adminToken = "";

  let analysisAId = "";
  let indicatorAId = "";
  let analysisBId = "";
  let indicatorBId = "";
  let legacyAnalysisId = "";

  beforeEach(async () => {
    assertTestDatabase();
    _setTestSessionCookie(null);

    const suffix = `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
    const passHash = await hashPassword("SintetisKuat!2026");

    const userA = await prisma.user.create({
      data: {
        name: "Synthetic User A",
        email: `sec-user-a-${suffix}@test.local`,
        passwordHash: passHash,
        role: "user",
      },
    });
    const userB = await prisma.user.create({
      data: {
        name: "Synthetic User B",
        email: `sec-user-b-${suffix}@test.local`,
        passwordHash: passHash,
        role: "user",
      },
    });
    const admin = await prisma.user.create({
      data: {
        name: "Synthetic Admin",
        email: `sec-admin-${suffix}@test.local`,
        passwordHash: passHash,
        role: "admin",
      },
    });

    userAId = userA.id;
    userBId = userB.id;
    adminId = admin.id;
    createdUserIds.push(userAId, userBId, adminId);

    userAToken = (await createDatabaseSession(userAId)).rawToken;
    userBToken = (await createDatabaseSession(userBId)).rawToken;
    adminToken = (await createDatabaseSession(adminId)).rawToken;

    const analysisA = await prisma.analysis.create({
      data: {
        url: "https://target-user-a.example.org/login",
        riskScore: 40,
        isSafe: false,
        recommendation: "Perlu kewaspadaan.",
        sha256: "1".repeat(64),
        hmac: "2".repeat(64),
        userId: userAId,
        indicators: {
          create: {
            type: "domain",
            status: "Waspada",
            isAlert: true,
            detail: "Indikator privat milik User A",
          },
        },
      },
      include: { indicators: true },
    });
    analysisAId = analysisA.id;
    indicatorAId = analysisA.indicators[0].id;

    const analysisB = await prisma.analysis.create({
      data: {
        url: "https://target-user-b.example.org/rahasia",
        riskScore: 90,
        isSafe: false,
        recommendation: "Tautan berbahaya milik User B.",
        sha256: "3".repeat(64),
        hmac: "4".repeat(64),
        userId: userBId,
        indicators: {
          create: {
            type: "keyword",
            status: "Bahaya",
            isAlert: true,
            detail: "Indikator privat milik User B",
          },
        },
      },
      include: { indicators: true },
    });
    analysisBId = analysisB.id;
    indicatorBId = analysisB.indicators[0].id;

    const legacy = await prisma.analysis.create({
      data: {
        url: "https://legacy-record.example.org/publik",
        riskScore: 10,
        isSafe: true,
        recommendation: "Data warisan tanpa pemilik.",
        sha256: "5".repeat(64),
        hmac: "6".repeat(64),
        userId: null,
      },
    });
    legacyAnalysisId = legacy.id;

    createdAnalysisIds.push(analysisAId, analysisBId, legacyAnalysisId);
  });

  afterEach(() => {
    _setTestSessionCookie(null);
  });

  afterAll(async () => {
    assertTestDatabase();
    _setTestSessionCookie(null);

    if (createdAnalysisIds.length > 0) {
      await prisma.analysisIndicator.deleteMany({
        where: { analysisId: { in: createdAnalysisIds } },
      });
      await prisma.analysis.deleteMany({
        where: { id: { in: createdAnalysisIds } },
      });
    }

    if (createdUserIds.length > 0) {
      await prisma.session.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }

    await prisma.$disconnect();
  });

  it("SEC-01: Guest (tanpa sesi) ditolak 403 saat membuat analisis melalui API maupun Server Action", async () => {
    _setTestSessionCookie(null);

    const actionRes = await createAnalysisAction(VALID_PAYLOAD);
    expect(actionRes.success).toBe(false);
    expect(actionRes.message).toContain("403");

    const apiReq = new Request("http://localhost:3000/api/analysis", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "http://localhost:3000",
      },
      body: JSON.stringify(VALID_PAYLOAD),
    });
    const apiRes = await postAnalysisApi(apiReq);
    expect(apiRes.status).toBe(403);
  });

  it("SEC-02: Guest ditolak membaca Analysis privat dan AnalysisIndicator privat milik User A", async () => {
    _setTestSessionCookie(null);

    const apiRes = await getAnalysisApi(
      new Request(`http://localhost:3000/api/analysis/${analysisAId}`),
      { params: Promise.resolve({ id: analysisAId }) }
    );
    expect(apiRes.status).toBe(403);

    const indRes = await getIndicatorByIdAction(indicatorAId);
    expect(indRes.success).toBe(false);
    expect(indRes.message).toContain("403");
  });

  it("SEC-03: Wrong Role — User biasa ditolak mengakses operasi khusus Admin (PATCH/DELETE/Indicator/Revoke)", async () => {
    _setTestSessionCookie(userAToken);

    const patchRes = await patchAnalysisApi(
      new Request(`http://localhost:3000/api/analysis/${analysisAId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://localhost:3000",
        },
        body: JSON.stringify({ riskScore: 0 }),
      }),
      { params: Promise.resolve({ id: analysisAId }) }
    );
    expect(patchRes.status).toBe(403);

    const deleteRes = await deleteAnalysisApi(
      new Request(`http://localhost:3000/api/analysis/${analysisAId}`, {
        method: "DELETE",
        headers: { Origin: "http://localhost:3000" },
      }),
      { params: Promise.resolve({ id: analysisAId }) }
    );
    expect(deleteRes.status).toBe(403);

    const updateActionRes = await updateAnalysisAction(analysisAId, {
      riskScore: 0,
    });
    expect(updateActionRes.success).toBe(false);
    expect(updateActionRes.message).toContain("403");

    const deleteActionRes = await deleteAnalysisAction(analysisAId);
    expect(deleteActionRes.success).toBe(false);
    expect(deleteActionRes.message).toContain("403");

    const createIndRes = await createIndicatorAction({
      analysisId: analysisAId,
      type: "protocol",
      status: "Aman",
      isAlert: false,
      detail: "Percobaan eskalasi hak akses user biasa",
    });
    expect(createIndRes.success).toBe(false);
    expect(createIndRes.message).toContain("403");

    const revokeRes = await revokeUserSessionsAction(userBId);
    expect(revokeRes.success).toBe(false);
    expect(revokeRes.message).toContain("403");
  });

  it("SEC-04: Proteksi IDOR — User A dapat membaca data miliknya, namun ditolak membaca Analysis & Indicator milik User B", async () => {
    _setTestSessionCookie(userAToken);

    // Milik sendiri -> diizinkan
    const ownApiRes = await getAnalysisApi(
      new Request(`http://localhost:3000/api/analysis/${analysisAId}`),
      { params: Promise.resolve({ id: analysisAId }) }
    );
    expect(ownApiRes.status).toBe(200);

    const ownIndRes = await getIndicatorByIdAction(indicatorAId);
    expect(ownIndRes.success).toBe(true);

    // Milik User B -> ditolak 403 (IDOR blocked)
    const crossApiRes = await getAnalysisApi(
      new Request(`http://localhost:3000/api/analysis/${analysisBId}`),
      { params: Promise.resolve({ id: analysisBId }) }
    );
    expect(crossApiRes.status).toBe(403);

    const crossActionRes = await getAnalysisByIdAction(analysisBId);
    expect(crossActionRes.success).toBe(false);
    expect(crossActionRes.message).toContain("403");

    const crossIndRes = await getIndicatorByIdAction(indicatorBId);
    expect(crossIndRes.success).toBe(false);
    expect(crossIndRes.message).toContain("403");
  });

  it("SEC-05: Isolasi data warisan (userId = null) — User biasa ditolak, Admin diizinkan", async () => {
    _setTestSessionCookie(userAToken);
    const userRes = await getAnalysisApi(
      new Request(`http://localhost:3000/api/analysis/${legacyAnalysisId}`),
      { params: Promise.resolve({ id: legacyAnalysisId }) }
    );
    expect(userRes.status).toBe(403);

    _setTestSessionCookie(adminToken);
    const adminRes = await getAnalysisApi(
      new Request(`http://localhost:3000/api/analysis/${legacyAnalysisId}`),
      { params: Promise.resolve({ id: legacyAnalysisId }) }
    );
    expect(adminRes.status).toBe(200);
  });

  it("SEC-06: Admin terautentikasi dapat membaca data lintas pemilik, memperbarui, dan mencabut sesi User B", async () => {
    _setTestSessionCookie(adminToken);

    const readB = await getAnalysisApi(
      new Request(`http://localhost:3000/api/analysis/${analysisBId}`),
      { params: Promise.resolve({ id: analysisBId }) }
    );
    expect(readB.status).toBe(200);

    const patchB = await patchAnalysisApi(
      new Request(`http://localhost:3000/api/analysis/${analysisBId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Origin: "http://localhost:3000",
        },
        body: JSON.stringify({ riskScore: 75 }),
      }),
      { params: Promise.resolve({ id: analysisBId }) }
    );
    expect(patchB.status).toBe(200);

    const revokeRes = await revokeUserSessionsAction(userBId);
    expect(revokeRes.success).toBe(true);
    expect(revokeRes.data?.revokedCount).toBeGreaterThanOrEqual(1);

    // Token User B langsung ditolak pasca dicabut Admin
    expect(await validateSessionToken(userBToken)).toBeNull();
  });

  it("SEC-07: Sesi server-side menyimpan SHA-256 hash (bukan raw token), logout mencabut di DB, dan token palsu ditolak", async () => {
    // Pastikan database menyimpan hash, bukan raw token
    const sessionRow = await prisma.session.findUnique({
      where: { tokenHash: hashSessionToken(userAToken) },
    });
    expect(sessionRow).not.toBeNull();
    expect(sessionRow?.tokenHash).not.toBe(userAToken);

    // Token valid terbaca sebagai userA
    _setTestSessionCookie(userAToken);
    expect((await getAuthContext()).role).toBe("user");

    // Logout mencabut sesi di PostgreSQL
    const outRes = await logoutAction();
    expect(outRes.success).toBe(true);

    // Replay token lama langsung ditolak fail-closed
    expect(await validateSessionToken(userAToken)).toBeNull();
    _setTestSessionCookie(userAToken);
    expect((await getAuthContext()).role).toBe("guest");

    // Token palsu / format korup ditolak
    expect(await validateSessionToken("forged-token-not-64-hex")).toBeNull();
  });

  it("SEC-08: Proteksi CSRF menolak mutasi cross-origin dan mutasi tanpa Origin/Referer dengan 403", async () => {
    _setTestSessionCookie(adminToken);

    const crossOriginReq = new Request("http://localhost:3000/api/analysis", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://evil-attacker.example",
      },
      body: JSON.stringify(VALID_PAYLOAD),
    });
    const crossRes = await postAnalysisApi(crossOriginReq);
    expect(crossRes.status).toBe(403);

    const missingOriginReq = new Request(
      `http://localhost:3000/api/analysis/${analysisAId}`,
      {
        method: "DELETE",
      }
    );
    const missingRes = await deleteAnalysisApi(missingOriginReq, {
      params: Promise.resolve({ id: analysisAId }),
    });
    expect(missingRes.status).toBe(403);
  });

  it("SEC-09: Hashing sandi Scrypt memakai salt acak unik per pemanggilan dan memverifikasi secara timing-safe", async () => {
    const h1 = await hashPassword("RahasiaSintetis#2026");
    const h2 = await hashPassword("RahasiaSintetis#2026");

    expect(h1).not.toBe(h2);
    expect(await verifyPassword("RahasiaSintetis#2026", h1)).toBe(true);
    expect(await verifyPassword("SandiSalah#2026", h1)).toBe(false);
  });
});
