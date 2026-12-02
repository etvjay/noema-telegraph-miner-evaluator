# Noema on Telegraph — the Economic Object Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver Noema on Telegraph as it is actually meant to be: the Economic Object itself — multidimensional, evidence-bounded information about an asset that anyone can use — not a miner of two numbers and not a mandate gate.

**Architecture:** The miner keeps serving the two facts the protocol can route (holder count, total supply), extended with a live fallback so it answers real tokens instead of three snapshots. The evaluator keeps scoring resolutions against the Noema rules (hash replay, claim-state integrity, equivalence gate). The app is reframed from a decision desk into the Economic-Object product: it assembles the complete object for an asset from existing-intent answers plus off-chain evidence, emits the object itself as the primary deliverable, and treats any mandate verdict as one optional consumer of it.

**Tech Stack:** Node/TypeScript (miner, evaluator, app); RFC 8785 JCS + Keccak-256 canonical hashing (`js-sha3`); Blockscout v2 public API for live token facts; Ethereum Sepolia Diamond `0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b` for registration; kubo/IPFS for YAML pinning.

**Spec:** This plan implements the corrected goal stated by Jason 2026-12-02 (recorded in `~/MEMORY.md` and §1 below), argued from: `miner/NEW-INTENT-PROPOSAL.md` (the proposed intent and the intent-landscape analysis), `MINER-EVALUATOR-PLAN.md` (the three-track build), `~/workspace/noema-telegraph-app/SUBMISSION.md` and `DEMO.md` (the app track as built). Executors read this plan together with those files. The mandate-centred framing in the older docs (e.g. the app's "Decision Memo" language, `memo.ts` verdict-first ordering) is superseded by §1 wherever the two disagree — the memo is kept, but as a consumer, not the product.

## Global Constraints

- **FREEZE the live miner until activation settles.** Fix #4 (live fallback for `/token-holders`) is in flight and the activation watch runs every 15 min until 12:00 WAT 2026-12-02. No miner code change, no redeploy, no `updateMiner()` until the watch reports a terminal outcome (active, or a new rejection with a new fix). The only miner-adjacent work allowed before then is reading logs and the devnode.
- **No transaction without the approval it already has.** The registration authorisation covers completing the registration (bond already paid, `updateMiner()` gas-only). Any new USDC spend beyond gas, any new bond, any new paid Anjoman ask needs a fresh explicit approval from Jason. Never spend the $20 Circle Sepolia USDC in the wallet — it is the wrong token.
- **Never print, copy, commit, or paste a private key or API key.** The wallet key lives only in `miner/.wallet.key` (chmod 600, gitignored); use it only via `cast send --private-key "$(cat .wallet.key)"` inside a shell command.
- **Fail-closed is never weakened.** Unknown tokens still 404 `INSUFFICIENT_EVIDENCE`; no number is ever invented or cached as if it were observed; a claim is never promoted above its evidence (INFERRED is never VERIFIED; SOURCED is never ATTESTED).
- **Never claim what does not exist.** The new intent does not exist; the miner is not active until the devnode says so; Anjoman receipts are not Engine signal hashes; a live fallback answer is labelled `live: true`, a snapshot `snapshot: true`, a sample `SAMPLE`.
- **Deadline: Telegraph Season II closes 3 Dec 2026** (Jason-confirmed; the official timeline page still said 1 Dec 23:59 UTC at last check 2026-12-02 04:49 UTC — the submission portal is the final check). Everything in this plan is sequenced to be submittable by then.

## Review Focus

The five failure modes most likely to bite a person using this Economic Object, most likely first. Each gets its pinning test in the owning task.

1. **A symbol resolves to the wrong asset and the object presents it as the asset.** Bare `"NVDA"` today resolves to an impostor token (supply 21.86) instead of NVDAX/NVDAON. A reasonable person expects the object to say "ambiguous" or to name the exact asset it resolved — never to silently attach the wrong token's facts to the right name. (Task 5.)
2. **A stale snapshot is presented as current without saying so.** The registry holds Dec-1 snapshots; the live fallback reads fresh. A reasonable person expects every fact to carry `observed_at` and a `snapshot`/`live` label, and the object to say which of its facts are stale. (Task 3.)
3. **Rights/obligations sourced from issuer documents are overstated as VERIFIED.** For NVDAON/NVDAX the backing/redemption terms come from Ondo/Backed documentation, not from an attestation. A reasonable person expects those claims to carry state SOURCED (or ATTESTED only with an attestation ref) and the object to stay PARTIALLY_RESOLVED rather than claim RESOLVED. (Task 3.)
4. **History is missing and the object looks timeless.** Nothing in the current build serves "what changed since version N" — an object with no version history reads as if it were always true. A reasonable person expects at least a version number, a `createdAt`/`updatedAt`, and a stated staleness policy, even if full version history is deferred. (Task 3.)
5. **The new intent is described as if it existed.** A reasonable person reading the submission expects the proposal to be labelled PROPOSAL ONLY with its blocker (no registered prefix) stated next to it — never implied to be a live intent the miner serves. (Task 7.)

---

## 1. The deliverable restated: the Economic Object as the product

Noema's purpose, as corrected by Jason 2026-12-02, is to produce **multidimensional information about an asset that anyone can use**. The mandate (ALLOW / BLOCK / CONDITIONAL) is NOT necessary and is not the point. The deliverable is the Economic Object itself: complete, checkable, usable by anyone for any purpose. A mandate is only one possible consumer of it.

### 1.1 The dimensions

For one asset, the object carries:

| Dimension | What it answers | Source of truth in the object |
|---|---|---|
| **Identity** | What is this asset? | Identifiers (contract + chain, symbol, name, issuer where known), classification (e.g. `TOKENIZED_EQUITY`, `TOKENIZED_TREASURY`, `OTHER`) |
| **Representation** | How is it represented? | The token contract(s): chain, address, decimals, total supply, holder count — each fact with source + `observed_at` + `snapshot`/`live` label |
| **Rights / obligations** | What attaches to holding it? | Redemption claim, backing claim, custodian/issuer, restrictions (e.g. eligible holders, transfer limits) — each a claim with its own epistemic state |
| **Evidence + time** | What is known, when, what is stale or revoked? | Every claim carries evidence refs (content-hashed, Merkle-committed), each with `fetchedAt`; claim states from the nine (`UNKNOWN, OBSERVED, SOURCED, ATTESTED, VERIFIED, INFERRED, CONFLICTING, STALE, REVOKED`); stale/revoked evidence stays visible, never silently overwritten |
| **Claims** | What is asserted, and how strongly? | Typed claims with states; INFERRED is never VERIFIED; VERIFIED/ATTESTED need ≥ 1 evidence ref |
| **Equivalence** | Is this the same economic object as that one? | Relationships (`ECONOMICALLY_EQUIVALENT_TO` etc.) gated on nine dimensions: issuer, claim, share class, rights, obligations, redemption, restrictions, backing, conversion. Symbol/address/name alone is a false-equivalence fail |
| **History** | What changed? | Object `version`, `createdAt`, `updatedAt`; a stated staleness policy (see §1.2) |

The object is checkable by anyone: the 20-field projection canonicalised with RFC 8785 JCS and hashed Keccak-256 under domain `noema:economic-object:v1` gives `object_root`; the evidence leaves sorted into a Merkle tree under `noema:evidence-merkle:v1` give `evidence_root`. The evaluator replays both. The derived `object_status` (`RESOLVED | PARTIALLY_RESOLVED | CONFLICTING | STALE | INSUFFICIENT_EVIDENCE | REVOKED | UNSUPPORTED`) follows a fixed precedence and is never asserted.

### 1.2 What "complete" means for one asset

An object is **complete** for an asset when every dimension above is present and every claim in it carries a state and at least one evidence ref (or the explicit state `UNKNOWN`/`INSUFFICIENT_EVIDENCE` with the reason recorded). Completeness does **not** mean every claim is VERIFIED — a complete object may be `PARTIALLY_RESOLVED` (some claims SOURCED, some OBSERVED) and say so. What completeness forbids: a missing dimension, a claim with no state, a fact with no source or timestamp, or a silent promotion.

Staleness policy (applies to every object the app emits): a fact observed from a labelled snapshot is labelled `snapshot: true` with its `observed_at`; a fact read live is labelled `live: true` with request time. An object whose newest evidence is older than 7 days is `STALE` unless re-observed. No version is ever overwritten — a re-resolution is a new `version`, and the old version stays addressable by its `object_root`.

### 1.3 Worked examples

**USDC (Base Sepolia) — the already-proven object.** Contract `0x036CbD53842c5426634e7929541eC2318f3dCF7e`, chain `base-sepolia`. Identity: USDC, Circle Internet Financial, classification `OTHER` (stablecoin, not a treasury). Representation: holders 986,496, supply from labelled snapshot. Rights: redeemable 1:1 USD with Circle (SOURCED from issuer documentation, not VERIFIED — no attestation is bundled). Evidence: Blockscout snapshots, per-evidence snapshot ids (`snap:<evidence-id>`, the E7 fix). Evaluator: 100/100 VERIFIED through the existing scorer; object root `0xfc470932072c5302836f6032dd76715355e2c75d2b1fa90b59a9366c858cbf78`, evidence root `0x274858a49ae00438b2ce169a5530c32e95f0a0aecf41f83977284ac6dcd33269`. Status: `PARTIALLY_RESOLVED` — the redemption claim is SOURCED, not VERIFIED, and the live miners could not establish a holder count (ChainWire returned nulls, 2026-12-01), so the object says what is known and what is not.

**NVDAON (Ondo tokenized NVIDIA) — the target object for this plan.** Contract `0x2D1F7226Bd1F780AF6B9A49DCC0aE00E8Df4bDEE`, chain `ethereum`. Identity: NVIDIA (Ondo Tokenized Stock), symbol NVDAON, issuer Ondo, classification `TOKENIZED_EQUITY`. Representation: supply 131,301.421295, holders 7,651 — both verified live 2026-12-02 via the miner's Blockscout fallback (`live: true`, source `https://eth.blockscout.com/token/0x2D1F72…`). Rights: 1:1 claim on an NVDA share held by the custodian, redemption per Ondo's terms (SOURCED from Ondo documentation; ATTESTED only if an attestation ref is bundled). Equivalence: NVDAON is NOT the same object as NVDAX (NVIDIA xStock, `0xc845b2894dBddd03858fd2D643B4eF725fE0849d`, supply 110,303.610088) — different issuer, different custodian, different redemption — and neither is the underlying NVDA share. The impostor token literally symbolled `NVDA` (`0x62Ec03C917FaCE0E6841AFdAfC166bF571E55E4F`, supply 21.861328) is a third, unrelated object; the object must record that the bare symbol is ambiguous and resolve by contract address. Evidence: Blockscout token records (live) + Ondo documentation (off-chain, content-hashed). Target status: `PARTIALLY_RESOLVED` — representation facts VERIFIED/OBSERVED, rights SOURCED.

---

## 2. Gap map: dimension by dimension

Honest about what is genuinely missing vs what is only unassembled. "Unassembled" means the pieces exist in the miner/evaluator/app but no one has put them into one object for that dimension yet. "Genuinely missing" means no existing intent, miner capability, or wired source serves it, and the submission must either build it off-chain or defer it.

| Dimension | Serves it today | Missing | Genuinely missing, or only unassembled? |
|---|---|---|---|
| **Identity** (what it is) | Miner registry: contract + chain + symbol + name for 3 labelled assets; live Blockscout fallback resolves any real ERC-20 by address or symbol/name (name, symbol, decimals, type). Evaluator checks claim-state integrity. | No canonical classification beyond `OTHER`/`TOKENIZED_TREASURY` labels in fixtures; issuer identity is not a served fact anywhere; bare-symbol resolution is ambiguous (NVDA impostor). | **Unassembled** for labelled assets (classification lives in fixtures, not in a served object); **genuinely missing** for issuer identity as a routed fact — no intent serves it. |
| **Representation** (token facts) | `TOKEN_HOLDER_COUNT_GENERAL` (25 miners, active) and `TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL` (31 miners, active), served by our miner (registry snapshots + live fallback, 50/50 tests). | Holders live fallback is the in-flight fix #4 (not yet deployed); supply live fallback shipped 2026-12-02. Multi-chain representation of one asset (same object, two chains) is not modelled. | **Unassembled** — the two facts exist; the object that holds them together is the app's job (Task 3). |
| **Rights / obligations** | `ASSET_RESERVE_ATTESTATION_GENERAL` (25 miners, active) serves one reserve figure; `CONTRACT_OBLIGATION_AUDIT_GENERAL` (15 miners, active) extracts obligations from contract text; `SMART_CONTRACT_AUDIT_GENERAL` (21 miners) is registered-not-active with no response format — unusable in an on-chain job. Our miner fails closed on all three (no data bundled). | No intent serves redemption terms, backing claims, custodian identity, or transfer restrictions as structured facts. The rights dimension for NVDAON/NVDAX exists only in issuer documentation (off-chain). | **Genuinely missing** as routed intents. Closable for the submission only by **off-chain evidence**: issuer docs content-hashed into the object as SOURCED claims (Task 3). |
| **Evidence + time** | Miner: canonical hashing (JCS + Keccak-256, domain as JSON field), 20-field projection, sorted-Merkle evidence root, per-evidence snapshot ids (E7 fix). Evaluator: hash replay, lineage checks E1–E15, claim-state integrity. Every live fact carries `source` + `observed_at` + `live`/`snapshot` label. | No served version history (no intent asks "what was true at T"); no staleness enforcement in the object (policy exists only as §1.2 text, not code); live answers are not cached or versioned. | **Unassembled** for evidence/time on a single version (all pieces exist); **genuinely missing** for history across versions — deferred (see §7). |
| **Claims** | Evaluator enforces the nine states and the promotion rules (INFERRED never VERIFIED; VERIFIED/ATTESTED need ≥ 1 evidence ref). Miner produces typed claims with states. | Claims for rights/obligations are hand-authored in fixtures, not derived from a live source. | **Unassembled** — the machinery exists; the content for new assets (NVDAON) must be authored with evidence (Task 3). |
| **Equivalence** | Evaluator: the nine-dimension equivalence gate (issuer, claim, share class, rights, obligations, redemption, restrictions, backing, conversion); symbol/name alone is a fail. The app's `/resolve` accepts `compareWith` for a pair evaluation. | No intent asks "are A and B the same economic object?" — equivalence is only ever judged app-side, never routed or graded by the devnode. The NVDAX-vs-NVDAON-vs-impostor case is not yet in the evaluator's truth corpus. | **Genuinely missing** as a routed intent; **unassembled** as an app-side judgement (the gate exists, the corpus case does not — Task 4). |
| **History** | Object has `version`, `createdAt`, `updatedAt` fields; no version is overwritten in the miner (re-resolution is a new object). | No store of past versions, no diff, no "what changed" answer; no intent serves historical state. | **Genuinely missing.** Deferred to post-submission (see §7) — the submission carries the version fields + staleness policy, not a version store. |

**Bottom line of the map:** the only dimensions that are *genuinely missing* as routable protocol facts are rights/obligations as structured facts, issuer identity, equivalence as a graded question, and history. Everything else is unassembled — the pieces exist in the miner, evaluator, or app and need to be put into one object for one asset, with evidence, and shown.

---

## 3. The decision: do we need the new intent?

### 3.1 The decision rule

Apply this rule to each dimension in §2, in order:

1. **Can the dimension be served by an existing intent answer?** (holders, supply, sanctions, reserve figure, obligation text, document authenticity) → use it; no new intent for that dimension.
2. **Else, can it be served by app-side composition of existing-intent answers plus off-chain evidence** (issuer documentation content-hashed in, Blockscout reads, evaluator replay)? → compose it in the app; no new intent for that dimension.
3. **Else, the dimension requires the protocol itself to route and grade a question no existing intent can express.** Only then is a new intent needed — and the named gaps are exactly these:
   - **(a) A single routable question "resolve this asset as an Economic Object"** with scored roots (`object_root`, `evidence_root`, `object_status`) — no existing intent expresses it; only the app composes it.
   - **(b) Equivalence as a graded judgement between two representations** ("are A and B the same economic object?") — no intent asks it.
   - **(c) Historical/versioned answers** ("what was true at time T / what changed since version N?") — no intent serves history.

### 3.2 The decision for the Dec 3 submission

**No new intent is needed for the submission.** Applying the rule: every dimension in §2 closes via (1) or (2) for the submission's assets (USDC, NVDAON, NVDAX). The app can produce the complete Economic Object for each from existing intents + off-chain evidence, the evaluator can score it, and the demo can show it. Gaps (a)–(c) are real, but they are about making the object a first-class *protocol service* — something a third party's app could ask the engine for — not about producing the object in our submission.

**The new intent is needed only for the longer-term goal:** the object as a routable, gradable, payable Telegraph service that anyone can ask for through the engine, rather than something only our app composes. That is post-hackathon work.

### 3.3 Evidence needed to make the decision stick

- [ ] The gap map (§2) — written in this plan; each row cites a live intent or a named missing piece.
- [ ] One complete object per demo asset produced by the app (Task 3) — USDC (exists, 100/VERIFIED) and NVDAON (to build) — proving composition closes the gap in practice, not just in theory.
- [ ] The equivalence corpus case (Task 4) — NVDAX vs NVDAON vs impostor NVDA scored by the evaluator — proving the gate works on the hardest dimension without a new intent.
- [ ] The prefix-admin outcome (parallel track, Task 7) — whether the admin registers `ECONOMIC_OBJECT_RESOLUTION`. This does not gate the decision: if the prefix is granted, the proposal is submitted ($1 bond, refundable) as a post-hackathon protocol contribution; if not, the proposal stays a written design doc and nothing in the submission changes.

### 3.4 The prefix-admin ask (parallel background track, never blocks the submission)

The proposal is blocked only on the prefix: `getPrefixes()` (134 prefixes, verified live 2026-12-02) has no `ECONOMIC_OBJECT_RESOLUTION`, `ECONOMIC_OBJECT`, `OBJECT`, or `RWA`; the dry-run reverts `IntentCatalog: no registered prefix`. The ask is a community-channel message to the admin requesting the prefix `ECONOMIC_OBJECT_RESOLUTION` (judgment kind). Once it appears in `getPrefixes()`, submission is: mint $2 test USDC (wallet holds $0.90), approve 1,000,000, dry-run, send — $1 bond + gas. Record: `miner/INTENT-PROPOSAL-BLOCKED-2026-12-02.md`; GitHub head `d79629b3`. Jason owns the message (Task 7); the assistant drafts it.

---

## 4. Sequencing — protecting the live build

### Phase 0 — Activation settles (now → 12:00 WAT 2026-12-02). NOTHING else moves on the miner.

- Fix #4 (live fallback for `/token-holders`) is in flight. The activation watch polls the devnode every 15 min until 12:00 WAT.
- **Must NOT change until activation settles:** `miner/src/*`, `miner/telegraph.yaml`, the deployed code on the VPS, the YAML hash, the IPFS pin. No redeploy, no `updateMiner()`, no new transaction.
- **Decision point at 12:00 WAT (or earlier, if the watch reports ACTIVE):**
  - If ACTIVE: the miner is a live, routable data source. Proceed to Phase 1. Symbol disambiguation (Task 5) and NVDAON registry entries (Task 3) become safe to deploy as one post-activation update.
  - If a NEW rejection arrives: fix only what the rejection names, one `updateMiner()` cycle, watch resumes. The rest of the plan (app, evaluator, demo, docs) continues in parallel — a miner rejection does not stop them.
  - If still pending at 12:00 WAT: the watch stops per its own rule and reports; the submission proceeds on the local miner + app (the submission never depended on activation — see §7).

### Phase 1 — The Economic Object, in parallel (2026-12-02, after Phase 0 decision point for miner-touching work; immediately for everything else)

These move in parallel and none touches the live miner: app reframe (Task 2), NVDAON object authoring (Task 3, code + fixtures only until the Phase 0 decision point, then deploy), evaluator corpus case (Task 4), demo rewrite (Task 5, script only), submission reframe (Task 6, docs only), prefix-ask draft (Task 7).

### Phase 2 — Assemble + submit (2026-12-02 evening → 3 Dec 2026)

Demo video (Jason), bounties star (Jason), dashboard validation (Jason), final H2 submission (Jason, or assistant with his contact details and explicit authorisation). The submission package is the three repos + the Economic Objects + the demo; the miner's activation state is reported honestly, whatever it is at that point.

---

## 5. Tasks

### Task 1: Record the tokenized-stock finding (no code, no miner touch)

**Files:**
- Create: `miner/TOKENIZED-STOCK-FINDING-2026-12-02.md`
- Modify: none

**Interfaces:**
- Consumes: the verified live values below (checked 2026-12-02 by the parent agent — do not re-derive them from memory; re-verify with one curl each before writing).
- Produces: the finding note that Tasks 3–5 cite.

- [ ] **Step 1: Re-verify the four live values against the public miner**
  - `POST /token-supply {"token":"0xc845b2894dBddd03858fd2D643B4eF725fE0849d","chain":"ethereum"}` → expect `total_supply` 110303.610088, `token_symbol` NVDAX, `live: true`.
  - `POST /token-supply {"token":"0x2D1F7226Bd1F780AF6B9A49DCC0aE00E8Df4bDEE","chain":"ethereum"}` → expect `total_supply` 131301.421295, `token_symbol` NVDAON, `live: true`.
  - `POST /token-holders {"token":"0x2D1F7226Bd1F780AF6B9A49DCC0aE00E8Df4bDEE","chain":"ethereum"}` → expect `holders_count` 7651, `live: true`.
  - `POST /token-supply {"token":"NVDA"}` → record exactly what returns (on 2026-12-02 it returned the impostor `0x62Ec03C917FaCE0E6841AFdAfC166bF571E55E4F`, supply 21.861328, `live: true` — do not assert this; record what you observe).
  - Run: the four curls above against `https://64-177-224-185.sslip.io`. Expected: the first three match; the fourth is recorded verbatim, whatever it is.
- [ ] **Step 2: Write `miner/TOKENIZED-STOCK-FINDING-2026-12-02.md`** — the four values, the symbol-ambiguity hazard in one paragraph, and the sentence: "Symbol alone does not identify an asset; the Economic Object must resolve by contract address and record ambiguity, not silently take the first search match."
- [ ] **Step 3: Commit and push** to `etvjay/noema-telegraph-miner-evaluator` via the connector push-files procedure (manifest regenerated, `research/bounties` gitlink excluded, no secrets). Verify the head moved on GitHub.
- **Owner:** assistant. **Do not touch the miner.**

### Task 2: Reframe the app — the Economic Object as the primary output

The app today emits a decision memo (`src/memo.ts`: ALLOW/BLOCK/REVIEW, verdict-first). The object it resolves is the product; the memo becomes one optional consumer. This task does not remove the memo and does not change `memo.ts` verdict logic — it adds the object as the first-class output and reframes the docs.

**Files:**
- Create: `src/object.ts` (in `~/workspace/noema-telegraph-app/src/`)
- Modify: `~/workspace/noema-telegraph-app/src/cli.ts`, `~/workspace/noema-telegraph-app/README.md`
- Test: `~/workspace/noema-telegraph-app/tests/app.test.ts`

**Interfaces:**
- Consumes: `ScoredResolution` from `./resolution.js` (already produced by the app: `object`, `objectRoot`, `evidenceRoot`, `verification`, `score`, `decision`); the miner's `EconomicObject` type from the miner workspace.
- Produces: `emitEconomicObject(resolution: ScoredResolution) -> EconomicObject` — the full object plus `object_root`, `evidence_root`, `object_status`, `dimensions` (identity / representation / rights-obligations / evidence-time, each with its claims and states), `completeness` (per §1.2: `complete: boolean`, `missing: string[]`), and `generated_at`. And a CLI mode `object` (positional, like the existing modes) that writes `out/object-<ASSET>.json` (+ `.md` rendering) instead of, or alongside, the memo.

- [ ] **Step 1: Write the failing test** — `emitEconomicObject` on the existing USDC `ScoredResolution` returns an object whose `object_root` equals `0xfc470932072c5302836f6032dd76715355e2c75d2b1fa90b59a9366c858cbf78`, whose `dimensions` lists all four dimensions, and whose `completeness.missing` includes the redemption claim (SOURCED, not VERIFIED). Test name: `emits the Economic Object with all dimensions and honest incompleteness`.
- [ ] **Step 2: Run it to verify it fails** — Run: `cd ~/workspace/noema-telegraph-app && npm test`. Expected: FAIL, `emitEconomicObject` is not defined.
- [ ] **Step 3: Implement `emitEconomicObject` in `src/object.ts`** — assemble the object from the `ScoredResolution` (no re-hashing, no re-derivation: roots and status come from the miner/evaluator, reused, not re-implemented). `completeness` follows §1.2: a dimension is missing if it has no claims, a claim is missing if it has no state or no evidence ref. The memo is not called from this path.
- [ ] **Step 4: Wire the `object` mode in `src/cli.ts` and `package.json`** — follow the existing CLI shape: a positional mode (`dry-run` / `live` / `live-evidence` today) plus the existing `--contract` / `--chain` flags. Add mode `object` (resolve + score, then emit the object; no memo, no Telegraph checks, $0) and script `"object": "npm run build && node dist/noema-telegraph-app/src/cli.js object"` in `package.json`. `npm run object -- --contract 0x036CbD53842c5426634e7929541eC2318f3dCF7e --chain base-sepolia` writes `out/object-USDC.json` and `out/object-USDC.md`. The `.md` renders the four dimensions as sections with each claim, its state, its evidence ref, and its `observed_at` — a human-readable Economic Object, not a verdict.
- [ ] **Step 5: Run the tests and the CLI** — Run: `npm test` (expect 13/13: the 12 existing + the new one) and `npm run object -- --contract 0x036CbD53842c5426634e7929541eC2318f3dCF7e --chain base-sepolia` (expect `out/object-USDC.json` with `object_root` `0xfc470932…` and `completeness.complete === false` with the redemption claim listed as missing-VERIFIED, i.e. SOURCED-not-VERIFIED).
- [ ] **Step 6: Rewrite the app README's framing** — first screen: "The product is the Economic Object. The memo is one consumer of it." Keep every verified number and hash; change no test expectation.
- [ ] **Step 7: Commit and push** to `etvjay/noema-telegraph-app` via the connector push-files procedure. Verify the head moved.
- **Owner:** assistant. **Review-focus pin:** test in Step 1 covers failure mode 2 (stale snapshot labelled) — add an assertion that every representation fact in the emitted object carries `observed_at` and a `snapshot`/`live` label.

### Task 3: The NVDAON Economic Object (fixtures + evidence, then deploy after Phase 0)

Author the complete object for NVDAON (and NVDAX as its sibling) — the worked example from §1.3, built from evidence, not asserted.

**Files:**
- Modify: `miner/fixtures/assets.json`, `miner/src/miner.ts` (registry loading only if a new asset shape is needed — prefer fixture-only), `miner/tests/miner.test.mjs`
- Create: `miner/fixtures/evidence/nvdaon-*.json` (content-hashed issuer documentation excerpts — see Step 2), `~/workspace/noema-telegraph-app/out/object-NVDAON.json` (generated by Task 2's CLI)
- Test: `miner/tests/miner.test.mjs`, `~/workspace/noema-telegraph-app/tests/app.test.ts`

**Interfaces:**
- Consumes: `emitEconomicObject` (Task 2); the miner's registry format in `fixtures/assets.json` (USDC/OUSG/USDY as the pattern); live Blockscout values for NVDAON/NVDAX (Task 1).
- Produces: labelled registry entries for NVDAON and NVDAX (contract, chain, symbol, name, classification `TOKENIZED_EQUITY`, representation facts with sources), and an `out/object-NVDAON.json` with status `PARTIALLY_RESOLVED`.

- [ ] **Step 1: Write the failing test** — `resolve({contract: "0x2D1F7226Bd1F780AF6B9A49DCC0aE00E8Df4bDEE", chain: "ethereum"})` returns an object whose classification is `TOKENIZED_EQUITY`, whose representation facts include holders 7651 and supply 131301.421295 (within the tolerance the test pins — record the live values at authoring time and mark them `live`, not snapshot), and whose rights claims carry state SOURCED with an evidence ref. Test name: `resolves NVDAON as a tokenized equity with sourced rights`.
- [ ] **Step 2: Gather the rights evidence (off-chain, honestly labelled)** — from Ondo's public documentation for its tokenized stocks (redemption 1:1 on an NVDA share, custodian, eligible holders): save short excerpts as `miner/fixtures/evidence/nvdaon-*.json` with their source URLs and retrieval dates; each excerpt is content-hashed into the object as a SOURCED claim. If Ondo's terms cannot be retrieved from a public page, the rights claims stay `UNKNOWN` with the reason recorded — never write terms from memory.
- [ ] **Step 3: Add NVDAON and NVDAX to `fixtures/assets.json`** — same shape as OUSG/USDY; representation facts from the live values in Task 1, labelled `live` with `observed_at` = authoring time; rights claims per Step 2 (SOURCED or UNKNOWN, never VERIFIED).
- [ ] **Step 4: Run the miner tests** — Run: `cd miner && npm test`. Expected: 50/50 + the new NVDAON tests pass (update the count in this step to what the suite reports; do not assert a count you have not run).
- [ ] **Step 5: Generate the object with the app** — Run: `npm run object -- --contract 0x2D1F7226Bd1F780AF6B9A49DCC0aE00E8Df4bDEE --chain ethereum` in the app workspace. Expected: `out/object-NVDAON.json` with status `PARTIALLY_RESOLVED`, all four dimensions present, `completeness.missing` listing only the rights claims that are SOURCED-not-VERIFIED.
- [ ] **Step 6: Deploy — ONLY after the Phase 0 decision point** — rebuild the miner, ship to `/opt/noema-miner` (preserve ownership: extract then `chown -R noema:noema /opt/noema-miner` — the 2026-12-02 redeploy broke the service user with a CHDIR restart loop until this was done), restart, verify over the public URL (health 200, NVDAON holders 7651 live, NVDAON supply live, USDC holders 986,496 unchanged). If the YAML changed, recompute its SHA, re-pin to IPFS, and `updateMiner(6319, …)` (dry-run first, gas only, no new bond) — if the YAML did not change, record that explicitly and do not re-pin.
- [ ] **Step 7: Commit and push** both repos via the connector push-files procedure. Verify both heads moved.
- **Owner:** assistant (Steps 1–5 immediately; Step 6 only after Phase 0). **Review-focus pins:** Step 1 covers failure mode 1 (wrong-asset resolution — add an assertion that resolving bare `"NVDA"` does NOT return the NVDAON object); Step 2 covers failure mode 3 (rights overstated — assert every rights claim state is SOURCED or UNKNOWN, never VERIFIED, without an attestation ref).

### Task 4: Evaluator corpus — the tokenized-stock equivalence case

**Files:**
- Modify: `evaluator/corpus/pairs.jsonl` (or the corpus file the evaluator's self-score reads — follow the existing pattern), `evaluator/EVALUATION-MATERIAL.md` (note the new case family)
- Test: `evaluator` self-score (currently 14/14)

**Interfaces:**
- Consumes: the nine-dimension equivalence gate in `evaluator/src/checks.ts` (existing); the NVDA values from Task 1.
- Produces: one corpus case — NVDAX vs NVDAON vs impostor NVDA — scored by the existing scorer, plus a corpus entry for "same symbol, different asset" as a false-equivalence fail.

- [ ] **Step 1: Add the corpus case** — a pair evaluation: NVDAON vs NVDAX must NOT score as equivalent (different issuer/custodian/redemption), and bare-`"NVDA"`-impostor vs NVDAON must NOT score as equivalent (symbol alone is a fail). Write the case in the corpus format the scorer already reads; the expected verdict is `FAILED` (not equivalent) for both pairs, with the gate citing the differing dimensions.
- [ ] **Step 2: Run the evaluator self-score** — Run: the evaluator's self-score command (as documented in `evaluator/README.md`). Expected: the new case scores as expected and the previous 14/14 stay green (15/15 or the count the suite reports).
- [ ] **Step 3: Commit and push** to `etvjay/noema-telegraph-miner-evaluator` via the connector push-files procedure.
- **Owner:** assistant. **No miner touch; can run in parallel with Phase 0.**

### Task 5: Symbol disambiguation (AFTER activation — never before)

The bare-symbol hazard from Task 1: the live fallback takes the first search match for a symbol. Fix it once the miner is active (or once the watch has ended with a terminal outcome), as its own tested change with its own `updateMiner()` cycle.

**Files:**
- Modify: `miner/src/live.ts`, `miner/tests/live.test.mjs`, `miner/telegraph.yaml` (descriptions only, if the behaviour description changes)
- Test: `miner/tests/live.test.mjs`

**Interfaces:**
- Consumes: `resolveLiveToken` (or the live-lookup function name Task 3's implementer used — read `miner/src/live.ts` first; do not invent a name) in `miner/src/live.ts`.
- Produces: `resolveLiveToken` returning `{ ambiguous: true, candidates: [...] }` (or the equivalent the implementer defines) when a symbol search returns more than one plausible ERC-20, and the `/token-holders` and `/token-supply` handlers returning 404 `INSUFFICIENT_EVIDENCE` with reason `ambiguous_symbol` instead of answering from the first match. Exact-symbol matches against the labelled registry still answer directly; contract addresses always answer directly.

- [ ] **Step 1: Write the failing test** — a stub fetch returning two ERC-20s for `"NVDA"` (the impostor and NVDAON) makes the handler return 404 `ambiguous_symbol` and never the impostor's numbers. Test name: `ambiguous symbol returns INSUFFICIENT_EVIDENCE instead of the first match`.
- [ ] **Step 2: Run it to verify it fails** — Run: `cd miner && npm test`. Expected: FAIL (the handler answers with the first match today).
- [ ] **Step 3: Implement the disambiguation in `miner/src/live.ts`** — rank candidates: exact symbol match on a labelled-registry asset first; otherwise, if the search returns multiple ERC-20s with different addresses, return ambiguous. Single-candidate and address lookups are unchanged.
- [ ] **Step 4: Run the tests** — Run: `npm test`. Expected: all pass (50/50 + new tests).
- [ ] **Step 5: Deploy + re-submit — only after the Phase 0 decision point, as its own cycle** — rebuild, ship (preserve ownership, Task 3 Step 6), verify publicly (health 200; NVDAON by address still answers; bare `"NVDA"` now 404s `ambiguous_symbol`; USDC unchanged). If the YAML changed, recompute SHA, re-pin, `updateMiner(6319, …)` (dry-run first, gas only).
- [ ] **Step 6: Commit and push** via the connector push-files procedure.
- **Owner:** assistant. **Blocked until Phase 0 ends.** **Review-focus pin:** Step 1 is failure mode 1, pinned.

### Task 6: Demo rewrite — the Economic Object, shown (script only, no recording)

**Files:**
- Modify: `~/workspace/noema-telegraph-app/DEMO.md`, `~/workspace/noema-telegraph-app/SUBMISSION.md` (framing + "What is still missing" only)

**Interfaces:**
- Consumes: `out/object-USDC.json` and `out/object-NVDAON.json` (Tasks 2–3); the E7 story (existing); the live-evidence memo (existing, `0x09b58d1c…`).
- Produces: a 2–5 min demo script whose spine is the object, not the verdict.

- [ ] **Step 1: Rewrite `DEMO.md`** — new spine: (0:00) "Noema produces the information surrounding an asset — here is one, complete, for a tokenized stock." Show `out/object-NVDAON.json`: identity, representation, rights (SOURCED), evidence + time. (1:30) The impostor: bare `"NVDA"` resolves to the wrong token — show the object refusing it (ambiguity) and the equivalence gate failing NVDAX-vs-NVDAON. (2:30) The E7 story, unchanged, as proof the wiring is honest. (3:30) The memo appears last, for 30 seconds, labelled as one consumer of the object — "a mandate is one way to use this; the object is the product." No paid ask is run on camera.
- [ ] **Step 2: Reframe `SUBMISSION.md`** — "One line" and "Short public summary" rewritten to the Economic Object; the mandate language demoted to a consumer note. Keep every verified number, hash, and receipt; change no test expectation. The pre-submission checklist gains one box: "Economic Objects emitted for USDC and NVDAON (`out/object-*.json`)".
- [ ] **Step 3: Commit and push** the app repo via the connector push-files procedure.
- **Owner:** assistant (script + docs). **Recording is Jason's (Task 8).**

### Task 7: The new-intent decision, closed + the prefix ask drafted

**Files:**
- Modify: `miner/NEW-INTENT-PROPOSAL.md` (add a §5: decision record — not needed for the submission, needed for the object as a protocol service; the proposal stays PROPOSAL ONLY)
- Create: `miner/PREFIX-ASK-DRAFT.md`

**Interfaces:**
- Consumes: the decision rule (§3.1) and its evidence (Tasks 2–4 outputs).
- Produces: a one-page decision record, and a copy-pasteable community-channel message.

- [ ] **Step 1: Write the decision record into `NEW-INTENT-PROPOSAL.md` §5** — the rule from §3.1, the evidence (gap map + the two emitted objects + the corpus case), the verdict ("not needed for the Dec 3 submission; needed only for the object as a routable protocol service"), and the condition that would reopen it (a third party needing to ask the engine for an object).
- [ ] **Step 2: Draft `miner/PREFIX-ASK-DRAFT.md`** — a short message for Jason to post in the community channel: who we are (Noema miner, registration 6319), what we propose (`ECONOMIC_OBJECT_RESOLUTION_GENERAL`, judgment kind, one paragraph on what it is), the ask (register the prefix `ECONOMIC_OBJECT_RESOLUTION`), and the proof it is blocked (dry-run reverts `IntentCatalog: no registered prefix`; 134 prefixes, none fitting). No transaction, no key, nothing to sign.
- [ ] **Step 3: Commit and push** via the connector push-files procedure.
- **Owner:** assistant drafts; **Jason owns posting it** (Task 8). **Review-focus pin:** the decision record restates PROPOSAL ONLY and the blocker next to the proposal (failure mode 5).

### Task 8: Submission (Jason-owned steps, in order)

These are Jason's actions; the assistant's job is to have each one's material ready and to check the result.

1. **Dashboard validation + sandbox test** — Jason, signed in at `anjoman.ai/dashboard/earn`: paste the final YAML, run validation + sandbox test. This is the only place that confirms YAML id 91007 / slug freeness and per-endpoint sandbox results. Assistant checks the outcome Jason reports and records it in `miner/REGISTERED-2026-12-02.md`. (If the dashboard reports id/slug taken, the fix is `updateMiner`, not a new registration.)
2. **Bounties star** — Jason, one click: star `github.com/telegraphprotocol/bounties` as `etvjay`, confirm the username. (Connector cannot star.)
3. **Demo video** — Jason records the 2–5 min video from the rewritten `DEMO.md` (Task 6), or approves a screen-capture run. Paste the link into `SUBMISSION.md` "Demo".
4. **Evaluator material** — Jason, signed in at `anjoman.ai/dashboard/eval`, family `TOKEN_HOLDER_COUNT`: upload the pack in `evaluator/EVALUATION-MATERIAL.md`. (No bond for material; ≥5 distinct contributors needed before a round runs — recruiting 4 more is partly outside our control, and is recorded as such.)
5. **Final H2 submission** — Jason submits (or explicitly authorises the assistant to submit with his contact details) via the official Season II submission form: repo links, demo link, how-to-run, evidence, summaries. Confirm the portal's actual close time first — Dec 3 per Jason, official page said Dec 1 at last check.
6. **Prefix ask** — Jason posts the draft from Task 7 in the community channel. (Background track; does not block the submission.)

**Owner:** Jason (assistant prepares, verifies, records).

---

## 6. What is needed from Jason, in order

| # | What | When | Why it blocks |
|---|---|---|---|
| 1 | Nothing — activation watch runs itself | Until 12:00 WAT 2026-12-02 | — |
| 2 | Dashboard validation + sandbox test (Task 8.1) | 2026-12-02, after activation settles | Only place confirming YAML id/slug freeness |
| 3 | Star `telegraphprotocol/bounties` as etvjay (Task 8.2) | 2026-12-02 | Submission rule; one click |
| 4 | Record the demo video from the rewritten script (Task 8.3) | 2026-12-02 evening | Submission requires a 2–5 min demo |
| 5 | Upload evaluator material at `anjoman.ai/dashboard/eval` (Task 8.4) | 2026-12-02 | Dashboard-only; no CLI path exists |
| 6 | Post the prefix ask (Task 7/8.6) | Any time; background | Unblocks the future intent proposal, not the submission |
| 7 | Submit via the H2 form, or authorise submission with contact details (Task 8.5) | Before the portal closes (Dec 3 per Jason) | The entry itself |

Nothing else needs Jason. Everything else in this plan is assistant work.

---

## 7. Risks and honest limits

**What this plan cannot deliver by Dec 3:**

- **A live, active miner is not guaranteed.** Activation depends on the devnode's grading, which has already rejected three times for three different reasons. The plan protects the submission from that: the submission is the Economic Object (app + evaluator + local/registered miner), and the miner's activation state is reported honestly whatever it is. A fourth rejection does not cancel the submission; it adds one more fix cycle.
- **Rights/obligations will be SOURCED, not VERIFIED, for NVDAON/NVDAX.** No attestation is bundled and no intent serves redemption terms as a structured fact. The objects will say so (PARTIALLY_RESOLVED), which is the honest outcome — not a failure to fix by Dec 3.
- **No version history.** The object carries `version`/`createdAt`/`updatedAt` and a staleness policy, but there is no version store and no "what changed" answer. That is a genuinely missing dimension, deferred.
- **No equities beyond tokenized ERC-20s.** NVDA itself (the share) is not answerable; only its on-chain representations are. Off-chain identifiers (ISIN/CUSIP) are accepted as identifiers in the proposal but served by nothing.
- **The evaluator material round may not run.** It needs ≥5 distinct contributors; recruiting 4 more is partly outside our control. The material itself is ready; the round is not promised.
- **The new intent will not exist by Dec 3.** It is blocked on the prefix admin, and even if granted it would sit at lifecycle `registered` with no adapter until someone builds one. The plan does not depend on it.

**What this plan deliberately defers:**

- Symbol disambiguation (Task 5) — after activation, as its own tested cycle. Shipping it mid-grading would risk the activation the plan is protecting.
- Full history/version store — post-submission.
- Multi-chain representation of one asset (same object, two chains) — not modelled; each chain's representation is a separate object until the equivalence gate relates them.
- LoRA adapter training — deferred by Jason's earlier decision (evaluator enters as scorer + material); nothing in this plan reopens it.
- Any new paid Anjoman asks — none are planned; the $0.04 already spent is the evidence base.

**Biggest remaining risk:** the demo video and the H2 submission both need Jason's time on 2026-12-02 evening, and the portal's actual close time is still unconfirmed (Dec 3 per Jason vs Dec 1 on the official page). Mitigation: the submittable package (repos, objects, docs, demo script) is ready before Jason's steps, so his steps are short and ordered in §6.

---

## Self-review (run against the spec before execution)

1. **Spec coverage:** every dimension in §1 has a task that implements it — identity/representation via Tasks 1–3, rights/obligations via Task 3 Step 2, evidence+time via Tasks 2–3, claims via the evaluator (existing) + Task 3, equivalence via Task 4, history via the §1.2 policy (code: version fields already exist; a store is deferred and named in §7). The mandate is correctly absent as a deliverable — it appears only as a consumer note in Tasks 2 and 6.
2. **Step scan:** each step names one action with a checkable result (a test, a command with expected output, a file, a commit). No step says "handle edge cases" without naming them.
3. **Type consistency:** `emitEconomicObject` (Task 2) is the single new function name; `resolveLiveToken` is explicitly flagged as "read the file first, do not invent a name" (Task 5). The object fields (`object_root`, `evidence_root`, `object_status`, `dimensions`, `completeness`) are defined once in Task 2 and reused by Tasks 3 and 6.
4. **Review Focus:** all five failure modes have a pinning test named in their owning task (mode 1 → Task 5 Step 1 and Task 3 Step 1; mode 2 → Task 2 Step 1; mode 3 → Task 3 Step 2; mode 4 → §1.2 policy, no code yet — named as a limit in §7, not hidden; mode 5 → Task 7 Step 1).
5. **Proportion:** the plan is longer than the code it describes in Tasks 2–3 because the gap map and decision rule are the deliverable Jason asked for — the analysis is the point, and the tasks are the execution of it. Code bodies are not transcribed; signatures, test names, and assertions are.
