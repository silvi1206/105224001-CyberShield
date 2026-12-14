// Server-side structured security event logger (hanya untuk Route Handlers & Server Actions)

export type SecuritySeverity = "INFO" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type SecurityEventType =
  | "auth.login.success"
  | "auth.login.failed"
  | "auth.logout"
  | "auth.session.revoked"
  | "authz.access.denied"
  | "security.csrf.rejected"
  | "crypto.aead.integrity_error"
  | "api.analysis.mutated";

export interface SecurityEventInput {
  eventType: SecurityEventType;
  severity: SecuritySeverity;
  outcome: "success" | "failure" | "blocked";
  sourceIp?: string;
  actorId?: string | null;
  actorRole?: string;
  resource?: string;
  details?: Record<string, unknown>;
}

const SENSITIVE_KEY_PATTERN =
  /(password|secret|token|authorization|cookie|aead|private.?key|hmac)/i;

function sanitizeDetails(
  details?: Record<string, unknown>
): Record<string, unknown> | undefined {
  if (!details) return undefined;
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(details)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      clean[key] = "[REDACTED]";
    } else if (typeof value === "string" && value.length > 300) {
      clean[key] = `${value.slice(0, 300)}...`;
    } else {
      clean[key] = value;
    }
  }
  return clean;
}

/**
 * Mengekstrak alamat IP klien dari header reverse proxy tanpa mempercayai input tak terbatas.
 */
export function extractSourceIp(request: Request): string {
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;

  return "127.0.0.1";
}

/**
 * Mencatat event keamanan dalam format JSON terstruktur (JSON Lines) dengan stempel waktu
 * tersinkronisasi UTC ISO-8601 ke stdout untuk dikumpulkan oleh kolektor log terpusat (Fluent Bit).
 * Tidak pernah mencatat password, token sesi mentah, atau kunci kriptografi.
 */
export function logSecurityEvent(input: SecurityEventInput): void {
  const entry = {
    timestamp: new Date().toISOString(),
    service: "cybershield-app",
    event_type: input.eventType,
    severity: input.severity,
    outcome: input.outcome,
    source_ip: input.sourceIp ?? "unknown",
    actor_id: input.actorId ?? null,
    actor_role: input.actorRole ?? "guest",
    resource: input.resource ?? null,
    ...(input.details ? { details: sanitizeDetails(input.details) } : {}),
  };

  console.log(JSON.stringify(entry));
}
