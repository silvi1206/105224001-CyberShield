import { ambilCuaca } from "@/lib/eksternal/cuaca";
import { PROBLEM_TYPES, problemResponse } from "@/lib/api/problem";

const CUACA_PATH = "/api/v1/cuaca";

/**
 * GET /api/v1/cuaca
 * Proxy sisi server ke layanan cuaca eksternal dengan fail-safe 503 Problem Details.
 */
export async function GET() {
  const cuaca = await ambilCuaca();

  if (!cuaca) {
    return problemResponse({
      type: PROBLEM_TYPES.SERVICE_UNAVAILABLE,
      title: "Service Unavailable",
      status: 503,
      detail: "Layanan cuaca belum dapat dihubungi. Coba lagi beberapa saat.",
      instance: CUACA_PATH,
    });
  }

  return Response.json(cuaca, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
