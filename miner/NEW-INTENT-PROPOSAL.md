# Proposal: new Telegraph intent `ECONOMIC_OBJECT_RESOLUTION_GENERAL`

> **STATUS: PROPOSAL ONLY. This intent does NOT exist.**
> Nothing in this document claims it exists, is registered, or is served.
> Proposing a new intent is never part of a bounty (bounties use only
> intents that already exist), and a proposal costs a $1 bond in test USDC,
> returned when approved or rejected. This proposal is a separate document
> for discussion; the miner in this directory does not serve this intent
> and does not list it in `telegraph.yaml`.

## 1. Why no canonical intent fits "resolve an RWA Economic Object"

A Noema resolution is not one fact about a token. It is a versioned,
evidence-bounded interpretation of what an economic representation means:
classification, identifiers, representations, relationships, parties,
rights, obligations, restrictions, claims with epistemic states, evidence
with hashes and a Merkle root, a verification summary, and a derived object
status — plus a mandate decision (ALLOW / BLOCK / CONDITIONAL). No existing
intent asks for that object, and no existing intent's answer shape can
carry it.

Keyword search over the live canonical intent list
(`GET /engine/v1/intents`, 136 intents, 114 active / 22 registered,
verified 2026-12-01; `../research/intents-live.json`):

| Search | Hits |
|---|---|
| `RWA` | **0** |
| `OBJECT` | **0** |
| `ECONOMIC` | 1: `MACRO_ECONOMIC_INDICATOR_GENERAL` (31 miners, active) — a macro statistic (CPI / policy rate / unemployment / GDP), not an asset |
| `RESOL…` | 2: `EVENT_OUTCOME_RESOLUTION_GENERAL` (42, active — resolves a yes/no event outcome), `CUSTOMER_TICKET_RESOLUTION_GENERAL` (15, active — resolves a support ticket) |
| `TOKEN` | 2: `TOKEN_HOLDER_COUNT_GENERAL` (25, active), `TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL` (31, active) |
| `ASSET` / `RESERVE` | 1: `ASSET_RESERVE_ATTESTATION_GENERAL` (25, active — one reserve figure, not an object) |
| `DOCUMENT` | 1: `DOCUMENT_AUTHENTICITY_GENERAL` (20, active — one authenticity verdict) |
| `CONTRACT` | 2: `CONTRACT_OBLIGATION_AUDIT_GENERAL` (15, active — obligations in a contract text), `SMART_CONTRACT_AUDIT_GENERAL` (21, **registered, not active — no response format**) |

A grep of the bounties catalogue for "economic object" / "real-world
asset" / "RWA" returns nothing. There is no `ECONOMIC_OBJECT_*`, `RWA_*`,
or `*_OBJECT_*` intent in the live 136-intent list or the catalogue.

The closest existing intents each answer exactly one slice, in a shape
that cannot express the rest:

- `TOKEN_HOLDER_COUNT_GENERAL` / `TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL` —
  one number each (holders, supply). Nothing about classification, rights,
  restrictions, issuer, or evidence.
- `ASSET_RESERVE_ATTESTATION_GENERAL` — one reserve figure in micro-units.
  Nothing about what the reserve backs, or whether the backing claim is
  verified, stale, or revoked.
- `CONTRACT_OBLIGATION_AUDIT_GENERAL` — obligations extracted from a
  contract text. Nothing about the token representation, share class, or
  redemption.
- `DOCUMENT_AUTHENTICITY_GENERAL` / `PRODUCT_AUTHENTICITY_GENERAL` — a
  single authenticity verdict.
- `EVENT_OUTCOME_RESOLUTION_GENERAL` — a yes/no outcome. A resolution of
  "what is this asset, economically" is not a yes/no event.
- `SMART_CONTRACT_AUDIT_GENERAL` — looks like the natural home for "audit
  the token contract", but it is currently **not usable in an on-chain job**
  (no response format, lifecycle `registered`); its 21 listed miners are
  not evidence of a working market.
- `MACRO_ECONOMIC_INDICATOR_GENERAL` — the only hit for `ECONOMIC`, and it
  is a macro print, not an asset resolution.

Decomposing an Economic Object into these intents (which this miner does
for the two token-fact intents) is the correct interim route — but the
decomposition loses the object: the equivalence gate (similar exposure is
not equivalence), the claim states (INFERRED is never VERIFIED), the
stale/revoked evidence that must stay visible, and the derived status.
A consumer that needs the whole object has to re-assemble it from slices
with no commitment that they describe the same object at the same version.
That is what a dedicated intent would fix.

## 2. Proposed intent

| Field | Value |
|---|---|
| Intent id (proposed) | `ECONOMIC_OBJECT_RESOLUTION_GENERAL` |
| Family | `ECONOMIC_OBJECT_RESOLUTION` |
| Class | judgment |
| Lifecycle if approved | `registered` until a response format + evaluator adapter exist, then `active` |

### Request

| Param | Type | Required | Description |
|---|---|---|---|
| `contract` | string | yes | Token contract address (EVM `0x` address), or an established identifier (CAIP-19, ISIN, CUSIP) |
| `chain` | string | yes | Chain of the representation, e.g. `ethereum`, `base-sepolia` |
| `question` | string | no | What to resolve about the object (e.g. "is this tokenised treasury equivalent to …?"); absent = full resolution |

### Response

The response is a Noema `EconomicObject` (20 fields, per
`packages/economic-kernel/src/types.ts` in Noema-private) plus receipts.
Scored fields are the ones a judge can check without re-running the whole
resolution; the rest is off-chain evidence the evaluator replays.

| Field | Type | Scored | Description |
|---|---|---|---|
| `object_root` | string | **yes** | Keccak-256 (lowercase `0x` hex) of the 20-field object projection under domain `noema:economic-object:v1` (RFC 8785 JCS). The evaluator replays it from the returned object. |
| `evidence_root` | string | **yes** | Keccak-256 sorted-Merkle evidence root under domain `noema:evidence-merkle:v1`. |
| `object_status` | string | **yes** | Derived object state: `RESOLVED \| PARTIALLY_RESOLVED \| CONFLICTING \| STALE \| INSUFFICIENT_EVIDENCE \| REVOKED \| UNSUPPORTED` (derived by fixed precedence, never asserted). |
| `classification` | string | no | Primary classification, e.g. `TOKENIZED_TREASURY`, `OTHER`. |
| `decision` | string | no | Mandate decision when a mandate was supplied: `ALLOW \| BLOCK \| CONDITIONAL`. Absent when no mandate was evaluated. |
| `object` | object | no (off-chain) | The full 20-field `EconomicObject`: classification, identifiers, representations, relationships, parties, rights, obligations, restrictions, economics, claims, evidence, attestations, exceptions, provenance, verification, status, createdAt, updatedAt. |
| `verification_receipt` | object | no (off-chain) | `VerificationReceipt`: evidenceRoot, objectRoot, checks, overallStatus `PASS \| FAIL \| UNRESOLVED`. |
| `decision_receipt` | object | no (off-chain) | `DecisionReceipt` when a mandate was evaluated. |

### Worked example (shape only — values from this miner's local registry)

Request: `{ "contract": "0x036CbD53842c5426634e7929541eC2318f3dCF7e", "chain": "base-sepolia" }`

Response (abridged):

```json
{
  "object_root": "0xbf520e92b49559eb…",
  "evidence_root": "0x…",
  "object_status": "RESOLVED",
  "classification": "OTHER",
  "object": { "id": "noema:asset:usdc:base-sepolia", "version": 1, "...": "20 canonical fields" },
  "verification_receipt": { "overallStatus": "PASS", "...": "checks, roots" }
}
```

### Evaluation notes (for the adapter author)

- **Hash replay is the check.** The evaluator recomputes the 20-field
  projection, canonicalises with RFC 8785 JCS, hashes Keccak-256, and
  compares to `object_root`; rebuilds the evidence leaves and sorted
  Merkle tree and compares to `evidence_root`. Any mismatch fails.
- **Claim-state integrity.** Every claim state must be one of the 9
  (`UNKNOWN, OBSERVED, SOURCED, ATTESTED, VERIFIED, INFERRED, CONFLICTING,
  STALE, REVOKED`); `VERIFIED`/`ATTESTED` claims need ≥ 1 evidence ref;
  no inference-based claim may be `VERIFIED`.
- **Status derivation.** Recompute `status` from claims + exceptions with
  the fixed precedence; it must equal `object_status`.
- **Equivalence gate.** Any `ECONOMICALLY_EQUIVALENT_TO` relationship must
  carry evidence for sameness of issuer, claim, share class, rights,
  obligations, redemption, restrictions, backing, and conversion.
  Symbol/address/name alone is a false-equivalence fail.
- **Fail-closed.** `STALE` / `CONFLICTING` / `REVOKED` /
  `INSUFFICIENT_EVIDENCE` objects, or a failed verification, must never
  yield `ALLOW`; `PARTIALLY_RESOLVED` yields at most `CONDITIONAL`.
- **No silent promotion.** Miner/model output is a proposal; the
  deterministic reducer/verifier commits. Model, prompt, schema, and tool
  versions must be recorded where AI was used.

## 3. What proposing costs, and what it does not buy

- Per the Anjoman docs ("Proposing a new intent"): an **intent-proposal
  bond of $1 in test USDC, returned when approved or rejected**.
- A new intent is **never part of a bounty** — bounties use only intents
  that already exist. Proposing `ECONOMIC_OBJECT_RESOLUTION_GENERAL` does
  not make this miner a Season II bounty entry on that intent.
- Approval creates the intent; it does not create miners, traffic, or an
  evaluator adapter. Until a response format and an adapter exist, the
  intent would sit at lifecycle `registered`, exactly where
  `SMART_CONTRACT_AUDIT_GENERAL` sits today — listable, but not usable in
  an on-chain job.
- Until approval, the correct route remains decomposition into existing
  intents (what this miner does) or entering as an App/Agent that
  *consumes* miners instead of registering one.

## 4. Open questions for the proposal

- Is a full-object response (potentially large JSON) acceptable as an
  intent answer, or should the scored surface stay small (roots + status)
  with the object fetched off-chain by receipt reference?
- Which family should own it — a new `ECONOMIC_OBJECT_RESOLUTION` family,
  or an existing family (e.g. under `TOKEN_*` or `ASSET_*`)?
- Who writes the evaluator adapter, and what is the false-equivalence /
  false-ALLOW benchmark (semantic cases A/B/C fixtures exist in the Noema
  repo for B and C; Case A has no fixture file)?
