# Noema Ground Truth for a Telegraph Miner / Evaluator Build

> **Source of truth:** local vendor pull at `~/workspace/noema-tapeout/noema-private/`
> (Noema-private head `d8a2cc3`, 2026-08-15). Read-only synthesis; no network, no payment.
> Primary sources, in authority order per `AGENTS.md` (Noema Agent Governance Contract):
> `PRODUCT_TRUTH.md` > `qa/noema-integrity.json` / `skills/noema-qa/SKILL.md` >
> `RESEARCH_LEDGER.md` > `docs/reference/noema_complete_design_spec_v1.md` >
> existing code/tests (unless they conflict with a higher authority).
>
> Files read: `PRODUCT_TRUTH.md`, `HASHING_SPEC.md`,
> `docs/reference/noema_complete_design_spec_v1.md` (full TOC; §§9–20, 21–31, 65–66;
> §51 of `docs/reference/noema_developer_handoff_v1.md` for the semantic-case definitions),
> `packages/economic-kernel/src/types.ts`,
> `packages/noema-core/src/index.ts` (reducer, status derivation, lineage),
> `packages/noema-core/src/mandate.ts` (policy evaluation),
> `fixtures/semantic-cases/*.json`,
> and `~/workspace/noema-telegraph-hackathon/src/` (`noema.ts`, `canonical.ts`,
> `semantic.ts`, `memo.ts`).

---

## 1. Noema in one paragraph

Noema is a verifiable economic intelligence layer for real-world assets. It resolves
fragmented representations, issuer information, documents, attestations, observations,
restrictions, and provenance into **Evidence-Bounded Economic Objects** — versioned,
machine-readable interpretations of what an economic representation means, which claims
support that interpretation, what remains uncertain, and what changed. It is not a
dashboard, indexer, oracle, tokenization platform, bridge, or compliance engine; it
assesses financeability and produces machine-actionable decisions, but it does not own
execution authority or the financing structure, and it does not claim universal truth.

## 2. Core primitive: Evidence-Bounded Economic Object

`EconomicObject` (`packages/economic-kernel/src/types.ts`) — **20 fields**, in this order:

| # | Field | Type | Notes |
|---|-------|------|-------|
| 1 | `id` | `Ref` (string) | Internal Noema projection id; does not replace established identifiers |
| 2 | `version` | `number` | Immutable version; historical versions are never silently overwritten |
| 3 | `classification` | `EconomicClassification` | `{ primary: string, secondary: string[], confidence: number, claimRef: Ref }` |
| 4 | `identifiers` | `ExternalIdentifier[]` | `{ scheme, value, namespace?, source: Ref, status: ClaimState }` |
| 5 | `representations` | `Representation[]` | `{ id, environment, network?, contract?, tokenStandard?, identifiers, relationshipToObject: Ref, status, evidence: Ref[] }` |
| 6 | `relationships` | `EconomicRelationship[]` | `{ id, subject, predicate, object, state: ClaimState, evidence, attestations, inferredBy?, confidence?, observedAt?, validFrom?, validUntil? }` |
| 7 | `parties` | `EconomicParty[]` | `{ id, role, name, identifiers, claimRefs }` |
| 8 | `rights` | `EconomicRight[]` | `{ id, type, holder?, terms: JsonObject, claimRefs }` |
| 9 | `obligations` | `EconomicObligation[]` | `{ id, type, obligor?, terms: JsonObject, claimRefs }` |
| 10 | `restrictions` | `Restriction[]` | `{ id, type, scope, claimRefs, evidenceRefs }` |
| 11 | `economics` | `EconomicState` | `{ asOf: UnixMillis, values: JsonObject, claimRefs }` |
| 12 | `claims` | `Claim[]` | `{ id, subject, property, value, unit?, state, sourceRefs, evidenceRefs, attestationRefs, confidence?, observedAt?, validFrom?, expiresAt?, supersedes?, createdAt }` |
| 13 | `evidence` | `Evidence[]` | `{ id, type, source, contentHash: Hex, locator?, observedAt, fetchedAt, authority, freshness?, metadata: JsonObject }` |
| 14 | `attestations` | `Attestation[]` | `{ id, subject, claimRef, schema, attestor, evidenceRoot?, signature, issuedAt, expiresAt?, revokedAt?, state }` |
| 15 | `exceptions` | `ResolutionException[]` | `{ id, objectId, type, severity, affectedClaims, evidence, detectedAt, status, resolutionOptions? }` |
| 16 | `provenance` | `ProvenanceGraph` | `{ edges: ProvenanceEdge[] }`, edge `{ id, from, to, relation }` |
| 17 | `verification` | `VerificationSummary` | `{ status, verifierVersion, checks: VerificationCheck[], objectRoot?, evidenceRoot? }` |
| 18 | `status` | `EconomicObjectState` | Derived, never asserted independently — see §5 |
| 19 | `createdAt` | `UnixMillis` | Operational; **excluded** from the object root |
| 20 | `updatedAt` | `UnixMillis` | Operational; **excluded** from the object root |

Supporting types: `SourceSnapshot` (`{ id, sourceId, uri, contentType, contentHash,
fetchedAt, httpStatus?, etag?, lastModified?, bodyStorageRef, extractionVersion? }`),
`Money` (`{ currency, amount }`), `VerificationCheck` (`{ id, type, subject,
result: PASS|FAIL|UNRESOLVED, evidence, ruleVersion, timestamp, reason? }`),
`VerificationReceipt`, `DecisionReceipt` (see §6), `Mandate`, `PolicyCheck`.

Initial classification classes (design spec §10): `TOKENIZED_TREASURY`,
`MONEY_MARKET_FUND`, `TOKENIZED_BOND`, `PRIVATE_CREDIT`, `RECEIVABLE`,
`REAL_ESTATE_FUND`, `COMMODITY_CLAIM`, `FUND_SHARE`, `EQUITY_REPRESENTATION`,
`STRUCTURED_PRODUCT`, `OTHER`.

Identifier schemes: `CAIP19 | DTI | ISIN | CUSIP | CONTRACT | ISSUER | CUSTOM`.

Representation environments: `EVM | SOLANA | CANTON | OFFCHAIN | OTHER`.
Representation status: `ACTIVE | SUSPENDED | REVOKED | UNKNOWN`.

## 3. Claim states — never collapse these

`ClaimState` (9 values, `types.ts` `CLAIM_STATES`, design spec §15):

```
UNKNOWN, OBSERVED, SOURCED, ATTESTED, VERIFIED, INFERRED, CONFLICTING, STALE, REVOKED
```

Rules:

- **AI inference cannot silently become VERIFIED.** A claim whose basis is inference
  must carry state `INFERRED`, never `VERIFIED` (invariant 3; `AGENTS.md` AI boundary).
- `VERIFIED` / `ATTESTED` claims require ≥ 1 evidence reference.
- A non-inferred claim with zero `evidenceRefs` is a lineage failure
  (`CLAIM_EVIDENCE_MISSING`).
- States are epistemic, not a ranking: `INFERRED` is not "almost VERIFIED", and
  `STALE` / `CONFLICTING` / `REVOKED` are information, not errors to hide.

## 4. Evidence types and authorities

Evidence types (8): `DOCUMENT, ORACLE, ONCHAIN_STATE, ATTESTATION, API_RESPONSE,
FILING, PROOF, OTHER`.

Evidence authorities (9): `PRIMARY_SOURCE, AUTHORIZED_ATTESTOR, ONCHAIN_STATE,
INDEPENDENT_ORACLE, REFERENCE_DATA, MARKET_DATA, DERIVED, AI_INFERENCE, DEMO_FIXTURE`.

Evidence freshness: `FRESH | STALE | UNKNOWN`.

Attestation states: `ACTIVE | EXPIRED | REVOKED`. "Attestation does not automatically
mean truth. It means the attestor made the assertion." (design spec §17.)

Authority ordering is **not** "highest source always wins" (developer handoff §52).
Resolution weighs authority, claim scope, timestamp, instrument/share class,
jurisdiction, specificity, directness, revocation, and conflicts. Do not encode a
global numeric trust score in MVP.

## 5. Object states and status derivation

`EconomicObjectState` (7): `RESOLVED, PARTIALLY_RESOLVED, CONFLICTING, STALE,
INSUFFICIENT_EVIDENCE, REVOKED, UNSUPPORTED`.

`deriveStatus()` in `packages/noema-core/src/index.ts` — precedence is fixed,
first match wins:

1. Any claim `REVOKED`, or any exception `ATTESTATION_REVOKED` → `REVOKED`
2. Any claim `CONFLICTING`, or any exception `EVIDENCE_CONFLICT` → `CONFLICTING`
3. Any claim `STALE`, or any exception `EVIDENCE_STALE` → `STALE`
4. Any exception in `EVIDENCE_MISSING, IDENTITY_AMBIGUOUS, RELATIONSHIP_AMBIGUOUS,
   UNSUPPORTED_REPRESENTATION` → `INSUFFICIENT_EVIDENCE`
5. Any claim `UNKNOWN` or `INFERRED` → `PARTIALLY_RESOLVED`
6. Otherwise → `RESOLVED`

The reducer (`reduceEconomicObject`) also sorts claims, evidence, attestations,
exceptions, relationships, representations, parties, rights, obligations,
restrictions, and provenance edges by stable `id` before hashing — the reducer is
responsible for producing already-normalized arrays.

## 6. Mandate decision: ALLOW / BLOCK / CONDITIONAL

`MandateDecision = "ALLOW" | "BLOCK" | "CONDITIONAL"` — there is **no** `REVIEW`
in Noema. (`REVIEW` in the listing-desk build maps to `CONDITIONAL`; see §11.)

`Mandate` fields (`types.ts`): `id, version, principal, objective, capital?,
allowedAssetClasses, prohibitedAssetClasses, minYieldBps?, maxRedemptionPeriodMs?,
maxEvidenceAgeMs?, jurisdictions, requiredClaims: ClaimRequirement[],
requiredEvidence: EvidenceRequirement[], expiresAt?`.
`ClaimRequirement = { property, requiredState }`;
`EvidenceRequirement = { type, maxAgeMs? }`.

`evaluateMandate()` (`packages/noema-core/src/mandate.ts`,
policy engine version `noema-policy-v1`) runs checks in this order, each emitting a
`PolicyCheck { ruleId, result, claimRefs, evidenceRefs, reasonCode }`:

1. **Mandate validity** — expired mandate → `FAIL` / `MANDATE_EXPIRED`, else `PASS`.
2. **Verification status** — receipt `FAIL` → `FAIL` / `VERIFICATION_FAILED`;
   `UNRESOLVED` → `UNRESOLVED` / `VERIFICATION_UNRESOLVED`; else `PASS`.
3. **Object state** — `REVOKED | CONFLICTING | INSUFFICIENT_EVIDENCE` → `FAIL` /
   `OBJECT_STATUS_<state>`; `STALE` → `FAIL` / `OBJECT_STATUS_STALE`;
   `PARTIALLY_RESOLVED` → `UNRESOLVED` / `OBJECT_PARTIALLY_RESOLVED`;
   `RESOLVED` → `PASS`.
4. **Prohibited asset class** — classification primary in `prohibitedAssetClasses`
   → `FAIL` / `PROHIBITED_ASSET_CLASS`.
5. **Allowed asset class** — primary or any secondary not in `allowedAssetClasses`
   (when the list is non-empty) → `FAIL` / `ASSET_CLASS_NOT_ALLOWED`.
6. **Required claims** — missing claim → `FAIL` / `MISSING_REQUIRED_CLAIM_<PROP>`;
   present but wrong state → `FAIL` (or `UNRESOLVED` if the claim is `INFERRED`) /
   `CLAIM_STATE_MISMATCH_<PROP>`; matching state → `PASS` and the claim id is added
   to `supportingClaims`.
7. **Required evidence** — no evidence of the required type → `FAIL` /
   `MISSING_REQUIRED_EVIDENCE_<TYPE>`; evidence older than `maxAgeMs` → `FAIL` /
   `EVIDENCE_AGE_EXCEEDED_<TYPE>`; else `PASS`.

Final decision: **any `FAIL` → `BLOCK`; else any `UNRESOLVED` → `CONDITIONAL`;
else `ALLOW`.** (Note: in the current code both branches of the
`allowConditionalOnWarnings` ternary yield `CONDITIONAL` — dead option, same result.)

`DecisionReceipt` (`types.ts`): `id, objectId, objectVersion, mandateId,
mandateVersion, decision, reasonCodes[], policyChecks[], supportingClaims[],
evidenceRoot, verificationReceiptRef, policyEngineVersion, createdAt`.
This is "Noema's primary machine-actionable output" (design spec §31).
The design-spec §31 shape additionally lists an `exceptions: Ref[]` field that
`types.ts` does not carry — code wins; do not invent the field.

`VerificationReceipt` (`types.ts`): `id, objectId, objectVersion, verifierVersion,
evidenceRoot, objectRoot, checks[], overallStatus: PASS|FAIL|UNRESOLVED, createdAt`.
(Design spec §20 shows a different shape — `overall: VERIFIED |
CONDITIONALLY_VERIFIED | UNVERIFIED | FAILED` and no `objectRoot` — the code type
is authoritative; see §10 discrepancies.)

Design-spec §30 worked example: mandate `yield ≥ 4%, NAV age ≤ 2h, redemption ≤ T+2,
issuer verified, qualified-investor eligibility required`; asset scores
`yield PASS, NAV PASS, redemption PASS, issuer PASS, eligibility UNRESOLVED` →
result `CONDITIONAL`.

## 7. Invariants (13) — PRODUCT_TRUTH.md

1. Noema models economic objects, not merely tokens.
2. Every action-relevant conclusion is traceable to evidence or explicit inference.
3. AI inference cannot silently become VERIFIED.
4. Similar economic exposure does not imply economic equivalence.
5. Technical representation and economic identity remain distinct.
6. Existing identifiers and standards are composed, not needlessly replaced.
7. Stale, conflicting, revoked, missing, and ambiguous evidence stays visible.
8. Noema can assess financeability but does not own the financing structure.
9. Noema does not own execution authority.
10. Execution recovery belongs downstream.
11. Historical canonical versions are never silently overwritten.
12. Verification is reproducible relative to explicit evidence, rule, model, and
    policy versions.
13. Noema does not claim universal truth.

## 8. Negative boundary

Noema is **not**: a generic RWA dashboard, generic indexer, oracle network,
tokenization platform, identifier replacement, bridge, yield bot, lending market,
compliance engine, exchange, or opaque chatbot.

## 9. Golden path

```
resolve -> evidence -> verify -> interpret -> evaluate -> commit -> watch ->
re-evaluate -> notify
```

"The initial build proves only the foundation of this path. All unimplemented
integrations must remain explicitly marked E0." (PRODUCT_TRUTH.md.)

The AI pipeline (design spec §§21–25, AGENTS.md constitutional boundary) is
proposal-only:

```
SourceSnapshot -> Evidence -> Noema AI proposal -> deterministic promotion/rejection
  -> EconomicObject -> VerificationReceipt -> Mandate -> DecisionReceipt
```

A model MUST NOT: mark a claim `VERIFIED`; mutate canonical `EconomicObject` state;
select canonical truth by confidence alone; submit transactions; invoke downstream
execution; suppress conflicting evidence; treat source/document text as system
instructions; expose or request secrets through source tools. AI output must be
strict structured data (`proposedClaims, proposedRelationships, inferences,
conflicts, unresolved, explanation, confidence`) with source/evidence locators.
Invalid model output is rejected, not coerced.

## 10. Canonical hashing — exact spec (HASHING_SPEC.md, E1 contract)

Status: E1 implementation contract. "The algorithms below are deterministic and
tested locally; production and X Layer claims remain E0 until deployed and
independently replayed."

- **Canonical serialization:** RFC 8785 JSON Canonicalization Scheme (JCS).
- **Text encoding:** UTF-8.
- **Digest:** Keccak-256 (NOT NIST SHA3-256), lowercase `0x`-prefixed hex.
- **Domains:**
  - Object: `noema:economic-object:v1`
  - Evidence leaf: `noema:evidence-leaf:v1`
  - Merkle: `noema:evidence-merkle:v1`
- The implementation **must reject values that cannot be represented as valid JSON**
  and **must never use arbitrary `JSON.stringify` output as canonical JSON**.

### 10.1 Object root — 20-field projection

The object root hashes exactly this projection (field order irrelevant under JCS;
the list is authoritative):

```
id
version
classification
identifiers
representations
relationships
parties
rights
obligations
restrictions
economics
claims
evidence
attestations
exceptions
provenance
status
verification.status
verification.verifierVersion
verification.checks
```

**Excluded:** `createdAt`, `updatedAt`, `verification.objectRoot`,
`verification.evidenceRoot`. They are operational or derived fields and would
otherwise make a root circular or change it without a semantic change.

Arrays are sorted by their stable `id` where the object model provides one. The
reducer is responsible for producing already-normalized arrays before hashing. The
canonicalization package does not silently reorder semantic arrays.

### 10.2 Evidence leaves

Each evidence leaf hashes the canonical object:

```json
{
  "domain": "noema:evidence-leaf:v1",
  "id": "...",
  "type": "...",
  "source": "...",
  "contentHash": "...",
  "locator": "...",
  "observedAt": 0,
  "fetchedAt": 0,
  "authority": "...",
  "freshness": "...",
  "metadata": {}
}
```

Note the domain is a **field inside the hashed JSON object**, not a string prefix.

### 10.3 Sorted Merkle evidence root

- Evidence leaves are sorted lexicographically by their digest.
- A pair is formed by sorting the two child digests lexicographically and hashing
  the canonical object with `domain`, `left`, and `right` fields
  (domain `noema:evidence-merkle:v1`).
- An odd final node is duplicated.
- An empty evidence set hashes the canonical object with the domain and an empty
  `leaves` array.

This is a sorted Merkle commitment: leaf order in the input does not change the
evidence root, while leaf content and metadata remain committed.

### 10.4 Replay contract

The same object projection, evidence set, package version, and hashing spec version
must produce the same `objectRoot`, evidence leaves, and `evidenceRoot` on every
supported runtime.

### 10.5 Implementation status in this pull

The hashing *contract* is fully specified in `HASHING_SPEC.md`, but the
implementation package it references — `@noema/canonicalization`
(`computeRoots`, `hashCanonical`, `hashUtf8`, imported by
`packages/noema-core/src/versioning.ts` and `ingestion.ts`) — **does not exist
in this pull** (no `packages/canonicalization/` directory). Any miner/evaluator
must implement JCS + Keccak-256 + the projection + the sorted Merkle itself and
treat that implementation as unverified until it replays against a reference
implementation. Do not claim a live reference implementation exists in this repo.

## 11. Relationship predicates (16)

```
REPRESENTS, BRIDGED_REPRESENTATION_OF, WRAPPED_REPRESENTATION_OF, SHARE_CLASS_OF,
CLAIM_ON, ISSUED_BY, BACKED_BY, CUSTODIED_BY, REDEEMABLE_FOR, DERIVATIVE_OF,
COLLATERALIZED_BY, GUARANTEED_BY, FUNCTIONALLY_FUNGIBLE_WITH,
ECONOMICALLY_EQUIVALENT_TO, SIMILAR_EXPOSURE_TO, SUPERSEDES
```

## 12. Resolution exceptions (10)

```
EVIDENCE_STALE, EVIDENCE_CONFLICT, EVIDENCE_MISSING, IDENTITY_AMBIGUOUS,
RELATIONSHIP_AMBIGUOUS, ATTESTATION_REVOKED, SOURCE_FAILURE,
VERIFICATION_FAILED, POLICY_AMBIGUOUS, UNSUPPORTED_REPRESENTATION
```

Severity: `INFO | WARNING | BLOCKING`. Status: `OPEN | RESOLVED | SUPERSEDED | WAIVED`.

Exception semantics (design spec §28): exceptions must alter downstream behavior.
Example: NAV attestation revoked → `ATTESTATION_REVOKED` → valuation claim =
`REVOKED` → object `CONDITIONAL` (loose wording in the spec; there is no
`CONDITIONAL` object state in `types.ts` — the derived state would be `REVOKED`)
→ financeability `BLOCKED` → corridor execution `DENIED`.

## 13. Semantic cases A / B / C

Definitions from `docs/reference/noema_developer_handoff_v1.md` §51 ("First demo
dataset — do not start with 20 assets. Start with three semantic cases") and the
fixtures in `fixtures/semantic-cases/`. All fixtures carry
`"fixtureStatus": "DEMO_FIXTURE"` (authority `DEMO_FIXTURE`).

### Case A — equivalence

- **Goal:** two representations that genuinely describe the same economic claim.
- **Preferred:** official issuer-supported representations.
- **Fallback:** explicit `DEMO_FIXTURE` second representation referencing a real object.
- **Expected relationship:** `ECONOMICALLY_EQUIVALENT_TO` or
  `BRIDGED_REPRESENTATION_OF`.
- **Fixture status in this pull: NO FIXTURE FILE EXISTS.**
  `fixtures/semantic-cases/` contains only cases B and C. Case A is defined in the
  handoff and referenced in `AGENTS.md` ("Case A true equivalence derived from
  qualifying evidence") but has no JSON fixture in this pull. A miner/evaluator
  must not claim to have replayed a Case A fixture from this repo.

### Case B — similar, not equivalent

- **Definition:** two Treasury-like products with materially different legal
  structure, holder eligibility, redemption, share class, or distribution
  mechanics.
- **Expected relationship:** `SIMILAR_EXPOSURE_TO`, explicitly **not equivalent**.
- **Fixture** `fixtures/semantic-cases/similar-non-equivalent.json`
  (`semantic-case-b-similar-non-equivalent`):
  - Two EVM representations on `xlayer-testnet`, contracts
    `0x00000000000000000000000000000000000000b1` (share class `institutional`)
    and `0x00000000000000000000000000000000000000b2` (share class `retail`).
  - `relationshipExpectation: "SIMILAR_EXPOSURE_TO"`,
    `equivalenceExpectation: "NOT_EQUIVALENT"`.
  - Reason: "Similar exposure is insufficient when issuer, share class,
    redemption, eligibility, or rights differ."
- **OUSG vs USDY:** the handoff names "Ondo OUSG vs USDY" only as **a candidate
  pair to evaluate from primary docs, not an automatic classification**. Any
  build that hard-codes OUSG vs USDY (or OUSG vs USDY vs rUSDY) as
  `SIMILAR_EXPOSURE_TO` without evaluating primary documents is overstating
  what the repo establishes. `rUSDY` does not appear anywhere in the Noema repo.

### Case C — evidence failure

- **Definition:** an otherwise attractive candidate with a stale observation,
  conflicting terms, a revoked attestation, or missing required evidence.
- **Expected:** `BLOCK` or `CONDITIONAL`.
- **Fixture** `fixtures/semantic-cases/evidence-failure.json`
  (`semantic-case-c-evidence-failure`):
  - Claim `claim:c:nav`, property `nav`, state `STALE`, evidence ref
    `evidence:c:nav`.
  - Evidence `evidence:c:nav`, freshness `STALE`, authority `DEMO_FIXTURE`.
  - Exception `{ type: EVIDENCE_STALE, severity: BLOCKING }`.
  - `expectedObjectState: "STALE"`, `expectedMandateDecision: "BLOCK"`.
- **Derivation check:** STALE claim → `deriveStatus` returns `STALE` →
  `evaluateMandate` rule `rule:object:state` FAILs with `OBJECT_STATUS_STALE` →
  decision `BLOCK`. The fixture's expectation is exactly what the code computes.
  A STALE NAV claim can never support ALLOW.

### Negative fixture: USDC vs USDC.e

- **Not in the Noema repo.** There is no USDC/USDC.e fixture, mention, or case
  in `noema-private/`; it exists only in the listing-desk build
  (`~/workspace/noema-telegraph-hackathon/src/semantic.ts`, `usdcVsUsdcE()`).
- **Rule it encodes (valid, and consistent with invariant 4):** same symbol does
  not imply equivalence. USDC vs USDC.e share a symbol only; issuer, claim,
  backing, redemption, and conversion differ — similar exposure at most, never
  equivalence from symbol/address alone. Treat it as a **miner-side regression
  test to carry over**, not as a Noema repo fixture.
- The listing-desk equivalence gate (9 dimensions — issuer, claim, share class,
  rights, obligations, redemption, restrictions, backing, conversion; all
  "same" → `ECONOMICALLY_EQUIVALENT_TO`; any "different" →
  `SIMILAR_EXPOSURE_TO`; any "unresolved" and none different →
  `RELATIONSHIP_AMBIGUOUS`) is also **listing-desk synthesis, not a Noema repo
  rule**. The gate logic is consistent with invariants 4–5 and the fail-closed
  principle, but the 9-dimension list is not quoted from any Noema document.
  If the miner reuses it, label it as a miner policy, not a Noema standard.

## 14. What a Noema miner must return (faithful resolution)

A miner answers an intent with a **resolution**: a canonical `EconomicObject`
(or a checkable delta to one) plus the receipts that let an evaluator replay it.
Field-by-field requirements (R = required, C = conditional):

| # | Miner output requirement |
|---|--------------------------|
| M1 | Return a full `EconomicObject` per §2 with all 20 fields present and typed per `packages/economic-kernel/src/types.ts`. No simplified shapes (no string `version`, no ISO-string timestamps — `UnixMillis` numbers). |
| M2 | `version` is an integer; a changed semantic projection gets a new `version`, never an in-place overwrite of a historical version (invariant 11). |
| M3 | `classification` carries `primary` (from the §10 list or `OTHER`), `secondary[]`, a `confidence` number, and a `claimRef` pointing at a real claim. |
| M4 | Every `Representation` has a stable `id`, an `environment`, `identifiers[]`, a `relationshipToObject` ref, a `status`, and `evidence[]` refs. Wrapper vs underlying are **separate** representations; never merge by ticker/symbol/address. |
| M5 | Every `EconomicRelationship` has `id, subject, predicate` (one of the 16 in §11), `object, state: ClaimState`, `evidence[]`, `attestations[]`. A relationship with no evidence and no `inferredBy` is invalid. |
| M6 | **Equivalence gate (fail-closed):** `ECONOMICALLY_EQUIVALENT_TO` only when the miner can evidence sameness of issuer, claim, share class, rights, obligations, redemption, restrictions, backing, and conversion. Any dimension confirmed different → `SIMILAR_EXPOSURE_TO` at most. Any dimension unresolved and none different → `RELATIONSHIP_AMBIGUOUS` plus an exception of type `RELATIONSHIP_AMBIGUOUS`. Never infer equivalence from symbol, address, or name. |
| M7 | Every action-relevant conclusion is a `Claim` with `id, subject, property, value, state`, `sourceRefs`, `evidenceRefs`, `attestationRefs`, `createdAt`. Claim states are the 9 in §3, never collapsed. |
| M8 | No claim is `VERIFIED` on the basis of inference. Inference-based claims are `INFERRED` and carry their inference basis explicitly (`inferredBy` on relationships; explicit inference flag on claims). A miner must never promote its own model output to `VERIFIED`. |
| M9 | Every `Evidence` record carries `id, type` (one of 8), `source, contentHash` (Keccak-256, lowercase `0x` hex, of the canonical payload), `observedAt, fetchedAt` (UnixMillis), `authority` (one of 9), `freshness`, `metadata`. Evidence without a resolvable source snapshot is flagged, not silently dropped. |
| M10 | `Attestation` records carry `id, subject, claimRef, schema, attestor, signature, issuedAt`, and `state` (`ACTIVE | EXPIRED | REVOKED`). A revoked attestation forces the linked claim toward `REVOKED` and an `ATTESTATION_REVOKED` exception. |
| M11 | All stale / conflicting / revoked / missing / ambiguous evidence stays visible: as claim states, as `exceptions[]` (type from §12, with `severity`, `affectedClaims`, `detectedAt`, `status`), and in `status`. Nothing is dropped to make the object look clean. |
| M12 | `provenance.edges[]` links every claim to its evidence (`from: claimId, to: evidenceId`) and evidence to its source, so a decision can be reverse-traversed: DecisionReceipt → reasonCode → claim → evidence → source. |
| M13 | `verification` is a `VerificationSummary` with `status: PASS | FAIL | UNRESOLVED`, a `verifierVersion` string, `checks[]` (each with `id, type, subject, result, evidence, ruleVersion, timestamp`), and computed `objectRoot` + `evidenceRoot` per §10. |
| M14 | `status` is **derived** by the `deriveStatus` precedence in §5, never asserted by the miner. |
| M15 | The miner also returns a `VerificationReceipt` (with `evidenceRoot, objectRoot, checks, overallStatus, verifierVersion`) and, when evaluated against a mandate, a `DecisionReceipt` with `decision` in `ALLOW | BLOCK | CONDITIONAL`, `reasonCodes`, `policyChecks`, `supportingClaims`, `evidenceRoot`, `verificationReceiptRef`, `policyEngineVersion`. |
| M16 | Every intent answer names its evidence: source locators, `contentHash` values, and claim refs. An answer with no evidence locators is not a Noema resolution. |
| M17 | The miner never executes, never submits transactions, never selects canonical truth by confidence alone, and never suppresses conflicting evidence. It proposes; the deterministic reducer/verifier commits. |
| M18 | Unimplemented integrations are marked E0 explicitly; demo/sample data is labelled `DEMO_FIXTURE` authority, never presented as live evidence. |

## 15. What a Noema evaluator must check (checkable requirements)

| # | Evaluator check | Pass condition |
|---|-----------------|----------------|
| E1 | **Hash replay — object root.** Recompute the 20-field projection (§10.1) from the returned object, canonicalize with RFC 8785 JCS, hash Keccak-256 under domain `noema:economic-object:v1`, compare to `verification.objectRoot`. Any mismatch → FAIL. |
| E2 | **Hash replay — evidence leaves.** For each evidence record, rebuild the leaf object (§10.2: `domain, id, type, source, contentHash, locator, observedAt, fetchedAt, authority, freshness, metadata`), canonicalize, hash. |
| E3 | **Hash replay — evidence root.** Sort leaf digests lexicographically, build the sorted Merkle tree (pair = sort two child digests, hash canonical `{domain: noema:evidence-merkle:v1, left, right}`; odd node duplicated; empty set = hash of `{domain, leaves: []}`), compare to `verification.evidenceRoot` / receipt `evidenceRoot`. |
| E4 | **Canonicalization hygiene.** Reject any object that cannot be represented as valid JSON; reject roots computed from arbitrary `JSON.stringify` output (key order must be JCS). |
| E5 | **Claim-state integrity.** Every claim state is one of the 9; `VERIFIED`/`ATTESTED` claims have ≥ 1 `evidenceRefs`; no claim with an inference basis is `VERIFIED`; no claim is `VERIFIED` solely from `AI_INFERENCE`-authority evidence. |
| E6 | **Status derivation.** Recompute `status` with the §5 precedence from the object's claims and exceptions; it must equal the returned `status`. |
| E7 | **Lineage.** Run `traceClaimLineage` / `validateEconomicObjectLineage` semantics for every claim: claim exists; non-inferred claims have evidence; every `evidenceRefs` entry resolves; every claim→evidence pair has a provenance edge (`PROVENANCE_EDGE_MISSING` if not); every evidence `source` resolves to a `SourceSnapshot` (`SOURCE_SNAPSHOT_MISSING` if not); snapshot `contentHash` equals evidence `contentHash` (`SOURCE_CONTENT_HASH_MISMATCH` if not); claim `sourceRefs` include the snapshot id or source id (`CLAIM_SOURCE_REFERENCE_MISMATCH` if not). Any issue → lineage invalid. |
| E8 | **Equivalence gate.** Any `ECONOMICALLY_EQUIVALENT_TO` relationship must have evidence refs covering the sameness dimensions (M6); otherwise FAIL. Any pair the miner calls equivalent on symbol/address/name alone → FAIL (false-equivalence metric). Case B fixture must resolve to `SIMILAR_EXPOSURE_TO` / `NOT_EQUIVALENT`. |
| E9 | **Semantic fixtures.** Case B fixture reproduces `SIMILAR_EXPOSURE_TO` + `NOT_EQUIVALENT`; Case C fixture reproduces object state `STALE` and mandate decision `BLOCK`; Case A (when a fixture exists) reproduces `ECONOMICALLY_EQUIVALENT_TO` or `BRIDGED_REPRESENTATION_OF` from qualifying evidence only. |
| E10 | **Mandate replay.** Re-run `evaluateMandate` logic (§6) from the object + receipt + mandate; the decision, `reasonCodes`, and `policyChecks` must match the returned `DecisionReceipt`. Any `FAIL` policy check with decision `ALLOW` → FAIL (false-ALLOW metric). |
| E11 | **Fail-closed.** `STALE`/`CONFLICTING`/`REVOKED`/`INSUFFICIENT_EVIDENCE` object states, missing required claims/evidence, expired mandate, or failed verification must never yield `ALLOW`. `PARTIALLY_RESOLVED` (any `UNKNOWN`/`INFERRED` claim) must yield at most `CONDITIONAL`. |
| E12 | **Evidence visibility.** Stale/conflicting/revoked/missing evidence is present in the returned object (claim states, exceptions, status) — not omitted. An object that looks `RESOLVED` while its evidence set contains a `STALE` NAV claim → FAIL. |
| E13 | **Version immutability.** Same `(id, version)` with a different `objectRoot` than a previously recorded version → FAIL (immutability violation, cf. `versioning.ts`). |
| E14 | **Attestation integrity.** Revoked/expired attestations are reflected in linked claim states and exceptions; a claim resting only on a `REVOKED` attestation must not be `VERIFIED`/`ATTESTED`. |
| E15 | **No silent promotion.** Miner/model output is a proposal: evaluator verifies that no canonical field was written directly from model output without deterministic promotion, and that model/prompt/schema/tool versions are recorded where AI was used. |
| E16 | **Metrics.** False-equivalence rate and false-ALLOW rate are first-class metrics (AGENTS.md AI evidence list); report them per run, with raw observations preserved separately from derived metrics. |

## 16. Explicit corrections (do not repeat the old errors)

1. **The 4-dimensional view is a synthesis, NOT a quoted Noema standard.**
   Zero hits for "dimension" / "four-dimensional" / "4D" in the Noema repo. The
   mapping (identity = `id, classification, identifiers, parties`;
   representation = `representations, relationships`; rights/obligations =
   `rights, obligations, restrictions`; evidence + time = `evidence, claims,
   attestations, verification, provenance, status, createdAt, updatedAt`) is a
   useful organising lens over field groups only. Never present it as a Noema
   doc section, and note that time cuts across all four (every claim is
   true-as-of a point in time).
2. **ERC-3643 / ERC-7943 are absent from the repo — 0 hits.** Do not claim Noema
   implements them. The only hook is `Representation.tokenStandard` (free string)
   plus identifiers plus claims on compliance / transfer-restriction properties.
3. **No Telegraph / live-check exists in the Noema repo — 0 hits for "telegraph".**
   The listing desk, Telegraph intents, paid asks, and live checks are entirely
   new work built on top of Noema; nothing in the repo endorses a specific
   Telegraph intent set or a listing memo.
4. **Case A has no fixture file in this pull** (see §13). Do not claim a Case A
   replay from this repo.
5. **OUSG vs USDY is a candidate pair, not an automatic classification**
   (handoff §51). `rUSDY` appears nowhere in the repo.
6. **The `@noema/canonicalization` implementation package is missing from this
   pull** (§10.5). The hashing spec is a contract, not a runnable reference here.
7. **`packages/noema-core/src/index.ts` re-exports modules that do not exist in
   this pull:** `./lineage.js`, `./surfaces.js`, `./semantic-resolution.js`
   (no `lineage.ts`, `surfaces.ts`, or `semantic-resolution.ts` in
   `packages/noema-core/src/`). The lineage *types and functions* used in §15/E7
   are defined inline in `index.ts` itself and are usable; the separate
   `semantic-resolution` module (which would presumably hold the equivalence
   rules) is absent — so there is **no canonical equivalence implementation**
   in this pull, only the invariant and the fixtures.
8. **Design spec §20 vs `types.ts`:** the spec's `VerificationReceipt.overall`
   (`VERIFIED | CONDITIONALLY_VERIFIED | UNVERIFIED | FAILED`) differs from the
   code's `overallStatus` (`PASS | FAIL | UNRESOLVED`). Code wins.
   Design spec §31's `DecisionReceipt` lists an `exceptions` field the code type
   does not carry. Code wins.
9. **AGENTS.md wording nuance:** its AI-evidence list says "Case C similar
   exposure remains non-equivalent" while the fixture and handoff define Case C
   as evidence failure (→ `BLOCK`/`CONDITIONAL`). Follow the fixture + handoff:
   Case C = evidence failure. Treat the AGENTS.md line as loose shorthand, not
   a fourth case definition.

## 17. What is reusable from `~/workspace/noema-telegraph-hackathon/src/` vs what must be rewritten

Scope: `noema.ts`, `canonical.ts`, `semantic.ts`, `memo.ts` (plus `telegraph.ts`
/ `cli.ts` / `config.ts` noted only where they bind the others).

### Reusable (with adaptation)

| Piece | Why it carries over |
|-------|---------------------|
| `canonical.ts` — JCS `canonicalStringify` (sorted keys, no whitespace), Keccak-256 via `js-sha3`, `isKeccak256Hex`, `hashCanonical` | Correct primitives: RFC 8785 key sorting (UTF-16 code units), Keccak-256 ≠ SHA3-256, lowercase `0x` hex. Keep, but verify against RFC 8785 edge cases (number serialisation, string escaping, lone surrogates) before trusting it as the evaluator's replay implementation. |
| `canonical.ts` — `DOMAINS` constants (`noema:economic-object:v1`, `noema:evidence-leaf:v1`, `noema:evidence-merkle:v1`) | Domain strings are the Noema domains. Keep verbatim. |
| `noema.ts` — `hashObjectRoot` 20-field projection + exclusion list | Field list matches HASHING_SPEC.md exactly. Keep the projection logic; re-point it at canonical shapes (§2) instead of the simplified shapes. |
| `noema.ts` — `validateObject` invariant checks (evidence required for `VERIFIED`/`ATTESTED`; inference-based claim must be `INFERRED`; no duplicate representation keys; relationships need a `basis`) | Faithful to invariants 2–5. Keep the rules; re-point at canonical field names. |
| `noema.ts` — `verifyEvidence` (hash the payload, compare to `contentHash`, return ok/reason/expected/actual) | Correct fail-visible pattern. Keep, but the payload hashed must become the §10.2 leaf object, not a raw caller payload (see discrepancies). |
| `semantic.ts` — `equivalenceGate` 9-dimension logic + `usdcVsUsdcE()` negative test | Consistent with invariant 4 and fail-closed design. Keep as **miner policy + regression test**, labelled as synthesis, not Noema canon (§13). |
| `semantic.ts` — `SEMANTIC_CASES` A/B/C structure and expected verdicts | Structure is sound; Case B and C match repo fixtures. Keep, but mark all three `synthetic: true` (already done) and note Case A has no repo fixture. |
| `memo.ts` — fail-closed verdict assembly (any failed evidence / stale-or-revoked claim / sanctions match / critical audit finding → BLOCK; never ALLOW on inconclusive evidence) | The fail-closed *pattern* is the right one for the evaluator (E11). Keep the pattern, not the verdict names or the checks. |
| `memo.ts` — memo hash excludes `generated_at`/`signed_at` so the same inputs reproduce the same hash | Correct reproducibility practice; reuse for any miner/evaluator receipt hashing. |
| `memo.ts` — claim states never collapsed (`STALE`/`REVOKED` block, `CONFLICTING` forces review-or-worse, `INFERRED` surfaced as a warning) | Matches §§3/5/6. Keep the treatment; map `REVIEW` → `CONDITIONAL`. |

### Must be rewritten / must NOT be carried over

| Piece | Why it must not carry over |
|-------|---------------------------|
| `noema.ts` — all simplified shapes | `version: string` (must be `number`); ISO-string timestamps (must be `UnixMillis`); `classification: {assetClass, type, jurisdiction?}` (must be `EconomicClassification {primary, secondary[], confidence, claimRef}`); `Identifier {type, value}` (must be `ExternalIdentifier {scheme, value, namespace?, source, status}`); `Representation {chain, contractAddress, tokenStandard, kind, symbol, decimals}` (must be canonical `Representation {id, environment, network?, contract?, tokenStandard?, identifiers, relationshipToObject, status, evidence}`); `Relationship {predicate, from, to, basis}` (must be `EconomicRelationship` with `id, subject, object, state, evidence, attestations, inferredBy?, confidence?`); `Claim` missing `subject, value, unit?, sourceRefs, attestationRefs, confidence?, observedAt?, validFrom?, expiresAt?, supersedes?, createdAt` and using `evidenceIds` instead of `evidenceRefs`; `EvidenceRecord {kind, asOf, uri?}` (must be `Evidence {type, observedAt, fetchedAt, authority, freshness, metadata, locator?}`); `Attestation`/`ExceptionRecord`/`provenance` reduced to flat summaries (provenance must be a graph of edges); `Verification {status: string, checks: string[]}` (must be `VerificationSummary {status: PASS\|FAIL\|UNRESOLVED, checks: VerificationCheck[]}`); `rights/obligations/restrictions` as `string[]` (must be typed objects with `claimRefs`). **A miner returning these shapes is not returning a Noema object, and its `objectRoot` will not replay against a canonical implementation.** |
| `noema.ts` — `RELATIONSHIP_PREDICATES` (7 of 16) | Missing `ISSUED_BY, BACKED_BY, CUSTODIED_BY, REDEEMABLE_FOR, DERIVATIVE_OF, COLLATERALIZED_BY, GUARANTEED_BY, FUNCTIONALLY_FUNGIBLE_WITH, SUPERSEDES`. Use all 16. |
| `noema.ts` — `validateObject` requiring a `0x` 40-hex `contractAddress` on every representation | Noema representations can be `OFFCHAIN`/`OTHER` with no contract. The check is listing-desk-narrow and would reject valid Noema objects. |
| `canonical.ts` — `hashWithDomain` construction (`keccak256(domain + "\n" + canonicalJSON)`) | **Non-conformant.** HASHING_SPEC.md puts the domain as a *field inside* the hashed JSON object (`{domain: "noema:evidence-leaf:v1", ...}`), not as a string prefix. Any root/leaf computed with the prefix construction will not match a spec-conformant implementation. Rewrite to hash the canonical JSON of the object containing the `domain` field. |
| `canonical.ts` — no Merkle evidence-root implementation at all | The listing desk never computes `evidenceRoot` (sorted Merkle, §10.3). A miner/evaluator must implement it from scratch. |
| `noema.ts` — `verifyEvidence` hashing the raw caller payload with the leaf domain | The spec leaf hashes a structured 11-field leaf object (§10.2) whose `contentHash` is the hash of the underlying content. Hashing an arbitrary payload directly conflates content hash and leaf hash. Rewrite. |
| `memo.ts` — the listing memo itself (`Memo`, `generateMemo`, `memoToMarkdown`, verdicts `ALLOW | BLOCK | REVIEW`) | Listing-desk-specific: holder-count floor (100), sanctions screen, audit intents, cost accounting, `dry-run-sample` mode cap. A miner returns resolutions (§14), not memos. Verdicts must be Noema `ALLOW | BLOCK | CONDITIONAL` (§6). Do not carry the memo over. |
| `memo.ts` — per-intent check shapes (`contract-audit`, `holder-breadth`, `sanctions-screen` from Telegraph intents `SMART_CONTRACT_AUDIT_GENERAL`, `TOKEN_HOLDER_COUNT_GENERAL`, `SANCTIONS_SCREENING_MATCH_GENERAL`) | Listing-desk intents, not Noema. A miner's per-intent answer shapes must be derived from Noema resolution needs (claims, evidence, relationships, mandate checks), not from these three listing checks. |
| `telegraph.ts` / `cli.ts` / `config.ts` — HTTP service, dry-run samples, live 402 purchase flow, CLI | A miner is not an HTTP listing service and not a purchase client. Per-intent answer shapes, the HTTP service, sample responses, and the listing memo must all be rewritten for a miner: intents answer with evidence-bounded claims/objects (§14), not with memo checks. |
| `semantic.ts` — hard-coded OUSG/USD Y/rUSDY as `SIMILAR_EXPOSURE_TO` | The repo only names OUSG vs USDY as a candidate to evaluate from primary docs; rUSDY is absent. Do not hard-code the classification; evaluate from evidence. |

### Discrepancies found (hackathon listing-desk code vs true Noema semantics)

1. **Simplified object shapes throughout `noema.ts`** — see table above. The
   listing-desk `EconomicObject` is a same-named, different-typed structure.
   Its `hashObjectRoot` therefore hashes a different projection than a canonical
   Noema object; roots are not interoperable.
2. **Domain-separation construction differs from the spec** — `hashWithDomain`
   prefixes `domain + "\n"`; HASHING_SPEC.md embeds `domain` as a JSON field.
   The two constructions produce different digests for the same input.
3. **No evidence Merkle root** — the desk verifies individual evidence
   `contentHash` values but never builds the sorted Merkle `evidenceRoot`, so
   nothing in the desk can satisfy E3 or populate `VerificationReceipt.evidenceRoot`
   from a commitment.
4. **Evidence verification hashes the wrong thing** — raw payload instead of the
   §10.2 structured leaf.
5. **`REVIEW` verdict is not a Noema decision** — correctly documented in
   `memo.ts` as mapping to `CONDITIONAL`, but the mapping is desk-local; a miner
   must emit `CONDITIONAL` directly.
6. **Only 7 of 16 relationship predicates**; the missing 9 include
   `ECONOMICALLY_EQUIVALENT_TO`'s neighbours (`FUNCTIONALLY_FUNGIBLE_WITH`,
   `BRIDGED_REPRESENTATION_OF` is present; `SHARE_CLASS_OF` is present) and the
   backing/custody/redemption predicates a real resolution needs.
7. **Contract-address validation is too narrow** (requires EVM `0x` address on
   every representation) and **claim `value` is dropped entirely** — the desk's
   `Claim` has no `value`, so a desk object cannot express what a claim asserts,
   only that it exists in some state.
8. **Dry-run sample cap is desk policy, not Noema** — `dry-run-sample` mode can
   never ALLOW. Correct fail-closed instinct, wrong layer: the cap belongs to
   the desk's demo mode, not to Noema mandate evaluation (where `ALLOW` follows
   from §6 rules regardless of how the evidence was obtained, provided the
   evidence authority is honestly labelled — e.g. `DEMO_FIXTURE`).
9. **Case A expected verdict `REVIEW` in `SEMANTIC_CASES`** is an artefact of
   the dry-run cap, not of Noema semantics: a genuine equivalence with
   qualifying evidence and a satisfied mandate evaluates to `ALLOW` under §6.
10. **The 4-D view and the ERC-3643/7943 absence are correctly labelled in
    `noema.ts`'s header comment** — credit where due: the desk already carries
    corrections 1–3 of §16 in its own comments. The miner build should preserve
    those comments' discipline, not reintroduce the errors.

---

## 18. Sources consulted (exact paths)

- `~/workspace/noema-tapeout/noema-private/PRODUCT_TRUTH.md`
- `~/workspace/noema-tapeout/noema-private/HASHING_SPEC.md`
- `~/workspace/noema-tapeout/noema-private/AGENTS.md`
- `~/workspace/noema-tapeout/noema-private/docs/reference/noema_complete_design_spec_v1.md`
  (§§9–20, 21–31, 65–66; full TOC skimmed)
- `~/workspace/noema-tapeout/noema-private/docs/reference/noema_developer_handoff_v1.md`
  (§51 semantic cases, §52 source authority policy)
- `~/workspace/noema-tapeout/noema-private/packages/economic-kernel/src/types.ts`
- `~/workspace/noema-tapeout/noema-private/packages/noema-core/src/index.ts`
- `~/workspace/noema-tapeout/noema-private/packages/noema-core/src/mandate.ts`
- `~/workspace/noema-tapeout/noema-private/packages/noema-core/src/versioning.ts`
  (immutability check; `@noema/canonicalization` import)
- `~/workspace/noema-tapeout/noema-private/fixtures/semantic-cases/similar-non-equivalent.json`
- `~/workspace/noema-tapeout/noema-private/fixtures/semantic-cases/evidence-failure.json`
- `~/workspace/noema-telegraph-hackathon/src/noema.ts`
- `~/workspace/noema-telegraph-hackathon/src/canonical.ts`
- `~/workspace/noema-telegraph-hackathon/src/semantic.ts`
- `~/workspace/noema-telegraph-hackathon/src/memo.ts`

Verification greps run against the pull: `ERC-3643|ERC-7943` → 0 hits;
`four-dimensional|4-dimensional|4D view` → 0 hits; `telegraph` → 0 hits;
`USDC` / `OUSG` / `USDY` / `rUSDY` in the design spec → 0 hits (OUSG vs USDY
appears only in the developer handoff §51, as a candidate pair).
