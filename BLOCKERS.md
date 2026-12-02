# Blockers — Noema on Telegraph (miner, evaluator, app)

Written 2026-12-01 ~22:15 WAT, while Jason is asleep. Jason gave full
authority to do everything else; everything that does not need him is
done. This list is the complete set of things that still need him (or an
external event) before the Telegraph Season II submission is complete.

**Deadline note:** Jason confirmed on 2026-12-02 that Season II closes **3 Dec 2026** — that is the working deadline. Note the official timeline page still said 1 Dec 23:59 UTC when re-checked 2026-12-02 04:49 UTC, so keep the submittable local package ready and treat the submission portal as the final check.

**What is ready on our side:** miner 40/40 tests, evaluator 37/37 +
self-score 14/14, app 12/12, E7 fix committed, Phase 0 preflight passes,
fresh wallet created, Vultr deploy package written, LoRA corpus +
training script ready, GitHub snapshot manifests prepared (see
PUSH-READY.md in each workspace). No paid asks beyond the $0.02 already
spent on 2026-12-01, no registration, no deployment, no keys printed or
committed.

## 1. ~~GitHub repositories must be created by Jason~~ — CLOSED 2026-12-02

Repos created by Jason on 2026-12-02 (public, empty) and both codebases
pushed and verified on GitHub the same morning:
`etvjay/noema-telegraph-miner-evaluator` (head 10a20977) and
`etvjay/noema-telegraph-app` (head 739b20ad). The GitHub connector
cannot create repositories — `POST /user/repos` returns 403 "Resource
not accessible by integration" (App token cannot create user repos,
verified twice, 2026-12-01) — which is why Jason created them himself.
One quirk: the miner-evaluator push left a provider-created empty
README.md ("Initial commit") on main alongside our files; harmless,
but the repo was not quite empty at push time. Jason also created his
own empty repo `etvjay/Noema-telegraph` — left untouched, not used.

## 2. Vultr host (public HTTPS for the miner)

- **What is blocked:** live miner registration and activation — the
  miner must be reachable at a stable public HTTPS URL before the
  node will validate it.
- **Why:** no Vultr API credential exists on this VM (checked env,
  ~/.config, connectors). The existing `vultr-jason` host's Droid
  daemon was offline on 2026-12-01. This Muse VM has no public IP
  and port 8080 is the Reed Council.
- **What Jason must do:** either (a) revive/create the instance in
  the Vultr dashboard — Cloud Compute, shared CPU $6/mo, Ubuntu
  24.04, hostname `noema-miner` — and share its IPv4 + the domain
  pointed at it; or (b) provide a Vultr Personal Access Token via
  secure entry so provisioning can be automated.
- **Ready on our side:** `miner/deploy/` — deploy.sh (syntax-checked),
  Caddyfile template, HOST-SETUP.md; miner tested locally end-to-end
  on port 8081 (health, /resolve, holder/supply endpoints, YAML
  served byte-for-byte, SHA b0a5dbcc…).

## 3. Fund the fresh registration wallet

- **What is blocked:** the bond payment and registration transaction
  (STOP 2 in REGISTER-CHECKLIST.md).
- **Why:** the wallet is new and empty; funding it is a spend that
  needs Jason's confirmation of the funding route.
- **What Jason must do:** fund `0xc9360ADa94bBFfE865B09385605D94a66C1E032D`
  (Ethereum Sepolia, testnet only, miner-only) with ~0.01 Sepolia ETH
  (faucet: Alchemy / Google Cloud / QuickNode) and mint $1.10 test
  USDC (contract `0xcc194e1a843B658526D0D5C431f670028582Ae17`, anyone
  can mint). Verify with `cast balance` / `balanceOf` as documented
  in `miner/WALLET.md`. The private key is in `miner/.wallet.key`
  (chmod 600, gitignored, never printed) — Jason should confirm he
  has a backup route for it before any bond is paid.
- **Status 2026-12-02 — FUNDED, awaiting STOP 2:** Jason sent 0.05 Sepolia ETH (verified on-chain). His USDC send (tx `0x9639096e…f91479f`) was $20 of Circle Sepolia USDC (`0x1c7D4B19…`), the wrong token for the bond — the Diamond's `usdcToken()` is the `0xcc19…` test USDC. $2.00 of the correct test USDC was minted from the wallet itself (tx `0x917b0a69…fc7947d`), so the wallet now holds 0.05 ETH + $2.00 test USDC (+ $20 Circle USDC, unusable for the bond). The bond + registration tx still need STOP 2 approval, and registration still needs a stable host (Blocker 2) and the IPFS pin (Blocker 8) first.
- **Ready on our side:** wallet created (cast 1.10.1), WALLET.md with
  exact amounts and verification commands; Phase 0 preflight passes
  (Diamond `0x72a70e94…`, bond quote $1.10 for 2 intents confirmed
  on-chain).

## 4. LoRA training GPU host

- **What is blocked:** training a real Noema evaluator LoRA adapter.
- **Why:** no GPU on this VM (no nvidia-smi, no torch, 4 CPUs,
  7.7 GB RAM); the training script refuses without CUDA.
- **What Jason must do:** decide whether to run training at all —
  **it is not required.** The evaluator track can be entered as
  scorer + evaluation material (see Blocker 5's note). If he wants
  the adapter: provide a GPU host (≥16 GB VRAM; Nebius GPU VM is
  the natural fit given the existing Nebius connection) and approve
  the training run.
- **Ready on our side:** 150-pair train corpus + 30 held-out pairs,
  training script (`evaluator/training/train.py`, rank 8, MiniCheck-
  DeBERTa-v3-Large), evaluation harness, ADAPTER-PLAN.md. No adapter
  trained, none claimed.

## 5. Evaluator material contribution (Anjoman Evaluate)

- **What is blocked:** contributing the evaluation-material pack so
  the TOKEN_HOLDER_COUNT round can run (needs ≥5 distinct
  contributors).
- **Why:** submission is dashboard-only — `anjoman.ai/dashboard/eval`,
  select family TOKEN_HOLDER_COUNT. There is no key-only CLI path
  (the Anjoman skill has no eval command). It also needs the GitHub
  repos to exist first, since the material is part of the public
  submission story.
- **What Jason must do:** sign in to the Anjoman dashboard and
  upload the holder-family pack, or approve doing it once Blocker 1
  is cleared. Recruiting 4 more distinct contributors is also needed
  before any round runs.
- **Ready on our side:** `evaluator/EVALUATION-MATERIAL.md` with the
  pack (50 train + 10 held-out + 8 seed holder pairs, manifest,
  generator), and the exact dashboard steps. No bond needed for
  material; the $5 test-USDC bond is adapter-registration only.

## 6. Demo video

- **What is blocked:** the 2–5 minute demo the submission requires.
- **Why:** a video cannot be recorded from this VM; it needs a
  screen recording of the working app/miner, ideally with Jason's
  voiceover or at least his approval of the script.
- **What Jason must do:** record it (or approve a screen-capture
  run) using `noema-telegraph-app/DEMO.md` as the script.
- **Ready on our side:** DEMO.md (2–5 min script, fixed numbers:
  dry-run REVIEW, evaluator 100/VERIFIED, live-evidence BLOCK
  $0.02), README and SUBMISSION.md with verified hashes.

## 7. Star the bounties repo

- **What is blocked:** the required star of
  `github.com/telegraphprotocol/bounties` (submission rules require
  the submitting GitHub username to have starred it).
- **Why:** the connector has no star operation, and the browser
  route needs Jason's GitHub sign-in.
- **What Jason must do:** one click — star
  `telegraphprotocol/bounties` from the etvjay account — and confirm
  the username.
- **Ready on our side:** nothing needed; this is a one-click action.

## 8. IPFS pin for the miner YAML — DONE 2026-12-02 (own kubo node; gateway check still open)

- **What is pinned:** `miner/telegraph.yaml` (live base_url,
  SHA-256 `b0a5dbcc…cd999d`) — CID
  `QmQKgdPPqZeQKuZq2onom8m7EipqX8iYW3d5sTgiYz3yvN`, pinned recursive
  on the VPS's own kubo 0.36.0 node (systemd service `ipfs`, peer
  `12D3KooWCyCW7sThMmfdgbH8xatRhiN7m1q63LD2zKB1RZKQAMk3`, UFW 4001 open).
  Verified: DHT provider record present, and an independent kubo node
  fetched the CID over libp2p and hashed it to `b0a5dbcc…` — exactly
  the live YAML. No API key or account was created.
- **Still open:** a public-gateway fetch could not be verified from
  this VM — the egress proxy blocks the main gateways (403 / connection
  failures) and 4everland timed out (504). Re-check from an unblocked
  network, or use the Anjoman dashboard's own pinning at registration
  (the dashboard offers pinning — see REGISTER-CHECKLIST.md).
- **Latest pin (Task 5, 2026-12-02 ~12:15 WAT):** YAML SHA
  `78f95beb…` (NVDAON/NVDAX registry + symbol disambiguation),
  CID `QmNoDkrUJhi9Yfi9uZbKv5szVRbaRpc4auagMGewJfLHHh`, recursive
  pin on the VPS kubo node, DHT provider record present. The
  registration's yamlHash on-chain is `78f95beb…` (updateMiner tx
  `0x48f0aa86…`, block 12256347); the devnode re-grading on the new
  hash was still pending at last check.
- **Ready on our side:** `miner/telegraph.yaml` (SHA-256
  `b0a5dbccde1697939a642fd119cd80b1462f153c68b5010a0ac9fe8ca2cd999d`,
  base_url https://64-177-224-185.sslip.io, set 2026-12-02; placeholder
  base_url hashed to `04290c456c7b5df5aa9728066413c54809257817143b58315197ae63433c7e2e`),
  served byte-for-byte by the miner; checklist documents the
  re-serialisation trap (recompute the hash of the served bytes).

## 9. Final submission via the official H2 website

- **What is blocked:** the actual Season II entry (miner, evaluator,
  app tracks).
- **Why:** it needs repo links (Blocker 1), a demo (Blocker 6), the
  bounties star (Blocker 7), and Jason's contact/team details — and
  it is a public submission made in his name.
- **What Jason must do:** confirm the submission portal's actual
  close time (Dec 1 vs Dec 3 — see deadline note above), then either
  submit himself with the prepared package or explicitly authorise
  submission with his contact details.
- **Ready on our side:** SUBMISSION.md drafts in the app repo and
  MINER-EVALUATOR-PLAN.md, evidence package (live Anjoman receipts
  $0.02, 402 probes, test results), pre-submission checklist in the
  app's SUBMISSION.md. **Nothing has been submitted.**

## 10. Real-asset live evidence — DONE 2026-12-01 21:11–21:12 UTC

- **What happened:** the same 3 Anjoman asks were re-run on the real
  USDC contract on Base Sepolia (by the parent agent, in parallel
  with this list being written, $0.02: audit $0.00, holders $0.01,
  sanctions $0.01). Receipts in
  `noema-telegraph-app/evidence/live-ask-real-*.json`; live-evidence
  memo hash `0x09b58d1c867169052765a573715e04a4a65bf3e96456603d2ceec77210a4587e`,
  verdict BLOCK, evaluator 100/VERIFIED.
- **Result:** audit inconclusive (general model refused, no miner
  could answer), holders missing (ChainWire, holders_count null,
  conflicting sources), sanctions no-match (PREFLIGHT, matched false,
  score 0, conflicting list snapshots). The memo still BLOCKs — but
  now on real-asset evidence, and it surfaces a real finding: live
  miners cannot establish a holder count for this token, while the
  Noema miner's labelled snapshot (986,496 holders) can.
- **Nothing further needed here** unless Jason wants another paid
  round on a different asset. Total Anjoman spend to date: $0.04
  ($0.02 SAMPLE + $0.02 real asset).
