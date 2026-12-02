# Noema Miner — Live Registration Checklist

> **STATUS: NOT REGISTERED. Nothing has been sent, spent, or deployed.**
> This is the executable runbook. Every step is free until Phase 4, which
> spends testnet funds only (Sepolia ETH gas + $1.10 test USDC bond).
> **Stop points marked 🛑 STOP need Jason's explicit approval before
> proceeding.**

Miner: Noema Economic Object Miner · slug `noema-economic-object` ·
YAML id `91007` · intents `TOKEN_HOLDER_COUNT_GENERAL`,
`TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL` · `minPriceUsdc` 10000 ($0.01 floor).
Workspace: `~/workspace/noema-telegraph-miner-evaluator/miner/`
(`README.md`, `REGISTER.md`, `telegraph.yaml`).

---

## 0. The Diamond discrepancy — RESOLVED

**Verdict: register on Ethereum Sepolia (chain 11155111), Diamond
`0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b`. The Base Sepolia address
`0x5a2324aA18613FAD4e44bDF0d6c73Ec1f6D87ff8` is stale. Do NOT transact
on it.**

Evidence, all re-checked 2026-12-01:

| Claim | Source | Date |
|---|---|---|
| Live Diamond is Ethereum Sepolia `0x72a7…a08b`, deployed block 12151179 | https://anjoman.ai/docs/protocol/addresses-and-params | Crawled 2026-12-01 14:54 UTC |
| New Diamond from **17 Nov 2026**, replacing `0x3624EB012B5E998BB57B6bE6C9Cfc9c4bc5eb99b`; "No node watches the old Diamond, so a registration sent there is never seen or scored" | Same page | Same |
| "Every call goes to the Diamond. … If a call reverts with an unknown selector, you are pointing at an old address." | Same page | Same |
| Miner registration doc uses the same Diamond + Ethereum Sepolia RPC throughout, 7 steps | https://anjoman.ai/docs/miners/miner-registration | Crawled 2026-12-01 14:53 UTC |
| `integrate.telegraphprotocol.com` now serves the **Anjoman Earn page** ("Sign in to see the registration tools") — it is the same Anjoman dashboard surface, NOT a separate Base Sepolia console | https://integrate.telegraphprotocol.com | Crawled 2026-12-01 15:22 UTC |
| Web search for `"0x5a2324aA18613FAD4e44bDF0d6c73Ec1f6D87ff8"` returns **zero** hits tying it to Telegraph — it survives only in Elcaro's Season I docs and the original task brief | Web search | 2026-12-01 |

Why the old address existed: Telegraph migrated chains on 17 Nov 2026.
Elcaro's live record (`GET /api/miners/406`) shows
`registered_at: 2026-11-17T06:35:43Z` — migration day — while its own
docs still say "registered 2026-09-01 on Base Sepolia". Season I
paperwork went stale; the protocol moved.

**Deciding on-chain check (free, read-only — do this first in Phase 0):**

```bash
export DIAMOND=0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b
export RPC=https://ethereum-sepolia-rpc.publicnode.com
cast call $DIAMOND "usdcToken()(address)"    --rpc-url $RPC
# expected: 0xcc194e1a843B658526D0D5C431f670028582Ae17
cast call $DIAMOND "machinaToken()(address)" --rpc-url $RPC
# expected: 0x0000000000000000000000000000000000000000 (no MACHINA on this Diamond)
cast call $DIAMOND "getTreasury()(address)"  --rpc-url $RPC
# expected: 0xC0A3FB6d3F1f4B54617d29ffbdA4663Af5F96e2e
```

If any of these return anything else, STOP — the docs have drifted and
the addresses must be re-resolved before any transaction.

### Confirmed money figures (same docs, same crawl)

| Item | Value |
|---|---|
| Bond, 2 intents | **$1.10 test USDC** — $1.00 first + $0.10 second (`minerBondParams()` returns `1000000, 100000, 70000, 9, 172800`; `quoteMinerBond(2)` = 1100000 base units) |
| Test USDC | `0xcc194e1a843B658526D0D5C431f670028582Ae17` (6 decimals; anyone can `mint`, or Anjoman faucet) |
| Sepolia ETH for gas | One tx costs well under 0.001 ETH; **0.01 ETH covers everything** |
| Floor price | `minPriceUsdc` 10000 = $0.01 (below this reverts `below min floor`); changeable later via `updateMiner` |
| Bond withdrawal | `withdrawMinerBond()` after deregistering + 2-day delay |
| RPC | `https://ethereum-sepolia-rpc.publicnode.com` (public, no key) |
| Node | `https://devnode.telegraphprotocol.com` |
| x402 facilitator | `https://facilitator.x402.rs` |
| Epoch | 3h on testnet — unreachable for an intent in **2 epochs in a row** = disqualified for that intent |

---

## 1. Registration flow today (confirmed)

**Easy path (recommended by the docs):** https://anjoman.ai/dashboard/earn
— connect wallet → paste YAML → it validates the YAML, sandbox-tests
every endpoint against the real API, pins the YAML to IPFS, sends
`registerMiner` from your wallet. This is the only path that lets you
supply an API key yourself (not needed here: `auth: none`).

**Manual path (cast/Foundry):** pick canonical intents → SHA-256 the
served YAML bytes → host YAML (IPFS or stable HTTPS) → dry-run
`cast call registerMiner` (free) → `approve` Diamond for bond →
`cast send registerMiner` → confirm `MinerRegistered` event →
wait ~10–15 min for node activation (node reads chain at Sepolia's
`safe` block, fetches YAML, verifies SHA-256, validates schema, asks
**5 questions per intent and grades them** — live only once every intent
passes) → verify `activation_status: active` at
`GET /api/miners/{registrationId}`.

**Volume rule (matters for judging):** only engine-routed
`POST /engine/v1/ask` counts as miner volume. Direct HTTPS to the miner
and `POST /engine/v1/ask/{minerId}` do NOT count.

---

## 2. Public HTTPS host — options (NOT provisioned)

What the host must provide: a stable public HTTPS URL with a valid TLS
certificate; Node 20+; the miner reachable 24/7 (2 unreachable epochs =
6h = disqualification per intent); serves `GET /telegraph.yaml`
byte-for-byte, `GET /health`, and the intent endpoints; ~50 MB disk.
The miner is a plain Node `http` server, no framework, one process.

**This Muse VM is NOT a host option:** it has no public IP/domain, and
its ports are already taken — `8080` is the Reed Council FastAPI
(uvicorn, verified listening 2026-12-01) and `8000` is the ADK server.
Local dev runs must use another port, e.g. `PORT=8081 npm run dev`.

| Option | How it works | Pros | Cons / risks |
|---|---|---|---|
| **A. Vultr VPS (recommended)** — Ubuntu 24.04, 1 vCPU / 1 GB, Caddy or nginx + Let's Encrypt reverse-proxying to `127.0.0.1:8080` | Full control, static IP, no sleep, ~$5–6/mo (check current pricing at order time) | You manage OS updates, TLS renewal (Caddy automates it), uptime monitoring | Jason already has a Vultr host (`vultr-jason`) holding the other Telegraph sessions — but its Droid daemon was offline on 2026-12-01, so revive it or spin a fresh instance; do not assume the old one is reachable |
| **B. Fly.io** — one always-on Machine (`min_machines_running = 1`), custom domain, TLS handled | No server admin; deploy from the repo; ~$5–7/mo for the smallest shared-cpu machine (check current pricing) | Must explicitly pin the machine always-on — if it scales to zero / sleeps, the miner is disqualified after 6h unreachable |
| **C. Railway / Render (paid plan only)** — git-push deploy, TLS included | Fastest to deploy | **Free tiers sleep on idle — NOT viable.** Only a paid always-on plan works; a sleeping miner is disqualified. Also less control over the served YAML bytes |

Hosting note: the miner binds `127.0.0.1` by default
(`src/server.ts`: `startServer(port, host = "127.0.0.1")`, `PORT` env
or 8080). Behind a reverse proxy no code change is needed — proxy to
`127.0.0.1:$PORT`. Direct public exposure would need a `HOST=0.0.0.0`
change; prefer the proxy.

---

## 3. Prerequisites checklist

- [ ] Host chosen (A, B, or C above) — 🛑 STOP 1 decision
- [ ] Domain or subdomain pointing at the host (e.g. `noema-miner.<domain>`)
- [ ] Registering wallet (EVM) created — 🛑 STOP 1 (Jason decides: new
      wallet vs existing; never reuse a wallet holding real funds)
- [ ] Fee address decided (may be the registering wallet or a cold address)
- [ ] Sepolia ETH ≥ 0.01 in the registering wallet (public faucet)
- [ ] Test USDC ≥ $1.10 in the registering wallet (mint or Anjoman faucet)
- [ ] `cast` (Foundry) installed — **not present on this VM** (checked
      2026-12-01: no `cast`/`foundryup`); install:
      `curl -L https://foundry.paradigm.xyz | bash && foundryup`
- [ ] Node 20+ + npm on the host; `git` to clone the miner
- [ ] Season II deadline confirmed: Jason confirmed it closes 3 Dec
      2026 (2026-12-02); the official timeline page still said
      1 Dec 2026 23:59 UTC at last check (2026-12-02 04:49 UTC) —
      verify on the submission portal before spending anything

---

## 4. Steps

### Phase 0 — Pre-flight (all free, no transaction)

> **✅ PHASE 0 VERIFIED 2026-12-01 15:32–15:34 UTC — see
> `PREFLIGHT-2026-12-01.md`.** `cast` 1.10.1 installed on this VM;
> `usdcToken()` / `machinaToken()` / `getTreasury()` /
> `minerBondParams()` / `quoteMinerBond(2)` / both
> `isCanonicalIntent()` checks all matched expected values exactly
> (bond $1.10 for 2 intents confirmed); both intents live and `active`
> (25 / 31 miners). No wallet, no transaction, no spend. Next gate is
> 🛑 STOP 1.

**0.1 Local tests green.**

```bash
cd ~/workspace/noema-telegraph-miner-evaluator/miner
npm install && npm test && npm run dry-run
```

Expected: 39/39 tests pass, 22/22 dry-run checks pass. (Re-verified
2026-12-01.)

**0.2 Install cast and run the read-only on-chain checks.**

```bash
curl -L https://foundry.paradigm.xyz | bash && foundryup
export DIAMOND=0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b
export RPC=https://ethereum-sepolia-rpc.publicnode.com
cast call $DIAMOND "usdcToken()(address)"    --rpc-url $RPC
cast call $DIAMOND "machinaToken()(address)" --rpc-url $RPC
cast call $DIAMOND "getTreasury()(address)"  --rpc-url $RPC
cast call $DIAMOND "minerBondParams()(uint256,uint256,uint256,uint256,uint256)" --rpc-url $RPC
# expected: 1000000 100000 70000 9 172800
cast call $DIAMOND "quoteMinerBond(uint256)(uint256,uint256)" 2 --rpc-url $RPC
# expected: 1100000 (= $1.10) in both numbers
cast call $DIAMOND "isCanonicalIntent(string)(bool)" "TOKEN_HOLDER_COUNT_GENERAL" --rpc-url $RPC
# expected: true
cast call $DIAMOND "isCanonicalIntent(string)(bool)" "TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL" --rpc-url $RPC
# expected: true
```

**0.3 Re-confirm live intent state (free reads).**

```bash
curl -s https://devnode.telegraphprotocol.com/engine/v1/intents/TOKEN_HOLDER_COUNT_GENERAL | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['lifecycle'], d['miner_count'])"
curl -s https://devnode.telegraphprotocol.com/engine/v1/intents/TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['lifecycle'], d['miner_count'])"
```

Expected (as of 2026-12-01): both `active`, 25 and 31 miners
respectively. If either has flipped to `registered`/inactive, STOP and
re-assess — the miner cannot pass validation on an intent the node
isn't scoring.

**0.4 Confirm YAML id / slug freeness — in the dashboard only.**

`GET /api/miners/{id}` looks up by **registrationId**, not YAML id or
slug, so a 404 there proves nothing. Paste the YAML at
https://anjoman.ai/dashboard/earn and let it check id `91007` and slug
`noema-economic-object` (it validates + sandbox-tests every endpoint
and reports pass/fail per endpoint plus warnings). Fix everything it
flags before proceeding. The Validation API's public HTTP endpoint
answers 404 — use the web UI.

### 🛑 STOP 1 — Jason approves, before any money or provisioning

Decide and confirm in chat: (a) host option (A/B/C) + domain,
(b) registering wallet + fee address, (c) funding route (faucet vs
mint for test USDC; Sepolia ETH faucet), (d) the Dec 3 deadline is
real enough to spend the bond. **Nothing below runs without this.**

### Phase 1 — Deploy the miner publicly

**1.1 Provision the host** (Vultr example; adapt for B/C). Ubuntu
24.04, open ports 80/443, install Node 20+, Caddy, git.

**1.2 Copy the miner and run it as a service.**

```bash
# on the host
git clone <repo-url> noema-miner   # or scp the miner/ directory
cd noema-miner
npm install && npm run build
# run under systemd / pm2, port 8080, restart on failure
PORT=8080 nohup node dist/server.js &
```

**1.3 Reverse proxy + TLS (Caddy example).**

```caddy
noema-miner.<domain> {
    reverse_proxy 127.0.0.1:8080
}
```

```bash
sudo systemctl reload caddy
curl -s https://noema-miner.<domain>/health
# expected: {"status":"ok", ...} with slug noema-economic-object
```

**1.4 Point the YAML at the real URL and recompute the hash from the
SERVED bytes** (never from the local file — the IPFS re-serialisation
trap: a pinned/uploaded copy can differ from the served bytes).

```bash
# in miner/telegraph.yaml: base_url: https://noema-miner.<domain>
# (replace the placeholder https://noema-miner.example.com)
# redeploy, then:
curl -s https://noema-miner.<domain>/telegraph.yaml | sha256sum
# record the hash as 0x<hex> — this is the value committed on-chain
curl -s https://noema-miner.<domain>/telegraph.yaml | diff - miner/telegraph.yaml && echo "served == local"
```

**Recorded 2026-12-02 (done):** base_url set to the live URL
`https://64-177-224-185.sslip.io`, redeployed to the Vultr VPS.
Served-bytes SHA-256: `b0a5dbccde1697939a642fd119cd80b1462f153c68b5010a0ac9fe8ca2cd999d`
(`0xb0a5dbcc…`). Previous value with the placeholder base_url
(`https://noema-miner.example.com`): `04290c456c7b5df5aa9728066413c54809257817143b58315197ae63433c7e2e`.
The served file matches the local file byte-for-byte (verified with
`diff`, see DEPLOY-2026-12-02.md).

**Update 2026-12-02 ~07:15 WAT (devnode rejection fix):** the devnode
rejected registration 6319 because the three `on_chain.fields` entries
had no `description`. Descriptions were added to `token_symbol`,
`source`, and `holders_count` and nothing else. New served-bytes
SHA-256: `1253f3fc9723f2264ffee7c885d61662b67681637025ac39f1e39e739b9a14b4`
(`0x1253f3fc…`), served == local, health ok. New IPFS CID:
`QmRRSMjhjZoYjixEtYhnATQaCdWdR6Bcqas8zy8jztnjGZ`. Re-submitted with
`updateMiner(6319, …)` — tx
`0x900ebbaf34cae375e894de9d8683ede5348e6d286ac8cff615a3ca1f99cbcd20`,
block 12255056; registrationId stays 6319; `getMiner(6319)` confirms
yamlHash `1253f3fc…`. No new bond (wallet still $0.90 test USDC).
Devnode had not re-indexed yet at last check (~6 min after the tx;
it reads the safe block) — the activation watch keeps polling.

**Update 2026-12-02 ~07:50 WAT (endpoint-path fix):** `intent_mapping`
used bare endpoint names (`token-holders`); the devnode resolves them
against the declared endpoint `path` (`/token-holders`). Only the two
endpoint values changed. New SHA-256:
`4858c643eb6f982aec765bc670dcfd76ab2bc54abd9aa029bc9874b36baaaba4`
(`0x4858c643…`), new IPFS CID
`QmbRstpn1p5kDpwCRAj1qtdhKWj4wSp5KDiJJaqMxvv4KE`. `updateMiner`
tx `0xb9960d4bb815757ea0ee0fc5b472639500f8b1e66c1fa2713c36cb582d0431b7`,
block 12255196; registrationId stays 6319; no new bond.

**Update 2026-12-02 ~08:30 WAT (live Blockscout fallback):** the
devnode re-graded supply 1 of 5 answered — the miner 404'd every token
outside its 3-asset labelled registry (Caddy log: 4× 404 + 1× 200 at
07:01:43–45Z). Fix: tokens outside the registry are now resolved with a
live Blockscout read for their chain (`miner/src/live.ts`); no record
still returns 404 INSUFFICIENT_EVIDENCE. YAML descriptions updated to
say so. New served-bytes SHA-256:
`fd998f7e6ed85bccacd4dc19b42c5417df5fff869e7a7663ce224cec4c70c9d9`
(`0xfd998f7e…`), served == local, health ok. Public checks pass:
USDC holders 986,496 (snapshot), OUSG supply 1,106,567.138893
(snapshot), USDT supply 80,281,676,136.94 (live), DAI supply
4,334,717,890.01 (live), USDT holders 17,028,237 (live), unknown
address 404. New IPFS CID:
`QmRoStRR6wkyz8aHYrr2pbDRQvvdyMPRWYQF2Mh1HhYN8w`. `updateMiner`
tx `0x519a3dc23ded759e1aaffd95cdd96cf8eca0e23daa688d5f2bd1c845b8bdc0d8`,
block 12255373, status success, gas 256,547; registrationId stays 6319;
`getMiner(6319)` confirms yamlHash `fd998f7e…`. No new bond (wallet
still $0.90 test USDC; gas only). Devnode had not re-indexed yet at
last check — the activation watch keeps polling. Full record:
`miner/REGISTERED-2026-12-02.md` §9.

**Update 2026-12-02 ~08:20 WAT (CoinGecko symbol resolution +
Etherscan holder counts):** the devnode rejected holders a fourth time
(answered 3 of 4, passed 1, needs 3; decided 07:39:15Z). Root causes,
both measured: (a) SAFE 404'd — Blockscout `/search` takes 38–94 s
for "SAFE" (always past the 8 s timeout); (b) Blockscout holder counts
run 4–10% above Etherscan for high-traffic tokens (LINK +9.94%, USDC
+4.25%), failing a tight tolerance — only the near-exact trUSD answer
passed. Fix (`miner/src/live.ts`, `miner/src/miner.ts`): symbols
resolve via CoinGecko first (best-ranked exact-symbol match) with a
Blockscout search fallback; holder counts are read from the token's
Etherscan-family explorer page, Blockscout as fallback/cross-check
(both readings in the answer). Supply unchanged (exact on-chain).
Tests 59/59 (was 50/50). YAML descriptions updated to say so. New
served-bytes SHA-256:
`01136921d0e3d131142019fc1b37eb23e57b37f4d3cccafbffa35c78aadfb054`
(`0x01136921…`), served == local, health ok. Public checks pass:
USDC holders 986,496 (snapshot), SAFE holders 12,309 (live),
trUSD 561 (live), LINK 927,269 (live), USDC/ethereum 9,232,323
(live), USDT holders 15,478,026 (live), USDT supply
80,281,676,136.94473 (live), OUSG supply 1,106,567.138893 (snapshot),
unknown address 404. New IPFS CID:
`QmR8mH6bsLsEoGnXHUvaYMnFEwtk2xAYwCVPu4zZFnHtia`. `updateMiner`
tx `0x15806269535a52b08e59e30b570629be0caeb42d130d326421dd687dc0f0e0d8`,
block 12255594, status success, gas 256,547; registrationId stays
6319; `getMiner(6319)` confirms yamlHash `01136921…`. No new bond
(wallet still $0.90 test USDC; gas only). Devnode had not re-indexed
yet at last check — the activation watch keeps polling. Full record:
`miner/REGISTERED-2026-12-02.md` §11.

**Update 2026-12-02 ~12:15 WAT (Task 5 — NVDAON registry + symbol disambiguation, post-activation):** miner was active (both intents approved 10:49/10:22Z). Deployed the NVDAON/NVDAX labelled entries + `ambiguous_symbol` fix (bare "NVDA" now 404s with 33 candidates instead of returning the impostor). Tests 66/66 on the VPS. New YAML SHA `78f95beb1fdc64b736e17302163d94be1461df409135a76c1e8ad8bb2df52d34`, new IPFS CID `QmNoDkrUJhi9Yfi9uZbKv5szVRbaRpc4auagMGewJfLHHh` (recursive pin, DHT provider record present). `updateMiner` tx `0x48f0aa86008e47ea3391075af13539117637a39540ae93d7da81a6d307fb397c`, block 12256347, status success, gas 256,547; registrationId stays 6319; `getMiner(6319)` confirms yamlHash `78f95beb…`. No new bond (wallet still $0.90 test USDC; gas only). Devnode still showed the old record at last check (safe-block lag) — new grading round expected. Full record: `miner/REGISTERED-2026-12-02.md` §12.

**1.5 Smoke-test the public URL** (free reads).

```bash
curl -s -X POST https://noema-miner.<domain>/token-holders \
  -H 'content-type: application/json' \
  -d '{"token":"0x036CbD53842c5426634e7929541eC2318f3dCF7e","chain":"base-sepolia"}'
# expected: holders_count 986496, token_symbol USDC
curl -s -X POST https://noema-miner.<domain>/token-supply \
  -H 'content-type: application/json' \
  -d '{"token":"OUSG","chain":"ethereum"}'
# expected: total_supply ~1106567.14
curl -s -X POST https://noema-miner.<domain>/resolve \
  -H 'content-type: application/json' \
  -d '{"contract":"0x036CbD53842c5426634e7929541eC2318f3dCF7e","chain":"base-sepolia"}'
# expected: 200 with objectRoot + evidenceRoot
```

Any failure here must be fixed BEFORE registration — the node asks 5
questions per intent at activation and a failure there means rejection.

### Phase 2 — Wallet + funds (testnet only)

**2.1 Create the registering wallet** (if new) and record its address.
Never paste its private key in chat, git, or the YAML.

**2.2 Fund Sepolia ETH** (public Sepolia faucet; needs ≥ 0.01 ETH).

```bash
cast call $RPC "eth_getBalance(address)(uint256)" $YOUR_ADDRESS --rpc-url $RPC
# or check on https://sepolia.etherscan.io/address/$YOUR_ADDRESS
```

**2.3 Fund test USDC (≥ $1.10; mint 10 USDC to be safe).**

```bash
export USDC=0xcc194e1a843B658526D0D5C431f670028582Ae17
cast send $USDC "mint(address,uint256)" $YOUR_ADDRESS 10000000 --rpc-url $RPC --private-key $MINER_PRIVATE_KEY
# 10000000 base units = 10 USDC (6 decimals)
cast call $USDC "balanceOf(address)(uint256)" $YOUR_ADDRESS --rpc-url $RPC
# expected: >= 1100000
```

### 🛑 STOP 2 — Jason approves the bond payment + registration tx

Confirm in chat: wallet address, fee address, YAML URL + hash,
intents, min price $0.01, bond $1.10 test USDC. **The next step spends
testnet funds and creates an on-chain registration.**

### Phase 3 — Register

**IPFS pin — DONE 2026-12-02 (own kubo node on the VPS).** The updated
`telegraph.yaml` (base_url https://64-177-224-185.sslip.io, served-bytes
SHA-256 `b0a5dbccde1697939a642fd119cd80b1462f153c68b5010a0ac9fe8ca2cd999d`)
is pinned recursive on the VPS's kubo 0.36.0 node
(peer `12D3KooWCyCW7sThMmfdgbH8xatRhiN7m1q63LD2zKB1RZKQAMk3`,
systemd service `ipfs`, UFW 4001/tcp+udp open):
- **CID:** `QmQKgdPPqZeQKuZq2onom8m7EipqX8iYW3d5sTgiYz3yvN`
  (`ipfs://QmQKgdPPqZeQKuZq2onom8m7EipqX8iYW3d5sTgiYz3yvN`)
- **Verified:** `ipfs routing findprovs` returns our peer (provider
  record in the DHT); a second, independent kubo node fetched the CID
  over libp2p Bitswap and the content hashed to `b0a5dbcc…` — exactly
  the live YAML. Port 4001 is dialable from the public internet
  (CONNECT 200).
- **Not verified:** a public-gateway fetch from this VM — ipfs.io,
  dweb.link, w3s.link and Pinata/Cloudflare gateways are blocked by
  this VM's egress proxy (403 / connection failures), 4everland timed
  out (504), and the check.ipfs.network page needs client-side JS.
  If the dashboard wants a gateway URL, re-check from an unblocked
  network or use the dashboard's own pinning at registration.
  No API key or account was created for this pin.

**Update 2026-12-02 ~07:15 WAT (devnode rejection fix):** the YAML
gained `description` on its three on-chain fields; new SHA-256
`1253f3fc9723f2264ffee7c885d61662b67681637025ac39f1e39e739b9a14b4`, new
CID `QmRRSMjhjZoYjixEtYhnATQaCdWdR6Bcqas8zy8jztnjGZ` (pinned
recursive on the same kubo node; DHT provider record returns our
peer; content hashes to `1253f3fc…`). The old CID
`QmQKgdPPqZeQKuZq2onom8m7EipqX8iYW3d5sTgiYz3yvN` (hash `b0a5dbcc…`)
remains pinned as history.

**3.1 Preferred: dashboard.** https://anjoman.ai/dashboard/earn —
connect the registering wallet, paste the final YAML. It validates,
sandbox-tests, pins to IPFS, and sends `registerMiner` from your
wallet. Skip to 3.4.

**3.2 Manual fallback (cast).** Dry-run first — free, returns the
would-be `registrationId` or the exact revert reason:

```bash
export DIAMOND=0x72a70e949362670Bf8bceAd24eFC5b8f950aa08b
export RPC=https://ethereum-sepolia-rpc.publicnode.com
export USDC=0xcc194e1a843B658526D0D5C431f670028582Ae17
export YAML_URL="https://noema-miner.<domain>/telegraph.yaml"   # or ipfs://bafkrei…
export YAML_HASH="0x<sha256-of-served-bytes>"
export FEE_ADDRESS="0xYourFeeAddress"
export MIN_PRICE=10000

cast call "$DIAMOND" \
  "registerMiner(string,bytes32,address,uint256,string[])(uint256)" \
  "$YAML_URL" "$YAML_HASH" "$FEE_ADDRESS" "$MIN_PRICE" \
  '["TOKEN_HOLDER_COUNT_GENERAL","TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL"]' \
  --from "$(cast wallet address --private-key "$MINER_PRIVATE_KEY")" --rpc-url "$RPC"
# expected: a registrationId (uint256), or a revert reason — fix it, do not send
```

**3.3 Approve the bond, then register.**

```bash
cast send "$USDC" "approve(address,uint256)" "$DIAMOND" 5000000 \
  --rpc-url "$RPC" --private-key "$MINER_PRIVATE_KEY"
# 5000000 = 5 USDC allowance; only the $1.10 shortfall is taken

cast send "$DIAMOND" \
  "registerMiner(string,bytes32,address,uint256,string[])" \
  "$YAML_URL" "$YAML_HASH" "$FEE_ADDRESS" "$MIN_PRICE" \
  '["TOKEN_HOLDER_COUNT_GENERAL","TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL"]' \
  --rpc-url "$RPC" --private-key "$MINER_PRIVATE_KEY"
```

Expected: tx receipt with a `MinerRegistered` event carrying
`registrationId`, `miner`, `yamlUrl`, `yamlHash`, `feeAddress`,
`minPriceUsdc`, `supportedIntents`. **Record the registrationId** —
everything after this looks it up by that number, not by slug.

**3.4 Confirm on-chain.**

```bash
cast call "$DIAMOND" "getMiner(uint256)(...)" $REGISTRATION_ID --rpc-url $RPC
# verify yamlUrl, yamlHash, feeAddress, minPriceUsdc, intents match what you sent
```

Common reverts and fixes: `unsupported intent` (typo/wrong case/not
canonical — re-check with `isCanonicalIntent`); `a prefix is not an
intent` (listed a family, not an intent); `below min floor`
(`minPriceUsdc` < 10000); `ERC20: transfer amount exceeds balance`
(wallet holds < bond — top up test USDC); `ERC20: insufficient
allowance` (approve the Diamond first); `registration opens when the
migration closes` (network mid-migration — wait, do not retry blindly).

### Phase 4 — Activation (~10–15 min)

The node reads the chain at Sepolia's `safe` block (~10–15 min behind),
fetches the YAML, verifies the SHA-256, validates the schema, asks 5
questions per intent and grades them, then activates.

```bash
# poll every few minutes (free reads)
curl -s https://devnode.telegraphprotocol.com/api/miners/$REGISTRATION_ID | python3 -m json.tool
curl -s https://devnode.telegraphprotocol.com/api/miners/$REGISTRATION_ID/validation
curl -s https://devnode.telegraphprotocol.com/api/miners | grep -i noema-economic-object
```

| `activation_status` | Meaning | Action |
|---|---|---|
| `active` | Live and routable | Done — go to Phase 5 |
| `pending` | YAML validated, activating; stays pending until every intent passes validation | Wait; check `/validation` progress |
| `unreachable` | YAML URL didn't answer; retried ~5 min, up to 5 attempts | Check host/TLS/YAML URL; fix and wait |
| `rejected` | Terminal — `rejection_reason` says why | Fix the cause, then `updateMiner` (do NOT re-register from scratch) |
| `superseded` / `deregistered` | A newer registration took the slug / withdrawn | Use the newer `registrationId` |

### Phase 5 — After registration

- **Volume:** only engine-routed `POST /engine/v1/ask` counts as miner
  volume. Verify with a routed ask (paid, $0.01 at floor price — needs
  separate approval; do not run paid asks as part of registration).
- **Uptime:** monitor `/health` continuously. Unreachable for an intent
  in 2 epochs in a row (6h) = disqualified for that intent; lift with
  `requalifyMiner` or `updateMiner`.
- **Updating:** any YAML edit requires `updateMiner(oldRegistrationId,
  yamlUrl, yamlHash, feeAddress, minPriceUsdc, intents[])` in the same
  window as the deploy — a new `registrationId` is issued and the bond
  moves with it. Only the registering address can update/deregister.
- **Deregistering:** `deregisterMiner(registrationId)` releases the bond;
  withdraw with `withdrawMinerBond()` after 2 days.
- **Pricing:** effective x402 price = `minPriceUsdc` × demand multiplier
  (1.0× under 1k req/24h for the intent, up to 10× at 1M+). Revenue split
  40% miners / 40% evaluators / 20% validators; miner pay is USDC,
  claimed with `claimMinerEntitlement`.

---

## 5. What is still NOT decided (needs Jason)

- [ ] Host option + domain (STOP 1)
- [ ] Registering wallet + fee address (STOP 1)
- [ ] Season II deadline: Jason confirmed 3 Dec 2026 (2026-12-02);
      official timeline page still said 1 Dec 23:59 UTC at last check
      (2026-12-02 04:49 UTC) — confirm on the submission portal
      before spending the bond
- [ ] Whether the two served intents are enough, or reserve/sanctions
      data should be added first (each needs a verified, versioned
      source snapshot bundled — see README "What is NOT done")
- [ ] YAML id `91007` / slug `noema-economic-object` freeness — only
      confirmable in the dashboard (Phase 0.4); if either is taken, pick
      a new id/slug, re-pin, and re-hash before registering

## Sources (re-checked 2026-12-01)

- https://anjoman.ai/docs/protocol/addresses-and-params (crawled 14:54 UTC)
- https://anjoman.ai/docs/miners/miner-registration (crawled 14:53 UTC)
- https://anjoman.ai/docs/miners/yaml-config (prior research)
- https://guide.telegraphprotocol.com/guide/miner (crawled 14:53 UTC —
  page body is JS-driven; the Anjoman 7-step doc is the working
  substitute)
- https://integrate.telegraphprotocol.com (crawled 15:22 UTC — now the
  Anjoman Earn page, sign-in required)
- Live intent API: `GET /engine/v1/intents/TOKEN_HOLDER_COUNT_GENERAL`
  and `.../TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL` (2026-12-01: both active,
  25 / 31 miners)
- Prior research: `../research/miner-registration.md`, `REGISTER.md`
