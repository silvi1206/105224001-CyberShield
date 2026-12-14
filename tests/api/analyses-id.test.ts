import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));

import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { GET, PATCH, DELETE } from "@/app/api/v1/analyses/[id]/route";

const MISSING_UUID = "00000000-0000-4000-8000-000000000000";

function makeCtx(id: string) {
  return { params: Promise.resolve({ id }) };
}

function assertTestDatabase() {
  const dbUrl = process.env.DATABASE_URL ?? "";
  if (!dbUrl.includes("produk_test")) {
    throw new Error(
      `Pengaman aktif: DATABASE_URL harus mengarah ke produk_test, bukan "${dbUrl}".`
    );
  }
}

describe("Route Handler /api/v1/analyses/[id]", () => {
  let seededId = "";

  beforeEach(async () => {
    assertTestDatabase();
    vi.clearAllMocks();

    await prisma.analysisIndicator.deleteMany();
    await prisma.analysis.deleteMany();

    const created = await prisma.analysis.create({
      data: {
        url: "https://contoh-detail-uji.example.org/halaman",
        riskScore: 25,
        isSafe: true,
        recommendation: "Data sintetis awal untuk pengujian rute dinamis.",
        sha256:
          "3333333333333333333333333333333333333333333333333333333333333333",
        hmac: "4444444444444444444444444444444444444444444444444444444444444444",
      },
    });
    seededId = created.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("GET /api/v1/analyses/[id] mengembalikan 200 untuk UUID yang ada", async () => {
    const req = new Request(`http://localhost:3000/api/v1/analyses/${seededId}`);
    const res = await GET(req, makeCtx(seededId));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.id).toBe(seededId);
    expect(body.data.url).toBe("https://contoh-detail-uji.example.org/halaman");
    expect(body.data.riskScore).toBe(25);
  });

  it("GET /api/v1/analyses/[id] mengembalikan 400 Problem Details bila format id bukan UUID", async () => {
    const req = new Request("http://localhost:3000/api/v1/analyses/bukan-uuid");
    const res = await GET(req, makeCtx("bukan-uuid"));

    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain(
      "application/problem+json"
    );
    const body = await res.json();
    expect(body.status).toBe(400);
  });

  it("GET /api/v1/analyses/[id] mengembalikan 404 Problem Details bila UUID tidak ditemukan", async () => {
    const req = new Request(
      `http://localhost:3000/api/v1/analyses/${MISSING_UUID}`
    );
    const res = await GET(req, makeCtx(MISSING_UUID));

    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain(
      "application/problem+json"
    );
    const body = await res.json();
    expect(body.status).toBe(404);
  });

  it("PATCH /api/v1/analyses/[id] memperbarui parsial dengan 200 dan memanggil revalidateTag", async () => {
    const req = new Request(`http://localhost:3000/api/v1/analyses/${seededId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        riskScore: 60,
        isSafe: false,
        recommendation: "Skor risiko dinaikkan setelah evaluasi ulang.",
      }),
    });

    const res = await PATCH(req, makeCtx(seededId));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.riskScore).toBe(60);
    expect(body.data.isSafe).toBe(false);
    expect(body.data.recommendation).toBe(
      "Skor risiko dinaikkan setelah evaluasi ulang."
    );
    expect(revalidateTag).toHaveBeenCalledTimes(1);
    expect(revalidateTag).toHaveBeenCalledWith("analyses", "max");
  });

  it("PATCH /api/v1/analyses/[id] mengembalikan 422 Problem Details untuk body kosong {} tanpa revalidateTag", async () => {
    const req = new Request(`http://localhost:3000/api/v1/analyses/${seededId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });

    const res = await PATCH(req, makeCtx(seededId));

    expect(res.status).toBe(422);
    expect(res.headers.get("content-type")).toContain(
      "application/problem+json"
    );
    const body = await res.json();
    expect(body.status).toBe(422);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("PATCH /api/v1/analyses/[id] mengembalikan 404 Problem Details bila UUID tidak ditemukan", async () => {
    const req = new Request(
      `http://localhost:3000/api/v1/analyses/${MISSING_UUID}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ riskScore: 50 }),
      }
    );

    const res = await PATCH(req, makeCtx(MISSING_UUID));

    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain(
      "application/problem+json"
    );
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("DELETE /api/v1/analyses/[id] mengembalikan 204, memanggil revalidateTag, lalu GET berikutnya 404", async () => {
    const delReq = new Request(
      `http://localhost:3000/api/v1/analyses/${seededId}`,
      { method: "DELETE" }
    );
    const delRes = await DELETE(delReq, makeCtx(seededId));

    expect(delRes.status).toBe(204);
    expect(await delRes.text()).toBe("");
    expect(revalidateTag).toHaveBeenCalledTimes(1);
    expect(revalidateTag).toHaveBeenCalledWith("analyses", "max");

    const getReq = new Request(
      `http://localhost:3000/api/v1/analyses/${seededId}`
    );
    const getRes = await GET(getReq, makeCtx(seededId));
    expect(getRes.status).toBe(404);
    expect(getRes.headers.get("content-type")).toContain(
      "application/problem+json"
    );
  });

  it("DELETE /api/v1/analyses/[id] mengembalikan 404 Problem Details bila UUID tidak ditemukan", async () => {
    const req = new Request(
      `http://localhost:3000/api/v1/analyses/${MISSING_UUID}`,
      { method: "DELETE" }
    );
    const res = await DELETE(req, makeCtx(MISSING_UUID));

    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain(
      "application/problem+json"
    );
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("DELETE /api/v1/analyses/[id] mengembalikan 409 Conflict bila masih memiliki relasi indikator", async () => {
    await prisma.analysisIndicator.create({
      data: {
        analysisId: seededId,
        type: "PROTOCOL",
        status: "HTTPS",
        isAlert: false,
        detail: "Indikator relasi uji untuk verifikasi 409 Conflict.",
      },
    });

    const req = new Request(
      `http://localhost:3000/api/v1/analyses/${seededId}`,
      { method: "DELETE" }
    );
    const res = await DELETE(req, makeCtx(seededId));

    expect(res.status).toBe(409);
    expect(res.headers.get("content-type")).toContain(
      "application/problem+json"
    );
    const body = await res.json();
    expect(body.status).toBe(409);
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
