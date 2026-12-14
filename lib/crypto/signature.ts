import crypto from "node:crypto";
import {
  KeyLifecycleManager,
  derivePublicKeyId,
  generateEd25519KeyPair,
  type ManagedEd25519KeyRecord,
} from "./key-lifecycle";

export interface SignableAnalysisReport {
  id?: string;
  url: string;
  riskScore: number;
  isSafe: boolean;
  recommendation: string;
  sha256: string;
  createdAt?: string;
}

export interface DigitalSignatureBundle {
  algorithm: "Ed25519";
  keyId: string;
  signature: string;
  signedAt: string;
}

export interface SignatureVerificationResult {
  valid: boolean;
  algorithm: "Ed25519";
  keyId: string | null;
  reason?: string;
}

const globalForSigning = globalThis as unknown as {
  cyberShieldKeyManager?: KeyLifecycleManager;
};

function normalizeEnvPem(raw: string): string {
  return raw.replace(/\\n/g, "\n").trim();
}

/**
 * Menginisialisasi atau mengambil KeyLifecycleManager tunggal di server.
 * - Jika SIGNING_PRIVATE_KEY_PEM tersedia di environment, kunci tersebut dimuat sebagai active key.
 * - Pada NODE_ENV=production, gagal tertutup (fail-closed) bila SIGNING_PRIVATE_KEY_PEM absen.
 * - Pada development/test, membangkitkan pasangan kunci Ed25519 ephemeral via CSPRNG di memori.
 */
export function getServerKeyManager(): KeyLifecycleManager {
  if (globalForSigning.cyberShieldKeyManager) {
    return globalForSigning.cyberShieldKeyManager;
  }

  const manager = new KeyLifecycleManager();
  const envPriv = process.env.SIGNING_PRIVATE_KEY_PEM?.trim();
  const envPub = process.env.SIGNING_PUBLIC_KEY_PEM?.trim();

  if (envPriv) {
    const privateKeyPem = normalizeEnvPem(envPriv);
    const derivedPub = envPub
      ? normalizeEnvPem(envPub)
      : crypto
          .createPublicKey(privateKeyPem)
          .export({ type: "spki", format: "pem" })
          .toString();
    manager.registerKeyPair(derivedPub, privateKeyPem, true);
  } else {
    if (process.env.NODE_ENV === "production") {
      throw new Error(
        "Kunci privat tanda tangan digital (SIGNING_PRIVATE_KEY_PEM) wajib dikonfigurasi pada lingkungan production."
      );
    }
    const generated = generateEd25519KeyPair();
    manager.registerKeyPair(generated.publicKeyPem, generated.privateKeyPem, true);
  }

  globalForSigning.cyberShieldKeyManager = manager;
  return manager;
}

/**
 * Menghasilkan serialisasi JSON kanonikal deterministik (urutan key terurut alfabetis rekursif)
 * agar verifikasi tanda tangan digital tidak terpengaruh urutan properti objek.
 */
export function canonicalizePayload(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizePayload(item)).join(",")}]`;
  }

  const obj = value as Record<string, unknown>;
  const sortedKeys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();

  const entries = sortedKeys.map(
    (key) => `${JSON.stringify(key)}:${canonicalizePayload(obj[key])}`
  );
  return `{${entries.join(",")}}`;
}

/**
 * Menandatangani laporan hasil analisis CyberShield menggunakan kunci privat Ed25519.
 */
export function signAnalysisReport(
  report: SignableAnalysisReport,
  options?: {
    privateKeyPem?: string;
    publicKeyPem?: string;
    manager?: KeyLifecycleManager;
  }
): DigitalSignatureBundle {
  let privateKeyPem: string;
  let keyId: string;

  if (options?.privateKeyPem) {
    privateKeyPem = options.privateKeyPem;
    const pubPem =
      options.publicKeyPem ??
      crypto
        .createPublicKey(privateKeyPem)
        .export({ type: "spki", format: "pem" })
        .toString();
    keyId = derivePublicKeyId(pubPem);
  } else {
    const manager = options?.manager ?? getServerKeyManager();
    const active = manager.getActiveSigningKey();
    privateKeyPem = active.privateKeyPem;
    keyId = active.keyId;
  }

  const canonical = canonicalizePayload(report);
  const signatureBuffer = crypto.sign(
    null,
    Buffer.from(canonical, "utf8"),
    crypto.createPrivateKey(privateKeyPem)
  );

  return {
    algorithm: "Ed25519",
    keyId,
    signature: signatureBuffer.toString("base64url"),
    signedAt: new Date().toISOString(),
  };
}

/**
 * Memverifikasi tanda tangan digital Ed25519 dari suatu laporan analisis menggunakan kunci publik.
 * Bersifat fail-closed: menolak bila kunci dicabut (revoked), format rusak, atau payload dimanipulasi.
 */
export function verifyAnalysisReport(
  report: SignableAnalysisReport,
  signatureBase64Url: string,
  options?: {
    publicKeyPem?: string;
    keyId?: string;
    manager?: KeyLifecycleManager;
  }
): SignatureVerificationResult {
  if (!signatureBase64Url || typeof signatureBase64Url !== "string") {
    return {
      valid: false,
      algorithm: "Ed25519",
      keyId: options?.keyId ?? null,
      reason: "Tanda tangan digital kosong atau bukan string.",
    };
  }

  let publicKeyPem: string | null = null;
  let resolvedKeyId: string | null = options?.keyId ?? null;

  if (options?.publicKeyPem) {
    try {
      publicKeyPem = options.publicKeyPem;
      resolvedKeyId = derivePublicKeyId(publicKeyPem);
    } catch {
      return {
        valid: false,
        algorithm: "Ed25519",
        keyId: null,
        reason: "Format kunci publik PEM tidak valid.",
      };
    }
  } else {
    const manager = options?.manager ?? getServerKeyManager();
    let record: ManagedEd25519KeyRecord | null = null;

    if (options?.keyId) {
      record = manager.getKeyRecord(options.keyId);
      if (!record) {
        return {
          valid: false,
          algorithm: "Ed25519",
          keyId: options.keyId,
          reason: `Kunci publik dengan keyId "${options.keyId}" tidak ditemukan.`,
        };
      }
      if (record.state === "revoked" || record.state === "destroyed") {
        return {
          valid: false,
          algorithm: "Ed25519",
          keyId: record.keyId,
          reason: `Kunci "${record.keyId}" telah berstatus ${record.state} dan ditolak untuk verifikasi.`,
        };
      }
    } else {
      const activeList = manager
        .listPublicKeys()
        .filter((k) => k.state === "active");
      record = activeList[0] ?? null;
    }

    if (!record) {
      return {
        valid: false,
        algorithm: "Ed25519",
        keyId: null,
        reason: "Tidak ada kunci publik Ed25519 aktif untuk verifikasi.",
      };
    }

    publicKeyPem = record.publicKeyPem;
    resolvedKeyId = record.keyId;
  }

  try {
    const signatureBuffer = Buffer.from(signatureBase64Url, "base64url");
    // Tanda tangan Ed25519 selalu berukuran tepat 64 byte (512 bit)
    if (signatureBuffer.length !== 64) {
      return {
        valid: false,
        algorithm: "Ed25519",
        keyId: resolvedKeyId,
        reason: "Panjang tanda tangan Ed25519 tidak valid (wajib 64 byte).",
      };
    }

    const canonical = canonicalizePayload(report);
    const isValid = crypto.verify(
      null,
      Buffer.from(canonical, "utf8"),
      crypto.createPublicKey(publicKeyPem),
      signatureBuffer
    );

    return isValid
      ? {
          valid: true,
          algorithm: "Ed25519",
          keyId: resolvedKeyId,
        }
      : {
          valid: false,
          algorithm: "Ed25519",
          keyId: resolvedKeyId,
          reason: "Verifikasi tanda tangan gagal: data berubah atau kunci publik tidak cocok.",
        };
  } catch {
    return {
      valid: false,
      algorithm: "Ed25519",
      keyId: resolvedKeyId,
      reason: "Kesalahan pemrosesan kriptografi saat memverifikasi tanda tangan.",
    };
  }
}

export {
  KeyLifecycleManager,
  derivePublicKeyId,
  generateEd25519KeyPair,
  type ManagedEd25519KeyRecord,
};
