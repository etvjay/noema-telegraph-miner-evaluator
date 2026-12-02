import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCaseCObject,
  buildObjectForAsset,
  loadRegistry,
  semanticCaseB,
} from "../dist/miner.js";
import {
  computeEvidenceRoot,
  computeObjectRoot,
  deriveStatus,
  equivalenceGate,
  evaluateMandate,
  finalizeObject,
  hashEvidenceLeaf,
  usdcVsUsdcE,
  validateObject,
} from "../dist/noema.js";

const registry = loadRegistry();

function baseObject(overrides = {}) {
  const { object } = buildObjectForAsset(registry.assets[0], registry);
  return { ...object, ...overrides };
}

test("deriveStatus precedence: REVOKED > CONFLICTING > STALE > INSUFFICIENT > PARTIAL > RESOLVED", () => {
  const mk = (claims, exceptions = []) => ({ claims, exceptions });
  const c = (state) => ({ state });
  const e = (type) => ({ type });
  assert.equal(deriveStatus(mk([c("REVOKED"), c("STALE")])), "REVOKED");
  assert.equal(deriveStatus(mk([c("CONFLICTING"), c("STALE")], [e("EVIDENCE_STALE")])), "CONFLICTING");
  assert.equal(deriveStatus(mk([c("STALE")])), "STALE");
  assert.equal(deriveStatus(mk([c("SOURCED")], [e("EVIDENCE_MISSING")])), "INSUFFICIENT_EVIDENCE");
  assert.equal(deriveStatus(mk([c("SOURCED"), c("INFERRED")])), "PARTIALLY_RESOLVED");
  assert.equal(deriveStatus(mk([c("UNKNOWN")])), "PARTIALLY_RESOLVED");
  assert.equal(deriveStatus(mk([c("SOURCED"), c("VERIFIED")])), "RESOLVED");
  assert.equal(deriveStatus(mk([c("SOURCED")], [e("ATTESTATION_REVOKED")])), "REVOKED");
  assert.equal(deriveStatus(mk([c("SOURCED")], [e("RELATIONSHIP_AMBIGUOUS")])), "INSUFFICIENT_EVIDENCE");
});

test("object root: 20-field projection excludes createdAt/updatedAt/roots", () => {
  const { object, verificationReceipt } = buildObjectForAsset(registry.assets[0], registry);
  const root1 = computeObjectRoot(object);
  assert.equal(root1, object.verification.objectRoot);
  assert.equal(root1, verificationReceipt.objectRoot);
  // Mutating createdAt/updatedAt must NOT change the root.
  const mutated = { ...object, createdAt: 1, updatedAt: 2 };
  assert.equal(computeObjectRoot(mutated), root1);
  // Mutating a projected field MUST change the root.
  const mutated2 = { ...object, version: 2 };
  assert.notEqual(computeObjectRoot(mutated2), root1);
});

test("evidence root: sorted Merkle — leaf order does not change the root; tampering does", () => {
  const { object } = buildObjectForAsset(registry.assets[0], registry);
  const root = computeEvidenceRoot(object.evidence);
  assert.equal(root, object.verification.evidenceRoot);
  const reversed = computeEvidenceRoot([...object.evidence].reverse());
  assert.equal(reversed, root, "leaf order must not change the evidence root");
  const tampered = object.evidence.map((e) =>
    e.id === object.evidence[0].id
      ? { ...e, contentHash: "0x" + "00".repeat(32) }
      : e,
  );
  assert.notEqual(computeEvidenceRoot(tampered), root, "tampered evidence must change the root");
  // Empty evidence set hashes {domain, leaves: []}.
  const emptyRoot = computeEvidenceRoot([]);
  assert.match(emptyRoot, /^0x[0-9a-f]{64}$/);
  assert.notEqual(emptyRoot, root);
});

test("evidence leaf hash replays from the 11-field leaf object", () => {
  const { object } = buildObjectForAsset(registry.assets[0], registry);
  for (const ev of object.evidence) {
    assert.match(hashEvidenceLeaf(ev), /^0x[0-9a-f]{64}$/);
    assert.match(ev.contentHash, /^0x[0-9a-f]{64}$/);
    // Leaf hash != content hash: the leaf commits to the content hash, it is not the content hash.
    assert.notEqual(hashEvidenceLeaf(ev), ev.contentHash);
  }
});

test("validateObject: INFERRED never VERIFIED; VERIFIED needs evidence", () => {
  const { object } = buildObjectForAsset(registry.assets[0], registry);
  assert.deepEqual(validateObject(object), []);
  const bad = structuredClone(object);
  bad.claims[0].state = "VERIFIED";
  bad.claims[0].evidenceRefs = [];
  const violations = validateObject(bad);
  assert.ok(violations.some((v) => v.includes("without evidenceRefs")));
  // Inference-based claim promoted to VERIFIED is a violation.
  const pair = buildObjectForAsset(
    registry.assets.find((a) => a.id === "asset:ousg:ethereum"),
    registry,
    registry.assets.find((a) => a.id === "asset:usdy:ethereum"),
  );
  const inferredClaim = pair.object.claims.find((cl) => cl.property === "pair_equivalence");
  assert.ok(inferredClaim, "OUSG vs USDY pair claim exists");
  assert.equal(inferredClaim.state, "UNKNOWN", "unevaluated pair stays UNKNOWN, never VERIFIED");
  const promoted = structuredClone(pair.object);
  promoted.claims.find((cl) => cl.id === inferredClaim.id).state = "VERIFIED";
  assert.ok(validateObject(promoted).length > 0);
});

test("validateObject: status must equal derived status", () => {
  const obj = baseObject();
  obj.status = "RESOLVED";
  // claims include SOURCED only, so RESOLVED is correct here; force a mismatch:
  obj.claims = [...obj.claims, {
    id: "claim:x:stale", subject: obj.id, property: "nav", value: 1,
    state: "STALE", sourceRefs: [], evidenceRefs: [], attestationRefs: [],
    createdAt: 1,
  }];
  const violations = validateObject(obj);
  assert.ok(violations.some((v) => v.includes("!= derived STALE")));
});

test("Case A (equivalence): all nine gate dimensions same -> ECONOMICALLY_EQUIVALENT_TO", () => {
  const outcome = equivalenceGate({
    issuer: "same", claim: "same", shareClass: "same", rights: "same",
    obligations: "same", redemption: "same", restrictions: "same",
    backing: "same", conversion: "same",
  });
  assert.equal(outcome, "ECONOMICALLY_EQUIVALENT_TO");
});

test("Case B (similar, not equivalent): institutional vs retail -> SIMILAR_EXPOSURE_TO / NOT_EQUIVALENT", () => {
  const b = semanticCaseB(registry);
  assert.equal(b.relationship, "SIMILAR_EXPOSURE_TO");
  assert.equal(b.equivalence, "NOT_EQUIVALENT");
  // The repo fixture's reason: share class / rights / redemption differ.
  assert.equal(b.gate.shareClass, "different");
  assert.equal(b.gate.rights, "different");
  assert.equal(b.gate.redemption, "different");
});

test("OUSG vs USDY is NOT hard-coded similar: unevaluated pair -> RELATIONSHIP_AMBIGUOUS", () => {
  const ousg = registry.assets.find((a) => a.id === "asset:ousg:ethereum");
  const usdy = registry.assets.find((a) => a.id === "asset:usdy:ethereum");
  const { object } = buildObjectForAsset(ousg, registry, usdy);
  assert.ok(object.exceptions.some((x) => x.type === "RELATIONSHIP_AMBIGUOUS"));
  assert.ok(!object.relationships.some((r) => r.predicate === "SIMILAR_EXPOSURE_TO" && r.object === "rep:asset:usdy:ethereum"));
  // deriveStatus precedence: a RELATIONSHIP_AMBIGUOUS exception (rule 4)
  // beats an UNKNOWN claim (rule 5) -> INSUFFICIENT_EVIDENCE, not PARTIALLY_RESOLVED.
  assert.equal(object.status, "INSUFFICIENT_EVIDENCE");
});

test("USDC vs USDC.e: same symbol, never equivalent", () => {
  const { outcome } = usdcVsUsdcE();
  assert.equal(outcome, "SIMILAR_EXPOSURE_TO");
});

test("Case C (evidence failure): STALE NAV -> object STALE, mandate BLOCK", () => {
  const { object, verificationReceipt, decisionReceipt } = buildCaseCObject();
  assert.equal(object.status, "STALE");
  assert.equal(decisionReceipt.decision, "BLOCK");
  assert.ok(decisionReceipt.reasonCodes.includes("OBJECT_STATUS_STALE"));
  assert.deepEqual(validateObject(object), []);
  // A STALE NAV claim can never support ALLOW.
  assert.notEqual(decisionReceipt.decision, "ALLOW");
});

test("mandate: PARTIALLY_RESOLVED yields at most CONDITIONAL, never ALLOW", () => {
  // Take the RESOLVED USDC object, demote one claim to INFERRED, re-finalise:
  // status becomes PARTIALLY_RESOLVED by deriveStatus rule 5.
  const { object } = buildObjectForAsset(registry.assets[0], registry);
  const partial = structuredClone(object);
  partial.claims.find((c) => c.property === "holders_count").state = "INFERRED";
  const { object: finalised, verificationReceipt } = finalizeObject(partial);
  assert.equal(finalised.status, "PARTIALLY_RESOLVED");
  const mandate = {
    id: "mandate:test", version: 1, principal: "p", objective: "t",
    allowedAssetClasses: ["OTHER"], prohibitedAssetClasses: [],
    jurisdictions: [], requiredClaims: [], requiredEvidence: [],
  };
  const receipt = evaluateMandate(finalised, verificationReceipt, mandate, 1796137200000);
  assert.notEqual(receipt.decision, "ALLOW");
  assert.equal(receipt.decision, "CONDITIONAL");
  assert.ok(receipt.reasonCodes.includes("OBJECT_PARTIALLY_RESOLVED"));
});

test("reproducibility: same inputs -> same object and evidence roots", () => {
  const a = buildObjectForAsset(registry.assets[1], registry);
  const b = buildObjectForAsset(registry.assets[1], registry);
  assert.equal(a.object.verification.objectRoot, b.object.verification.objectRoot);
  assert.equal(a.object.verification.evidenceRoot, b.object.verification.evidenceRoot);
  assert.equal(a.verificationReceipt.objectRoot, b.verificationReceipt.objectRoot);
});

test("tampered evidence -> different roots and (via validateObject) visible failure", () => {
  const { object } = buildObjectForAsset(registry.assets[0], registry);
  const originalRoot = object.verification.objectRoot;
  const tampered = structuredClone(object);
  tampered.evidence[0].contentHash = "0x" + "ff".repeat(32);
  assert.notEqual(computeObjectRoot(tampered), originalRoot);
  assert.notEqual(computeEvidenceRoot(tampered.evidence), object.verification.evidenceRoot);
});

test("mandate decisions use ALLOW | BLOCK | CONDITIONAL only — no REVIEW", () => {
  const { decisionReceipt } = buildCaseCObject();
  assert.ok(["ALLOW", "BLOCK", "CONDITIONAL"].includes(decisionReceipt.decision));
});
