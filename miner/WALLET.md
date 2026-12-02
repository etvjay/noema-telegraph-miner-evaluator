# Noema miner — registration wallet

## Wallet

- **Address:** `0xc9360ADa94bBFfE865B09385605D94a66C1E032D`
- **Chain:** Ethereum Sepolia (chain ID 11155111) — testnet only.
- **Purpose:** dedicated registration wallet for the Noema miner ONLY.
  Created fresh on 2026-12-01 with `cast wallet new`. It is NOT the
  noema-telegraph host wallet and must never be mixed with it.
- **Private key:** stored in ONE place only — `miner/.wallet.key`
  (chmod 600, gitignored, verified with `git check-ignore` and `git status`).
  The key is never printed in any report, log, or other file, and is never
  committed or sent anywhere. The key in that file was verified to derive
  to the address above.

## What this wallet pays for

| Item | Amount | Notes |
| ---- | ------ | ----- |
| Miner bond (2 intents) | **$1.10 test USDC** | `quoteMinerBond(2)` = 1,100,000 base units, verified on-chain in `PREFLIGHT-2026-12-01.md` |
| Gas (registration tx) | well under 0.001 Sepolia ETH | 0.01 ETH covers all registration gas |
| Evaluator bond (later, optional) | $5 test USDC + gas | only if the evaluator LoRA path is pursued |

## Funding — status 2026-12-02 (FUNDED)

- **Sepolia ETH:** 0.05 ETH, sent by Jason 2026-12-02, verified on-chain.
- **Test USDC (correct token, 0xcc19…):** $2.00 (2,000,000 base units), minted 2026-12-02 from the wallet itself (mint tx `0x917b0a69ce6d8ec11b4372c26a16ce133740f2bcb9df7f42ce90bf1d7fc7947d`, status success) using the wallet's own ETH for gas. Covers the $1.10 bond with margin.
- **Note — wrong-token catch:** Jason's USDC send (tx `0x9639096e556a4e4399ab9c49e3ef4580be94b25b3ab56d7d2bfd8dc15f91479f`, block 12254751) was $20.00 of Circle Sepolia USDC (`0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238`), a different token from the Diamond's `usdcToken()` (`0xcc19…`). Both are named "USD Coin"/USDC. The $20 Circle USDC sits in the wallet but CANNOT pay the bond — only the 0xcc19… test USDC can.
- **Still needed before the bond:** STOP 2 approval (bond + registration tx), plus a stable host URL and the IPFS pin — see REGISTER-CHECKLIST.md.

The wallet starts empty. Fund it with Sepolia ETH from a faucet (testnet
only, free). Any of these:

- **Alchemy Sepolia faucet:** https://sepoliafaucet.com — sign in, paste the
  address above, request 0.5 Sepolia ETH.
- **Google Cloud Web3 faucet:** https://cloud.google.com/application/web3/faucet/ethereum/sepolia
- **QuickNode faucet:** https://faucet.quicknode.com/ethereum/sepolia

Request once; 0.01–0.5 ETH is more than enough. Verify receipt:

```bash
export PATH="$HOME/.foundry/bin:$PATH"
cast balance 0xc9360ADa94bBFfE865B09385605D94a66C1E032D \
  --rpc-url https://ethereum-sepolia-rpc.publicnode.com
```

## Funding — test USDC (for the bond)

The bond is paid in test USDC on Ethereum Sepolia:

- **Test USDC contract:** `0xcc194e1a843B658526D0D5C431f670028582Ae17`
  (verified on-chain: Diamond `usdcToken()` returns this address).
- **Anyone can mint** test USDC from that contract (it is a faucet token).
  From a funded wallet, call its mint function for the address above, or
  use the Anjoman dashboard faucet flow if it offers one. Amount needed:
  **$1.10** for the miner bond (mint $2 to have margin; the excess stays
  in the wallet for later).
- Verify balance:

```bash
export PATH="$HOME/.foundry/bin:$PATH"
cast call 0xcc194e1a843B658526D0D5C431f670028582Ae17 \
  "balanceOf(address)(uint256)" 0xc9360ADa94bBFfE865B09385605D94a66C1E032D \
  --rpc-url https://ethereum-sepolia-rpc.publicnode.com
# expect >= 1100000 (base units, 6 decimals = $1.10)
```

## Do NOT do yet

- Do NOT fund anything from an exchange or mainnet wallet.
- Do NOT send the bond or any transaction until STOP 2 in
  `REGISTER-CHECKLIST.md` is approved (bond payment + registration tx).
- Do NOT reuse this wallet for anything else, and do NOT copy the
  noema-telegraph host wallet key (`/root/.noema/x402-testnet.key`) into
  this flow — that key must never be printed or copied.
