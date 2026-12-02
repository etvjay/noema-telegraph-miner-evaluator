/**
 * Reference scorer: runs the E-checks over a MinerAnswer and assembles the
 * structured score.
 *
 * RUBRIC (weights sum to 100; documented here and in README.md):
 *
 *   E1  hash replay — object root            20
 *   E2  hash replay — evidence leaves         10
 *   E3  hash replay — evidence root           10
 *   E4  canonicalization hygiene               5
 *   E5  claim-state integrity                 10
 *   E6  status derivation                      5
 *   E7  evidence lineage                      10
 *   E8  semantic equivalence gate             10
 *   E10 mandate replay                         5
 *   E11 fail-closed                            5
 *   E12 evidence visibility                    5
 *   E13 version immutability                   2
 *   E14 attestation integrity                  2
 *   E15 no silent promotion                    1
 *   ─────────────────────────────────────────────
 *   total                                    100
 *
 * Deductions: a FAIL check deducts its full weight; an UNRESOLVED check
 * deducts half its weight. Score = 100 − deductions, clamped to [0, 100].
 *
 * Overall verdict:
 *   any FAIL check        → FAILED
 *   else verification missing / no roots to replay
 *                         → UNVERIFIED
 *   else any UNRESOLVED   → CONDITIONALLY_VERIFIED
 *   else                  → VERIFIED
 *
 * Mandate-style decision (fail-closed, ground truth §6):
 *   any FAIL check        → BLOCK
 *   else mandate present  → replayed mandate decision
 *   else any UNRESOLVED   → CONDITIONAL
 *   else                  → ALLOW
 *
 * E9 (semantic fixtures) and E16 (metrics) are not separate checks: E9 is
 * covered by the corpus (each fixture case must score to its expected
 * verdict), and E16 is reported in `metrics` on every run.
 */
import { RULE_VERSION, SCORER_VERSION } from "./canonical.js";
import {
  checkAttestationIntegrity,
  checkCanonicalHygiene,
  checkClaimStateIntegrity,
  checkEquivalenceGate,
  checkEvidenceLeaves,
  checkEvidenceRoot,
  checkEvidenceVisibility,
  checkFailClosed,
  checkLineage,
  checkMandateReplay,
  checkNoSilentPromotion,
  checkObjectRoot,
  checkStatusDerivation,
  checkVersionImmutability,
  evaluateMandate,
} from "./checks.js";
import type {
  CheckOutcome,
  MandateDecision,
  MinerAnswer,
  OverallVerdict,
  ScoreReport,
} from "./types.js";

export const CHECK_WEIGHTS: Record<string, number> = {
  E1: 20,
  E2: 10,
  E3: 10,
  E4: 5,
  E5: 10,
  E6: 5,
  E7: 10,
  E8: 10,
  E10: 5,
  E11: 5,
  E12: 5,
  E13: 2,
  E14: 2,
  E15: 1,
};

export function runChecks(answer: MinerAnswer): CheckOutcome[] {
  const w = CHECK_WEIGHTS;
  return [
    checkObjectRoot(answer, w.E1),
    checkEvidenceLeaves(answer, w.E2),
    checkEvidenceRoot(answer, w.E3),
    checkCanonicalHygiene(answer, w.E4),
    checkClaimStateIntegrity(answer, w.E5),
    checkStatusDerivation(answer, w.E6),
    checkLineage(answer, w.E7),
    checkEquivalenceGate(answer, w.E8),
    checkMandateReplay(answer, w.E10),
    checkFailClosed(answer, w.E11),
    checkEvidenceVisibility(answer, w.E12),
    checkVersionImmutability(answer, w.E13),
    checkAttestationIntegrity(answer, w.E14),
    checkNoSilentPromotion(answer, w.E15),
  ];
}

export function scoreAnswer(answer: MinerAnswer): ScoreReport {
  const checks = runChecks(answer);
  const failed = checks.filter((c) => c.result === "FAIL");
  const unresolved = checks.filter((c) => c.result === "UNRESOLVED");

  let deductions = 0;
  for (const c of failed) deductions += c.weight;
  for (const c of unresolved) deductions += c.weight / 2;
  const score = Math.max(0, Math.min(100, 100 - deductions));

  const verificationMissing =
    !answer.object.verification ||
    (!answer.object.verification.objectRoot &&
      !answer.object.verification.evidenceRoot &&
      !answer.verificationReceipt);

  let overall: OverallVerdict;
  if (failed.length > 0) overall = "FAILED";
  else if (verificationMissing) overall = "UNVERIFIED";
  else if (unresolved.length > 0) overall = "CONDITIONALLY_VERIFIED";
  else overall = "VERIFIED";

  let decision: MandateDecision;
  if (failed.length > 0) {
    decision = "BLOCK";
  } else if (answer.mandate) {
    const now = answer.asOf ?? Date.now();
    const verificationStatus =
      answer.verificationReceipt?.overallStatus ??
      answer.object.verification.status;
    decision = evaluateMandate(
      answer.object,
      answer.mandate,
      verificationStatus,
      now,
    ).decision;
  } else if (unresolved.length > 0) {
    decision = "CONDITIONAL";
  } else {
    decision = "ALLOW";
  }

  const falseEquivalence = (checks.find((c) => c.id === "E8")?.result ??
    "PASS") === "FAIL";
  const falseAllow = (checks.find((c) => c.id === "E11")?.result ?? "PASS") ===
    "FAIL";

  return {
    overall,
    decision,
    score,
    checks,
    metrics: {
      falseEquivalence,
      falseAllow,
      failedCheckIds: failed.map((c) => c.id),
      unresolvedCheckIds: unresolved.map((c) => c.id),
    },
    scorerVersion: SCORER_VERSION,
    ruleVersion: RULE_VERSION,
  };
}
