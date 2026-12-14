import { NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  listIndicatorsQuerySchema,
  searchParamsToObject,
} from "@/lib/api/analyses-schema";
import {
  notFoundProblem,
  parseAnalysisId,
  prismaErrorToProblem,
  validationProblem,
} from "@/lib/api/problem";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/v1/analyses/[id]/indicators
 * Mengambil daftar AnalysisIndicator yang berelasi dengan Analysis [id].
 * Memvalidasi UUID induk, keberadaan Analysis induk (404), serta query filter & pagination.
 */
export async function GET(request: Request, { params }: RouteContext) {
  const { id: rawId } = await params;
  const instance = `/api/v1/analyses/${rawId}/indicators`;

  const idResult = parseAnalysisId(rawId, instance);
  if (!idResult.ok) {
    return idResult.response;
  }

  const url = new URL(request.url);
  const rawQuery = searchParamsToObject(url.searchParams);
  const parsedQuery = listIndicatorsQuerySchema.safeParse(rawQuery);
  if (!parsedQuery.success) {
    return validationProblem(parsedQuery.error, {
      status: 400,
      detail: "Parameter query untuk daftar indikator tidak valid.",
      instance,
    });
  }

  try {
    const parentAnalysis = await prisma.analysis.findUnique({
      where: { id: idResult.id },
      select: {
        id: true,
      },
    });

    if (!parentAnalysis) {
      return notFoundProblem("Data analisis induk tidak ditemukan.", instance);
    }

    const { page, limit, type, isAlert } = parsedQuery.data;
    const where: Prisma.AnalysisIndicatorWhereInput = {
      analysisId: idResult.id,
      ...(type ? { type: { equals: type, mode: "insensitive" } } : {}),
      ...(isAlert !== undefined ? { isAlert } : {}),
    };

    const skip = (page - 1) * limit;

    const [indicators, total] = await prisma.$transaction([
      prisma.analysisIndicator.findMany({
        where,
        orderBy: { createdAt: "asc" },
        skip,
        take: limit,
      }),
      prisma.analysisIndicator.count({ where }),
    ]);

    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

    return NextResponse.json(
      {
        data: indicators,
        meta: {
          analysisId: idResult.id,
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
    console.error("Error GET /api/v1/analyses/[id]/indicators:", error);
    return prismaErrorToProblem(error, instance);
  }
}
