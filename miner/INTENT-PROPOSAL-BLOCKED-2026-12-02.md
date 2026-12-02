# Intent proposal ECONOMIC_OBJECT_RESOLUTION_GENERAL — BLOCKED, not submitted

> **STATUS: NOT SUBMITTED. Nothing was minted, bonded, spent, or sent.**
> Date: 2026-12-02. Checked by a clean investigation after a previous
> attempt errored out before doing anything (wallet verified unchanged:
> $0.90 test USDC, nonce 6).

## 1. Mechanism — found, verified on-chain and in the docs

Source: Anjoman docs, "Proposing a new intent"
(https://anjoman.ai/docs/using/intents#proposing-a-new-intent),
re-checked 2026-12-02.

- It is an **on-chain** call on the Sepolia Diamond
  `0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b` — NOT dashboard-only.
- Function (selector `0x23ab949e`, confirmed present in the Diamond's
  `facets()` output):
  `proposeIntent(string,string,(uint8,uint32,uint64,string[],string,string,string,string,string))`
  — args: intent name, description, spec tuple
  `(comparatorCode, toleranceBps, scale, questionKeys, questionTemplate,
  label, fusion, responseFormat, truthParams)`.
- A **judgment** intent passes an empty spec:
  `(0,0,0,[],"","","","","")`.
- Bond: **$1 test USDC** — `intentProposalParams()` returns `1000000`
  (verified live). Approve the Diamond for 1,000,000 first. Released
  when the proposal is approved, rejected or withdrawn; withdraw to the
  wallet 2 days later with `withdrawMinerBond()`.
- Follow the proposal: `cast call $DIAMOND "getIntentProposal(string)"
  "<INTENT>"`. Approval is by the admin (`approveIntent`); nodes pick an
  approved intent up from the next epoch.
- `ECONOMIC_OBJECT_RESOLUTION_GENERAL` is **not canonical**
  (`isCanonicalIntent` → false) and **no proposal exists for it**
  (`getIntentProposal` returns the empty/default record) — no name
  clash, no competing proposal.

## 2. Blocker — the prefix does not exist

The docs require the name to be `<PREFIX>_<SUFFIX>` where PREFIX is a
registered prefix: "If no prefix fits, a new prefix needs the admin, so
ask in the community channel first."

Live check (`getPrefixes()`, 2026-12-02): **134 registered prefixes**.
There is **no `ECONOMIC_OBJECT_RESOLUTION` prefix** — no `ECONOMIC_OBJECT`,
no `OBJECT`, no `RWA` prefix at all. The only `ECONOMIC` hit is
`MACRO_ECONOMIC_INDICATOR` (a macro statistic, wrong family). Closest
existing judgment prefixes (`ASSET_RESERVE_ATTESTATION`,
`DOCUMENT_AUTHENTICITY`, `CONTRACT_OBLIGATION_AUDIT`,
`EVENT_OUTCOME_RESOLUTION`, `FINANCIAL_DATA`) each cover one slice, not
an economic-object resolution.

Proof, free dry-run (no transaction sent):

```
cast call $DIAMOND \
  "proposeIntent(string,string,(uint8,uint32,uint64,string[],string,string,string,string,string))" \
  "ECONOMIC_OBJECT_RESOLUTION_GENERAL" "<description>" \
  '(0,0,0,[],"","","","","")' --from 0xc9360ADa94bBFfE865B09385605D94a66C1E032D
# Error: execution reverted: IntentCatalog: no registered prefix
```

Sending it for real would revert the same way (revert = no bond taken,
only gas lost). So **do not submit until the prefix exists**.

## 3. What has to happen before submission

1. **Ask the admin in the community channel to register the prefix
   `ECONOMIC_OBJECT_RESOLUTION`** (judgment kind, class 3 — the
   proposal's class). This is the docs' prescribed route for a missing
   prefix.
2. Once the prefix is registered (verify with `getPrefixes()`), the
   submission is: mint $2.00 test USDC to the wallet (it holds $0.90;
   the bond needs $1), approve the Diamond for 1,000,000, dry-run
   `proposeIntent`, then send it. Expected: $1 bond + gas only.
3. Do NOT submit under a different existing prefix without Jason's
   explicit say-so — that changes the proposal's family, and the
   proposal document defines the family as `ECONOMIC_OBJECT_RESOLUTION`.

## 4. Wallet state after this investigation (unchanged)

- Wallet `0xc9360ADa94bBFfE865B09385605D94a66C1E032D`: **$0.90 test
  USDC** (`900000` base units), nonce **6**. No transaction sent, no
  mint, no bond, no approval.
- The $20 Circle Sepolia USDC (`0x1c7D4B19…`) in the wallet was not
  touched.

## 5. What the proposal is (for the resubmission)

Full text: `miner/NEW-INTENT-PROPOSAL.md`. Intent id
`ECONOMIC_OBJECT_RESOLUTION_GENERAL`, family
`ECONOMIC_OBJECT_RESOLUTION`, class judgment. Request: `contract`,
`chain`, optional `question`. Scored response fields: `object_root`,
`evidence_root`, `object_status`. A judgment intent takes no spec, so
the response format lives in the proposal document and in the
evaluator, not on-chain.
