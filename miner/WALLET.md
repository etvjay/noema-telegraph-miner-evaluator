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

## Funding — Sepolia ETH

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
