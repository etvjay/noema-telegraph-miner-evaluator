# Noema on Telegraph — 3-track plan: Miner, Evaluator, App (later)

Workspace: `~/workspace/noema-telegraph-miner-evaluator/`
Status: Miner + Evaluator built and tested locally, 2026-12-01. App is PAUSED.

## ⚠️ Deadline note

Season II closes **3 Dec 2026**, per Jason's confirmation (2026-12-02).
The official timeline page still said **1 Dec 2026 23:59 UTC** at last
check (2026-12-02 04:49 UTC), so treat the submission portal as the
final check.

**Saying this plainly: live Miner/Evaluator registration cannot realistically
complete before the 3 Dec close.** What is missing (see below) needs a public HTTPS
host, IPFS pin / stable YAML hosting, a wallet with Sepolia ETH + test-USDC
bond, dashboard checks, ~10–15 min activation with 5 graded questions per
intent, and for the evaluator a trained LoRA + a hidden 30-pair competition
that takes up to ~3.5 h to go active. What exists now is a tested local
build + registration documentation + a new-intent proposal — submittable as
a Miner/Evaluator build with honest "not yet registered" status, not as a
live registered miner/evaluator.

## The correction that started this

Noema is NOT a listing desk, and it is NOT vendored in. It is a verifiable
economic intelligence layer for RWAs, re-created natively in Telegraph
terms. The old listing desk (`~/workspace/noema-telegraph-hackathon/`) is
PAUSED — do not work on it, do not submit it. That desk also had real bugs
against true Noema semantics (domain-prefix hashing instead of domain as a
JSON field, simplified object shapes, no Merkle evidence root); the miner
and evaluator here were rewritten from `HASHING_SPEC.md` and `types.ts`,
not copied from it.

## Track 1 — Miner (BUILT, local, tested)

`miner/` — Node/TypeScript, Node `http` only, runtime dep `js-sha3`.
Canonical Noema core: RFC 8785 JCS + Keccak-256, domain as a JSON field,
20-field object projection, evidence leaves + sorted-Merkle evidence root,
typed `EconomicObject`, `deriveStatus` precedence, mandate
ALLOW | BLOCK | CONDITIONAL (`noema-policy-v1`).

- **Tests (verified by coordinator 2026-12-01): `npm test` 39/39 pass,
  dry-run 22/22.** Run: `cd miner && npm install && npm run dev`
  (`http://127.0.0.1:8080`), `curl localhost:8080/health`,
  `POST /resolve {"contract":"0x036CbD53842c5426634e7929541eC2318f3dCF7e","chain":"base-sepolia"}`.
- **Intents served (verified live 2026-12-01, 136 total / 114 active):**
  `TOKEN_HOLDER_COUNT_GENERAL` (25 miners, active) and
  `TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL` (31 miners, active) — served.
  `SANCTIONS_SCREENING_MATCH_GENERAL` (33) and
  `ASSET_RESERVE_ATTESTATION_GENERAL` (25) fail closed with 503 — no
  sanctions list / reserve attestation bundled; a fake `matched: false`
  would be a false clearance. `SMART_CONTRACT_AUDIT_GENERAL` (21,
  registered not active) NOT-READY — no request/response schema exists.
- **Registry:** 3 real assets as labelled snapshots (USDC Base Sepolia
  986,496 holders; OUSG Ethereum 53 holders; USDY Ethereum 1,375 holders).
  Unknown contracts → 404 + `INSUFFICIENT_EVIDENCE`. OUSG vs USDY is
  deliberately NOT hard-coded as similar — unevaluated from primary docs.
- **Registration (documented in `miner/REGISTER.md`, NOT executed):**
  `telegraph.yaml` (SHA-256 `b0a5dbcc…cd999d`, live base_url
  https://64-177-224-185.sslip.io, served byte-for-byte; placeholder
  base_url hashed to `04290c45…c7e2e`),
  `minPriceUsdc` 10000 ($0.01 floor), auth none, id 91007, slug
  `noema-economic-object`. Steps: host YAML on IPFS / stable HTTPS, SHA-256
  of raw bytes, `registerMiner`, ~10–15 min activation, 5 graded questions
  per intent. Bond $1 first intent. **Unresolved discrepancy:** current
  Anjoman docs say Ethereum Sepolia Diamond
  `0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b`; older material says Base
  Sepolia `0x5a23…ff8` — do NOT transact on the old address until resolved.
  Only engine-routed `POST /engine/v1/ask` counts as miner volume;
  direct `/ask/{minerId}` does NOT.
- **No canonical intent fits "resolve an RWA Economic Object"** (RWA: 0
  hits, OBJECT: 0 hits in the 136-intent catalogue; ECONOMIC only
  `MACRO_ECONOMIC_INDICATOR_GENERAL`). See `miner/NEW-INTENT-PROPOSAL.md`
  for a proposed `ECONOMIC_OBJECT_RESOLUTION` intent — a proposal only, a
  new intent is never part of a bounty and costs a $1 bond. Do NOT claim it
  exists.

## Track 2 — Evaluator (BUILT, local, tested)

`evaluator/` — Node/TypeScript reference scorer, no network, no model.
**Tests (verified by coordinator 2026-12-01): `npm test` 37/37 pass;
`npm run self-score` 14/14, accuracy 100.0%.**

- **What it does:** replays a miner answer — canonical hash replay
  (object + evidence roots), claim-state integrity (INFERRED never
  VERIFIED), evidence lineage (7 issue codes), 9-dimension equivalence
  gate, fail-closed (STALE/REVOKED/missing → BLOCK). Structured score
  0–100, overall VERIFIED / CONDITIONALLY_VERIFIED / UNVERIFIED / FAILED.
- **Truth corpus:** 14 cases — semantic A/B/C + adversarial (tampered
  evidence, missing evidence, revoked attestation, stale NAV guessed
  ALLOW, USDC vs USDC.e, OUSG vs USDY vs rUSDY, fake holders_count,
  sanctions hidden by conflicting lists, INFERRED labelled VERIFIED,
  version immutability, correct holder count).
- **Intent class: judgment — all three intents, none deterministic.**
  Canonical evaluators: SMART_CONTRACT_AUDIT reg 312 (Truvian, 79.31%),
  TOKEN_HOLDER_COUNT none (GENERIC fallback only — softest target),
  SANCTIONS reg 369 (timidan, 79.31%, 2026-12-01).
- **WASM: NOT built, deliberately.** Comparator WASM modules are no longer
  accepted by the node; the guide's step 2 is stale. Zero `.wasm` files.
  See `evaluator/WASM.md`. The real path is a LoRA safetensors adapter
  (lora-v2, rank 1–16, ≤64 MiB) on the pinned Foundation Model
  (MiniCheck-DeBERTa-v3-Large) — the adapter brings no code; the node's
  own engine scores. Replacement is a hidden competition: beat the
  incumbent by ≥2 points and reach ≥70% on the same fresh 30-pair sample.
- **Adapter plan:** `evaluator/ADAPTER-PLAN.md` + 24 starter preference
  pairs (`corpus/pairs.jsonl`, 8 per family; chosen = passes Noema checks,
  rejected = fails them; abstention above fabrication). Target order:
  TOKEN_HOLDER_COUNT first, then SANCTIONS, then SMART_CONTRACT_AUDIT.
- **Missing for a live challenge:** no LoRA trained (no GPU/training run,
  no kit, no foundation download); only a 24-pair seed (hundreds per
  family needed, plus held-out set); no evaluation material contributed
  (≥5 contributors needed); no runnable endpoint; no $5 test-USDC bond /
  `registerWasm` / fee address.

## Track 3 — App (LATER, paused)

The App is Noema as a consumer of Telegraph intelligence — the old listing
desk idea, or whatever replaces it once Miner + Evaluator are live. It is
not to be built or submitted in this round. When it is built, it must
consume the Noema miner's resolutions and be scored by the Noema
evaluator — that is the point of doing Miner + Evaluator first.

## Research (ground truth)

`research/`: `noema-ground-truth.md` (Noema spec + checkable requirements),
`miner-registration.md` (registration flow, Elcaro miner 8848 / reg 406,
intent catalogue), `evaluator.md` (evaluator mechanics + WASM correction),
`intents-live.json` (136 intents), per-intent live records, `bounties/`
(depth-1 clone of `telegraphprotocol/bounties`, HEAD `d0789fe`).

## What was NOT done (honest list)

- No paid Telegraph ask, no on-chain registration, no deployment, no
  public host, no IPFS pin, no money spent. The Anjoman key was never
  read, copied, or printed in this build.
- No LoRA trained, no WASM built (see above — WASM would be rejected).
- No live miner volume: only engine-routed asks count, and there is no
  registered miner yet.
- The canonical JCS/Keccak implementation is tested against published
  vectors, not a Noema reference implementation (`@noema/canonicalization`
  does not exist in the pull).
- Scorer has no value-vs-payload cross-check: a wrong-but-consistently-
  hashed `holders_count` is invisible without an independent RPC/indexer
  check (documented in `evaluator/README.md`).

## Exact next step

Jason's call, in order: (1) resolve the Ethereum Sepolia vs Base Sepolia
Diamond discrepancy via the Anjoman dashboard / integrate site; (2) approve
a public HTTPS host + wallet + ~$1.10 test-USDC miner bond and the $5
evaluator bond; (3) register the miner (2 served intents only) and start
the LoRA training / evaluation-material contribution for
TOKEN_HOLDER_COUNT. The deadline question is now settled — Jason
confirmed Season II closes 3 Dec 2026 (2026-12-02); the official
timeline page still said 1 Dec at last check (2026-12-02 04:49 UTC),
so confirm on the submission portal before spending the bond.
