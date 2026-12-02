# Registering the Noema Miner — exact steps

> **STATUS: NOT REGISTERED. Nothing on-chain has been done.**
> No transaction has been sent, no YAML has been pinned, no bond has been
> paid, no API key exists for this miner. This document is the runbook for
> doing it later, by hand, after the open items at the bottom are resolved.

Sources: `../research/miner-registration.md` (researched 2026-12-01 by free
reads only) and the current Anjoman docs at
https://anjoman.ai/docs/miners/miner-registration,
https://anjoman.ai/docs/miners/yaml-config,
https://anjoman.ai/docs/protocol/addresses-and-params.
Re-check those pages before any live step — addresses and flows move.

## 0. What is being registered

| Item | Value |
|---|---|
| Miner | Noema Economic Object Miner |
| Slug | `noema-economic-object` |
| Miner id (YAML) | `91007` (no registration 91007 existed at last check; YAML-id freeness must still be confirmed in the dashboard — see step 2) |
| Intents (canonical, active) | `TOKEN_HOLDER_COUNT_GENERAL` (25 miners), `TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL` (31 miners) — counts as of 2026-12-01 |
| Intents deliberately NOT listed | `ASSET_RESERVE_ATTESTATION_GENERAL`, `SANCTIONS_SCREENING_MATCH_GENERAL` (no verified data bundled — fail-closed 503s), `SMART_CONTRACT_AUDIT_GENERAL` (registered, not active — no schema) |
| `minPriceUsdc` (on-chain arg) | `10000` (= $0.01, the floor; 6-decimal units) |
| `on_chain.min_price_usdc` (YAML) | `0.01` (USDC units — same price, different unit; do not confuse the two) |
| Auth | `none` (no API key; the YAML is public, so a key must never go in it) |
| Bond | $1.00 for the first intent + $0.10 for the second = **$1.10 test USDC** |
| YAML (live) | `telegraph.yaml` in this directory, served at https://64-177-224-185.sslip.io/telegraph.yaml. SHA-256 of the served bytes: `1253f3fc9723f2264ffee7c885d61662b67681637025ac39f1e39e739b9a14b4` (base_url https://64-177-224-185.sslip.io, on-chain field descriptions added 2026-12-02 after a devnode rejection of the previous hash). History: `b0a5dbccde1697939a642fd119cd80b1462f153c68b5010a0ac9fe8ca2cd999d` (same base_url, no field descriptions — rejected by the devnode); placeholder base_url (`https://noema-miner.example.com`) hashed to `04290c456c7b5df5aa9728066413c54809257817143b58315197ae63433c7e2e`. Recompute after ANY edit or deploy; the on-chain hash must match the SERVED bytes. |

## 1. ⚠️ Chain / contract discrepancy — resolve BEFORE any transaction

The current Anjoman docs ("Addresses & Parameters", verified on-chain) say
**Ethereum Sepolia (chain 11155111)** with Diamond
`0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b` (deployed block 12151179, new
Diamond from 17 November 2026, replacing
`0x3624EB012B5E998BB57B6bE6C9Cfc9c4bc5eb99b` which no node watches anymore).

Older material — the task brief, Elcaro's Season I docs, and third-party
hackathon notes — says **Base Sepolia** with Diamond
`0x5a2324aA18613FAD4e44bDF0d6c73Ec1f6D87ff8` and registration at
integrate.telegraphprotocol.com. Elcaro's own live record
(`GET /api/miners/406`) shows `registered_at: 2026-11-17T06:35:43Z` — the
day of the new Diamond — while its docs say registered 2026-09-01 on Base
Sepolia. That is consistent with Elcaro having been **migrated onto the new
(Ethereum Sepolia) Diamond on 17 Nov** and its Season I paperwork going stale.

**Do NOT send a registration transaction to the Base Sepolia address on the
strength of the old docs.** Before any live step, re-check
https://anjoman.ai/docs/protocol/addresses-and-params and confirm whether
integrate.telegraphprotocol.com is still the live console or has been
superseded by https://anjoman.ai/dashboard/earn.

Current (Ethereum Sepolia) parameters, per the Anjoman docs:

| Item | Value |
|---|---|
| Diamond | `0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b` |
| Test USDC | `0xcc194e1a843B658526D0D5C431f670028582Ae17` (6 decimals; anyone can `mint`, or the Anjoman faucet) |
| RPC (public, no key) | `https://ethereum-sepolia-rpc.publicnode.com` |
| Node | `https://devnode.telegraphprotocol.com` |
| x402 facilitator | `https://facilitator.x402.rs` |
| Treasury / Diamond owner | `0xC0A3FB6d3F1f4B54617d29ffbdA4663Af5F96e2e` |

## 2. Pre-flight checks (all free, no transaction)

1. **Local tests green:** `npm install && npm test && npm run dry-run`
   (39 tests, 22 dry-run checks at last run).
2. **YAML parses and validates:**
   - `python3 -c "import yaml; yaml.safe_load(open('telegraph.yaml'))"`
   - Paste the YAML into https://anjoman.ai/dashboard/earn — it validates
     the YAML, sandbox-tests every endpoint against the real API, and
     reports pass/fail per endpoint plus warnings. Fix everything it flags
     before proceeding. (The HTTP Validation API's public endpoint answers
     404, so use the web UI.)
   - Confirm each intent is canonical:
     `cast call "$DIAMOND" "isCanonicalIntent(string)(bool)" "TOKEN_HOLDER_COUNT_GENERAL" --rpc-url "$RPC"`
     (and the same for `TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL`).
   - Confirm id `91007` and slug `noema-economic-object` are unused
     (the dashboard checks this; note `GET /api/miners/{id}` looks up by
     **registrationId**, not YAML id, so a 404 there proves nothing about
     YAML-id freeness).
3. **Deploy the service publicly:** a stable public HTTPS URL (VPS behind
   nginx/Caddy + Let's Encrypt, or equivalent). Replace the placeholder
   `base_url: https://noema-miner.example.com` in `telegraph.yaml` with the
   real URL. Serve `GET /telegraph.yaml` byte-for-byte (this service
   already does — verify with `curl -s <url>/telegraph.yaml | sha256sum`).
   The miner must stay reachable: unreachable for an intent in **2 epochs
   in a row** (epoch = 3h on testnet) disqualifies that intent.
4. **Smoke-test the public URL** with the curl examples in `README.md`
   (`/health`, `/token-holders`, `/token-supply`, `/resolve`).

## 3. Compute the YAML hash (SHA-256, not Keccak-256)

Hash the **served bytes**, not your local copy — the integrate wizard
re-serialises an uploaded YAML before pinning to IPFS (strips comments,
reflows fields), so a hash of the uploaded file can differ from the pinned
file. Elcaro lost a registration (id 136) to exactly this mismatch, and now
hosts its YAML as plain HTTPS and hashes the served URL.

```bash
curl -s https://<your-host>/telegraph.yaml | sha256sum
# must equal the hash you will commit on-chain; recompute after ANY edit
```

## 4. Host the YAML

IPFS pin (`ipfs://bafkrei…`) or a stable HTTPS URL. It must stay reachable
as long as you are registered — nodes fetch it at registration and again
whenever they rebuild from on-chain state. Elcaro's approach (plain HTTPS +
hash of served bytes) is the recommended one here, since this service
already serves `/telegraph.yaml` byte-for-byte.

## 5. Register

### Easy path (recommended by the docs)

https://anjoman.ai/dashboard/earn — connect wallet, paste YAML. It
validates the YAML, sandbox-tests endpoints, pins the YAML to IPFS, sends
the `registerMiner` transaction from your wallet, and stores your API key
against your slug (only needed if you later add auth; this miner uses
`auth: none`, so no key is needed).

### Manual path (cast / Foundry)

Prerequisites: a little Sepolia ETH for gas, ~$1.10 test USDC for the bond,
a fee address (EVM wallet for USDC payouts).

```bash
export DIAMOND=0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b
export RPC=https://ethereum-sepolia-rpc.publicnode.com
# ^ VERIFY against https://anjoman.ai/docs/protocol/addresses-and-params first (see §1).

# 1. Dry-run (free): returns the would-be registrationId or the exact revert reason.
cast call "$DIAMOND" \
  "registerMiner(string,bytes32,address,uint256,string[])" \
  "$YAML_URL" "$YAML_HASH" "$FEE_ADDRESS" 10000 \
  '["TOKEN_HOLDER_COUNT_GENERAL","TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL"]' \
  --rpc-url "$RPC"

# 2. Approve the Diamond for the bond in test USDC (amount: quoteMinerBond(2)).
cast call "$DIAMOND" "quoteMinerBond(uint256)(uint256)" 2 --rpc-url "$RPC"
cast send 0xcc194e1a843B658526D0D5C431f670028582Ae17 \
  "approve(address,uint256)" "$DIAMOND" <bond-amount-in-base-units> \
  --rpc-url "$RPC" --private-key "$MINER_PRIVATE_KEY"

# 3. Register.
cast send "$DIAMOND" \
  "registerMiner(string,bytes32,address,uint256,string[])" \
  "$YAML_URL" "$YAML_HASH" "$FEE_ADDRESS" 10000 \
  '["TOKEN_HOLDER_COUNT_GENERAL","TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL"]' \
  --rpc-url "$RPC" --private-key "$MINER_PRIVATE_KEY"
```

The tx emits `MinerRegistered` (`registrationId`, `miner`, `yamlUrl`,
`yamlHash`, `feeAddress`, `minPriceUsdc`, `supportedIntents`). Read it back
with `getMiner(registrationId)`. A relayed variant exists:
`registerMinerFor(miner, …, deadline, signature)` (EIP-712, domain
`name: "Telegraph", version: "1"`); the relayer pays gas only.

**Never put a private key or API key in the YAML, in git, or in chat.**
The Anjoman key in `~/workspace/noema-telegraph-hackathon/.env` belongs to a
different build and must NOT be copied here.

## 6. Wait for activation (~10–15 min)

A node reads the chain at Sepolia's `safe` block, then: fetches your YAML,
verifies the SHA-256 hash, validates it against the schema (including
`intent_mapping`), **asks your miner 5 questions for each intent and grades
the answers** (you go live only once every intent passes), then activates
you in its routing engine.

Verify:

```bash
curl https://devnode.telegraphprotocol.com/api/miners
curl -s https://devnode.telegraphprotocol.com/api/miners/$REGISTRATION_ID
```

`activation_status`: `active` | `pending` (YAML validated, activating;
stays pending until every intent passes validation) | `unreachable` (YAML
URL didn't answer; retried ~5 min, up to 5 attempts) | `rejected`
(terminal — `rejection_reason` says why; fix, then `updateMiner`) |
`superseded` | `deregistered`. Look up **by `registrationId`, not slug** —
by-slug returns whoever currently serves that slug.

## 7. After registration

- **Volume rule (verified):** only engine-routed `POST /engine/v1/ask`
  counts as miner volume. Direct HTTPS to the miner and
  `POST /engine/v1/ask/{minerId}` do NOT count. A miner that is only ever
  called directly earns no miner-track volume.
- **Pricing:** x402 price = `min_price_usdc` × demand multiplier (rolling
  24h volume for the intent: 0–999 → 1.0×; 1k–9,999 → 1.5×; 10k–99,999 →
  2.5×; 100k–999,999 → 5.0×; 1M+ → 10.0×). Revenue split (paid USDC):
  40% miners, 40% evaluators, 20% validators. Miner pay is USDC, claimed
  with `claimMinerEntitlement`.
- **Updating:** `updateMiner(oldRegistrationId, yamlUrl, yamlHash,
  feeAddress, minPriceUsdc, intents[])` — one tx changes YAML, floor price,
  fee address or intents; a **new registrationId is issued** and the bond
  moves with it. Any YAML edit requires `updateMiner()` in the same window
  as the deploy. Only the registering address can update/deregister.
- **Deregistering:** `deregisterMiner(registrationId)` releases the bond;
  withdraw with `withdrawMinerBond()` after 2 days.

## 8. Open items (blocking live registration)

- [ ] Chain/contract confirmation (§1): re-check the Addresses page and
      whether integrate.telegraphprotocol.com is still live vs
      anjoman.ai/dashboard/earn.
- [ ] Public HTTPS host for the miner (currently local-only; `base_url` is
      a placeholder and the service binds 127.0.0.1).
- [ ] YAML id/slug freeness confirmed in the dashboard.
- [ ] Registering wallet + Sepolia ETH for gas + ~$1.10 test USDC bond +
      fee address.
- [ ] Season II deadline check: Jason confirmed Season II closes
      **3 Dec 2026** (2026-12-02); the official timeline page still
      said 1 Dec 2026, 23:59 UTC at last check (2026-12-02 04:49 UTC)
      — confirm on the submission portal before spending the bond/gas.
- [ ] Decide whether the two served intents are enough for the entry, or
      whether reserve/sanctions data should be added first (each needs a
      verified, versioned source snapshot bundled — see README "What is NOT
      done").
