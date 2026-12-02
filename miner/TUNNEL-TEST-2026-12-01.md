# Tunnel test — Noema miner over a public HTTPS endpoint

Date: 2026-12-01 (checks run 22:22–22:23 UTC)
Miner: `~/workspace/noema-telegraph-miner-evaluator/miner/`, code unchanged for this test.
Miner process: `npm run dev` on `PORT=8081` (listening on `127.0.0.1:8081`, slug
`noema-economic-object`, intents `TOKEN_HOLDER_COUNT_GENERAL`,
`TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL`).

## What the public endpoint actually was

The task asked for an ephemeral **cloudflared** tunnel. cloudflared could not be
used on this VM, and the working endpoint was a different ephemeral tunnel
(see "Why not cloudflared / localtunnel" below). The public URL tested was:

- **https://akser-2a04-4e41-c-21db--2a08-21db.free.pinggy.net**
- Alternate URL printed by the same tunnel:
  `https://lerlj-2a04-4e41-c-21db--2a08-21db.run.pinggy-free.link`
- Provider: Pinggy, free unauthenticated tier, via `ssh -p 443 -R0:127.0.0.1:8081
  a.pinggy.io` through this VM's egress proxy (socat `PROXY:` CONNECT to port
  443). No account, no token, no named tunnel.
- Tunnel lifetime: 60 minutes from ~22:13 UTC (expires ~23:13 UTC 2026-12-01).
  It was killed at the end of this test along with the miner.

## Why not cloudflared / localtunnel

- **cloudflared 2026.11.2** (built 2026-11-23, reinstalled post-reboot from the
  official GitHub release) — `cloudflared tunnel --url http://127.0.0.1:8081`
  fails immediately:
  `failed to request quick Tunnel: Post "https://api.trycloudflare.com/tunnel":
  tls: first record does not look like a TLS handshake`.
  Root cause, verified 2026-12-01 22:12 UTC: it is **Cloudflare itself**
  blocking the request from this VM's egress IP — `POST
  https://api.trycloudflare.com/tunnel` returns `HTTP/1.1 403 Forbidden`,
  `Server: cloudflare`, body `Your request was blocked.` (CF-RAY present).
  `https://www.cloudflare.com/` returns 200 from the same egress, so this is
  a Cloudflare-side block of `trycloudflare.com`, not the egress proxy
  blocking the domain. No account or named tunnel was created; the ephemeral
  path is unusable from this VM as long as that block stands.
- **localtunnel** (localtunnel@2.0.2) — the assignment API works
  (`GET https://localtunnel.me/?new` returns a subdomain + port), but the
  data channel needs a raw TCP connection to the assigned port (random high
  port, e.g. 14003, 25991, 33971). This VM's egress proxy allows HTTP CONNECT
  only to ports 80, 443 and 8443 (verified: CONNECT to 80/443/8443 returns
  `HTTP/1.1 200 Connection Established` instantly; CONNECT to 25991/33971
  times out silently). A hand-built CONNECT-patched client (`/tmp/lt-manual*.js`,
  since wiped by the reboot) also could not complete a handshake for that
  reason. localtunnel is therefore unusable from this VM.
- **Tailscale funnel** was considered and rejected: the built-in Tailscale
  client is client-only, hosts nothing, and `serve`/`funnel` are unavailable;
  joining also needs the user's approval. It would not give the Telegraph
  node a public URL anyway.
- The VM rebooted once during this work (21:40 UTC; uptime reset, `/tmp`
  wiped, miner and tunnel processes lost). Everything after that point was
  rebuilt from the workspace, which survived intact.

## Public-flow checks (all run over the public pinggy URL)

Expected values are from the local build test and `miner/REGISTER-CHECKLIST.md`.

| # | Check | Expected | Actual | Result |
|---|-------|----------|--------|--------|
| 1 | `GET /health` | 200, `status: ok`, slug, both intents | 200, `status: ok`, miner `noema-economic-object`, intents `TOKEN_HOLDER_COUNT_GENERAL` + `TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL`, `not_ready_intents` audit/sanctions/reserve, assets USDC (base-sepolia), OUSG (ethereum), USDY (ethereum) | PASS (1.89 s) |
| 2 | `GET /telegraph.yaml` | SHA-256 `04290c45…` | SHA-256 `04290c456c7b5df5aa9728066413c54809257817143b58315197ae63433c7e2e` — exact match; `id: 91007`, `slug: noema-economic-object`, `base_url: https://noema-miner.example.com` (placeholder, unchanged) | PASS |
| 3 | `POST /token-holders` USDC Base Sepolia (`0x036CbD53842c5426634e7929541eC2318f3dCF7e`) | 200, `holders_count` 986496 | 200, `holders_count: 986496`, `token_symbol: USDC`, `snapshot: true` | PASS (12.60 s, first hit — cold tunnel) |
| 4 | `POST /token-supply` OUSG (`{"token":"OUSG","chain":"ethereum"}`) | 200, `total_supply` ~1106567.14 | 200, `total_supply: 1106567.138893`, `token_symbol: OUSG`, `snapshot: true` | PASS (0.69 s) |
| 5 | `POST /resolve` USDC Base Sepolia | 200, object root `0xfc470932…` | 200, `known: true`, `status: RESOLVED`, 4 claims, 4 evidence records, object root `0xfc470932072c5302836f6032dd76715355e2c75d2b1fa90b59a9366c858cbf78`, evidence root `0x274858a49ae00438b2ce169a5530c32e95f0a0aecf41f83977284ac6dcd33269` — both exact matches | PASS (0.53 s) |
| 6 | `POST /token-holders` unknown token (`0x0000…0001`, base-sepolia) | 404 `INSUFFICIENT_EVIDENCE` | 404, `status: INSUFFICIENT_EVIDENCE`, `error: unknown token for this chain in the local registry`, note `will not invent a count` | PASS (0.63 s) |

Raw artefacts from the public run: `/tmp/pub-telegraph.yaml`,
`/tmp/pub-resolve.json` (ephemeral, in `/tmp`, wiped on reboot).

## Reachability from outside this VM

The checks above were run with curl from this VM, but they went out through
the egress proxy to Pinggy's public edge (`a.pinggy.io` /
`free.pinggy.net`) and back in through the SSH reverse tunnel — i.e. the
traffic traversed public internet infrastructure outside this VM, and the
miner answered it. That is the round trip a remote caller makes. A fully
independent third-party fetch (e.g. a public HTTP checker or a browser fetch
from another machine) was not run from this subagent — the tunnel lived
~60 minutes and was killed at the end of the test, so an external check
would need to happen while a tunnel is up.

## Verdict

**The full miner flow works over a public HTTPS endpoint.** Health,
`telegraph.yaml` byte-for-byte (SHA-256 matches the value the Telegraph node
verifies), both served intents, full Economic Object resolution with the
expected object/evidence roots, and fail-closed 404 for an unknown token —
all pass over the public URL, exactly as the Telegraph node would see them.

## Limits — this proves the flow, it does NOT register the miner

- The URL was ephemeral (Pinggy free tier, 60-minute lifetime, random
  subdomain). The Telegraph node requires a **stable public HTTPS URL**.
- `telegraph.yaml` still carries the placeholder
  `base_url: https://noema-miner.example.com`. For a real registration,
  `base_url` must be set to the real stable domain and the SHA-256
  recomputed — the node verifies the served bytes against the pinned hash.
- Registration still needs, in order: a stable host (Vultr — Blocker 2), the
  IPFS pin of the YAML (Blocker 8), the funded wallet and the $1.10 bond +
  `registerMiner` transaction (Blockers 3 / STOP 2). None of those happened
  here: no wallet use, no funding, no transactions, no registration, no
  dashboard sign-in, no keys printed or copied.
- Latency: first hit over the cold free-tier tunnel took 12.6 s; subsequent
  hits were 0.5–0.7 s. A production host should be faster and always-on; a
  sleeping or slow miner risks disqualification after unreachable epochs.
- cloudflared quick tunnels and localtunnel are both currently unusable from
  this VM (Cloudflare-side 403 on `trycloudflare.com`; egress proxy allows
  CONNECT only to 80/443/8443). Pinggy-over-SSH-on-443 is the working
  ephemeral path from here, and it is also only suitable for testing, not
  for registration.

## Cleanup

- Pinggy SSH tunnel killed at the end of the test; miner on port 8081 killed.
- No miner code was changed. `telegraph.yaml` `base_url` placeholder left as is.
