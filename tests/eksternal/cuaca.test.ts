import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ambilCuaca } from "@/lib/eksternal/cuaca";

function stubFetch(fn: (...args: Parameters<typeof fetch>) => ReturnType<typeof fetch>) {
  const fetchMock = vi.fn(fn);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("Wrapper layanan eksternal ambilCuaca (lib/eksternal/cuaca.ts)", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("mengembalikan { suhuC, waktu } pada respons valid dan memanggil URL berisi current=temperature_2m", async () => {
    const fetchMock = stubFetch(async () =>
      Response.json({
        current: {
          time: "2026-10-16T15:30",
          temperature_2m: 31.2,
        },
      })
    );

    const hasil = await ambilCuaca();

    expect(hasil).toEqual({
      suhuC: 31.2,
      waktu: "2026-10-16T15:30",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const dipanggilUrl = String(fetchMock.mock.calls[0][0]);
    expect(dipanggilUrl).toContain("current=temperature_2m");
  });

  it("mengembalikan null saat layanan eksternal merespons status 503", async () => {
    stubFetch(async () => new Response(null, { status: 503 }));

    const hasil = await ambilCuaca();

    expect(hasil).toBeNull();
  });

  it("mengembalikan null saat format respons berubah tidak sesuai skema Zod", async () => {
    stubFetch(async () =>
      Response.json({
        current: {
          temp: "panas",
        },
      })
    );

    const hasil = await ambilCuaca();

    expect(hasil).toBeNull();
  });

  it("mengembalikan null tanpa melempar galat saat fetch melempar TimeoutError", async () => {
    stubFetch(async () => {
      throw new DOMException("habis", "TimeoutError");
    });

    const hasil = await ambilCuaca();

    expect(hasil).toBeNull();
  });
});
