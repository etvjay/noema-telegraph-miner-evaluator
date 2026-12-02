# Push-ready — noema-telegraph-miner-evaluator

Status: prepared 2026-12-01 ~22:15 WAT. **NOT pushed.** The GitHub repo
`etvjay/noema-telegraph-miner-evaluator` does not exist yet — the GitHub
connector cannot create repositories (POST /user/repos → 403 "Resource not
accessible by integration", verified twice) and no Vultr/API route creates
them either. Jason must create the repo first (Blocker 1 in BLOCKERS.md).

## Manifest (verified)

- File: `/tmp/noema-miner-evaluator-paths` (NUL-delimited, ends in NUL)
- Files: **84** (limit 2,000)
- Total size: **1,295,083 bytes** (~1.24 MiB; limit 16 MiB UTF-8)
- All files UTF-8. No secret in the selection: no `.wallet.key`,
  no `.env`, no private keys (grep-checked; the only key-like matches in
  the repo are public object/evidence roots and contract addresses).
- Excluded on purpose: `research/bounties` (embedded git repo / gitlink,
  not a pushable file), `miner/.wallet.key` (gitignored, chmod 600),
  `node_modules/`, `dist/`, `out/`.

## Command to run once the repo exists

```bash
/opt/hatch/bin/github push-files \
  --owner etvjay \
  --repo noema-telegraph-miner-evaluator \
  --branch main \
  --message "Noema Miner + Evaluator for Telegraph: local builds, tested, not registered" \
  --source-dir /home/hatch/workspace/noema-telegraph-miner-evaluator \
  --paths-file /tmp/noema-miner-evaluator-paths
```

Before running: re-check the repo is empty (no commits/refs have appeared)
per the snapshot-push procedure, and re-run the manifest build
(`git ls-files --cached --others --exclude-standard -z`) if any file
changed since this was written. After a confirmed push, record the
commit SHA in the sync record
`/home/hatch/workspace/noema-telegraph-miner-evaluator.muse-github-snapshot-sync.json`.

## Contents (local commits)

- `fc44abb` miner + evaluator builds (miner 40/40 tests after E7 fix,
  evaluator 37/37, self-score 14/14)
- `e2a7187` E7 evidence-lineage fix
- `2397a2a` LoRA prep: 150-pair train corpus + 30 held-out, training script
- `1459e62` Phase 0 preflight, fresh wallet, Vultr deploy package
