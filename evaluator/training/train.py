#!/usr/bin/env python3
"""Train the Noema evaluator LoRA adapter (standalone fallback).

Primary path is the official kit — `python -m float_runtime.train_adapter`
from telegraph-wasm-baseline (see training/train.sh). This script is the
standalone equivalent, so training is reproducible even without the kit:
it fine-tunes MiniCheck-DeBERTa-v3-Large (2-class sequence classifier)
with LoRA + a Bradley-Terry pairwise loss over the preference pairs in
corpus/pairs-train.jsonl.

Model input: MiniCheck is a premise/hypothesis classifier. For a pair,
premise = the pair prompt (intent + question + evidence), hypothesis =
the candidate answer (chosen or rejected). Reward score = logit[1] -
logit[0]; loss = -log sigmoid(score_chosen - score_rejected). The
adapter therefore learns to rank the Noema-passing answer above the
Noema-failing one — the reference scorer's gates (hash replay,
claim-state integrity, evidence lineage, equivalence gate, fail-closed)
are the labelling function; the adapter generalises that labelling.
It cannot compute a hash. See ADAPTER-PLAN.md §7.

Refuses to train without a CUDA GPU (unless --allow-cpu): DeBERTa-v3
Large on CPU is hours per epoch and risks OOM on small hosts. Use
--check-data to validate pairs + config without torch.

Outputs (under the --out dir):
  adapter/            PEFT adapter (adapter_model.safetensors + config)
  training_log.json   per-epoch train loss + held-out ordering accuracy
  heldout_scores.json per-pair chosen/rejected scores on the held-out set

The final submittable artifact is produced by the kit's export step
(train.sh step 4): export_adapter.py repackages the PEFT adapter as
lora-v2 safetensors with the pinned foundation manifest. Do NOT submit
the raw PEFT adapter directly.

Usage:
  python3 training/train.py --check-data
  python3 training/train.py --config training/config.yaml --intent TOKEN_HOLDER_COUNT
"""
import argparse
import json
import math
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
EVAL = HERE.parent
CORPUS = EVAL / "corpus"


def load_config(path):
    import yaml
    with open(path) as f:
        return yaml.safe_load(f)


def load_pairs(path, intent=None):
    rows = [json.loads(line) for line in open(path) if line.strip()]
    for r in rows:
        assert set(r) == {"prompt", "chosen", "rejected"}, f"bad kit shape in {path}"
        assert r["prompt"] and r["chosen"] and r["rejected"]
    if intent:
        rows = [r for r in rows if r["prompt"].startswith(f"Intent: {intent}")]
    return rows


def check_data(cfg):
    train = load_pairs(EVAL / cfg["train_file"], cfg["intent"])
    heldout = load_pairs(EVAL / cfg["heldout_file"], cfg["intent"])
    train_prompts = {r["prompt"] for r in train}
    held_prompts = {r["prompt"] for r in heldout}
    assert len(train_prompts) == len(train), "duplicate prompts in train file"
    assert not (train_prompts & held_prompts), "held-out prompts leak into train"
    print(f"intent: {cfg['intent']}")
    print(f"train pairs: {len(train)} (family-filtered from {cfg['train_file']})")
    print(f"held-out pairs: {len(heldout)} (never trained on)")
    print(f"lora r={cfg['lora']['r']} alpha={cfg['lora']['alpha']} "
          f"target={cfg['lora']['target_modules']}")
    print(f"epochs={cfg['training']['epochs']} lr={cfg['training']['learning_rate']} "
          f"batch={cfg['training']['per_device_batch_size']}x{cfg['training']['gradient_accumulation_steps']} "
          f"max_len={cfg['training']['max_length']}")
    print("data check: OK")
    return 0


def train(cfg, args):
    # GPU gate BEFORE importing torch, so a GPU-less host gets a clean
    # refusal instead of a ModuleNotFoundError for torch.
    import shutil
    import subprocess
    gpu = False
    if shutil.which("nvidia-smi"):
        try:
            subprocess.run(["nvidia-smi", "-L"], capture_output=True,
                           check=True, timeout=30)
            gpu = True
        except Exception:
            gpu = False
    if not gpu and not args.allow_cpu:
        print("ERROR: no CUDA GPU detected (nvidia-smi missing or no device).")
        print("Training DeBERTa-v3 Large on CPU is not viable on this host")
        print("(hours per epoch, OOM risk). Run on a GPU host — see")
        print("training/README.md — or pass --allow-cpu to proceed anyway")
        print("(not recommended).")
        return 2
    if not gpu:
        print("WARNING: training on CPU (--allow-cpu). Expect it to be very slow.")

    import torch
    from torch.utils.data import DataLoader, Dataset
    from transformers import (AutoModelForSequenceClassification,
                              AutoTokenizer, get_linear_schedule_with_warmup)
    from peft import LoraConfig, get_peft_model

    device = "cuda" if torch.cuda.is_available() else "cpu"
    if device == "cpu" and not args.allow_cpu:
        print("ERROR: torch reports no CUDA device. Aborting.")
        return 2

    torch.manual_seed(cfg["training"]["seed"])
    t = cfg["training"]
    out_dir = Path(args.out or cfg["output"]["dir"])
    out_dir.mkdir(parents=True, exist_ok=True)

    print(f"loading foundation {cfg['foundation_model']} rev {cfg['foundation_revision']}")
    tok = AutoTokenizer.from_pretrained(cfg["foundation_model"],
                                        revision=cfg["foundation_revision"])
    model = AutoModelForSequenceClassification.from_pretrained(
        cfg["foundation_model"], revision=cfg["foundation_revision"],
        num_labels=2, torch_dtype=torch.bfloat16 if t["bf16"] and device == "cuda" else torch.float32)
    lora_cfg = LoraConfig(
        r=cfg["lora"]["r"], lora_alpha=cfg["lora"]["alpha"],
        lora_dropout=cfg["lora"]["dropout"],
        target_modules=cfg["lora"]["target_modules"],
        modules_to_save=["classifier"] if cfg["lora"]["train_classifier_head"] else None,
        task_type="SEQ_CLS")
    model = get_peft_model(model, lora_cfg)
    model.print_trainable_parameters()
    model.to(device)

    def encode(premise, hypothesis):
        return tok(premise, hypothesis, truncation=True,
                   max_length=t["max_length"], padding="max_length",
                   return_tensors="pt")

    class PairDataset(Dataset):
        def __init__(self, rows):
            self.rows = rows
        def __len__(self):
            return len(self.rows)
        def __getitem__(self, i):
            r = self.rows[i]
            return (encode(r["prompt"], r["chosen"]),
                    encode(r["prompt"], r["rejected"]))

    def collate(batch):
        def stack(items, key):
            return torch.cat([it[key] for it in items], dim=0)
        chosen, rejected = zip(*batch)
        return {
            "chosen_input_ids": stack(chosen, "input_ids"),
            "chosen_attention_mask": stack(chosen, "attention_mask"),
            "rejected_input_ids": stack(rejected, "input_ids"),
            "rejected_attention_mask": stack(rejected, "attention_mask"),
        }

    def score(input_ids, attention_mask):
        logits = model(input_ids=input_ids,
                       attention_mask=attention_mask).logits
        return logits[:, 1] - logits[:, 0]

    train_rows = load_pairs(EVAL / cfg["train_file"], cfg["intent"])
    held_rows = load_pairs(EVAL / cfg["heldout_file"], cfg["intent"])
    loader = DataLoader(PairDataset(train_rows),
                        batch_size=t["per_device_batch_size"],
                        shuffle=True, collate_fn=collate)
    opt = torch.optim.AdamW(model.parameters(), lr=t["learning_rate"],
                            weight_decay=t["weight_decay"])
    total_steps = len(loader) * t["epochs"] // t["gradient_accumulation_steps"]
    sched = get_linear_schedule_with_warmup(
        opt, int(total_steps * t["warmup_ratio"]), total_steps)

    def heldout_accuracy():
        model.eval()
        correct = 0
        scores = []
        with torch.no_grad():
            for r in held_rows:
                c = encode(r["prompt"], r["chosen"])
                j = encode(r["prompt"], r["rejected"])
                sc = score(c["input_ids"].to(device),
                           c["attention_mask"].to(device)).item()
                sr = score(j["input_ids"].to(device),
                           j["attention_mask"].to(device)).item()
                scores.append({"prompt": r["prompt"], "chosen_score": sc,
                               "rejected_score": sr, "correct": sc > sr})
                correct += int(sc > sr)
        model.train()
        return correct / max(len(held_rows), 1), scores

    log = {"intent": cfg["intent"], "epochs": []}
    step = 0
    for epoch in range(t["epochs"]):
        model.train()
        epoch_loss, batches = 0.0, 0
        opt.zero_grad()
        for bi, batch in enumerate(loader):
            batch = {k: v.to(device) for k, v in batch.items()}
            with torch.autocast("cuda", dtype=torch.bfloat16,
                                enabled=t["bf16"] and device == "cuda"):
                sc = score(batch["chosen_input_ids"], batch["chosen_attention_mask"])
                sr = score(batch["rejected_input_ids"], batch["rejected_attention_mask"])
                loss = torch.nn.functional.logsigmoid(sc - sr).neg().mean()
            (loss / t["gradient_accumulation_steps"]).backward()
            epoch_loss += loss.item()
            batches += 1
            if (bi + 1) % t["gradient_accumulation_steps"] == 0:
                torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                opt.step()
                sched.step()
                opt.zero_grad()
                step += 1
        acc, _ = heldout_accuracy()
        print(f"epoch {epoch + 1}/{t['epochs']}: loss={epoch_loss / batches:.4f} "
              f"held-out ordering accuracy={acc:.3f} (bar: 0.80)")
        log["epochs"].append({"epoch": epoch + 1,
                              "loss": epoch_loss / batches,
                              "heldout_accuracy": acc})

    acc, scores = heldout_accuracy()
    (out_dir / "adapter").mkdir(exist_ok=True)
    model.save_pretrained(out_dir / "adapter")
    tok.save_pretrained(out_dir / "adapter")
    with open(out_dir / "training_log.json", "w") as f:
        json.dump(log, f, indent=2)
    with open(out_dir / "heldout_scores.json", "w") as f:
        json.dump(scores, f, indent=2)
    print(f"held-out ordering accuracy: {acc:.3f} "
          f"({'PASS >= 0.80' if acc >= 0.80 else 'FAIL < 0.80 — do not register'})")
    print(f"adapter saved to {out_dir / 'adapter'}")
    print("Next: export with the kit — see training/train.sh step 4.")
    return 0 if acc >= 0.80 else 1


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", default=str(HERE / "config.yaml"))
    ap.add_argument("--intent", help="override config intent family")
    ap.add_argument("--out", help="override output dir")
    ap.add_argument("--check-data", action="store_true",
                    help="validate pairs + config, do not train")
    ap.add_argument("--allow-cpu", action="store_true",
                    help="train on CPU (not recommended)")
    args = ap.parse_args()
    cfg = load_config(args.config)
    if args.intent:
        cfg["intent"] = args.intent
        cfg["output"]["dir"] = f"runs/{args.intent}"
        cfg["output"]["adapter_filename"] = f"{args.intent}.safetensors"
    if args.check_data:
        return check_data(cfg)
    return train(cfg, args)


if __name__ == "__main__":
    sys.exit(main())
