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
