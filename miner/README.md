# Noema Miner

An evidence-bounded **Economic Object** miner for Telegraph. It resolves a
token contract + chain from a local, labelled fixture registry into a
canonical Noema `EconomicObject` — with Keccak-256 object and Merkle
evidence roots — and answers Telegraph intents in exactly their answer
shapes.

**Local only.** No on-chain registration, no public host, no IPFS pin, no
payment, no paid asks. Free reads and local tests only.

## What it is

Noema resolves fragmented representations, issuer information, documents,
attestations, observations, restrictions, and provenance into
**Evidence-Bounded Economic Objects**: versioned, machine-readable
interpretations of what an economic representation means, which claims
support that interpretation, what remains uncertain, and what changed.

This miner serves that resolution over HTTP:

- `POST /resolve` — full canonical `EconomicObject` (20 fields, typed per
  `packages/economic-kernel/src/types.ts`) + `VerificationReceipt`, and a
  `DecisionReceipt` when a mandate is supplied.
- Per-intent endpoints for the intents it genuinely serves (see below).
- `GET /health`, `GET /telegraph.yaml` (served byte-for-byte — the hash
  discipline registration depends on).

Canonical semantics follow `../research/noema-ground-truth.md` exactly.
Two corrections from the hackathon listing desk that this build does NOT
repeat:

1. **Domain separation embeds the domain as a JSON field**
   (`{ "domain": "noema:evidence-leaf:v1", ... }`), per `HASHING_SPEC.md`.
   The desk's `keccak256(domain + "\n" + canonicalJSON)` prefix
   construction is non-conformant and produces different digests.
2. **No simplified object shapes.** `version` is a number, timestamps are
   UnixMillis numbers, classification is `{primary, secondary[],
   confidence, claimRef}`, claims carry `value` + `sourceRefs` +
   `evidenceRefs`, rights/obligations/restrictions are typed objects, and
   provenance is a graph of edges. A miner returning the desk's shapes is
   not returning a Noema object.

Other rules enforced in code and tests: claim states are never collapsed
(9 states); `INFERRED` is never `VERIFIED`; `VERIFIED`/`ATTESTED` claims
need evidence; status is derived by the fixed precedence (never asserted);
stale/conflicting/revoked/missing evidence stays visible; the 9-dimension
equivalence gate is labelled **miner policy, not a Noema standard**; there
is no `REVIEW` verdict — mandate decisions are `ALLOW | BLOCK |
CONDITIONAL` only.

**Evidence lineage (E7 fix, 2026-12-01):** each evidence record's
`source` is a per-evidence snapshot id, `snap:<evidence-id>` — never a
shared source NAME. Three evidences from one named source (e.g.
Blockscout) used to share `source: "blockscout"`, so the evaluator's
exact-id snapshot lookup collapsed them onto one snapshot and the
holders/supply claims failed `SOURCE_CONTENT_HASH_MISMATCH` /
`CLAIM_SOURCE_REFERENCE_MISMATCH` (score 90/FAILED/BLOCK). Each claim's
`sourceRefs` now name exactly the snapshot for its evidence. The source
name is preserved in `metadata.source_name`. Changing `source` (and the
added metadata) changes the evidence leaf hashes, so object/evidence
roots were re-derived honestly — no hashing construction changed.

## Intents served (verified live 2026-12-01)

Live counts are from `GET /engine/v1/intents` and the per-intent records
in `../research/` (136 canonical intents total: 114 active, 22 registered).
Counts move; re-check at registration time.

| Intent | Miners | Lifecycle | This miner |
|---|---|---|---|
| `TOKEN_HOLDER_COUNT_GENERAL` | 25 | active | ✅ Served — `{token, chain} → {token, chain, holders_count, token_symbol}` |
| `TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL` | 31 | active | ✅ Served — `{token} → {total_supply}` (whole tokens). Live note: its `onchain.ready` is **false** ("number field total_supply has no decimals") — active for judgment scoring, not on-chain-job ready. |
| `ASSET_RESERVE_ATTESTATION_GENERAL` | 25 | active | ❌ Fail-closed 503 — no verified reserve attestation is bundled; the miner will not invent a reserve number. Answer shape documented in code + README. |
| `SANCTIONS_SCREENING_MATCH_GENERAL` | 33 | active | ❌ Fail-closed 503 — no sanctions list is bundled; answering `matched: false` with no list behind it would be a false negative presented as clearance. |
| `SMART_CONTRACT_AUDIT_GENERAL` | 21 | **registered, not active** | ❌ NOT-READY 503 — the intent has **no request/response schema at all** (`request: null`, `response: null`); it cannot be scored or served as an on-chain job today. |

Only the two served intents are listed in `telegraph.yaml`. No canonical
intent fits "resolve an RWA Economic Object" as a whole (RWA: 0 hits,
OBJECT: 0 hits, ECONOMIC: only `MACRO_ECONOMIC_INDICATOR_GENERAL`, a macro
stat) — see `NEW-INTENT-PROPOSAL.md` for the proposed
`ECONOMIC_OBJECT_RESOLUTION_GENERAL` intent (proposal only, not claimed to
exist, never part of a bounty, $1 proposal bond).

## Local data

`fixtures/assets.json` — 3 real assets, each fact verified by a free public
read on 2026-12-01 ~15:00 UTC and labelled as a snapshot (not a live value):

| Asset | Chain | Contract | Holders (snapshot) | Total supply (snapshot) |
|---|---|---|---|---|
| USDC | base-sepolia | `0x036CbD53842c5426634e7929541eC2318f3dCF7e` | 986,496 | 89,291,687,856.97 |
| OUSG (Ondo Short-Term U.S. Government Bond Fund) | ethereum | `0x1B19C19393e2d034D8Ff31ff34c81252FcBbee92` | 53 | 1,106,567.14 |
| USDY (Ondo US Dollar Yield) | ethereum | `0x96F6eF951840721AdBF46Ac996b59E0235CB985C` | 1,375 | 1,100,041,474.72 |

- USDC facts verified against Base Sepolia Blockscout; OUSG/USD Y contract
  addresses verified against the issuer's own list at
  https://docs.ondo.finance/addresses, on-chain facts against Ethereum
  Blockscout.
- **OUSG vs USDY is deliberately NOT classified as similar.** The Noema
  handoff names it only as a candidate pair to evaluate from primary
  documents. This build has not evaluated those documents, so the pair
  resolves to `RELATIONSHIP_AMBIGUOUS` + an `UNKNOWN` pair claim — never a
  hard-coded `SIMILAR_EXPOSURE_TO`.
- Unknown contracts return `404` with an `INSUFFICIENT_EVIDENCE` object
  (plus an `EVIDENCE_MISSING` exception). No holder count, supply, reserve,
  audit, or sanctions result is ever invented.

## How to run locally

```bash
npm install
npm run dev        # builds, serves on http://127.0.0.1:8080 (PORT env to change)
```

### curl examples

```bash
# Health
curl -s localhost:8080/health

# Full EconomicObject resolution (USDC, Base Sepolia)
curl -s -X POST localhost:8080/resolve \
  -H 'content-type: application/json' \
  -d '{"contract":"0x036CbD53842c5426634e7929541eC2318f3dCF7e","chain":"base-sepolia"}'

# Resolution with a pair evaluation (OUSG vs USDY -> RELATIONSHIP_AMBIGUOUS)
curl -s -X POST localhost:8080/resolve \
  -H 'content-type: application/json' \
  -d '{"contract":"0x1B19C19393e2d034D8Ff31ff34c81252FcBbee92","chain":"ethereum",
       "compareWith":{"contract":"0x96F6eF951840721AdBF46Ac996b59E0235CB985C","chain":"ethereum"}}'

# Resolution with a mandate -> includes a DecisionReceipt
curl -s -X POST localhost:8080/resolve \
  -H 'content-type: application/json' \
  -d '{"contract":"0x036CbD53842c5426634e7929541eC2318f3dCF7e","chain":"base-sepolia",
       "mandate":{"id":"mandate:demo","version":1,"principal":"demo",
       "objective":"hold stables with sourced holder evidence",
       "allowedAssetClasses":["OTHER"],"prohibitedAssetClasses":[],
       "jurisdictions":[],"requiredClaims":[],"requiredEvidence":[]}}'

# Token holder count (TOKEN_HOLDER_COUNT_GENERAL)
curl -s -X POST localhost:8080/token-holders \
  -H 'content-type: application/json' \
  -d '{"token":"0x036CbD53842c5426634e7929541eC2318f3dCF7e","chain":"base-sepolia"}'
# -> {"token":"0x036Cb…","chain":"base-sepolia","holders_count":986496,"token_symbol":"USDC",...}

# Token total supply (TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL)
curl -s -X POST localhost:8080/token-supply \
  -H 'content-type: application/json' \
  -d '{"token":"OUSG","chain":"ethereum"}'
# -> {"total_supply":1106567.138893,...}

# Fail-closed intents (503, never invented)
curl -s -X POST localhost:8080/reserve -H 'content-type: application/json' -d '{"asset":"USDC"}'
curl -s -X POST localhost:8080/sanctions-screen -H 'content-type: application/json' -d '{"name":"Jane Example"}'
curl -s -X POST localhost:8080/audit -H 'content-type: application/json' -d '{"contract":"0x036CbD53842c5426634e7929541eC2318f3dCF7e","chain":"base-sepolia"}'

# Registration YAML, byte-for-byte
curl -s localhost:8080/telegraph.yaml | sha256sum
```

GET with query params also works on the per-intent routes, e.g.
`curl -s 'localhost:8080/token-holders?token=USDC&chain=base-sepolia'`.

## Tests

```bash
npm install && npm test && npm run dry-run
```

- **39 tests, all passing** (`tests/`, `node:test`):
  `canonical.test.mjs` (JCS, Keccak-256 vectors, domain-as-field
  regression), `noema.test.mjs` (status precedence, root/Merkle replay,
  tamper detection, claim-state integrity, semantic cases A/B/C, USDC vs
  USDC.e, reproducibility, mandate ALLOW/BLOCK/CONDITIONAL), `miner.test.mjs`
  (registry, `/resolve` shapes, all five per-intent answer shapes incl.
  fail-closed paths), `server.test.mjs` (`/health`, byte-for-byte YAML,
  HTTP routes).
- **Dry run: 22/22 checks passing** (`npm run dry-run` — starts the server
  on an ephemeral port and exercises every route).

## How to register

See [`REGISTER.md`](REGISTER.md) for the exact steps (IPFS pin / stable
HTTPS, SHA-256 of the served YAML bytes, `registerMiner` on the Ethereum
Sepolia Diamond `0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b` per current
Anjoman docs, bond $1.10 for the two intents, ~10–15 min activation with
5 graded questions per intent, engine-routed `POST /engine/v1/ask` only
counts as volume). **No transaction has been sent.**

## What is NOT done

- No on-chain registration, no IPFS pin, no bond paid, no API key.
  Public host is live (https://64-177-224-185.sslip.io, Vultr VPS,
  deployed 2026-12-02); `base_url` in `telegraph.yaml` is the live URL
  (SHA-256 `b0a5dbcc…cd999d`; placeholder hashed to `04290c45…`).
- Live reads at request time (added 2026-12-02 after the third activation
  rejection): the three registry assets are still labelled snapshots from
  2026-12-01, but tokens outside the registry are now resolved with a live
  Blockscout read for their chain (`src/live.ts`) — the answer carries
  `live: true`, the Blockscout token URL as `source`, and `observed_at`
  = request time. Tokens with no Blockscout ERC-20 record still return
  404 INSUFFICIENT_EVIDENCE; nothing is cached or invented. Every intent
  request is logged as one JSON line (route, token, chain, status, ms)
  so future grading rounds are observable.
- No reserve attestation, sanctions list, or audit data is bundled — those
  three intents fail closed until a verified, versioned source snapshot is
  added to `fixtures/assets.json`.
- The proposed `ECONOMIC_OBJECT_RESOLUTION_GENERAL` intent does not exist
  (see `NEW-INTENT-PROPOSAL.md`).
- The `4-dimensional view` is a synthesis, not a quoted Noema standard;
  ERC-3643/ERC-7943 are not claimed; Case A has no repo fixture file
  (the Case A test asserts the gate logic, not a replayed fixture).

## Layout

```
miner/
  src/
    canonical.ts   RFC 8785 JCS + Keccak-256, domain-as-field hashing
    noema.ts       Canonical types, deriveStatus, Merkle roots, mandate
                   evaluation, equivalence gate (miner policy), validation
    miner.ts       Local registry, /resolve, per-intent answers, semantic cases
    server.ts      Node http service (no framework)
    dry-run.ts     Ephemeral-port end-to-end check (npm run dry-run)
  fixtures/
    assets.json    Local asset registry (labelled snapshots only)
  tests/           node:test suites (39 tests)
  telegraph.yaml   Registration YAML (NOT registered; placeholder base_url)
  REGISTER.md      Exact registration runbook
  NEW-INTENT-PROPOSAL.md  Proposed ECONOMIC_OBJECT_RESOLUTION_GENERAL intent
  README.md        This file
```

## Deviations from the Noema spec

1. **Verification check timestamps are deterministic, not wall-clock.**
   `VerificationCheck.timestamp` (which is inside the object-root
   projection) is set to the newest evidence `fetchedAt`, so the same
   inputs always produce the same `objectRoot` (invariant 12,
   reproducibility). A wall-clock timestamp would make roots
   unreproducible. Receipt `createdAt` uses the same deterministic value.
2. **The 9-dimension equivalence gate is miner policy, labelled as such.**
   The Noema repo states only invariant 4 and the Case B fixture; the
   gate itself is listing-desk synthesis carried over and labelled, not
   presented as a Noema standard.
3. **The `@noema/canonicalization` package does not exist in the Noema
   pull** — JCS + Keccak-256 + projection + sorted Merkle are implemented
   here from `HASHING_SPEC.md` and are unverified against a reference
   implementation until one exists to replay against.
4. **Per-intent answers carry extra provenance fields** (`source`,
   `observed_at`, `snapshot`) alongside the intent's exact scored fields,
   per Noema M16 (every answer names its evidence). The scored fields
   themselves match the live intent schemas exactly.
5. **`rights`/`obligations` for registry assets carry explicit
   "NOT evaluated" terms** where no primary-document evaluation was
   performed (OUSG, USDY in this build). NVDAON, NVDAX and USDC rights
   are evaluated from primary documents (Ondo docs, Kraken xStocks FAQ,
   Circle transparency/blog) and hashed in as SOURCED evidence —
   asserting unevaluated terms would be inventing evidence.
