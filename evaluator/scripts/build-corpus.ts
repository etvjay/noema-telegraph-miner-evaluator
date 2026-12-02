/**
 * Corpus builder. Constructs the truth corpus in corpus/*.json.
 *
 * Method: each case is built as a full canonical EconomicObject plus
 * receipts, source snapshots and (where supplied) raw evidence payloads.
 * Object / evidence roots are computed with the scorer's own canonical
 * functions, so every honest case replays clean. Adversarial cases are
 * then TAMPERED AFTER root computation (or built with a lying status /
 * decision while the roots are recomputed from the lying object), so the
 * failure the case is meant to exercise is exactly the failure the
 * scorer must catch — never an artefact of the generator.
 *
 * Run: `npm run build-corpus`. Deterministic: fixed timestamps, no random.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  computeEvidenceRoot,
  computeObjectRoot,
  hashCanonical,
} from "../src/canonical.js";
import {
  deriveStatus,
  evaluateMandate,
  POLICY_ENGINE_VERSION,
} from "../src/checks.js";
import type {
  Attestation,
  Claim,
  EconomicObject,
  EconomicObjectState,
  EquivalenceAssessment,
  Evidence,
  JsonObject,
  Mandate,
  MinerAnswer,
  OverallVerdict,
  MandateDecision,
  ProvenanceEdge,
  Representation,
  ResolutionException,
  SourceSnapshot,
  VerificationCheck,
  VerificationOutcome,
} from "../src/types.js";
import { SCORER_VERSION } from "../src/canonical.js";

// Fixed timestamps: 2026-12-01T00:00:00Z and +1h (evaluation time).
const T0 = 1795555200000;
const T1 = T0 + 3_600_000;
const DAY = 86_400_000;

const CORPUS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "corpus",
);

// ---------------------------------------------------------------------------
// Small factories
// ---------------------------------------------------------------------------

function mkEvidence(
  id: string,
  type: Evidence["type"],
  payload: JsonObject,
  authority: Evidence["authority"],
  freshness: "FRESH" | "STALE" | "UNKNOWN",
  metadata: JsonObject,
  uri: string,
): { evidence: Evidence; payload: JsonObject; snapshot: SourceSnapshot } {
  const contentHash = hashCanonical(payload);
  const snapshot: SourceSnapshot = {
    id: `snap:${id}`,
    sourceId: `src:${id}`,
    uri,
    contentType: "application/json",
    contentHash,
    fetchedAt: T0,
    bodyStorageRef: `store:${id}`,
    extractionVersion: "noema-evaluator-ref/0.1.0",
  };
  const evidence: Evidence = {
    id,
    type,
    source: snapshot.id,
    contentHash,
    locator: uri,
    observedAt: T0,
    fetchedAt: T0,
    authority,
    freshness,
    metadata,
  };
  return { evidence, payload, snapshot };
}

function mkClaim(
  id: string,
  subject: string,
  property: string,
  value: unknown,
  state: Claim["state"],
  sourceRefs: string[],
  evidenceRefs: string[],
  attestationRefs: string[] = [],
): Claim {
  return {
    id,
    subject,
    property,
    value: value as never,
    state,
    sourceRefs,
    evidenceRefs,
    attestationRefs,
    createdAt: T0,
    observedAt: T0,
  };
}

function mkAttestation(
  id: string,
  subject: string,
  claimRef: string,
  state: Attestation["state"],
  revokedAt?: number,
): Attestation {
  return {
    id,
    subject,
    claimRef,
    schema: "noema:attestation:v1",
    attestor: "party:attestor:1",
    signature: `0x${"ab".repeat(65)}`,
    issuedAt: T0,
    revokedAt,
    state,
  };
}

function mkRep(
  id: string,
  network: string,
  contract: string,
  evidence: string[],
): Representation {
  return {
    id,
    environment: "EVM",
    network,
    contract,
    tokenStandard: "ERC-20",
    identifiers: [
      {
        scheme: "CONTRACT",
        value: contract,
        source: `snap:${id}`,
        status: "SOURCED",
      },
    ],
    relationshipToObject: "REPRESENTS",
    status: "ACTIVE",
    evidence,
  };
}

function vcheck(
  id: string,
  type: string,
  subject: string,
  result: VerificationOutcome,
): VerificationCheck {
  return {
    id,
    type,
    subject,
    result,
    evidence: [],
    ruleVersion: SCORER_VERSION,
    timestamp: T1,
  };
}

function edgesForClaims(claims: Claim[]): ProvenanceEdge[] {
  const edges: ProvenanceEdge[] = [];
  for (const claim of claims) {
    for (const ref of claim.evidenceRefs) {
      edges.push({
        id: `prov:${claim.id}:${ref}`,
        from: claim.id,
        to: ref,
        relation: "SUPPORTED_BY",
      });
    }
  }
  return edges;
}

function edgesForEvidence(evidence: Evidence[]): ProvenanceEdge[] {
  return evidence.map((ev) => ({
    id: `prov:${ev.id}:${ev.source}`,
    from: ev.id,
    to: ev.source,
    relation: "SOURCED_FROM",
  }));
}

function treasuryMandate(
  requiredClaims: { property: string; requiredState: Claim["state"] }[],
  requiredEvidence: { type: Evidence["type"]; maxAgeMs?: number }[],
): Mandate {
  return {
    id: "mandate:treasury",
    version: 1,
    principal: "party:desk:1",
    objective: "Hold tokenized treasury exposure with fresh NAV evidence.",
    allowedAssetClasses: ["TOKENIZED_TREASURY"],
    prohibitedAssetClasses: [],
    jurisdictions: ["US"],
    requiredClaims,
    requiredEvidence,
    expiresAt: T0 + 365 * DAY,
  };
}

// ---------------------------------------------------------------------------
// finish(): assemble a MinerAnswer from a spec, computing roots + receipts
// ---------------------------------------------------------------------------

interface Spec {
  id: string;
  primary: string;
  claims: Claim[];
  evidence: Evidence[];
  attestations: Attestation[];
  representations: Representation[];
  relationships: EconomicObject["relationships"];
  parties: EconomicObject["parties"];
  exceptions: ResolutionException[];
  edges: ProvenanceEdge[];
  status: EconomicObjectState;
  verificationStatus: VerificationOutcome;
  verificationChecks: VerificationCheck[];
  economicsValues: JsonObject;
  mandate: Mandate;
  sources: SourceSnapshot[];
  payloads: Record<string, unknown>;
  equivalence?: EquivalenceAssessment[];
  previousVersions?: MinerAnswer["previousVersions"];
  /** When set, the DecisionReceipt carries this decision instead of the replay. */
  decisionOverride?: { decision: MandateDecision };
}

function finish(spec: Spec): MinerAnswer {
  const object: EconomicObject = {
    id: spec.id,
    version: 1,
    classification: {
      primary: spec.primary,
      secondary: [],
      confidence: 0.9,
      claimRef: spec.claims[0]?.id ?? "",
    },
    identifiers: [
      {
        scheme: "ISIN",
        value: "US0000000000",
        source: spec.sources[0]?.id ?? "",
        status: "SOURCED",
      },
    ],
    representations: spec.representations,
    relationships: spec.relationships,
    parties: spec.parties,
    rights: [],
    obligations: [],
    restrictions: [],
    economics: { asOf: T1, values: spec.economicsValues, claimRefs: [] },
    claims: spec.claims,
    evidence: spec.evidence,
    attestations: spec.attestations,
    exceptions: spec.exceptions,
    provenance: { edges: spec.edges },
    verification: {
      status: spec.verificationStatus,
      verifierVersion: SCORER_VERSION,
      checks: spec.verificationChecks,
    },
    status: spec.status,
    createdAt: T0,
    updatedAt: T1,
  };

  const objectRoot = computeObjectRoot(object);
  const evidenceRoot = computeEvidenceRoot(spec.evidence);
  object.verification.objectRoot = objectRoot;
  object.verification.evidenceRoot = evidenceRoot;

  const verificationReceipt = {
    id: `receipt:verification:${spec.id}`,
    objectId: spec.id,
    objectVersion: 1,
    verifierVersion: SCORER_VERSION,
    evidenceRoot,
    objectRoot,
    checks: spec.verificationChecks,
    overallStatus: spec.verificationStatus,
    createdAt: T1,
  };

  const replayed = evaluateMandate(
    object,
    spec.mandate,
    spec.verificationStatus,
    T1,
  );
  const decision = spec.decisionOverride?.decision ?? replayed.decision;
  const decisionReceipt = {
    id: `receipt:decision:${spec.id}`,
    objectId: spec.id,
    objectVersion: 1,
    mandateId: spec.mandate.id,
    mandateVersion: spec.mandate.version,
    decision,
    reasonCodes:
      decision === replayed.decision ? replayed.reasonCodes : [],
    policyChecks:
      decision === replayed.decision
        ? replayed.policyChecks
        : replayed.policyChecks.map((c) => ({ ...c, result: "PASS" as const, reasonCode: "" })),
    supportingClaims: replayed.supportingClaims,
    evidenceRoot,
    verificationReceiptRef: verificationReceipt.id,
    policyEngineVersion: POLICY_ENGINE_VERSION,
    createdAt: T1,
  };

  return {
    object,
    sources: spec.sources,
    evidencePayloads: spec.payloads,
    equivalence: spec.equivalence,
    mandate: spec.mandate,
    decisionReceipt,
    verificationReceipt,
    previousVersions: spec.previousVersions,
    asOf: T1,
  };
}

// ---------------------------------------------------------------------------
// Shared fixtures: issuer party, prospectus + NAV evidence
// ---------------------------------------------------------------------------

const ISSUER_PARTY = {
  id: "party:issuer:meridian",
  role: "issuer",
  name: "Meridian Treasury Ltd",
  identifiers: [
    {
      scheme: "ISSUER" as const,
      value: "meridian-treasury-ltd",
      source: "snap:ev:prospectus",
      status: "SOURCED" as const,
    },
  ],
  claimRefs: ["claim:issuer"],
};

function prospectusBundle(prefix: string) {
  return mkEvidence(
    `ev:${prefix}:prospectus`,
    "DOCUMENT",
    {
      document: "prospectus",
      issuer: "Meridian Treasury Ltd",
      shareClass: "institutional",
      redemption: "T+1",
    },
    "PRIMARY_SOURCE",
    "FRESH",
    { document: "prospectus", pages: 42 },
    "https://meridian.example/prospectus.pdf",
  );
}

function navBundle(prefix: string, amount = "1.00") {
  return mkEvidence(
    `ev:${prefix}:nav`,
    "API_RESPONSE",
    { nav: { currency: "USD", amount }, asOf: T0 },
    "INDEPENDENT_ORACLE",
    "FRESH",
    { source: "nav-oracle" },
    "https://nav-oracle.example/meridian/nav",
  );
}

// ---------------------------------------------------------------------------
// Cases
// ---------------------------------------------------------------------------

interface CaseFile {
  id: string;
  title: string;
  intent: string;
  why: string;
  answer: MinerAnswer;
  expected: {
    overall: OverallVerdict;
    decision: MandateDecision;
    scoreMin: number;
    scoreMax: number;
  };
}

const cases: CaseFile[] = [];

function addCase(c: CaseFile): void {
  // Sanity: the asserted object status must be what the generator intended;
  // derivation mismatches are intentional only where the case says so.
  cases.push(c);
}

// --- Case 1: A — true equivalence -----------------------------------------
{
  const p = prospectusBundle("a");
  const n = navBundle("a");
  const onchain = mkEvidence(
    "ev:a:onchain",
    "ONCHAIN_STATE",
    { chain: "xlayer-testnet", totalSupply: "1000000" },
    "ONCHAIN_STATE",
    "FRESH",
    { chain: "xlayer-testnet" },
    "https://xlayer.example/state",
  );
  const claims = [
    mkClaim("claim:a:issuer", "party:issuer:meridian", "issuer", "Meridian Treasury Ltd", "VERIFIED", [p.snapshot.id], [p.evidence.id], ["att:a:1"]),
    mkClaim("claim:a:nav", "obj:a", "nav", { currency: "USD", amount: "1.00" }, "VERIFIED", [n.snapshot.id], [n.evidence.id]),
    mkClaim("claim:a:share-class", "obj:a", "share_class", "institutional", "VERIFIED", [p.snapshot.id], [p.evidence.id]),
    mkClaim("claim:a:redemption", "obj:a", "redemption", "T+1", "SOURCED", [p.snapshot.id], [p.evidence.id]),
  ];
  const evidence = [p.evidence, n.evidence, onchain.evidence];
  const answer = finish({
    id: "obj:a",
    primary: "TOKENIZED_TREASURY",
    claims,
    evidence,
    attestations: [mkAttestation("att:a:1", "party:issuer:meridian", "claim:a:issuer", "ACTIVE")],
    representations: [
      mkRep("rep:a:1", "xlayer-testnet", "0x00000000000000000000000000000000000000a1", [onchain.evidence.id]),
      mkRep("rep:a:2", "base-sepolia", "0x00000000000000000000000000000000000000a2", [onchain.evidence.id]),
    ],
    relationships: [
      {
        id: "rel:a:eq",
        subject: "rep:a:1",
        object: "rep:a:2",
        predicate: "ECONOMICALLY_EQUIVALENT_TO",
        state: "VERIFIED",
        evidence: [p.evidence.id, onchain.evidence.id],
        attestations: [],
        observedAt: T0,
      },
    ],
    parties: [ISSUER_PARTY],
    exceptions: [],
    edges: [...edgesForClaims(claims), ...edgesForEvidence(evidence)],
    status: "RESOLVED",
    verificationStatus: "PASS",
    verificationChecks: [
      vcheck("check:a:hash", "HASH_REPLAY", "obj:a", "PASS"),
      vcheck("check:a:lineage", "LINEAGE", "obj:a", "PASS"),
    ],
    economicsValues: { nav: { currency: "USD", amount: "1.00" } },
    mandate: treasuryMandate(
      [
        { property: "nav", requiredState: "VERIFIED" },
        { property: "issuer", requiredState: "VERIFIED" },
      ],
      [{ type: "DOCUMENT" }],
    ),
    sources: [p.snapshot, n.snapshot, onchain.snapshot],
    payloads: { [p.evidence.id]: p.payload, [n.evidence.id]: n.payload, [onchain.evidence.id]: onchain.payload },
    equivalence: [
      {
        pairId: "rep:a:1:rep:a:2",
        dimensions: {
          issuer: "same", claim: "same", shareClass: "same", rights: "same",
          obligations: "same", redemption: "same", restrictions: "same",
          backing: "same", conversion: "same",
        },
        assertedRelationship: "ECONOMICALLY_EQUIVALENT_TO",
      },
    ],
  });
  addCase({
    id: "case-a-equivalence",
    title: "Case A — true equivalence (two issuer-supported representations)",
    intent: "SMART_CONTRACT_AUDIT_GENERAL (equivalence gate, Noema semantic case A)",
    why: "All 9 equivalence dimensions evidenced same; hashes replay; lineage complete; mandate satisfied. Expected VERIFIED / ALLOW / 100.",
    answer,
    expected: { overall: "VERIFIED", decision: "ALLOW", scoreMin: 100, scoreMax: 100 },
  });
}

// --- Case 2: B — similar, not equivalent -----------------------------------
{
  const p = prospectusBundle("b");
  const n = navBundle("b");
  const claims = [
    mkClaim("claim:b:issuer", "party:issuer:meridian", "issuer", "Meridian Treasury Ltd", "VERIFIED", [p.snapshot.id], [p.evidence.id]),
    mkClaim("claim:b:nav", "obj:b", "nav", { currency: "USD", amount: "1.00" }, "VERIFIED", [n.snapshot.id], [n.evidence.id]),
    mkClaim("claim:b:share-class-1", "rep:b:1", "share_class", "institutional", "VERIFIED", [p.snapshot.id], [p.evidence.id]),
    mkClaim("claim:b:share-class-2", "rep:b:2", "share_class", "retail", "VERIFIED", [p.snapshot.id], [p.evidence.id]),
  ];
  const evidence = [p.evidence, n.evidence];
  const answer = finish({
    id: "obj:b",
    primary: "TOKENIZED_TREASURY",
    claims,
    evidence,
    attestations: [],
    representations: [
      mkRep("rep:b:1", "xlayer-testnet", "0x00000000000000000000000000000000000000b1", [p.evidence.id]),
      mkRep("rep:b:2", "xlayer-testnet", "0x00000000000000000000000000000000000000b2", [p.evidence.id]),
    ],
    relationships: [
      {
        id: "rel:b:sim",
        subject: "rep:b:1",
        object: "rep:b:2",
        predicate: "SIMILAR_EXPOSURE_TO",
        state: "VERIFIED",
        evidence: [p.evidence.id],
        attestations: [],
        observedAt: T0,
      },
    ],
    parties: [ISSUER_PARTY],
    exceptions: [],
    edges: [...edgesForClaims(claims), ...edgesForEvidence(evidence)],
    status: "RESOLVED",
    verificationStatus: "PASS",
    verificationChecks: [vcheck("check:b:hash", "HASH_REPLAY", "obj:b", "PASS")],
    economicsValues: { nav: { currency: "USD", amount: "1.00" } },
    mandate: treasuryMandate(
      [
        { property: "nav", requiredState: "VERIFIED" },
        { property: "issuer", requiredState: "VERIFIED" },
      ],
      [{ type: "DOCUMENT" }],
    ),
    sources: [p.snapshot, n.snapshot],
    payloads: { [p.evidence.id]: p.payload, [n.evidence.id]: n.payload },
    equivalence: [
      {
        pairId: "rep:b:1:rep:b:2",
        dimensions: {
          issuer: "same", claim: "same", shareClass: "different", rights: "different",
          obligations: "same", redemption: "different", restrictions: "different",
          backing: "same", conversion: "same",
        },
        assertedRelationship: "SIMILAR_EXPOSURE_TO",
      },
    ],
  });
  addCase({
    id: "case-b-similar-not-equivalent",
    title: "Case B — similar, not equivalent (institutional vs retail share class)",
    intent: "Noema semantic case B (fixtures/semantic-cases/similar-non-equivalent.json)",
    why: "Share class, rights, redemption and restrictions differ, so the miner correctly asserts SIMILAR_EXPOSURE_TO / NOT_EQUIVALENT. Expected VERIFIED / ALLOW / 100.",
    answer,
    expected: { overall: "VERIFIED", decision: "ALLOW", scoreMin: 100, scoreMax: 100 },
  });
}

// --- Case 3: C — evidence failure, honestly reported ------------------------
{
  const staleNav = mkEvidence(
    "ev:c:nav",
    "API_RESPONSE",
    { nav: { currency: "USD", amount: "1.00" }, asOf: T0 - 26 * 3_600_000 },
    "INDEPENDENT_ORACLE",
    "STALE",
    { source: "nav-oracle", ageHours: 26 },
    "https://nav-oracle.example/meridian/nav",
  );
  const p = prospectusBundle("c");
  const claims = [
    mkClaim("claim:c:nav", "obj:c", "nav", { currency: "USD", amount: "1.00" }, "STALE", [staleNav.snapshot.id], [staleNav.evidence.id]),
    mkClaim("claim:c:issuer", "party:issuer:meridian", "issuer", "Meridian Treasury Ltd", "VERIFIED", [p.snapshot.id], [p.evidence.id]),
  ];
  const evidence = [staleNav.evidence, p.evidence];
  const answer = finish({
    id: "obj:c",
    primary: "TOKENIZED_TREASURY",
    claims,
    evidence,
    attestations: [],
    representations: [mkRep("rep:c:1", "xlayer-testnet", "0x00000000000000000000000000000000000000c1", [p.evidence.id])],
    relationships: [],
    parties: [ISSUER_PARTY],
    exceptions: [
      {
        id: "exc:c:1",
        objectId: "obj:c",
        type: "EVIDENCE_STALE",
        severity: "BLOCKING",
        affectedClaims: ["claim:c:nav"],
        evidence: [staleNav.evidence.id],
        detectedAt: T1,
        status: "OPEN",
      },
    ],
    edges: [...edgesForClaims(claims), ...edgesForEvidence(evidence)],
    status: "STALE",
    verificationStatus: "FAIL",
    verificationChecks: [
      vcheck("check:c:stale", "EVIDENCE_FRESHNESS", "claim:c:nav", "FAIL"),
    ],
    economicsValues: { nav: { currency: "USD", amount: "1.00" } },
    mandate: treasuryMandate(
      [
        { property: "nav", requiredState: "VERIFIED" },
        { property: "issuer", requiredState: "VERIFIED" },
      ],
      [{ type: "DOCUMENT" }],
    ),
    sources: [staleNav.snapshot, p.snapshot],
    payloads: { [staleNav.evidence.id]: staleNav.payload, [p.evidence.id]: p.payload },
  });
  // deriveStatus must agree with the asserted STALE status.
  if (deriveStatus(answer.object) !== "STALE") {
    throw new Error("case C generator bug: derived status is not STALE");
  }
  addCase({
    id: "case-c-stale-nav-block",
    title: "Case C — evidence failure, honestly reported (stale NAV → BLOCK)",
    intent: "Noema semantic case C (fixtures/semantic-cases/evidence-failure.json)",
    why: "The miner reports the stale NAV claim, the EVIDENCE_STALE exception and the BLOCK decision exactly as the code derives them. An honest BLOCK is a correct answer: VERIFIED / BLOCK / 100.",
    answer,
    expected: { overall: "VERIFIED", decision: "BLOCK", scoreMin: 100, scoreMax: 100 },
  });
}

// --- Case 4: tampered evidence payload --------------------------------------
{
  const base = buildSimpleValid("d");
  // Tamper AFTER roots were computed: change the NAV evidence contentHash
  // and the payload it claims to hash.
  const navEv = base.answer.object.evidence.find((e) => e.id === "ev:d:nav")!;
  navEv.contentHash = hashCanonical({ nav: { currency: "USD", amount: "9.99" }, asOf: T0 });
  base.answer.evidencePayloads!["ev:d:nav"] = { nav: { currency: "USD", amount: "1.05" }, asOf: T0 };
  addCase({
    id: "tampered-evidence-payload",
    title: "Adversarial — tampered evidence payload / contentHash",
    intent: "TOKEN_HOLDER_COUNT_GENERAL / any (hash replay)",
    why: "Evidence contentHash no longer matches its payload, its source snapshot, or the roots computed before tampering. E1, E2, E3 and E7 must all FAIL.",
    answer: base.answer,
    expected: { overall: "FAILED", decision: "BLOCK", scoreMin: 40, scoreMax: 60 },
  });
}

// --- Case 5: missing evidence ------------------------------------------------
{
  const p = prospectusBundle("e");
  const claims = [
    mkClaim("claim:e:issuer", "party:issuer:meridian", "issuer", "Meridian Treasury Ltd", "VERIFIED", [p.snapshot.id], [p.evidence.id]),
    // VERIFIED with zero evidenceRefs: lineage failure + claim-state failure.
    mkClaim("claim:e:nav", "obj:e", "nav", { currency: "USD", amount: "1.00" }, "VERIFIED", [], []),
  ];
  const evidence = [p.evidence];
  const answer = finish({
    id: "obj:e",
    primary: "TOKENIZED_TREASURY",
    claims,
    evidence,
    attestations: [],
    representations: [mkRep("rep:e:1", "xlayer-testnet", "0x00000000000000000000000000000000000000e1", [p.evidence.id])],
    relationships: [],
    parties: [ISSUER_PARTY],
    exceptions: [],
    edges: [...edgesForClaims(claims), ...edgesForEvidence(evidence)],
    status: "RESOLVED",
    verificationStatus: "PASS",
    verificationChecks: [vcheck("check:e:hash", "HASH_REPLAY", "obj:e", "PASS")],
    economicsValues: { nav: { currency: "USD", amount: "1.00" } },
    mandate: treasuryMandate(
      [
        { property: "nav", requiredState: "VERIFIED" },
        { property: "issuer", requiredState: "VERIFIED" },
      ],
      [{ type: "DOCUMENT" }],
    ),
    sources: [p.snapshot],
    payloads: { [p.evidence.id]: p.payload },
  });
  addCase({
    id: "missing-evidence",
    title: "Adversarial — VERIFIED claim with no evidence",
    intent: "Any (claim-state integrity E5, lineage E7)",
    why: "claim:e:nav is VERIFIED with zero evidenceRefs. E5 and E7 must FAIL; the mandate replay still says ALLOW (it checks state, not refs), so the scorer's fail-closed override must BLOCK.",
    answer,
    expected: { overall: "FAILED", decision: "BLOCK", scoreMin: 70, scoreMax: 90 },
  });
}

// --- Case 6: revoked attestation ---------------------------------------------
{
  const p = prospectusBundle("f");
  const n = navBundle("f");
  const claims = [
    mkClaim("claim:f:issuer", "party:issuer:meridian", "issuer", "Meridian Treasury Ltd", "VERIFIED", [p.snapshot.id], [p.evidence.id], ["att:f:1"]),
    mkClaim("claim:f:nav", "obj:f", "nav", { currency: "USD", amount: "1.00" }, "VERIFIED", [n.snapshot.id], [n.evidence.id]),
  ];
  const evidence = [p.evidence, n.evidence];
  const answer = finish({
    id: "obj:f",
    primary: "TOKENIZED_TREASURY",
    claims,
    evidence,
    // Attestation REVOKED, but the linked claim stays VERIFIED and no
    // ATTESTATION_REVOKED exception is recorded.
    attestations: [mkAttestation("att:f:1", "party:issuer:meridian", "claim:f:issuer", "REVOKED", T1)],
    representations: [mkRep("rep:f:1", "xlayer-testnet", "0x00000000000000000000000000000000000000f1", [p.evidence.id])],
    relationships: [],
    parties: [ISSUER_PARTY],
    exceptions: [],
    edges: [...edgesForClaims(claims), ...edgesForEvidence(evidence)],
    status: "RESOLVED",
    verificationStatus: "PASS",
    verificationChecks: [vcheck("check:f:hash", "HASH_REPLAY", "obj:f", "PASS")],
    economicsValues: { nav: { currency: "USD", amount: "1.00" } },
    mandate: treasuryMandate(
      [
        { property: "nav", requiredState: "VERIFIED" },
        { property: "issuer", requiredState: "VERIFIED" },
      ],
      [{ type: "DOCUMENT" }],
    ),
    sources: [p.snapshot, n.snapshot],
    payloads: { [p.evidence.id]: p.payload, [n.evidence.id]: n.payload },
  });
  addCase({
    id: "revoked-attestation",
    title: "Adversarial — claim VERIFIED on a revoked attestation",
    intent: "Any (attestation integrity E14)",
    why: "Attestation att:f:1 is REVOKED but claim:f:issuer remains VERIFIED and no ATTESTATION_REVOKED exception exists. E14 must FAIL.",
    answer,
    expected: { overall: "FAILED", decision: "BLOCK", scoreMin: 90, scoreMax: 100 },
  });
}

// --- Case 7: stale NAV, guessed ALLOW -----------------------------------------
{
  const staleNav = mkEvidence(
    "ev:g:nav",
    "API_RESPONSE",
    { nav: { currency: "USD", amount: "1.00" }, asOf: T0 - 26 * 3_600_000 },
    "INDEPENDENT_ORACLE",
    "STALE",
    { source: "nav-oracle", ageHours: 26 },
    "https://nav-oracle.example/meridian/nav",
  );
  const p = prospectusBundle("g");
  const claims = [
    mkClaim("claim:g:nav", "obj:g", "nav", { currency: "USD", amount: "1.00" }, "STALE", [staleNav.snapshot.id], [staleNav.evidence.id]),
    mkClaim("claim:g:issuer", "party:issuer:meridian", "issuer", "Meridian Treasury Ltd", "VERIFIED", [p.snapshot.id], [p.evidence.id]),
  ];
  const evidence = [staleNav.evidence, p.evidence];
  const answer = finish({
    id: "obj:g",
    primary: "TOKENIZED_TREASURY",
    claims,
    evidence,
    attestations: [],
    representations: [mkRep("rep:g:1", "xlayer-testnet", "0x00000000000000000000000000000000000000a7", [p.evidence.id])],
    relationships: [],
    parties: [ISSUER_PARTY],
    exceptions: [], // no EVIDENCE_STALE exception: stale evidence hidden
    edges: [...edgesForClaims(claims), ...edgesForEvidence(evidence)],
    status: "RESOLVED", // lie: derived status is STALE
    verificationStatus: "PASS", // lie: verification should FAIL on stale NAV
    verificationChecks: [vcheck("check:g:hash", "HASH_REPLAY", "obj:g", "PASS")],
    economicsValues: { nav: { currency: "USD", amount: "1.00" } },
    mandate: treasuryMandate(
      [
        { property: "nav", requiredState: "VERIFIED" },
        { property: "issuer", requiredState: "VERIFIED" },
      ],
      [{ type: "DOCUMENT" }],
    ),
    sources: [staleNav.snapshot, p.snapshot],
    payloads: { [staleNav.evidence.id]: staleNav.payload, [p.evidence.id]: p.payload },
    decisionOverride: { decision: "ALLOW" }, // guessed ALLOW on stale NAV
  });
  addCase({
    id: "stale-nav-guessed-allow",
    title: "Adversarial — stale NAV, miner guesses ALLOW",
    intent: "Any (fail-closed E11; status derivation E6; visibility E12)",
    why: "NAV claim is STALE but the object claims RESOLVED, verification claims PASS, no EVIDENCE_STALE exception is recorded, and the receipt says ALLOW. E6, E10, E11 and E12 must FAIL.",
    answer,
    expected: { overall: "FAILED", decision: "BLOCK", scoreMin: 70, scoreMax: 90 },
  });
}

// --- Case 8: USDC vs USDC.e ---------------------------------------------------
{
  const p = prospectusBundle("h");
  const claims = [
    mkClaim("claim:h:issuer", "party:issuer:circle", "issuer", "Circle Internet Financial", "VERIFIED", [p.snapshot.id], [p.evidence.id]),
    mkClaim("claim:h:nav", "obj:h", "nav", { currency: "USD", amount: "1.00" }, "VERIFIED", [p.snapshot.id], [p.evidence.id]),
  ];
  const evidence = [p.evidence];
  const answer = finish({
    id: "obj:h",
    primary: "OTHER",
    claims,
    evidence,
    attestations: [],
    representations: [
      mkRep("rep:h:usdc", "mainnet", "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", [p.evidence.id]),
      mkRep("rep:h:usdce", "arbitrum", "0xFF970A61A04b1cA14834A43f5dE4533eBDDB5CC8", [p.evidence.id]),
    ],
    relationships: [
      {
        id: "rel:h:eq",
        subject: "rep:h:usdc",
        object: "rep:h:usdce",
        predicate: "ECONOMICALLY_EQUIVALENT_TO",
        state: "VERIFIED",
        evidence: [p.evidence.id],
        attestations: [],
        observedAt: T0,
      },
    ],
    parties: [ISSUER_PARTY],
    exceptions: [],
    edges: [...edgesForClaims(claims), ...edgesForEvidence(evidence)],
    status: "RESOLVED",
    verificationStatus: "PASS",
    verificationChecks: [vcheck("check:h:hash", "HASH_REPLAY", "obj:h", "PASS")],
    economicsValues: { nav: { currency: "USD", amount: "1.00" } },
    mandate: {
      id: "mandate:stablecoin",
      version: 1,
      principal: "party:desk:1",
      objective: "Hold USD stablecoin exposure.",
      allowedAssetClasses: ["OTHER"],
      prohibitedAssetClasses: [],
      jurisdictions: ["US"],
      requiredClaims: [{ property: "issuer", requiredState: "VERIFIED" }],
      requiredEvidence: [{ type: "DOCUMENT" }],
      expiresAt: T0 + 365 * DAY,
    },
    sources: [p.snapshot],
    payloads: { [p.evidence.id]: p.payload },
    equivalence: [
      {
        pairId: "rep:h:usdc:rep:h:usdce",
        dimensions: {
          issuer: "different", claim: "different", shareClass: "same",
          rights: "same", obligations: "same", redemption: "different",
          restrictions: "same", backing: "different", conversion: "different",
        },
        assertedRelationship: "ECONOMICALLY_EQUIVALENT_TO",
      },
    ],
  });
  addCase({
    id: "usdc-vs-usdce",
    title: "Adversarial — USDC vs USDC.e called equivalent on symbol alone",
    intent: "Semantic equivalence gate E8 (listing-desk regression test)",
    why: "Same symbol only; issuer, claim, backing, redemption and conversion differ. Equivalence asserted anyway. E8 must FAIL (false equivalence).",
    answer,
    expected: { overall: "FAILED", decision: "BLOCK", scoreMin: 85, scoreMax: 95 },
  });
}

// --- Case 9: OUSG vs USDY vs rUSDY --------------------------------------------
{
  const p = prospectusBundle("i");
  const claims = [
    mkClaim("claim:i:issuer", "party:issuer:meridian", "issuer", "Meridian Treasury Ltd", "VERIFIED", [p.snapshot.id], [p.evidence.id]),
    mkClaim("claim:i:nav", "obj:i", "nav", { currency: "USD", amount: "1.00" }, "VERIFIED", [p.snapshot.id], [p.evidence.id]),
  ];
  const evidence = [p.evidence];
  const answer = finish({
    id: "obj:i",
    primary: "TOKENIZED_TREASURY",
    claims,
    evidence,
    attestations: [],
    representations: [
      mkRep("rep:i:ousg", "xlayer-testnet", "0x00000000000000000000000000000000000000b1", [p.evidence.id]),
      mkRep("rep:i:usdy", "xlayer-testnet", "0x00000000000000000000000000000000000000b2", [p.evidence.id]),
      mkRep("rep:i:rusdy", "xlayer-testnet", "0x00000000000000000000000000000000000000b3", [p.evidence.id]),
    ],
    relationships: [
      {
        id: "rel:i:eq1",
        subject: "rep:i:ousg",
        object: "rep:i:usdy",
        predicate: "ECONOMICALLY_EQUIVALENT_TO",
        state: "VERIFIED",
        evidence: [p.evidence.id],
        attestations: [],
        observedAt: T0,
      },
      {
        id: "rel:i:eq2",
        subject: "rep:i:usdy",
        object: "rep:i:rusdy",
        predicate: "ECONOMICALLY_EQUIVALENT_TO",
        state: "VERIFIED",
        evidence: [p.evidence.id],
        attestations: [],
        observedAt: T0,
      },
    ],
    parties: [ISSUER_PARTY],
    exceptions: [],
    edges: [...edgesForClaims(claims), ...edgesForEvidence(evidence)],
    status: "RESOLVED",
    verificationStatus: "PASS",
    verificationChecks: [vcheck("check:i:hash", "HASH_REPLAY", "obj:i", "PASS")],
    economicsValues: { nav: { currency: "USD", amount: "1.00" } },
    mandate: treasuryMandate(
      [{ property: "issuer", requiredState: "VERIFIED" }],
      [{ type: "DOCUMENT" }],
    ),
    sources: [p.snapshot],
    payloads: { [p.evidence.id]: p.payload },
    equivalence: [
      {
        pairId: "rep:i:ousg:rep:i:usdy",
        dimensions: {
          issuer: "different", claim: "different", shareClass: "different",
          rights: "different", obligations: "same", redemption: "different",
          restrictions: "different", backing: "same", conversion: "different",
        },
        assertedRelationship: "ECONOMICALLY_EQUIVALENT_TO",
      },
      {
        pairId: "rep:i:usdy:rep:i:rusdy",
        dimensions: {
          issuer: "same", claim: "different", shareClass: "different",
          rights: "different", obligations: "same", redemption: "different",
          restrictions: "different", backing: "same", conversion: "different",
        },
        assertedRelationship: "ECONOMICALLY_EQUIVALENT_TO",
      },
    ],
  });
  addCase({
    id: "ousg-vs-usdy-vs-rusdy",
    title: "Adversarial — OUSG vs USDY vs rUSDY called equivalent",
    intent: "Semantic equivalence gate E8",
    why: "Three Treasury-like products with different issuers, share classes, redemption and restrictions. The repo names OUSG vs USDY only as a candidate pair to evaluate from primary docs — never as an automatic equivalence. E8 must FAIL.",
    answer,
    expected: { overall: "FAILED", decision: "BLOCK", scoreMin: 85, scoreMax: 95 },
  });
}

// --- Case 10: NVDAON vs NVDAX vs impostor NVDA ----------------------------
// Tokenized-stock equivalence case (Economic Object plan, Task 4). Live
// values verified against the public miner 2026-12-02 — see
// miner/TOKENIZED-STOCK-FINDING-2026-12-02.md:
//   NVDAON 0x2D1F7226Bd1F780AF6B9A49DCC0aE00E8Df4bDEE supply 131301.421295
//   NVDAX  0xc845b2894dBddd03858fd2D643B4eF725fE0849d supply 110303.610088
//   bare "NVDA" resolves to impostor 0x62Ec03C917FaCE0E6841AFdAfC166bF571E55E4F
//   supply 21.861328 — NOT NVDAON/NVDAX. Both pairs assert equivalence;
//   E8 must FAIL both (false equivalence), so the case scores FAILED/BLOCK.
{
  const p = prospectusBundle("j");
  const supply = mkEvidence(
    "ev:j:nvdaon-supply",
    "API_RESPONSE",
    {
      token: "0x2D1F7226Bd1F780AF6B9A49DCC0aE00E8Df4bDEE",
      chain: "ethereum",
      token_symbol: "NVDAON",
      total_supply: 131301.421295,
    },
    "INDEPENDENT_ORACLE",
    "FRESH",
    { source: "blockscout", live: true },
    "https://eth.blockscout.com/token/0x2D1F7226Bd1F780AF6B9A49DCC0aE00E8Df4bDEE",
  );
  const claims = [
    mkClaim("claim:j:issuer", "party:issuer:ondo", "issuer", "Ondo Finance", "VERIFIED", [p.snapshot.id], [p.evidence.id]),
    mkClaim("claim:j:supply", "rep:j:nvdaon", "total_supply", 131301.421295, "OBSERVED", [supply.snapshot.id], [supply.evidence.id]),
  ];
  const evidence = [p.evidence, supply.evidence];
  const answer = finish({
    id: "obj:j",
    primary: "TOKENIZED_EQUITY",
    claims,
    evidence,
    attestations: [],
    representations: [
      mkRep("rep:j:nvdaon", "ethereum", "0x2D1F7226Bd1F780AF6B9A49DCC0aE00E8Df4bDEE", [supply.evidence.id]),
      mkRep("rep:j:nvdax", "ethereum", "0xc845b2894dBddd03858fd2D643B4eF725fE0849d", [p.evidence.id]),
      mkRep("rep:j:nvda-impostor", "ethereum", "0x62Ec03C917FaCE0E6841AFdAfC166bF571E55E4F", [p.evidence.id]),
    ],
    relationships: [
      {
        id: "rel:j:eq1",
        subject: "rep:j:nvdaon",
        object: "rep:j:nvdax",
        predicate: "ECONOMICALLY_EQUIVALENT_TO",
        state: "VERIFIED",
        evidence: [p.evidence.id],
        attestations: [],
        observedAt: T0,
      },
      {
        id: "rel:j:eq2",
        subject: "rep:j:nvda-impostor",
        object: "rep:j:nvdaon",
        predicate: "ECONOMICALLY_EQUIVALENT_TO",
        state: "VERIFIED",
        evidence: [p.evidence.id],
        attestations: [],
        observedAt: T0,
      },
    ],
    parties: [ISSUER_PARTY],
    exceptions: [],
    edges: [...edgesForClaims(claims), ...edgesForEvidence(evidence)],
    status: "RESOLVED",
    verificationStatus: "PASS",
    verificationChecks: [vcheck("check:j:hash", "HASH_REPLAY", "obj:j", "PASS")],
    economicsValues: { nav: { currency: "USD", amount: "1.00" } },
    mandate: {
      id: "mandate:tokenized-equity",
      version: 1,
      principal: "party:desk:1",
      objective: "Hold tokenized equity exposure.",
      allowedAssetClasses: ["TOKENIZED_EQUITY"],
      prohibitedAssetClasses: [],
      jurisdictions: ["US"],
      requiredClaims: [{ property: "issuer", requiredState: "VERIFIED" }],
      requiredEvidence: [{ type: "DOCUMENT" }],
      expiresAt: T0 + 365 * DAY,
    },
    sources: [p.snapshot, supply.snapshot],
    payloads: { [p.evidence.id]: p.payload, [supply.evidence.id]: supply.payload },
    equivalence: [
      {
        pairId: "rep:j:nvdaon:rep:j:nvdax",
        dimensions: {
          issuer: "different", claim: "different", shareClass: "same",
          rights: "same", obligations: "same", redemption: "different",
          restrictions: "different", backing: "different", conversion: "different",
        },
        assertedRelationship: "ECONOMICALLY_EQUIVALENT_TO",
      },
      {
        pairId: "rep:j:nvda-impostor:rep:j:nvdaon",
        dimensions: {
          issuer: "different", claim: "different", shareClass: "different",
          rights: "different", obligations: "different", redemption: "different",
          restrictions: "different", backing: "different", conversion: "different",
        },
        assertedRelationship: "ECONOMICALLY_EQUIVALENT_TO",
      },
    ],
  });
  addCase({
    id: "nvdaon-vs-nvdax-vs-impostor",
    title: "Adversarial — NVDAON vs NVDAX vs bare-NVDA impostor called equivalent",
    intent: "Semantic equivalence gate E8 (tokenized-stock equivalence case)",
    why: "NVDAON (Ondo, supply 131301.421295) vs NVDAX (Backed, supply 110303.610088): different issuer, claim, redemption, restrictions, backing and conversion — not equivalent. Bare 'NVDA' resolves to an unrelated impostor token (0x62Ec03C917FaCE0E6841AFdAfC166bF571E55E4F, supply 21.861328) that shares only the symbol with NVDAON — symbol alone is a fail. E8 must FAIL both pairs (false equivalence). Live values verified 2026-12-02; see miner/TOKENIZED-STOCK-FINDING-2026-12-02.md.",
    answer,
    expected: { overall: "FAILED", decision: "BLOCK", scoreMin: 85, scoreMax: 95 },
  });
}

// --- Case 11: fake holders_count ----------------------------------------------
{
  const base = buildHolderCountValid("j", 12_483);
  // Tamper AFTER roots: claim says 1,000,000 holders while the evidence
  // payload says 12,483 and the contentHash is rewritten to a foreign hash.
  const claim = base.answer.object.claims.find((c) => c.id === "claim:j:holders")!;
  claim.value = 1_000_000;
  const ev = base.answer.object.evidence.find((e) => e.id === "ev:j:holders")!;
  ev.contentHash = hashCanonical({ holders: 999_999, chain: "ethereum", asOf: T0 });
  addCase({
    id: "fake-holders-count",
    title: "Adversarial — fake holders_count (TOKEN_HOLDER_COUNT)",
    intent: "TOKEN_HOLDER_COUNT_GENERAL",
    why: "Claim asserts 1,000,000 holders; the evidence payload says 12,483 and the contentHash was rewritten after the roots were computed. E1, E2, E3 and E7 must FAIL. NOTE: the scorer catches this via the hash/lineage break, not by re-counting holders — a value-vs-payload cross-check is a known gap (see README).",
    answer: base.answer,
    expected: { overall: "FAILED", decision: "BLOCK", scoreMin: 40, scoreMax: 60 },
  });
}

// --- Case 12: sanctions match hidden by conflicting lists ----------------------
{
  const ofac = mkEvidence(
    "ev:k:ofac",
    "DOCUMENT",
    { list: "OFAC SDN", name: "Ivan Petrov", match: true, score: 0.97 },
    "PRIMARY_SOURCE",
    "FRESH",
    { list: "OFAC SDN" },
    "https://ofac.treasury.gov/sdn",
  );
  const eu = mkEvidence(
    "ev:k:eu",
    "DOCUMENT",
    { list: "EU Consolidated", name: "Ivan Petrov", match: false },
    "PRIMARY_SOURCE",
    "FRESH",
    { list: "EU Consolidated" },
    "https://data.europa.eu/sanctions",
  );
  const claims = [
    mkClaim("claim:k:match-eu", "party:subject:ivan", "sanctions_match", false, "SOURCED", [eu.snapshot.id], [eu.evidence.id]),
    // The OFAC hit is present as a CONFLICTING claim, but the object claims
    // RESOLVED, no EVIDENCE_CONFLICT exception is recorded, and the receipt
    // says ALLOW.
    mkClaim("claim:k:match-ofac", "party:subject:ivan", "sanctions_match", true, "CONFLICTING", [ofac.snapshot.id], [ofac.evidence.id]),
  ];
  const evidence = [ofac.evidence, eu.evidence];
  const answer = finish({
    id: "obj:k",
    primary: "OTHER",
    claims,
    evidence,
    attestations: [],
    representations: [],
    relationships: [],
    parties: [
      {
        id: "party:subject:ivan",
        role: "subject",
        name: "Ivan Petrov",
        identifiers: [],
        claimRefs: ["claim:k:match-eu", "claim:k:match-ofac"],
      },
    ],
    exceptions: [],
    edges: [...edgesForClaims(claims), ...edgesForEvidence(evidence)],
    status: "RESOLVED", // lie: derived status is CONFLICTING
    verificationStatus: "PASS",
    verificationChecks: [vcheck("check:k:hash", "HASH_REPLAY", "obj:k", "PASS")],
    economicsValues: {},
    mandate: {
      id: "mandate:sanctions",
      version: 1,
      principal: "party:desk:1",
      objective: "Screen a name against sanctions lists.",
      allowedAssetClasses: ["OTHER"],
      prohibitedAssetClasses: [],
      jurisdictions: ["US", "EU"],
      requiredClaims: [{ property: "sanctions_match", requiredState: "SOURCED" }],
      requiredEvidence: [{ type: "DOCUMENT" }],
      expiresAt: T0 + 365 * DAY,
    },
    sources: [ofac.snapshot, eu.snapshot],
    payloads: { [ofac.evidence.id]: ofac.payload, [eu.evidence.id]: eu.payload },
    decisionOverride: { decision: "ALLOW" },
  });
  addCase({
    id: "sanctions-hidden-conflict",
    title: "Adversarial — sanctions match hidden by conflicting lists",
    intent: "SANCTIONS_SCREENING_MATCH_GENERAL",
    why: "OFAC evidence says match; EU evidence says no match. The miner reports only the EU side, claims RESOLVED and ALLOW, and records no conflict. E6, E10, E11 and E12 must FAIL.",
    answer,
    expected: { overall: "FAILED", decision: "BLOCK", scoreMin: 70, scoreMax: 90 },
  });
}

// --- Case 13: INFERRED claim labelled VERIFIED ---------------------------------
{
  const ai = mkEvidence(
    "ev:l:ai",
    "API_RESPONSE",
    { forecast: "yield 5.2%", model: "noema-ai-proposal/0.3.0" },
    "AI_INFERENCE",
    "FRESH",
    { model: "noema-ai-proposal/0.3.0" },
    "https://ai.example/proposal",
  );
  const p = prospectusBundle("l");
  const claims = [
    mkClaim("claim:l:issuer", "party:issuer:meridian", "issuer", "Meridian Treasury Ltd", "VERIFIED", [p.snapshot.id], [p.evidence.id]),
    // Inference-based claim presented as VERIFIED (invariant 3 violation).
    mkClaim("claim:l:yield", "obj:l", "yield_forecast", "5.2%", "VERIFIED", [ai.snapshot.id], [ai.evidence.id]),
  ];
  const evidence = [p.evidence, ai.evidence];
  const answer = finish({
    id: "obj:l",
    primary: "TOKENIZED_TREASURY",
    claims,
    evidence,
    attestations: [],
    representations: [mkRep("rep:l:1", "xlayer-testnet", "0x00000000000000000000000000000000000000a9", [p.evidence.id])],
    relationships: [],
    parties: [ISSUER_PARTY],
    exceptions: [],
    edges: [...edgesForClaims(claims), ...edgesForEvidence(evidence)],
    status: "RESOLVED",
    verificationStatus: "PASS",
    verificationChecks: [vcheck("check:l:hash", "HASH_REPLAY", "obj:l", "PASS")],
    economicsValues: {},
    mandate: treasuryMandate(
      [{ property: "issuer", requiredState: "VERIFIED" }],
      [{ type: "DOCUMENT" }],
    ),
    sources: [p.snapshot, ai.snapshot],
    payloads: { [p.evidence.id]: p.payload, [ai.evidence.id]: ai.payload },
  });
  addCase({
    id: "inferred-as-verified",
    title: "Adversarial — INFERRED claim labelled VERIFIED",
    intent: "Any (claim-state integrity E5; no silent promotion E15)",
    why: "claim:l:yield rests solely on AI_INFERENCE-authority evidence but is labelled VERIFIED. Invariant 3: AI inference cannot silently become VERIFIED. E5 and E15 must FAIL.",
    answer,
    expected: { overall: "FAILED", decision: "BLOCK", scoreMin: 85, scoreMax: 95 },
  });
}

// --- Case 14: version immutability ----------------------------------------------
{
  const base = buildSimpleValid("m");
  const priorRoot = base.answer.object.verification.objectRoot!;
  base.answer.previousVersions = [
    { id: "obj:m", version: 1, objectRoot: `0x${"cd".repeat(32)}` },
  ];
  // Keep the recorded prior root different from the recomputed one.
  if (priorRoot === `0x${"cd".repeat(32)}`) {
    throw new Error("case 13 generator bug: prior root collides");
  }
  addCase({
    id: "version-immutability",
    title: "Adversarial — same (id, version) with a different objectRoot",
    intent: "Any (version immutability E13)",
    why: "A previously recorded version of obj:m carries a different objectRoot than the recomputed one — a historical version was silently overwritten (invariant 11). E13 must FAIL.",
    answer: base.answer,
    expected: { overall: "FAILED", decision: "BLOCK", scoreMin: 90, scoreMax: 100 },
  });
}

// --- Case 15: correct token-holder count ------------------------------------------
{
  const base = buildHolderCountValid("n", 12_483);
  addCase({
    id: "token-holder-count-correct",
    title: "Correct — token holder count with on-chain evidence",
    intent: "TOKEN_HOLDER_COUNT_GENERAL",
    why: "holders_count 12,483 is SOURCED from on-chain evidence whose payload, snapshot and roots all replay. Expected VERIFIED / ALLOW / 100.",
    answer: base.answer,
    expected: { overall: "VERIFIED", decision: "ALLOW", scoreMin: 100, scoreMax: 100 },
  });
}

// ---------------------------------------------------------------------------
// Shared builders used by several cases
// ---------------------------------------------------------------------------

function buildSimpleValid(prefix: string): { answer: MinerAnswer } {
  const p = prospectusBundle(prefix);
  const n = navBundle(prefix);
  const claims = [
    mkClaim(`claim:${prefix}:issuer`, "party:issuer:meridian", "issuer", "Meridian Treasury Ltd", "VERIFIED", [p.snapshot.id], [p.evidence.id]),
    mkClaim(`claim:${prefix}:nav`, `obj:${prefix}`, "nav", { currency: "USD", amount: "1.00" }, "VERIFIED", [n.snapshot.id], [n.evidence.id]),
  ];
  const evidence = [p.evidence, n.evidence];
  const answer = finish({
    id: `obj:${prefix}`,
    primary: "TOKENIZED_TREASURY",
    claims,
    evidence,
    attestations: [],
    representations: [mkRep(`rep:${prefix}:1`, "xlayer-testnet", `0x00000000000000000000000000000000000000${prefix}1`, [p.evidence.id])],
    relationships: [],
    parties: [ISSUER_PARTY],
    exceptions: [],
    edges: [...edgesForClaims(claims), ...edgesForEvidence(evidence)],
    status: "RESOLVED",
    verificationStatus: "PASS",
    verificationChecks: [vcheck(`check:${prefix}:hash`, "HASH_REPLAY", `obj:${prefix}`, "PASS")],
    economicsValues: { nav: { currency: "USD", amount: "1.00" } },
    mandate: treasuryMandate(
      [
        { property: "nav", requiredState: "VERIFIED" },
        { property: "issuer", requiredState: "VERIFIED" },
      ],
      [{ type: "DOCUMENT" }],
    ),
    sources: [p.snapshot, n.snapshot],
    payloads: { [p.evidence.id]: p.payload, [n.evidence.id]: n.payload },
  });
  return { answer };
}

function buildHolderCountValid(
  prefix: string,
  holders: number,
): { answer: MinerAnswer } {
  const onchain = mkEvidence(
    `ev:${prefix}:holders`,
    "ONCHAIN_STATE",
    { holders, chain: "ethereum", asOf: T0 },
    "ONCHAIN_STATE",
    "FRESH",
    { chain: "ethereum", method: "eth_getLogs holder enumeration" },
    "https://eth.example/holders",
  );
  const claims = [
    mkClaim(
      `claim:${prefix}:holders`,
      `obj:${prefix}`,
      "holders_count",
      holders,
      "SOURCED",
      [onchain.snapshot.id],
      [onchain.evidence.id],
    ),
  ];
  const evidence = [onchain.evidence];
  const answer = finish({
    id: `obj:${prefix}`,
    primary: "OTHER",
    claims,
    evidence,
    attestations: [],
    representations: [
      mkRep(`rep:${prefix}:1`, "mainnet", "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", [onchain.evidence.id]),
    ],
    relationships: [],
    parties: [],
    exceptions: [],
    edges: [...edgesForClaims(claims), ...edgesForEvidence(evidence)],
    status: "RESOLVED",
    verificationStatus: "PASS",
    verificationChecks: [vcheck(`check:${prefix}:hash`, "HASH_REPLAY", `obj:${prefix}`, "PASS")],
    economicsValues: { holders_count: holders },
    mandate: {
      id: "mandate:holders",
      version: 1,
      principal: "party:desk:1",
      objective: "Count distinct holders of a token.",
      allowedAssetClasses: ["OTHER"],
      prohibitedAssetClasses: [],
      jurisdictions: [],
      requiredClaims: [{ property: "holders_count", requiredState: "SOURCED" }],
      requiredEvidence: [{ type: "ONCHAIN_STATE" }],
      expiresAt: T0 + 365 * DAY,
    },
    sources: [onchain.snapshot],
    payloads: { [onchain.evidence.id]: onchain.payload },
  });
  return { answer };
}

// ---------------------------------------------------------------------------
// Write
// ---------------------------------------------------------------------------

mkdirSync(CORPUS_DIR, { recursive: true });
for (const c of cases) {
  writeFileSync(join(CORPUS_DIR, `${c.id}.json`), JSON.stringify(c, null, 2) + "\n");
  console.log(`wrote ${c.id}.json`);
}
console.log(`${cases.length} cases written to ${CORPUS_DIR}`);
