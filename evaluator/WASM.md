# WASM Statement

## No WASM binary was built

This evaluator ships **no `.wasm` file**, and none was attempted. That
is deliberate, not an omission.

## Why

Comparator WASM modules — `.wasm` files exporting
`imw_score_deterministic` — are **no longer accepted by the Telegraph
node**. This is stated in two independent current sources, both read
2026-12-01 (see `../research/evaluator.md`):

- The Anjoman scoring docs (`anjoman.ai/docs/scoring/build-a-scoring-module`):
  "Comparator modules are no longer accepted. Deterministic intents are
  scored by the node's built-in checker and take no adapter."
- The bounties repo (`research/bounties/`, HEAD `d0789fe`,
  "Comparator modules are no longer accepted; deterministic intents take
  no adapter (#229)").

The guide at `guide.telegraphprotocol.com/guide/evaluator` still says
"Write your evaluation method as a WASM module so every Validator
computes the same score deterministically" — **that step is stale**.
The Anjoman docs and the bounties repo carry the explicit rejection
strings and are treated as authoritative.

In addition, all three intents this evaluator targets are class
**`judgment`** (see `../research/evaluator.md` §4):

| Intent | Class | Canonical evaluator |
|--------|-------|---------------------|
| SMART_CONTRACT_AUDIT_GENERAL | judgment | reg 312 (Truvian, 79.31%) |
| TOKEN_HOLDER_COUNT_GENERAL | judgment | none — GENERIC fallback reg 900112 |
| SANCTIONS_SCREENING_MATCH_GENERAL | judgment | reg 369 (timidan, 79.31%) |

A judgment intent cannot be scored by a comparator/WASM checker even
in principle. The only submittable artifact is a LoRA safetensors
adapter on the shared Foundation Model (see `ADAPTER-PLAN.md`).

Building a comparator WASM would therefore be wasted work: the node
would refuse it on sight, and it could not score any of the three
target intents.

## The old path, as history

Before the change, the evaluator path was:

1. Write the evaluation method as a WASM module (typically Rust
   compiled to `wasm32-wasip1`, exporting `imw_score_deterministic`),
   so every validator computed the same score deterministically.
2. Register it on-chain with `registerWasm` (keccak256 of the bytes,
   a public URL, the intent family, a fee address, and a runnable URL).
3. Validators downloaded the module and ran it in a sandbox; the
   module's score was the miner's score.

That is the path the stale guide still describes, and the path the
`integrate.telegraphprotocol.com/wasm` tooling was built for. It is
retired: the node now scores deterministic intents with its own
built-in checker (comparing the miner's answer against the epoch's
reference value) and judgment/hybrid intents with a LoRA adapter on
the Foundation Model. The retired formats, all rejected on sight, are:
comparator modules (`.wasm`, `imw_score_deterministic`), `rank_answer`
MiniLM modules, full-model float `.wasm` (~600 MB, `legacy_full_model`),
and Q32.32 wide adapters (`imwq_*` / `.imwq`).

## What WASM still matters here

One WASM artifact is still central to the evaluator path, but it is
**consumed, not authored**: the Foundation Model engine
(`foundation_engine.wasm`, shipped by the `telegraph-wasm-baseline`
kit's `download-foundation.sh`, run under pinned Wasmtime v51 inside
the Go `adapterexec` binary). The runnable endpoint required for
registration must run the adapter on the *same* Foundation Model file
and the *same* engine module the validators run — the node re-scores
the same texts itself and rejects any score differing by a single bit
(`remote score mismatch`).

## If the node re-opened comparator WASM

Nothing in this repo would need to be rewritten to take that path: the
reference scorer in `src/` is already the deterministic evaluation
method, written as pure functions of the miner answer with no network,
no model, and no environment access. What would be needed:

1. A Rust (or AssemblyScript) port of `src/canonical.ts` (RFC 8785 JCS
   + Keccak-256), `src/checks.ts`, and `src/scorer.ts`, compiled to
   `wasm32-wasip1`, exporting whatever entry point the node specified.
   The TypeScript implementation would serve as the reference the port
   is tested against — the corpus in `corpus/*.json` already provides
   14 replay cases with expected verdicts.
2. A toolchain: `rustc`/`cargo` + the `wasm32-wasip1` target (neither
   is installed on this VM; `rustup` install was verified feasible in
   research, a few minutes, ~200–400 MB — but installing it to build a
   refused artifact would be pointless).
3. Re-registration under whatever new rules the node published, and a
   fresh statement of which intents accept a comparator (deterministic
   intents only, by the current design — judgment intents would still
   take an adapter).

Until the node publishes such a change, **do not build a `.wasm` file
for this evaluator, and do not fake one**: a placeholder or
hand-crafted `.wasm` in this repo would misrepresent the deliverable
and would be rejected by the node.
