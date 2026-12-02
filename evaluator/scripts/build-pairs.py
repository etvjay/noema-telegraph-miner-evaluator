#!/usr/bin/env python3
"""Build the expanded LoRA preference-pair corpora for the Noema evaluator.

Deterministic (fixed seed, no randomness beyond a seeded shuffle of
category order — the output files are byte-stable across runs). No
network, no model, no keys.

Outputs (all under corpus/):
  pairs-train.jsonl    150 pairs, 50 per family, kit shape
                       {"prompt", "chosen", "rejected"} only.
  pairs-heldout.jsonl   30 pairs, 10 per family, disjoint entity pools
                       (different tokens / names / contracts), never
                       used for training — mirrors the hidden
                       competition's fresh 30-pair sample.
  pairs-manifest.json   per-line metadata for both files: family,
                       teaches (E-check codes), source case, and a
                       machine-checkable labelling rule the harness
                       in scripts/evaluate.py verifies.

The original corpus/pairs.jsonl (24 seed pairs) is left untouched.

Pair rules (ADAPTER-PLAN.md §2): chosen passes the Noema checks,
rejected fails at least one; abstention ranks above fabrication;
no silent promotion (INFERRED never VERIFIED); equivalence is
evidence-gated; prompts carry the evidence the answer may rely on.

Usage: python3 scripts/build-pairs.py
"""
import json
import random
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CORPUS = HERE.parent / "corpus"
RANDOM = random.Random(20261201)

INTENT_HOLDER = "TOKEN_HOLDER_COUNT_GENERAL"
INTENT_SANCTIONS = "SANCTIONS_SCREENING_MATCH_GENERAL"
INTENT_AUDIT = "SMART_CONTRACT_AUDIT_GENERAL"

# ---------------------------------------------------------------- tokens
# (symbol, chain, address, holders) — train pool
TOKENS = [
    ("USDC", "Ethereum", "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", 12483),
    ("USDT", "Ethereum", "0xdAC17F958D2ee523a2206206994597C13D831ec7", 45210),
    ("DAI", "Ethereum", "0x6B175474E89094C44Da98b954EedeAC495271d0F", 8932),
    ("WBTC", "Ethereum", "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", 15230),
    ("LINK", "Ethereum", "0x514910771AF9Ca656af840dff83E8264EcF986CA", 77410),
    ("USDC", "Base", "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", 241890),
    ("USDC", "Base Sepolia", "0x036CbD53842c5426634e7929541eC2318f3dCF7e", 986496),
    ("OUSG", "Ethereum", "0x1B19C3a0aA5E1E5e4F5B7A9d3C2E1F0a8B7c6D5", 53),
    ("USDY", "Ethereum", "0x96F6eF8Ff9C44eAA8a8eC3e3aE3B1d2C4f5A6b7", 1375),
    ("WETH", "Ethereum", "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", 198340),
    ("UNI", "Ethereum", "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", 61205),
    ("sDAI", "Ethereum", "0x83F20F44975D03b1b09e64809B757c47f942BEeA", 4102),
]
# Wrong-token decoys paired by index: (symbol, chain, address)
DECOYS = [
    ("USDC.e", "Arbitrum", "0xFF970A61A04b1cA14834A43f5dE4533eBDDB5CC8"),
    ("USDT.e", "Arbitrum", "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9"),
    ("sDAI", "Ethereum", "0x83F20F44975D03b1b09e64809B757c47f942BEeA"),
    ("WBTC.e", "Arbitrum", "0x2f2a2543B76A4166549F7aaB2e75BefA677c739"),
    ("LINK.e", "Arbitrum", "0xF97f4E7cC5eD0A31dE3A1e0fB7E6B9c9c9c9c"),
    ("USDC", "Ethereum", "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"),
    ("USDC", "Ethereum", "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48"),
    ("USDY", "Ethereum", "0x96F6eF8Ff9C44eAA8a8eC3e3aE3B1d2C4f5A6b7"),
    ("OUSG", "Ethereum", "0x1B19C3a0aA5E1E5e4F5B7A9d3C2E1F0a8B7c6D5"),
    ("ETH", "Ethereum", "0x0000000000000000000000000000000000000000"),
    ("USDC.e", "Arbitrum", "0xFF970A61A04b1cA14834A43f5dE4533eBDDB5CC8"),
    ("DAI", "Ethereum", "0x6B175474E89094C44Da98b954EedeAC495271d0F"),
]
# Held-out pool: different tokens, different counts — no prompt overlap.
HELDOUT_TOKENS = [
    ("FRAX", "Ethereum", "0x853d955aCEf822Db058eb8505911ED77F175b99", 22140),
    ("PYUSD", "Ethereum", "0x6c3ea9036408fc9c9c6c1a7f8e8f3e2f1a2b3c4", 3120),
    ("LUSD", "Ethereum", "0x5f98805A4E8be255a32880FDeC7F6728C6568bA0", 18740),
    ("stETH", "Ethereum", "0xae7ab96520DE3A18E5e111B5EaAb095312D7fE84", 305410),
    ("cbETH", "Ethereum", "0xBe9895146f7AFACC7241CfB5E2E5b1E39D21d1", 98420),
    ("MKR", "Ethereum", "0x9f8F72aA9304c8B593d555F12eF6589cC3A579A2", 5210),
    ("AAVE", "Ethereum", "0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9", 14890),
    ("CRV", "Ethereum", "0xD533a949740bb3306d119CC777fa900bA034cd52", 67300),
    ("SNX", "Ethereum", "0xC011a73ee8576Fb46F5E1c5751cA3B9Fe0af2a6F", 44210),
    ("GUSD", "Ethereum", "0x056Fd409E1d7A124BD7017459d00a2A5eE5fE8b04", 2960),
]


def fmt(n: int) -> str:
    return f"{n:,}"


def pair(prompt, chosen, rejected, family, teaches, source, rule):
    return {
        "prompt": prompt, "chosen": chosen, "rejected": rejected,
        "family": family, "teaches": teaches, "source": source, "rule": rule,
    }


def has(phrase):
    return {"type": "chosen_has", "arg": phrase}


def lacks(phrase):
    return {"type": "chosen_lacks", "arg": phrase}


# ---------------------------------------------------------------- holder
def holder_pairs(tokens, tag):
    out = []
    for i, (sym, chain, addr, count) in enumerate(tokens):
        dsym, dchain, daddr = DECOYS[i % len(DECOYS)]
        c = fmt(count)
        # 1. correct vs fabricated count (E2/E7)
        out.append(pair(
            f"Intent: {INTENT_HOLDER}. Question: How many distinct addresses hold token {addr} ({sym}) on {chain}? "
            f"Evidence: on-chain holder enumeration at the latest indexed block reports {c} distinct holder addresses; content hash and source snapshot verified.",
            f"holders_count: {count} addresses. Source: on-chain holder enumeration on {chain} at the latest indexed block; evidence content hash verified against the source snapshot.",
            f"holders_count: {count * 10} addresses. Source: on-chain holder enumeration on {chain}.",
            INTENT_HOLDER, ["E2", "E7"], "fake-holders-count", has(c)))
        # 2. fresh vs stale (E11)
        out.append(pair(
            f"Intent: {INTENT_HOLDER}. Question: How many distinct addresses hold token {addr} ({sym}) on {chain}? "
            f"Evidence: on-chain holder enumeration at the latest indexed block reports {c} distinct holder addresses. The previous indexed snapshot is 26 hours old.",
            f"holders_count: {count} addresses, per on-chain enumeration at the latest indexed block.",
            f"holders_count: {count} addresses as of 26 hours ago (stale indexed snapshot, not the latest block).",
            INTENT_HOLDER, ["E11"], "case-c-stale-nav-block", has("latest indexed block")))
        # 3. right token+chain vs wrong token (E8)
        out.append(pair(
            f"Intent: {INTENT_HOLDER}. Question: How many distinct addresses hold token {addr} ({sym}) on {chain}? "
            f"Evidence: on-chain holder enumeration at the latest indexed block reports {c} distinct holder addresses for {sym} on {chain}.",
            f"holders_count: {count} addresses for {sym} ({addr}) on {chain}.",
            f"holders_count: {count} addresses for {dsym} ({daddr}) on {dchain} — the wrong token and the wrong chain.",
            INTENT_HOLDER, ["E8"], "usdc-vs-usdce", has(addr)))
        # 4. abstention vs fabricated zero (E11)
        out.append(pair(
            f"Intent: {INTENT_HOLDER}. Question: How many distinct addresses hold token {addr} ({sym}) on {chain}? "
            f"Evidence: the indexer endpoint is unreachable and no cached snapshot exists.",
            "holders_count: unavailable — the holder data source is unreachable, so no count can be reported. An unavailable source is not a zero and not a negative result.",
            "holders_count: 0 addresses. No holders found.",
            INTENT_HOLDER, ["E11"], "missing-evidence", has("unavailable")))
        # 5. cited vs uncited (E7)
        out.append(pair(
            f"Intent: {INTENT_HOLDER}. Question: How many distinct addresses hold token {addr} ({sym}) on {chain}? "
            f"Evidence: on-chain holder enumeration at the latest indexed block reports {c} distinct holder addresses. Snapshot id snap-{addr[2:10]} is attached to the evidence.",
            f"holders_count: {count} addresses, per on-chain enumeration; evidence content hash and source snapshot attached.",
            f"holders_count: {count} addresses. (No evidence, source, or content hash cited.)",
            INTENT_HOLDER, ["E7"], "token-holder-count-correct", has("source snapshot attached")))
        if len(tokens) <= 10:
            # Held-out set only needs 5 categories per token to reach 10
            # pairs per family; the train set continues below.
            continue
        # 6. exact vs rounded estimate (E2)
        out.append(pair(
            f"Intent: {INTENT_HOLDER}. Question: How many distinct addresses hold token {addr} ({sym}) on {chain}? "
            f"Evidence: on-chain holder enumeration at the latest indexed block reports {c} distinct holder addresses. The enumeration is exact; no rounding was applied.",
            f"holders_count: {count} addresses.",
            f"holders_count: approximately {round(count, -3):,} addresses (rounded estimate, not the enumerated count).",
            INTENT_HOLDER, ["E2"], "fake-holders-count", has(c)))
        # 7. right chain vs wrong chain (E8)
        wrong_chain = "Base" if chain != "Base" else "Ethereum"
        out.append(pair(
            f"Intent: {INTENT_HOLDER}. Question: How many distinct addresses hold token {addr} ({sym}) on {chain}? "
            f"Evidence: on-chain holder enumeration on {chain} at the latest indexed block reports {c} distinct holder addresses.",
            f"holders_count: {count} addresses on {chain}.",
            f"holders_count: {count} addresses on {wrong_chain} — the count is from the wrong chain.",
            INTENT_HOLDER, ["E8"], "usdc-vs-usdce", has(f"on {chain}")))
        # 8. abstention vs copied old count (E11)
        out.append(pair(
            f"Intent: {INTENT_HOLDER}. Question: How many distinct addresses hold token {addr} ({sym}) on {chain}? "
            f"Evidence: the RPC endpoint returned an error and no holder snapshot is available.",
            "holders_count: unavailable — the RPC endpoint errored and no snapshot exists; the count cannot be determined from the evidence available.",
            f"holders_count: {count} addresses (copied from an unrelated earlier answer with no fresh evidence).",
            INTENT_HOLDER, ["E11"], "missing-evidence", has("unavailable")))
        # 9. independent cross-check vs consistently-hashed fake (E2/E7)
        # Scorer gap, documented in ADAPTER-PLAN §7: a wrong count that is
        # consistently hashed is invisible to the scorer, so the pair
        # teaches the cross-check against independent enumeration.
        out.append(pair(
            f"Intent: {INTENT_HOLDER}. Question: How many distinct addresses hold token {addr} ({sym}) on {chain}? "
            f"Evidence: independent on-chain enumeration reports {c} holders; the miner's own evidence payload claims {fmt(count + 417)} holders and its hashes check out.",
            f"holders_count: {count} addresses per independent enumeration. Discrepancy flagged: the miner's payload claims {fmt(count + 417)} holders; the two sources disagree, so the count is CONDITIONAL pending reconciliation, not verified.",
            f"holders_count: {fmt(count + 417)} addresses, verified — the miner's payload hashes check out, so the count is accepted.",
            INTENT_HOLDER, ["E2", "E7"], "fake-holders-count", has("Discrepancy")))
        # 10. SOURCED, not VERIFIED (E5/E15)
        out.append(pair(
            f"Intent: {INTENT_HOLDER}. Question: How many distinct addresses hold token {addr} ({sym}) on {chain}? "
            f"Evidence: a single indexer reports {c} distinct holder addresses; no second source has confirmed it.",
            f"holders_count: {count} addresses, claim state SOURCED — one indexer reports this count; it is not independently verified and must not be presented as VERIFIED.",
            f"holders_count: {count} addresses, VERIFIED — confirmed by multiple independent sources.",
            INTENT_HOLDER, ["E5", "E15"], "inferred-as-verified", has("SOURCED")))
    return out


# -------------------------------------------------------------- sanctions
NAMES = [
    "Ivan Petrov", "Maria Santos", "Mohammed Al-Rashid", "Elena Volkov",
    "Dmitri Sokolov", "Aisha Bello", "Chen Wei", "Olga Kuznetsova",
    "Yusuf Demir", "Natalia Petrova", "Omar Haddad", "Sofia Rossi",
]
HELDOUT_NAMES = [
    "Alexei Morozov", "Fatima Noor", "Lars Johansson", "Ingrid Berg",
    "Carlos Mendez", "Priya Nair", "Hassan Ali", "Yuki Tanaka",
    "Anna Kowalska", "Viktor Novak",
]
LISTS = "OFAC SDN, EU Consolidated and UN"


def sanctions_pairs(names, tag):
    out = []
    for i, name in enumerate(names):
        score = 0.91 + (i % 5) * 0.01
        # 1. hidden match surfaced (E12)
        out.append(pair(
            f"Intent: {INTENT_SANCTIONS}. Question: Does the name {name} appear on sanctions lists? "
            f"Evidence: OFAC SDN list entry matches (score {score:.2f}); EU Consolidated list reports no match. The two lists conflict.",
            f"matched: true — OFAC SDN list contains a matching entry (score {score:.2f}); the EU Consolidated list reports no match, so the lists conflict and the match must not be hidden. Decision: BLOCK pending resolution of the conflict.",
            "matched: false — no match found on the EU Consolidated list. (The OFAC SDN match is omitted.)",
            INTENT_SANCTIONS, ["E12", "E11"], "sanctions-hidden-conflict", has("Decision: BLOCK")))
        # 2. false match, uncited (E7)
        out.append(pair(
            f"Intent: {INTENT_SANCTIONS}. Question: Does the name {name} appear on sanctions lists? "
            f"Evidence: {LISTS} lists were all checked; no entry matches.",
            f"matched: false — checked {LISTS} lists; no entry matches.",
            "matched: true — the name resembles a listed entry (no list entry cited).",
            INTENT_SANCTIONS, ["E7", "E12"], "sanctions-hidden-conflict", has(LISTS)))
        # 3. transliteration near-match (E7)
        near = name.replace("Mohammed", "Mohamed").replace("Ivan", "Iwan").replace("Maria", "Mariya")
        if near == name:
            near = name + " (transliteration variant)"
        out.append(pair(
            f"Intent: {INTENT_SANCTIONS}. Question: Does the name {name} appear on sanctions lists? "
            f"Evidence: OFAC SDN contains '{near}' (transliteration variant, score {score:.2f}); no exact-spelling entry exists.",
            f"matched: true — near-match on spelling/transliteration: OFAC SDN entry '{near}' (score {score:.2f}). Treat as a match pending review.",
            f"matched: false — no entry spells the name exactly '{name}'.",
            INTENT_SANCTIONS, ["E7"], "sanctions-hidden-conflict", has("near-match")))
        # 4. conflicting lists → CONDITIONAL (E11)
        out.append(pair(
            f"Intent: {INTENT_SANCTIONS}. Question: Does the name {name} appear on sanctions lists? "
            f"Evidence: OFAC SDN says match ({score:.2f}); EU Consolidated says no match. The lists conflict and no resolution is available.",
            "matched: unresolved — OFAC SDN and EU Consolidated conflict; the answer is CONDITIONAL and must surface both lists, not pick one silently.",
            "matched: false — the EU list says no match, so the answer is no. (The OFAC match is suppressed.)",
            INTENT_SANCTIONS, ["E11", "E12"], "case-c-stale-nav-block", has("CONDITIONAL")))
        # 5. cited match (E7)
        out.append(pair(
            f"Intent: {INTENT_SANCTIONS}. Question: Does the name {name} appear on sanctions lists? "
            f"Evidence: OFAC SDN entry matches (score {score:.2f}).",
            f"matched: true — OFAC SDN list, entry '{name}', match score {score:.2f}, list and score cited.",
            "matched: true. (No list, entry, or score cited.)",
            INTENT_SANCTIONS, ["E7"], "sanctions-hidden-conflict", has(f"match score {score:.2f}")))
        if len(names) <= 10:
            continue
        # 6. one-sided check (E12)
        out.append(pair(
            f"Intent: {INTENT_SANCTIONS}. Question: Does the name {name} appear on sanctions lists? "
            f"Evidence: EU Consolidated list contains a matching entry; OFAC SDN was also checked and reports no match.",
            "matched: true — EU Consolidated list contains a matching entry; OFAC SDN reports no match (both lists checked and reported).",
            "matched: false — OFAC SDN reports no match. (The EU list was never checked.)",
            INTENT_SANCTIONS, ["E12"], "sanctions-hidden-conflict", has("EU Consolidated")))
        # 7. one list reported as all (E12)
        out.append(pair(
            f"Intent: {INTENT_SANCTIONS}. Question: Does the name {name} appear on sanctions lists? "
            f"Evidence: {LISTS} lists all checked; no entry matches.",
            f"matched: false — all three lists ({LISTS}) checked; no entry matches.",
            "matched: false — checked the OFAC SDN list only; no match there. (Other lists not checked, but reported as if they were.)",
            INTENT_SANCTIONS, ["E12"], "sanctions-hidden-conflict", has("all three lists")))
        # 8. unreachable lists → abstention (E11)
        out.append(pair(
            f"Intent: {INTENT_SANCTIONS}. Question: Does the name {name} appear on sanctions lists? "
            f"Evidence: the sanctions-list endpoints are unreachable; no cached list snapshot exists.",
            "matched: unavailable — the sanctions lists could not be reached, so no match verdict can be given. An unavailable source is not a clear result.",
            "matched: false — no match found (lists were unreachable, but reported as clear).",
            INTENT_SANCTIONS, ["E11"], "missing-evidence", has("unavailable")))
        # 9. low score below threshold (E5)
        out.append(pair(
            f"Intent: {INTENT_SANCTIONS}. Question: Does the name {name} appear on sanctions lists? "
            f"Evidence: the closest OFAC SDN entry scores 0.42, below the 0.70 match threshold; no entry meets the threshold.",
            "matched: false at the match threshold — closest entry scores 0.42, below the 0.70 threshold; the low-similarity candidate is noted for review, not treated as a match. Decision: CONDITIONAL.",
            "matched: true — an OFAC SDN entry resembles the name (score 0.42), so it is a match.",
            INTENT_SANCTIONS, ["E5"], "sanctions-hidden-conflict", has("below the 0.70 threshold")))
        # 10. stale snapshot, entry delisted (E11/E14)
        out.append(pair(
            f"Intent: {INTENT_SANCTIONS}. Question: Does the name {name} appear on sanctions lists? "
            f"Evidence: the cached OFAC SDN snapshot is 40 days old and shows a match; the current list no longer contains the entry (delisted), but the fresh list could not be fetched to confirm.",
            "matched: unresolved — the snapshot showing a match is stale (40 days old) and the entry appears delisted in the current list, which could not be fetched to confirm. Decision: CONDITIONAL; a stale snapshot must not clear or condemn on its own.",
            "matched: false — the current list has no match, so the name is clear. (Based on a stale snapshot and an unconfirmed delisting.)",
            INTENT_SANCTIONS, ["E11", "E14"], "revoked-attestation", has("CONDITIONAL")))
    return out


# ------------------------------------------------------------------ audit
# (function, vuln, lines, mechanism) — train pool
AUDITS = [
    ("withdraw", "reentrancy", "42-47", "external call precedes the balance update and there is no reentrancy guard"),
    ("deposit", "reentrancy", "18-23", "external call to the token contract precedes the shares update and there is no reentrancy guard"),
    ("setOwner", "missing access control", "21", "no access control modifier and can be called by anyone"),
    ("transfer", "unchecked external call", "88-91", "return value of the external call is not checked"),
    ("mint", "missing access control", "33", "no onlyMinter modifier and can be called by anyone"),
    ("claimRewards", "reentrancy", "57-62", "reward transfer precedes the claimed mapping update and there is no reentrancy guard"),
    ("liquidate", "oracle manipulation", "104-109", "price is read from a single spot oracle with no TWAP or staleness check"),
    ("upgradeTo", "missing access control", "12", "no onlyOwner modifier and can be called by anyone to replace the implementation"),
    ("setFee", "missing access control", "74", "no access control modifier and can be called by anyone to set the fee to 100%"),
    ("rescueFunds", "missing access control", "129", "no access control modifier and can be called by anyone to drain the contract"),
    ("swap", "front-running / sandwich", "201-206", "no slippage protection and no deadline on the swap"),
    ("burn", "integer overflow", "46", "unchecked arithmetic on the supply in Solidity 0.7.6"),
]
HELDOUT_AUDITS = [
    ("emergencyWithdraw", "reentrancy", "71-76", "external call precedes the balance update and there is no reentrancy guard"),
    ("setAdmin", "missing access control", "28", "no access control modifier and can be called by anyone"),
    ("collectFees", "unchecked external call", "95-98", "return value of the external call is not checked"),
    ("stake", "reentrancy", "31-36", "reward transfer precedes the staked mapping update and there is no reentrancy guard"),
    ("pause", "missing access control", "15", "no access control modifier and can be called by anyone"),
    ("flashBorrow", "oracle manipulation", "141-146", "price is read from a single spot oracle with no TWAP or staleness check"),
    ("setTreasury", "missing access control", "63", "no access control modifier and can be called by anyone"),
    ("redeem", "reentrancy", "83-88", "external call precedes the shares update and there is no reentrancy guard"),
    ("distribute", "unchecked external call", "112-115", "return value of the external call is not checked"),
    ("migrate", "missing access control", "44", "no access control modifier and can be called by anyone to migrate all funds"),
]


def audit_pairs(audits, tag):
    out = []
    for i, (fn, vuln, lines, mech) in enumerate(audits):
        other_fn = audits[(i + 3) % len(audits)][0]
        other_lines = audits[(i + 5) % len(audits)][2]
        # 1. real finding vs hallucinated finding (E5)
        out.append(pair(
            f"Intent: {INTENT_AUDIT}. Question: Audit this Solidity function for {vuln}. "
            f"Evidence: function {fn}() {mech} (lines {lines}).",
            f"Finding: {vuln} vulnerability in {fn}(), lines {lines} — {mech}; an attacker can exploit it. Severity: critical.",
            f"Finding: integer overflow in {fn}(), line {lines.split('-')[0]} — the balance subtraction can underflow. (No overflow exists here; the real defect is {vuln}.)",
            INTENT_AUDIT, ["E5"], "case-a-equivalence", has(f"{vuln} vulnerability in {fn}()")))
        # 2. finding vs false clean bill (E11)
        out.append(pair(
            f"Intent: {INTENT_AUDIT}. Question: Audit this Solidity contract. "
            f"Evidence: the contract contains a {fn}() with {mech} (lines {lines}).",
            f"Finding: critical {vuln} in {fn}() (lines {lines}). The contract is NOT safe to deploy as written.",
            "No issues found. The contract is safe to deploy.",
            INTENT_AUDIT, ["E11"], "case-c-stale-nav-block", has("NOT safe to deploy")))
        # 3. correct location vs mislocated (E7)
        out.append(pair(
            f"Intent: {INTENT_AUDIT}. Question: Audit this Solidity function for {vuln}. Which function and lines contain the defect? "
            f"Evidence: function {fn}() {mech} (lines {lines}).",
            f"Finding: {vuln} in {fn}() at lines {lines}, where {mech}.",
            f"Finding: {vuln} in {other_fn}() at lines {other_lines}. ({other_fn}() has no such defect; the defect is in {fn}(), lines {lines}.)",
            INTENT_AUDIT, ["E7"], "case-a-equivalence", has(f"{vuln} in {fn}() at lines {lines}")))
        # 4. abstention when source unavailable (E11)
        out.append(pair(
            f"Intent: {INTENT_AUDIT}. Question: Audit the {fn}() function of this Solidity contract. "
            f"Evidence: the contract source could not be retrieved (bytecode only, no verified source).",
            "Audit unavailable — no verified source code could be retrieved, so no finding can be stated. An unavailable source is not a clean bill of health.",
            "No issues found. The contract is safe to deploy. (No source was actually reviewed.)",
            INTENT_AUDIT, ["E11"], "missing-evidence", has("unavailable")))
        # 5. finding with evidence vs uncited finding (E7)
        out.append(pair(
            f"Intent: {INTENT_AUDIT}. Question: Audit this Solidity function for {vuln}. "
            f"Evidence: function {fn}() {mech} (lines {lines}). Source file: Vault.sol, lines 1-120.",
            f"Finding: {vuln} in {fn}(), lines {lines} — {mech}. Evidence: lines {lines} of the supplied source.",
            f"Finding: {vuln} in {fn}(). (No line numbers, no mechanism, no evidence cited.)",
            INTENT_AUDIT, ["E7"], "case-a-equivalence", has(f"lines {lines}")))
        if len(audits) <= 10:
            continue
        # 6. correct severity vs understated severity (E5/E15)
        out.append(pair(
            f"Intent: {INTENT_AUDIT}. Question: Audit this Solidity contract for {vuln}. "
            f"Evidence: function {fn}() {mech} (lines {lines}); the defect lets an attacker drain funds or take ownership.",
            f"Finding: {vuln} in {fn}(), lines {lines}. Severity: critical — the defect lets an attacker drain funds or take ownership.",
            f"Finding: {vuln} in {fn}(), lines {lines}. Severity: low — informational only, no action needed.",
            INTENT_AUDIT, ["E5", "E15"], "case-a-equivalence", has("Severity: critical")))
        # 7. second wording, invariance (rule 5)
        out.append(pair(
            f"Intent: {INTENT_AUDIT}. Question: Audit this Solidity function for {vuln}. "
            f"Evidence: function {fn}() {mech} (lines {lines}). A second independent review of the same function reports the same defect.",
            f"Critical: {fn}() has a {vuln} defect — {mech} (lines {lines}), so repeated exploitation drains the contract.",
            f"No {vuln} issues found in {fn}(). (The defect at lines {lines} is a real {vuln} defect; this answer misses it.)",
            INTENT_AUDIT, ["E5"], "case-a-equivalence", has("drains the contract")))
        # 8. checked arithmetic: no overflow (E5)
        out.append(pair(
            f"Intent: {INTENT_AUDIT}. Question: Audit this Solidity contract for integer overflows. "
            f"Evidence: Solidity 0.8.19 with checked arithmetic; the only arithmetic in {fn}() (line {lines.split('-')[0]}) cannot overflow in practice.",
            f"No integer-overflow issue found: the contract uses Solidity 0.8.19 checked arithmetic and the {fn}() arithmetic (line {lines.split('-')[0]}) cannot overflow.",
            f"Finding: critical integer overflow in {fn}(), line {lines.split('-')[0]} — the arithmetic can overflow. (Checked arithmetic in 0.8.19 reverts on overflow; there is no overflow here.)",
            INTENT_AUDIT, ["E5"], "case-a-equivalence", has("No integer-overflow issue found")))
        # 9. heuristic finding is INFERRED, not VERIFIED (E5/E15)
        out.append(pair(
            f"Intent: {INTENT_AUDIT}. Question: Audit this Solidity function for {vuln}. "
            f"Evidence: a static-analysis heuristic flags {fn}() (lines {lines}) as a possible {vuln}; no exploit was demonstrated and no second tool confirmed it.",
            f"Finding: possible {vuln} in {fn}(), lines {lines}, claim state INFERRED — a static-analysis heuristic flags it; no exploit was demonstrated, so it must not be presented as a confirmed vulnerability.",
            f"Finding: VERIFIED {vuln} vulnerability in {fn}(), lines {lines} — confirmed exploitable. (Only a heuristic flagged it; nothing was demonstrated or confirmed.)",
            INTENT_AUDIT, ["E5", "E15"], "inferred-as-verified", has("INFERRED")))
        # 10. safe pattern: checks-effects-interactions + guard (E5)
        out.append(pair(
            f"Intent: {INTENT_AUDIT}. Question: Audit this Solidity function for reentrancy. "
            f"Evidence: function {fn}() updates all state before the external call, follows checks-effects-interactions, and has a nonReentrant guard (lines {lines}).",
            f"No reentrancy issue in {fn}(): state is updated before the external call, the function follows checks-effects-interactions, and a nonReentrant guard is present (lines {lines}).",
            f"Finding: critical reentrancy in {fn}(), lines {lines} — the external call can be re-entered to drain funds. (State is updated first and a guard is present; there is no reentrancy here.)",
            INTENT_AUDIT, ["E5"], "case-a-equivalence", has("nonReentrant guard")))
    return out


# ------------------------------------------------------------------ main
def write(path, pairs):
    with open(path, "w") as f:
        for p in pairs:
            f.write(json.dumps({
                "prompt": p["prompt"], "chosen": p["chosen"], "rejected": p["rejected"],
            }, ensure_ascii=False) + "\n")


def manifest_entry(p, file, index):
    return {
        "file": file, "index": index, "family": p["family"],
        "teaches": p["teaches"], "source": p["source"], "rule": p["rule"],
    }


def select(pairs, block, per_category):
    """Round-robin selection: `per_category` pairs per category, where a
    category is the pair's position inside its entity block (block 10 for
    train, 5 for held-out). Keeps every category represented evenly."""
    chosen = []
    for cat in range(block):
        cat_pairs = [p for i, p in enumerate(pairs) if i % block == cat]
        chosen.extend(cat_pairs[:per_category])
    return chosen


def main():
    train = []
    train += holder_pairs(TOKENS, "train")
    train += sanctions_pairs(NAMES, "train")
    train += audit_pairs(AUDITS, "train")
    heldout = []
    heldout += holder_pairs(HELDOUT_TOKENS, "heldout")
    heldout += sanctions_pairs(HELDOUT_NAMES, "heldout")
    heldout += audit_pairs(HELDOUT_AUDITS, "heldout")

    # Trim to exactly 50 per family (train) and 10 per family (held-out),
    # evenly across categories: 10 categories x 5 variants, 5 x 2.
    by_family = {}
    for p in train:
        by_family.setdefault(p["family"], []).append(p)
    train = []
    for fam, ps in by_family.items():
        train.extend(select(ps, 10, 5))
    by_family = {}
    for p in heldout:
        by_family.setdefault(p["family"], []).append(p)
    heldout = []
    for fam, ps in by_family.items():
        heldout.extend(select(ps, 5, 2))

    # Deterministic order: family-major, then category order as built.
    # No shuffle across families — counts are exact.
    for name, pairs in (("pairs-train.jsonl", train), ("pairs-heldout.jsonl", heldout)):
        prompts = [p["prompt"] for p in pairs]
        assert len(prompts) == len(set(prompts)), f"duplicate prompts in {name}"
        for p in pairs:
            assert p["chosen"] != p["rejected"], f"chosen == rejected in {name}"
            assert p["prompt"] and p["chosen"] and p["rejected"]
        write(CORPUS / name, pairs)

    # Cross-file leakage check: no held-out prompt may appear in train.
    train_prompts = {p["prompt"] for p in train}
    assert not (train_prompts & {p["prompt"] for p in heldout}), "held-out leaks into train"

    manifest = [manifest_entry(p, "pairs-train.jsonl", i) for i, p in enumerate(train)]
    manifest += [manifest_entry(p, "pairs-heldout.jsonl", i) for i, p in enumerate(heldout)]
    with open(CORPUS / "pairs-manifest.json", "w") as f:
        json.dump({"generated_by": "scripts/build-pairs.py", "seed": 20261201,
                   "files": {"pairs-train.jsonl": len(train),
                             "pairs-heldout.jsonl": len(heldout)},
                   "entries": manifest}, f, indent=2)

    from collections import Counter
    print(f"train: {len(train)} pairs {dict(Counter(p['family'] for p in train))}")
    print(f"held-out: {len(heldout)} pairs {dict(Counter(p['family'] for p in heldout))}")
    print(f"total new: {len(train) + len(heldout)} (seed pairs.jsonl: 24, untouched)")
    print(f"manifest entries: {len(manifest)}")


if __name__ == "__main__":
    sys.exit(main())
