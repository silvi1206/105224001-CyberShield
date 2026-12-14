import { NextResponse } from "next/server";
import { loginAction } from "@/app/actions/auth";
import { validateCsrf } from "@/lib/auth/csrf";
import { extractSourceIp, logSecurityEvent } from "@/lib/logging/security-logger";

export async function POST(request: Request) {
  const sourceIp = extractSourceIp(request);

  try {
    const csrf = await validateCsrf(request);
    if (!csrf.valid) {
      logSecurityEvent({
        eventType: "security.csrf.rejected",
        severity: "HIGH",
        outcome: "blocked",
        sourceIp,
        resource: "/api/auth/login",
        details: {
          reason: csrf.reason,
          origin: request.headers.get("origin") ?? "missing",
        },
      });

      return NextResponse.json(
        { success: false, message: `Akses ditolak (403 Forbidden): ${csrf.reason}` },
        { status: 403 }
      );
    }

    const body = await request.json();
    const result = await loginAction(body);

    if (!result.success) {
      logSecurityEvent({
        eventType: "auth.login.failed",
        severity: "MEDIUM",
        outcome: "failure",
        sourceIp,
        resource: "/api/auth/login",
        details: {
          targetEmail:
            typeof body?.email === "string" ? body.email.toLowerCase().trim() : "invalid",
        },
      });

      return NextResponse.json(result, { status: 401 });
    }

    logSecurityEvent({
      eventType: "auth.login.success",
      severity: "INFO",
      outcome: "success",
      sourceIp,
      actorId: result.data?.user?.id ?? null,
      actorRole: result.data?.user?.role ?? "user",
      resource: "/api/auth/login",
    });

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    console.error("API Auth Login Error:", error);
    return NextResponse.json(
      { success: false, message: "Terjadi kesalahan internal server." },
      { status: 500 }
    );
  }
}
