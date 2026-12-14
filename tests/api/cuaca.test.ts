import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/eksternal/cuaca", () => ({
  ambilCuaca: vi.fn(),
}));

import { ambilCuaca } from "@/lib/eksternal/cuaca";
import { GET } from "@/app/api/v1/cuaca/route";

describe("Route Handler GET /api/v1/cuaca", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("mengembalikan 200 dengan Cache-Control: no-store dan body sesuai nilai tiruan", async () => {
    const dataTiruan = { suhuC: 31.2, waktu: "2026-10-16T15:30" };
    vi.mocked(ambilCuaca).mockResolvedValueOnce(dataTiruan);

    const res = await GET();

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual(dataTiruan);
  });

  it("mengembalikan 503 dengan Content-Type application/problem+json saat ambilCuaca mengembalikan null", async () => {
    vi.mocked(ambilCuaca).mockResolvedValueOnce(null);

    const res = await GET();

    expect(res.status).toBe(503);
    expect(res.headers.get("content-type")).toContain(
      "application/problem+json"
    );

    const body = await res.json();
    expect(body).toMatchObject({
      status: 503,
      title: "Service Unavailable",
      detail: "Layanan cuaca belum dapat dihubungi. Coba lagi beberapa saat.",
    });
  });
});
