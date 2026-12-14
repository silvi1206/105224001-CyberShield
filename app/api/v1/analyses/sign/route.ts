import { NextResponse } from "next/server";
import { z } from "zod";
import { analyzeUrl } from "@/lib/url-analyzer";
import { sha256 } from "@/lib/crypto/hash";
import { signAnalysisReport } from "@/lib/crypto/signature";
import { urlSchema } from "@/lib/validation";

const signRequestSchema = z
  .object({
    url: urlSchema,
  })
  .strict();

/**
 * POST /api/v1/analyses/sign
 * Alur utama CyberShield dengan integrasi kriptografi kunci publik Ed25519:
 * 1. Memvalidasi masukan URL.
 * 2. Menjalankan engine analisis keamanan URL + fingerprint SHA-256.
 * 3. Menandatangani laporan kanonikal dengan kunci privat Ed25519 milik server.
 * 4. Mengembalikan laporan + tanda tangan digital yang dapat diverifikasi publik.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      {
        type: "https://cybershield.local/problems/invalid-json",
        title: "Invalid JSON",
        status: 400,
        detail: "Body permintaan harus berupa JSON yang valid.",
        instance: "/api/v1/analyses/sign",
      },
      {
        status: 400,
        headers: { "Content-Type": "application/problem+json" },
      }
    );
  }

  const parsed = signRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        type: "https://cybershield.local/problems/validation-error",
        title: "Unprocessable Content",
        status: 422,
        detail: "URL tidak valid. Wajib menggunakan skema http:// atau https://.",
        instance: "/api/v1/analyses/sign",
        errors: parsed.error.issues.map((issue) => ({
          field: issue.path.join(".") || "_root",
          message: issue.message,
        })),
      },
      {
        status: 422,
        headers: { "Content-Type": "application/problem+json" },
      }
    );
  }

  const analysis = analyzeUrl(parsed.data.url);
  const fingerprint = await sha256(analysis.url);

  const report = {
    url: analysis.url,
    riskScore: analysis.riskScore,
    isSafe: analysis.isSafe,
    recommendation: analysis.recommendation,
    sha256: fingerprint,
    createdAt: new Date().toISOString(),
  };

  const digitalSignature = signAnalysisReport(report);

  return NextResponse.json(
    {
      report,
      checks: {
        protocol: analysis.protocol,
        domainCheck: analysis.domainCheck,
        keywordCheck: analysis.keywordCheck,
        extensionCheck: analysis.extensionCheck,
      },
      digitalSignature,
      publicKeyEndpoint: "/api/v1/public-key",
      verifyEndpoint: "/api/v1/analyses/verify",
    },
    { status: 200 }
  );
}
