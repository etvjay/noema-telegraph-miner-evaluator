#!/usr/bin/env bash
# Train + export the Noema evaluator LoRA adapter for one intent family.
# RUN ON A GPU HOST (see training/README.md). Nothing in this script is
# runnable on the Muse VM: no GPU, no torch, no Go, no kit.
set -euo pipefail
cd "$(dirname "$0")/.."

INTENT="${1:-TOKEN_HOLDER_COUNT}"
echo "== Noema evaluator adapter: $INTENT =="

# 1. GPU check
if ! command -v nvidia-smi >/dev/null 2>&1; then
  echo "ERROR: nvidia-smi not found — run this on a CUDA GPU host."
  exit 1
fi
nvidia-smi --query-gpu=name,memory.total --format=csv

# 2. Dependencies
python3 -m pip install -r training/requirements.txt

# 3. Data check (validates pairs + config, no torch needed)
python3 training/train.py --config training/config.yaml --intent "$INTENT" --check-data

# 4. Official kit (primary path) — clone if absent
if [ ! -d telegraph-wasm-baseline ]; then
  git clone https://github.com/telegraphprotocol/telegraph-wasm-baseline.git
fi
cd telegraph-wasm-baseline
./download-foundation.sh   # pinned MiniCheck-DeBERTa-v3-Large + engine wasm
# Re-confirm hashes from foundation/foundation.json before training.
cd ..

# 5. Train with the kit (primary path)
python3 -m float_runtime.train_adapter --intent "$INTENT" \
  --data corpus/pairs-train.jsonl --out "runs/$INTENT"
# Standalone fallback (same data, same config) if the kit is unavailable:
#   python3 training/train.py --config training/config.yaml --intent "$INTENT"

# 6. Export to the submittable lora-v2 safetensors package
python3 tools/minicheck/export_adapter.py \
  --peft "runs/$INTENT/adapter" \
  --manifest foundation/foundation.json \
  --class judgment --intent "$INTENT" --max-tokens 512 \
  --out "runs/$INTENT/$INTENT.safetensors"

# 7. Validate: bit-identical double scoring, prints Keccak-256
./adapterbuild lora --intent "$INTENT" \
  --package "runs/$INTENT/$INTENT.safetensors" \
  --foundation foundation/foundation.json --score \
  --engine foundation/foundation_engine.wasm \
  --engine-hash "$(python3 -c "import json; print(json.load(open('foundation/foundation.json'))['engine_sha256'])")"

# 8. Score the held-out set through the runnable endpoint
./adapterexec --package "runs/$INTENT/$INTENT.safetensors" --listen 127.0.0.1:8080 &
EXEC_PID=$!
trap 'kill $EXEC_PID' EXIT
sleep 5
python3 scripts/evaluate.py --mode adapter --adapter "runs/$INTENT/$INTENT.safetensors"

echo "Done. Do NOT register until the held-out bar (>= 80% locally) passes"
echo "and EVALUATION-MATERIAL.md's contributor threshold (>= 5) is met."
