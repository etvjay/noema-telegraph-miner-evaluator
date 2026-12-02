# Training the Noema evaluator LoRA adapter

> Status: **corpus + script ready, no adapter trained.** No GPU exists on
> the Muse VM, so no training run was attempted here and no adapter
> file exists. Do not claim otherwise.

## What exists here

| Item | Location |
|---|---|
| Training corpus, 150 pairs (50/family) | `corpus/pairs-train.jsonl` |
| Held-out set, 30 pairs (10/family) | `corpus/pairs-heldout.jsonl` |
| Seed pairs, 24 (untouched) | `corpus/pairs.jsonl` |
| Per-pair metadata (family, teaches, rule) | `corpus/pairs-manifest.json` |
| Corpus generator (deterministic) | `scripts/build-pairs.py` |
| Evaluation harness | `scripts/evaluate.py` |
| Training script (standalone, PEFT) | `training/train.py` |
| Training config | `training/config.yaml` |
| Training wrapper (kit path) | `training/train.sh` |
| Dependencies | `training/requirements.txt` |

## GPU verdict (this VM, checked 2026-12-01)

- `nvidia-smi`: not found. No `/dev/nvidia*`. No torch, no Go.
- 4 CPUs, 7.7 GB RAM (6.6 GB used), 1 GB swap. Python 3.12.3.
- **Training cannot run here.** DeBERTa-v3 Large needs a CUDA GPU
  (≥ 16 GB VRAM recommended for batch 8 + bf16 + gradient checkpointing).

## Where to train

Any CUDA GPU host. The Reed Council work already uses Nebius Token
Factory for inference; training needs a Nebius **GPU** VM (or any cloud
GPU — the script is provider-agnostic). On the GPU host:

```bash
git clone <this repo>            # or copy evaluator/ over
cd noema-telegraph-miner-evaluator/evaluator
bash training/train.sh TOKEN_HOLDER_COUNT
```

That runs, in order: GPU check → pip install → data check → kit clone
+ foundation download → kit training → kit export → `adapterbuild
--score` validation (bit-identical double run, Keccak-256 printed) →
held-out scoring. Repeat with `SANCTIONS_SCREENING_MATCH`, then
`SMART_CONTRACT_AUDIT`.

Expected time (estimate, not a promise): training itself is short —
150 pairs, 3 epochs, effective batch 16 ≈ 30 steps. The slow parts
are the foundation download and the `adapterbuild --score` check
(~13–14 s per 512-token text on CPU; the kit validates on GPU where
available). Budget an hour for the first family end-to-end, mostly
setup.

## Training method

- Foundation: MiniCheck-DeBERTa-v3-Large (pinned rev
  `2f2d01a54fa022a7ffadb76260e1ea8bc88c82bb`), 2-class head.
- Input: (prompt, candidate answer) as premise/hypothesis.
- Score: `logit[1] - logit[0]`. Loss: Bradley-Terry,
  `-log sigmoid(score_chosen - score_rejected)`.
- LoRA rank 8, alpha 16, dropout 0.05, target `query_proj / key_proj /
  value_proj`, classifier head trained. LR 1e-5, 3 epochs, effective
  batch 16, max length 512, warmup 0.1, weight decay 0.01, bf16.
- Held-out bar before registration: **≥ 80%** ordering accuracy on
  the 30 held-out pairs (the competition floor is 70%; 80% leaves
  margin, and incumbents sit at 79.31%).

## Harness results (this VM, no adapter)

- Held-out label consistency: **30/30 = 100.0%** — the corpus is
  correctly labelled by construction (chosen passes the Noema gate,
  rejected fails it). This is **not** adapter accuracy.
- Train label consistency: **150/150 = 100.0%**.
- Reference scorer self-score: **14/14 = 100.0%**.
- Adapter mode (`--mode adapter`) correctly refuses to fake a score
  and prints the exact `adapterbuild` command instead.

## What is still missing for a real trained adapter

1. A GPU host + the kit + the pinned foundation download (none here).
2. A training run per family (see command above).
3. `adapterbuild --score` validation passing bit-identically.
4. A runnable endpoint (`adapterexec` + public HTTPS) kept up until
   registration leaves `pending`.
5. Evaluation material contributed (≥ 5 distinct contributors) —
   see `EVALUATION-MATERIAL.md`.
6. The $5 test-USDC bond + gas, a fee (payout) address, and Jason's
   approval — on-chain, Sepolia, not done here.
7. Scale-up beyond the synthetic corpus: real miner answers labelled
   by the reference scorer against real sources (on-chain counts via
   RPC/indexer, public OFAC/EU/UN lists, real vulnerable/clean
   contract pairs). The 150 pairs are programmatically generated
   templates; they teach the gates' *shape*, and a competitive
   adapter needs hundreds of pairs per family grounded in real data.
   The generator in `scripts/build-pairs.py` is the scaffold for
   that scale-up, not the end of it.
