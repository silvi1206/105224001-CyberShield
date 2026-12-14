import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));

import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { GET, POST } from "@/app/api/v1/analyses/route";

const VALID_PAYLOAD = {
  url: "http://verifikasi-hadiah-kilat.xyz/login.php",
  riskScore: 85,
  isSafe: false,
  recommendation: "Hindari membuka tautan ini karena terindikasi phishing.",
  sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  hmac: "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90",
  encryptedNotes: "Catatan sintetis untuk uji POST /api/v1/analyses.",
};

function assertTestDatabase() {
  const dbUrl = process.env.DATABASE_URL ?? "";
  if (!dbUrl.includes("produk_test")) {
    throw new Error(
      `Pengaman aktif: DATABASE_URL harus mengarah ke produk_test, bukan "${dbUrl}".`
    );
  }
}

describe("Route Handler /api/v1/analyses", () => {
  let seededId = "";

  beforeEach(async () => {
    assertTestDatabase();
    vi.clearAllMocks();

    await prisma.analysisIndicator.deleteMany();
    await prisma.analysis.deleteMany();

    const created = await prisma.analysis.create({
      data: {
        url: "https://contoh-aman-uji.example.org/beranda",
        riskScore: 10,
        isSafe: true,
        recommendation: "Tautan uji sintetis dalam kondisi aman.",
        sha256:
          "1111111111111111111111111111111111111111111111111111111111111111",
        hmac: "2222222222222222222222222222222222222222222222222222222222222222",
      },
    });
    seededId = created.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("GET /api/v1/analyses mengembalikan 200 dengan 1 data sintetis dan metadata paginasi", async () => {
    const req = new Request("http://localhost:3000/api/v1/analyses");
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");

    const body = await res.json();
    expect(Array.isArray(body.data)).toBe(true);
    expect(body.data).toHaveLength(1);
    expect(body.data[0].id).toBe(seededId);
    expect(body.data[0].url).toBe("https://contoh-aman-uji.example.org/beranda");
    expect(body.meta).toMatchObject({
      page: 1,
      limit: 10,
      total: 1,
      totalPages: 1,
      hasNextPage: false,
      hasPrevPage: false,
    });
  });

  it.each([
    {
      kasus: "batas melebihi maksimum (500)",
      query: "?batas=500",
    },
    {
      kasus: "isSafe di luar pilihan true/false",
      query: "?isSafe=mungkin",
    },
    {
      kasus: "sortBy di luar enum createdAt|riskScore|url",
      query: "?sortBy=tidakAda",
    },
  ])(
    "GET /api/v1/analyses menolak query tidak valid ($kasus) dengan 400 Problem Details",
    async ({ query }) => {
      const req = new Request(`http://localhost:3000/api/v1/analyses${query}`);
      const res = await GET(req);

      expect(res.status).toBe(400);
      expect(res.headers.get("content-type")).toContain(
        "application/problem+json"
      );

      const body = await res.json();
      expect(body.status).toBe(400);
      expect(body.type).toBeTruthy();
      expect(body.title).toBeTruthy();
      expect(body.detail).toBeTruthy();
    }
  );

  it("POST /api/v1/analyses mengembalikan 201, header Location valid, dan memanggil revalidateTag", async () => {
    const req = new Request("http://localhost:3000/api/v1/analyses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(VALID_PAYLOAD),
    });

    const res = await POST(req);

    expect(res.status).toBe(201);
    const location = res.headers.get("location");
    expect(location).toMatch(
      /^\/api\/v1\/analyses\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );

    const body = await res.json();
    expect(body.data.url).toBe(VALID_PAYLOAD.url);
    expect(body.data.riskScore).toBe(VALID_PAYLOAD.riskScore);
    expect(body.data.encryptedNotes).toBe(VALID_PAYLOAD.encryptedNotes);
    expect(location).toBe(`/api/v1/analyses/${body.data.id}`);
    expect(revalidateTag).toHaveBeenCalledTimes(1);
    expect(revalidateTag).toHaveBeenCalledWith("analyses", "max");
  });

  it.each([
    {
      nama: "JSON rusak",
      rawBody: "{json-rusak",
      expectedStatus: 400,
    },
    {
      nama: "field wajib kosong",
      rawBody: JSON.stringify({
        ...VALID_PAYLOAD,
        recommendation: "",
        sha256: "",
        hmac: "",
      }),
      expectedStatus: 422,
    },
    {
      nama: "nilai protokol url dan riskScore di luar pilihan/rentang valid",
      rawBody: JSON.stringify({
        ...VALID_PAYLOAD,
        url: "ftp://bukan-http.example.org/file",
        riskScore: 150,
      }),
      expectedStatus: 422,
    },
    {
      nama: "field tak dikenal melanggar additionalProperties: false",
      rawBody: JSON.stringify({
        ...VALID_PAYLOAD,
        kategoriTakDikenal: "ilegal",
      }),
      expectedStatus: 422,
    },
  ])(
    "POST /api/v1/analyses menolak $nama dengan status $expectedStatus tanpa revalidateTag",
    async ({ rawBody, expectedStatus }) => {
      const req = new Request("http://localhost:3000/api/v1/analyses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: rawBody,
      });

      const res = await POST(req);

      expect(res.status).toBe(expectedStatus);
      expect(res.headers.get("content-type")).toContain(
        "application/problem+json"
      );

      const body = await res.json();
      expect(body.status).toBe(expectedStatus);
      expect(body.type).toBeTruthy();
      expect(body.title).toBeTruthy();
      expect(body.detail).toBeTruthy();
      expect(revalidateTag).not.toHaveBeenCalled();
    }
  );
});
