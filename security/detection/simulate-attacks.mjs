import fs from "node:fs";
import path from "node:path";
import { evaluateJsonlFile } from "./engine.mjs";

const BASE_TIME = Date.parse("2026-12-14T15:00:00.000Z");

function ts(offsetSeconds) {
  return new Date(BASE_TIME + offsetSeconds * 1000).toISOString();
}

/**
 * Membangkitkan dataset log keamanan terpusat (UTC ISO-8601) mencakup:
 * - 4 skenario serangan nyata (True Positive)
 * - 2 skenario aktivitas normal berisik yang memicu peringatan (False Positive)
 * - 1 skenario normal di bawah ambang batas (True Negative)
 */
const simulatedEvents = [
  // [TP-1] Brute-force login terhadap akun admin dari 203.0.113.45 (7 kali dalam 18 detik)
  ...[0, 3, 6, 9, 12, 15, 18].map((sec) => ({
    timestamp: ts(sec),
    service: "cybershield-app",
    event_type: "auth.login.failed",
    severity: "MEDIUM",
    outcome: "failure",
    source_ip: "203.0.113.45",
    actor_id: null,
    actor_role: "guest",
    resource: "/api/auth/login",
    details: { targetEmail: "admin@cybershield.local", scenario: "TP-bruteforce-admin" },
  })),

  // [FP-1] NAT kantor/kampus bersama (192.0.2.10): 5 karyawan berbeda masing-masing salah ketik sandi 1x dalam 45 detik
  ...[
    { sec: 100, email: "ani@kampus.ac.id" },
    { sec: 112, email: "budi@kampus.ac.id" },
    { sec: 121, email: "citra@kampus.ac.id" },
    { sec: 133, email: "deni@kampus.ac.id" },
    { sec: 145, email: "eka@kampus.ac.id" },
  ].map(({ sec, email }) => ({
    timestamp: ts(sec),
    service: "cybershield-app",
    event_type: "auth.login.failed",
    severity: "MEDIUM",
    outcome: "failure",
    source_ip: "192.0.2.10",
    actor_id: null,
    actor_role: "guest",
    resource: "/api/auth/login",
    details: { targetEmail: email, scenario: "FP-shared-nat-typos" },
  })),

  // [TN-1] Pengguna normal salah ketik sandi 2x lalu berhasil login (di bawah ambang batas 5)
  {
    timestamp: ts(200),
    service: "cybershield-app",
    event_type: "auth.login.failed",
    severity: "MEDIUM",
    outcome: "failure",
    source_ip: "192.0.2.88",
    actor_id: null,
    actor_role: "guest",
    resource: "/api/auth/login",
    details: { targetEmail: "user1@cybershield.local", scenario: "TN-normal-typo" },
  },
  {
    timestamp: ts(208),
    service: "cybershield-app",
    event_type: "auth.login.failed",
    severity: "MEDIUM",
    outcome: "failure",
    source_ip: "192.0.2.88",
    actor_id: null,
    actor_role: "guest",
    resource: "/api/auth/login",
    details: { targetEmail: "user1@cybershield.local", scenario: "TN-normal-typo" },
  },
  {
    timestamp: ts(215),
    service: "cybershield-app",
    event_type: "auth.login.success",
    severity: "INFO",
    outcome: "success",
    source_ip: "192.0.2.88",
    actor_id: "usr-normal-01",
    actor_role: "user",
    resource: "/api/auth/login",
    details: { scenario: "TN-normal-login-success" },
  },

  // [TP-2] Probing IDOR: usr-attacker-01 mencoba mengakses 4 UUID Analysis milik pengguna lain
  ...[
    { sec: 300, res: "/api/analysis/0759d5f6-224a-4767-b7ac-c334417fbf3c" },
    { sec: 311, res: "/api/analysis/94984da5-e15c-47c2-80df-ec6c22c434e1" },
    { sec: 324, res: "/api/analysis/67946a79-17aa-4830-8b8b-8f7040e2f9b8" },
    { sec: 339, res: "/api/analysis/12a70ad2-5f5b-4222-8b25-3f7ae017d980" },
  ].map(({ sec, res }) => ({
    timestamp: ts(sec),
    service: "cybershield-app",
    event_type: "authz.access.denied",
    severity: "HIGH",
    outcome: "blocked",
    source_ip: "198.51.100.22",
    actor_id: "usr-attacker-01",
    actor_role: "user",
    resource: res,
    details: { reason: "cross_owner_idor", scenario: "TP-idor-probing" },
  })),

  // [FP-2] Bot uji regresi QA internal mengecek 3 endpoint otorisasi negatif terjadwal
  ...[
    { sec: 400, res: "/api/analysis/qa-check-1" },
    { sec: 405, res: "/api/analysis/qa-check-2" },
    { sec: 410, res: "/api/analysis/qa-check-3" },
  ].map(({ sec, res }) => ({
    timestamp: ts(sec),
    service: "cybershield-app",
    event_type: "authz.access.denied",
    severity: "MEDIUM",
    outcome: "blocked",
    source_ip: "192.0.2.50",
    actor_id: "usr-qa-bot",
    actor_role: "user",
    resource: res,
    details: { reason: "scheduled_qa_negative_test", scenario: "FP-qa-automation" },
  })),

  // [TP-3] Kegagalan verifikasi tag AEAD AES-256-GCM pada record Analysis (indikasi tampering DB)
  {
    timestamp: ts(500),
    service: "cybershield-app",
    event_type: "crypto.aead.integrity_error",
    severity: "CRITICAL",
    outcome: "failure",
    source_ip: "10.0.0.5",
    actor_id: "system",
    actor_role: "system",
    resource: "analysis:6a1dae0c-be3d-46a9-bd0b-ca706d804ea5:encryptedNotes",
    details: {
      error: "CryptographicIntegrityError: GCM auth tag mismatch",
      scenario: "TP-aead-tampering",
    },
  },

  // [TP-4] Serangan Cross-Origin CSRF dari origin jahat https://evil-phish.example
  ...[600, 615, 632].map((sec) => ({
    timestamp: ts(sec),
    service: "cybershield-app",
    event_type: "security.csrf.rejected",
    severity: "HIGH",
    outcome: "blocked",
    source_ip: "203.0.113.99",
    actor_id: null,
    actor_role: "guest",
    resource: "/api/analysis",
    details: {
      origin: "https://evil-phish.example",
      reason: "Origin tidak cocok dengan APP_ORIGIN",
      scenario: "TP-csrf-cross-origin",
    },
  })),
];

const outDir = path.resolve("security/detection");
const logFile = path.join(outDir, "sample-events.jsonl");
const alertsFile = path.join(outDir, "alerts-output.json");

fs.writeFileSync(
  logFile,
  simulatedEvents.map((e) => JSON.stringify(e)).join("\n") + "\n",
  "utf8"
);

const alerts = evaluateJsonlFile(logFile);
fs.writeFileSync(alertsFile, JSON.stringify(alerts, null, 2) + "\n", "utf8");

console.log(`Total events simulated : ${simulatedEvents.length}`);
console.log(`Total alerts triggered : ${alerts.length}`);
for (const a of alerts) {
  console.log(
    `- [${a.alert_id}] ${a.rule_id} (${a.severity}) key=${a.group_key} count=${a.window_count} scenario=${a.sample_scenario_tag}`
  );
}
