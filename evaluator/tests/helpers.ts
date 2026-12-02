/**
 * Minimal answer builder for unit tests. Builds a small valid MinerAnswer
 * (one claim, one evidence, one snapshot, correct roots, ALLOW mandate)
 * that the caller can then mutate to exercise a single check.
 */
import { computeEvidenceRoot, computeObjectRoot, hashCanonical } from "../src/canonical.js";
import { evaluateMandate, POLICY_ENGINE_VERSION } from "../src/checks.js";
import { SCORER_VERSION } from "../src/canonical.js";
import type { EconomicObject, MinerAnswer } from "../src/types.js";

export const T0 = 1795555200000;
export const T1 = T0 + 3_600_000;

export function makeMinimalAnswer(): MinerAnswer {
  const payload = { nav: { currency: "USD", amount: "1.00" }, asOf: T0 };
  const contentHash = hashCanonical(payload);
  const snapshot = {
    id: "snap:ev:1",
    sourceId: "src:ev:1",
    uri: "https://example.invalid/nav",
    contentType: "application/json",
    contentHash,
    fetchedAt: T0,
    bodyStorageRef: "store:ev:1",
  };
  const evidence = {
    id: "ev:1",
    type: "API_RESPONSE" as const,
    source: snapshot.id,
    contentHash,
    locator: snapshot.uri,
    observedAt: T0,
    fetchedAt: T0,
    authority: "INDEPENDENT_ORACLE" as const,
    freshness: "FRESH" as const,
    metadata: {},
  };
  const claim = {
    id: "claim:1",
    subject: "obj:1",
    property: "nav",
    value: { currency: "USD", amount: "1.00" },
    state: "VERIFIED" as const,
    sourceRefs: [snapshot.id],
    evidenceRefs: [evidence.id],
    attestationRefs: [],
    createdAt: T0,
    observedAt: T0,
  };
  const object: EconomicObject = {
    id: "obj:1",
    version: 1,
    classification: {
      primary: "TOKENIZED_TREASURY",
      secondary: [],
      confidence: 0.9,
      claimRef: claim.id,
    },
    identifiers: [],
    representations: [],
    relationships: [],
    parties: [],
    rights: [],
    obligations: [],
    restrictions: [],
    economics: { asOf: T1, values: {}, claimRefs: [] },
    claims: [claim],
    evidence: [evidence],
    attestations: [],
    exceptions: [],
    provenance: {
      edges: [
        { id: "prov:1", from: claim.id, to: evidence.id, relation: "SUPPORTED_BY" },
        { id: "prov:2", from: evidence.id, to: snapshot.id, relation: "SOURCED_FROM" },
      ],
    },
    verification: {
      status: "PASS" as const,
      verifierVersion: SCORER_VERSION,
      checks: [
        {
          id: "check:1",
          type: "HASH_REPLAY",
          subject: "obj:1",
          result: "PASS" as const,
          evidence: [],
          ruleVersion: SCORER_VERSION,
          timestamp: T1,
        },
      ],
    },
    status: "RESOLVED" as const,
    createdAt: T0,
    updatedAt: T1,
  };
  const objectRoot = computeObjectRoot(object as never);
  const evidenceRoot = computeEvidenceRoot([evidence]);
  object.verification.objectRoot = objectRoot;
  object.verification.evidenceRoot = evidenceRoot;

  const mandate = {
    id: "mandate:1",
    version: 1,
    principal: "party:desk:1",
    objective: "test",
    allowedAssetClasses: ["TOKENIZED_TREASURY"],
    prohibitedAssetClasses: [],
    jurisdictions: [],
    requiredClaims: [{ property: "nav", requiredState: "VERIFIED" as const }],
    requiredEvidence: [{ type: "API_RESPONSE" as const }],
    expiresAt: T0 + 365 * 86_400_000,
  };
  const replayed = evaluateMandate(object as never, mandate, "PASS", T1);
  return {
    object: object as never,
    sources: [snapshot],
    evidencePayloads: { [evidence.id]: payload },
    mandate,
    verificationReceipt: {
      id: "receipt:v:1",
      objectId: "obj:1",
      objectVersion: 1,
      verifierVersion: SCORER_VERSION,
      evidenceRoot,
      objectRoot,
      checks: object.verification.checks,
      overallStatus: "PASS",
      createdAt: T1,
    },
    decisionReceipt: {
      id: "receipt:d:1",
      objectId: "obj:1",
      objectVersion: 1,
      mandateId: mandate.id,
      mandateVersion: 1,
      decision: replayed.decision,
      reasonCodes: replayed.reasonCodes,
      policyChecks: replayed.policyChecks,
      supportingClaims: replayed.supportingClaims,
      evidenceRoot,
      verificationReceiptRef: "receipt:v:1",
      policyEngineVersion: POLICY_ENGINE_VERSION,
      createdAt: T1,
    },
    asOf: T1,
  };
}
