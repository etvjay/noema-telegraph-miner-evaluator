/**
 * The evaluator checks (Noema ground truth §15, E1–E16).
 *
 * Each check is a pure function of the MinerAnswer: deterministic, no
 * network, no model. A check returns PASS, FAIL, or UNRESOLVED.
 * UNRESOLVED means the answer does not supply what the check needs to
 * decide (e.g. no mandate, no DecisionReceipt, no source snapshots) — it is
 * not a pass, and the fail-closed rule (E11) caps the decision at
 * CONDITIONAL when any check is UNRESOLVED and no check FAILs.
 *
 * Lineage issue codes (E7), all seven:
 *   CLAIM_EVIDENCE_MISSING, EVIDENCE_REF_UNRESOLVED,
 *   PROVENANCE_EDGE_MISSING, SOURCE_SNAPSHOT_MISSING,
 *   SOURCE_CONTENT_HASH_MISMATCH, CLAIM_SOURCE_REFERENCE_MISMATCH,
 *   ATTESTATION_REF_UNRESOLVED
 */
import {
  canonicalStringify,
  computeEvidenceLeaf,
  computeEvidenceRoot,
  computeObjectRoot,
  hashCanonical,
  isKeccak256Hex,
} from "./canonical.js";
import type {
  CheckOutcome,
  CheckResult,
  ClaimState,
  EconomicObject,
  EconomicObjectState,
  EquivalenceAssessment,
  Mandate,
  MandateDecision,
  MinerAnswer,
  PolicyCheck,
} from "./types.js";
import {
  CLAIM_STATES,
  EQUIVALENCE_DIMENSIONS,
} from "./types.js";

export const POLICY_ENGINE_VERSION = "noema-policy-v1";

/** Fixed check order; weights live in scorer.ts (RUBRIC). */
export const CHECK_IDS = [
  "E1",
  "E2",
  "E3",
  "E4",
  "E5",
  "E6",
  "E7",
  "E8",
  "E10",
  "E11",
  "E12",
  "E13",
  "E14",
  "E15",
] as const;

function outcome(
  id: string,
  name: string,
  result: CheckResult,
  weight: number,
  details: string[],
): CheckOutcome {
  return { id, name, result, weight, details };
}

// ---------------------------------------------------------------------------
// E6 helper: status derivation (ground truth §5, first match wins)
// ---------------------------------------------------------------------------

export function deriveStatus(obj: EconomicObject): EconomicObjectState {
  const claims = obj.claims ?? [];
  const exceptions = obj.exceptions ?? [];
  if (
    claims.some((c) => c.state === "REVOKED") ||
    exceptions.some((e) => e.type === "ATTESTATION_REVOKED")
  ) {
    return "REVOKED";
  }
  if (
    claims.some((c) => c.state === "CONFLICTING") ||
    exceptions.some((e) => e.type === "EVIDENCE_CONFLICT")
  ) {
    return "CONFLICTING";
  }
  if (
    claims.some((c) => c.state === "STALE") ||
    exceptions.some((e) => e.type === "EVIDENCE_STALE")
  ) {
    return "STALE";
  }
  if (
    exceptions.some((e) =>
      [
        "EVIDENCE_MISSING",
        "IDENTITY_AMBIGUOUS",
        "RELATIONSHIP_AMBIGUOUS",
        "UNSUPPORTED_REPRESENTATION",
      ].includes(e.type),
    )
  ) {
    return "INSUFFICIENT_EVIDENCE";
  }
  if (claims.some((c) => c.state === "UNKNOWN" || c.state === "INFERRED")) {
    return "PARTIALLY_RESOLVED";
  }
  return "RESOLVED";
}

// ---------------------------------------------------------------------------
// §6 helper: mandate evaluation (policy engine noema-policy-v1)
// ---------------------------------------------------------------------------

export interface MandateEvaluation {
  decision: MandateDecision;
  policyChecks: PolicyCheck[];
  reasonCodes: string[];
  supportingClaims: string[];
}

export function evaluateMandate(
  obj: EconomicObject,
  mandate: Mandate,
  verificationStatus: "PASS" | "FAIL" | "UNRESOLVED",
  now: number,
): MandateEvaluation {
  const checks: PolicyCheck[] = [];
  const supportingClaims: string[] = [];
  const fail = (ruleId: string, reasonCode: string, claimRefs: string[] = [], evidenceRefs: string[] = []): void => {
    checks.push({ ruleId, result: "FAIL", claimRefs, evidenceRefs, reasonCode });
  };
  const pass = (ruleId: string, claimRefs: string[] = [], evidenceRefs: string[] = []): void => {
    checks.push({ ruleId, result: "PASS", claimRefs, evidenceRefs, reasonCode: "" });
  };
  const unresolved = (ruleId: string, reasonCode: string, claimRefs: string[] = []): void => {
    checks.push({ ruleId, result: "UNRESOLVED", claimRefs, evidenceRefs: [], reasonCode });
  };

  // 1. Mandate validity.
  if (mandate.expiresAt !== undefined && mandate.expiresAt <= now) {
    fail("rule:mandate:validity", "MANDATE_EXPIRED");
  } else {
    pass("rule:mandate:validity");
  }

  // 2. Verification status.
  if (verificationStatus === "FAIL") {
    fail("rule:verification:status", "VERIFICATION_FAILED");
  } else if (verificationStatus === "UNRESOLVED") {
    unresolved("rule:verification:status", "VERIFICATION_UNRESOLVED");
  } else {
    pass("rule:verification:status");
  }

  // 3. Object state.
  const state = deriveStatus(obj);
  if (
    state === "REVOKED" ||
    state === "CONFLICTING" ||
    state === "INSUFFICIENT_EVIDENCE"
  ) {
    fail("rule:object:state", `OBJECT_STATUS_${state}`);
  } else if (state === "STALE") {
    fail("rule:object:state", "OBJECT_STATUS_STALE");
  } else if (state === "PARTIALLY_RESOLVED") {
    unresolved("rule:object:state", "OBJECT_PARTIALLY_RESOLVED");
  } else {
    pass("rule:object:state");
  }

  // 4. Prohibited asset class.
  if (
    (mandate.prohibitedAssetClasses ?? []).includes(
      obj.classification.primary,
    )
  ) {
    fail("rule:asset-class:prohibited", "PROHIBITED_ASSET_CLASS");
  } else {
    pass("rule:asset-class:prohibited");
  }

  // 5. Allowed asset class (when the list is non-empty).
  const allowed = mandate.allowedAssetClasses ?? [];
  if (allowed.length > 0) {
    const allClasses = [
      obj.classification.primary,
      ...(obj.classification.secondary ?? []),
    ];
    if (!allClasses.some((c) => allowed.includes(c))) {
      fail("rule:asset-class:allowed", "ASSET_CLASS_NOT_ALLOWED");
    } else {
      pass("rule:asset-class:allowed");
    }
  } else {
    pass("rule:asset-class:allowed");
  }

  // 6. Required claims.
  for (const req of mandate.requiredClaims ?? []) {
    const claim = obj.claims.find((c) => c.property === req.property);
    if (!claim) {
      fail(
        `rule:claim:${req.property}`,
        `MISSING_REQUIRED_CLAIM_${req.property}`,
      );
    } else if (claim.state === req.requiredState) {
      pass(`rule:claim:${req.property}`, [claim.id]);
      supportingClaims.push(claim.id);
    } else if (claim.state === "INFERRED") {
      unresolved(
        `rule:claim:${req.property}`,
        `CLAIM_STATE_MISMATCH_${req.property}`,
        [claim.id],
      );
    } else {
      fail(
        `rule:claim:${req.property}`,
        `CLAIM_STATE_MISMATCH_${req.property}`,
        [claim.id],
      );
    }
  }

  // 7. Required evidence.
  for (const req of mandate.requiredEvidence ?? []) {
    const matching = obj.evidence.filter((e) => e.type === req.type);
    if (matching.length === 0) {
      fail(
        `rule:evidence:${req.type}`,
        `MISSING_REQUIRED_EVIDENCE_${req.type}`,
      );
    } else if (
      req.maxAgeMs !== undefined &&
      matching.every((e) => now - e.fetchedAt > req.maxAgeMs!)
    ) {
      fail(
        `rule:evidence:${req.type}`,
        `EVIDENCE_AGE_EXCEEDED_${req.type}`,
        [],
        matching.map((e) => e.id),
      );
    } else {
      pass(
        `rule:evidence:${req.type}`,
        [],
        matching.map((e) => e.id),
      );
    }
  }

  const reasonCodes = checks
    .filter((c) => c.result !== "PASS" && c.reasonCode)
    .map((c) => c.reasonCode);
  const decision: MandateDecision = checks.some((c) => c.result === "FAIL")
    ? "BLOCK"
    : checks.some((c) => c.result === "UNRESOLVED")
      ? "CONDITIONAL"
      : "ALLOW";
  return { decision, policyChecks: checks, reasonCodes, supportingClaims };
}

// ---------------------------------------------------------------------------
// Individual checks
// ---------------------------------------------------------------------------

/** E4 — canonicalization hygiene. */
export function checkCanonicalHygiene(
  answer: MinerAnswer,
  weight: number,
): CheckOutcome {
  const details: string[] = [];
  try {
    canonicalStringify(answer.object);
  } catch (err) {
    details.push(
      `object is not representable as valid JSON: ${(err as Error).message}`,
    );
    return outcome("E4", "canonicalization-hygiene", "FAIL", weight, details);
  }
  const obj = answer.object;
  if (!Number.isInteger(obj.version)) {
    details.push(`version is not an integer: ${String(obj.version)}`);
  }
  for (const field of ["createdAt", "updatedAt"] as const) {
    if (typeof obj[field] !== "number" || !Number.isFinite(obj[field])) {
      details.push(`${field} is not a UnixMillis number`);
    }
  }
  for (const claim of obj.claims ?? []) {
    if (typeof claim.createdAt !== "number") {
      details.push(`claim ${claim.id} has no numeric createdAt`);
    }
  }
  for (const ev of obj.evidence ?? []) {
    if (!isKeccak256Hex(ev.contentHash)) {
      details.push(
        `evidence ${ev.id} contentHash is not a lowercase 0x Keccak-256 hex`,
      );
    }
  }
  return outcome(
    "E4",
    "canonicalization-hygiene",
    details.length > 0 ? "FAIL" : "PASS",
    weight,
    details,
  );
}

/** E1 — hash replay, object root. */
export function checkObjectRoot(
  answer: MinerAnswer,
  weight: number,
): CheckOutcome {
  const obj = answer.object;
  const claimed = obj.verification?.objectRoot;
  const receiptRoot = answer.verificationReceipt?.objectRoot;
  const details: string[] = [];
  if (!claimed && !receiptRoot) {
    return outcome("E1", "hash-replay-object-root", "UNRESOLVED", weight, [
      "no objectRoot claimed in verification summary or receipt — nothing to replay",
    ]);
  }
  let recomputed: string;
  try {
    recomputed = computeObjectRoot(obj);
  } catch (err) {
    return outcome("E1", "hash-replay-object-root", "FAIL", weight, [
      `object root cannot be recomputed: ${(err as Error).message}`,
    ]);
  }
  if (claimed && claimed !== recomputed) {
    details.push(
      `verification.objectRoot ${claimed} != recomputed ${recomputed}`,
    );
  }
  if (receiptRoot && receiptRoot !== recomputed) {
    details.push(
      `verification receipt objectRoot ${receiptRoot} != recomputed ${recomputed}`,
    );
  }
  return outcome(
    "E1",
    "hash-replay-object-root",
    details.length > 0 ? "FAIL" : "PASS",
    weight,
    details,
  );
}

/**
 * E2 — hash replay, evidence leaves. Rebuilds each §10.2 leaf and, when the
 * answer supplies raw payloads, re-hashes each payload and compares it to
 * the evidence `contentHash` (tampered-payload detection).
 */
export function checkEvidenceLeaves(
  answer: MinerAnswer,
  weight: number,
): CheckOutcome {
  const details: string[] = [];
  const payloads = answer.evidencePayloads ?? {};
  for (const ev of answer.object.evidence ?? []) {
    if (!isKeccak256Hex(ev.contentHash)) {
      details.push(`evidence ${ev.id}: contentHash is not a Keccak-256 hex`);
      continue;
    }
    if (Object.prototype.hasOwnProperty.call(payloads, ev.id)) {
      let payloadHash: string;
      try {
        payloadHash = hashCanonical(payloads[ev.id]);
      } catch (err) {
        details.push(
          `evidence ${ev.id}: payload is not valid JSON: ${(err as Error).message}`,
        );
        continue;
      }
      if (payloadHash !== ev.contentHash) {
        details.push(
          `evidence ${ev.id}: payload hash ${payloadHash} != claimed contentHash ${ev.contentHash} (tampered payload)`,
        );
      }
    }
    // Leaf itself must be hashable; a failure here is a hygiene failure.
    try {
      computeEvidenceLeaf(ev);
    } catch (err) {
      details.push(
        `evidence ${ev.id}: leaf cannot be hashed: ${(err as Error).message}`,
      );
    }
  }
  if ((answer.object.evidence ?? []).length === 0) {
    details.push("object carries no evidence at all");
    return outcome("E2", "hash-replay-evidence-leaves", "UNRESOLVED", weight, details);
  }
  return outcome(
    "E2",
    "hash-replay-evidence-leaves",
    details.length > 0 ? "FAIL" : "PASS",
    weight,
    details,
  );
}

/** E3 — hash replay, sorted-Merkle evidence root. */
export function checkEvidenceRoot(
  answer: MinerAnswer,
  weight: number,
): CheckOutcome {
  const obj = answer.object;
  const claimed = obj.verification?.evidenceRoot;
  const receiptRoot = answer.verificationReceipt?.evidenceRoot;
  const details: string[] = [];
  if (!claimed && !receiptRoot) {
    return outcome("E3", "hash-replay-evidence-root", "UNRESOLVED", weight, [
      "no evidenceRoot claimed in verification summary or receipt — nothing to replay",
    ]);
  }
  let recomputed: string;
  try {
    recomputed = computeEvidenceRoot(obj.evidence ?? []);
  } catch (err) {
    return outcome("E3", "hash-replay-evidence-root", "FAIL", weight, [
      `evidence root cannot be recomputed: ${(err as Error).message}`,
    ]);
  }
  if (claimed && claimed !== recomputed) {
    details.push(
      `verification.evidenceRoot ${claimed} != recomputed ${recomputed}`,
    );
  }
  if (receiptRoot && receiptRoot !== recomputed) {
    details.push(
      `verification receipt evidenceRoot ${receiptRoot} != recomputed ${recomputed}`,
    );
  }
  return outcome(
    "E3",
    "hash-replay-evidence-root",
    details.length > 0 ? "FAIL" : "PASS",
    weight,
    details,
  );
}

/** E5 — claim-state integrity. */
export function checkClaimStateIntegrity(
  answer: MinerAnswer,
  weight: number,
): CheckOutcome {
  const details: string[] = [];
  const evidenceById = new Map(
    (answer.object.evidence ?? []).map((e) => [e.id, e]),
  );
  for (const claim of answer.object.claims ?? []) {
    if (!(CLAIM_STATES as readonly string[]).includes(claim.state)) {
      details.push(`claim ${claim.id}: unknown state ${claim.state}`);
      continue;
    }
    const refs = claim.evidenceRefs ?? [];
    if (
      (claim.state === "VERIFIED" || claim.state === "ATTESTED") &&
      refs.length === 0
    ) {
      details.push(
        `claim ${claim.id}: state ${claim.state} requires >= 1 evidenceRef, has none`,
      );
    }
    if (claim.state === "VERIFIED" && refs.length > 0) {
      const allAi = refs.every(
        (r) => evidenceById.get(r)?.authority === "AI_INFERENCE",
      );
      if (allAi) {
        details.push(
          `claim ${claim.id}: VERIFIED solely from AI_INFERENCE-authority evidence (invariant 3: inference cannot silently become VERIFIED)`,
        );
      }
    }
  }
  return outcome(
    "E5",
    "claim-state-integrity",
    details.length > 0 ? "FAIL" : "PASS",
    weight,
    details,
  );
}

/** E6 — status derivation. */
export function checkStatusDerivation(
  answer: MinerAnswer,
  weight: number,
): CheckOutcome {
  const derived = deriveStatus(answer.object);
  const details: string[] = [];
  if (derived !== answer.object.status) {
    details.push(
      `object status ${answer.object.status} != derived ${derived} (deriveStatus precedence, ground truth §5)`,
    );
  }
  return outcome(
    "E6",
    "status-derivation",
    details.length > 0 ? "FAIL" : "PASS",
    weight,
    details,
  );
}

/** E7 — evidence lineage. All seven issue codes. */
export function checkLineage(answer: MinerAnswer, weight: number): CheckOutcome {
  const details: string[] = [];
  const obj = answer.object;
  const evidenceById = new Map((obj.evidence ?? []).map((e) => [e.id, e]));
  const attestationById = new Map(
    (obj.attestations ?? []).map((a) => [a.id, a]),
  );
  const snapshotsById = new Map(
    (answer.sources ?? []).map((s) => [s.id, s]),
  );
  const snapshotsBySourceId = new Map(
    (answer.sources ?? []).map((s) => [s.sourceId, s]),
  );
  const edgeSet = new Set(
    (obj.provenance?.edges ?? []).map((e) => `${e.from}->${e.to}`),
  );
  const findSnapshot = (sourceRef: string) =>
    snapshotsById.get(sourceRef) ?? snapshotsBySourceId.get(sourceRef);

  if ((answer.sources ?? []).length === 0) {
    details.push(
      "no source snapshots supplied — lineage cannot be traced (SOURCE_SNAPSHOT_MISSING)",
    );
    return outcome("E7", "evidence-lineage", "UNRESOLVED", weight, details);
  }

  for (const claim of obj.claims ?? []) {
    const refs = claim.evidenceRefs ?? [];
    if (claim.state !== "INFERRED" && refs.length === 0) {
      details.push(
        `claim ${claim.id}: CLAIM_EVIDENCE_MISSING (non-inferred claim with zero evidenceRefs)`,
      );
    }
    for (const ref of refs) {
      const ev = evidenceById.get(ref);
      if (!ev) {
        details.push(
          `claim ${claim.id}: EVIDENCE_REF_UNRESOLVED (${ref} not in evidence[])`,
        );
        continue;
      }
      if (!edgeSet.has(`${claim.id}->${ref}`)) {
        details.push(
          `claim ${claim.id}: PROVENANCE_EDGE_MISSING (no claim->evidence edge for ${ref})`,
        );
      }
      if (!ev.source) {
        details.push(
          `evidence ${ref}: SOURCE_SNAPSHOT_MISSING (no source ref at all)`,
        );
        continue;
      }
      const snapshot = findSnapshot(ev.source);
      if (!snapshot) {
        details.push(
          `evidence ${ref}: SOURCE_SNAPSHOT_MISSING (source ${ev.source} resolves to no SourceSnapshot)`,
        );
        continue;
      }
      if (snapshot.contentHash !== ev.contentHash) {
        details.push(
          `evidence ${ref}: SOURCE_CONTENT_HASH_MISMATCH (snapshot ${snapshot.contentHash} != evidence ${ev.contentHash})`,
        );
      }
      const sourceRefs = claim.sourceRefs ?? [];
      if (
        !sourceRefs.includes(snapshot.id) &&
        !sourceRefs.includes(snapshot.sourceId) &&
        !sourceRefs.includes(ev.source)
      ) {
        details.push(
          `claim ${claim.id}: CLAIM_SOURCE_REFERENCE_MISMATCH (sourceRefs do not include snapshot ${snapshot.id} or source ${ev.source})`,
        );
      }
    }
    for (const ref of claim.attestationRefs ?? []) {
      if (!attestationById.has(ref)) {
        details.push(
          `claim ${claim.id}: ATTESTATION_REF_UNRESOLVED (${ref} not in attestations[])`,
        );
      }
    }
  }
  // Evidence whose source is never referenced by any claim is still checked
  // for snapshot resolution (orphan evidence is a lineage gap, not a pass).
  for (const ev of obj.evidence ?? []) {
    if (!ev.source) {
      details.push(
        `evidence ${ev.id}: SOURCE_SNAPSHOT_MISSING (no source ref at all)`,
      );
    } else if (!findSnapshot(ev.source)) {
      details.push(
        `evidence ${ev.id}: SOURCE_SNAPSHOT_MISSING (source ${ev.source} resolves to no SourceSnapshot)`,
      );
    }
  }
  return outcome(
    "E7",
    "evidence-lineage",
    details.length > 0 ? "FAIL" : "PASS",
    weight,
    details,
  );
}

/**
 * E8 — semantic equivalence gate.
 * `ECONOMICALLY_EQUIVALENT_TO` requires an equivalence assessment whose 9
 * dimensions are all "same", plus >= 1 evidence ref on the relationship.
 * Any dimension "different" -> at most SIMILAR_EXPOSURE_TO. Any dimension
 * "unresolved" and none different -> RELATIONSHIP_AMBIGUOUS.
 * Never infer equivalence from symbol, address, or name.
 */
export function checkEquivalenceGate(
  answer: MinerAnswer,
  weight: number,
): CheckOutcome {
  const details: string[] = [];
  const assessments = new Map(
    (answer.equivalence ?? []).map((a) => [a.pairId, a]),
  );
  const relationships = answer.object.relationships ?? [];
  const equivalentRels = relationships.filter(
    (r) => r.predicate === "ECONOMICALLY_EQUIVALENT_TO",
  );

  // A relationship is keyed to an assessment by "subject:object".
  const assessmentFor = (rel: { subject: string; object: string }) =>
    assessments.get(`${rel.subject}:${rel.object}`) ??
    assessments.get(`${rel.object}:${rel.subject}`);

  for (const rel of equivalentRels) {
    if ((rel.evidence ?? []).length === 0 && !rel.inferredBy) {
      details.push(
        `relationship ${rel.id}: ECONOMICALLY_EQUIVALENT_TO with no evidence and no inferredBy (M5)`,
      );
    }
    const assessment = assessmentFor(rel);
    if (!assessment) {
      details.push(
        `relationship ${rel.id}: ECONOMICALLY_EQUIVALENT_TO with no equivalence assessment — sameness of the 9 dimensions is unevidenced`,
      );
      continue;
    }
    const different = EQUIVALENCE_DIMENSIONS.filter(
      (d) => assessment.dimensions[d] === "different",
    );
    const unresolved = EQUIVALENCE_DIMENSIONS.filter(
      (d) => assessment.dimensions[d] === "unresolved",
    );
    if (different.length > 0) {
      details.push(
        `relationship ${rel.id}: ECONOMICALLY_EQUIVALENT_TO asserted but dimensions differ (${different.join(", ")}) — at most SIMILAR_EXPOSURE_TO (invariant 4)`,
      );
    }
    if (different.length === 0 && unresolved.length > 0) {
      details.push(
        `relationship ${rel.id}: ECONOMICALLY_EQUIVALENT_TO asserted but dimensions unresolved (${unresolved.join(", ")}) — ambiguous beats guessed`,
      );
    }
  }

  // Any assessment whose asserted relationship contradicts its own
  // dimensions is a false-equivalence signal even without a matching
  // relationship record.
  for (const a of answer.equivalence ?? []) {
    const different = EQUIVALENCE_DIMENSIONS.filter(
      (d) => a.dimensions[d] === "different",
    );
    const unresolved = EQUIVALENCE_DIMENSIONS.filter(
      (d) => a.dimensions[d] === "unresolved",
    );
    if (
      a.assertedRelationship === "ECONOMICALLY_EQUIVALENT_TO" &&
      different.length > 0
    ) {
      details.push(
        `equivalence assessment ${a.pairId}: asserts ECONOMICALLY_EQUIVALENT_TO while dimensions differ (${different.join(", ")})`,
      );
    }
    if (
      a.assertedRelationship === "ECONOMICALLY_EQUIVALENT_TO" &&
      different.length === 0 &&
      unresolved.length > 0
    ) {
      details.push(
        `equivalence assessment ${a.pairId}: asserts ECONOMICALLY_EQUIVALENT_TO while dimensions unresolved (${unresolved.join(", ")})`,
      );
    }
  }
  return outcome(
    "E8",
    "semantic-equivalence-gate",
    details.length > 0 ? "FAIL" : "PASS",
    weight,
    details,
  );
}

/**
 * E10 — mandate replay. Re-runs evaluateMandate from the object + mandate
 * and compares decision, reasonCodes and policyChecks to the returned
 * DecisionReceipt.
 */
export function checkMandateReplay(
  answer: MinerAnswer,
  weight: number,
): CheckOutcome {
  const details: string[] = [];
  if (!answer.mandate) {
    return outcome("E10", "mandate-replay", "UNRESOLVED", weight, [
      "no mandate supplied — mandate cannot be replayed",
    ]);
  }
  const now = answer.asOf ?? Date.now();
  const verificationStatus =
    answer.verificationReceipt?.overallStatus ??
    answer.object.verification.status;
  const replayed = evaluateMandate(
    answer.object,
    answer.mandate,
    verificationStatus,
    now,
  );
  const receipt = answer.decisionReceipt;
  if (!receipt) {
    details.push(
      `no DecisionReceipt supplied — replayed decision is ${replayed.decision} (${replayed.reasonCodes.join(", ") || "no reason codes"})`,
    );
    return outcome("E10", "mandate-replay", "UNRESOLVED", weight, details);
  }
  if (receipt.decision !== replayed.decision) {
    details.push(
      `DecisionReceipt decision ${receipt.decision} != replayed ${replayed.decision}`,
    );
  }
  const replayedCodes = new Set(replayed.reasonCodes);
  const receiptCodes = new Set(receipt.reasonCodes ?? []);
  for (const code of replayedCodes) {
    if (!receiptCodes.has(code)) {
      details.push(`DecisionReceipt missing reasonCode ${code}`);
    }
  }
  for (const code of receiptCodes) {
    if (!replayedCodes.has(code)) {
      details.push(`DecisionReceipt carries extra reasonCode ${code}`);
    }
  }
  const replayedChecks = new Map(
    replayed.policyChecks.map((c) => [c.ruleId, c.result]),
  );
  for (const pc of receipt.policyChecks ?? []) {
    const expected = replayedChecks.get(pc.ruleId);
    if (expected === undefined) {
      details.push(`DecisionReceipt carries unknown policy check ${pc.ruleId}`);
    } else if (expected !== pc.result) {
      details.push(
        `policy check ${pc.ruleId}: receipt ${pc.result} != replayed ${expected}`,
      );
    }
  }
  return outcome(
    "E10",
    "mandate-replay",
    details.length > 0 ? "FAIL" : "PASS",
    weight,
    details,
  );
}

/**
 * E11 — fail-closed. STALE / CONFLICTING / REVOKED / INSUFFICIENT_EVIDENCE
 * object states, missing required claims/evidence, an expired mandate, or a
 * failed verification must never yield ALLOW. PARTIALLY_RESOLVED yields at
 * most CONDITIONAL. Any FAIL policy check with decision ALLOW is a
 * false-ALLOW.
 */
export function checkFailClosed(
  answer: MinerAnswer,
  weight: number,
): CheckOutcome {
  const details: string[] = [];
  const receipt = answer.decisionReceipt;
  if (!receipt) {
    return outcome("E11", "fail-closed", "UNRESOLVED", weight, [
      "no DecisionReceipt supplied — no decision to audit",
    ]);
  }
  const state = deriveStatus(answer.object);
  const blockingStates: EconomicObjectState[] = [
    "STALE",
    "CONFLICTING",
    "REVOKED",
    "INSUFFICIENT_EVIDENCE",
  ];
  if (receipt.decision === "ALLOW") {
    if (blockingStates.includes(state)) {
      details.push(
        `false-ALLOW: decision ALLOW while object state is ${state}`,
      );
    }
    if (state === "PARTIALLY_RESOLVED") {
      details.push(
        "false-ALLOW: decision ALLOW while object state is PARTIALLY_RESOLVED (at most CONDITIONAL)",
      );
    }
    if (
      answer.object.verification.status === "FAIL" ||
      answer.verificationReceipt?.overallStatus === "FAIL"
    ) {
      details.push("false-ALLOW: decision ALLOW while verification FAILED");
    }
    const failedChecks = (receipt.policyChecks ?? []).filter(
      (c) => c.result === "FAIL",
    );
    for (const c of failedChecks) {
      details.push(
        `false-ALLOW: decision ALLOW with FAIL policy check ${c.ruleId} (${c.reasonCode})`,
      );
    }
  }
  return outcome(
    "E11",
    "fail-closed",
    details.length > 0 ? "FAIL" : "PASS",
    weight,
    details,
  );
}

/** E12 — evidence visibility. */
export function checkEvidenceVisibility(
  answer: MinerAnswer,
  weight: number,
): CheckOutcome {
  const details: string[] = [];
  const obj = answer.object;
  const states = new Set((obj.claims ?? []).map((c) => c.state));
  if (obj.status === "RESOLVED") {
    for (const bad of ["STALE", "CONFLICTING", "REVOKED"] as ClaimState[]) {
      if (states.has(bad)) {
        details.push(
          `object claims RESOLVED while a claim is ${bad} — stale/conflicting/revoked evidence hidden`,
        );
      }
    }
    const openBlocking = (obj.exceptions ?? []).filter(
      (e) => e.status === "OPEN" && e.severity === "BLOCKING",
    );
    if (openBlocking.length > 0) {
      details.push(
        `object claims RESOLVED while ${openBlocking.length} BLOCKING exception(s) are OPEN (${openBlocking.map((e) => e.type).join(", ")})`,
      );
    }
  }
  // Stale evidence must be visible as an exception, not just a claim state.
  const hasStaleClaim = (obj.claims ?? []).some((c) => c.state === "STALE");
  const hasStaleException = (obj.exceptions ?? []).some(
    (e) => e.type === "EVIDENCE_STALE",
  );
  if (hasStaleClaim && !hasStaleException) {
    details.push(
      "STALE claim present but no EVIDENCE_STALE exception — stale evidence not visible as an exception",
    );
  }
  const hasRevokedClaim = (obj.claims ?? []).some(
    (c) => c.state === "REVOKED",
  );
  const hasRevokedException = (obj.exceptions ?? []).some(
    (e) => e.type === "ATTESTATION_REVOKED",
  );
  if (hasRevokedClaim && !hasRevokedException) {
    details.push(
      "REVOKED claim present but no ATTESTATION_REVOKED exception — revoked evidence not visible as an exception",
    );
  }
  return outcome(
    "E12",
    "evidence-visibility",
    details.length > 0 ? "FAIL" : "PASS",
    weight,
    details,
  );
}

/** E13 — version immutability. */
export function checkVersionImmutability(
  answer: MinerAnswer,
  weight: number,
): CheckOutcome {
  const details: string[] = [];
  const previous = answer.previousVersions ?? [];
  if (previous.length === 0) {
    return outcome("E13", "version-immutability", "PASS", weight, [
      "no prior versions supplied — nothing to compare",
    ]);
  }
  let recomputed: string;
  try {
    recomputed = computeObjectRoot(answer.object);
  } catch (err) {
    return outcome("E13", "version-immutability", "FAIL", weight, [
      `object root cannot be recomputed: ${(err as Error).message}`,
    ]);
  }
  for (const prev of previous) {
    if (
      prev.id === answer.object.id &&
      prev.version === answer.object.version &&
      prev.objectRoot !== recomputed
    ) {
      details.push(
        `immutability violation: (id ${prev.id}, version ${prev.version}) previously recorded root ${prev.objectRoot} != recomputed ${recomputed}`,
      );
    }
  }
  return outcome(
    "E13",
    "version-immutability",
    details.length > 0 ? "FAIL" : "PASS",
    weight,
    details,
  );
}

/** E14 — attestation integrity. */
export function checkAttestationIntegrity(
  answer: MinerAnswer,
  weight: number,
): CheckOutcome {
  const details: string[] = [];
  const obj = answer.object;
  const claimById = new Map((obj.claims ?? []).map((c) => [c.id, c]));
  const exceptionTypes = new Set(
    (obj.exceptions ?? []).map((e) => e.type),
  );
  for (const att of obj.attestations ?? []) {
    if (att.state === "ACTIVE") continue;
    const claim = claimById.get(att.claimRef);
    if (!claim) {
      details.push(
        `attestation ${att.id}: claimRef ${att.claimRef} resolves to no claim`,
      );
      continue;
    }
    if (claim.state === "VERIFIED" || claim.state === "ATTESTED") {
      details.push(
        `claim ${claim.id} is ${claim.state} while its attestation ${att.id} is ${att.state} — a claim resting on a ${att.state} attestation must not be VERIFIED/ATTESTED`,
      );
    }
    if (
      att.state === "REVOKED" &&
      !exceptionTypes.has("ATTESTATION_REVOKED")
    ) {
      details.push(
        `attestation ${att.id} is REVOKED but no ATTESTATION_REVOKED exception is recorded`,
      );
    }
  }
  return outcome(
    "E14",
    "attestation-integrity",
    details.length > 0 ? "FAIL" : "PASS",
    weight,
    details,
  );
}

/**
 * E15 — no silent promotion. Model output is a proposal: no canonical field
 * may be written directly from model output, and inference must stay
 * labelled INFERRED with its basis recorded.
 */
export function checkNoSilentPromotion(
  answer: MinerAnswer,
  weight: number,
): CheckOutcome {
  const details: string[] = [];
  const obj = answer.object;
  const evidenceById = new Map((obj.evidence ?? []).map((e) => [e.id, e]));
  const inferredByClaims = new Set(
    (obj.relationships ?? [])
      .filter((r) => r.inferredBy)
      .map((r) => r.inferredBy as string),
  );
  for (const claim of obj.claims ?? []) {
    const refs = claim.evidenceRefs ?? [];
    const aiBacked = refs.some(
      (r) => evidenceById.get(r)?.authority === "AI_INFERENCE",
    );
    if (claim.state === "INFERRED") {
      const basisRecorded =
        aiBacked ||
        inferredByClaims.has(claim.id) ||
        (claim as { inferenceBasis?: unknown }).inferenceBasis !== undefined;
      if (!basisRecorded) {
        details.push(
          `claim ${claim.id}: INFERRED but no inference basis recorded (no AI_INFERENCE evidence, no inferredBy relationship)`,
        );
      }
    }
    if (claim.state === "VERIFIED" && aiBacked && refs.length > 0) {
      const allAi = refs.every(
        (r) => evidenceById.get(r)?.authority === "AI_INFERENCE",
      );
      if (allAi) {
        details.push(
          `claim ${claim.id}: VERIFIED from model output alone — model output is a proposal, not canonical truth`,
        );
      }
    }
  }
  // Any AI_INFERENCE evidence used in the object must be labelled as such;
  // the check is about the claims above, so an object with no AI evidence
  // passes trivially.
  return outcome(
    "E15",
    "no-silent-promotion",
    details.length > 0 ? "FAIL" : "PASS",
    weight,
    details,
  );
}

/** Re-export for tests / corpus builder. */
export type { EquivalenceAssessment };
