# Noema Miner — REGISTERED 2026-12-02

**Status: REGISTERED on-chain. Activation pending (node has not indexed the registration yet — see §5).**

- Chain: Ethereum Sepolia (11155111), RPC https://ethereum-sepolia-rpc.publicnode.com
- Diamond: `0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b`
- Wallet (registering + fee address): `0xc9360ADa94bBFfE865B09385605D94a66C1E032D`
- Miner: Noema Economic Object Miner, slug `noema-economic-object`, YAML id `91007`
- Intents: `TOKEN_HOLDER_COUNT_GENERAL`, `TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL`
- YAML URL (on-chain): `https://64-177-224-185.sslip.io/telegraph.yaml`
- YAML SHA-256 (served bytes, on-chain): `b0a5dbccde1697939a642fd119cd80b1462f153c68b5010a0ac9fe8ca2cd999d`
- IPFS pin: `ipfs://QmQKgdPPqZeQKuZq2onom8m7EipqX8iYW3d5sTgiYz3yvN` (own kubo node on the VPS; the on-chain `yamlUrl` is the HTTPS URL, per the checklist's primary documented form and the Elcaro-recommended HTTPS + served-bytes-hash approach — the CID content hashes to the same `b0a5dbcc…`)
- `minPriceUsdc`: 10000 ($0.01 floor)
- **Registration ID: 6319**

## 0. Rejection + fix (2026-12-02 ~07:11–07:20 WAT)

The activation watch's first check found the devnode had **REJECTED** registration 6319. Exact reason, verbatim: "YAML schema validation failed: [on_chain.fields.strings.0: description is required on_chain.fields.strings.1: description is required on_chain.fields.integers.0: description is required]. This will NOT be retried: fix the YAML and re-submit the registration with updateMiner()." Both intents `not_queued`, not routable. The miner itself was healthy throughout — purely a YAML schema problem: the three `on_chain.fields` entries (`token_symbol`, `source`, `holders_count`) had no `description`.

Fix applied (same task, no new bond, gas only):
- Added an accurate `description` to each of the three on-chain fields in `miner/telegraph.yaml` and nothing else (id 91007, slug, base_url, intents, minPriceUsdc unchanged).
- New served-bytes SHA-256: `1253f3fc9723f2264ffee7c885d61662b67681637025ac39f1e39e739b9a14b4` (old: `b0a5dbcc…`). Served file verified byte-for-byte identical to local (`diff` clean), health ok.
- New IPFS CID: `QmRRSMjhjZoYjixEtYhnATQaCdWdR6Bcqas8zy8jztnjGZ` (pinned recursive on the VPS kubo node; DHT provider record returns our peer; content hashes to `1253f3fc…`).
- **updateMiner tx `0x900ebbaf34cae375e894de9d8683ede5348e6d286ac8cff615a3ca1f99cbcd20`**, block 12255056, status success, gas 354,467. Dry-run first returned 6319 with no revert and no USDC movement. `updateMiner(6319, "https://64-177-224-185.sslip.io/telegraph.yaml", 0x1253f3fc…, 0xc9360ADa…, 10000, ["TOKEN_HOLDER_COUNT_GENERAL","TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL"])`. The registrationId stays **6319** (the checklist's note about a new id being issued did not apply — dry-run and receipt both confirm 6319). The MinerRegistered event in the receipt carries the new yamlHash `1253f3fc…`.
- `getMiner(6319)` read-back after update: miner, feeAddress, minPriceUsdc 10000, yamlUrl, both intents all match; **yamlHash = `1253f3fc…`** ✅.
- Wallet test USDC still **900,000** ($0.90) — no new bond was taken; only gas (~0.0000000035 ETH at effective gas price 10 wei).
- Devnode re-check ~1 min and ~6 min after the update still showed the OLD record (yaml_hash `b0a5dbcc…`, same rejection text, updated_at 2026-12-02T06:06:28Z) — expected: the node reads the chain at Sepolia's safe block (~10–15 min behind) and had not indexed block 12255056 yet. The activation watch (every 15 min) will pick up the re-validation; the next check after the safe block catches up is the one that matters.

### 0.1 Second rejection — schema fix PASSED, grading failed (2026-12-02 06:27:45Z)

A later devnode check (after the node re-indexed the update) shows the fixed YAML **passed schema validation** — `yaml_hash` now `1253f3fc…` — but activation was **REJECTED again** on grading. Exact reason, verbatim: "failed validation for TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL: no answer to 4 of 4 questions; at most 1 allowed. This will NOT be retried: fix the miner and re-submit the registration with updateMiner()." Grading: holders asked 5 / answered 0 / passed 0; supply asked 4 / answered 0 / passed 0. Devnode warnings, verbatim: "not eligible for TOKEN_HOLDER_COUNT_GENERAL: its intent_mapping for TOKEN_HOLDER_COUNT_GENERAL names endpoint token-holders, which it does not declare as serving TOKEN_HOLDER_COUNT_GENERAL (not routed or scored for it)" and the same for TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL / token-supply.

Note for the next fix: the YAML *does* list `intents: [TOKEN_HOLDER_COUNT_GENERAL]` on the `/token-holders` endpoint and `intents: [TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL]` on `/token-supply` — but `intent_mapping` names the endpoints as bare `token-holders` / `token-supply` while the endpoints declare `path: /token-holders` / `/token-supply`. The node appears to match the intent_mapping endpoint name against the declared path (with leading slash), so the bare names don't resolve and no grading question ever reached the miner. Candidate fix: use the full paths (`/token-holders`, `/token-supply`) in `intent_mapping.endpoint` — verify against the Anjoman YAML docs / a known-good miner YAML before re-submitting with `updateMiner()`. This second rejection is a separate fix from §0 and is NOT covered by this entry; the record below (§5) predates it.

## 1. Pre-flight re-checks (Phase 0, re-run 2026-12-02 ~06:57 UTC, all matched)

| Check | Expected | Actual |
|---|---|---|
| `usdcToken()` | `0xcc194e1a843B658526D0D5C431f670028582Ae17` | ✅ exact match |
| `machinaToken()` | zero address | ✅ `0x000…0000` |
| `getTreasury()` | `0xC0A3FB6d3F1f4B54617d29ffbdA4663Af5F96e2e` | ✅ exact match |
| `minerBondParams()` | `1000000, 100000, 70000, 9, 172800` | ✅ exact match |
| `quoteMinerBond(2)` | `1100000` / `1100000` | ✅ exact match ($1.10) |
| `isCanonicalIntent` HOLDER | `true` | ✅ |
| `isCanonicalIntent` SUPPLY | `true` | ✅ |
| Wallet ETH | ≥ 0.01 | ✅ 0.049992977498788418 ETH (49,992,977,498,788,418 wei) |
| Wallet test USDC (0xcc19…) | ≥ 1,100,000 | ✅ 2,000,000 ($2.00) |
| Diamond USDC allowance | — | 0 (approve needed — see §2) |
| Live YAML SHA-256 | `b0a5dbcc…` | ✅ exact match (served bytes) |
| Miner health | ok | ✅ `status: ok`, slug `noema-economic-object`, both intents |
| Intent lifecycle (devnode) | both active | ✅ HOLDER active (26 miners), SUPPLY active (31 miners) |

## 2. Transactions (STOP 2 approved by Jason in chat 2026-12-02, "Bond and register")

All sends from the registering wallet `0xc9360ADa…`, via `cast send` with the key from `miner/.wallet.key` (never printed, copied, or committed; unset after each use). Total spent: **$1.10 test USDC bond + gas only.**

### 2a. Dry-run (free) — first attempt reverted on allowance, as expected

`cast call registerMiner(...) --from <wallet>` initially reverted with `ERC20: insufficient allowance` (allowance was 0). This confirmed the parameters were otherwise acceptable — no `unsupported intent`, no `below min floor`, no other revert — before any money moved.

### 2b. Approve — tx `0x2c93335869fadbcde5fc9de0e7a27fd7d1741e2d3b7521f55f99d10594b228a5`

- `approve(Diamond, 1100000)` on test USDC `0xcc19…` — exactly the bond amount, no more.
- Status: success (0x1), block `0xbaff08` (12254728).
- Allowance after: 1,100,000.
- Re-dry-run after approve returned would-be registrationId **6319**.

### 2c. Register — tx `0x336272bb2ac69c082fd0e2d57be61379cbba88135c52394c39ef3a1bdfa81dd6`

- `registerMiner("https://64-177-224-185.sslip.io/telegraph.yaml", 0xb0a5dbccde1697939a642fd119cd80b1462f153c68b5010a0ac9fe8ca2cd999d, 0xc9360ADa94bBFfE865B09385605D94a66C1E032D, 10000, ["TOKEN_HOLDER_COUNT_GENERAL","TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL"])`
- Status: success (0x1), block `0xbaff09` (12254729), gas used 125,636 (0x1ea9a4).
- Etherscan Sepolia: https://sepolia.etherscan.io/tx/0x336272bb2ac69c082fd0e2d57be61379cbba88135c52394c39ef3a1bdfa81dd6

## 3. On-chain verification

### Receipt logs (tx 0x336272bb…, status 0x1, block 12254729)

- **MinerRegistered event** (topic `0x7305b0d0…`): indexed `registrationId` = `0x18af` = **6319**, `miner` = `0xc9360ADa…`. Data decodes to: `yamlHash` = `b0a5dbcc…` ✅, `feeAddress` = `0xc9360ADa…` ✅, `minPriceUsdc` = `0x2710` = 10000 ✅, `yamlUrl` = `https://64-177-224-185.sslip.io/telegraph.yaml` ✅, `supportedIntents` = `["TOKEN_HOLDER_COUNT_GENERAL", "TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL"]` ✅.
- Second Diamond event (topic `0x1df17049…`): same registrationId 6319 and miner; carries the same yamlHash + yamlUrl plus a second bytes32 (`0x7acc369d…`, also present in `getMiner` output).
- Two ERC20 Transfer logs (test USDC): wallet → Diamond, `0x10c8e0` = **1,100,000** each log (the bond movement as recorded by the token).
- Bond event (topic `0x48960f76…`): registrationId 6319, amounts `0x10c8e0` / `0x10c8e0`.

### `getMiner(6319)` read-back

Returns the stored record; decoded fields all match what was sent: `miner` = `0xc9360ADa…`, `yamlHash` = `b0a5dbcc…`, `feeAddress` = `0xc9360ADa…`, `minPriceUsdc` = 10000, `yamlUrl` = `https://64-177-224-185.sslip.io/telegraph.yaml`, intents = both canonical intents. (Two additional stored words — `0x100` and bytes32 `0x7acc369d…` — were not decoded against a published struct; they do not affect the verified fields.)

### Balances after registration

- Wallet test USDC: **900,000** ($0.90) — exactly the $1.10 bond left the wallet (2,000,000 → 900,000). ✅
- Wallet ETH: 49,992,977,477,415,318 wei (~0.049993 ETH) — gas for approve + register cost ~0.0000071 ETH total. ✅
- Wallet Circle Sepolia USDC (0x1c7D…): untouched, 20,000,000 ($20.00) — not the bond token.

## 4. What was spent

| Item | Amount |
|---|---|
| Bond (2 intents) | $1.10 test USDC (1,100,000 base units) |
| Gas (approve + register) | ~0.0000071 Sepolia ETH |
| Everything else | $0 — no other transactions |

## 5. Activation status — PENDING (node has not indexed the registration yet)

- Immediately after registration: `GET https://devnode.telegraphprotocol.com/api/miners/6319` → `{"error": "miner registration not found"}`; `/api/miners/6319/validation` → `{"code":"not_found","error":"miner registration not found"}`.
- Re-checked ~5 minutes later: still `not_found` on both endpoints. Current block at that check: 12255009 (registration block 12254729).
- This is **expected, not a failure**: per the checklist, the node reads the chain at Sepolia's `safe` block (~10–15 min behind), then fetches the YAML, verifies the SHA-256, validates the schema, and asks 5 questions per intent, grading the answers. The devnode indexer may also lag beyond the safe block. Keep polling — do not re-register.
- **What to watch:** poll every few minutes:
  - `curl -s https://devnode.telegraphprotocol.com/api/miners/6319`
  - `curl -s https://devnode.telegraphprotocol.com/api/miners/6319/validation`
  - `activation_status`: `active` = live and routable (done — go to Phase 5); `pending` = validating, wait; `unreachable` = YAML URL didn't answer (check host/TLS/YAML URL); `rejected` = terminal, `rejection_reason` says why — fix, then `updateMiner` (do NOT re-register).
- The miner itself is live and healthy throughout (`GET https://64-177-224-185.sslip.io/health` → ok), so activation should proceed once the node catches up.

## 6. Remaining dashboard steps (need a signed-in session — NOT done here)

The Anjoman dashboard flow was not performed by this task (it needs Jason's signed-in dashboard session; this agent has no browser):

- **YAML validation + sandbox test:** https://anjoman.ai/dashboard/earn — paste the final YAML; it validates, sandbox-tests every endpoint, and reports pass/fail per endpoint. The on-chain registration already succeeded, but the dashboard check is the only place that confirms YAML id `91007` / slug `noema-economic-object` freeness and endpoint-by-endpoint sandbox results.
- **IPFS pin via dashboard (optional):** our own kubo pin (CID `QmQKgdPPqZeQKuZq2onom8m7EipqX8iYW3d5sTgiYz3yvN`) is live, but if the dashboard wants a gateway URL or its own pin, re-pin there at registration review.
- **Activation monitoring** (see §5) and, once active, a routed engine ask to confirm volume (paid $0.01 at floor — needs separate approval; do NOT run as part of registration).

## 7. Notes / decisions recorded

- **yamlUrl choice:** the on-chain URL is the HTTPS URL, not `ipfs://…`. The checklist's manual path lists the HTTPS URL first (`or ipfs://…` as the alternative), REGISTER.md §4 recommends the Elcaro approach (plain HTTPS + hash of served bytes, which is exactly what was verified), and the node fetches YAML from `yamlUrl` — HTTPS is the path whose bytes and hash were verified end-to-end. The IPFS CID is recorded above and its content hashes to the same `b0a5dbcc…`.
- **Fee address:** the registering wallet itself (checklist permits this; no cold address was specified).
- **Allowance:** exactly 1,100,000 approved (checklist §3.3 suggests 5,000,000; exact-bond approval is the tighter equivalent and the dry-run + receipt confirm only 1,100,000 moved).
- **No dashboard YAML-id/slug freeness check** was possible without sign-in; the chain accepted the registration with YAML id 91007 inside the YAML content. If the dashboard later reports id/slug taken, the fix is `updateMiner`, not a new registration.
- No other transactions were sent. No keys were printed, copied, or committed. The Base Sepolia Diamond (`0x5a23…`) was never touched.

## 8. Second rejection + fix (2026-12-02 ~07:27–07:50 WAT)

The first fix DID pass schema validation — the devnode then graded the miner and **REJECTED** activation at 06:27:46Z. Exact reason, verbatim: "failed validation for TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL: no answer to 4 of 4 questions; at most 1 allowed. This will NOT be retried: fix the miner and re-submit the registration with updateMiner()." Grading detail: `TOKEN_HOLDER_COUNT_GENERAL` — 0 answers to 5 of 5 questions, 0 passed; `TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL` — 0 answers to 4 of 4 questions, 0 passed. Neither intent routable.

### Root cause (confirmed, with evidence)

The `intent_mapping` named endpoints by **bare name** (`endpoint: token-holders`, `endpoint: token-supply`), but the devnode resolves `intent_mapping.<INTENT>.endpoint` against the **declared endpoint `path`** — the official Anjoman yaml-config docs say exactly that ("Declared endpoint `path` that serves the intent", example `endpoint: /query`), and the devnode's own warnings said the mapping "names endpoint token-holders, which it does not declare as serving TOKEN_HOLDER_COUNT_GENERAL (not routed or scored for it)". The miner was never called at all: devnode record showed `fetch_attempts: 0`, and the miner answers both grading-style POSTs correctly over the public URL (holders 986,496; supply 1,106,567.138893), so this was a routing-declaration defect, not a miner failure. Cross-checks: Elcaro (active miner 406) declares no `intent_mapping` at all; the two intents' contracts (`GET /engine/v1/intents/{intent}`) match our mapping exactly (holders: request token+chain, response holders_count scored; supply: request token, response total_supply scored).

### Fix applied (same task, no new bond, gas only)

- Changed ONLY the two `intent_mapping.endpoint` values in `miner/telegraph.yaml`: `token-holders` → `/token-holders`, `token-supply` → `/token-supply`. Id 91007, slug, base_url, intents, minPriceUsdc, on-chain descriptions unchanged.
- New served-bytes SHA-256: `4858c643eb6f982aec765bc670dcfd76ab2bc54abd9aa029bc9874b36baaaba4` (old: `1253f3fc…`). Served file verified byte-for-byte; health ok; public POSTs re-verified (holders 986,496; supply 1,106,567.138893).
- New IPFS CID: `QmbRstpn1p5kDpwCRAj1qtdhKWj4wSp5KDiJJaqMxvv4KE` (pinned recursive on the VPS kubo node; DHT provider record returns our peer `12D3KooWCyCW7sThMmfdgbH8xatRhiN7m1q63LD2zKB1RZKQAMk3`; `ipfs cat` of the CID hashes to `4858c643…`).
- **updateMiner tx `0xb9960d4bb815757ea0ee0fc5b472639500f8b1e66c1fa2713c36cb582d0431b7`**, block 12255196, status success, gas 256,035. Dry-run first returned 6319 with no revert and no USDC movement. `updateMiner(6319, "https://64-177-224-185.sslip.io/telegraph.yaml", 0x4858c643…, 0xc9360ADa…, 10000, ["TOKEN_HOLDER_COUNT_GENERAL","TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL"])`. RegistrationId stays **6319**. The receipt's MinerRegistered event carries the new yamlHash `4858c643…`.
- `getMiner(6319)` read-back after update: miner, feeAddress, minPriceUsdc 10000, yamlUrl `https://64-177-224-185.sslip.io/telegraph.yaml`, yamlHash `4858c643…`, both intents — all match ✅.
- Wallet test USDC still **900,000** ($0.90) — no new bond was taken; only gas (~0.0000044 ETH).
- Devnode re-check immediately after the update still showed the OLD record (yaml_hash `1253f3fc…`, same rejection text, updated_at 2026-12-02T06:27:45Z) — expected: the node reads the chain at Sepolia's safe block and had not indexed block 12255196 yet. The activation watch (every 15 min, until 12:00 WAT) will pick up the re-validation; the next check after the safe block catches up is the one that matters.

## 9. Third rejection + fix — live Blockscout fallback (2026-12-02 ~08:02–08:30 WAT)

The endpoint-path fix DID reach the miner — the devnode re-graded
`TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL` at 07:01:51Z and **REJECTED**
activation again. Exact reason, verbatim: "failed validation for
TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL: no answer to 4 of 5 questions; at
most 2 allowed. This will NOT be retried: fix the miner and re-submit
the registration with updateMiner()." Grading detail: supply asked 5 /
answered 1 / passed 1; `TOKEN_HOLDER_COUNT_GENERAL` still queued
(position 21 at the time, later `cancelled` when the registration was
updated — it re-queues after re-validation).

### Root cause (confirmed, with evidence — not the routing theory)

The routing fix from §8 was real but not the whole story: the devnode
*was* reaching the miner in this round. Proof is the VPS Caddy access
log (`/var/log/caddy/noema-miner.log`): the devnode's Go client
(`Go-http-client/1.1`, 13.237.89.59) POSTed `/token-supply` 5 times at
07:01:43–45Z — 4× 404 + 1× 200 — exactly matching "asked 5, answered 1".
The same log shows the previous round (06:26:42–06:27:45Z) also reached
the miner: 4× POST `/token-supply` 404 + 5× POST `/token-holders` 404.
(The §8 note claiming `fetch_attempts: 0` meant "never called" was
wrong: that counter does not count grading fetches. The bare-name
endpoint fix was still correct per the Anjoman docs, and the 1 answer
getting through in this round is consistent with routing now working —
but the 404s were never a routing problem.)

The 404s are a **coverage** problem: the miner only answers the 3
labelled registry assets (USDC base-sepolia, OUSG, USDY — all
`snapshot: true`), and the grading questions ask about real ERC-20s
outside that set (the 1 answered question was a registry asset). A
miner that can only answer 3 tokens cannot pass a 5-question grading
round drawn from the live token universe. The supply intent's contract
confirms the shape: request is only `{token}` (symbol or contract
address, "and its chain" — no separate chain param), response is the
single scored field `total_supply` in whole tokens.

### Fix applied (no new bond, gas only)

- **Live Blockscout fallback** (`miner/src/live.ts`, new): when a token
  is not in the labelled registry, the miner resolves it with a live
  read from the public Blockscout v2 API for its chain
  (`/api/v2/tokens/{address}`; symbol/name via `/api/v2/search`).
  Instances in priority order (ethereum first), 8 s per request, ~20 s
  overall deadline. A record counts only as a real ERC-20 with a
  numeric raw `total_supply` and integer `decimals`; EOA / non-token
  contract / null fields / network failure all yield no data.
- Live answers carry `live: true`, `source` = the Blockscout token
  page, `observed_at` = request time — the same source the labelled
  snapshots were observed from once, now read fresh. Registry answers
  are unchanged (`snapshot: true`). **Fail-closed is preserved, not
  weakened:** no Blockscout ERC-20 record still returns the same 404
  `INSUFFICIENT_EVIDENCE` — the miner still never invents a number.
  This is a fresh-evidence read, not a guess: it is *more* honest than
  the Dec-1 snapshot, not less.
- **Request logging** (`miner/src/server.ts`): every intent request now
  logs one JSON line (route, token, chain, status, ms) to the journal,
  so the next grading round's questions are observable — the devnode
  never discloses them, and the previous two diagnoses had to be
  reconstructed from the Caddy log instead.
- `answerHolderCount` / `answerTotalSupply` are now `async` with an
  optional injected fetch (`MINER_LIVE_LOOKUP=0` disables the live
  path); `/resolve` is unchanged (registry-only).
- YAML: only the human-readable descriptions changed (top-level and
  the two endpoint descriptions now state the live fallback);
  id 91007, slug, base_url, intents, minPriceUsdc, on-chain fields
  unchanged.
- Tests: 50/50 pass (was 40/40) — 9 new live tests with a stub fetch
  (USDT/DAI address + symbol resolution, unknown/non-token/throwing
  fetch → null/404) and 1 new server test (unknown token → 404 with
  live lookup off). The unknown-token tests in `miner.test.mjs` now
  pass a throwing fetch to prove offline fail-closed.

### Deploy + public verification (2026-12-02 ~08:25 WAT)

- Rebuilt locally, shipped to `/opt/noema-miner` on the VPS, service
  restarted. One incident: the tarball extraction had reset
  `/opt/noema-miner` to `root:nogroup 2770`, so the `noema` service
  user could not CHDIR into it (systemd `status=200/CHDIR`,
  auto-restart loop). Fixed with `chown -R noema:noema
  /opt/noema-miner`; service active, health ok. Lesson: preserve
  ownership on redeploy (extract as/then chown to `noema`).
- Public checks over `https://64-177-224-185.sslip.io` — all pass:
  health 200; YAML SHA `fd998f7e…` (new); USDC holders 986,496
  (snapshot); OUSG supply 1,106,567.138893 (snapshot); **USDT supply
  80,281,676,136.94473 (live)**; **DAI supply 4,334,717,890.005359
  (live)**; **USDT holders 17,028,237 (live)**; unknown address 404.
- New served-bytes SHA-256:
  `fd998f7e6ed85bccacd4dc19b42c5417df5fff869e7a7663ce224cec4c70c9d9`
  (old: `4858c643…`). New IPFS CID:
  `QmRoStRR6wkyz8aHYrr2pbDRQvvdyMPRWYQF2Mh1HhYN8w` (pinned
  recursive on the VPS kubo node; DHT provider record returns our peer
  `12D3KooWCyCW7sThMmfdgbH8xatRhiN7m1q63LD2zKB1RZKQAMk3`; `ipfs cat`
  of the CID hashes to `fd998f7e…`).
- **updateMiner tx
  `0x519a3dc23ded759e1aaffd95cdd96cf8eca0e23daa688d5f2bd1c845b8bdc0d8`**,
  block 12255373, status success, gas 256,547 (~0.0000033 ETH).
  Dry-run first returned 6319 with no revert. `updateMiner(6319,
  "https://64-177-224-185.sslip.io/telegraph.yaml", 0xfd998f7e…,
  0xc9360ADa…, 10000, ["TOKEN_HOLDER_COUNT_GENERAL",
  "TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL"])`. RegistrationId stays
  **6319**. (Note: the `cast send` call was interrupted by a service
  restart mid-flight; the tx hash was recovered afterwards from the
  Diamond's event logs filtered by registrationId 6319 and confirmed
  with `cast tx` — from = wallet, nonce 5, input carries the new
  yamlHash — and `getMiner(6319)` read-back: miner, feeAddress,
  minPriceUsdc 10000, yamlUrl, yamlHash `fd998f7e…`, both intents —
  all match. No duplicate send was made.)
- Wallet test USDC still **900,000** ($0.90) — no new bond was taken;
  only gas.
- Devnode re-check immediately after the update still showed the OLD
  record (yaml_hash `4858c643…`, same rejection text, updated_at
  2026-12-02T07:01:51Z) — expected: the node reads the chain at
  Sepolia's safe block and had not indexed block 12255373 yet. The
  activation watch (every 15 min, until 12:00 WAT) will pick up the
  re-validation; the next check after the safe block catches up is the
  one that matters.
- GitHub push: see §10 (commit below covers this fix).

## 10. Third fix — GitHub push

- Local commit `1023b70` ("Miner: live Blockscout fallback for grading tokens + request logging"; files: `miner/src/live.ts` + `miner/tests/live.test.mjs` new; `miner/src/miner.ts`, `miner/src/server.ts`, `miner/telegraph.yaml`, `miner/README.md`, `miner/REGISTER-CHECKLIST.md`, `miner/REGISTERED-2026-12-02.md`, `miner/tests/miner.test.mjs`, `miner/tests/server.test.mjs` modified; includes the §0.1 note left uncommitted by the first fix agent).
- Pushed to `etvjay/noema-telegraph-miner-evaluator` via the connector
  push-files procedure (manifest regenerated, `research/bounties`
  gitlink excluded as before; no secrets — `.wallet.key`/`.env` absent).
  New remote head **`61a6a3712f69c70394d6f0ae2b310017411b0341`**,
  verified via `list_commits` + `get_file_contents` of
  `miner/telegraph.yaml` at head (live-fallback descriptions present).
  Manifest 91 files / 1,376,507 bytes; sync record updated (6 entries).
- **Correction (2026-12-02 ~08:20 WAT):** the line above named the
  FIRST push of the third fix. A doc-amend re-push moved the head to
  **`9e446981480cf9f3e195c7dc6b7c3b8e278b73f2`** (same message,
  2026-12-02T07:35:42Z) — that was the head after the third fix. A
  later, separate-thread push (intent-proposal record, "Docs: intent
  proposal ECONOMIC_OBJECT_RESOLUTION_GENERAL blocked — prefix not
  registered") then moved the head to
  `d79629b3d640819b2c077a6e9db9b5ee66d6b6d3` (2026-12-02T07:59:12Z),
  verified via `list_commits`.

## 11. Fourth rejection + fix — CoinGecko symbol resolution + Etherscan holder counts (2026-12-02 ~08:39–08:25 WAT)

Devnode, verbatim: "failed validation for TOKEN_HOLDER_COUNT_GENERAL:
answered 3 of 4; 1 of 4 graded answers scored at least halfway from the
known-bad to the known-good answer; needs 3. This will NOT be retried:
fix the miner and re-submit the registration with updateMiner()."
Grading: holders asked 4, answered 3, graded 4, passed 1, decided
2026-12-02T07:39:15Z, attempts 1, routable false. Supply not graded this
round (state "cancelled", reason "registration is rejected").

### Root cause (confirmed, with evidence — the task's "likely gap" was WRONG)

- The task's hypothesis — that the live Blockscout fallback was added to
  the supply endpoint only — is **wrong**. `answerHolderCount` already
  had the live fallback (`resolveLive` → Blockscout) since the third
  fix. The holders endpoint did answer live tokens; it failed on two
  distinct, measured causes instead.
- Grading questions, recovered from the VPS Caddy access log
  (`/var/log/caddy/noema-miner.log`) + the miner's journald request
  log (the devnode never lists per-question detail — `/validation/detail`,
  `/attempts`, `/questions`, `/engine/v1/miners/6319`,
  `/api/validation/6319` all 404), 2026-12-02 07:38:53–59Z, Go client:
  `trUSD`/ethereum → 200 in 626 ms; `USDC`/ethereum → 200 in 2229 ms;
  `LINK`/ethereum → 200 in 1041 ms; `SAFE`/ethereum → 404 in 8002 ms
  (exactly the 8 s fetch timeout). Public repro of the four questions
  confirmed the same outcomes.
- **Cause (a) — SAFE 404 (coverage):** Blockscout `/api/v2/search` is
  pathologically slow for short, common symbols — timed from the VPS at
  **37.77 s and 93.97 s for "SAFE"** — so it always trips the miner's
  8 s per-request timeout. CoinGecko search answers the same query in
  ~0.07 s, and its best-ranked exact-symbol match is the real Safe
  token (rank 329; the other SAFE coins rank 1158+).
- **Cause (b) — USDC/LINK accuracy:** Blockscout's `holders_count`
  runs systematically above Etherscan for high-traffic tokens. Measured
  2026-12-02 ~07:50–08:00 UTC: USDT 17,026,766 vs 15,479,211 (+10.0%),
  LINK 1,019,415 vs 927,257 (+9.94%), DAI 803,927 vs 746,651 (+7.7%),
  USDC/ethereum 9,626,058 vs 9,233,095 (+4.25%), WETH 3,354,308 vs
  3,325,840 (+0.85%). Small tokens agree within 0.3% (trUSD 562 vs
  561, SAFE 12,278 vs 12,310, USDY 1,379 vs 1,383). The one pass was
  the near-exact trUSD answer; USDC and LINK failed a tight tolerance.
  The devnode's reference is Etherscan-like (the canonical "current
  holders" count), not Blockscout-like — otherwise the Blockscout
  answers would have passed.
- trUSD ambiguity checked: the miner's pick is Tori trUSD
  (`0xd0580192E98eA6CEB9c7b6191Ed2E27560911697`, 562 vs Etherscan 561);
  TrustUSD (`0xDD436a0Dce9244B36599AE7b22f0373b4e33992d`) has only
  267/275 holders — a different magnitude — and CoinGecko's top trUSD
  result is Tori (rank 304). The pick is the prominent token, not a
  first-match accident.
- Registry snapshots verified still correct, so they are unchanged:
  USDC base-sepolia live 987,827 vs snapshot 986,496 (+0.13%); OUSG
  live 53 = snapshot 53; USDY (real registry address
  `0x96F6eF951840721AdBF46Ac996b59E0235CB985C`) live Blockscout 1,379 /
  Etherscan 1,383 vs snapshot 1,375. (An early query of a mistyped
  address `0x96F6…Ad5E00F0c31` returned 0 holders — that was the wrong
  address, not the registry's USDY; do not confuse the two.)
- The new code was live ~12 min before grading (updateMiner block
  12255373 mined 07:26:12Z; grading decided 07:39:15Z), so the failure
  is real accuracy/coverage, not a deploy-window artifact.

### Fix applied (no new bond, gas only)

- `miner/src/live.ts`:
  - `resolveAddressViaCoinGecko`: symbol → contract address via
    CoinGecko (free, keyless): search, then the best-ranked
    exact-symbol coin (lowest non-null `market_cap_rank`; unranked
    sort last; no exact symbol match → null, never a name-only
    guess), then coin detail → the address on the requested chain's
    platform. 429 / no match / testnet chain (no CoinGecko platform)
    → null, and the caller falls back to Blockscout search.
  - `lookupBySymbol` now tries CoinGecko first, then Blockscout
    search. The resolved address is verified against the Blockscout
    token record AND its symbol, so a CoinGecko mis-resolution cannot
    produce a wrong-token answer.
  - `fetchEtherscanHolders` + `parseEtherscanHolders`: holder count
    from the token's Etherscan-family explorer page (stable
    "Holders: N | As at …" string; same layout on basescan, arbiscan,
    etc.). A 0 on the page means the explorer did not load a real
    token record, so 0 is "no data", not an answer.
  - `resolveLiveHolders`: the Blockscout record (which proves the
    token is a real ERC-20) plus an Etherscan-family holder count.
    The ANSWERED count is the Etherscan count when it could be read,
    else the Blockscout count; both readings are carried in the
    result for audit, never silently averaged.
- `miner/src/miner.ts`: `answerHolderCount` uses `resolveLiveHolders`;
  the answer carries `holders_count_etherscan` /
  `holders_count_blockscout` alongside `source` (the URL of the source
  that provided the answered count). Supply is unchanged (Blockscout
  only): total supply is an exact on-chain value, identical across
  indexers (USDT Blockscout 80,281,676,136.94473 = Etherscan
  80,281,676,136.944737).
- Registry snapshots unchanged. Fail-closed preserved: no ERC-20
  record, or no holder count from either source, still 404s
  INSUFFICIENT_EVIDENCE; nothing is cached (addresses are resolved
  per request) and nothing is invented.
- Tests: **59/59 pass (was 50/50)** — 9 new live tests with stub
  fetches (CoinGecko best-rank pick incl. 429 → null and testnet →
  null; Etherscan parse incl. 0 and no-match; SAFE via CoinGecko
  while Blockscout search returns no match; Etherscan-primary,
  Blockscout-fallback, and Blockscout-null-holders cases; the live
  SAFE grading question end to end). One test-stub bug found and
  fixed en route: CoinGecko's search param is `query`, not `q`
  (Blockscout's is `q`).
- YAML: only the human-readable descriptions changed (top-level and
  the /token-holders endpoint description now state CoinGecko
  resolution + Etherscan-family holder counts with Blockscout
  cross-check); id 91007, slug, base_url, intents, minPriceUsdc,
  on-chain fields unchanged.

### Deploy + public verification (2026-12-02 ~08:15 WAT)

- Rebuilt locally, shipped to `/opt/noema-miner` on the VPS (tarball
  `/tmp/noema-miner.tar.gz`, no `.wallet.key`/`.env` — verified),
  service stopped, extracted, `chown -R noema:noema /opt/noema-miner`
  (ownership preserved — no CHDIR restart loop this time), full
  `npm install` (typescript was absent on the VPS), build + test
  **59/59 on the VPS**, service restarted, health ok.
- Public checks over `https://64-177-224-185.sslip.io` — all pass:
  health 200; YAML SHA `01136921…` (new); USDC holders 986,496
  (snapshot); **SAFE holders 12,309 (live, Etherscan; Blockscout
  12,277)** — the grading question that 404'd now answers;
  **trUSD holders 561 (live, Etherscan; Blockscout 562)**;
  **LINK holders 927,269 (live, Etherscan; Blockscout 1,019,426)**;
  **USDC/ethereum holders 9,232,323 (live, Etherscan; Blockscout
  9,625,283)**; USDT holders 15,478,026 (live, Etherscan; Blockscout
  17,025,605); USDT supply 80,281,676,136.94473 (live); OUSG supply
  1,106,567.138893 (snapshot); unknown address 404.
- New served-bytes SHA-256:
  `01136921d0e3d131142019fc1b37eb23e57b37f4d3cccafbffa35c78aadfb054`
  (old: `fd998f7e…`). New IPFS CID:
  `QmR8mH6bsLsEoGnXHUvaYMnFEwtk2xAYwCVPu4zZFnHtia` (pinned
  recursive on the VPS kubo node; `ipfs cat` of the CID hashes to
  `01136921…`; DHT provider record not yet visible at check time —
  re-check later; the yamlUrl is the HTTPS URL, not `ipfs://…`, so
  this does not block re-grading).
- **updateMiner tx
  `0x15806269535a52b08e59e30b570629be0caeb42d130d326421dd687dc0f0e0d8`**,
  block 12255594, status success, gas 256,547. Dry-run first returned
  6319 with no revert. `updateMiner(6319,
  "https://64-177-224-185.sslip.io/telegraph.yaml", 0x01136921…,
  0xc9360ADa…, 10000, ["TOKEN_HOLDER_COUNT_GENERAL",
  "TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL"])`. RegistrationId stays
  **6319**. `getMiner(6319)` read-back confirms yamlHash
  `01136921…`, miner/feeAddress `0xc9360ADa…`, minPriceUsdc 10000,
  yamlUrl, both intents — all match. Wallet test USDC still
  **900,000** ($0.90) — no new bond was taken; only gas.
- Devnode re-check immediately after the update still showed the OLD
  record (yaml_hash `fd998f7e…`, same rejection text, updated_at
  2026-12-02T07:39:21Z) — expected: the node reads the chain at
  Sepolia's safe block and had not indexed block 12255594 yet. The
  activation watch (every 15 min, until 12:00 WAT) will pick up the
  re-grading.

### GitHub push

- Local commit `2a6dc9e` ("Miner: CoinGecko symbol resolution +
  Etherscan holder counts, updateMiner 6319 (4th rejection)"; files:
  `miner/src/live.ts`, `miner/src/miner.ts`, `miner/telegraph.yaml`,
  `miner/tests/live.test.mjs`, `miner/REGISTER-CHECKLIST.md`,
  `miner/REGISTERED-2026-12-02.md` modified).
- Pushed to `etvjay/noema-telegraph-miner-evaluator` via the connector
  push-files procedure (manifest regenerated, `research/bounties`
  gitlink excluded as before; `NOEMA-INFORMATION-OBJECT-PLAN.md`
  excluded — another thread's working plan, not this fix; no secrets —
  `.wallet.key`/`.env` absent). Code-push head
  **`e411171b68bbb294bff492a17361271940066feb`**, verified via
  `list_commits` + `get_file_contents` of `miner/telegraph.yaml` at
  head (CoinGecko + Etherscan-family descriptions present). Manifest
  92 files / 1,415,846 bytes; sync record updated (8 entries).
- A doc-amend push followed to record this push line itself; the
  current head is the amend push (see `list_commits`).

## 12. Task 5 — NVDAON registry entries + symbol disambiguation (2026-12-02 ~12:05–12:20 WAT)

Miner was **active** before this update (both intents approved and routable, decided 10:49:24Z holders / 10:22:37Z supply). This update deploys the NVDAON/NVDAX labelled registry entries and the symbol-disambiguation fix from the Economic Object reframe (plan Task 5). It is a normal post-activation update: a new grading round is expected once the devnode indexes the new YAML hash.

### Deploy (VPS)

- Tarball `/tmp/noema-miner.tar.gz` (40 files, first-party miner source only) **verified by the parent before deploy**: no `.wallet.key`, no `.env`; YAML inside hashes to `78f95beb…`; the 64-hex strings in WALLET.md are public tx hashes; the "private-key" hits in docs are `$MINER_PRIVATE_KEY` shell-variable references, not values.
- Deploy hiccup (fixed, no impact): `ssh-vultr.sh` failed with "Host key verification failed" — the ssh client resolves `~/.ssh/known_hosts` via the passwd entry (`/root/.ssh/known_hosts`, empty) instead of `$HOME` (`/home/hatch/.ssh/known_hosts`, which holds the VPS keys). Fixed by copying the known_hosts file to `/root/.ssh/known_hosts` **after** verifying the server's presented ed25519 fingerprint (`SHA256:k2tyZOmR1Pjw1kk/l9yW5oaYEQTuljh/Ba3GTdmfKjQ`) matches the stored key exactly. Lesson: keep `/root/.ssh/known_hosts` in sync with `/home/hatch/.ssh/known_hosts`, or pass `-o UserKnownHostsFile` explicitly.
- scp'd the tarball to the VPS (SHA `5f5eff6d…` matches local); stopped `noema-miner`; removed `src/ dist/ tests/ fixtures/`; extracted; `chown -R noema:noema` (CHDIR lesson); `npm install`; `npm run build` clean; **tests 66/66 on the VPS** (was 61/61 — new tests cover the disambiguation + NVDAON entries); service restarted, active, health ok. Registry now lists USDC, OUSG, USDY, **NVDAON, NVDAX**.

### Public verification (assistant, over https://64-177-224-185.sslip.io)

- YAML served byte-for-byte, SHA `78f95beb1fdc64b736e17302163d94be1461df409135a76c1e8ad8bb2df52d34`.
- NVDAON by address: holders **7,665** (snapshot), supply **131,301.421295** (snapshot). NVDAX by address: supply **110,303.610088** (snapshot). NVDAON by symbol: holders 7,665 — symbol resolution works for unambiguous symbols.
- **Bare "NVDA" — disambiguation demonstrably fixed:** HTTP **404**, `reason: ambiguous_symbol`, `status: INSUFFICIENT_EVIDENCE`, with **33 candidates** listed (including the Dinari tokenized stock and the impostor that used to be returned, supply 21.86). No candidate's holder count is answered. Before this fix the same query returned the impostor's supply (21.861328).
- USDC holders **986,496** (snapshot, unchanged); OUSG supply **1,106,567.138893** (snapshot, unchanged); unknown token 404.

### IPFS

- New CID **`QmNoDkrUJhi9Yfi9uZbKv5szVRbaRpc4auagMGewJfLHHh`**, pinned recursive on the VPS kubo node; `ipfs cat` hashes back to `78f95beb…`; DHT provider record returns our peer `12D3KooWCyCW7sThMmfdgbH8xatRhiN7m1q63LD2zKB1RZKQAMk3`. (`ipfs dht findprovs` is removed in kubo 0.36 — use `ipfs routing findprovs`.)

### updateMiner (no new bond, gas only)

- Pre-flight: wallet ETH ~0.04999, test USDC **900,000** ($0.90), nonce 7; `getMiner(6319)` raw read-back confirmed the pre-update yamlHash `01136921…`, miner/feeAddress the wallet, minPriceUsdc 10000, yamlUrl correct.
- Dry-run first returned **6319** with no revert. `updateMiner(6319, "https://64-177-224-185.sslip.io/telegraph.yaml", 0x78f95beb…, 0xc9360ADa…, 10000, ["TOKEN_HOLDER_COUNT_GENERAL", "TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL"])`.
- **updateMiner tx `0x48f0aa86008e47ea3391075af13539117637a39540ae93d7da81a6d307fb397c`**, block **12256347**, status success, gas 256,547. Event data confirms yamlHash `78f95beb…`, registrationId 6319, minPriceUsdc 10000, yamlUrl, both intents. RegistrationId stays **6319**.
- Wallet test USDC still **900,000** ($0.90) after the tx — no new bond; only gas. Nonce 7 → 8.
- `getMiner(6319)` read-back confirms yamlHash `78f95beb…`, miner/feeAddress `0xc9360ADa…`, minPriceUsdc 10000.

### Devnode after the update

- Still shows the OLD record at last check (yaml_hash `01136921…`, activation_status **active**, updated_at 2026-12-02T10:49:27Z, holders approved 3/4, supply approved 4/5) — expected safe-block lag; the tx was mined at block 12256347 only minutes before the check. The miner stays **active** on the old record until the new grading round is decided; a new round is expected once the node indexes the new hash. Watch for the re-grading outcome before the Dec 3 submission.

### GitHub push

- Local commit `bb011cb` ("Miner: NVDAON/NVDAX registry entries + ambiguous_symbol disambiguation, updateMiner 6319 (Task 5, post-activation)"; files: `miner/src/live.ts`, `miner/src/miner.ts`, `miner/telegraph.yaml`, `miner/tests/live.test.mjs`, `miner/tests/miner.test.mjs`, `miner/REGISTERED-2026-12-02.md`, `miner/REGISTER-CHECKLIST.md`, `BLOCKERS.md`).
- Pushed to `etvjay/noema-telegraph-miner-evaluator` via the connector push-files procedure (manifest regenerated, 99 files / 1,535,917 bytes; `research/bounties` gitlink excluded as before; no secrets — `.wallet.key`/`.env` absent). Remote head **`8746f755ae20d232b1b06d6d0a9c2e33234fece7`**, verified via `list_commits` + `get_file_contents` of `miner/telegraph.yaml` at head (SHA `78f95beb…`, NVDAON + ambiguity language present).
