import crypto from "node:crypto";

/**
 * Latihan Pekan 9 (Checkpoint 1 Tugas 3 Kriptografi):
 * Demonstrasi alur tanda tangan digital Ed25519 (RFC 8032) pada laporan analisis CyberShield.
 */
function canonicalize(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;
  return `{${Object.keys(value)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalize(value[k])}`)
    .join(",")}}`;
}

const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519", {
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});

const spkiDer = crypto.createPublicKey(publicKey).export({ type: "spki", format: "der" });
const keyId = `ed25519-${crypto.createHash("sha256").update(spkiDer).digest("hex").slice(0, 16)}`;

const analysisReport = {
  id: "550e8400-e29b-41d4-a716-446655440000",
  url: "http://bca-klaim-hadiah-gebyar.xyz/login.php",
  riskScore: 95,
  isSafe: false,
  recommendation: "JANGAN KLIK! Tautan terindikasi phishing.",
  sha256: crypto
    .createHash("sha256")
    .update("http://bca-klaim-hadiah-gebyar.xyz/login.php")
    .digest("hex"),
};

const canonical = canonicalize(analysisReport);
const signature = crypto
  .sign(null, Buffer.from(canonical, "utf8"), crypto.createPrivateKey(privateKey))
  .toString("base64url");

// 1. Verifikasi laporan asli dengan kunci publik CyberShield
const validOriginal = crypto.verify(
  null,
  Buffer.from(canonical, "utf8"),
  crypto.createPublicKey(publicKey),
  Buffer.from(signature, "base64url")
);

// 2. Simulasi manipulasi riskScore 95 -> 10
const tamperedReport = { ...analysisReport, riskScore: 10, isSafe: true };
const validTampered = crypto.verify(
  null,
  Buffer.from(canonicalize(tamperedReport), "utf8"),
  crypto.createPublicKey(publicKey),
  Buffer.from(signature, "base64url")
);

// 3. Simulasi verifikasi dengan kunci publik pasangan lain (impersonation)
const { publicKey: otherPublicKey } = crypto.generateKeyPairSync("ed25519", {
  publicKeyEncoding: { type: "spki", format: "pem" },
  privateKeyEncoding: { type: "pkcs8", format: "pem" },
});
const validWrongKey = crypto.verify(
  null,
  Buffer.from(canonical, "utf8"),
  crypto.createPublicKey(otherPublicKey),
  Buffer.from(signature, "base64url")
);

console.log("=== DEMO TANDA TANGAN DIGITAL Ed25519 CYBERSHIELD (PEKAN 9) ===");
console.log("Algorithm           : Ed25519 (RFC 8032, Node.js node:crypto)");
console.log("Key ID (kid)        :", keyId);
console.log("Signature (64 byte) :", signature);
console.log("1. Verify asli      :", validOriginal ? "PASS (VALID)" : "FAIL");
console.log("2. Verify tampered  :", !validTampered ? "PASS (DITOLAK)" : "FAIL");
console.log("3. Verify wrong key :", !validWrongKey ? "PASS (DITOLAK)" : "FAIL");

if (!validOriginal || validTampered || validWrongKey) {
  process.exit(1);
}
