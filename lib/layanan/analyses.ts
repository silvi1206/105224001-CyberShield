import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";

export interface IndicatorPublik {
  id: string;
  type: string;
  status: string;
  isAlert: boolean;
  detail: string;
}

export interface AnalysisPublik {
  id: string;
  url: string;
  riskScore: number;
  isSafe: boolean;
  recommendation: string;
  sha256: string;
  hmac: string;
  createdAt: string;
  indicators: IndicatorPublik[];
}

export interface DaftarAnalysesPublikResult {
  items: AnalysisPublik[];
  diambilPada: string;
}

/**
 * Mengambil seluruh data publik Analysis (urut berdasarkan id) dengan Cache Components.
 * Di-cache memakai profil "hours" dan tag "analyses" yang dapat diinvalidasi lewat revalidateTag.
 */
export async function daftarAnalysesPublik(): Promise<DaftarAnalysesPublikResult> {
  "use cache";
  cacheLife("hours");
  cacheTag("analyses");

  const records = await prisma.analysis.findMany({
    orderBy: { id: "asc" },
    include: {
      indicators: {
        orderBy: { createdAt: "asc" },
      },
    },
  });

  const items: AnalysisPublik[] = records.map((rec) => ({
    id: rec.id,
    url: rec.url,
    riskScore: rec.riskScore,
    isSafe: rec.isSafe,
    recommendation: rec.recommendation,
    sha256: rec.sha256,
    hmac: rec.hmac,
    createdAt: rec.createdAt.toISOString(),
    indicators: rec.indicators.map((ind) => ({
      id: ind.id,
      type: ind.type,
      status: ind.status,
      isAlert: ind.isAlert,
      detail: ind.detail,
    })),
  }));

  return {
    items,
    diambilPada: new Date().toISOString(),
  };
}
