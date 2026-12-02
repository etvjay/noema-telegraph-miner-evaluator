#!/usr/bin/env python3
"""Evaluation harness for the Noema evaluator LoRA adapter.

Two modes:

1. --mode labels (default, works NOW, no model needed): verifies that
   the held-out pairs are correctly labelled *by construction*. For each
   held-out pair it checks the manifest rule: the chosen answer must
   satisfy the rule and the rejected answer must violate it. This is a
   corpus-consistency check — it measures the quality of the labelling
   function (the reference scorer's gates, encoded as rules), NOT the
   accuracy of a trained adapter. It is the only honest number available
   before an adapter exists, and it is reported as such.

2. --mode adapter --adapter <path.safetensors>: scores a trained
   adapter against the held-out 30 pairs through the official kit
   (`telegraph-wasm-baseline`, `adapterbuild lora --score`). Requires
   the kit, the pinned foundation download, and Go 1.25.7+. On this VM
   none of those exist, so this mode exits with the exact command to
   run on the GPU host instead of faking a score.

Bars (ADAPTER-PLAN.md §5): 70% floor to become first canonical
(TOKEN_HOLDER_COUNT); incumbents at 79.31% (SANCTIONS reg 369,
SMART_CONTRACT_AUDIT reg 312) — a challenger must beat them by
>= 2 points on a fresh 30-pair sample AND reach >= 70%.

Also runs the reference scorer's self-score (14 corpus cases) as a
second signal when --with-self-score is given (default on): the
adapter is trained to reproduce the scorer's judgements, so scorer
agreement on the truth corpus is the local proxy for the hidden
competition.

Usage:
  python3 scripts/evaluate.py                       # labels mode, held-out
  python3 scripts/evaluate.py --file pairs-train.jsonl
  python3 scripts/evaluate.py --mode adapter --adapter runs/TOKEN_HOLDER_COUNT/TOKEN_HOLDER_COUNT.safetensors
"""
import argparse
import json
import re
import subprocess
import sys
from collections import Counter, defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
EVAL = HERE.parent
CORPUS = EVAL / "corpus"

FLOOR = 70.0
INCUMBENT = 79.31


def norm(text: str) -> str:
    text = text.lower().replace(",", "")
    return re.sub(r"\s+", " ", text).strip()


def contains(text: str, phrase: str) -> bool:
    """Boundary-aware match on normalised text, so '12483' does not
    match '124830'. A boundary is required only where the phrase
    itself starts/ends with a word character — 'emergencyWithdraw()'
    must match even though it ends in a parenthesis."""
    t, p = norm(text), norm(phrase)
    pre = r"(?<!\w)" if p[:1].isalnum() or p[:1] == "_" else ""
    post = r"(?!\w)" if p[-1:].isalnum() or p[-1:] == "_" else ""
    return re.search(pre + re.escape(p) + post, t) is not None


def rule_passes(rule, chosen: str, rejected: str) -> bool:
    arg = rule["arg"]
    if rule["type"] == "chosen_has":
        return contains(chosen, arg) and not contains(rejected, arg)
    if rule["type"] == "chosen_lacks":
        return not contains(chosen, arg) and contains(rejected, arg)
    raise ValueError(f"unknown rule type {rule['type']!r}")


def load_pairs(filename):
    rows = [json.loads(line) for line in open(CORPUS / filename) if line.strip()]
    for r in rows:
        assert set(r) == {"prompt", "chosen", "rejected"}, f"bad kit shape in {filename}"
    return rows


def labels_mode(filename):
    manifest = json.load(open(CORPUS / "pairs-manifest.json"))
    entries = [e for e in manifest["entries"] if e["file"] == filename]
    rows = load_pairs(filename)
    assert len(entries) == len(rows), "manifest/file length mismatch"
    per_family = defaultdict(lambda: [0, 0])
    failures = []
    for i, (row, entry) in enumerate(zip(rows, entries)):
        ok = rule_passes(entry["rule"], row["chosen"], row["rejected"])
        fam = entry["family"]
        per_family[fam][1] += 1
        if ok:
            per_family[fam][0] += 1
        else:
            failures.append((i, fam, entry["teaches"], entry["rule"]))
    total_ok = sum(v[0] for v in per_family.values())
    total = sum(v[1] for v in per_family.values())
    print(f"== labels mode: {filename} ({total} pairs) ==")
    print("What this measures: corpus label consistency (chosen passes the")
    print("Noema gate, rejected fails it) — NOT trained-adapter accuracy.")
    for fam, (ok, n) in sorted(per_family.items()):
        print(f"  {fam}: {ok}/{n} = {100 * ok / n:.1f}%")
    print(f"  OVERALL: {total_ok}/{total} = {100 * total_ok / total:.1f}%")
    print(f"  Bar: {FLOOR:.0f}% floor (first canonical) / "
          f"{INCUMBENT + 2:.2f}% to dethrone a 79.31% incumbent")
    verdict = "PASS" if 100 * total_ok / total >= FLOOR else "FAIL"
    print(f"  Verdict vs {FLOOR:.0f}% floor: {verdict}")
    if failures:
        print(f"  Label failures ({len(failures)}):")
        for i, fam, teaches, rule in failures:
            print(f"    #{i} {fam} teaches={teaches} rule={rule}")
    return 0 if not failures else 1


def self_score():
    print("== reference scorer self-score (14 truth-corpus cases) ==")
    try:
        r = subprocess.run(["npm", "run", "self-score"], cwd=EVAL,
                           capture_output=True, text=True, timeout=300)
        tail = "\n".join((r.stdout + r.stderr).strip().splitlines()[-6:])
        print(tail)
        return 0 if r.returncode == 0 else 1
    except FileNotFoundError:
        print("npm not found — self-score skipped")
        return 1


def adapter_mode(adapter: str):
    print("== adapter mode ==")
    print(f"Requested adapter: {adapter}")
    print("No trained adapter exists in this repo and this VM has no GPU,")
    print("no torch, no Go, and no telegraph-wasm-baseline kit, so no")
    print("adapter score can be produced here. Do NOT treat the labels-mode")
    print("number above as adapter accuracy.")
    print()
    print("On the GPU host, after training (see training/README.md):")
    print("  ./adapterbuild lora --intent TOKEN_HOLDER_COUNT \\")
    print(f"      --package {adapter} \\")
    print("      --foundation foundation/foundation.json --score \\")
    print("      --engine foundation/foundation_engine.wasm \\")
    print("      --engine-hash 7927d9c8…   # re-confirm from foundation.json")
    print("Then score the same 30 held-out prompts through the runnable")
    print("endpoint and compare ordering accuracy against this harness's")
    print("labels-mode expectation (100% by construction).")
    return 2


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mode", choices=["labels", "adapter"], default="labels")
    ap.add_argument("--file", default="pairs-heldout.jsonl",
                    help="pairs file under corpus/ (labels mode)")
    ap.add_argument("--adapter", help="path to a .safetensors adapter (adapter mode)")
    ap.add_argument("--with-self-score", action="store_true", default=True)
    ap.add_argument("--no-self-score", dest="with_self_score", action="store_false")
    args = ap.parse_args()
    if args.mode == "adapter":
        return adapter_mode(args.adapter or "runs/<FAMILY>/<FAMILY>.safetensors")
    rc = labels_mode(args.file)
    if args.with_self_score:
        rc = self_score() or rc
    return rc


if __name__ == "__main__":
    sys.exit(main())
