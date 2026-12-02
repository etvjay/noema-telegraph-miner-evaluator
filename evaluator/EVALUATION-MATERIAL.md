# Evaluation-material contribution — Anjoman Evaluate

> Status: **prepared, not submitted.** Nothing has been contributed to
> Anjoman Evaluate, no bond has been paid, no round has run. This file
> is the contribution pack for TOKEN_HOLDER_COUNT first, so the
> material can be submitted the moment Jason approves it.

## Why material matters

A hidden competition round (ADAPTER-PLAN.md §4) only runs when the
intent's evaluation pool has enough material, and only when **≥ 5
distinct contributors** have supplied it. TOKEN_HOLDER_COUNT's
pending family adapter (reg 448) is stuck at `awaiting_material` —
that is the block this contribution clears. Contributing material is
separate from registering an adapter: material is judged by the
network, adapters compete on it, and a contributor need not be the
adapter author. Contributing first also buys the strongest position:
our pairs define what "correct" looks like for the family.

## What to contribute (TOKEN_HOLDER_COUNT first)

| Item | File | Count |
|---|---|---|
| Training pairs (kit shape) | `corpus/pairs-train.jsonl` (holder family only) | 50 |
| Held-out pairs (kit shape) | `corpus/pairs-heldout.jsonl` (holder family only) | 10 |
| Seed pairs | `corpus/pairs.jsonl` (holder family only) | 8 |
| Per-pair metadata | `corpus/pairs-manifest.json` | 60 holder entries |
| Generator (provenance) | `scripts/build-pairs.py` | deterministic, seed 20261201 |

Format: one JSON object per line, exactly
`{"prompt", "chosen", "rejected"}` — no extra fields in the pairs
files themselves (the kit's `float_runtime.train_adapter` reads this
shape). The manifest carries the labelling provenance separately:
family, `teaches` (E-check codes), source corpus case, and the
machine-checkable rule the harness verifies.

Labelling rule, in one line: **chosen passes the Noema gates,
rejected fails at least one** — correct count vs fabricated count,
fresh vs stale snapshot, right token+chain vs wrong token
(USDC vs USDC.e), abstention vs fabricated zero, cited vs uncited,
exact vs rounded, independent enumeration vs consistently-hashed
fake, SOURCED vs falsely VERIFIED. Every pair's prompt carries the
evidence the answer may rely on, so the material teaches
evidence-grounding, not prior knowledge.

## How to submit

1. Open Anjoman Evaluate: `anjoman.ai/dashboard/eval`.
2. Select family **TOKEN_HOLDER_COUNT** (never the `_GENERAL`
   intent — registration and material are on the family).
3. Upload the holder-family pairs (train + held-out + seed as one
   contribution, or as separate contributions per the dashboard's
   flow). Keep the held-out 10 labelled as held-out: they must not
   enter any training set, including ours.
4. Confirm the contribution is accepted and visible; record the
   contribution id(s) here when they exist.
5. Recruit or wait for **4 more distinct contributors** — the round
   needs ≥ 5 before it runs. Other contributors' material is scored
   by the same pool; ours competes on quality, not volume.

No bond is needed to contribute material. The $5 test-USDC bond is
for adapter registration only, and only after the training run and
the ≥ 80% held-out bar (see `training/README.md`).

## What counts as good material (and what does not)

- **Good:** pairs grounded in real sources — holder counts verified
  against an RPC/indexer at pair-construction time, with the snapshot
  id and content hash recorded. The 50 holder pairs here are
  programmatically generated templates with fixed counts; they are a
  valid starter, but the strongest material replaces the template
  counts with live-verified counts for real tokens (USDC Base
  Sepolia 986,496 holders, OUSG 53, USDY 1,375 — the miner's
  labelled snapshots — are the first three to verify live).
- **Bad:** pairs where `chosen` is merely the more fluent answer;
  pairs with no evidence in the prompt (they teach prior knowledge,
  not grounding); pairs whose `rejected` answer is correct under a
  different reading (ambiguous labels poison the pool).
- **Never:** a pair that labels an INFERRED claim VERIFIED, asserts
  equivalence on symbol/address alone, or reports a count with no
  source. Those are the exact failures the Noema evaluator exists
  to catch.

## After TOKEN_HOLDER_COUNT

Same pack, same format, for the next two families in target order:

| Order | Family | Incumbent | Bar |
|---|---|---|---|
| 2 | SANCTIONS_SCREENING_MATCH | reg 369 (timidan), 79.31% | beat by ≥ 2 pts and ≥ 70% on a fresh 30-pair sample |
| 3 | SMART_CONTRACT_AUDIT | reg 312 (Truvian), 79.31% | same |

Sanctions material should be grounded in public OFAC SDN / EU
Consolidated / UN lists (list name + score cited in every pair);
audit material needs real vulnerable/clean contract pairs with
correct line numbers. Both are harder to ground than holder counts,
which is why they follow.

## Contribution log

| Date | Family | What was submitted | Contribution id | Status |
|---|---|---|---|---|
| — | — | (nothing yet) | — | prepared, not submitted |
