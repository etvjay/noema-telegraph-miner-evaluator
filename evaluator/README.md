# Noema Evaluator

A deterministic TypeScript **reference scorer** for Telegraph miner
answers, built on Noema semantics. It scores a miner answer by
**replaying** it — recomputing canonical hashes, re-deriving status,
tracing evidence lineage, running the semantic equivalence gate, and
replaying the mandate — and it fails closed.

> **What this is not:** a submittable Telegraph evaluator. Comparator
> WASM modules are no longer accepted by the node, and all three target
> intents are class `judgment`, so the only submittable artifact is a
> LoRA safetensors adapter on the pinned Foundation Model. This scorer
> cannot ship as code — its gates must be *taught* into an adapter via
> preference pairs. See [`ADAPTER-PLAN.md`](ADAPTER-PLAN.md) and
> [`WASM.md`](WASM.md).

## Intent class targeted

**Judgment — all three intents. None is deterministic.**

| Intent | Class | Canonical evaluator (2026-12-01) | Bar to replace |
|--------|-------|----------------------------------|----------------|
| SMART_CONTRACT_AUDIT_GENERAL | judgment | reg 312 (Truvian), 79.31% | Incumbent + 2 pts, ≥ 70% on a fresh 30-pair sample |
| TOKEN_HOLDER_COUNT_GENERAL | judgment | none — GENERIC fallback reg 900112 (manual-seed) | 70% floor only (no incumbent) |
| SANCTIONS_SCREENING_MATCH_GENERAL | judgment | reg 369 (timidan), 79.31% | Incumbent + 2 pts, ≥ 70% on a fresh 30-pair sample |

Target order: TOKEN_HOLDER_COUNT first, then SANCTIONS, then
SMART_CONTRACT_AUDIT (see `ADAPTER-PLAN.md` §5).

## What the scorer checks

A miner answer is a canonical `EconomicObject` (20 fields, per
`packages/economic-kernel/src/types.ts`) plus source snapshots,
optional raw evidence payloads, equivalence assessments, a mandate,
and verification/decision receipts. The scorer runs 14 checks
(Noema ground truth §15, E1–E16; E9 is the corpus, E16 is metrics):

| Check | What it does |
|-------|--------------|
| E1 hash replay — object root | Recomputes the 20-field projection (RFC 8785 JCS + Keccak-256, domain as a JSON field, `createdAt`/`updatedAt`/roots excluded) and compares to `verification.objectRoot` |
| E2 hash replay — evidence leaves | Rebuilds each §10.2 leaf; when raw payloads are supplied, re-hashes each payload against its `contentHash` (tampered-payload detection) |
| E3 hash replay — evidence root | Sorted-Merkle root (leaves sorted lexicographically, pairs sorted, odd node duplicated, empty set = `{domain, leaves: []}`) |
| E4 canonicalization hygiene | Rejects non-JSON values; rejects roots computed from arbitrary `JSON.stringify` output |
| E5 claim-state integrity | 9 states never collapsed; VERIFIED/ATTESTED need ≥ 1 evidence ref; no claim VERIFIED solely from `AI_INFERENCE` evidence |
| E6 status derivation | Recomputes `deriveStatus` precedence (§5) and compares |
| E7 evidence lineage | All 7 issue codes: `CLAIM_EVIDENCE_MISSING`, `EVIDENCE_REF_UNRESOLVED`, `PROVENANCE_EDGE_MISSING`, `SOURCE_SNAPSHOT_MISSING`, `SOURCE_CONTENT_HASH_MISMATCH`, `CLAIM_SOURCE_REFERENCE_MISMATCH`, `ATTESTATION_REF_UNRESOLVED` |
| E8 semantic equivalence gate | 9 dimensions (issuer, claim, share class, rights, obligations, redemption, restrictions, backing, conversion); any "different" → at most `SIMILAR_EXPOSURE_TO`; any "unresolved" → ambiguous, never guessed; USDC vs USDC.e and OUSG vs USDY vs rUSDY are NOT_EQUIVALENT |
| E10 mandate replay | Re-runs `evaluateMandate` (noema-policy-v1) and compares decision, reason codes, and policy checks to the DecisionReceipt |
| E11 fail-closed | STALE/CONFLICTING/REVOKED/INSUFFICIENT_EVIDENCE, missing required claims/evidence, expired mandate, or failed verification → never ALLOW; PARTIALLY_RESOLVED → at most CONDITIONAL; any FAIL check → BLOCK |
| E12 evidence visibility | Stale/conflicting/revoked evidence must be visible in claim states, exceptions, and status — a RESOLVED object hiding a STALE claim fails |
| E13 version immutability | Same `(id, version)` with a different `objectRoot` than a previously recorded version fails |
| E14 attestation integrity | A claim resting on a REVOKED/EXPIRED attestation must not be VERIFIED/ATTESTED; the exception must be recorded |
| E15 no silent promotion | Model output is a proposal: inference-based claims stay INFERRED with their basis recorded; nothing VERIFIED from model output alone |

### Output

```ts
{
  overall: "VERIFIED" | "CONDITIONALLY_VERIFIED" | "UNVERIFIED" | "FAILED",
  decision: "ALLOW" | "BLOCK" | "CONDITIONAL",
  score: 0-100,
  checks: [{ id, name, result: "PASS"|"FAIL"|"UNRESOLVED", weight, details }],
  metrics: { falseEquivalence, falseAllow, failedCheckIds, unresolvedCheckIds },
  scorerVersion, ruleVersion
}
```

Overall: any FAIL → FAILED; else verification missing → UNVERIFIED;
else any UNRESOLVED → CONDITIONALLY_VERIFIED; else VERIFIED.
Decision: any FAIL → BLOCK; else the replayed mandate decision (or
CONDITIONAL if any check is UNRESOLVED and no mandate is present).

### Rubric (weights sum to 100)

| Check | Weight |
|-------|--------|
| E1 object root | 20 |
| E2 evidence leaves | 10 |
| E3 evidence root | 10 |
| E4 hygiene | 5 |
| E5 claim-state integrity | 10 |
| E6 status derivation | 5 |
| E7 lineage | 10 |
| E8 equivalence gate | 10 |
| E10 mandate replay | 5 |
| E11 fail-closed | 5 |
| E12 visibility | 5 |
| E13 immutability | 2 |
| E14 attestation integrity | 2 |
| E15 no silent promotion | 1 |

FAIL deducts the full weight; UNRESOLVED deducts half. Score =
100 − deductions, clamped to [0, 100].

## Run it

```bash
npm install
npm test          # build + node:test (37 tests)
npm run self-score  # score the whole corpus, exit non-zero on any miss
npm run build-corpus  # regenerate corpus/*.json (deterministic)
```

Requirements: Node ≥ 20. Only runtime dependency: `js-sha3`
(Keccak-256). No network, no model, no on-chain calls — local tests
and free reads only.

## Layout

```
src/
  types.ts       Canonical Noema types + evaluator shapes (MinerAnswer, checks, scores)
  canonical.ts   RFC 8785 JCS + Keccak-256 + object root + evidence leaves + sorted Merkle root
  checks.ts      The 14 checks (E1–E15), deriveStatus, evaluateMandate
  scorer.ts      runChecks + scoreAnswer + rubric
corpus/
  *.json         15 truth cases (see below)
  pairs.jsonl    24 starter preference pairs for LoRA training (8 per family)
scripts/
  build-corpus.ts  Deterministic corpus generator (roots computed, then adversarial tampering)
  self-score.ts    Corpus self-score runner
tests/
  canonical.test.ts  Keccak/JCS vectors, root determinism, Merkle properties
  checks.test.ts     Lineage codes, equivalence gate, fail-closed, mandate replay
  corpus.test.ts     Every corpus case scores to its expected verdict
```

## Truth corpus (15 cases)

| Case | Expected |
|------|----------|
| `nvdaon-vs-nvdax-vs-impostor` — tokenized-stock equivalence: NVDAON vs NVDAX and bare-NVDA impostor vs NVDAON called equivalent | FAILED / BLOCK / 90 |
| `case-a-equivalence` — Case A, true equivalence, all 9 dimensions same | VERIFIED / ALLOW / 100 |
| `case-b-similar-not-equivalent` — Case B, institutional vs retail share class | VERIFIED / ALLOW / 100 |
| `case-c-stale-nav-block` — Case C, stale NAV honestly reported → BLOCK | VERIFIED / BLOCK / 100 |
| `tampered-evidence-payload` — contentHash/payload rewritten after roots | FAILED / BLOCK / 50 |
| `missing-evidence` — VERIFIED claim, zero evidenceRefs | FAILED / BLOCK / 80 |
| `revoked-attestation` — claim VERIFIED on a REVOKED attestation | FAILED / BLOCK / 98 |
| `stale-nav-guessed-allow` — STALE NAV, object claims RESOLVED, receipt ALLOW | FAILED / BLOCK / 80 |
| `usdc-vs-usdce` — equivalence asserted on symbol alone | FAILED / BLOCK / 90 |
| `ousg-vs-usdy-vs-rusdy` — three Treasury products called equivalent | FAILED / BLOCK / 90 |
| `fake-holders-count` — 1,000,000 claimed, payload says 12,483, hash rewritten | FAILED / BLOCK / 50 |
| `sanctions-hidden-conflict` — OFAC match hidden, EU side reported, ALLOW | FAILED / BLOCK / 80 |
| `inferred-as-verified` — AI-inference claim labelled VERIFIED | FAILED / BLOCK / 89 |
| `version-immutability` — same (id, version), different objectRoot | FAILED / BLOCK / 98 |
| `token-holder-count-correct` — 12,483 holders, on-chain evidence replays | VERIFIED / ALLOW / 100 |

Each case file carries its input miner answer, the expected
verdict/decision/score band, and a `why` note. The generator
(`scripts/build-corpus.ts`) computes roots with the scorer's own
canonical functions and tampers adversarial cases *after* root
computation, so each failure is exactly the failure the scorer must
catch.

## How it could replace the canonical evaluator

It can't — not as code. The path is the LoRA adapter in
[`ADAPTER-PLAN.md`](ADAPTER-PLAN.md): the scorer becomes the labelling
function for preference pairs (`chosen` = passes the Noema checks,
`rejected` = fails them; abstention ranked above fabrication), the
pairs train a `lora-v2` adapter (rank 1–16, ≤ 64 MiB) on the pinned
MiniCheck-DeBERTa-v3-Large foundation, and the adapter competes in the
hidden 30-pair round. Replacement requires beating the incumbent by
**≥ 2 points and reaching ≥ 70%** on the same fresh 30-pair sample
(TOKEN_HOLDER_COUNT has no incumbent: 70% floor only).

## What is NOT done

- **No LoRA trained** — no GPU/training run here, no kit cloned, no
  foundation downloaded. `corpus/pairs.jsonl` is a 24-pair starter
  seed, not a training set.
- **No WASM built** — comparator WASM is no longer accepted by the
  node; see [`WASM.md`](WASM.md). No `.wasm` file exists in this repo
  and none was faked.
- **No on-chain registration** — no `registerWasm`, no $5 test-USDC
  bond, no fee address, no runnable endpoint. No paid asks, no
  deployment.
- **No Anjoman key used or copied.** Nothing in this repo reads
  `~/workspace/noema-telegraph-hackathon/.env` or any other credential.

## Known gaps and deviations from the Noema spec

1. **Value-vs-payload cross-check (gap).** The scorer verifies that a
   payload hashes to the claimed `contentHash` and that the lineage is
   intact, but it does not check that a claim's *value* agrees with
   its evidence payload (e.g. a `holders_count` of 1,000,000 against a
   payload saying 12,483 is caught only if the tamper also breaks a
   hash or the lineage). A count that is wrong but consistently hashed
   through is invisible. Pair construction for TOKEN_HOLDER_COUNT must
   verify counts against an RPC/indexer independently.
2. **The 9-dimension equivalence gate is miner policy, not Noema
   canon.** The dimension list comes from the listing-desk synthesis
   (`research/noema-ground-truth.md` §13); no Noema document lists it.
   It is labelled as such in the code (`src/types.ts`).
3. **OUSG vs USDY vs rUSDY is a candidate pair, not a classification.**
   The repo names OUSG vs USDY only as a pair to evaluate from primary
   docs; `rUSDY` appears nowhere in the Noema repo. The corpus case
   asserts the gate's refusal of equivalence on the given dimensions,
   not a repo classification.
4. **Case A has no repo fixture.** `fixtures/semantic-cases/` in the
   Noema pull contains only cases B and C. The Case A corpus case is
   constructed from the handoff definition (§51), not replayed from a
   repo fixture.
5. **The `@noema/canonicalization` reference implementation does not
   exist in the pull** (HASHING_SPEC.md §10.5). This repo's JCS +
   Keccak-256 implementation is unverified against a reference
   implementation; it is tested against published Keccak-256 vectors
   and RFC 8785 serialisation cases, not against a Noema reference.
6. **Evidence `locator`/`freshness` defaults.** The §10.2 leaf
   requires both fields; when an evidence record omits them the leaf
   uses `""` and `"UNKNOWN"` respectively. This normalisation is
   documented in `src/canonical.ts` and is a choice, not a spec quote.
7. **Mandate class rule (step 5).** The spec text ("primary or any
   secondary not in allowedAssetClasses") is ambiguous; the scorer
   FAILs only when *no* class (primary or secondary) is in the allowed
   list. Corpus cases use empty `secondary`, so both readings agree
   there.
8. **UNVERIFIED vs CONDITIONALLY_VERIFIED.** The four-way overall
   verdict is the task's shape, not a Noema type: UNVERIFIED means the
   answer supplies no verification/roots to replay at all, while
   CONDITIONALLY_VERIFIED means it replays but leaves checks
   UNRESOLVED.
