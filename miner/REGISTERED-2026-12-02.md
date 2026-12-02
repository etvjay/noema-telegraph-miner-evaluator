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
