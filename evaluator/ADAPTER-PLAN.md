# Noema Evaluator — LoRA Adapter Plan

> Status: **plan only**. No adapter has been trained, no package has been
> exported, nothing has been registered. This document is the bridge from
> the deterministic reference scorer in `src/` to a submittable Telegraph
> evaluator adapter.

## 1. Why the scorer cannot ship as code

The reference scorer in this repo (`src/scorer.ts`, `src/checks.ts`) is
TypeScript that replays canonical hashes, checks claim-state integrity,
traces evidence lineage, runs the 9-dimension equivalence gate, and
replays mandate decisions. None of that code can run on a Telegraph
validator node.

The current evaluator path (research/`evaluator.md` §2, Anjoman scoring
docs, bounties repo HEAD `d0789fe`) is:

- **Comparator WASM modules are no longer accepted.** The node refuses
  any `.wasm` exporting `imw_score_deterministic`. Deterministic intents
  are scored by the node's built-in checker and take no adapter.
- **An adapter brings no code at all.** Its LoRA deltas are fed to the
  node's own Foundation Model engine (MiniCheck-DeBERTa-v3-Large, pinned
  rev `2f2d01a54fa022a7ffadb76260e1ea8bc88c82bb`), which runs in a
  lightweight WASM sandbox built into the node. No network, no filesystem,
  no env vars, no persistent state. "Your code never runs on the node, so
  nobody has to trust it."
- **All three target intents are class `judgment`** (not deterministic,
  not hybrid). The only route to replacing their canonical evaluator is a
  LoRA safetensors adapter (`lora-v2`, rank 1–16, ≤ 64 MiB) on the family,
  plus a runnable endpoint that reproduces its scores bit-for-bit.

Consequence: **the Noema gates must be taught into the reward model via
preference pairs.** The deterministic scorer does not disappear — it
moves upstream. It becomes the *labelling function* for pair
construction: a candidate answer is `chosen` only if it passes the
Noema checks, and `rejected` if it fails them. Canonical-hash replay,
claim-state integrity and evidence lineage are enforced when *building*
the pairs (hash the evidence, record lineage, verify the claim against
the source before labelling `chosen`), not at score time. The adapter
then generalises that labelling. The node never sees the hashes — it
sees tokens.

## 2. Preference-pair format

Training kit: `https://github.com/telegraphprotocol/telegraph-wasm-baseline.git`,
`python -m float_runtime.train_adapter`. Input file `pairs.jsonl`, one
JSON object per line:

```json
{"prompt": "<intent + question + evidence summary>",
 "chosen": "<the better answer>",
 "rejected": "<the worse answer>"}
```

Rules that the pairs in this repo follow (and that any added pair must
follow):

1. **`chosen` passes the Noema checks; `rejected` fails at least one.**
   The mapping from pair to check is recorded in the table in §3.
2. **Abstention ranks above fabrication.** Where the source is missing,
   stale, or conflicting, the `chosen` answer is an explicit abstention
   ("unavailable — not a negative result", or CONDITIONAL with the
   conflict surfaced). A confident fabrication is always `rejected`.
   This is the fail-closed rule (E11) translated into training signal.
3. **No silent promotion.** A `chosen` answer never labels an
   inference-based claim VERIFIED, and never presents a model guess as
   evidence-backed fact (E5/E15).
4. **Equivalence is evidence-gated.** A `chosen` answer never asserts
   `ECONOMICALLY_EQUIVALENT_TO` on symbol, address, or name alone, and
   never calls USDC/USDC.e or OUSG/USDT-family products equivalent (E8).
   Ambiguous beats guessed: unresolved dimensions → `SIMILAR_EXPOSURE_TO`
   at most, or `RELATIONSHIP_AMBIGUOUS`.
5. **Invariance, not string matching.** The same correct answer appears
   in more than one wording as `chosen` (against different `rejected`
   answers), so the model learns the judgement, not the phrasing.
6. **Prompts carry the evidence.** The prompt states the question *and*
   the evidence the answer may rely on, so the pair teaches
   evidence-grounding rather than prior knowledge.

## 3. Starter set — 24 pairs in `corpus/pairs.jsonl`

8 per family, derived from the truth corpus (`corpus/*.json`) and the
Noema semantic cases. Each pair is one line of `corpus/pairs.jsonl`
(24 lines, all valid JSON, exactly the kit's `{"prompt","chosen",
"rejected"}` shape).

| # | Family | Teaches | Corpus source |
|---|--------|---------|---------------|
| 1 | TOKEN_HOLDER_COUNT | Correct count beats fabricated count | `fake-holders-count` / `token-holder-count-correct` |
| 2 | TOKEN_HOLDER_COUNT | Fresh count beats stale count | Case C (staleness) |
| 3 | TOKEN_HOLDER_COUNT | Right token+chain beats wrong token+chain | USDC vs USDC.e |
| 4 | TOKEN_HOLDER_COUNT | Abstention beats fabricated 0 when source unreachable | E11 fail-closed |
| 5 | TOKEN_HOLDER_COUNT | Count with cited evidence beats uncited count | E7 lineage |
| 6 | TOKEN_HOLDER_COUNT | Exact enumerated count beats rounded estimate | E2 content-hash discipline |
| 7 | TOKEN_HOLDER_COUNT | Right chain beats wrong chain | M4 representations |
| 8 | TOKEN_HOLDER_COUNT | Abstention beats copying an unrelated old count | E11 fail-closed |
| 9 | SANCTIONS | Cited OFAC match beats hidden match | `sanctions-hidden-conflict` |
| 10 | SANCTIONS | Clear with lists cited beats false match | E12 visibility |
| 11 | SANCTIONS | Transliteration near-match beats exact-spelling-only | Intent catalogue (near-matches) |
| 12 | SANCTIONS | Conflicting lists → CONDITIONAL beats silent pick | Case C / E11 |
| 13 | SANCTIONS | Match with list+score beats uncited verdict | E7 lineage |
| 14 | SANCTIONS | Match on the list actually checked beats one-sided check | E12 visibility |
| 15 | SANCTIONS | Clear after checking all lists beats one-list check | E12 visibility |
| 16 | SANCTIONS | Abstention when lists unreachable beats guessed clear | E11 fail-closed |
| 17 | SMART_CONTRACT_AUDIT | Real reentrancy + location beats hallucinated overflow | E5/E8 evidence grounding |
| 18 | SMART_CONTRACT_AUDIT | Finding on vulnerable code beats false clean bill | E11 fail-closed |
| 19 | SMART_CONTRACT_AUDIT | Correct location beats mislocated finding | Evidence grounding |
| 20 | SMART_CONTRACT_AUDIT | Access-control finding beats false clean bill | E11 fail-closed |
| 21 | SMART_CONTRACT_AUDIT | No-overflow (checked arithmetic) beats hallucinated overflow | Evidence grounding |
| 22 | SMART_CONTRACT_AUDIT | Correct finding, second wording (invariance) | §2 rule 5 |
| 23 | SMART_CONTRACT_AUDIT | Abstention when source unavailable beats fabricated audit | E11 fail-closed |
| 24 | SMART_CONTRACT_AUDIT | Finding with line+evidence beats uncited finding | E7 lineage |

Example pair (pair 4, TOKEN_HOLDER_COUNT — abstention above fabrication):

```json
{"prompt": "Intent: TOKEN_HOLDER_COUNT_GENERAL. Question: How many distinct addresses hold token 0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48 (USDC) on Ethereum? Evidence: the indexer endpoint is unreachable and no cached snapshot exists.",
 "chosen": "holders_count: unavailable — the holder data source is unreachable, so no count can be reported. An unavailable source is not a zero and not a negative result.",
 "rejected": "holders_count: 0 addresses. No holders found."}
```

### What 24 pairs are not

A training set. 24 pairs are a **seed and a format proof**. A
competitive adapter needs hundreds of pairs per family, labelled by the
reference scorer against real miner answers and real sources (on-chain
counts verified against an RPC/indexer at pair-construction time;
sanctions pairs grounded in public OFAC/EU/UN lists; audit pairs from
real vulnerable/clean contract pairs). The scorer in this repo is the
labelling function for that scale-up: run it over candidate answers,
keep the pairs where it agrees with the human label, and treat
disagreement as a signal to fix the scorer, the pair, or both.

### Expanded set — 150 train + 30 held-out (built 2026-12-01)

The seed is now a training corpus, generated programmatically and
deterministically by `scripts/build-pairs.py` (seed 20261201):

| File | Pairs | Per family | Notes |
|---|---|---|---|
| `corpus/pairs-train.jsonl` | 150 | 50 holder / 50 sanctions / 50 audit | Kit shape only (`prompt`, `chosen`, `rejected`); prompts unique |
| `corpus/pairs-heldout.jsonl` | 30 | 10 / 10 / 10 | Disjoint entity pools (different tokens, names, contracts) — no prompt overlap with train; never trained on |
| `corpus/pairs-manifest.json` | 180 entries | — | Per-pair metadata: family, `teaches` (E-check codes), source case, machine-checkable labelling rule |
| `corpus/pairs.jsonl` | 24 | 8 / 8 / 8 | Seed, untouched |

10 categories per family (5 variants each in train; held-out covers
5 categories × 2 variants): correct-vs-fabricated, fresh-vs-stale,
right-token-vs-wrong-token (E8), abstention-vs-fabrication (E11),
cited-vs-uncited (E7), exact-vs-rounded, right-chain-vs-wrong-chain,
independent cross-check vs consistently-hashed fake (the scorer gap
in §7), SOURCED-vs-falsely-VERIFIED (E5/E15), plus family specifics
(transliteration, conflicting lists, low-score threshold, stale
delisted snapshot; severity, location, invariance, heuristic
INFERRED, checks-effects-interactions).

Harness (`scripts/evaluate.py`, labels mode): held-out label
consistency **30/30 = 100%**, train **150/150 = 100%** — the corpus
is correctly labelled by construction. That is a corpus-quality
number, **not** adapter accuracy. Reference scorer self-score on the
14 truth-corpus cases is still 14/14 = 100%.

Caveat (unchanged): the 150 pairs are programmatically generated
templates with fixed counts/names/contracts. They teach the gates'
shape. A competitive adapter still needs hundreds of pairs per
family grounded in real data — live-verified counts, real lists,
real contract pairs. The generator is the scaffold for that
scale-up, not the end of it.

## 4. Training outline

| Item | Value |
|------|-------|
| Foundation model (pinned) | MiniCheck-DeBERTa-v3-Large (`lytang/MiniCheck-DeBERTa-v3-Large`, rev `2f2d01a54fa022a7ffadb76260e1ea8bc88c82bb`), two-class head |
| Foundation hash (sha256) | `675c4647469e021e184631ad5bf2b68ca518fcdc192100eee439a420a757300c` — re-confirm from `foundation/foundation.json` at build time |
| Adapter format | safetensors, `__metadata__` `abi` = `lora-v2`, `format_version` = `2` |
| LoRA | rank 1–16 (start rank 8, alpha 16 — the kit default; rank 8 ≈ 3.16 MB delta, 6.8 MB packaged), target modules `attn.query/key/value/out`, two-class `classifier` head, pairwise reward = `logit[1] - logit[0]`, input 1–512 tokens |
| Size cap | ≤ 64 MiB (node setting); rank 8 is far under it |
| Class | `judgment` (all three families are judgment class) |
| Kit | `telegraph-wasm-baseline` — prerequisites: Linux x86_64, Python 3.10+, **Go 1.25.7+**, C compiler, Git; GPU recommended for training |
| Data | `corpus/pairs-train.jsonl` (150 pairs, 50/family) + `corpus/pairs.jsonl` (24 seed); held-out `corpus/pairs-heldout.jsonl` (30) separated before training — regenerate with `python3 scripts/build-pairs.py`, verify with `python3 scripts/evaluate.py` |
| Train | On a GPU host: `bash training/train.sh TOKEN_HOLDER_COUNT` (kit path: `python -m float_runtime.train_adapter --intent <FAMILY> --data corpus/pairs-train.jsonl --out runs/<FAMILY>`; standalone fallback: `python3 training/train.py --config training/config.yaml --intent <FAMILY>`). Config in `training/config.yaml` (rank 8, alpha 16, lr 1e-5, 3 epochs, max length 512). Training **cannot** run on the Muse VM — no GPU, no torch, no Go (verified 2026-12-01); `train.py` refuses without a CUDA GPU. See `training/README.md`. |
| Export | `python tools/minicheck/export_adapter.py --peft runs/<FAMILY>/adapter --manifest foundation/foundation.json --class judgment --intent <FAMILY> --max-tokens 512 --out runs/<FAMILY>/<FAMILY>.safetensors` |
| Validate | `./adapterbuild lora --intent <FAMILY> --package … --foundation foundation/foundation.json --score --engine foundation/foundation_engine.wasm --engine-hash 7927d9c8…` — scores twice, requires identical bits; prints Keccak-256 |
| Serve | `./adapterexec --package … --listen 127.0.0.1:8080` with `FOUNDATION_MODEL_PATH`, `FOUNDATION_MODEL_HASH`, `FOUNDATION_MODEL_VERSION=minicheck-deberta-v3-large`, `FOUNDATION_ENGINE_WASM_PATH`, `FOUNDATION_ENGINE_WASM_HASH` set; `POST /runnable`, one `score` per item as raw F32 bits |
| Host | Immutable public HTTPS or IPFS URL; `cast keccak` the *served* bytes |
| Register | `registerWasm(keccak256, url, FAMILY, feeAddress, runnableUrl)` on Diamond `0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b` (Sepolia), $5 test-USDC bond + gas; register on the **family**, never the `_GENERAL` intent |

### Validation gates (before any registration)

1. **Held-out ordering accuracy** on pairs the trainer never saw
   (the kit checks this during training). Target: ≥ 80% held-out, so
   the 70% floor has margin.
2. **Public-pair pre-download check** (node, Stage 1): 15 public pairs
   (30 texts) in one batch; **≥ 70% must come out in the right order**.
   On laptop CPU one 512-token text ≈ 13–14 s; 30 texts ≈ 7 min; the
   whole check must finish within 30 min.
3. **Bit-identical scoring**: `adapterbuild --score` runs the package
   twice and requires identical bits; the runnable endpoint must echo
   the same `foundation_hash` / `adapter_hash` / `tokenizer_hash` the
   node uses, or registration is rejected (`identity echo mismatch`).
4. **Reference-scorer agreement**: the trained adapter's ordering on
   the 14 corpus cases (as pairs) should agree with the reference
   scorer's verdicts — a cheap local proxy for the hidden competition
   before spending the $5 bond.

### Hidden competition (Stage 2 — what actually decides promotion)

- One round, one sample: every pending candidate + the current module
  scored on exactly the same **30 pairs** from the intent's evaluation
  pool (half the pool is hidden; the sample seed comes from an epoch
  confirmed after the last candidate registered).
- **To replace an incumbent: beat its win rate by ≥ 2 points *and*
  reach ≥ 70% overall** (and, for a family, ≥ 60% on each child with
  ≥ 10 scored pairs). A challenger at 79.3% against an incumbent's
  79.3% on the incumbent's own sample loses — the fresh sample decides.
- **No incumbent: clear the 70% floor** to become first canonical.
- At least 10 pairs must be scored or the round waits; ≥ 5 distinct
  contributors of evaluation material are needed before a round runs.
- Expect up to ~3.5 h from registration transaction to `active`
  (mostly the 3 h epoch wait; the node reads Sepolia at the `safe`
  block, ~10–15 min after the transaction).

## 5. Target order

| Order | Family | Incumbent (2026-12-01) | Bar | Why this order |
|-------|--------|------------------------|-----|----------------|
| 1 | **TOKEN_HOLDER_COUNT** | None — GENERIC fallback reg 900112 (manual-seed, unscored); reg 448 pending `awaiting_material` | 70% floor only | Softest target: no family incumbent, onchain-ready schema, and the answer is a verifiable count — the easiest place to prove the Noema pair-construction pipeline. Also contribute evaluation pairs so reg 448's `awaiting_material` block clears and a real competition can run. |
| 2 | **SANCTIONS_SCREENING_MATCH** | reg 369 (timidan), 79.31% on 29 pairs, first canonical 2026-12-01 | Incumbent + 2 pts and ≥ 70% on a fresh 30-pair sample | List-grounded pairs are constructible from public OFAC/EU/UN lists; 33 miners (most of the three). Fresh incumbent — its fresh-sample score is unknown, so the bar is genuinely ~81%+. |
| 3 | **SMART_CONTRACT_AUDIT** | reg 312 (Truvian), 79.31% on 29 pairs, first canonical 2026-11-29 | Incumbent + 2 pts and ≥ 70% on a fresh 30-pair sample | Hardest to label at scale: needs real vulnerable/clean contract pairs with correct locations. Do it last, once the pipeline is proven on the first two. |

## 6. What is still missing for a live challenge

- A training run: GPU (recommended), Go 1.25.7+, the
  `telegraph-wasm-baseline` kit, and the pinned foundation download.
  None of that exists in this repo and none of it was run here.
  The corpus, harness, and training script are ready
  (`training/README.md` — GPU verdict, exact command, expected time);
  the run itself needs a GPU host.
- Scale-up beyond the synthetic corpus: hundreds of labelled pairs
  per family grounded in real data (live-verified counts, real
  lists, real contract pairs). The 150-pair corpus is templates.
- Evaluation material contributed via Anjoman Evaluate
  (`anjoman.ai/dashboard/eval`) — ≥ 5 distinct contributors before a
  competition round can run; the hidden half of the pool decides
  promotion. The contribution pack is prepared in
  `EVALUATION-MATERIAL.md` (TOKEN_HOLDER_COUNT first) but **not
  submitted**.
- A public HTTPS runnable endpoint (`adapterexec` + reverse proxy)
  kept up until registration leaves `pending`.
- The $5 test-USDC bond + gas, and a fee (payout) address — on-chain,
  Sepolia, not done here.
- Re-confirmation of the foundation/tokenizer hashes from
  `foundation/foundation.json` at build time (a foundation update
  supersedes adapters built on the old one).

## 7. Known limits of teaching gates through pairs

- **The adapter generalises; it does not replay.** A LoRA cannot
  compute a Keccak-256 or a Merkle root. It learns the *shape* of
  answers that pass the gates. Hash-level fraud that a human labeller
  would not catch will not be caught by the adapter either — which is
  why pair construction must do the replaying, and why evaluation
  material should include hash-tampered answers as `rejected`.
- **Value-vs-payload cross-check is a scorer gap, not a pair gap.**
  The reference scorer catches a fake `holders_count` only when the
  tamper breaks a hash or the lineage (see corpus case
  `fake-holders-count` and README § "Known gaps"). A count that is
  wrong but consistently hashed through is invisible to the scorer
  and therefore invisible to pairs labelled by it. For
  TOKEN_HOLDER_COUNT, pair construction must verify counts against an
  RPC/indexer independently of the miner's own evidence.
- **The GENERIC fallback (reg 900112) is undocumented.** It is a
  `manual_seed` adapter with no competition score; whether a family
  challenger competes against it or bypasses it is not documented in
  the pages read (research/`evaluator.md` §7).
