/**
 * Live Blockscout resolution for tokens outside the labelled registry.
 *
 * Why this exists (2026-12-02, third activation rejection): the devnode
 * graded TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL with 5 questions; the miner
 * answered 1 (a labelled registry asset) and 404'd the other 4 — the
 * grading tokens are real ERC-20s (e.g. USDT, DAI) that are not in the
 * 3-asset labelled registry. The Caddy access log proves it: the devnode's
 * Go client POSTed /token-supply 5 times at 07:01:43–45Z, 4× 404 + 1× 200,
 * exactly matching "asked 5, answered 1". Routing was fine; coverage was
 * the gap. A miner that can only answer 3 tokens cannot pass a 5-question
 * grading round drawn from the live token universe.
 *
 * Evidence model (unchanged Noema rule: evidence before inference, never
 * an invented number): a live answer is a fresh, verifiable read from the
 * public Blockscout v2 API for the token's chain — the same source the
 * labelled snapshots were observed from once. The answer carries
 * `source` = the Blockscout token page, `observed_at` = request time, and
 * `live: true` (NOT `snapshot: true`). Nothing is cached, nothing is
 * guessed: if Blockscout has no ERC-20 record for the token, or the
 * request fails/times out, the miner falls back to the same 404
 * INSUFFICIENT_EVIDENCE as before. Fail-closed is preserved, not
 * weakened: an unknown token still yields no number.
 *
 * Resolution order (deterministic, bounded by a ~20 s overall deadline):
 *  - Contract address + known chain -> that chain's Blockscout instance.
 *  - Contract address, no/unknown chain -> instances in priority order
 *    (ethereum first: grading tokens are overwhelmingly mainnet majors).
 *  - Symbol/name -> Blockscout search on the same instance order; an
 *    exact symbol-or-name match for an ERC-20 token wins.
 * A token value may carry a chain hint ("0x...:ethereum", "USDT@base");
 * the hint is honoured when present and the explicit `chain` param wins.
 */

export interface LiveToken {
  symbol: string;
  decimals: number;
  totalSupplyRaw: string;
  holdersCount: number | null;
  chain: string;
  source: string;
}

export type FetchImpl = (
  url: string,
  init?: RequestInit,
) => Promise<Response>;

const FETCH_TIMEOUT_MS = 8000;
const OVERALL_DEADLINE_MS = 20000;

interface Instance {
  chain: string;
  base: string;
}

const INSTANCES: Instance[] = [
  { chain: "ethereum", base: "https://eth.blockscout.com" },
  { chain: "base", base: "https://base.blockscout.com" },
  { chain: "arbitrum", base: "https://arbitrum.blockscout.com" },
  { chain: "optimism", base: "https://optimism.blockscout.com" },
  { chain: "polygon", base: "https://polygon.blockscout.com" },
  { chain: "bnb", base: "https://bsc.blockscout.com" },
  { chain: "avalanche", base: "https://avax.blockscout.com" },
  { chain: "gnosis", base: "https://gnosis.blockscout.com" },
  { chain: "base-sepolia", base: "https://base-sepolia.blockscout.com" },
  { chain: "sepolia", base: "https://eth-sepolia.blockscout.com" },
];

const CHAIN_ALIASES: Record<string, string> = {
  eth: "ethereum",
  mainnet: "ethereum",
  ethereum: "ethereum",
  base: "base",
  "base-mainnet": "base",
  "arbitrum-one": "arbitrum",
  arbitrum: "arbitrum",
  arb1: "arbitrum",
  optimism: "optimism",
  "op-mainnet": "optimism",
  "optimistic-ethereum": "optimism",
  polygon: "polygon",
  matic: "polygon",
  bnb: "bnb",
  bsc: "bnb",
  "bnb-smart-chain": "bnb",
  avalanche: "avalanche",
  "avalanche-c-chain": "avalanche",
  gnosis: "gnosis",
  xdai: "gnosis",
  "base-sepolia": "base-sepolia",
  "base-sepolia-testnet": "base-sepolia",
  sepolia: "sepolia",
  "ethereum-sepolia": "sepolia",
};

export function normalizeChain(chain?: string): string | undefined {
  if (!chain) return undefined;
  const key = chain.trim().toLowerCase().replace(/[\s_]+/g, "-");
  return CHAIN_ALIASES[key] ?? key;
}

export function isContractAddress(token: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(token.trim());
}

/** Split a "token:chain" / "token@chain" hint; the explicit chain param wins. */
export function splitTokenChain(token: string): {
  token: string;
  chain?: string;
} {
  const m = token.trim().match(/^(.*?)[@:\s]+([a-z0-9][a-z0-9-]*)$/i);
  if (!m) return { token: token.trim() };
  const hint = normalizeChain(m[2]);
  if (!hint) return { token: token.trim() };
  // Only treat the suffix as a chain hint when it names a known chain;
  // otherwise the whole value is the token (e.g. a symbol with a colon).
  if (!INSTANCES.some((i) => i.chain === hint)) return { token: token.trim() };
  return { token: m[1].trim(), chain: hint };
}

function instancesFor(chain?: string): Instance[] {
  const norm = normalizeChain(chain);
  if (!norm) return INSTANCES;
  const one = INSTANCES.find((i) => i.chain === norm);
  // Known chain -> only its instance (a same-address token on another
  // chain is a different token; answering it would be a wrong-chain
  // number). Unknown chain -> whole priority list as a last resort.
  return one ? [one] : INSTANCES;
}

async function fetchJson(
  fetchImpl: FetchImpl,
  url: string,
  timeoutMs = FETCH_TIMEOUT_MS,
): Promise<unknown | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      signal: ctrl.signal,
      headers: { accept: "application/json" },
    });
    if (!res.ok) return null;
    return (await res.json()) as unknown;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** A Blockscout token record is usable only as a real ERC-20 with a
 *  numeric raw total supply and integer decimals. Anything else (EOA,
 *  non-token contract, null fields) is "no data", not a zero. */
export function parseTokenRecord(
  data: unknown,
  chain: string,
  base: string,
): LiveToken | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (d.type !== "ERC-20" && d.type !== "ERC20") return null;
  const total = d.total_supply;
  if (typeof total !== "string" || !/^\d+$/.test(total)) return null;
  const dec = Number(d.decimals);
  if (!Number.isInteger(dec) || dec < 0 || dec > 36) return null;
  const holdersRaw = d.holders_count;
  const holders =
    holdersRaw === null || holdersRaw === undefined
      ? null
      : Number(holdersRaw);
  if (
    holders !== null &&
    (!Number.isFinite(holders) || holders < 0)
  ) {
    return null;
  }
  const symbol = typeof d.symbol === "string" ? d.symbol : "";
  const address =
    typeof d.address_hash === "string" ? d.address_hash : "";
  return {
    symbol,
    decimals: dec,
    totalSupplyRaw: total,
    holdersCount: holders,
    chain,
    source: address ? `${base}/token/${address}` : `${base}/tokens`,
  };
}

function findSearchToken(
  data: unknown,
  query: string,
): { address: string } | null {
  if (!data || typeof data !== "object") return null;
  const items = (data as Record<string, unknown>).items;
  if (!Array.isArray(items)) return null;
  const needle = query.trim().toUpperCase();
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const it = item as Record<string, unknown>;
    if (it.type !== "token" || it.token_type !== "ERC-20") continue;
    const sym =
      typeof it.symbol === "string" ? it.symbol.toUpperCase() : "";
    const name =
      typeof it.name === "string" ? it.name.toUpperCase() : "";
    const addr =
      typeof it.address_hash === "string" ? it.address_hash : "";
    if (!addr) continue;
    if (sym === needle || name === needle) return { address: addr };
  }
  return null;
}

export async function lookupByAddress(
  fetchImpl: FetchImpl,
  address: string,
  chain?: string,
  deadline = Date.now() + OVERALL_DEADLINE_MS,
): Promise<LiveToken | null> {
  for (const inst of instancesFor(chain)) {
    if (Date.now() > deadline) return null;
    const data = await fetchJson(
      fetchImpl,
      `${inst.base}/api/v2/tokens/${address}`,
    );
    const parsed = parseTokenRecord(data, inst.chain, inst.base);
    if (parsed) return parsed;
  }
  return null;
}

export async function lookupBySymbol(
  fetchImpl: FetchImpl,
  symbol: string,
  chain?: string,
  deadline = Date.now() + OVERALL_DEADLINE_MS,
): Promise<LiveToken | null> {
  for (const inst of instancesFor(chain)) {
    if (Date.now() > deadline) return null;
    const data = await fetchJson(
      fetchImpl,
      `${inst.base}/api/v2/search?q=${encodeURIComponent(symbol)}`,
    );
    const hit = findSearchToken(data, symbol);
    if (!hit) continue;
    const rec = await fetchJson(
      fetchImpl,
      `${inst.base}/api/v2/tokens/${hit.address}`,
    );
    const parsed = parseTokenRecord(rec, inst.chain, inst.base);
    if (parsed) return parsed;
  }
  return null;
}

/** Resolve any token (contract address, symbol, or name) to a live
 *  Blockscout record, or null when no verifiable record exists. */
export async function resolveLive(
  fetchImpl: FetchImpl,
  token: string,
  chain?: string,
): Promise<LiveToken | null> {
  const split = splitTokenChain(token);
  const effChain = chain ?? split.chain;
  const deadline = Date.now() + OVERALL_DEADLINE_MS;
  if (isContractAddress(split.token)) {
    return lookupByAddress(fetchImpl, split.token, effChain, deadline);
  }
  if (/^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/.test(split.token)) {
    return lookupBySymbol(fetchImpl, split.token, effChain, deadline);
  }
  return null;
}
