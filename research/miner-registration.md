# Telegraph miner registration — ground truth

Researched 2026-12-01 (~14:53–15:00 WAT) by free reads only.
No registration, payment, deployment, or on-chain transaction was performed.
All live numbers below are from that window; miner counts and lifecycle states move.

## Sources used

| Source | What it is |
|---|---|
| `bounties/` (local clone, depth 1, `https://github.com/telegraphprotocol/bounties`) | Season II bounty repo: README, `docs/INTENTS.md`, `docs/INTEGRATION.md`, `catalog/intents.json`, `tb` CLI (read, not executed — see note) |
| https://guide.telegraphprotocol.com/ and https://guide.telegraphprotocol.com/guide/miner | "Become a Miner — 4 steps" landing. Text fetch returns only the path blurb; the step bodies are JS-driven and were **not** extractable this way |
| https://anjoman.ai/docs/miners/miner-registration | "Registering as a Miner" — the substantive, current registration doc (7 steps) |
| https://anjoman.ai/docs/miners/yaml-config | "YAML Configuration" — the Telegraph Miner Standard |
| https://anjoman.ai/docs/protocol/addresses-and-params | "Addresses & Parameters" — live Diamond, USDC, RPC, pricing |
| https://devnode.telegraphprotocol.com/engine/v1/intents (saved as `intents-live.json`) | Live canonical intent list: 136 intents |
| `GET /engine/v1/intents/{intent}` (saved per-intent JSON for the three named intents) | Live per-intent miner counts, lifecycle, request/response schemas |
| https://github.com/udirobert/elcaro (`miner/api.py`, `docs/hackathons.md`, README) + live https://api.elcaro.trustfall.xyz/telegraph.yaml (saved as `elcaro-telegraph.yaml`) + `GET /api/miners/406` (saved as `elcaro-miner-406.json`) | Real registered miner example |

### Note on `./tb`

The task asked to try `./tb intent <INTENT>`. I did **not** execute it: the
cloned repo content tripped an execution-risk check, so I read `tb` instead.
It is a plain Python script that does offline lookups over
`catalog/intents.json` (no network, no submission; `claim`/`progress`/`submit`
shell out to `gh`). The same data was obtained directly from
`catalog/intents.json` + the live intent API, so nothing was lost. Commands,
for reference: `./tb map`, `./tb mission <id>`, `./tb intent <NAME>`,
`./tb search <term>`, `./tb next` (needs `gh auth login`).

## 1. Registration steps (exact, as documented)

### Easy path (recommended by the docs)

**https://anjoman.ai/dashboard/earn** — connect wallet, paste YAML. It
validates the YAML, sandbox-tests endpoints against the real API, pins the
YAML to IPFS, sends the `registerMiner` transaction from your wallet, and
stores your API key against your slug (key stored **after** registration,
because it is bound to the wallet holding the slug). This is the only path
that lets you supply an API key yourself.

### Manual path (with `cast`, Foundry)

Prerequisites: completed YAML; canonical intent(s); hosted YAML (public
stable URL; IPFS strongly recommended, HTTPS acceptable); a little Sepolia
ETH for gas; a little test USDC for the bond; a fee address (EVM wallet for
USDC payouts — may be the registering wallet or a cold address); `cast`.

1. **Pick your intents.** `supportedIntents` must each be a canonical
   **intent** (e.g. `FX_NOW_EUR`), never a family/prefix (e.g. `FX_NOW`).
   Whole registration reverts on: `unsupported intent` (not canonical /
   typo / wrong case), `a prefix is not an intent`, `duplicate intent`,
   `no intents`. `minPriceUsdc` below `10000` reverts `below min floor`.
   Check first: `cast call "$DIAMOND" "isCanonicalIntent(string)(bool)"
   "<INTENT>" --rpc-url "$RPC"`, or `getCanonicalIntents()`,
   `getPrefixes()`. Every listed intent must also appear in the YAML.
   If no intent fits: serve a `_GENERAL` intent, or propose a new intent
   (never part of a bounty — bounties use only intents that already exist).
2. **Compute the YAML hash.** SHA-256 of the raw YAML bytes
   (`sha256sum my-miner.yaml`), `0x`-prefixed. **SHA-256, not keccak256.**
   Recompute after any edit.
3. **Upload the YAML** to IPFS (`ipfs://bafkrei…`) or a stable HTTPS URL.
   It must stay reachable as long as you are registered — nodes fetch it at
   registration and again whenever they rebuild from on-chain state.
4. **Register on-chain.** Approve the Diamond for the bond in test USDC,
   dry-run free with `cast call` (returns the would-be `registrationId` or
   the exact revert reason), then:
   `cast send "$DIAMOND" "registerMiner(string,bytes32,address,uint256,string[])"
   "$YAML_URL" "$YAML_HASH" "$FEE_ADDRESS" "$MIN_PRICE" '["<INTENT>",…]'
   --rpc-url "$RPC" --private-key "$MINER_PRIVATE_KEY"`
   Relayed variant exists: `registerMinerFor(miner, …, deadline, signature)`
   — EIP-712, domain `name: "Telegraph", version: "1"`, chain id,
   verifyingContract = the Diamond; relayer pays gas only.
5. **Confirm.** The tx emits `MinerRegistered` (`registrationId`, `miner`,
   `yamlUrl`, `yamlHash`, `feeAddress`, `minPriceUsdc`, `supportedIntents`).
   Read back with `getMiner(registrationId)`.
   Note: **jobs no longer target your registration id.** An on-chain job
   names an *intent* and the protocol picks the best-ranked miner.
   `createJobForMiner(intentId, yourRegistrationId, …)` asks for you first
   and falls back to ranked miners if you are down.
6. **Wait for nodes to activate you (~10–15 min).** A node reads the chain
   at Sepolia's `safe` block, then: fetches your YAML, verifies the SHA-256
   hash, validates the YAML against the schema (including `intent_mapping`),
   **asks your miner 5 questions for each intent and grades the answers**
   (miner validation; the main node enforces it — you go live only once
   every intent passes), then activates you in its routing engine.
   Verify: `curl https://devnode.telegraphprotocol.com/api/miners` (lists
   loaded miners) and `curl -s
   https://devnode.telegraphprotocol.com/api/miners/$REGISTRATION_ID`.
   `activation_status`: `active` | `pending` (YAML validated, activating;
   stays pending until every intent passes validation) | `unreachable`
   (YAML URL didn't answer; retried ~5 min, up to 5 attempts) |
   `rejected` (terminal — `rejection_reason` says why; fix, then
   `updateMiner`) | `superseded` | `deregistered`. Look up **by
   `registrationId`, not slug** — by-slug returns whoever currently serves
   that slug. Request-contract rejections (terminal, need a YAML change):
   `no endpoint declares any intents`, `endpoint X has no description`,
   `semantics.supported_intents is empty`, endpoint intent not in
   `supported_intents`, `intent_mapping invalid …`. Warnings (not
   rejections): endpoint with no `params` (most common cause of a live
   miner failing calls — the node guesses field names).
7. **Scoring and routing.** Registration does **not** guarantee a grace
   allocation or reserved traffic share. A miner unreachable for an intent
   in **2 epochs in a row** (timeout, connection error, `408`, `5xx`) is
   **disqualified** for that intent; a `4xx` scores 0 for that question but
   does not count. It stays out until fixed and lifted (`requalifyMiner`
   or `updateMiner`). Epoch duration on testnet: 3 hours.

**Updating:** `updateMiner(oldRegistrationId, yamlUrl, yamlHash,
feeAddress, minPriceUsdc, intents[])` — one tx changes YAML, floor price,
fee address or intents; old registration is replaced and a **new
registrationId is issued**. The bond moves with it (more intents take only
the shortfall; fewer release the extra). Only the registering address can
update/deregister; no admin override. An update from the same wallet with
the same slug lifts any disqualification and goes live at once (validation
grades afterwards).
**Deregistering:** `deregisterMiner(registrationId)` releases the bond;
withdraw with `withdrawMinerBond()` after 2 days.

**API key (never in the YAML — the YAML is public, IPFS-pinned, hashed
on-chain):** install/rotate against your slug by proving wallet ownership:
`POST $NODE/miner-dispatcher/miners/$SLUG/api-key/challenge` with
`key_hash` (keccak256 fingerprint, never the key) → sign the returned
message (`personal_sign`) → `POST …/api-key` with `nonce`, `signature`,
`api_key`. The node sandbox-tests the key before storing it. The key is
bound to the **wallet, not the slug**; released only while that wallet holds
the slug. `updateMiner` keeps it. Challenges are single-use, expire in
5 minutes. `auth.type: bearer/header` without a stored key is called
unauthenticated (you see upstream 401s); an unresolved `auth.inject[]`
entry fails the request before any upstream call.

### Chain, contracts, pricing — ⚠️ the biggest discrepancy in this research

Current Anjoman docs ("Addresses & Parameters", verified on-chain) say:

| Item | Current docs (Ethereum Sepolia, chain 11155111) |
|---|---|
| Diamond | `0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b` (deployed block 12151179) |
| Test USDC | `0xcc194e1a843B658526D0D5C431f670028582Ae17` (6 decimals; anyone can `mint`, or Anjoman faucet) |
| RPC (public, no key) | `https://ethereum-sepolia-rpc.publicnode.com` |
| Treasury / Diamond owner | `0xC0A3FB6d3F1f4B54617d29ffbdA4663Af5F96e2e` |
| x402 payment receiver (EVM) | the Diamond itself |
| x402 facilitator | `https://facilitator.x402.rs` |
| Node | `https://devnode.telegraphprotocol.com` (`/engine`, `/daemon` prefixes; WS `wss://devnode.telegraphprotocol.com/engine/ws`) |

- **New Diamond, 17 November 2026.** It replaces
  `0x3624EB012B5E998BB57B6bE6C9Cfc9c4bc5eb99b` (retired; no node watches
  it; balances do not carry over). It has **no MACHINA token set**
  (`machinaToken()` returns zero); bonds are paid in test USDC at face value.
- **Bond:** $1 for the first intent, $0.10 for each further intent up to 9,
  then $0.07 each — **one bond across all of a miner's registrations**;
  a registration/update takes only what the bond is short of. Read live
  with `minerBondParams()`, `quoteMinerBond(n)`, `minerBondOf(address)`.
  Registered before 17 Nov 2026? Bond was $0, so the first update after
  that date pays the bond for all intents (e.g. 35 intents = 3.62 USDC).
- **Minimum signal floor price:** 0.01 USDC (`minPriceUsdc = 10000` in
  6-decimal units). Docs say the floor is **changeable later via
  `updateMiner`**.
- **Migration:** "On a network that was just moved to a new chain, the admin
  first imports the existing miners, and registration opens when that import
  is closed (`registration opens when the migration closes`)." Existing
  miners were copied with the same id and owner; no re-registration needed.

**Conflict:** the task brief, Elcaro's Season I docs, and third-party
hackathon notes all say **Base Sepolia** and registry/Diamond
`0x5a2324aA18613FAD4e44bDF0d6c73Ec1f6D87ff8`, registering at
**integrate.telegraphprotocol.com**. Elcaro's own live record
(`GET /api/miners/406`) says `registered_at: 2026-11-17T06:35:43Z` — the
day of the new Diamond — while its `docs/hackathons.md` says registered
2026-09-01 on Base Sepolia. That is consistent with Elcaro having been
**migrated/re-registered onto the new (Ethereum Sepolia) Diamond on 17 Nov**,
and its Season I paperwork going stale. **Do not send a registration tx to
the Base Sepolia address on the strength of the old docs.** Before any live
step, re-check https://anjoman.ai/docs/protocol/addresses-and-params and
whether integrate.telegraphprotocol.com is still the live console or has
been superseded by https://anjoman.ai/dashboard/earn. (The integrate site
was not text-fetched in this pass — open question, see §6.)

### Payment / pricing (for consumers of a miner, and miner revenue)

- Unpaid ask returns **402 Payment Required** with an `accepts` list.
  A Nov 2026 tutorial (real runs 20 Nov 2026) reports `accepts` offers
  `exact` on **Base Sepolia** and Solana devnet, and `escrow` on
  **Ethereum Sepolia** — i.e. the payment rails still straddle both chains
  even though registration is now Ethereum Sepolia. Escrow: deposit test
  USDC once; each answer is a signed message (EIP-191), no gas per answer,
  billed at the next ledger block; failed ask never billed. Anjoman API-key
  mode is now the default in current tooling.
- **x402 price = `min_price_usdc` × demand multiplier** (rolling 24h
  request volume for that intent: 0–999 → 1.0×; 1k–9,999 → 1.5×;
  10k–99,999 → 2.5×; 100k–999,999 → 5.0×; 1M+ → 10.0×). Floor returns when
  demand subsides.
- **ERC-8183 jobs are priced differently:** they do not use `min_price_usdc`
  at all — single protocol-wide `jobBasePrice`, currently **1 USDC per job**
  (`getJobBasePrice()`), × the same multiplier.
- **Revenue split (paid USDC):** 40% miners, 40% evaluators, 20% validators.
  Miner pay is USDC, claimed with `claimMinerEntitlement`. No swap.
  Protocol fee: none on a paid request (2% of one call kept only when a job
  fails as an invalid request).
- Every engine answer carries a `signal_hash`, verifiable at
  `GET https://devnode.telegraphprotocol.com/engine/v1/signal/{hash}`.
  Response fields include `miner_id`, `result`, `cost_usd`,
  `duration_ms`, `intent`, `signal_hash`.

### Engine-routed vs direct — VERIFIED

From Elcaro `docs/hackathons.md` (Season I judging rules, quoted verbatim
in substance): *"Miner judging counts auto-routed `POST /engine/v1/ask`
only. Direct HTTPS to the miner, and `POST /engine/v1/ask/8848`, do not
count as miner volume even when 402-gated. An agent that uses the direct
path still counts as an application."* So:

| Call | Counts as miner volume? |
|---|---|
| `POST /engine/v1/ask` (auto-routed, node picks best-ranked miner) | **Yes — the only path that counts** |
| `POST /engine/v1/ask/{minerId}` (direct ask of a named miner) | **No** |
| Direct HTTPS to the miner's own `base_url` (e.g. `POST https://api.elcaro.trustfall.xyz/scan`) | **No** |
| `POST\|GET /miner-dispatcher/v1/{minerId}{path}` | Dispatcher path; not stated to count as miner volume |

No contrary statement was found in the current Anjoman docs; the rule is
sourced to the hackathon judging notes, not the protocol docs, so treat it
as hackathon-scoping rather than a protocol invariant — but for a Season II
miner entry it is the operative rule. A Noema miner that is only ever called
directly earns no miner-track volume.

## 2. `telegraph.yaml` — format

The Telegraph Miner Standard is declarative. The schema is a **closed
set** (`additionalProperties: false` at root and inside `endpoints[]`,
`auth`, `semantics.signal_mapping`): an unlisted key fails validation
outright. Six top-level fields are required: `version`, `kind`, `id`,
`slug`, `name`, `base_url`. A miner with no `endpoints` or no `semantics`
is not routable. `input_schema` / `output_schema` are **top-level only**
— nesting them under an endpoint is the single most common schema error
(`endpoints.0: Additional property input_schema is not allowed`).
`on_chain.request` is legacy and **not used for jobs**; jobs build the
request from the intent's inputs. `env_var` lines are not read.

### Minimal example (from the docs; weather miner)

```yaml
version: "1"
kind: miner
id: 18
slug: bittensor-sn18-zeus
protocol: bittensor
name: Zeus Weather Forecasting (Bittensor SN18)
description: AI-powered hourly weather forecasting backed by the Bittensor network.
base_url: https://api.zeussubnet.com
auth:
  type: header
  header_name: X-API-Key
endpoints:
  - path: /predict
    external_path: /v1/forecast/point
    method: GET
    description: Hourly weather forecast for a single latitude/longitude point.
    intents: [WEATHER_CHECK_TEMPERATURE]
    params:
      query:
        required:
          - name: lat
            type: number
            intents: ["*"]
            description: "Latitude in decimal degrees, -90 to 90."
          - name: lon
            type: number
            intents: ["*"]
            description: "Longitude in decimal degrees, -180 to 180."
    param_map:
      lat: latitude
      lon: longitude
semantics:
  signal_mapping:
    label_field: model
  supported_intents:
    - WEATHER_CHECK_TEMPERATURE
```

### Elcaro's live YAML (abridged — full file saved as `elcaro-telegraph.yaml`)

```yaml
version: "1"
kind: miner
id: 8848
slug: elcaro-ipi-detection
protocol: generic
name: Elcaro IPI Detector
description: >
  Detects indirect prompt injection in content an AI agent has retrieved but not
  yet acted on — emails, search results, web pages, documents, code. Returns a
  calibrated 0-1 risk score, a risk band, and the specific injection techniques
  found with evidence for each, across a six-class taxonomy …
base_url: https://api.elcaro.trustfall.xyz
docs:
  website: https://elcaro.trustfall.xyz
  repository: https://github.com/udirobert/elcaro
auth:
  type: none
rate_limit_per_sec: 50
cache_ttl_sec: 0
circuit_threshold: 5
circuit_cooldown_seconds: 30
limitations:
  - code: MAX_BODY_SIZE
    message: Scans a single payload per request. Chunk very large documents client-side; …
    param: content
    property: size_bytes
    value_bytes: 262144
    operator: lte
errors:
  message_path: detail
endpoints:
  - path: /scan
    external_path: /scan
    method: POST
    description: >
      Scan untrusted retrieved text for indirect prompt injection. Required
      body field is `content` … Returns risk_score (0-1), risk_level
      (safe/low/suspicious/dangerous), flagged_techniques, and a one-sentence summary.
    intents: [CONTENT_MODERATION, TEXT_CLASSIFICATION]   # NB: prefixes in the YAML file;
    params:                                                # live record lists the _GENERAL intents
      body:
        required:
          - name: content
            type: string
            intents: ["*"]
            description: The untrusted text to scan. This is the only required field.
        optional:
          - name: content_type
            type: string
            intents: ["*"]
            description: Provenance of the content. One of email, search_result, webpage, document, code, chat_message. …
          - name: deep_analysis
            type: boolean
            intents: ["*"]
            description: Run a semantic second pass on gray-zone results. …
          - name: context
            type: object
            intents: ["*"]
            description: Optional detail about the consuming agent or task. Informational only …
input_schema:
  type: object
  required: [content]
  properties:
    content: {type: string, description: The untrusted text to scan.}
    content_type: {type: string, enum: [email, search_result, webpage, document, code, chat_message], default: document}
    deep_analysis: {type: boolean, default: false}
    context: {type: object}
output_schema:
  type: object
  required: [risk_score, risk_level, content_type]
  properties:
    risk_score: {type: number, minimum: 0.0, maximum: 1.0}
    risk_level: {type: string, enum: [safe, low, suspicious, dangerous]}
    flagged_techniques: {type: array, items: {type: string, enum: [authority_framing, delimiter_confusion, task_reframing, obfuscation, placement_salience, conditional_trigger]}}
    indicators: {type: array, items: {type: object}}   # technique, severity, confidence, matched text, explanation, remediation, MITRE ATLAS refs
    summary: {type: string}
    content_type: {type: string}
    deep_analysis_used: {type: boolean}
    latency_ms: {type: integer}
semantics:
  signal_mapping:
    confidence_field: risk_score
    label_field: risk_level
    reason_field: summary
  supported_intents:
    - CONTENT_MODERATION
    - TEXT_CLASSIFICATION
on_chain:
  description: Injection-risk verdicts for content retrieved by autonomous agents. …
  transform: direct
  min_price_usdc: 0.01
  fields:
    strings:
      - {index: 0, name: risk_level, source_path: risk_level}
      - {index: 1, name: summary, source_path: summary}
      - {index: 2, name: content_type, source_path: content_type}
    integers:
      - {index: 0, name: risk_score_x10000, source_path: risk_score, multiplier: 10000}
      - {index: 1, name: latency_ms, source_path: latency_ms}
    bools:
      - {index: 0, name: is_dangerous, source_path: risk_level, transform_rule: "bool_from_eq:dangerous"}
      - {index: 1, name: deep_analysis_used, source_path: deep_analysis_used, transform_rule: "bool_from_eq:true"}
  request:
    - {endpoint: scan, method: POST, body: {content: {source: strings.0}, content_type: {source: strings.1, optional: true}}}
```

Elcaro YAML gotchas recorded in the file's own header comments (worth
copying): the integrate wizard **re-serialises an uploaded YAML before
pinning to IPFS** (strips comments, reflows fields), so the pinned file's
SHA-256 differs from the uploaded file's — a prior registration
(registrationId 136) was rejected on exactly this mismatch ("the document
at the registered URL is not the one committed on chain"). Elcaro therefore
hosts the YAML as plain HTTPS and computes the hash from the served URL
(`curl -s https://api.elcaro.trustfall.xyz/telegraph.yaml | sha256sum`).
Verified in this pass: that command returns
`deaa3184024df4e256578f0b804e55ab5ac987d833a1323a381937998156fb0c` —
**identical to the on-chain `yaml_hash` in the live registration 406
record**. Any YAML edit requires `updateMiner()` before/with the deploy.
Also: `id` must be globally unused (requests route on it); `min_price_usdc`
is described in Elcaro's comments as immutable after registration
(requiring deregister + re-register), which **conflicts** with the current
docs saying the floor is changeable via `updateMiner` — treat the docs as
authoritative but verify at registration time.

### Field reference (condensed from `yaml-config`)

- **Top level:** `version: "1"`, `kind: miner|validator|subnet`,
  `id` (numeric, routed on, must be unused), `slug` (kebab-case
  `^[a-z0-9]+(-[a-z0-9]+)*$`; identity — only the holding wallet may
  register it), `protocol: bittensor|generic`, `name`, `description`,
  `base_url` (must start `http://`/`https://`), `input_schema`,
  `output_schema`, `intent_mapping`, `polling` (validator only),
  `cache_ttl_sec`, `rate_limit_per_sec`, `circuit_threshold`,
  `circuit_cooldown_seconds`, `docs.*`, `limitations[]`, `errors`,
  `auth`, `endpoints[]`, `semantics`, `on_chain` (legacy).
- **Endpoints (exactly 10 fields):** `path`, `external_path`, `method`
  (GET/POST/PUT/PATCH/DELETE), `description` (**required** — the request
  builder reads it to decide how to call you), `intents` (**required** on at
  least one endpoint — without it no intent can select the endpoint),
  `params`, `endpoint_base_url`, `content_type`, `multipart_fields`,
  `param_map`. `params` groups by location (`body`/`query`/`path`/`header`/
  `multipart`) × `required`/`optional`; each param has `name`, `type`
  (`string|integer|number|boolean|array|object`), `intents` (or `["*"]`),
  `description` (put validation rules here — ranges, formats, enums),
  `accepted_fields[]`. A single endpoint without `intents` is a deliberate
  utility endpoint (health check etc.) — warning, not rejection.
- **Semantics:** `signal_mapping` accepts **only** `confidence_field`,
  `label_field`, `reason_field`. `supported_intents` (required) lists
  **intents, never prefixes**.
- **`intent_mapping` (optional):** per intent, `endpoint`, `vars`,
  `input.<param>.from` (intent input / `const` / `now|today|tomorrow`),
  `output.<field>.path` (dot path into your answer), `.unit`, `.reduce`
  (`max|min|first|last|sum|mean`), `.formula` (arithmetic in code, must read
  at least one answer path). With it, the node reads answers precisely
  instead of asking a model to find values. Field names come from
  `GET /engine/v1/intents/{intent}` → `response.fields` and
  `request.params`. Invalid mapping is rejected at registration.
- **Operational defaults:** a miner declaring no rate limit still gets the
  node backstop of **600 calls/minute** per miner. `limitations` codes
  include `MAX_BODY_SIZE`, `MAX_PARAM_SIZE`, `MAX_PARAM_VALUE`,
  `MAX_PARAM_COUNT`; a direct escrow call breaking one is refused `422
  request is predicted to fail` and not charged.
- **Validation before registering (free):** https://anjoman.ai/dashboard/earn
  (paste YAML, supply API key if needed; sandbox-tests every endpoint;
  reports pass/fail per endpoint, `warnings`, and `auth_applied` with the
  secret masked). The HTTP Validation API's public endpoint answers 404,
  so use the web UI — or register and read the node's verdict via
  `GET /api/miners/{registrationId}`. Self-checks: `npx js-yaml` parses;
  `isCanonicalIntent` per intent; id/slug free; call
  `base_url + external_path` yourself.

## 3. Endpoint contract — what a real miner must return

From Elcaro (`miner/api.py`, FastAPI + uvicorn; local
`uvicorn miner.api:app --reload --port 8000`, or `python miner/api.py`
with `PORT` default 8848; production on a VPS behind Caddy/nginx +
Let's Encrypt, stable HTTPS URL):

| Route | Behaviour |
|---|---|
| `POST /scan` | Body `{content: string (required), content_type?: email\|search_result\|webpage\|document\|code\|chat_message, deep_analysis?: bool, context?: object}`. Returns `{risk_score: 0–1, risk_level: safe\|low\|suspicious\|dangerous, flagged_techniques: […], indicators: [{technique, severity, confidence, matched_text + context, explanation, remediation, ttps}], summary: string, content_type, deep_analysis_used: bool, latency_ms: int, safe_content: string, quarantined: bool, human_summary: string}`. Rule-based engine, ~15 ms/scan, deterministic. |
| `POST /v1/infer` | Alias for `/scan`. |
| `GET /health`, `GET /` | Health check / API info + miner metadata. |
| `GET /metrics` | In-memory counts, latency p50/p90/p99, error rate, risk-level counts. |
| `GET /telegraph.yaml` | Raw registration config, served byte-for-byte (hash must match on-chain). |
| `GET /pubkey`, `POST /verify` | Ed25519 verdict signing (`ELCARO_SIGNING_KEY`); verify a verdict offline. |
| `POST /api/x402/scan` | Paid lane (PayBox): x402 "exact" on Base + Base Sepolia, $0.01 USDC. Separate from the Telegraph-routed `/scan`. |

General contract (applies to any miner, from the YAML docs + registration
doc): public HTTPS endpoint; JSON in/out; **real HTTP status codes**
(FastAPI puts the message in `detail`, so Elcaro declares only
`errors.message_path: detail`); if your API answers HTTP 200 with failure
in the body, you must declare `errors.status_path` + `success_values` or
the protocol treats it as success, charges the caller, and stores your
error text as a signal. `auth: none` for an open API; `bearer`/`header`
otherwise (key installed out-of-band, never in YAML). Answer fields must
include the intent's scored fields — the node's parser/intent_mapping
locates them by path; `semantics.signal_mapping` names the
confidence/label/reason fields. The node calls you with the request built
from your YAML `params` + the intent's inputs; if `params` is missing it
guesses field names, which is the most common cause of live failures.
At activation the node asks **5 questions per intent**; afterwards, epoch
scoring asks your miner every round for every intent you list — list only
what your API genuinely answers. No caching for a security control
(Elcaro: `cache_ttl_sec: 0`); declare your real rate limit or inherit the
600/min backstop.

## 4. Elcaro registration — live record

`GET https://devnode.telegraphprotocol.com/api/miners/406` (2026-12-01):

```json
{"miner": {"registration_id": 406, "slug": "elcaro-ipi-detection",
  "miner_address": "0x1e17b4fb12b29045b29475f74e536db97ddc5d40",
  "activation_status": "active",
  "yaml_url": "https://api.elcaro.trustfall.xyz/telegraph.yaml",
  "yaml_hash": "deaa3184024df4e256578f0b804e55ab5ac987d833a1323a381937998156fb0c",
  "supported_intents": ["CONTENT_MODERATION_GENERAL", "TEXT_CLASSIFICATION_GENERAL"],
  "fee_address": "0x1e17b4fb12b29045b29475f74e536db97ddc5d40",
  "min_price_usdc": 10000,
  "rejection_reason": null,
  "warnings": ["CONTENT_MODERATION: /scan has no field for required param(s) text (the request builder maps it)",
               "TEXT_CLASSIFICATION: /scan has no field for required param(s) text, categories (the request builder maps it)"],
  "registered_at": "2026-11-17T06:35:43Z", "updated_at": "2026-11-17T06:35:43Z",
  "validation": [{"intent_id": "CONTENT_MODERATION_GENERAL", "state": "not_queued", "routable": true},
                 {"intent_id": "TEXT_CLASSIFICATION_GENERAL", "state": "not_queued", "routable": true}]}}
```

Notes: miner **id 8848** is the YAML `id` (routing key); **406** is the
`registrationId`. `GET /api/miners/8848` returns
`{"error": "miner registration not found"}` — the lookup is by
registrationId, not miner id. Elcaro's docs say registration 406, miner
8848, fee address `0x1e17B4FB12B29045b29475f74E536Db97Ddc5D40`, pricing
0.01 USDC/request, intents `CONTENT_MODERATION` / `TEXT_CLASSIFICATION`
(prefixes in the YAML; the live record carries the `_GENERAL` intents),
registered 2026-09-01, with registrations 145 and 405 deregistered and
136 rejected on the IPFS hash mismatch. The live record's
`registered_at` (2026-11-17) contradicts the 2026-09-01 date in its own
docs — see the chain-migration note in §1. The `warnings` show the node
tolerates a param-name gap via "the request builder maps it". Season I
result: did not place in any track. Elcaro is described in its own docs as
the only content-safety / IPI-detection miner on the network.

## 5. Intent catalogue findings (live, 2026-12-01)

Authoritative count: `GET /engine/v1/intents` returns
`{"canonical_on_chain": 136, "count": 136}` — **114 `active`, 22
`registered`**. The bounties repo's `docs/INTENTS.md` header says the same
136 intents / 134 families; its `docs/README.md` still says 103 (stale).
`catalog/intents.json` matches the live list for the intents checked.

⚠️ **Method warning:** `GET /engine/v1/intents/{anything}` echoes **any**
name back with `miner_count: 0`, `request: null`, `response: null` —
verified with `FOO_BAR_BAZ_GENERAL` and `NOT_A_REAL_INTENT_XYZ`. A
200 + echo is **not** evidence an intent exists. Only the list endpoint
(and the bounties catalogue) establish existence.

### The three named intents

| Intent | Miner count | Lifecycle | Kind / evaluation | Request params → response fields |
|---|---|---|---|---|
| `SMART_CONTRACT_AUDIT_GENERAL` | **21** | **`registered`** (since 2026-11-17T06:30:39Z) — reasons: "output schema: it has no response format, its own or its family's" + "input schema: no response format declares inputs" | judgment; adapter registered (id 312, family `SMART_CONTRACT_AUDIT`) | **No request/response schema at all** (`request: null`, `response: null`). Bounties catalogue: params `[]`, answer `[]`, `onchain_ready: false`. "Not usable in an on-chain job yet: the intent has no response format." A miner can list it, but it cannot be scored/served as an on-chain job today. |
| `TOKEN_HOLDER_COUNT_GENERAL` | **25** | **`active`** (since 2026-12-01T12:09:20Z) | judgment; evaluation via `generic` (no adapter) | `token` (string, required — contract address or name) + `chain` (string, required) → `token`, `chain`, `holders_count` (number, scored, unit "addresses"), `token_symbol`. On-chain ready. |
| `SANCTIONS_SCREENING_MATCH_GENERAL` | **33** | **`active`** (since 2026-11-30T15:48:45Z) | judgment; adapter registered (id 369) | `name` (string, required — person/entity) → `name`, `matched` (bool, scored), `matches` (list), `lists` (list, e.g. OFAC SDN), `match_score`. |

### Candidates for a Noema ("resolve an RWA Economic Object") miner

Keyword search over the live 136-intent list:

| Search | Hits |
|---|---|
| `ECONOMIC` | 1: `MACRO_ECONOMIC_INDICATOR_GENERAL` (31 miners, active) — a macro stat (CPI / policy rate / unemployment / GDP), not an asset |
| `RWA` | **0** |
| `OBJECT` | **0** |
| `TOKEN` | 2: `TOKEN_HOLDER_COUNT_GENERAL` (25, active), `TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL` (31, active) |
| `ASSET` / `RESERVE` | 1: `ASSET_RESERVE_ATTESTATION_GENERAL` (25, active) |
| `RESOL…` | 2: `EVENT_OUTCOME_RESOLUTION_GENERAL` (42, active), `CUSTOMER_TICKET_RESOLUTION_GENERAL` (15, active) |
| `REGISTRY` / `CORPORATE` | 1: `CORPORATE_REGISTRY_LOOKUP_GENERAL` (29, active) |
| `DOCUMENT` | 1: `DOCUMENT_AUTHENTICITY_GENERAL` (20, active) |
| `PRODUCT_AUTH…` | 1: `PRODUCT_AUTHENTICITY_GENERAL` (13, active) |
| `ONCHAIN` | 2: `ONCHAIN_METRIC_VERIFY_GENERAL` (46, active), `ONCHAIN_TX_LOOKUP_GENERAL` (33, active) |
| `CROSS_CHAIN` | 1: `CROSS_CHAIN_STATE_VERIFY_GENERAL` (30, active) |
| `CONTRACT` | 2: `CONTRACT_OBLIGATION_AUDIT_GENERAL` (15, active), `SMART_CONTRACT_AUDIT_GENERAL` (21, registered — see above) |

Detail on the closest candidates (live request → response):

| Intent | Miners / state | Asks | Answers (scored field) |
|---|---|---|---|
| `ASSET_RESERVE_ATTESTATION_GENERAL` | 25 / active | `asset` (tokenized asset: symbol or contract address) | `attested_reserve` (number, micro-units of underlying), `asset`, `block`, `source` |
| `TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL` | 31 / active | `token` (symbol or contract address + chain) | `total_supply` (whole tokens) |
| `EVENT_OUTCOME_RESOLUTION_GENERAL` | 42 / active | `event` (the event/question to resolve) | `outcome` (enum yes/no/unresolved), `resolved_yes` (bool, scored), `winner`, `resolved_at`, `sources` |
| `ONCHAIN_METRIC_VERIFY_GENERAL` | 46 / active | `address`, `block` (int), `chain` (enum: **ethereum, polygon, arbitrum only**), `metric` (balance / tx_count) | `balance_gwei` (scored), `address`, `block`, `chain`, `tx_count` |
| `CROSS_CHAIN_STATE_VERIFY_GENERAL` | 30 / active | `reference`, `chains` | `consistent` (bool, scored), `address`, `status`, `chains`, `summary` |
| `CORPORATE_REGISTRY_LOOKUP_GENERAL` | 29 / active | `company`, `jurisdiction` | `active` (bool, scored), `legal_name`, `registration_id`, `jurisdiction`, `registered_address`, `incorporated` |
| `DOCUMENT_AUTHENTICITY_GENERAL` | 20 / active | `document` (text or link) | `authentic` (bool, scored), `verdict` (enum), `evidence` |
| `PRODUCT_AUTHENTICITY_GENERAL` | 13 / active | `product` (serial / GTIN / listing) | `authentic` (bool, scored), `verdict` (enum), `evidence` |
| `CONTRACT_OBLIGATION_AUDIT_GENERAL` | 15 / active | `contract` (text or link) | `verdict` (enum Compliant/Partially/Non-compliant/Unclear), `obligations`, `clauses`, `summary` |

### Explicit statement

**No canonical intent fits "resolve an RWA Economic Object" as a whole.**
There is no `ECONOMIC_OBJECT_*`, `RWA_*`, or `*_OBJECT_*` intent in the
live 136-intent list or in the bounties catalogue, and a grep of the
catalogue for "economic object" / "real-world asset" / "RWA" returns
nothing. A Noema miner therefore has exactly three routes, in order of
decreasing fit:

1. **Decompose the Economic Object into existing intents** and serve one
   or more of them with exactly their request/response fields — e.g.
   `ASSET_RESERVE_ATTESTATION_GENERAL` (does attested reserve back the
   token?), `TOKEN_HOLDER_COUNT_GENERAL` / `TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL`
   (token facts), `DOCUMENT_AUTHENTICITY_GENERAL` /
   `PRODUCT_AUTHENTICITY_GENERAL` (authenticity verdict on the underlying
   document/asset), `CONTRACT_OBLIGATION_AUDIT_GENERAL` (rights/obligations
   in the instrument), `EVENT_OUTCOME_RESOLUTION_GENERAL` (a yes/no
   resolution question), `ONCHAIN_METRIC_VERIFY_GENERAL` (on-chain balance
   at a block — but only ethereum/polygon/arbitrum; no X Layer, no Base
   Sepolia, no Hedera in the chain enum). Each intent is a separate
   registration surface with its own 5-question validation and epoch
   scoring; the miner's answer must be the intent's fields, not a Noema
   object.
2. **Propose a new intent** under the right prefix (docs: "Proposing a new
   intent"; intent-proposal bond $1 in test USDC, returned when approved or
   rejected). This is **never part of a bounty** — bounties use only intents
   that already exist — so a new-intent Noema miner cannot be a Season II
   bounty entry on that intent.
3. **Serve a `_GENERAL` judgment intent as a catch-all** (e.g.
   `QUESTION_ANSWERING_GENERAL` — but note it is `registered`, no response
   format — or `CONTENT_EXTRACTION_GENERAL` / `FRAUD_DETECTION_GENERAL`
   per the docs' examples). Weak fit, and the answer is still judged
   against that intent's schema, not Noema's.

Note also: `SMART_CONTRACT_AUDIT_GENERAL` looks like the natural home for
"audit the token contract" but is currently **not usable in an on-chain
job** (no response format, lifecycle `registered`); its 21 listed miners
are not evidence of a working market. Do not build a Noema plan on it
until its lifecycle flips to `active` with a schema.

## 6. What is missing for live registration

- [ ] **Intent decision.** No Economic Object intent exists (see §5). Decide: decompose into existing intents, propose a new intent (not bounty-eligible), or enter as an App/Agent that *consumes* miners instead of registering one.
- [ ] **Chain/contract confirmation.** Resolve the Base Sepolia (`0x5a23…ff8`, integrate.telegraphprotocol.com) vs Ethereum Sepolia Diamond (`0x72a7…a08b`, anjoman.ai/dashboard/earn) conflict with a live check of the Addresses page and the integrate console before any tx. The current docs say Ethereum Sepolia; all Season I material says Base Sepolia.
- [ ] **The 4 steps on guide.telegraphprotocol.com.** The guide's "Become a Miner — 4 steps" page body was not extractable via text fetch (JS-driven). The Anjoman docs' 7 steps above are the working substitute, but the guide's exact 4-step framing was not verified.
- [ ] **Miner endpoint.** A public HTTPS service answering the chosen intent(s)' exact request/response fields, with `telegraph.yaml` (unused numeric `id`, unused kebab-case `slug`, per-endpoint `description` + `intents` + `params`, top-level `input_schema`/`output_schema`, `semantics.signal_mapping` + `supported_intents`). Must survive the node's 5-questions-per-intent validation and per-epoch scoring.
- [ ] **Wallet + funds.** Registering wallet (EVM), Sepolia ETH for gas (~<0.001 ETH/tx; 0.01 ETH covers everything per docs), test USDC for the bond ($1 first intent + $0.10/…), fee address for payouts. No bond/stake/fee beyond that on the current Diamond (older notes saying "no bond" are pre-17-Nov).
- [ ] **YAML hosting + hash discipline.** IPFS pin or stable HTTPS; compute SHA-256 from the *served bytes* (Elcaro's IPFS re-serialisation trap); any edit → `updateMiner()` in the same window as deploy.
- [ ] **Pricing decision.** `minPriceUsdc` floor ≥ 10000 ($0.01); effective price is floor × demand multiplier; jobs pay 1 USDC × multiplier regardless. (Elcaro's "immutable price" comment conflicts with the docs' "changeable via `updateMiner`" — verify.)
- [ ] **API-key plan if the endpoint needs auth.** Key installed post-registration via the challenge/sign flow; never in YAML.
- [ ] **Traffic plan.** Only engine-routed `POST /engine/v1/ask` counts as miner volume; direct calls and `/ask/{minerId}` do not. A miner with no demand routed to its intents earns nothing and risks disqualification after 2 unreachable epochs.
- [ ] **Deadline check.** Bounties README states the Season II main submission deadline as **1 December 2026, 23:59 UTC** — i.e. today. Confirm whether a new miner registration is still in scope for Season II before spending the bond/gas.
- [ ] **Unverified in this pass (needs a live-browser check, not a text fetch):** integrate.telegraphprotocol.com's current state; guide.telegraphprotocol.com's 4 miner steps as rendered; anjoman.ai/dashboard/earn flow; whether x402 settlement on the node is currently working (a third-party runbook claims x402 settlement "has failed since 17 November (bounties#214)" — not verified against the node here; the Anjoman API-key/escrow rails are the documented working alternative).
- [ ] **Elcaro server internals not line-read:** `miner/api.py` was read only through its header/docstring and the README/YAML (1300 lines; the text fetch returned the first ~358 lines in degraded form). Enough for the endpoint contract above; the rate-limiter, signing, and `/api/x402/scan` implementations were not fully reviewed.

## Files written

- `research/miner-registration.md` (this file)
- `research/bounties/` — depth-1 clone of `telegraphprotocol/bounties`
  (README, `docs/INTENTS.md`, `docs/INTEGRATION.md`,
  `catalog/intents.json`, `tb`)
- `research/intents-live.json` — full live list, 136 intents with miner counts
- `research/intent-SMART_CONTRACT_AUDIT_GENERAL.json`,
  `research/intent-TOKEN_HOLDER_COUNT_GENERAL.json`,
  `research/intent-SANCTIONS_SCREENING_MATCH_GENERAL.json` — live per-intent records
- `research/elcaro-miner-406.json` — live registration record for Elcaro
- `research/elcaro-telegraph.yaml` — Elcaro's live YAML (SHA-256 verified
  against the on-chain hash `deaa3184…fb0c`)
