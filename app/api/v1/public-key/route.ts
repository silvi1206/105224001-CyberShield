import { NextResponse } from "next/server";
import { getServerKeyManager } from "@/lib/crypto/signature";

/**
 * GET /api/v1/public-key
 * Mempublikasikan kunci publik Ed25519 CyberShield (berstatus active & verify_only)
 * agar pengguna maupun auditor eksternal dapat memverifikasi laporan analisis secara independen.
 * Kunci privat TIDAK PERNAH diekspos.
 */
export async function GET() {
  const manager = getServerKeyManager();
  const keys = manager
    .listPublicKeys()
    .filter((k) => k.state === "active" || k.state === "verify_only");

  const activeKey = keys.find((k) => k.state === "active") ?? null;

  return NextResponse.json(
    {
      algorithm: "Ed25519",
      usage: "verify",
      activeKeyId: activeKey?.keyId ?? null,
      publicKeyPem: activeKey?.publicKeyPem ?? null,
      keys: keys.map((k) => ({
        keyId: k.keyId,
        algorithm: k.algorithm,
        state: k.state,
        publicKeyPem: k.publicKeyPem,
        createdAt: k.createdAt,
        ...(k.rotatedAt ? { rotatedAt: k.rotatedAt } : {}),
      })),
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
