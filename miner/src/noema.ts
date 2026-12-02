/**
 * Canonical Noema core — typed exactly per
 * `packages/economic-kernel/src/types.ts` (Noema-private, head d8a2cc3).
 *
 * Deliberate divergences from the hackathon listing desk
 * (`~/workspace/noema-telegraph-hackathon/src/noema.ts`) — do NOT copy it:
 * - `version` is a NUMBER (desk used a string); timestamps are UnixMillis
 *   NUMBERS (desk used ISO strings).
 * - `classification` is EconomicClassification {primary, secondary[],
 *   confidence, claimRef} (desk used {assetClass, type, jurisdiction?}).
 * - Identifiers / representations / relationships / claims / evidence /
 *   attestations / provenance / verification / rights / obligations /
 *   restrictions are the full canonical shapes, not the desk's simplified
 *   ones. A miner returning the desk's shapes is not returning a Noema
 *   object and its objectRoot will not replay.
 * - All 16 relationship predicates (desk had 7).
 * - Domain separation embeds the domain as a JSON FIELD (HASHING_SPEC.md),
 *   never as a string prefix.
 * - Evidence root is a sorted Merkle commitment (desk never computed one).
 * - No `REVIEW` verdict anywhere: mandate decisions are ALLOW | BLOCK |
 *   CONDITIONAL only.
 * - No contract-address validation on every representation: Noema
 *   representations may be OFFCHAIN/OTHER with no contract.
 */
import {
  DOMAINS,
  canonicalStringify,
  hashCanonical,
  hashWithDomainField,
  isKeccak256Hex,
} from "./canonical.js";

export type Ref = string;
export type Hex = string;
export type UnixMillis = number;
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export const CLAIM_STATES = [
  "UNKNOWN", "OBSERVED", "SOURCED", "ATTESTED", "VERIFIED",
  "INFERRED", "CONFLICTING", "STALE", "REVOKED",
] as const;
export type ClaimState = (typeof CLAIM_STATES)[number];

export const EVIDENCE_TYPES = [
  "DOCUMENT", "ORACLE", "ONCHAIN_STATE", "ATTESTATION", "API_RESPONSE",
  "FILING", "PROOF", "OTHER",
] as const;
export type EvidenceType = (typeof EVIDENCE_TYPES)[number];

export const EVIDENCE_AUTHORITIES = [
  "PRIMARY_SOURCE", "AUTHORIZED_ATTESTOR", "ONCHAIN_STATE",
  "INDEPENDENT_ORACLE", "REFERENCE_DATA", "MARKET_DATA", "DERIVED",
  "AI_INFERENCE", "DEMO_FIXTURE",
] as const;
export type EvidenceAuthority = (typeof EVIDENCE_AUTHORITIES)[number];

export const ECONOMIC_OBJECT_STATES = [
  "RESOLVED", "PARTIALLY_RESOLVED", "CONFLICTING", "STALE",
  "INSUFFICIENT_EVIDENCE", "REVOKED", "UNSUPPORTED",
] as const;
export type EconomicObjectState = (typeof ECONOMIC_OBJECT_STATES)[number];

export const VERIFICATION_OUTCOMES = ["PASS", "FAIL", "UNRESOLVED"] as const;
export type VerificationOutcome = (typeof VERIFICATION_OUTCOMES)[number];

export const RELATIONSHIP_TYPES = [
  "REPRESENTS", "BRIDGED_REPRESENTATION_OF", "WRAPPED_REPRESENTATION_OF",
  "SHARE_CLASS_OF", "CLAIM_ON", "ISSUED_BY", "BACKED_BY", "CUSTODIED_BY",
  "REDEEMABLE_FOR", "DERIVATIVE_OF", "COLLATERALIZED_BY", "GUARANTEED_BY",
  "FUNCTIONALLY_FUNGIBLE_WITH", "ECONOMICALLY_EQUIVALENT_TO",
  "SIMILAR_EXPOSURE_TO", "SUPERSEDES",
] as const;
export type RelationshipType = (typeof RELATIONSHIP_TYPES)[number];

export const EXCEPTION_TYPES = [
  "EVIDENCE_STALE", "EVIDENCE_CONFLICT", "EVIDENCE_MISSING",
  "IDENTITY_AMBIGUOUS", "RELATIONSHIP_AMBIGUOUS", "ATTESTATION_REVOKED",
  "SOURCE_FAILURE", "VERIFICATION_FAILED", "POLICY_AMBIGUOUS",
  "UNSUPPORTED_REPRESENTATION",
] as const;
export type ResolutionExceptionType = (typeof EXCEPTION_TYPES)[number];

export type ExceptionSeverity = "INFO" | "WARNING" | "BLOCKING";
export type ExceptionStatus = "OPEN" | "RESOLVED" | "SUPERSEDED" | "WAIVED";

export interface ExternalIdentifier {
  scheme: "CAIP19" | "DTI" | "ISIN" | "CUSIP" | "CONTRACT" | "ISSUER" | "CUSTOM";
  value: string;
  namespace?: string;
  source: Ref;
  status: ClaimState;
}

export interface EconomicClassification {
  primary: string;
  secondary: string[];
  confidence: number;
  claimRef: Ref;
}

export interface Representation {
  id: Ref;
  environment: "EVM" | "SOLANA" | "CANTON" | "OFFCHAIN" | "OTHER";
  network?: string;
  contract?: string;
  tokenStandard?: string;
  identifiers: ExternalIdentifier[];
  relationshipToObject: Ref;
  status: "ACTIVE" | "SUSPENDED" | "REVOKED" | "UNKNOWN";
  evidence: Ref[];
}

export interface EconomicRelationship {
  id: Ref;
  subject: Ref;
  predicate: RelationshipType;
  object: Ref;
  state: ClaimState;
  evidence: Ref[];
  attestations: Ref[];
  inferredBy?: Ref;
  confidence?: number;
  observedAt?: UnixMillis;
  validFrom?: UnixMillis;
  validUntil?: UnixMillis;
}

export interface Claim<T = JsonValue> {
  id: Ref;
  subject: Ref;
  property: string;
  value: T;
  unit?: string;
  state: ClaimState;
  sourceRefs: Ref[];
  evidenceRefs: Ref[];
  attestationRefs: Ref[];
  confidence?: number;
  observedAt?: UnixMillis;
  validFrom?: UnixMillis;
  expiresAt?: UnixMillis;
  supersedes?: Ref;
  createdAt: UnixMillis;
}

export interface Evidence {
  id: Ref;
  type: EvidenceType;
  source: Ref;
  contentHash: Hex;
  locator?: string;
  observedAt: UnixMillis;
  fetchedAt: UnixMillis;
  authority: EvidenceAuthority;
  freshness?: "FRESH" | "STALE" | "UNKNOWN";
  metadata: JsonObject;
}

export interface Attestation {
  id: Ref;
  subject: Ref;
  claimRef: Ref;
  schema: string;
  attestor: Ref;
  evidenceRoot?: Hex;
  signature: Hex;
  issuedAt: UnixMillis;
  expiresAt?: UnixMillis;
  revokedAt?: UnixMillis;
  state: "ACTIVE" | "EXPIRED" | "REVOKED";
}

export interface EconomicParty {
  id: Ref;
  role: string;
  name: string;
  identifiers: ExternalIdentifier[];
  claimRefs: Ref[];
}

export interface EconomicRight {
  id: Ref;
  type: string;
  holder?: Ref;
  terms: JsonObject;
  claimRefs: Ref[];
}

export interface EconomicObligation {
  id: Ref;
  type: string;
  obligor?: Ref;
  terms: JsonObject;
  claimRefs: Ref[];
}

export interface Restriction {
  id: Ref;
  type: string;
  scope: string;
  claimRefs: Ref[];
  evidenceRefs: Ref[];
}

export interface EconomicState {
  asOf: UnixMillis;
  values: JsonObject;
  claimRefs: Ref[];
}

export interface ProvenanceEdge {
  id: Ref;
  from: Ref;
  to: Ref;
  relation: string;
}

export interface ProvenanceGraph {
  edges: ProvenanceEdge[];
}

export interface ResolutionException {
  id: Ref;
  objectId: Ref;
  type: ResolutionExceptionType;
  severity: ExceptionSeverity;
  affectedClaims: Ref[];
  evidence: Ref[];
  detectedAt: UnixMillis;
  status: ExceptionStatus;
  resolutionOptions?: string[];
}

export interface VerificationCheck {
  id: Ref;
  type: string;
  subject: Ref;
  result: VerificationOutcome;
  evidence: Ref[];
  ruleVersion: string;
  timestamp: UnixMillis;
  reason?: string;
}

export interface VerificationSummary {
  status: VerificationOutcome;
  verifierVersion: string;
  checks: VerificationCheck[];
  objectRoot?: Hex;
  evidenceRoot?: Hex;
}

export interface EconomicObject {
  id: Ref;
  version: number;
  classification: EconomicClassification;
  identifiers: ExternalIdentifier[];
  representations: Representation[];
  relationships: EconomicRelationship[];
  parties: EconomicParty[];
  rights: EconomicRight[];
  obligations: EconomicObligation[];
  restrictions: Restriction[];
  economics: EconomicState;
  claims: Claim[];
  evidence: Evidence[];
  attestations: Attestation[];
  exceptions: ResolutionException[];
  provenance: ProvenanceGraph;
  verification: VerificationSummary;
  status: EconomicObjectState;
  createdAt: UnixMillis;
  updatedAt: UnixMillis;
}

export interface Money {
  currency: string;
  amount: string;
}

export interface ClaimRequirement {
  property: string;
  requiredState: ClaimState;
}

export interface EvidenceRequirement {
  type: EvidenceType;
  maxAgeMs?: number;
}

export interface Mandate {
  id: Ref;
  version: number;
  principal: Ref;
  objective: string;
  capital?: Money;
  allowedAssetClasses: string[];
  prohibitedAssetClasses: string[];
  minYieldBps?: number;
  maxRedemptionPeriodMs?: number;
  maxEvidenceAgeMs?: number;
  jurisdictions: string[];
  requiredClaims: ClaimRequirement[];
  requiredEvidence: EvidenceRequirement[];
  expiresAt?: UnixMillis;
}

export interface PolicyCheck {
  ruleId: Ref;
  result: VerificationOutcome;
  claimRefs: Ref[];
  evidenceRefs: Ref[];
  reasonCode: string;
}

export type MandateDecision = "ALLOW" | "BLOCK" | "CONDITIONAL";

export interface VerificationReceipt {
  id: Ref;
  objectId: Ref;
  objectVersion: number;
  verifierVersion: string;
  evidenceRoot: Hex;
  objectRoot: Hex;
  checks: VerificationCheck[];
  overallStatus: VerificationOutcome;
  createdAt: UnixMillis;
}

export interface DecisionReceipt {
  id: Ref;
  objectId: Ref;
  objectVersion: number;
  mandateId: Ref;
  mandateVersion: number;
  decision: MandateDecision;
  reasonCodes: string[];
  policyChecks: PolicyCheck[];
  supportingClaims: Ref[];
  evidenceRoot: Hex;
  verificationReceiptRef: Ref;
  policyEngineVersion: string;
  createdAt: UnixMillis;
}

export const VERIFIER_VERSION = "noema-miner-verifier-v1";
export const POLICY_ENGINE_VERSION = "noema-policy-v1";

/** Sort an array of objects by stable `id` (the reducer's normalisation). */
export function sortById<T extends { id: string }>(arr: readonly T[]): T[] {
  return [...arr].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Identifiers carry no `id`; sort them by scheme + value for the same
 *  deterministic ordering. */
export function sortIdentifiers<T extends { scheme: string; value: string }>(
  arr: readonly T[],
): T[] {
  return [...arr].sort((a, b) => {
    const ka = `${a.scheme}:${a.value}`;
    const kb = `${b.scheme}:${b.value}`;
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });
}

/**
 * deriveStatus — precedence is fixed, first match wins
 * (packages/noema-core/src/index.ts):
 * 1. any claim REVOKED, or any exception ATTESTATION_REVOKED -> REVOKED
 * 2. any claim CONFLICTING, or any exception EVIDENCE_CONFLICT -> CONFLICTING
 * 3. any claim STALE, or any exception EVIDENCE_STALE -> STALE
 * 4. any exception EVIDENCE_MISSING | IDENTITY_AMBIGUOUS |
 *    RELATIONSHIP_AMBIGUOUS | UNSUPPORTED_REPRESENTATION -> INSUFFICIENT_EVIDENCE
 * 5. any claim UNKNOWN or INFERRED -> PARTIALLY_RESOLVED
 * 6. otherwise -> RESOLVED
 */
export function deriveStatus(obj: {
  claims: Claim[];
  exceptions: ResolutionException[];
}): EconomicObjectState {
  const claimStates = new Set(obj.claims.map((c) => c.state));
  const excTypes = new Set(obj.exceptions.map((e) => e.type));
  if (claimStates.has("REVOKED") || excTypes.has("ATTESTATION_REVOKED")) return "REVOKED";
  if (claimStates.has("CONFLICTING") || excTypes.has("EVIDENCE_CONFLICT")) return "CONFLICTING";
  if (claimStates.has("STALE") || excTypes.has("EVIDENCE_STALE")) return "STALE";
  if (
    excTypes.has("EVIDENCE_MISSING") ||
    excTypes.has("IDENTITY_AMBIGUOUS") ||
    excTypes.has("RELATIONSHIP_AMBIGUOUS") ||
    excTypes.has("UNSUPPORTED_REPRESENTATION")
  ) {
    return "INSUFFICIENT_EVIDENCE";
  }
  if (claimStates.has("UNKNOWN") || claimStates.has("INFERRED")) return "PARTIALLY_RESOLVED";
  return "RESOLVED";
}

/**
 * Evidence leaf (HASHING_SPEC.md §10.2): the domain is a FIELD inside the
 * hashed JSON object. The leaf's `contentHash` is the Keccak-256 of the
 * canonical JSON of the underlying content descriptor — the leaf hash and
 * the content hash are different values; do not conflate them.
 */
export function evidenceLeafObject(ev: Evidence): Record<string, unknown> {
  return {
    domain: DOMAINS.evidenceLeaf,
    id: ev.id,
    type: ev.type,
    source: ev.source,
    contentHash: ev.contentHash,
    locator: ev.locator ?? null,
    observedAt: ev.observedAt,
    fetchedAt: ev.fetchedAt,
    authority: ev.authority,
    freshness: ev.freshness ?? null,
    metadata: ev.metadata,
  };
}

/** Keccak-256 of the canonical leaf object. */
export function hashEvidenceLeaf(ev: Evidence): Hex {
  return hashCanonical(evidenceLeafObject(ev));
}

/**
 * Sorted Merkle evidence root (HASHING_SPEC.md §10.3): leaves sorted
 * lexicographically by digest; a pair is formed by sorting the two child
 * digests lexicographically and hashing the canonical object
 * {domain, left, right}; an odd final node is duplicated; an empty evidence
 * set hashes {domain, leaves: []}.
 */
export function computeEvidenceRoot(evidence: readonly Evidence[]): Hex {
  if (evidence.length === 0) {
    return hashWithDomainField(DOMAINS.evidenceMerkle, { leaves: [] });
  }
  let level: string[] = evidence.map(hashEvidenceLeaf).sort();
  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = i + 1 < level.length ? level[i + 1] : level[i]; // odd node duplicated
      const [a, b] = [left, right].sort();
      next.push(hashWithDomainField(DOMAINS.evidenceMerkle, { left: a, right: b }));
    }
    level = next;
  }
  return level[0];
}

/**
 * Object root (HASHING_SPEC.md §10.1): exactly the 20-field projection.
 * Excluded: createdAt, updatedAt, verification.objectRoot,
 * verification.evidenceRoot. The domain is embedded as a field of the
 * projected object. Arrays are sorted by stable `id` first.
 */
export function objectProjection(obj: EconomicObject): Record<string, unknown> {
  return {
    domain: DOMAINS.economicObject,
    id: obj.id,
    version: obj.version,
    classification: obj.classification,
    identifiers: sortIdentifiers(obj.identifiers.map((x) => x)),
    representations: sortById(
      obj.representations.map((r) => ({
        ...r,
        identifiers: sortIdentifiers(r.identifiers),
      })),
    ),
    relationships: sortById(obj.relationships),
    parties: sortById(
      obj.parties.map((p) => ({
        ...p,
        identifiers: sortIdentifiers(p.identifiers),
      })),
    ),
    rights: sortById(obj.rights),
    obligations: sortById(obj.obligations),
    restrictions: sortById(obj.restrictions),
    economics: obj.economics,
    claims: sortById(obj.claims),
    evidence: sortById(obj.evidence),
    attestations: sortById(obj.attestations),
    exceptions: sortById(obj.exceptions),
    provenance: {
      edges: sortById(obj.provenance.edges),
    },
    status: obj.status,
    verification: {
      status: obj.verification.status,
      verifierVersion: obj.verification.verifierVersion,
      checks: sortById(obj.verification.checks),
    },
  };
}

export function computeObjectRoot(obj: EconomicObject): Hex {
  return hashCanonical(objectProjection(obj));
}

/**
 * Content hash for an evidence record: Keccak-256 of the canonical JSON of
 * the content descriptor (what the evidence is evidence OF). Deterministic
 * and replayable from the descriptor alone.
 */
export function hashEvidenceContent(content: Record<string, unknown>): Hex {
  return hashCanonical(content);
}

/** Deterministic timestamp for verification artefacts: the newest evidence
 *  fetchedAt in the object, so the same inputs always produce the same
 *  object root and receipts (reproducibility, invariant 12). Wall-clock
 *  time is NEVER hashed into a root. */
export function deterministicTimestamp(obj: {
  evidence: Evidence[];
  createdAt: UnixMillis;
}): UnixMillis {
  if (obj.evidence.length === 0) return obj.createdAt;
  return Math.max(...obj.evidence.map((e) => e.fetchedAt));
}

/** Verification checks for an object: lineage + claim-state + root checks.
 *  Each check's timestamp is the deterministic timestamp above. */
export function buildVerificationChecks(
  obj: EconomicObject,
): VerificationCheck[] {
  const ts = deterministicTimestamp(obj);
  const evidenceIds = new Set(obj.evidence.map((e) => e.id));
  const badVerified = obj.claims.filter(
    (c) =>
      (c.state === "VERIFIED" || c.state === "ATTESTED") &&
      c.evidenceRefs.length === 0,
  );
  const inferredAsVerified = obj.claims.filter((c) => {
    const rel = obj.relationships.find((r) => r.inferredBy === c.id);
    return c.state === "VERIFIED" && rel !== undefined;
  });
  const missingEvidenceRefs = obj.claims.filter((c) =>
    c.evidenceRefs.some((r) => !evidenceIds.has(r)),
  );
  const checks: VerificationCheck[] = [
    {
      id: "check:claim-states",
      type: "CLAIM_STATE_INTEGRITY",
      subject: obj.id,
      result:
        badVerified.length === 0 && inferredAsVerified.length === 0
          ? "PASS"
          : "FAIL",
      evidence: obj.evidence.map((e) => e.id),
      ruleVersion: VERIFIER_VERSION,
      timestamp: ts,
      reason:
        badVerified.length > 0
          ? `VERIFIED/ATTESTED claims without evidence: ${badVerified.map((c) => c.id).join(",")}`
          : inferredAsVerified.length > 0
            ? `inference-based claims marked VERIFIED: ${inferredAsVerified.map((c) => c.id).join(",")}`
            : "all VERIFIED/ATTESTED claims carry evidence; no inference promoted to VERIFIED",
    },
    {
      id: "check:lineage",
      type: "LINEAGE",
      subject: obj.id,
      result: missingEvidenceRefs.length === 0 ? "PASS" : "FAIL",
      evidence: obj.evidence.map((e) => e.id),
      ruleVersion: VERIFIER_VERSION,
      timestamp: ts,
      reason:
        missingEvidenceRefs.length === 0
          ? "every claim evidenceRef resolves to an evidence record"
          : `unresolved evidenceRefs on: ${missingEvidenceRefs.map((c) => c.id).join(",")}`,
    },
    {
      id: "check:evidence-present",
      type: "EVIDENCE_PRESENT",
      subject: obj.id,
      result: obj.evidence.length > 0 ? "PASS" : "UNRESOLVED",
      evidence: obj.evidence.map((e) => e.id),
      ruleVersion: VERIFIER_VERSION,
      timestamp: ts,
      reason:
        obj.evidence.length > 0
          ? `${obj.evidence.length} evidence record(s)`
          : "no evidence records",
    },
  ];
  return checks;
}

/**
 * Validate an EconomicObject against the core invariants. Returns a list
 * of violations (empty = valid). Fail-closed: callers must refuse to serve
 * an object with violations.
 * - VERIFIED/ATTESTED claims require >= 1 evidenceRef.
 * - A claim whose basis is inference must be INFERRED, never VERIFIED.
 *   (Inference basis here: the claim id is named as `inferredBy` on a
 *   relationship, or the claim value carries `inferred: true`.)
 * - Every relationship needs evidence refs or an `inferredBy`.
 * - Every claim state must be one of the 9; every relationship predicate
 *   one of the 16.
 * - `status` must equal deriveStatus(claims, exceptions).
 */
export function validateObject(obj: EconomicObject): string[] {
  const violations: string[] = [];
  if (typeof obj.version !== "number" || !Number.isInteger(obj.version)) {
    violations.push("version must be an integer number");
  }
  for (const c of obj.claims) {
    if (!(CLAIM_STATES as readonly string[]).includes(c.state)) {
      violations.push(`claim ${c.id}: unknown state ${c.state}`);
    }
    if ((c.state === "VERIFIED" || c.state === "ATTESTED") && c.evidenceRefs.length === 0) {
      violations.push(`claim ${c.id}: ${c.state} without evidenceRefs`);
    }
    const inferredBasis =
      obj.relationships.some((r) => r.inferredBy === c.id) ||
      (typeof c.value === "object" &&
        c.value !== null &&
        (c.value as Record<string, unknown>).inferred === true);
    if (inferredBasis && c.state === "VERIFIED") {
      violations.push(`claim ${c.id}: inference-based claim marked VERIFIED`);
    }
    // No claim may be VERIFIED solely from AI_INFERENCE-authority evidence.
    if (c.state === "VERIFIED") {
      const auths = c.evidenceRefs.map(
        (r) => obj.evidence.find((e) => e.id === r)?.authority,
      );
      if (auths.length > 0 && auths.every((a) => a === "AI_INFERENCE")) {
        violations.push(`claim ${c.id}: VERIFIED solely from AI_INFERENCE evidence`);
      }
    }
  }
  for (const r of obj.relationships) {
    if (!(RELATIONSHIP_TYPES as readonly string[]).includes(r.predicate)) {
      violations.push(`relationship ${r.id}: unknown predicate ${r.predicate}`);
    }
    if (r.evidence.length === 0 && !r.inferredBy) {
      violations.push(`relationship ${r.id}: no evidence and no inferredBy`);
    }
  }
  const derived = deriveStatus(obj);
  if (obj.status !== derived) {
    violations.push(`status ${obj.status} != derived ${derived}`);
  }
  if (obj.verification.objectRoot && !isKeccak256Hex(obj.verification.objectRoot)) {
    violations.push("verification.objectRoot is not 0x Keccak-256 hex");
  }
  if (obj.verification.evidenceRoot && !isKeccak256Hex(obj.verification.evidenceRoot)) {
    violations.push("verification.evidenceRoot is not 0x Keccak-256 hex");
  }
  return violations;
}

/**
 * Finalise an object: sort arrays by id, derive status, build verification
 * checks, compute objectRoot + evidenceRoot, and attach them. The roots are
 * computed AFTER the status/checks are set, because both are in the
 * projection. createdAt/updatedAt are excluded from the root, so setting
 * them does not change it.
 */
export function finalizeObject(
  obj: EconomicObject,
): { object: EconomicObject; verificationReceipt: VerificationReceipt } {
  obj.identifiers = sortIdentifiers(obj.identifiers);
  obj.representations = sortById(obj.representations);
  obj.relationships = sortById(obj.relationships);
  obj.parties = sortById(obj.parties);
  obj.rights = sortById(obj.rights);
  obj.obligations = sortById(obj.obligations);
  obj.restrictions = sortById(obj.restrictions);
  obj.claims = sortById(obj.claims);
  obj.evidence = sortById(obj.evidence);
  obj.attestations = sortById(obj.attestations);
  obj.exceptions = sortById(obj.exceptions);
  obj.provenance.edges = sortById(obj.provenance.edges);
  obj.status = deriveStatus(obj);
  const checks = buildVerificationChecks(obj);
  const overallStatus: VerificationOutcome = checks.some((c) => c.result === "FAIL")
    ? "FAIL"
    : checks.some((c) => c.result === "UNRESOLVED")
      ? "UNRESOLVED"
      : "PASS";
  obj.verification = {
    status: overallStatus,
    verifierVersion: VERIFIER_VERSION,
    checks: sortById(checks),
  };
  const evidenceRoot = computeEvidenceRoot(obj.evidence);
  // Object root is computed with verification.status/verifierVersion/checks
  // set but objectRoot/evidenceRoot still absent (they are excluded).
  const objectRoot = computeObjectRoot(obj);
  obj.verification.objectRoot = objectRoot;
  obj.verification.evidenceRoot = evidenceRoot;
  const ts = deterministicTimestamp(obj);
  const receipt: VerificationReceipt = {
    id: `receipt:verification:${obj.id}:v${obj.version}`,
    objectId: obj.id,
    objectVersion: obj.version,
    verifierVersion: VERIFIER_VERSION,
    evidenceRoot,
    objectRoot,
    checks: obj.verification.checks,
    overallStatus,
    createdAt: ts,
  };
  return { object: obj, verificationReceipt: receipt };
}

/**
 * evaluateMandate — faithful port of packages/noema-core/src/mandate.ts
 * (policy engine `noema-policy-v1`), checks in order:
 * 1. mandate validity (expired -> FAIL / MANDATE_EXPIRED)
 * 2. verification status (receipt FAIL -> FAIL; UNRESOLVED -> UNRESOLVED)
 * 3. object state (REVOKED|CONFLICTING|INSUFFICIENT_EVIDENCE -> FAIL;
 *    STALE -> FAIL; PARTIALLY_RESOLVED -> UNRESOLVED; RESOLVED -> PASS)
 * 4. prohibited asset class -> FAIL
 * 5. allowed asset class (non-empty list) -> FAIL if primary/secondary outside
 * 6. required claims (missing -> FAIL; wrong state -> FAIL, or UNRESOLVED
 *    if the claim is INFERRED; matching -> PASS + supportingClaims)
 * 7. required evidence (missing type -> FAIL; older than maxAgeMs -> FAIL)
 * Final: any FAIL -> BLOCK; else any UNRESOLVED -> CONDITIONAL; else ALLOW.
 * `now` is injectable so tests are deterministic; defaults to wall clock.
 */
export function evaluateMandate(
  obj: EconomicObject,
  receipt: VerificationReceipt,
  mandate: Mandate,
  now: UnixMillis = Date.now(),
): DecisionReceipt {
  const checks: PolicyCheck[] = [];
  const supportingClaims: string[] = [];
  const reasonCodes: string[] = [];
  const push = (
    ruleId: string,
    result: VerificationOutcome,
    reasonCode: string,
    claimRefs: Ref[] = [],
    evidenceRefs: Ref[] = [],
  ) => {
    checks.push({ ruleId, result, claimRefs, evidenceRefs, reasonCode });
    if (result !== "PASS") reasonCodes.push(reasonCode);
  };

  // 1. Mandate validity
  if (mandate.expiresAt !== undefined && mandate.expiresAt <= now) {
    push("rule:mandate:validity", "FAIL", "MANDATE_EXPIRED");
  } else {
    push("rule:mandate:validity", "PASS", "MANDATE_VALID");
  }
  // 2. Verification status
  if (receipt.overallStatus === "FAIL") {
    push("rule:verification:status", "FAIL", "VERIFICATION_FAILED");
  } else if (receipt.overallStatus === "UNRESOLVED") {
    push("rule:verification:status", "UNRESOLVED", "VERIFICATION_UNRESOLVED");
  } else {
    push("rule:verification:status", "PASS", "VERIFICATION_PASSED");
  }
  // 3. Object state
  if (
    obj.status === "REVOKED" ||
    obj.status === "CONFLICTING" ||
    obj.status === "INSUFFICIENT_EVIDENCE"
  ) {
    push("rule:object:state", "FAIL", `OBJECT_STATUS_${obj.status}`);
  } else if (obj.status === "STALE") {
    push("rule:object:state", "FAIL", "OBJECT_STATUS_STALE");
  } else if (obj.status === "PARTIALLY_RESOLVED") {
    push("rule:object:state", "UNRESOLVED", "OBJECT_PARTIALLY_RESOLVED");
  } else {
    push("rule:object:state", "PASS", "OBJECT_RESOLVED");
  }
  // 4. Prohibited asset class
  if (mandate.prohibitedAssetClasses.includes(obj.classification.primary)) {
    push("rule:asset-class:prohibited", "FAIL", "PROHIBITED_ASSET_CLASS");
  } else {
    push("rule:asset-class:prohibited", "PASS", "ASSET_CLASS_NOT_PROHIBITED");
  }
  // 5. Allowed asset class
  if (mandate.allowedAssetClasses.length > 0) {
    const classes = [obj.classification.primary, ...obj.classification.secondary];
    if (!classes.some((c) => mandate.allowedAssetClasses.includes(c))) {
      push("rule:asset-class:allowed", "FAIL", "ASSET_CLASS_NOT_ALLOWED");
    } else {
      push("rule:asset-class:allowed", "PASS", "ASSET_CLASS_ALLOWED");
    }
  }
  // 6. Required claims
  for (const req of mandate.requiredClaims) {
    const claim = obj.claims.find((c) => c.property === req.property);
    if (!claim) {
      push(
        `rule:claim:${req.property}`,
        "FAIL",
        `MISSING_REQUIRED_CLAIM_${req.property}`,
      );
    } else if (claim.state !== req.requiredState) {
      if (claim.state === "INFERRED") {
        push(
          `rule:claim:${req.property}`,
          "UNRESOLVED",
          `CLAIM_STATE_MISMATCH_${req.property}`,
          [claim.id],
        );
      } else {
        push(
          `rule:claim:${req.property}`,
          "FAIL",
          `CLAIM_STATE_MISMATCH_${req.property}`,
          [claim.id],
        );
      }
    } else {
      push(`rule:claim:${req.property}`, "PASS", `CLAIM_SATISFIED_${req.property}`, [
        claim.id,
      ]);
      supportingClaims.push(claim.id);
    }
  }
  // 7. Required evidence
  for (const req of mandate.requiredEvidence) {
    const matching = obj.evidence.filter((e) => e.type === req.type);
    if (matching.length === 0) {
      push(
        `rule:evidence:${req.type}`,
        "FAIL",
        `MISSING_REQUIRED_EVIDENCE_${req.type}`,
      );
    } else if (
      req.maxAgeMs !== undefined &&
      matching.every((e) => now - e.fetchedAt > req.maxAgeMs!)
    ) {
      push(
        `rule:evidence:${req.type}`,
        "FAIL",
        `EVIDENCE_AGE_EXCEEDED_${req.type}`,
        [],
        matching.map((e) => e.id),
      );
    } else {
      push(`rule:evidence:${req.type}`, "PASS", `EVIDENCE_SATISFIED_${req.type}`, [], matching.map((e) => e.id));
    }
  }

  const decision: MandateDecision = checks.some((c) => c.result === "FAIL")
    ? "BLOCK"
    : checks.some((c) => c.result === "UNRESOLVED")
      ? "CONDITIONAL"
      : "ALLOW";
  return {
    id: `receipt:decision:${obj.id}:v${obj.version}:${mandate.id}`,
    objectId: obj.id,
    objectVersion: obj.version,
    mandateId: mandate.id,
    mandateVersion: mandate.version,
    decision,
    reasonCodes,
    policyChecks: checks,
    supportingClaims,
    evidenceRoot: receipt.evidenceRoot,
    verificationReceiptRef: receipt.id,
    policyEngineVersion: POLICY_ENGINE_VERSION,
    createdAt: deterministicTimestamp(obj),
  };
}

/**
 * Equivalence gate — MINER POLICY, not a Noema standard. The Noema repo
 * states only invariant 4 (similar exposure is not equivalence) and the
 * Case B fixture (institutional vs retail share classes ->
 * SIMILAR_EXPOSURE_TO). The 9-dimension gate below is listing-desk
 * synthesis carried over from the hackathon build and labelled as such:
 * all nine dimensions confirmed "same" -> ECONOMICALLY_EQUIVALENT_TO;
 * any dimension confirmed "different" -> SIMILAR_EXPOSURE_TO at most;
 * any dimension "unresolved" and none different -> RELATIONSHIP_AMBIGUOUS
 * (plus a RELATIONSHIP_AMBIGUOUS exception upstream). Never infer
 * equivalence from symbol, address, or name.
 */
export type GateDimensionValue = "same" | "different" | "unresolved";
export interface EquivalenceGateInput {
  issuer: GateDimensionValue;
  claim: GateDimensionValue;
  shareClass: GateDimensionValue;
  rights: GateDimensionValue;
  obligations: GateDimensionValue;
  redemption: GateDimensionValue;
  restrictions: GateDimensionValue;
  backing: GateDimensionValue;
  conversion: GateDimensionValue;
}
export const EQUIVALENCE_GATE_DIMENSIONS = [
  "issuer", "claim", "shareClass", "rights", "obligations",
  "redemption", "restrictions", "backing", "conversion",
] as const;
export type EquivalenceOutcome =
  | "ECONOMICALLY_EQUIVALENT_TO"
  | "SIMILAR_EXPOSURE_TO"
  | "RELATIONSHIP_AMBIGUOUS";

export function equivalenceGate(input: EquivalenceGateInput): EquivalenceOutcome {
  const values = EQUIVALENCE_GATE_DIMENSIONS.map((d) => input[d]);
  if (values.some((v) => v === "different")) return "SIMILAR_EXPOSURE_TO";
  if (values.some((v) => v === "unresolved")) return "RELATIONSHIP_AMBIGUOUS";
  return "ECONOMICALLY_EQUIVALENT_TO";
}

/** USDC vs USDC.e negative test: same symbol, never equivalent. */
export function usdcVsUsdcE(): {
  outcome: EquivalenceOutcome;
  reason: string;
} {
  const outcome = equivalenceGate({
    issuer: "different",
    claim: "different",
    shareClass: "different",
    rights: "unresolved",
    obligations: "unresolved",
    redemption: "different",
    restrictions: "unresolved",
    backing: "different",
    conversion: "different",
  });
  return {
    outcome,
    reason:
      "USDC vs USDC.e share a symbol only. Issuer, claim, backing, redemption and conversion differ — similar exposure at most, never equivalence from symbol/address alone.",
  };
}

/** Re-export for tests that need the canonicaliser directly. */
export { canonicalStringify };
