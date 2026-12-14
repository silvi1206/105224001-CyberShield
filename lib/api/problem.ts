import { NextResponse } from "next/server";
import type { ZodError } from "zod";
import { analysisIdSchema } from "@/lib/api/analyses-schema";

export const PROBLEM_CONTENT_TYPE = "application/problem+json";

export const PROBLEM_TYPES = {
  INVALID_JSON: "https://cybershield.local/problems/invalid-json",
  INVALID_PARAMETER: "https://cybershield.local/problems/invalid-parameter",
  VALIDATION_ERROR: "https://cybershield.local/problems/validation-error",
  UNAUTHORIZED: "https://cybershield.local/problems/unauthorized",
  FORBIDDEN: "https://cybershield.local/problems/forbidden",
  NOT_FOUND: "https://cybershield.local/problems/not-found",
  CONFLICT: "https://cybershield.local/problems/conflict",
  INTERNAL_ERROR: "https://cybershield.local/problems/internal-error",
  SERVICE_UNAVAILABLE: "https://cybershield.local/problems/service-unavailable",
} as const;

export interface ProblemFieldError {
  field: string;
  message: string;
  code?: string;
}

/**
 * Struktur respons error sesuai RFC 9457 (Problem Details for HTTP APIs).
 */
export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance?: string;
  errors?: ProblemFieldError[];
}

/**
 * Membentuk NextResponse dengan Content-Type: application/problem+json.
 */
export function problemResponse(
  problem: ProblemDetails,
  headers?: HeadersInit
): NextResponse<ProblemDetails> {
  const responseHeaders = new Headers(headers);
  responseHeaders.set("Content-Type", PROBLEM_CONTENT_TYPE);

  const body: ProblemDetails = {
    type: problem.type,
    title: problem.title,
    status: problem.status,
    detail: problem.detail,
    ...(problem.instance ? { instance: problem.instance } : {}),
    ...(problem.errors && problem.errors.length > 0
      ? { errors: problem.errors }
      : {}),
  };

  return new NextResponse(JSON.stringify(body), {
    status: problem.status,
    headers: responseHeaders,
  }) as NextResponse<ProblemDetails>;
}

/**
 * Mengonversi ZodError menjadi daftar error per-field untuk extension member `errors`.
 */
export function formatZodErrors(error: ZodError): ProblemFieldError[] {
  return error.issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.join(".") : "_root",
    message: issue.message,
    code: issue.code,
  }));
}

/**
 * 400 Bad Request — Body JSON rusak atau tidak dapat diparse.
 */
export function invalidJsonProblem(
  instance?: string,
  detail = "Format JSON pada request body rusak atau tidak valid."
): NextResponse<ProblemDetails> {
  return problemResponse({
    type: PROBLEM_TYPES.INVALID_JSON,
    title: "Invalid JSON",
    status: 400,
    detail,
    instance,
  });
}

/**
 * 400 Bad Request — Parameter path atau query tidak valid.
 */
export function invalidParameterProblem(
  detail: string,
  options?: {
    instance?: string;
    errors?: ProblemFieldError[];
  }
): NextResponse<ProblemDetails> {
  return problemResponse({
    type: PROBLEM_TYPES.INVALID_PARAMETER,
    title: "Invalid Parameter",
    status: 400,
    detail,
    instance: options?.instance,
    errors: options?.errors,
  });
}

/**
 * 422 Unprocessable Content — Validasi isi (request body) gagal oleh Zod.
 */
export function validationProblem(
  error: ZodError,
  options?: {
    detail?: string;
    instance?: string;
    status?: 400 | 422;
  }
): NextResponse<ProblemDetails> {
  const status = options?.status ?? 422;
  return problemResponse({
    type:
      status === 400
        ? PROBLEM_TYPES.INVALID_PARAMETER
        : PROBLEM_TYPES.VALIDATION_ERROR,
    title: status === 400 ? "Invalid Parameter" : "Unprocessable Content",
    status,
    detail:
      options?.detail ??
      (status === 400
        ? "Parameter permintaan tidak valid."
        : "Validasi isi permintaan gagal. Periksa kembali field yang dikirim."),
    instance: options?.instance,
    errors: formatZodErrors(error),
  });
}

export function unauthorizedProblem(
  detail = "Autentikasi diperlukan untuk mengakses resource ini.",
  instance?: string
): NextResponse<ProblemDetails> {
  return problemResponse({
    type: PROBLEM_TYPES.UNAUTHORIZED,
    title: "Unauthorized",
    status: 401,
    detail,
    instance,
  });
}

export function forbiddenProblem(
  detail = "Anda tidak memiliki izin untuk mengakses atau memodifikasi resource ini.",
  instance?: string
): NextResponse<ProblemDetails> {
  return problemResponse({
    type: PROBLEM_TYPES.FORBIDDEN,
    title: "Forbidden",
    status: 403,
    detail,
    instance,
  });
}

export function notFoundProblem(
  detail = "Resource yang diminta tidak ditemukan.",
  instance?: string
): NextResponse<ProblemDetails> {
  return problemResponse({
    type: PROBLEM_TYPES.NOT_FOUND,
    title: "Not Found",
    status: 404,
    detail,
    instance,
  });
}

export function conflictProblem(
  detail = "Terjadi konflik data dengan kondisi resource saat ini.",
  instance?: string
): NextResponse<ProblemDetails> {
  return problemResponse({
    type: PROBLEM_TYPES.CONFLICT,
    title: "Conflict",
    status: 409,
    detail,
    instance,
  });
}

export function internalServerProblem(
  detail = "Terjadi kesalahan internal pada server.",
  instance?: string
): NextResponse<ProblemDetails> {
  return problemResponse({
    type: PROBLEM_TYPES.INTERNAL_ERROR,
    title: "Internal Server Error",
    status: 500,
    detail,
    instance,
  });
}

/**
 * Membaca dan memvalidasi JSON body dari Request secara aman.
 * Mengembalikan 400 Problem Details jika JSON rusak.
 */
export async function readJsonBody(
  request: Request,
  instance?: string
): Promise<
  | { ok: true; data: unknown }
  | { ok: false; response: NextResponse<ProblemDetails> }
> {
  try {
    const data: unknown = await request.json();
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: invalidJsonProblem(instance),
    };
  }
}

/**
 * Membaca dan memvalidasi path parameter ID sesuai tipe aktual model Analysis (UUID).
 * Mengembalikan 400 Problem Details jika format ID tidak valid.
 */
export function parseAnalysisId(
  rawId: string,
  instance?: string
):
  | { ok: true; id: string }
  | { ok: false; response: NextResponse<ProblemDetails> } {
  const parsed = analysisIdSchema.safeParse(rawId);
  if (!parsed.success) {
    return {
      ok: false,
      response: invalidParameterProblem("Format ID analisis tidak valid (harus UUID).", {
        instance,
        errors: [
          {
            field: "id",
            message: parsed.error.issues[0]?.message ?? "ID analisis tidak valid.",
            code: parsed.error.issues[0]?.code,
          },
        ],
      }),
    };
  }

  return { ok: true, id: parsed.data };
}

/**
 * Memetakan error kode Prisma yang umum ke respons Problem Details RFC 9457
 * tanpa membocorkan detail internal database.
 */
export function prismaErrorToProblem(
  error: unknown,
  instance?: string
): NextResponse<ProblemDetails> {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as { code: unknown }).code === "string"
  ) {
    const code = (error as { code: string }).code;
    if (code === "P2025") {
      return notFoundProblem("Data analisis tidak ditemukan.", instance);
    }
    if (code === "P2002") {
      return conflictProblem(
        "Data sudah ada dan melanggar batasan keunikan.",
        instance
      );
    }
    if (code === "P2003") {
      return problemResponse({
        type: PROBLEM_TYPES.VALIDATION_ERROR,
        title: "Unprocessable Content",
        status: 422,
        detail: "Referensi relasi data tidak valid.",
        instance,
      });
    }
  }

  return internalServerProblem(undefined, instance);
}
