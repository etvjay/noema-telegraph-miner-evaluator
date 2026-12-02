# Noema miner — Vultr host setup

Goal: the miner serving over public HTTPS at `https://<domain>/health` and
`https://<domain>/telegraph.yaml`, ready for registration. Nothing here
registers the miner, spends anything, or touches the registration wallet key.

## 0. What you need before starting

- A Vultr account (see "Vultr action needed from Jason" at the bottom — no
  Vultr API credential exists on this machine).
- A domain (or subdomain) you control, e.g. `miner.example.com`.
- SSH access to the instance (root, key-based).
- The miner code in `~/workspace/noema-telegraph-miner-evaluator/miner/`
  (tested locally: 40/40 tests, Phase 0 pre-flight passes — see
  `PREFLIGHT-2026-12-01.md`).

## 1. Create / revive the Vultr instance (Jason — dashboard)

Option A — revive the existing host, if it still exists:
1. Sign in at https://my.vultr.com, go to Instances.
2. If the old `vultr-jason` instance exists and is stopped/offline, start it
   and confirm you can SSH in as root. If it is gone, use Option B.

Option B — new instance:
1. https://my.vultr.com → Instances → Deploy Server → Cloud Compute.
2. Server type: **Shared CPU**, plan **$6/mo** (1 vCPU, 1 GB RAM — enough for
   this Node service; $5/mo if still offered is fine too).
3. Region: pick the closest to you (e.g. Frankfurt / Amsterdam for Lagos
   latency; any region works — the node only needs stable reachability).
4. OS: **Ubuntu 24.04 LTS x64**.
5. Authentication: add your SSH public key (do NOT use password-only login).
6. Hostname: `noema-miner`. Deploy. Note the public IPv4 address.

## 2. DNS

Create an **A record** for your domain pointing at the instance IPv4, e.g.:

| Type | Name | Value | TTL |
| ---- | ---- | ----- | --- |
| A | miner (or your chosen subdomain) | `<instance IPv4>` | 300 |

Wait until it resolves: `dig +short <domain>` must return the instance IP.
Caddy needs this before it can get a Let's Encrypt certificate.

## 3. Package the miner code (on this machine — NEVER include the wallet key)

From the miner directory:

```bash
cd ~/workspace/noema-telegraph-miner-evaluator/miner
# The tarball deliberately excludes node_modules, dist, and .wallet.key.
tar --exclude=node_modules --exclude=dist --exclude=.wallet.key \
    --exclude=.env -czf /tmp/noema-miner.tar.gz .
# Verify the key is NOT in the tarball (must print nothing):
tar -tzf /tmp/noema-miner.tar.gz | grep -i wallet || echo "OK: no wallet file in tarball"
ls -l /tmp/noema-miner.tar.gz
```

## 4. Upload and deploy (on the VPS)

```bash
scp /tmp/noema-miner.tar.gz root@<instance-ip>:/tmp/noema-miner.tar.gz
scp deploy/deploy.sh deploy/Caddyfile root@<instance-ip>:/tmp/
ssh root@<instance-ip>
DOMAIN=<your domain> bash /tmp/deploy.sh /tmp/noema-miner.tar.gz
```

The script installs Node 20, Caddy, UFW (SSH/80/443), extracts the code to
`/opt/noema-miner`, runs `npm install`, `npm run build` and `npm test`,
creates the `noema-miner` systemd unit (binds `127.0.0.1:8081` only),
starts it, and puts Caddy in front with automatic HTTPS. It refuses to
continue if a `.wallet.key` is found in the deployed code.

## 5. Verify (from your machine)

```bash
curl -s https://<domain>/health
# expect: {"status":"ok","miner":"noema-economic-object", ...}
curl -s https://<domain>/telegraph.yaml | sha256sum
curl -s -X POST https://<domain>/token-holders \
  -H 'content-type: application/json' \
  -d '{"token":"0x036CbD53842c5426634e7929541eC2318f3dCF7e","chain":"base-sepolia"}'
# expect: holders_count 986496, token_symbol USDC
```

Note: the YAML now served has `base_url: https://64-177-224-185.sslip.io`
(the live URL, set 2026-12-02) and SHA-256 `b0a5dbcc…cd999d`. The
placeholder `https://noema-miner.example.com` hashed to `04290c45…`.
Before registering you MUST:

1. Edit `telegraph.yaml` in the repo: set `base_url: https://<domain>`.
2. Recompute the SHA-256 of the **served bytes**:
   `curl -s https://<domain>/telegraph.yaml | sha256sum`
3. Record the new hash in `REGISTER-CHECKLIST.md` Phase 3.
4. Redeploy (re-run steps 3–4) so the served YAML matches, then re-verify
   the hash — the node verifies the served bytes against the registered hash
   (the Elcaro IPFS re-serialisation trap: pin/republish the exact served
   bytes, never a re-formatted copy).

## 6. After the host is live — registration (separate, manual, Jason approval)

Do NOT proceed until STOP 1 is approved (host + wallet + fee address +
funding route + Dec 3 deadline confirmed). Then follow
`REGISTER-CHECKLIST.md` Phases 2–4: fund the wallet (see `WALLET.md`),
validate the YAML in the Anjoman dashboard
(https://anjoman.ai/dashboard/earn), pin to IPFS, send `registerMiner`,
and wait ~10–15 min for activation (5 graded questions per intent).

## Operating notes

- Logs: `journalctl -u noema-miner.service -f` and `/var/log/caddy/noema-miner.log`.
- Restart: `systemctl restart noema-miner.service`.
- Updates: re-run steps 3–4 (the script reinstalls code and restarts the service).
- Uptime matters: a miner unreachable for 2 epochs is disqualified, so keep
  the instance running and do not let the domain or certificate lapse.
- The miner binds loopback only; all public traffic goes through Caddy.

## Vultr action needed from Jason

No Vultr API credential exists on this machine (checked env, `~/.config`,
connectors — none found), so provisioning cannot be automated from here.
Either:

- **Dashboard (recommended):** follow step 1 above in https://my.vultr.com
  and share the instance IPv4 + the domain you pointed at it; or
- **API key (for automation):** in the Vultr dashboard go to
  Account → API → Enable API, create a Personal Access Token, and provide it
  via secure entry (never paste it in chat). With it, an instance can be
  created with the Vultr API (`POST https://api.vultr.com/v2/instances`).
