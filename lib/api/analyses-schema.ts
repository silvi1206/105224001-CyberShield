import { z } from "zod";
import {
  uuidSchema,
  createAnalysisSchema,
  updateAnalysisSchema,
} from "@/lib/validation";

/**
 * Helper parsing query boolean ketat ("true" | "false").
 * Menghindari z.coerce.boolean() karena Boolean("false") bernilai true di JavaScript.
 */
const queryBooleanSchema = z
  .enum(["true", "false"], {
    message: 'Nilai harus berupa "true" atau "false".',
  })
  .transform((val) => val === "true");

/**
 * Helper parsing bilangan bulat dari query string (menolak string kosong / NaN).
 */
const queryIntSchema = (min: number, max?: number) => {
  let numSchema = z
    .number({ message: "Harus berupa bilangan bulat yang valid." })
    .int("Harus berupa bilangan bulat.")
    .min(min, `Nilai minimal ${min}.`);

  if (max !== undefined) {
    numSchema = numSchema.max(max, `Nilai maksimal ${max}.`);
  }

  return z.preprocess((val) => {
    if (val === undefined || val === null) return undefined;
    if (typeof val === "number") return val;
    if (typeof val === "string" && /^-?\d+$/.test(val.trim())) {
      return Number(val.trim());
    }
    return Number.NaN;
  }, numSchema);
};

/**
 * Skema validasi path parameter ID untuk Analysis & AnalysisIndicator.
 * Mengikuti tipe aktual pada prisma/schema.prisma (@id @default(uuid()) @db.Uuid),
 * menggunakan ulang uuidSchema dari lib/validation.ts.
 */
export const analysisIdSchema = uuidSchema;

export const analysisIdParamSchema = z.object({
  id: analysisIdSchema,
});

export type AnalysisIdParam = z.infer<typeof analysisIdParamSchema>;

/**
 * Skema validasi body POST /api/v1/analyses.
 * Menggunakan ulang createAnalysisSchema dari lib/validation.ts dengan .strict()
 * agar properti tak dikenal ditolak.
 */
export const createAnalysisApiSchema = createAnalysisSchema.strict();

export type CreateAnalysisApiInput = z.infer<typeof createAnalysisApiSchema>;

/**
 * Skema validasi body PATCH /api/v1/analyses/[id].
 * Menggunakan ulang updateAnalysisSchema dari lib/validation.ts
 * (sudah .strict() dan mewajibkan minimal satu field).
 */
export const patchAnalysisApiSchema = updateAnalysisSchema;

export type PatchAnalysisApiInput = z.infer<typeof patchAnalysisApiSchema>;

/**
 * Skema validasi query string GET /api/v1/analyses.
 * Mendukung nama parameter bahasa Indonesia (`halaman`, `batas`) sesuai Modul 8
 * maupun bahasa Inggris (`page`, `limit`):
 * - halaman / page: halaman (>= 1, default 1)
 * - batas / limit: batas item per halaman (1..50, default 10)
 * - isSafe: filter status keamanan (true/false)
 * - minRiskScore / maxRiskScore: filter rentang skor risiko (0..100)
 * - q: pencarian substring pada url atau recommendation
 * - sortBy / sortOrder: pengurutan
 */
export const listAnalysesQuerySchema = z
  .object({
    page: queryIntSchema(1).optional(),
    halaman: queryIntSchema(1).optional(),
    limit: queryIntSchema(1, 50).optional(),
    batas: queryIntSchema(1, 50).optional(),
    isSafe: queryBooleanSchema.optional(),
    minRiskScore: queryIntSchema(0, 100).optional(),
    maxRiskScore: queryIntSchema(0, 100).optional(),
    q: z
      .string()
      .trim()
      .min(1, "Kata kunci pencarian tidak boleh kosong.")
      .max(200, "Kata kunci pencarian maksimal 200 karakter.")
      .optional(),
    sortBy: z
      .enum(["createdAt", "riskScore", "url"])
      .optional()
      .default("createdAt"),
    sortOrder: z.enum(["asc", "desc"]).optional().default("desc"),
  })
  .strict()
  .refine(
    (data) =>
      data.minRiskScore === undefined ||
      data.maxRiskScore === undefined ||
      data.minRiskScore <= data.maxRiskScore,
    {
      message: "minRiskScore tidak boleh lebih besar dari maxRiskScore.",
      path: ["minRiskScore"],
    }
  )
  .transform((data) => ({
    page: data.halaman ?? data.page ?? 1,
    limit: data.batas ?? data.limit ?? 10,
    isSafe: data.isSafe,
    minRiskScore: data.minRiskScore,
    maxRiskScore: data.maxRiskScore,
    q: data.q,
    sortBy: data.sortBy,
    sortOrder: data.sortOrder,
  }));

export type ListAnalysesQuery = z.infer<typeof listAnalysesQuerySchema>;

/**
 * Skema validasi query string GET /api/v1/analyses/[id]/indicators.
 * - halaman / page: halaman (>= 1, default 1)
 * - batas / limit: batas item per halaman (1..50, default 20)
 * - type: filter tipe indikator (mis. PROTOCOL, DOMAIN, KEYWORD, EXTENSION)
 * - isAlert: filter indikator yang memicu peringatan (true/false)
 */
export const listIndicatorsQuerySchema = z
  .object({
    page: queryIntSchema(1).optional(),
    halaman: queryIntSchema(1).optional(),
    limit: queryIntSchema(1, 50).optional(),
    batas: queryIntSchema(1, 50).optional(),
    type: z
      .string()
      .trim()
      .min(1, "Filter type tidak boleh kosong.")
      .max(50, "Filter type maksimal 50 karakter.")
      .optional(),
    isAlert: queryBooleanSchema.optional(),
  })
  .strict()
  .transform((data) => ({
    page: data.halaman ?? data.page ?? 1,
    limit: data.batas ?? data.limit ?? 20,
    type: data.type,
    isAlert: data.isAlert,
  }));

export type ListIndicatorsQuery = z.infer<typeof listIndicatorsQuerySchema>;

/**
 * Mengonversi URLSearchParams menjadi objek biasa
 * agar siap divalidasi oleh skema query Zod.
 */
export function searchParamsToObject(
  searchParams: URLSearchParams
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of searchParams.entries()) {
    result[key] = value;
  }
  return result;
}
