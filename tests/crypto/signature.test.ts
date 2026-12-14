import { describe, expect, it } from "vitest";
import {
  KeyLifecycleManager,
  generateEd25519KeyPair,
  signAnalysisReport,
  verifyAnalysisReport,
  type SignableAnalysisReport,
} from "@/lib/crypto/signature";
import { GET as getPublicKey } from "@/app/api/v1/public-key/route";
import { POST as postSignAnalysis } from "@/app/api/v1/analyses/sign/route";
import { POST as postVerifyAnalysis } from "@/app/api/v1/analyses/verify/route";

const SAMPLE_REPORT: SignableAnalysisReport = {
  id: "550e8400-e29b-41d4-a716-446655440000",
  url: "http://bca-klaim-hadiah-gebyar.xyz/login.php",
  riskScore: 95,
  isSafe: false,
  recommendation: "JANGAN KLIK! Tautan ini terindikasi phishing.",
  sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  createdAt: "2026-12-14T15:00:00.000Z",
};

describe("Kriptografi Kunci Publik Ed25519 — CyberShield Tugas 3", () => {
  it("SIG-01: Penandatanganan dan verifikasi laporan Analysis valid dengan pasangan kunci Ed25519 berhasil", () => {
    const { keyId, publicKeyPem, privateKeyPem } = generateEd25519KeyPair();

    const bundle = signAnalysisReport(SAMPLE_REPORT, {
      privateKeyPem,
      publicKeyPem,
    });
    expect(bundle.algorithm).toBe("Ed25519");
    expect(bundle.keyId).toBe(keyId);
    expect(Buffer.from(bundle.signature, "base64url").length).toBe(64);

    const verification = verifyAnalysisReport(SAMPLE_REPORT, bundle.signature, {
      publicKeyPem,
    });
    expect(verification.valid).toBe(true);
    expect(verification.keyId).toBe(keyId);
  });

  it("SIG-02: Manipulasi riskScore (+1 atau diubah jadi aman) terdeteksi dan ditolak", () => {
    const { publicKeyPem, privateKeyPem } = generateEd25519KeyPair();
    const bundle = signAnalysisReport(SAMPLE_REPORT, {
      privateKeyPem,
      publicKeyPem,
    });

    const tampered: SignableAnalysisReport = {
      ...SAMPLE_REPORT,
      riskScore: 94,
    };

    const verification = verifyAnalysisReport(tampered, bundle.signature, {
      publicKeyPem,
    });
    expect(verification.valid).toBe(false);
    expect(verification.reason).toBeTruthy();
  });

  it("SIG-03: Manipulasi recommendation atau url setelah penandatanganan ditolak", () => {
    const { publicKeyPem, privateKeyPem } = generateEd25519KeyPair();
    const bundle = signAnalysisReport(SAMPLE_REPORT, {
      privateKeyPem,
      publicKeyPem,
    });

    const tamperedRec: SignableAnalysisReport = {
      ...SAMPLE_REPORT,
      recommendation: "Tautan aman untuk diklik.",
    };

    const verification = verifyAnalysisReport(tamperedRec, bundle.signature, {
      publicKeyPem,
    });
    expect(verification.valid).toBe(false);
  });

  it("SIG-04: Verifikasi menggunakan kunci publik pasangan lain (impersonation) ditolak", () => {
    const keyPairA = generateEd25519KeyPair();
    const keyPairB = generateEd25519KeyPair();

    const bundle = signAnalysisReport(SAMPLE_REPORT, {
      privateKeyPem: keyPairA.privateKeyPem,
      publicKeyPem: keyPairA.publicKeyPem,
    });

    const verification = verifyAnalysisReport(SAMPLE_REPORT, bundle.signature, {
      publicKeyPem: keyPairB.publicKeyPem,
    });
    expect(verification.valid).toBe(false);
  });

  it("SIG-05: Tanda tangan korup atau panjang tidak 64 byte ditolak secara fail-closed", () => {
    const { publicKeyPem } = generateEd25519KeyPair();

    const invalidLen = verifyAnalysisReport(SAMPLE_REPORT, "c2hvcnQtc2ln", {
      publicKeyPem,
    });
    expect(invalidLen.valid).toBe(false);
    expect(invalidLen.reason).toContain("64 byte");
  });

  it("SIG-06: Kanonisasi JSON deterministik membuat verifikasi tetap valid meski urutan properti objek berbeda", () => {
    const { publicKeyPem, privateKeyPem } = generateEd25519KeyPair();
    const bundle = signAnalysisReport(SAMPLE_REPORT, {
      privateKeyPem,
      publicKeyPem,
    });

    const reorderedReport: SignableAnalysisReport = {
      createdAt: SAMPLE_REPORT.createdAt,
      sha256: SAMPLE_REPORT.sha256,
      recommendation: SAMPLE_REPORT.recommendation,
      isSafe: SAMPLE_REPORT.isSafe,
      riskScore: SAMPLE_REPORT.riskScore,
      url: SAMPLE_REPORT.url,
      id: SAMPLE_REPORT.id,
    };

    const verification = verifyAnalysisReport(reorderedReport, bundle.signature, {
      publicKeyPem,
    });
    expect(verification.valid).toBe(true);
  });

  it("SIG-07: Integrasi alur utama end-to-end (/api/v1/public-key -> /sign -> /verify) lulus tanpa membocorkan kunci privat", async () => {
    // 1. Ambil kunci publik dari server
    const pubRes = await getPublicKey();
    expect(pubRes.status).toBe(200);
    const pubText = await pubRes.text();
    expect(pubText).not.toContain("PRIVATE KEY");
    const pubBody = JSON.parse(pubText);
    expect(pubBody.algorithm).toBe("Ed25519");
    expect(pubBody.publicKeyPem).toContain("BEGIN PUBLIC KEY");

    // 2. Analisis URL & tandatangani laporan di alur utama
    const signReq = new Request("http://localhost:3000/api/v1/analyses/sign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url: "http://klaim-hadiah-kilat.xyz/verifikasi.php",
      }),
    });
    const signRes = await postSignAnalysis(signReq);
    expect(signRes.status).toBe(200);
    const signBody = await signRes.json();
    expect(signBody.report.riskScore).toBeGreaterThan(0);
    expect(signBody.digitalSignature.algorithm).toBe("Ed25519");
    expect(signBody.digitalSignature.keyId).toBe(pubBody.activeKeyId);

    // 3. Verifikasi laporan asli dengan kunci publik -> valid: true
    const verifyValidReq = new Request(
      "http://localhost:3000/api/v1/analyses/verify",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          report: signBody.report,
          signature: signBody.digitalSignature.signature,
          keyId: signBody.digitalSignature.keyId,
          publicKeyPem: pubBody.publicKeyPem,
        }),
      }
    );
    const verifyValidRes = await postVerifyAnalysis(verifyValidReq);
    expect(verifyValidRes.status).toBe(200);
    const verifyValidBody = await verifyValidRes.json();
    expect(verifyValidBody.valid).toBe(true);

    // 4. Verifikasi laporan yang dimanipulasi -> valid: false
    const verifyTamperedReq = new Request(
      "http://localhost:3000/api/v1/analyses/verify",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          report: { ...signBody.report, riskScore: 0, isSafe: true },
          signature: signBody.digitalSignature.signature,
          keyId: signBody.digitalSignature.keyId,
        }),
      }
    );
    const verifyTamperedRes = await postVerifyAnalysis(verifyTamperedReq);
    expect(verifyTamperedRes.status).toBe(200);
    const verifyTamperedBody = await verifyTamperedRes.json();
    expect(verifyTamperedBody.valid).toBe(false);
  });

  it("SIG-08: Eksperimen siklus hidup kunci (rotasi zero-downtime, pencabutan revoked, dan pemusnahan destroyed)", () => {
    const manager = new KeyLifecycleManager();
    const initial = generateEd25519KeyPair();
    manager.registerKeyPair(initial.publicKeyPem, initial.privateKeyPem, true);

    // Tandatangani dengan kunci v1 (active)
    const sigV1 = signAnalysisReport(SAMPLE_REPORT, { manager });
    expect(sigV1.keyId).toBe(initial.keyId);

    // Rotasi ke kunci v2 -> v1 menjadi verify_only, v2 menjadi active
    const { previousKeyId, newKey } = manager.rotateKey();
    expect(previousKeyId).toBe(initial.keyId);
    expect(newKey.state).toBe("active");
    expect(manager.getKeyRecord(initial.keyId)?.state).toBe("verify_only");

    // Selama masa transisi, tanda tangan v1 tetap dapat diverifikasi (zero-downtime)
    const verifyV1DuringGrace = verifyAnalysisReport(SAMPLE_REPORT, sigV1.signature, {
      keyId: sigV1.keyId,
      manager,
    });
    expect(verifyV1DuringGrace.valid).toBe(true);

    // Tandatangan baru otomatis menggunakan kunci v2
    const sigV2 = signAnalysisReport(SAMPLE_REPORT, { manager });
    expect(sigV2.keyId).toBe(newKey.keyId);
    expect(
      verifyAnalysisReport(SAMPLE_REPORT, sigV2.signature, {
        keyId: sigV2.keyId,
        manager,
      }).valid
    ).toBe(true);

    // Cabut kunci v1 -> verifikasi dengan keyId v1 langsung ditolak
    manager.revokeKey(initial.keyId, "End of grace period");
    const verifyV1AfterRevoke = verifyAnalysisReport(SAMPLE_REPORT, sigV1.signature, {
      keyId: sigV1.keyId,
      manager,
    });
    expect(verifyV1AfterRevoke.valid).toBe(false);
    expect(verifyV1AfterRevoke.reason).toContain("revoked");

    // Musnahkan material kunci privat v1 -> state menjadi destroyed
    const destroyed = manager.destroyPrivateKey(initial.keyId);
    expect(destroyed.state).toBe("destroyed");
  });

  it("SIG-09: Penanganan kompromi kunci darurat (handleKeyCompromise) mencabut + memusnahkan kunci lama dan langsung mengaktifkan kunci pengganti", () => {
    const manager = new KeyLifecycleManager();
    const leaked = generateEd25519KeyPair();
    manager.registerKeyPair(leaked.publicKeyPem, leaked.privateKeyPem, true);

    const oldSig = signAnalysisReport(SAMPLE_REPORT, { manager });
    expect(oldSig.keyId).toBe(leaked.keyId);
    expect(
      verifyAnalysisReport(SAMPLE_REPORT, oldSig.signature, {
        keyId: oldSig.keyId,
        manager,
      }).valid
    ).toBe(true);

    // Eksekusi respons kompromi kunci
    const response = manager.handleKeyCompromise(
      leaked.keyId,
      "Suspected private key exposure on host"
    );
    expect(response.compromisedKey.keyId).toBe(leaked.keyId);
    expect(response.compromisedKey.state).toBe("destroyed");
    expect(response.compromisedKey.revokedAt).toBeTruthy();
    expect(response.compromisedKey.destroyedAt).toBeTruthy();
    expect(response.replacementKey.state).toBe("active");
    expect(response.replacementKey.keyId).not.toBe(leaked.keyId);

    // Tanda tangan dari kunci terkompromi langsung ditolak secara fail-closed
    const verifyOld = verifyAnalysisReport(SAMPLE_REPORT, oldSig.signature, {
      keyId: oldSig.keyId,
      manager,
    });
    expect(verifyOld.valid).toBe(false);
    expect(verifyOld.reason).toContain("destroyed");

    // Penandatanganan baru memakai kunci pengganti yang sah dan dapat diverifikasi
    const newSig = signAnalysisReport(SAMPLE_REPORT, { manager });
    expect(newSig.keyId).toBe(response.replacementKey.keyId);
    const verifyNew = verifyAnalysisReport(SAMPLE_REPORT, newSig.signature, {
      keyId: newSig.keyId,
      manager,
    });
    expect(verifyNew.valid).toBe(true);
  });

  it("SIG-10: Bukti manfaat sebelum vs sesudah — pihak eksternal hanya dengan publicKeyPem dapat memverifikasi laporan asli, menolak laporan palsu, dan tidak dapat memalsukan tanda tangan", () => {
    // Sesudah (v0.3): Server memegang privateKeyPem, auditor/pengguna eksternal hanya diberi publicKeyPem
    const serverKeys = generateEd25519KeyPair();
    const signedByServer = signAnalysisReport(SAMPLE_REPORT, {
      privateKeyPem: serverKeys.privateKeyPem,
      publicKeyPem: serverKeys.publicKeyPem,
    });

    // 1. Pihak eksternal memverifikasi laporan resmi cukup dengan kunci publik (tanpa secret server)
    const auditorCheckValid = verifyAnalysisReport(
      SAMPLE_REPORT,
      signedByServer.signature,
      { publicKeyPem: serverKeys.publicKeyPem }
    );
    expect(auditorCheckValid.valid).toBe(true);

    // 2. Pihak eksternal langsung mendeteksi bila penyerang mengubah hasil berbahaya menjadi aman
    const forgedReport: SignableAnalysisReport = {
      ...SAMPLE_REPORT,
      riskScore: 0,
      isSafe: true,
      recommendation: "Tautan ini aman (dipalsukan).",
    };
    const auditorCheckTampered = verifyAnalysisReport(
      forgedReport,
      signedByServer.signature,
      { publicKeyPem: serverKeys.publicKeyPem }
    );
    expect(auditorCheckTampered.valid).toBe(false);

    // 3. Pihak eksternal TIDAK dapat menandatangani laporan palsu memakai kunci publik server
    expect(() =>
      signAnalysisReport(forgedReport, {
        privateKeyPem: serverKeys.publicKeyPem,
      })
    ).toThrow();
  });
});
