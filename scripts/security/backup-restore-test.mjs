import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PG_BIN = "C:\\Program Files\\PostgreSQL\\18\\bin";
const RESTORE_DB = "cybershield_restore_test";

function loadDbConfig() {
  const envContent = fs.readFileSync(path.resolve(".env"), "utf8");
  const dbLine = envContent
    .split(/\r?\n/)
    .find((l) => l.trim().startsWith("DATABASE_URL="));
  if (!dbLine) throw new Error("DATABASE_URL tidak ditemukan di .env");
  const rawUrl = dbLine
    .slice(dbLine.indexOf("=") + 1)
    .trim()
    .replace(/^["']|["']$/g, "");
  const u = new URL(rawUrl);
  return {
    host: u.hostname,
    port: u.port || "5432",
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    sourceDb: u.pathname.slice(1),
  };
}

function queryCounts(cfg, env, dbName) {
  const sql = `SELECT
    (SELECT COUNT(*) FROM "User") AS users,
    (SELECT COUNT(*) FROM "Session") AS sessions,
    (SELECT COUNT(*) FROM "Analysis") AS analyses,
    (SELECT COUNT(*) FROM "AnalysisIndicator") AS indicators;`;
  const out = execFileSync(
    path.join(PG_BIN, "psql.exe"),
    ["-h", cfg.host, "-p", cfg.port, "-U", cfg.user, "-d", dbName, "-tA", "-F", ",", "-c", sql],
    { env, encoding: "utf8" }
  ).trim();
  const [users, sessions, analyses, indicators] = out.split(",").map(Number);
  return { users, sessions, analyses, indicators };
}

function main() {
  const cfg = loadDbConfig();
  const env = { ...process.env, PGPASSWORD: cfg.password };
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cybershield-bkp-"));
  const dumpFile = path.join(tmpDir, "cybershield-backup.dump");

  let createdRestoreDb = false;

  try {
    const startedAtUtc = new Date().toISOString();
    const sourceCounts = queryCounts(cfg, env, cfg.sourceDb);

    // 1. Backup (pg_dump custom format)
    const tBackupStart = performance.now();
    execFileSync(
      path.join(PG_BIN, "pg_dump.exe"),
      [
        "-h",
        cfg.host,
        "-p",
        cfg.port,
        "-U",
        cfg.user,
        "-F",
        "c",
        "-Z",
        "6",
        "-f",
        dumpFile,
        cfg.sourceDb,
      ],
      { env, stdio: "pipe" }
    );
    const backupMs = Math.round(performance.now() - tBackupStart);

    const dumpBytes = fs.readFileSync(dumpFile);
    const sha256 = crypto.createHash("sha256").update(dumpBytes).digest("hex");

    // 2. Prepare clean target restore DB
    execFileSync(
      path.join(PG_BIN, "dropdb.exe"),
      ["--if-exists", "-h", cfg.host, "-p", cfg.port, "-U", cfg.user, RESTORE_DB],
      { env, stdio: "pipe" }
    );

    const tRestoreTotalStart = performance.now();
    execFileSync(
      path.join(PG_BIN, "createdb.exe"),
      ["-h", cfg.host, "-p", cfg.port, "-U", cfg.user, RESTORE_DB],
      { env, stdio: "pipe" }
    );
    createdRestoreDb = true;

    // 3. Restore (pg_restore)
    execFileSync(
      path.join(PG_BIN, "pg_restore.exe"),
      [
        "-h",
        cfg.host,
        "-p",
        cfg.port,
        "-U",
        cfg.user,
        "--no-owner",
        "--no-privileges",
        "-d",
        RESTORE_DB,
        dumpFile,
      ],
      { env, stdio: "pipe" }
    );
    const restoreMs = Math.round(performance.now() - tRestoreTotalStart);

    // 4. Verify row parity
    const restoredCounts = queryCounts(cfg, env, RESTORE_DB);
    const parityOk =
      sourceCounts.users === restoredCounts.users &&
      sourceCounts.sessions === restoredCounts.sessions &&
      sourceCounts.analyses === restoredCounts.analyses &&
      sourceCounts.indicators === restoredCounts.indicators;

    const finishedAtUtc = new Date().toISOString();

    console.log(
      JSON.stringify(
        {
          startedAtUtc,
          finishedAtUtc,
          sourceDb: cfg.sourceDb,
          restoreDb: RESTORE_DB,
          dumpSizeBytes: dumpBytes.length,
          dumpSha256: sha256,
          backupDurationMs: backupMs,
          restoreDurationMs: restoreMs,
          sourceCounts,
          restoredCounts,
          parityOk,
        },
        null,
        2
      )
    );

    if (!parityOk) {
      throw new Error("Row count mismatch after restore!");
    }
  } finally {
    if (createdRestoreDb) {
      try {
        execFileSync(
          path.join(PG_BIN, "dropdb.exe"),
          ["--if-exists", "-h", cfg.host, "-p", cfg.port, "-U", cfg.user, RESTORE_DB],
          { env, stdio: "pipe" }
        );
      } catch {
        // ignore cleanup error
      }
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main();
