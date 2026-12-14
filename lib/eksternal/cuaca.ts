import "server-only";
import { z } from "zod";

const skemaCuaca = z.object({
  current: z.object({
    time: z.string(),
    temperature_2m: z.number(),
  }),
});

export type Cuaca = {
  suhuC: number;
  waktu: string;
};

/**
 * Mengambil data cuaca terkini dari layanan eksternal (default Open-Meteo).
 * Selalu berjalan di sisi server, memiliki batas waktu 3 detik, dan tidak pernah melempar galat.
 */
export async function ambilCuaca(
  lat = -6.23,
  lon = 106.78
): Promise<Cuaca | null> {
  try {
    const url = new URL(
      process.env.CUACA_API_URL ?? "https://api.open-meteo.com/v1/forecast"
    );
    url.searchParams.set("latitude", String(lat));
    url.searchParams.set("longitude", String(lon));
    url.searchParams.set("current", "temperature_2m");
    url.searchParams.set("timezone", "Asia/Jakarta");

    const res = await fetch(url, {
      signal: AbortSignal.timeout(3000),
    });

    if (!res.ok) {
      console.error("cuaca: status", res.status);
      return null;
    }

    const data: unknown = await res.json();
    const parsed = skemaCuaca.safeParse(data);
    if (!parsed.success) {
      console.error("cuaca: format respons berubah");
      return null;
    }

    return {
      suhuC: parsed.data.current.temperature_2m,
      waktu: parsed.data.current.time,
    };
  } catch (err) {
    const namaGalat = err instanceof Error ? err.name : String(err);
    console.error("cuaca: gagal", namaGalat);
    return null;
  }
}
