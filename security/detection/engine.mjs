import fs from "node:fs";

/**
 * CyberShield Security Detection Engine
 * Mengevaluasi log JSON Lines (UTC ISO-8601) terhadap 4 aturan deteksi di security/detection/.
 * Mendukung mode "baseline" (sebelum tuning) dan "tuned" (pasca tuning FP).
 */
export function getDetectionRules(mode = "tuned") {
  const isTuned = mode === "tuned";

  return [
    {
      id: "RULE-01",
      title: "Deteksi Brute-Force & Credential Stuffing Login CyberShield",
      severity: "HIGH",
      eventType: "auth.login.failed",
      groupBy: (e) =>
        isTuned
          ? `${e.source_ip || "unknown"}::${e.details?.targetEmail || "unknown"}`
          : e.source_ip || "unknown",
      filter: () => true,
      threshold: 5,
      windowSeconds: 60,
    },
    {
      id: "RULE-02",
      title: "Deteksi Probing IDOR & Akses Tidak Berwenang Berulang (403 Forbidden)",
      severity: "HIGH",
      eventType: "authz.access.denied",
      groupBy: (e) => e.actor_id || e.source_ip || "unknown",
      filter: (e) => {
        if (!isTuned) return true;
        const isVerifiedQaBot =
          e.actor_id === "usr-qa-bot" &&
          e.source_ip === "192.0.2.50" &&
          e.details?.reason === "scheduled_qa_negative_test";
        return !isVerifiedQaBot;
      },
      threshold: 3,
      windowSeconds: 120,
    },
    {
      id: "RULE-03",
      title: "Deteksi Kegagalan Integritas Kriptografi AEAD AES-256-GCM (Potensi Tampering DB)",
      severity: "CRITICAL",
      eventType: "crypto.aead.integrity_error",
      groupBy: (e) => e.resource || "unknown",
      filter: () => true,
      threshold: 1,
      windowSeconds: 300,
    },
    {
      id: "RULE-04",
      title: "Deteksi Percobaan Serangan Cross-Origin CSRF Berulang",
      severity: "MEDIUM",
      eventType: "security.csrf.rejected",
      groupBy: (e) => e.source_ip || "unknown",
      filter: () => true,
      threshold: 2,
      windowSeconds: 300,
    },
  ];
}

export const DETECTION_RULES = getDetectionRules("tuned");

export function evaluateLogEvents(events, options = {}) {
  const mode = options.mode ?? "tuned";
  const rules = getDetectionRules(mode);
  const sorted = [...events].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );

  const alerts = [];
  let alertSeq = 1;

  for (const rule of rules) {
    const matching = sorted.filter(
      (e) => e.event_type === rule.eventType && rule.filter(e)
    );
    const buckets = new Map();

    for (const evt of matching) {
      const key = rule.groupBy(evt);
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(evt);
    }

    for (const [key, groupEvents] of buckets.entries()) {
      const windowMs = rule.windowSeconds * 1000;
      let startIdx = 0;
      let triggered = false;

      for (let endIdx = 0; endIdx < groupEvents.length; endIdx++) {
        const endTs = new Date(groupEvents[endIdx].timestamp).getTime();
        while (
          endTs - new Date(groupEvents[startIdx].timestamp).getTime() >
          windowMs
        ) {
          startIdx++;
        }

        const count = endIdx - startIdx + 1;
        if (count >= rule.threshold && !triggered) {
          const windowSlice = groupEvents.slice(startIdx, endIdx + 1);
          const uniqueTargets = [
            ...new Set(
              windowSlice
                .map((e) => e.details?.targetEmail || e.resource)
                .filter(Boolean)
            ),
          ];

          alerts.push({
            alert_id: `ALR-${String(alertSeq++).padStart(3, "0")}`,
            rule_id: rule.id,
            rule_title: rule.title,
            severity: rule.severity,
            mode,
            group_key: key,
            matched_events: groupEvents.length,
            window_count: count,
            first_seen_utc: windowSlice[0].timestamp,
            last_seen_utc: windowSlice[windowSlice.length - 1].timestamp,
            unique_targets: uniqueTargets,
            sample_scenario_tag: windowSlice[0].details?.scenario ?? "runtime",
          });
          triggered = true;
        }
      }
    }
  }

  return alerts;
}

export function evaluateJsonlFile(filePath, options = {}) {
  const raw = fs.readFileSync(filePath, "utf8");
  const events = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  return evaluateLogEvents(events, options);
}
