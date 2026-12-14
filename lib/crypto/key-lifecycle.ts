import crypto from "node:crypto";

export type KeyLifecycleState = "active" | "verify_only" | "revoked" | "destroyed";

export interface ManagedEd25519KeyRecord {
  keyId: string;
  algorithm: "Ed25519";
  state: KeyLifecycleState;
  publicKeyPem: string;
  createdAt: string;
  rotatedAt?: string;
  revokedAt?: string;
  destroyedAt?: string;
  revocationReason?: string;
}

interface InternalKeyEntry extends ManagedEd25519KeyRecord {
  privateKeyBytes: Buffer | null;
}

/**
 * Menghasilkan keyId (kid) deterministik dari hash SHA-256 representasi SPKI DER kunci publik.
 */
export function derivePublicKeyId(publicKeyPem: string): string {
  const pubKeyObj = crypto.createPublicKey(publicKeyPem);
  const der = pubKeyObj.export({ type: "spki", format: "der" });
  const digest = crypto.createHash("sha256").update(der).digest("hex");
  return `ed25519-${digest.slice(0, 16)}`;
}

/**
 * Membangkitkan pasangan kunci Ed25519 (RFC 8032) menggunakan CSPRNG bawaan Node.js.
 */
export function generateEd25519KeyPair(): {
  keyId: string;
  publicKeyPem: string;
  privateKeyPem: string;
} {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519", {
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });

  const keyId = derivePublicKeyId(publicKey);
  return {
    keyId,
    publicKeyPem: publicKey,
    privateKeyPem: privateKey,
  };
}

/**
 * Pengelola Siklus Hidup Kunci Ed25519 (Eksperimen Pekan 11 — Tugas 3 Bagian B).
 * Mendukung 4 fase siklus hidup kunci:
 * 1. Pembangkitan (CSPRNG Ed25519)
 * 2. Penyimpanan terisolasi (memori/env server-only, publikasi public key ber-kid)
 * 3. Rotasi zero-downtime (kunci lama -> verify_only, kunci baru -> active) & Pencabutan (revoked)
 * 4. Pemusnahan aman (zeroisasi buffer kunci privat dengan .fill(0) -> destroyed)
 */
export class KeyLifecycleManager {
  private readonly entries = new Map<string, InternalKeyEntry>();
  private activeKeyId: string | null = null;

  /**
   * Mendaftarkan pasangan kunci dari environment atau pembangkitan baru sebagai kunci aktif.
   */
  registerKeyPair(
    publicKeyPem: string,
    privateKeyPem: string,
    activate = true
  ): ManagedEd25519KeyRecord {
    const keyId = derivePublicKeyId(publicKeyPem);
    const now = new Date().toISOString();

    if (activate && this.activeKeyId && this.activeKeyId !== keyId) {
      const prev = this.entries.get(this.activeKeyId);
      if (prev && prev.state === "active") {
        prev.state = "verify_only";
        prev.rotatedAt = now;
      }
    }

    const entry: InternalKeyEntry = {
      keyId,
      algorithm: "Ed25519",
      state: activate ? "active" : "verify_only",
      publicKeyPem,
      privateKeyBytes: Buffer.from(privateKeyPem, "utf8"),
      createdAt: now,
    };

    this.entries.set(keyId, entry);
    if (activate) {
      this.activeKeyId = keyId;
    }

    return this.toPublicRecord(entry);
  }

  /**
   * Membangkitkan kunci aktif baru sekaligus menggeser kunci aktif lama ke status `verify_only`
   * (rotasi zero-downtime sehingga tanda tangan lama tetap dapat diverifikasi selama masa transisi).
   */
  rotateKey(): {
    previousKeyId: string | null;
    newKey: ManagedEd25519KeyRecord;
  } {
    const previousKeyId = this.activeKeyId;
    const generated = generateEd25519KeyPair();
    const newKey = this.registerKeyPair(
      generated.publicKeyPem,
      generated.privateKeyPem,
      true
    );
    return { previousKeyId, newKey };
  }

  /**
   * Mencabut (revoke) suatu kunci karena dugaan kompromi atau akhir masa berlaku.
   * Kunci berstatus `revoked` tidak lagi diterima untuk penandatanganan maupun verifikasi.
   */
  revokeKey(keyId: string, reason = "Revoked by administrator"): ManagedEd25519KeyRecord {
    const entry = this.entries.get(keyId);
    if (!entry) {
      throw new Error(`Kunci dengan keyId "${keyId}" tidak ditemukan.`);
    }

    entry.state = "revoked";
    entry.revokedAt = new Date().toISOString();
    entry.revocationReason = reason;

    if (this.activeKeyId === keyId) {
      this.activeKeyId = null;
    }

    return this.toPublicRecord(entry);
  }

  /**
   * Memusnahkan material kunci privat dari memori menggunakan zeroisasi eksplisit (.fill(0)).
   */
  destroyPrivateKey(keyId: string): ManagedEd25519KeyRecord {
    const entry = this.entries.get(keyId);
    if (!entry) {
      throw new Error(`Kunci dengan keyId "${keyId}" tidak ditemukan.`);
    }

    if (entry.privateKeyBytes) {
      entry.privateKeyBytes.fill(0);
      entry.privateKeyBytes = null;
    }

    entry.state = "destroyed";
    entry.destroyedAt = new Date().toISOString();

    if (this.activeKeyId === keyId) {
      this.activeKeyId = null;
    }

    return this.toPublicRecord(entry);
  }

  /**
   * Penanganan darurat kompromi kunci (Key Compromise Handling):
   * 1. Mencabut kunci terkompromi secara instan (revokedAt + revocationReason).
   * 2. Memusnahkan material kunci privat dengan zeroisasi memori (Buffer.fill(0) -> destroyed).
   * 3. Membangkitkan dan mengaktifkan pasangan kunci Ed25519 pengganti baru secara langsung.
   */
  handleKeyCompromise(
    compromisedKeyId: string,
    reason = "Emergency compromise response: suspected private key exposure"
  ): {
    compromisedKey: ManagedEd25519KeyRecord;
    replacementKey: ManagedEd25519KeyRecord;
    handledAt: string;
  } {
    const entry = this.entries.get(compromisedKeyId);
    if (!entry) {
      throw new Error(`Kunci dengan keyId "${compromisedKeyId}" tidak ditemukan.`);
    }

    const handledAt = new Date().toISOString();
    entry.revokedAt = entry.revokedAt ?? handledAt;
    entry.revocationReason = reason;

    if (entry.privateKeyBytes) {
      entry.privateKeyBytes.fill(0);
      entry.privateKeyBytes = null;
    }

    entry.state = "destroyed";
    entry.destroyedAt = handledAt;

    if (this.activeKeyId === compromisedKeyId) {
      this.activeKeyId = null;
    }

    const compromisedKey = this.toPublicRecord(entry);
    const { newKey: replacementKey } = this.rotateKey();

    return {
      compromisedKey,
      replacementKey,
      handledAt,
    };
  }

  getActiveSigningKey(): { keyId: string; privateKeyPem: string; publicKeyPem: string } {
    if (!this.activeKeyId) {
      throw new Error("Tidak ada kunci penandatanganan Ed25519 yang berstatus active.");
    }
    const entry = this.entries.get(this.activeKeyId);
    if (!entry || entry.state !== "active" || !entry.privateKeyBytes) {
      throw new Error("Material kunci privat aktif tidak tersedia atau telah dimusnahkan.");
    }
    return {
      keyId: entry.keyId,
      privateKeyPem: entry.privateKeyBytes.toString("utf8"),
      publicKeyPem: entry.publicKeyPem,
    };
  }

  getKeyRecord(keyId: string): ManagedEd25519KeyRecord | null {
    const entry = this.entries.get(keyId);
    return entry ? this.toPublicRecord(entry) : null;
  }

  listPublicKeys(): ManagedEd25519KeyRecord[] {
    return Array.from(this.entries.values()).map((entry) =>
      this.toPublicRecord(entry)
    );
  }

  private toPublicRecord(entry: InternalKeyEntry): ManagedEd25519KeyRecord {
    return {
      keyId: entry.keyId,
      algorithm: entry.algorithm,
      state: entry.state,
      publicKeyPem: entry.publicKeyPem,
      createdAt: entry.createdAt,
      ...(entry.rotatedAt ? { rotatedAt: entry.rotatedAt } : {}),
      ...(entry.revokedAt ? { revokedAt: entry.revokedAt } : {}),
      ...(entry.destroyedAt ? { destroyedAt: entry.destroyedAt } : {}),
      ...(entry.revocationReason ? { revocationReason: entry.revocationReason } : {}),
    };
  }
}
