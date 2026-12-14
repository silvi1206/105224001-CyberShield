import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { encryptNote, decryptNote } from "@/lib/crypto/aead";
import { getAuthContext } from "@/lib/auth/session";
import {
  createAnalysisApiSchema,
  listAnalysesQuerySchema,
  searchParamsToObject,
} from "@/lib/api/analyses-schema";
import {
  prismaErrorToProblem,
  readJsonBody,
  validationProblem,
} from "@/lib/api/problem";

const COLLECTION_PATH = "/api/v1/analyses";

function revalidateAnalysesTag() {
  try {
    revalidateTag("analyses", "max");
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes("static generation store") ||
        err.message.includes("incrementalCache"))
    ) {
      return;
    }
    throw err;
  }
}

/**
 * GET /api/v1/analyses
 * Mengambil koleksi analisis URL dengan validasi query Zod (halaman/page, batas/limit maks 50,
 * filter sesuai model), paginasi, dan metadata total melalui transaksi Prisma.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const rawQuery = searchParamsToObject(url.searchParams);

  const parsedQuery = listAnalysesQuerySchema.safeParse(rawQuery);
  if (!parsedQuery.success) {
    return validationProblem(parsedQuery.error, {
      status: 400,
      detail: "Parameter query untuk daftar analisis tidak valid.",
      instance: COLLECTION_PATH,
    });
  }

  const { page, limit, isSafe, minRiskScore, maxRiskScore, q, sortBy, sortOrder } =
    parsedQuery.data;

  const where: Prisma.AnalysisWhereInput = {};

  if (isSafe !== undefined) {
    where.isSafe = isSafe;
  }

  if (minRiskScore !== undefined || maxRiskScore !== undefined) {
    where.riskScore = {
      ...(minRiskScore !== undefined ? { gte: minRiskScore } : {}),
      ...(maxRiskScore !== undefined ? { lte: maxRiskScore } : {}),
    };
  }

  if (q) {
    where.OR = [
      { url: { contains: q, mode: "insensitive" } },
      { recommendation: { contains: q, mode: "insensitive" } },
    ];
  }

  const skip = (page - 1) * limit;
  const orderBy: Prisma.AnalysisOrderByWithRelationInput = {
    [sortBy]: sortOrder,
  };

  try {
    const [records, total] = await prisma.$transaction([
      prisma.analysis.findMany({
        where,
        orderBy,
        skip,
        take: limit,
        include: {
          indicators: {
            orderBy: { createdAt: "asc" },
          },
        },
      }),
      prisma.analysis.count({ where }),
    ]);

    const processed = await Promise.all(
      records.map(async (item) => {
        let note: string | null = null;
        if (item.encryptedNotes) {
          try {
            note = await decryptNote(item.encryptedNotes, item.id);
          } catch {
            note = "[Gagal Dekripsi: Format Tidak Valid / Belum Dimigrasi]";
          }
        }

        return {
          ...item,
          encryptedNotes: note,
        };
      })
    );

    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

    return NextResponse.json(
      {
        data: processed,
        meta: {
          page,
          limit,
          total,
          totalPages,
          hasNextPage: page < totalPages,
          hasPrevPage: page > 1,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error GET /api/v1/analyses:", error);
    return prismaErrorToProblem(error, COLLECTION_PATH);
  }
}

/**
 * POST /api/v1/analyses
 * Membuat record analisis URL baru (beserta indikator opsional) dengan
 * validasi JSON (400), validasi Zod (422), enkripsi AEAD, dan respons 201 + Location.
 */
export async function POST(request: Request) {
  const bodyResult = await readJsonBody(request, COLLECTION_PATH);
  if (!bodyResult.ok) {
    return bodyResult.response;
  }

  const parsedBody = createAnalysisApiSchema.safeParse(bodyResult.data);
  if (!parsedBody.success) {
    return validationProblem(parsedBody.error, {
      status: 422,
      detail: "Validasi body permintaan gagal. Periksa kembali field yang dikirim.",
      instance: COLLECTION_PATH,
    });
  }

  try {
    const auth = await getAuthContext();
    const {
      url,
      riskScore,
      isSafe,
      recommendation,
      sha256,
      hmac,
      encryptedNotes,
      indicators,
    } = parsedBody.data;

    const analysisId = crypto.randomUUID();
    const normalizedNotes =
      encryptedNotes && encryptedNotes.trim() ? encryptedNotes.trim() : null;
    const cipherNotes = normalizedNotes
      ? await encryptNote(normalizedNotes, analysisId)
      : null;

    const created = await prisma.analysis.create({
      data: {
        id: analysisId,
        url,
        riskScore: Math.round(riskScore),
        isSafe,
        recommendation,
        sha256,
        hmac,
        encryptedNotes: cipherNotes,
        userId: auth.userId && auth.userId !== "test-admin-id" ? auth.userId : null,
        indicators:
          indicators && indicators.length > 0
            ? {
                create: indicators.map((ind) => ({
                  type: ind.type,
                  status: ind.status,
                  isAlert: ind.isAlert,
                  detail: ind.detail,
                })),
              }
            : undefined,
      },
      include: {
        indicators: {
          orderBy: { createdAt: "asc" },
        },
      },
    });

    revalidateAnalysesTag();

    const location = `${COLLECTION_PATH}/${created.id}`;

    return NextResponse.json(
      {
        data: {
          ...created,
          encryptedNotes: normalizedNotes,
        },
      },
      {
        status: 201,
        headers: {
          Location: location,
        },
      }
    );
  } catch (error) {
    console.error("Error POST /api/v1/analyses:", error);
    return prismaErrorToProblem(error, COLLECTION_PATH);
  }
}
