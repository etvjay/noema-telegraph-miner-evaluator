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

## 1. GitHub repositories must be created by Jason

- **What is blocked:** pushing either codebase to GitHub, and therefore
  the reviewer-access link every submission needs.
- **Why:** the GitHub connector cannot create repositories — `POST
  /user/repos` returns 403 "Resource not accessible by integration"
  (App token cannot create user repos, verified twice, 2026-12-01).
  A browser task to create them was started and then closed at Jason's
  direction to use the connector instead.
- **What Jason must do:** in the GitHub app or site, create two empty
  public repos under etvjay, no README / .gitignore / license:
  `noema-telegraph-miner-evaluator` and `noema-telegraph-app`.
  (Alternative: let the browser create them with his GitHub sign-in.)
- **Ready on our side:** both repos committed locally; manifests
  verified (miner-evaluator 84 files, 1,295,083 bytes; app 15 files,
  88,329 bytes, no secrets); one-command push in each PUSH-READY.md.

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
  served byte-for-byte, SHA 04290c45…).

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

## 8. IPFS pin for the miner YAML

- **What is blocked:** a stable, pinned copy of `miner/telegraph.yaml`
  for registration (the node fetches the YAML and verifies its
  SHA-256).
- **Why:** no IPFS daemon on this VM (`ipfs` not installed) and no
  no-key public pinning endpoint works — web3.storage returns 401
  "No token found", Infura was unreachable (attempted 2026-12-01
  ~22:15 WAT). Pinning needs an account/API key.
- **What Jason must do:** provide a Pinata/web3.storage API key via
  secure entry, or pin via the Anjoman dashboard's own flow during
  registration (the dashboard offers pinning — see
  REGISTER-CHECKLIST.md).
- **Ready on our side:** `miner/telegraph.yaml` (SHA-256
  `04290c456c7b5df5aa9728066413c54809257817143b58315197ae63433c7e2e`),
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
