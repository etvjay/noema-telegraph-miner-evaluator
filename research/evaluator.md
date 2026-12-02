# Telegraph Evaluator — Ground Truth Research

Researched **2026-12-01** (all reads free, no payment, no registration, no on-chain action).
Research dir: `~/workspace/noema-telegraph-miner-evaluator/research/`

## Sources (all read this session)

| Source | What was taken from it |
|---|---|
| `https://guide.telegraphprotocol.com/guide/evaluator` ("Build an Evaluator", 3 steps) | Step titles/descriptions (extracted verbatim from the page's RSC payload; the page is a JS app and the steps are not in the static HTML) |
| `https://docs.telegraphprotocol.com/` ("What is Telegraph") | Protocol overview: 40% miner / 40% evaluator / 20% validator USDC split; validators grade with built-in checker (deterministic) or evaluator adapter on the shared Foundation Model (judgment/hybrid) |
| `https://anjoman.ai/docs/scoring/build-a-scoring-module` | **Authoritative evaluator mechanics** (registration, Stage 1/2, runnable endpoint, rejection reasons) |
| `https://anjoman.ai/docs/scoring/train-a-scoring-adapter` | Training kit, pinned foundation, export/validate/serve commands |
| `https://github.com/telegraphprotocol/bounties` (already present in `research/bounties/`, shared with the miner researcher — **not** re-cloned; HEAD `d0789fe` "Comparator modules are no longer accepted; deterministic intents take no adapter (#229)") | `docs/GLOSSARY.md`, `docs/INTENTS.md`, `docs/EVALUATION_NEEDS.md`, `CONTRIBUTING.md` § evaluation, `catalog/intents.json` (144 intents) |
| `GET https://devnode.telegraphprotocol.com/engine/v1/intents/{intent}` (×3) | Per-intent class, evaluation kind, adapter registration, lifecycle, schemas — raw JSON saved as `intent_{INTENT}.json` |
| `GET https://devnode.telegraphprotocol.com/api/wasm?resolve={intent}` and `?intent={family}` (×3) | Current canonical evaluator (champion), registration history — raw JSON saved as `wasm_{FAMILY}.json` |
| `GET https://devnode.telegraphprotocol.com/engine/validator/v1/wasm/{312,369,448}` | Registration status, EvalScore, EvalDetails |

## 1. The guide's evaluator path — 3 steps (verbatim)

From `guide.telegraphprotocol.com/guide/evaluator`:

1. **`what-is-an-evaluator` — "See what an Evaluator does"** (skippable) — "An Evaluator is the method that scores Miner performance for an Intent. Read the docs so you know how Canonical Evaluators are chosen and replaced." CTA: "Open the docs" → `https://docs.telegraphprotocol.com`
2. **`build-evaluator` — "Build your Evaluator"** — "Write your evaluation method as a WASM module so every Validator computes the same score deterministically." CTA: "Build an Evaluator" → `https://integrate.telegraphprotocol.com/wasm`
3. **`challenge-canonical` — "Challenge the Canonical Evaluator"** — "Submit your Evaluator for an Intent. If it measures performance better than the current standard, it can replace it. Eligible Canonical Evaluators participate in the protocol's Evaluator reward mechanism." CTA: same `integrate.telegraphprotocol.com/wasm` link.

> **⚠️ The guide is stale on step 2.** It still says "write your evaluation method as a WASM module". The current Anjoman scoring docs and the bounties repo (HEAD `d0789fe`) both state comparator WASM modules are **no longer accepted** (see §2). Do not build a comparator.

## 2. Evaluator classes — how scoring actually works

| Intent class | How it is scored | What you build |
|---|---|---|
| **Deterministic** | Node's **built-in checker**: compares the value read from a miner's answer with the epoch's reference value (median of up to 3 truth sources from the evaluation pool), using the intent's comparison rule and tolerance | **Nothing.** No adapter, no module. Contribute truth sources instead. |
| **Judgment** | **Evaluator adapter**: a reward model (LoRA safetensors delta on the shared Foundation Model) judges each answer on its own merits. No reference answer needed | An Evaluator adapter (safetensors LoRA package) |
| **Hybrid** | Built-in checker scores the checkable part, adapter judges the rest, node combines the two | An Evaluator adapter, hybrid class |

Key mechanics (Anjoman scoring docs, verbatim substance):

- **An adapter brings no code at all.** Its deltas are fed to the node's own Foundation Model engine, which runs in a lightweight WASM sandbox built into the node. No network, no filesystem, no env vars, no persistent state; same input must always give the same output. "Your code never runs on the node, so nobody has to trust it."
- **Foundation Model (pinned, shared by all validators):** MiniCheck-DeBERTa-v3-Large (`lytang/MiniCheck-DeBERTa-v3-Large`, rev `2f2d01a54fa022a7ffadb76260e1ea8bc88c82bb`), two-class head, loaded once per validator. Foundation hash (sha256): `675c4647469e021e184631ad5bf2b68ca518fcdc192100eee439a420a757300c`. Engine WASM hash: `7927d9c857e575ac21b3f2a7b6d5b2fa0d1af8f2c8dd68ef75078ff56ef9a5e8`.
- **Adapter package:** safetensors delta holding LoRA deltas + reward head, ~3.16 MB at rank 8 (deployed rank-8 package quoted as 6.8 MB in the registration doc; the two figures differ by what is counted — delta vs. packaged file). Registration hash is the package's **keccak256** (not NIST SHA3-256).
- **Retired formats (all rejected on sight):** comparator modules (`.wasm` exporting `imw_score_deterministic`) — "Comparator modules are no longer accepted. Deterministic intents are scored by the node's built-in checker and take no adapter."; `rank_answer` MiniLM modules; full-model float `.wasm` (~600 MB, `legacy_full_model`); Q32.32 wide adapters (`imwq_*` / `.imwq`).
- **One live adapter at a time per intent/family = the canonical adapter.** A judgment/hybrid intent with no adapter of its own can use its family's. An intent nothing serves is not scored; its miners keep their previous ranking.
- **Adapters register on the family (parent prefix, e.g. `SMART_CONTRACT_AUDIT`), never on a single intent.** Longest prefix wins; the `_` is part of the rule (`WEATHERX` is not a child of `WEATHER`); same class only. A child registration under a live family module is rejected.
- **Economics:** evaluators earn 40% of what agents pay (miners 40%, validators 20%, per docs front page). Registration costs a **$5 bond in test USDC** (+ gas), returned in full on deregistration, never slashed. Withdraw after 2 days via `withdrawMinerBond()`.

### Node checks on an adapter package (Stage 1, structural)

| Requirement | Detail |
|---|---|
| Format | safetensors, `__metadata__` declares `abi` = `lora-v2`, `format_version` = `2` |
| Foundation/tokenizer | `foundation_hash` = sha256 of validator's Foundation Model; `tokenizer_hash` = pinned MiniCheck tokenizer |
| Class | `judgment` or `hybrid`, matching the intent; deterministic refused |
| LoRA | `rank` 1–16, `target_modules` among `attn.query/key/value/out` (rejection table also names `Wqkv`/`Wo`/`Wi` — kit uses PEFT naming), positive `alpha` |
| Tensors | Exactly the LoRA A/B tensors of every layer + reward head, `F32`, exact shapes for the Foundation Model, tiling data with nothing left over, every value finite |
| Tokens | `max_tokens` 1–512 |
| Size | At most **64 MiB** by default (node setting), downloaded within **120 s**. Header parsed from first 1 MiB; a full-model `.wasm` is recognised there and its download stopped at once |

Optional self-reported `training` metadata (JSON string): `family` (required), `children` (≥1, each `intent`, `pairs`, `accuracy`, `spearman`, `held_out`, optional `dataset_version`). Node checks shape only, never uses the numbers; hidden evaluation is the real test.

### The runnable endpoint (required — registration reverts without it)

`registerWasm` takes `wasmRunnableUrl`; empty → revert `IntentRegistryFacet: empty runnable URL`. The endpoint must run **the same package on the same Foundation Model file and engine module the validators run** — the node re-scores the same texts itself and rejects any score differing by a single bit (`remote score mismatch`). Use the MiniCheck kit's `cmd/adapterexec` with the 512-token release; native ONNX Runtime or a full-model `.wasm` does not pass.

- Request: one `POST`, JSON `{"batch": [{"tokens": [<int64>, ...]}, ...]}` (≤100 questions/batch, body ≥1 MiB accepted), plus `foundation_hash`, `adapter_hash` (keccak256, lowercase hex, no `0x`), `tokenizer_hash`, `input_root`.
- Reply: `200` with `{"results": [{"score": <u32>}, ...]}`, exactly one result per question, same order. `score` is the **f32 bit pattern of the reward logit as an unsigned 32-bit integer** (e.g. `3204838382` for `0xbf05f3ee`), never a decimal. NaN/inf refused. Reply >64 KiB, wrong result count, or out-of-range score = failed attempt. Reply must echo `foundation_hash`, `adapter_hash`, `tokenizer_hash` actually used (missing echo → rejection after download; differing echo → `identity echo mismatch` at once).
- Pre-download check: up to 30 questions (15 public pairs, two texts each) in one batch; **≥70% of pairs must come out in the right order**. Whole check ≤30 min (on laptop CPU one 512-token text ≈13–14 s on the Foundation Model; 30 texts ≈7 min). `4xx` or `200` without `results` = instant reject (`its runnable URL did not accept the batch request`); `408`/`429`/`5xx` retried at next epoch rollover or within the hour; after 3 failed attempts → `remote executor unreachable`. If the intent has no public evaluation material, registration stays `pending` (`awaiting_compatible_material`).
- Keep the endpoint behind a public HTTPS reverse proxy (node follows no redirects, refuses blocked internal addresses) until registration leaves `pending`.

## 3. Replacement / challenge process (Stage 2: competition on the hidden pool)

A new adapter replaces the current one **only by beating it**. Passing a threshold is not enough.

- Test material: the intent's evaluation pool — questions, each with a better and a worse answer, contributed by the public. **Half the pool is hidden** from everyone outside the validators. An adapter **wins** a pair when it scores the better answer strictly above the worse one; win rate = wins ÷ scored pairs.
- **One round, one sample:** every pending candidate + the current module are scored on exactly the same sample (**30 pairs per round**). Sample seed comes from an epoch confirmed after the last candidate registered, so nobody can know it when registering. The current module's score is computed once and reused.
- **Rules (protocol parameters, identical on every validator):**

  | Situation | What it takes to win |
  |---|---|
  | Intent has a current module | Best candidate must reach the current module's win rate **+ 2 points**, **and ≥70% overall**, **and** (for a family) **≥60% on each child with ≥10 scored pairs**. If the best fails, the next best is tried. If none qualifies, the current module stays |
  | Intent has no module yet | Best candidate reaching 70% (and the per-child floor) becomes the first canonical module |
  | Every round | At least 10 pairs must be scored, or the round waits for more material |
  | Ties | Higher win rate first, then more scored pairs, then lower registration ID |

- **Outcomes:** winner becomes the intent's module; previous one marked `superseded`. All other candidates `rejected`, with a reason naming both win rates and the margin, or the floor missed. A package that fails to load or errors while scoring is `rejected` too.
- **Waiting for material:** nothing is promoted or rejected, candidates stay `pending`, no time limit, when: no frozen evaluation-pool snapshot for the round yet; fewer than 5 different contributors have material in it; sample has <10 usable pairs; no epoch confirmed since the last registration; or the node does not classify the intent as judgment/hybrid. Retried when new material is frozen and after every epoch rollover (pool frozen once per epoch).
- **Recorded numbers on a registration:** `decision` (`won` / `first_canonical` / `lost` / `invalid` / `awaiting_material`), `reason`, `candidate_win_rate` / `candidate_pairs`, per-child rates/pairs, incumbent id/win rate/pairs, `replacement_margin` = `0.02`, `min_win_rate` = `0.7`, `child_min_win_rate` = `0.6`, `rank` / `round_candidates`, `corpus_version` / `sample_root`, `seed`. Example: a challenger at `0.765` vs incumbent `0.75` on the same 200 pairs **loses** (better, but not by the 2-point margin).
- **Statuses:** `pending` → `active` (won, live module) / `rejected` (failed a check or lost; reason recorded) / `superseded` (replaced, or taken out by a validator/foundation upgrade, `foundation_updated: …`) / `deregistered` (author only, `deregisterEntity(registrationId, 2)`; the network restores the previous module if it keeps one, else falls back to the family module or leaves the intent unscored). `GET /api/wasm` adds a `stage`: `registered_eligible` / `awaiting_compatible_material` / `canonical` / `replaced` / `rejected` / `deactivated`. Re-registration after rejection = a new transaction (rejection is final for that registration).
- **Timing:** node reads the chain at Sepolia's `safe` block, so a registration appears ~10–15 min after the transaction. Adapters wait for an epoch to be confirmed after registering (epochs are 3 h on testnet); plan **up to ~3.5 h from transaction to `active`**.
- **Duplicate rule:** registering the same binary again from the same address is refused (`duplicate wasm hash`); a different author may register the same public binary; after deregistration the same binary can be registered again (fresh registration ID).

### Registration (on-chain — the only paid step; NOT done in this research)

Diamond `0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b`, Sepolia RPC `https://ethereum-sepolia-rpc.publicnode.com`, test USDC `0xcc194e1a843B658526D0D5C431f670028582Ae17`:

```
registerWasm(bytes32 wasmHash, string wasmUrl, string intent, address feeAddress, string wasmRunnableUrl)
```

- `wasmHash`: keccak256 of the exact hosted bytes (`cast keccak < file` — for a 6.8 MB adapter the `xxd` one-liner does not work; the kit's `adapterbuild lora` prints it). Hash the bytes actually served (upload, curl back down, hash that). Host must not re-encode the file.
- `wasmUrl`: public `https://` or `ipfs://` URL, within the size limit.
- `intent`: the **family prefix** (must be a registered prefix or the call reverts `not a registered prefix`; read prefixes via `getPrefixes()`).
- `feeAddress`: USDC payout address, non-zero (separate from the registering hot key on purpose).
- `wasmRunnableUrl`: non-empty, real runnable endpoint (see §2).
- $5 test-USDC bond: approve the Diamond first (`cast send $USDC approve … 5000000`), dry-run with `cast call` (free, returns the would-be registrationId or the revert reason).
- `registerWasmFor(...)` (EIP-712 meta-tx) lets anyone relay the registration for an author who holds no gas; `deregisterEntityFor(author, registrationId, 2, deadline, signature)` is the relayed deregistration. Domain: name `Telegraph`, version `1`, chainId `11155111`, verifyingContract = the Diamond (not a facet).
- Easier path: build the `.safetensors`, host it publicly (IPFS or any file host), submit at `anjoman.ai/dashboard/eval` — but the form asks for file link, intent and payout address, **not** a runnable URL, so the docs warn to register directly instead.
- Status checks (all free, unauthenticated GETs): `GET /engine/validator/v1/wasm/{registrationId}`; `GET /engine/validator/v1/addresses/{address}/wasm`; `GET /api/wasm?intent={PREFIX}` (lists every module for a prefix incl. `champion`, snake_case keys, `stage`, parsed `eval`); `GET /api/wasm/{registrationId}`; `GET /api/wasm?resolve={INTENT}` (`served_by`, `inherited`, `scorer`, `routed`, `generic_fallback`).

### Training path (kit)

Repo: `https://github.com/telegraphprotocol/telegraph-wasm-baseline.git`. Prerequisites: Linux x86_64, Python 3.10+, **Go 1.25.7+**, C compiler, Git; GPU recommended for training; export/WASM scoring can run on CPU; enough RAM for the 435M-parameter foundation. The shared runtime uses CGO and pinned **Wasmtime v51** via its Go module — a separately installed Wasmtime CLI is **not** required.

1. `pairs.jsonl` — one `{"prompt", "chosen", "rejected"}` per line; representative examples for the target family, held-out data separated. Trainer checks dataset quality, then held-out ordering accuracy.
2. Train: `python -m float_runtime.train_adapter --intent CODE_REVIEW --data pairs.jsonl --out runs/CODE_REVIEW` — base pinned to MiniCheck-DeBERTa-v3-Large; defaults query/value LoRA rank 8, alpha 16, two-class `classifier`; pairwise reward = `logit[1] - logit[0]`; input 1–512 tokens; rank 1–16.
3. Export: `python tools/minicheck/export_adapter.py --peft runs/CODE_REVIEW/adapter --manifest foundation/foundation.json --class judgment --intent CODE_REVIEW --max-tokens 512 --out runs/CODE_REVIEW/CODE_REVIEW.safetensors` (refuses DoRA, rsLoRA, unsupported weights; never merges base weights).
4. Validate + smoke-score: `./adapterbuild lora --intent … --package … --foundation foundation/foundation.json --score --engine foundation/foundation_engine.wasm --engine-hash 7927d9c8…` — scores twice, requires identical bits; prints Keccak-256, SHA-256, validation manifest.
5. Serve: `./adapterexec --package … --listen 127.0.0.1:8080` with `FOUNDATION_MODEL_PATH`, `FOUNDATION_MODEL_HASH=675c4647…`, `FOUNDATION_MODEL_VERSION=minicheck-deberta-v3-large`, `FOUNDATION_ENGINE_WASM_PATH`, `FOUNDATION_ENGINE_WASM_HASH` set; `POST /runnable`, returns one `score` per item as raw F32 bits.
6. Host the immutable `.safetensors` at HTTPS/IPFS and register.

## 4. Per-intent findings (2026-12-01, devnode)

**All three intents are class `judgment`. None is deterministic or hybrid.** That means none of them can be scored by a comparator/WASM checker even in principle — the only route to replacing their canonical evaluator is a LoRA adapter on the family, plus evaluation material (question pairs) via Anjoman.

### SMART_CONTRACT_AUDIT_GENERAL

Verbatim fields from `GET /engine/v1/intents/SMART_CONTRACT_AUDIT_GENERAL` (`intent_SMART_CONTRACT_AUDIT_GENERAL.json`):

```json
{
  "intent_id": "SMART_CONTRACT_AUDIT_GENERAL",
  "intent_name": "SMART_CONTRACT_AUDIT_GENERAL",
  "family": "SMART_CONTRACT_AUDIT",
  "class": "judgment",
  "evaluation": {
    "kind": "judgment",
    "via": "adapter",
    "adapter": {
      "registration_id": 312,
      "hash": "7a6eb73d241b814386e77762741ad69d315b649393f5ba7cac60037f4bb20853",
      "author": "0xcd0a2370f2dc12c1802707b7d9ab3fec891e3c02",
      "url": "https://raw.githubusercontent.com/mrnetwork0001/Truvian/e170b74a4043e0ab8596eeebad220e08d47ff2d7/evaluator/adapter/package-v5/SMART_CONTRACT_AUDIT.safetensors",
      "family": "SMART_CONTRACT_AUDIT"
    },
    "bootstrap_evaluator": false
  },
  "adapter_registration": {
    "register_on": "SMART_CONTRACT_AUDIT",
    "tested_as": "judgment",
    "module": "evaluator_adapter",
    "serves_intent": true,
    "hint": "SMART_CONTRACT_AUDIT is a judgment family: it takes an Evaluator adapter (a LoRA package declaring class \"judgment\")"
  },
  "lifecycle": {"state": "registered", "since": "2026-11-17T06:30:39.750592Z",
    "reasons": ["output schema: it has no response format, its own or its family's",
                "input schema: no response format declares inputs, its own or its family's"]},
  "miner_count": 21,
  "wasm": null, "wasm_count": 0,
  "onchain": {"ready": false, "reason": "the intent has no response format"},
  "version": 1, "request": null, "response": null
}
```

- Resolve: `{"intent": "SMART_CONTRACT_AUDIT_GENERAL", "class": "judgment", "served_by": "SMART_CONTRACT_AUDIT", "inherited": true, "scorer": "judgment", "routed": true}`.
- **Canonical evaluator: registration 312**, author `0xcd0a2370f2dc12c1802707b7d9ab3fec891e3c02`, package `package-v5/SMART_CONTRACT_AUDIT.safetensors` (Truvian repo, commit `e170b74a…`), runnable endpoint `https://scorer.truvian.xyz/v2/sca/runnable`, status `active` / stage `canonical`. EvalScore **0.79310346**; EvalDetails: `{"decision": "first_canonical", "reason": "promoted: first Canonical for SMART_CONTRACT_AUDIT at 79.31% on 29 pairs (floor 70%, corpus 6a65ace8b284)", "corpus_version": "6a65ace8b284961be46d8b632999196e764ae7ce63443ec0ee4baf080d8c0af4", "sample_root": "6c2492c9813e64520e5b723cea5f720564f28bf941865abf988108a6a43255c7", "seed": {"epoch_id": 78, …}}`. Registered 2026-11-29T08:14:27Z, active since 2026-11-29T19:07:43Z.
- History: reg 187 superseded at 0.8333 (higher than the champion's 0.7931 — it lost on a *different* round/sample, which is why the champion's score is a guide, not the target); regs 336/306/182/175 rejected.
- Catalogue: "Inspects bytecode and smart contract source code for reentrancy, access control, and integer overflows." `onchain_ready: false` ("the intent has no response format"); `params: []`, `answer: []`. Lifecycle is only `registered`, not `active` — yet it is served by the family adapter and has 21 miners.
- **Bar to replace:** beat 312's win rate on a fresh 30-pair hidden sample by ≥2 points **and** reach ≥70% overall (a challenger at ~79.3% on the incumbent's own sample would need ~81.3%+ on the new sample, depending on the incumbent's fresh-sample score).

### TOKEN_HOLDER_COUNT_GENERAL

Verbatim fields (`intent_TOKEN_HOLDER_COUNT_GENERAL.json`):

```json
{
  "intent_id": "TOKEN_HOLDER_COUNT_GENERAL",
  "family": "TOKEN_HOLDER_COUNT",
  "class": "judgment",
  "evaluation": {"kind": "judgment", "via": "generic", "bootstrap_evaluator": false},
  "adapter_registration": {
    "register_on": "TOKEN_HOLDER_COUNT",
    "tested_as": "judgment",
    "module": "evaluator_adapter",
    "serves_intent": true,
    "hint": "TOKEN_HOLDER_COUNT is a judgment family: it takes an Evaluator adapter (a LoRA package declaring class \"judgment\")"
  },
  "lifecycle": {"state": "active", "since": "2026-12-01T12:09:20.622181Z", "reasons": []},
  "miner_count": 25,
  "wasm": null, "wasm_count": 0,
  "onchain": {"format_version": 3, "ready": true,
    "request": [{"name": "token", "type": "string", "slot": "strings", "index": 0, "max_bytes": 256},
                {"name": "chain", "type": "string", "slot": "strings", "index": 1, "max_bytes": 256}],
    "response": [{"name": "holders_count", "type": "number", "slot": "integers", "index": 0, "decimals": 0, "unit": "addresses", "range": [0, 10000000000]}],
    "off_chain": ["token", "chain", "token_symbol"], "served_by": "TOKEN_HOLDER_COUNT"},
  "version": 2,
  "request": {"params": [{"name": "token", "type": "string", "required": true, "description": "Token contract address or name"},
                         {"name": "chain", "type": "string", "required": true, "description": "Chain of the token"}], "schema_version": 3, "served_by": "TOKEN_HOLDER_COUNT"},
  "response": {"fields": [{"name": "token", "type": "string", "off_chain": true},
    {"name": "chain", "type": "string", "off_chain": true},
    {"name": "holders_count", "type": "number", "unit": "addresses", "range": [0, 10000000000], "scored": true, "decimals": 0},
    {"name": "token_symbol", "type": "string", "off_chain": true}], "format_version": 3, "served_by": "TOKEN_HOLDER_COUNT"}
}
```

- Resolve: `{"intent": "TOKEN_HOLDER_COUNT_GENERAL", "class": "judgment", "served_by": "GENERIC", "inherited": true, "scorer": "judgment", "routed": true, "generic_fallback": true}`.
- **Canonical evaluator: none of its own.** `GET /api/wasm?intent=TOKEN_HOLDER_COUNT` → `champion: null`; entries: reg **448 `pending` / `awaiting_compatible_material`** (EvalScore 0, EvalErrorCount 2, registered 2026-12-01T07:48:53Z) and reg 27 `rejected`. Reg 448: author `0x8b224783fe5b3c52b7db0cb9b1754f8812b75287`, URL `https://tga1.zkasuran.dev/_pkg/c0a0f03ddd1f805726405bb56ef06774e81d3a3b50c20bd3cc8ecd90915e2186.safetensors`, runnable `https://tga1.zkasuran.dev/_s2o_token_holder_count_c0a0f03d/runnable`, EvalDetails `{"decision": "awaiting_material", "reason": "awaiting_compatible_material: awaiting_seed_epoch: no confirmed epoch recorded after the registration (2026-12-01T07:48:53Z)"}`.
- **What scores it today is the GENERIC fallback adapter:** reg **900112**, author `0x71ca4df7a1931609c9060058b899ffdf79f384d0`, `wasm_url` `http://13.237.89.59:7044/collectors/adapter-GENERIC-2d70a84881dd.safetensors`, `wasm_runnable_url` `manual-seed`, status `active` / `canonical`, eval `{"decision": "manual_seed", "reason": "db-seeded delta adapter (Usman lora-v2 512, foundation 675c4647); Ahmad 27 Nov: use GENERIC for all frozen intents"}`. I.e. a manually seeded, unscored-by-competition adapter is the current scorer.
- Catalogue: "Query names a specific token or contract address and asks how many distinct addresses hold it." `onchain_ready: true`. Lifecycle `active` since 2026-12-01T12:09:20Z, version 2.
- **Bar to replace:** this is the softest target of the three — there is **no incumbent family adapter**, so a challenger only has to clear the **70% floor** on a 30-pair sample to become first canonical (plus the ≥5-contributors / ≥10-pairs material conditions). Note the irony: the answer is a checkable count, yet the network classes it `judgment` and scores it with a reward model; a deterministic reading of the count cannot be injected as code — it can only be taught through preference pairs and/or contributed as evaluation material.

### SANCTIONS_SCREENING_MATCH_GENERAL

Verbatim fields (`intent_SANCTIONS_SCREENING_MATCH_GENERAL.json`):

```json
{
  "intent_id": "SANCTIONS_SCREENING_MATCH_GENERAL",
  "family": "SANCTIONS_SCREENING_MATCH",
  "class": "judgment",
  "evaluation": {
    "kind": "judgment",
    "via": "adapter",
    "adapter": {
      "registration_id": 369,
      "hash": "7ed304520f37a0d445256ae41adcc480d0a10808e084188258c84250990e7c5e",
      "author": "0xc82e3a196d25841eab45fff5ce2a64f5d986370d",
      "url": "https://sanctions.eval.timidan.xyz/mc4/SANCTIONS_SCREENING_MATCH.safetensors",
      "family": "SANCTIONS_SCREENING_MATCH"
    },
    "bootstrap_evaluator": false
  },
  "adapter_registration": {
    "register_on": "SANCTIONS_SCREENING_MATCH",
    "tested_as": "judgment",
    "module": "evaluator_adapter",
    "serves_intent": true,
    "hint": "SANCTIONS_SCREENING_MATCH is a judgment family: it takes an Evaluator adapter (a LoRA package declaring class \"judgment\")"
  },
  "lifecycle": {"state": "active", "since": "2026-11-30T15:48:45.798814Z", "reasons": []},
  "miner_count": 33,
  "wasm": null, "wasm_count": 0,
  "onchain": {"format_version": 3, "ready": true,
    "request": [{"name": "name", "type": "string", "slot": "strings", "index": 0, "max_bytes": 256}],
    "response": [{"name": "matched", "type": "bool", "slot": "bools", "index": 0}],
    "off_chain": ["name", "matches", "lists", "match_score"], "served_by": "SANCTIONS_SCREENING_MATCH"},
  "version": 1,
  "request": {"params": [{"name": "name", "type": "string", "required": true, "description": "Person or entity name"}], "schema_version": 3, "served_by": "SANCTIONS_SCREENING_MATCH"},
  "response": {"fields": [{"name": "name", "type": "string", "off_chain": true},
    {"name": "matched", "type": "bool", "scored": true, "true_when": ["true", "yes", "match", "matched", "1"], "false_when": ["false", "no", "0", "no match", "not matched", "clear"]},
    {"name": "matches", "type": "list", "off_chain": true},
    {"name": "lists", "type": "list", "off_chain": true},
    {"name": "match_score", "type": "number", "off_chain": true}, ...], "format_version": 3}
}
```

- Resolve: `{"intent": "SANCTIONS_SCREENING_MATCH_GENERAL", "class": "judgment", "served_by": "SANCTIONS_SCREENING_MATCH", "inherited": true, "scorer": "judgment", "routed": true}`.
- **Canonical evaluator: registration 369**, author `0xc82e3a196d25841eab45fff5ce2a64f5d986370d`, package `https://sanctions.eval.timidan.xyz/mc4/SANCTIONS_SCREENING_MATCH.safetensors`, runnable `https://sanctions.eval.timidan.xyz/mc4/runnable`, status `active` / stage `canonical`. EvalScore **0.79310346**; EvalDetails: `{"decision": "first_canonical", "reason": "promoted: first Canonical for SANCTIONS_SCREENING_MATCH at 79.31% on 29 pairs (floor 70%, corpus d018e784093b)", "corpus_version": "d018e784093b03726441d398ec44cd238c047b43da4b2b76ffb9a962ba953916", "sample_root": "398a5b8732a644acc1bb7f50fef0aeeebace08f1373f3e7f0cf0fbee81bea79", "seed": {"epoch_id": 91, …}}`. Registered 2026-12-01T02:48:01Z, active since 2026-12-01T05:56:13Z (i.e. it went live **today**).
- History: regs 96 (0.7931) and 87 (0.7586) superseded; regs 86/343/319/151 (0.6552–0.6897) and 350 (0.5) rejected.
- Catalogue: "Query supplies a person, company or wallet and asks whether it appears on OFAC, EU, UN or other consolidated sanctions lists, including near-matches on spelling or transliteration." `onchain_ready: true`. Lifecycle `active` since 2026-11-30T15:48:45Z. 33 miners — the most of the three.
- **Bar to replace:** incumbent 79.31% on 29 pairs; challenger needs incumbent's fresh-sample win rate + 2 points and ≥70% overall on a new 30-pair sample.

### Per-intent summary table

| Intent | Class | Eval kind / via | Canonical evaluator | Miners | Lifecycle |
|---|---|---|---|---|---|
| SMART_CONTRACT_AUDIT_GENERAL | judgment | judgment / adapter | reg **312** (Truvian, 79.31%, first_canonical 2026-11-29) | 21 | `registered` (no response format; onchain not ready) |
| TOKEN_HOLDER_COUNT_GENERAL | judgment | judgment / **generic** | **None** — GENERIC fallback reg 900112 (manual-seed); reg 448 pending awaiting material | 25 | `active` since 2026-12-01 |
| SANCTIONS_SCREENING_MATCH_GENERAL | judgment | judgment / adapter | reg **369** (timidan, 79.31%, first_canonical 2026-12-01) | 33 | `active` since 2026-11-30 |

Common to all three: `wasm: null`, `wasm_count: 0`, `bootstrap_evaluator: false`. No WASM module is registered for any of them — consistent with comparators being refused.

## 5. WASM build feasibility on this VM

Checked 2026-12-01, Ubuntu 24.04.5 LTS (Linux 7.0.0-44-generic, x86_64), 148 GB free disk, ~8 GB RAM:

| Tool | Status |
|---|---|
| `rustc` / `cargo` | **Not installed** |
| `wasm32-wasip1` target | Not installed (no toolchain at all) |
| `wasmtime` CLI | **Not installed** — and not required: the node/kit runtime uses pinned Wasmtime v51 via a Go module |
| `go` | **Not installed** — the training kit (`adapterbuild`/`adapterexec`) needs **Go 1.25.7+** |
| `gcc` 13.3.0 | Installed |
| Python 3.12.3 | Installed (kit needs 3.10+) |
| Node v24.22.1 | Installed |
| Network to `static.rust-lang.org` | Reachable (HTTP 200 on `rustup-init`) — **rustup install is feasible** (single `curl … \| sh` + `rustup target add wasm32-wasip1`), a few minutes, no heavy download beyond the toolchain (~200–400 MB) |

**Nothing was installed** (per task: feasibility only). Verdict: a WASM build is feasible but **not the critical path** —

1. A comparator WASM (the thing a `wasm32-wasip1` Rust build would produce) is **refused by the node for every intent kind**. Building one is wasted work.
2. The WASM that matters here is the **Foundation Model engine** (`foundation_engine.wasm`, shipped by the kit's `download-foundation.sh`, run under Wasmtime v51 inside the Go `adapterexec` binary) — consumed, not authored.
3. The real build prerequisites for a Noema evaluator are **Go 1.25.7+** (for `adapterbuild`/`adapterexec`) and **Python + PyTorch/CUDA** (for LoRA training), plus the `telegraph-wasm-baseline` kit and the pinned foundation download — not a Rust/WASM toolchain.

## 6. What a Noema evaluator would need to target

The task brief describes a Noema evaluator as "deterministic scorer replaying canonical hashes, claim-state integrity, evidence lineage, semantic equivalence gate, fail-closed". Ground truth forces a redesign of that shape:

1. **No custom code runs on the node.** The only submittable artifact for these three (judgment) intents is a **LoRA safetensors delta** (`lora-v2`, rank 1–16, ≤64 MiB) on MiniCheck-DeBERTa-v3-Large, plus a **runnable endpoint** (`adapterexec` + HTTPS proxy) that reproduces its scores bit-for-bit. A deterministic scorer, hash replay, lineage checks, and fail-closed gates **cannot be shipped as code** — they can only be *taught* into the reward model via preference pairs, or *supplied* as evaluation material.
2. **The Noema gates must become training signal.** Build `pairs.jsonl` where the `chosen` answer is one that passes the Noema checks and the `rejected` answer is one that fails them, per family:
   - `SMART_CONTRACT_AUDIT`: chosen = audit naming the real defect with the correct location/evidence; rejected = hallucinated or mislocated finding, or a clean bill of health on vulnerable code. (Incumbent bar: 79.31% + 2 pts on a fresh 30-pair sample.)
   - `TOKEN_HOLDER_COUNT`: chosen = count matching the on-chain headcount (verifiable off-chain against an RPC/indexer at pair-construction time) with the right token/chain; rejected = wrong count, wrong token, stale count. **Softest target: no incumbent — 70% floor only.** Also contribute question pairs so reg 448's `awaiting_material` block clears and a real competition can happen.
   - `SANCTIONS_SCREENING_MATCH`: chosen = match verdict + cited list entries consistent with OFAC SDN / EU / UN lists at pair-construction time (near-matches on spelling/transliteration handled correctly); rejected = false match, missed match, or verdict without cited entries. (Incumbent bar: 79.31% + 2 pts.)
   - Semantic-equivalence gate: pairs where two wordings of the same correct answer must both beat a wrong answer — teaches the model invariance rather than string matching.
   - Fail-closed: pairs where the correct answer is an explicit abstention / "unavailable, not a negative" when the source is missing (cf. the VulnRank miner description in the intent payload: "a source that is unavailable is reported as unavailable, never as a negative result") — the reward model must rank honest abstention above a confident fabrication.
3. **Deterministic verification lives off-chain, in pair construction and in contributed material.** Canonical-hash replay, claim-state integrity and evidence lineage are enforced when *building* the pairs (hash the evidence, record lineage, verify the claim against the source before labelling `chosen`), not at score time. The adapter then generalises that labelling. The node never sees the hashes — it sees tokens.
4. **Evaluation material is a second, cheaper lever.** Contribute question pairs (and, where an intent were deterministic, truth sources) through Anjoman Evaluate (`anjoman.ai/dashboard/eval`); material needs ≥5 distinct contributors before a competition round can run, and the hidden half of the pool is what decides promotion. Shaping the pool (with Noema-verified pairs) raises the bar for incumbents as well as for us.
5. **Registration checklist (when the time comes — on-chain, $5 test-USDC bond + gas, Sepolia):** export `lora-v2` safetensors with `--class judgment --intent <FAMILY>`; validate with `adapterbuild lora --score` (identical bits twice); serve with `adapterexec` behind public HTTPS; host the file immutably (HTTPS/IPFS); `cast keccak` the served bytes; `registerWasm(hash, url, FAMILY, feeAddress, runnableUrl)` on Diamond `0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b`; poll `GET /engine/validator/v1/wasm/{id}`; expect up to ~3.5 h to `active` (mostly the 3 h epoch wait). Register on the **family**, not the `_GENERAL` intent.
6. **Suggested order:** TOKEN_HOLDER_COUNT first (no incumbent, 70% floor, 25 miners, onchain-ready schema with a verifiable numeric answer — the easiest place to prove the Noema pair-construction pipeline), then SANCTIONS_SCREENING_MATCH (fresh incumbent, 33 miners, list-grounded pairs are constructible from public OFAC/EU/UN lists), then SMART_CONTRACT_AUDIT (hardest to label at scale; needs real vulnerable/clean contract pairs).

## 7. Gaps / uncertainties

- **Guide vs. docs drift:** the guide's step 2 still describes building a WASM module; `integrate.telegraphprotocol.com/wasm` (the CTA target) was not opened in this session — its current content is unverified. The Anjoman docs + bounties HEAD are treated as authoritative because they carry the explicit rejection strings.
- **Foundation/tokenizer hashes:** `foundation_hash 675c4647…` and engine hash `7927d9c8…` are as published in the training doc; they must be re-confirmed from `foundation/foundation.json` at build time (a foundation update supersedes adapters built on the old one, `foundation_updated: …`).
- **GENERIC fallback internals:** reg 900112 is a `manual_seed`/`db-seeded` adapter with `eval_score: null`; how it scores, and whether a family challenger competes against it or bypasses it, is not documented in the pages read. TOKEN_HOLDER_COUNT's `evaluation.via: "generic"` is the only such case among the three.
- **Hidden pool composition:** the exact pair counts per intent, contributor counts, and corpus versions for the three families are not public (only the corpora named in the champions' EvalDetails: `6a65ace8b284` for SMART_CONTRACT_AUDIT, `d018e784093b` for SANCTIONS_SCREENING_MATCH). Whether ≥5 contributors already exist for TOKEN_HOLDER_COUNT is unknown — reg 448 is still `awaiting_material`.
- **Rank-8 package size:** the docs quote both ~3.16 MB (delta) and 6.8 MB (packaged file); the 64 MiB cap leaves ample headroom either way.
- **SMART_CONTRACT_AUDIT_GENERAL lifecycle `registered` + no response format:** the intent has no declared request/response schema, yet is scored by the family adapter; how miner answers are read into a scored shape for this intent is not specified in the fetched payloads.
- **Training compute:** GPU training is recommended; this VM's GPU presence was not checked, and no kit code was cloned or run (free reads only, per task).

## Files written / used in `research/`

- `evaluator.md` (this file)
- `intent_SMART_CONTRACT_AUDIT_GENERAL.json`, `intent_TOKEN_HOLDER_COUNT_GENERAL.json`, `intent_SANCTIONS_SCREENING_MATCH_GENERAL.json` — raw devnode intent payloads
- `wasm_SMART_CONTRACT_AUDIT.json`, `wasm_TOKEN_HOLDER_COUNT.json`, `wasm_SANCTIONS_SCREENING_MATCH.json` — raw `/api/wasm?intent=` snapshots (champion + history)
- `bounties/` — pre-existing shared clone (HEAD `d0789fe`), not re-cloned
- Note: `intents-live.json` in this directory was written by the parallel miner researcher, not by this task.
