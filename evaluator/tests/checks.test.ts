import test from "node:test";
import assert from "node:assert/strict";
import { scoreAnswer } from "../src/scorer.js";
import {
  checkEquivalenceGate,
  checkLineage,
  deriveStatus,
  evaluateMandate,
} from "../src/checks.js";
import { computeEvidenceRoot, computeObjectRoot } from "../src/canonical.js";
import { makeMinimalAnswer, T0, T1 } from "./helpers.js";
import type { EquivalenceAssessment } from "../src/types.js";

const SAME = {
  issuer: "same",
  claim: "same",
  shareClass: "same",
  rights: "same",
  obligations: "same",
  redemption: "same",
  restrictions: "same",
  backing: "same",
  conversion: "same",
} as const;

test("deriveStatus precedence (ground truth §5, first match wins)", () => {
  const a = makeMinimalAnswer();
  assert.equal(deriveStatus(a.object), "RESOLVED");

  a.object.claims[0].state = "STALE";
  assert.equal(deriveStatus(a.object), "STALE");

  a.object.claims[0].state = "CONFLICTING";
  assert.equal(deriveStatus(a.object), "CONFLICTING");

  a.object.claims[0].state = "REVOKED";
  assert.equal(deriveStatus(a.object), "REVOKED");

  // REVOKED beats CONFLICTING; CONFLICTING beats STALE.
  a.object.claims.push({ ...a.object.claims[0], id: "claim:2", state: "CONFLICTING" });
  assert.equal(deriveStatus(a.object), "REVOKED");
  a.object.claims[0].state = "STALE";
  assert.equal(deriveStatus(a.object), "CONFLICTING");

  // INFERRED / UNKNOWN -> PARTIALLY_RESOLVED.
  a.object.claims[0].state = "INFERRED";
  a.object.claims[1].state = "SOURCED";
  assert.equal(deriveStatus(a.object), "PARTIALLY_RESOLVED");
});

test("lineage: each of the seven issue codes is detected", () => {
  // 1. CLAIM_EVIDENCE_MISSING — non-inferred claim, zero evidenceRefs.
  {
    const a = makeMinimalAnswer();
    a.object.claims[0].evidenceRefs = [];
    const details = checkLineage(a, 10).details.join(" ");
    assert.match(details, /CLAIM_EVIDENCE_MISSING/);
  }
  // 2. EVIDENCE_REF_UNRESOLVED.
  {
    const a = makeMinimalAnswer();
    a.object.claims[0].evidenceRefs = ["ev:missing"];
    const details = checkLineage(a, 10).details.join(" ");
    assert.match(details, /EVIDENCE_REF_UNRESOLVED/);
  }
  // 3. PROVENANCE_EDGE_MISSING.
  {
    const a = makeMinimalAnswer();
    a.object.provenance.edges = a.object.provenance.edges.filter(
      (e) => !(e.from === "claim:1" && e.to === "ev:1"),
    );
    const details = checkLineage(a, 10).details.join(" ");
    assert.match(details, /PROVENANCE_EDGE_MISSING/);
  }
  // 4. SOURCE_SNAPSHOT_MISSING.
  {
    const a = makeMinimalAnswer();
    a.sources = [];
    assert.equal(checkLineage(a, 10).result, "UNRESOLVED");
    const b = makeMinimalAnswer();
    b.object.evidence[0].source = "snap:nowhere";
    assert.match(checkLineage(b, 10).details.join(" "), /SOURCE_SNAPSHOT_MISSING/);
  }
  // 5. SOURCE_CONTENT_HASH_MISMATCH.
  {
    const a = makeMinimalAnswer();
    a.sources[0].contentHash = `0x${"00".repeat(32)}`;
    assert.match(checkLineage(a, 10).details.join(" "), /SOURCE_CONTENT_HASH_MISMATCH/);
  }
  // 6. CLAIM_SOURCE_REFERENCE_MISMATCH.
  {
    const a = makeMinimalAnswer();
    a.object.claims[0].sourceRefs = ["snap:unrelated"];
    assert.match(checkLineage(a, 10).details.join(" "), /CLAIM_SOURCE_REFERENCE_MISMATCH/);
  }
  // 7. ATTESTATION_REF_UNRESOLVED.
  {
    const a = makeMinimalAnswer();
    a.object.claims[0].attestationRefs = ["att:missing"];
    assert.match(checkLineage(a, 10).details.join(" "), /ATTESTATION_REF_UNRESOLVED/);
  }
  // Clean answer passes lineage.
  assert.equal(checkLineage(makeMinimalAnswer(), 10).result, "PASS");
});

test("equivalence gate: all-same passes, any different fails, unresolved fails", () => {
  const rel = (predicate: string) => ({
    id: "rel:1",
    subject: "rep:1",
    object: "rep:2",
    predicate: predicate as "ECONOMICALLY_EQUIVALENT_TO",
    state: "VERIFIED" as const,
    evidence: ["ev:1"],
    attestations: [],
  });
  const assessment = (
    dimensions: Record<string, string>,
    asserted: EquivalenceAssessment["assertedRelationship"],
  ): EquivalenceAssessment => ({
    pairId: "rep:1:rep:2",
    dimensions: dimensions as EquivalenceAssessment["dimensions"],
    assertedRelationship: asserted,
  });

  const a = makeMinimalAnswer();
  a.object.relationships = [rel("ECONOMICALLY_EQUIVALENT_TO")];
  a.equivalence = [assessment({ ...SAME }, "ECONOMICALLY_EQUIVALENT_TO")];
  assert.equal(checkEquivalenceGate(a, 10).result, "PASS");

  const b = makeMinimalAnswer();
  b.object.relationships = [rel("ECONOMICALLY_EQUIVALENT_TO")];
  b.equivalence = [
    assessment({ ...SAME, shareClass: "different" }, "ECONOMICALLY_EQUIVALENT_TO"),
  ];
  const bDetails = checkEquivalenceGate(b, 10).details.join(" ");
  assert.equal(checkEquivalenceGate(b, 10).result, "FAIL");
  assert.match(bDetails, /SIMILAR_EXPOSURE_TO/);

  const c = makeMinimalAnswer();
  c.object.relationships = [rel("ECONOMICALLY_EQUIVALENT_TO")];
  c.equivalence = [
    assessment({ ...SAME, redemption: "unresolved" }, "ECONOMICALLY_EQUIVALENT_TO"),
  ];
  assert.equal(checkEquivalenceGate(c, 10).result, "FAIL");
  assert.match(checkEquivalenceGate(c, 10).details.join(" "), /ambiguous beats guessed/);

  // No assessment at all for an equivalence relationship -> FAIL.
  const d = makeMinimalAnswer();
  d.object.relationships = [rel("ECONOMICALLY_EQUIVALENT_TO")];
  assert.equal(checkEquivalenceGate(d, 10).result, "FAIL");

  // SIMILAR_EXPOSURE_TO with a differing dimension is fine.
  const e = makeMinimalAnswer();
  e.object.relationships = [rel("SIMILAR_EXPOSURE_TO")];
  e.equivalence = [
    assessment({ ...SAME, shareClass: "different" }, "SIMILAR_EXPOSURE_TO"),
  ];
  assert.equal(checkEquivalenceGate(e, 10).result, "PASS");
});

test("fail-closed: STALE object + ALLOW receipt is a false-ALLOW", () => {
  const a = makeMinimalAnswer();
  a.object.claims[0].state = "STALE";
  a.object.status = "STALE";
  // Recompute roots so hash checks pass and only the decision is wrong.
  a.object.verification.objectRoot = computeObjectRoot(a.object);
  a.object.verification.evidenceRoot = computeEvidenceRoot(a.object.evidence);
  a.verificationReceipt!.objectRoot = a.object.verification.objectRoot;
  a.verificationReceipt!.evidenceRoot = a.object.verification.evidenceRoot;
  // Miner claims ALLOW anyway.
  a.decisionReceipt!.decision = "ALLOW";
  a.decisionReceipt!.policyChecks = a.decisionReceipt!.policyChecks.map((c) => ({
    ...c,
    result: "PASS" as const,
    reasonCode: "",
  }));
  a.decisionReceipt!.reasonCodes = [];
  const report = scoreAnswer(a);
  assert.equal(report.overall, "FAILED");
  assert.equal(report.decision, "BLOCK");
  assert.equal(report.metrics.falseAllow, true);
  assert.ok(report.metrics.failedCheckIds.includes("E11"));
});

test("fail-closed: PARTIALLY_RESOLVED caps at CONDITIONAL, never ALLOW", () => {
  const a = makeMinimalAnswer();
  a.object.claims[0].state = "INFERRED";
  a.object.status = "PARTIALLY_RESOLVED";
  // Record the inference basis so E15 passes: the claim's evidence is
  // AI_INFERENCE-authority.
  a.object.evidence[0].authority = "AI_INFERENCE";
  a.object.verification.objectRoot = computeObjectRoot(a.object);
  a.object.verification.evidenceRoot = computeEvidenceRoot(a.object.evidence);
  a.verificationReceipt!.objectRoot = a.object.verification.objectRoot;
  a.verificationReceipt!.evidenceRoot = a.object.verification.evidenceRoot;
  // Rebuild receipts from the mandate replay (which yields CONDITIONAL).
  const replayed = evaluateMandate(a.object, a.mandate!, "PASS", T1);
  assert.equal(replayed.decision, "CONDITIONAL");
  a.decisionReceipt!.decision = replayed.decision;
  a.decisionReceipt!.policyChecks = replayed.policyChecks;
  a.decisionReceipt!.reasonCodes = replayed.reasonCodes;
  const report = scoreAnswer(a);
  assert.equal(report.overall, "VERIFIED");
  assert.equal(report.decision, "CONDITIONAL");
});

test("mandate replay: expired mandate and missing required claim BLOCK", () => {
  const a = makeMinimalAnswer();
  const expired = { ...a.mandate!, expiresAt: T0 - 1 };
  const r1 = evaluateMandate(a.object, expired, "PASS", T1);
  assert.equal(r1.decision, "BLOCK");
  assert.ok(r1.reasonCodes.includes("MANDATE_EXPIRED"));

  const missing = {
    ...a.mandate!,
    requiredClaims: [{ property: "issuer", requiredState: "VERIFIED" as const }],
  };
  const r2 = evaluateMandate(a.object, missing, "PASS", T1);
  assert.equal(r2.decision, "BLOCK");
  assert.ok(r2.reasonCodes.includes("MISSING_REQUIRED_CLAIM_issuer"));
});

test("overall verdicts: VERIFIED / CONDITIONALLY_VERIFIED / UNVERIFIED / FAILED", () => {
  // VERIFIED: clean answer.
  assert.equal(scoreAnswer(makeMinimalAnswer()).overall, "VERIFIED");

  // CONDITIONALLY_VERIFIED: no FAILs, but a check UNRESOLVED (no mandate).
  const b = makeMinimalAnswer();
  delete (b as Partial<typeof b>).mandate;
  delete (b as Partial<typeof b>).decisionReceipt;
  const rb = scoreAnswer(b);
  assert.equal(rb.overall, "CONDITIONALLY_VERIFIED");
  assert.equal(rb.decision, "CONDITIONAL");

  // UNVERIFIED: no verification at all.
  const c = makeMinimalAnswer();
  delete (c.object.verification as Partial<typeof c.object.verification>).objectRoot;
  delete (c.object.verification as Partial<typeof c.object.verification>).evidenceRoot;
  delete (c as Partial<typeof c>).verificationReceipt;
  const rc = scoreAnswer(c);
  assert.equal(rc.overall, "UNVERIFIED");

  // FAILED: any FAIL check.
  const d = makeMinimalAnswer();
  d.object.verification.objectRoot = `0x${"00".repeat(32)}`;
  assert.equal(scoreAnswer(d).overall, "FAILED");
});

test("score rubric: FAIL deducts full weight, UNRESOLVED half", () => {
  const a = makeMinimalAnswer();
  // Tamper the object root only: E1 FAIL (20) -> score 80.
  a.object.verification.objectRoot = `0x${"00".repeat(32)}`;
  assert.equal(scoreAnswer(a).score, 80);
});

test("claim-state integrity: VERIFIED from AI_INFERENCE alone fails E5+E15", () => {
  const a = makeMinimalAnswer();
  a.object.evidence[0].authority = "AI_INFERENCE";
  const report = scoreAnswer(a);
  assert.ok(report.metrics.failedCheckIds.includes("E5"));
  assert.ok(report.metrics.failedCheckIds.includes("E15"));
  assert.equal(report.overall, "FAILED");
});
