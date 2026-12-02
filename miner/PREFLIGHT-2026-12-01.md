# Miner Registration — Phase 0 Pre-flight (verified)

**Date/time:** 2026-12-01 15:32–15:34 UTC
**Diamond:** `0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b` (Ethereum Sepolia, chain 11155111)
**RPC used:** `https://ethereum-sepolia-rpc.publicnode.com` (public, no key)
**Tool:** `cast` 1.10.1 (Foundry v1.10.1, commit 7c15a1dd0c, installed on this VM 2026-12-01 via `curl -L https://foundry.paradigm.xyz | bash && foundryup`; previously not present)
**Node:** `https://devnode.telegraphprotocol.com`

**Verdict: PHASE 0 PASSES.** Every check matched its expected value exactly. No wallet, no transaction, no spend, no host provisioning in this run.

## On-chain checks (all free, read-only `cast call`)

| Check | Expected | Actual | Result |
|---|---|---|---|
| `usdcToken()` | `0xcc194e1a843B658526D0D5C431f670028582Ae17` | `0xcc194e1a843B658526D0D5C431f670028582Ae17` | ✅ PASS |
| `machinaToken()` | `0x0000000000000000000000000000000000000000` (zero address) | `0x0000000000000000000000000000000000000000` | ✅ PASS |
| `getTreasury()` | `0xC0A3FB6d3F1f4B54617d29ffbdA4663Af5F96e2e` | `0xC0A3FB6d3F1f4B54617d29ffbdA4663Af5F96e2e` | ✅ PASS |
| `minerBondParams()` | `1000000, 100000, 70000, 9, 172800` | `1000000 [1e6]`, `100000 [1e5]`, `70000 [7e4]`, `9`, `172800 [1.728e5]` | ✅ PASS |
| `quoteMinerBond(2)` | `1100000` in both numbers (= $1.10 test USDC) | `1100000 [1.1e6]`, `1100000 [1.1e6]` | ✅ PASS |
| `isCanonicalIntent("TOKEN_HOLDER_COUNT_GENERAL")` | `true` | `true` | ✅ PASS |
| `isCanonicalIntent("TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL")` | `true` | `true` | ✅ PASS |

This confirms the Diamond discrepancy resolution in `REGISTER-CHECKLIST.md` §0: the Ethereum Sepolia Diamond above is the live one, and the Base Sepolia address `0x5a2324aA18613FAD4e44bDF0d6c73Ec1f6D87ff8` is stale — do not transact on it.

## Live intent state (free reads, devnode)

| Intent | Lifecycle state | Since | Miner count |
|---|---|---|---|
| `TOKEN_HOLDER_COUNT_GENERAL` | `active` (no reasons) | `2026-12-01T12:09:20.622181Z` | 25 |
| `TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL` | `active` (no reasons) | `2026-12-01T12:09:20.625547Z` | 31 |

Both intents are active and scoring, matching the checklist's expected values (25 / 31 miners).

## What is NOT done by this pre-flight

- YAML id `91007` / slug `noema-economic-object` freeness — only confirmable in the Anjoman dashboard (checklist Phase 0.4); not checked here.
- No host provisioned, no wallet created, no funds, no registration transaction.
- Next gate is 🛑 STOP 1 (Jason approves host + wallet + fee address + funding route + Dec 3 deadline) before any Phase 1–3 work.
