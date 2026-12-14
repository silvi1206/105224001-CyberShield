import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyAnalysisReport } from "@/lib/crypto/signature";

const verifyRequestSchema = z
  .object({
    report: z.object({
      id: z.string().optional(),
      url: z.string().min(1),
      riskScore: z.number().min(0).max(100),
      isSafe: z.boolean(),
      recommendation: z.string().min(1),
      sha256: z.string().min(1),
      createdAt: z.string().optional(),
    }),
    signature: z.string().min(1),
    keyId: z.string().min(1).optional(),
    publicKeyPem: z.string().min(1).optional(),
  })
  .strict();

/**
 * POST /api/v1/analyses/verify
 * Memverifikasi keaslian dan integritas laporan analisis CyberShield
 * menggunakan kunci publik Ed25519 (tanpa pernah menyentuh kunci privat).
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
        detail: "Body permintaan verifikasi harus berupa JSON yang valid.",
        instance: "/api/v1/analyses/verify",
      },
      {
        status: 400,
        headers: { "Content-Type": "application/problem+json" },
      }
    );
  }

  const parsed = verifyRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        type: "https://cybershield.local/problems/validation-error",
        title: "Unprocessable Content",
        status: 422,
        detail: "Payload verifikasi tanda tangan tidak lengkap atau tidak valid.",
        instance: "/api/v1/analyses/verify",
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

  const { report, signature, keyId, publicKeyPem } = parsed.data;
  const result = verifyAnalysisReport(report, signature, {
    keyId,
    publicKeyPem,
  });

  return NextResponse.json(result, { status: 200 });
}
