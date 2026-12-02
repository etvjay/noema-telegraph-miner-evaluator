# Truth corpus

14 cases. Each file is one miner answer plus the verdict the reference
scorer must produce for it:

```json
{
  "id": "case-a-equivalence",
  "title": "...",
  "intent": "SMART_CONTRACT_AUDIT_GENERAL ...",
  "why": "why this verdict is correct",
  "answer": { "object": {...}, "sources": [...], "evidencePayloads": {...},
              "equivalence": [...], "mandate": {...},
              "decisionReceipt": {...}, "verificationReceipt": {...},
              "previousVersions": [...], "asOf": 1795558800000 },
  "expected": { "overall": "VERIFIED", "decision": "ALLOW",
                "scoreMin": 100, "scoreMax": 100 }
}
```

Run `npm run self-score` to check all 14. Regenerate with
`npm run build-corpus` (deterministic; fixed timestamps, no random).

## Cases

| File | Expected |
|------|----------|
| `case-a-equivalence.json` | VERIFIED / ALLOW / 100 |
| `case-b-similar-not-equivalent.json` | VERIFIED / ALLOW / 100 |
| `case-c-stale-nav-block.json` | VERIFIED / BLOCK / 100 |
| `tampered-evidence-payload.json` | FAILED / BLOCK / 50 |
| `missing-evidence.json` | FAILED / BLOCK / 80 |
| `revoked-attestation.json` | FAILED / BLOCK / 98 |
| `stale-nav-guessed-allow.json` | FAILED / BLOCK / 80 |
| `usdc-vs-usdce.json` | FAILED / BLOCK / 90 |
| `ousg-vs-usdy-vs-rusdy.json` | FAILED / BLOCK / 90 |
| `fake-holders-count.json` | FAILED / BLOCK / 50 |
| `sanctions-hidden-conflict.json` | FAILED / BLOCK / 80 |
| `inferred-as-verified.json` | FAILED / BLOCK / 89 |
| `version-immutability.json` | FAILED / BLOCK / 98 |
| `token-holder-count-correct.json` | VERIFIED / ALLOW / 100 |

`pairs.jsonl` (24 lines) is the LoRA starter set derived from these
cases — 8 pairs per family (TOKEN_HOLDER_COUNT, SANCTIONS_SCREENING_MATCH,
SMART_CONTRACT_AUDIT). See `../ADAPTER-PLAN.md` for the pair rules and
the per-pair mapping.

## Expanded pair corpora (built 2026-12-01)

Generated deterministically by `../scripts/build-pairs.py`
(seed 20261201); regenerate with `python3 ../scripts/build-pairs.py`.

| File | Pairs | Per family |
|---|---|---|
| `pairs-train.jsonl` | 150 | 50 holder / 50 sanctions / 50 audit |
| `pairs-heldout.jsonl` | 30 | 10 / 10 / 10, disjoint entity pools, never trained on |
| `pairs-manifest.json` | 180 entries | family, `teaches` (E-check codes), source case, machine-checkable labelling rule per pair |

All three files are kit shape (`{"prompt","chosen","rejected"}`) except
the manifest, which is metadata only. Verify with
`python3 ../scripts/evaluate.py` (held-out label consistency 30/30,
train 150/150) and `python3 ../scripts/evaluate.py --file pairs-train.jsonl`.

Note: `pairs-manifest.json` lives in this directory, so
`../scripts/self-score.ts` skips non-case JSON files (anything
without `answer`/`expected`) instead of crashing on it.
