import test from "node:test";
import assert from "node:assert/strict";
import {
  answerHolderCount,
  answerTotalSupply,
  loadRegistry,
} from "../dist/miner.js";
import {
  fetchEtherscanHolders,
  isContractAddress,
  lookupByAddress,
  lookupBySymbol,
  normalizeChain,
  parseEtherscanHolders,
  parseTokenRecord,
  resolveAddressViaCoinGecko,
  resolveLive,
  resolveLiveHolders,
  splitTokenChain,
} from "../dist/live.js";

const registry = loadRegistry();

const USDT = "0xdAC17F958D2ee523a2206206994597C13D831ec7";
const DAI = "0x6B175474E89094C44Da98b954EedeAC495271d0F";
// Real addresses from the fourth activation rejection (2026-12-02):
// SAFE = the Safe governance token (the grading question that 404'd);
// TRUSD = Tori trUSD (the grading question that passed, 562 holders).
const SAFE = "0x5aFE3855358E112B5647B952709E6165e1c1eeee";
const TRUSD = "0xd0580192E98eA6CEB9c7b6191Ed2E27560911697";
// Synthetic token whose Blockscout record has no holder count.
const EDGE = "0x1234567890AbcdEF1234567890aBcdef12345678";

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

function textResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => body,
  };
}

/** Canned Blockscout: eth has USDT + DAI; base-sepolia has USDC; nothing else. */
function stubFetch(url) {
  const u = new URL(url);
  const host = u.host;
  const path = u.pathname;
  if (host === "eth.blockscout.com" && path === `/api/v2/tokens/${USDT}`) {
    return Promise.resolve(jsonResponse(200, {
      address_hash: USDT, symbol: "USDT", decimals: "6",
      total_supply: "80281676136944737", holders_count: "17028042",
      type: "ERC-20",
    }));
  }
  if (host === "eth.blockscout.com" && path === `/api/v2/tokens/${DAI}`) {
    return Promise.resolve(jsonResponse(200, {
      address_hash: DAI, symbol: "DAI", decimals: "18",
      total_supply: "4334701230663073152384577495", holders_count: "803925",
      type: "ERC-20",
    }));
  }
  if (host === "eth.blockscout.com" && path === "/api/v2/search") {
    const q = (u.searchParams.get("q") ?? "").toUpperCase();
    if (q === "USDT") {
      return Promise.resolve(jsonResponse(200, { items: [
        { type: "ens_domain", name: "usdt.eth" },
        { type: "token", token_type: "ERC-20", symbol: "USDT",
          name: "Tether", address_hash: USDT },
      ] }));
    }
    return Promise.resolve(jsonResponse(200, { items: [] }));
  }
  if (path.startsWith("/api/v2/tokens/0x0000000000000000000000000000000000000001")) {
    return Promise.resolve(jsonResponse(404, { message: "Not found" }));
  }
  if (host === "eth.blockscout.com" && path === "/api/v2/tokens/0x5C69bEe701ef814a2B6a3EDD4B1652CB7eF75aF2C") {
    // Uniswap V2 factory: a contract, not a token record.
    return Promise.resolve(jsonResponse(200, {
      address_hash: "0x5C69bEe701ef814a2B6a3EDD4B1652CB7eF75aF2C",
      symbol: null, decimals: null, total_supply: null,
      holders_count: null, type: null,
    }));
  }
  // SAFE / TRUSD / EDGE records (CoinGecko resolves to lowercase
  // addresses, so match case-insensitively).
  if (host === "eth.blockscout.com" && path.toLowerCase() === `/api/v2/tokens/${SAFE.toLowerCase()}`) {
    return Promise.resolve(jsonResponse(200, {
      address_hash: SAFE, symbol: "SAFE", decimals: "18",
      total_supply: "1000000000000000000000000000", holders_count: "12278",
      type: "ERC-20",
    }));
  }
  if (host === "eth.blockscout.com" && path.toLowerCase() === `/api/v2/tokens/${TRUSD.toLowerCase()}`) {
    return Promise.resolve(jsonResponse(200, {
      address_hash: TRUSD, symbol: "TRUSD", decimals: "18",
      total_supply: "1000000000000000000000000", holders_count: "562",
      type: "ERC-20",
    }));
  }
  if (host === "eth.blockscout.com" && path.toLowerCase() === `/api/v2/tokens/${EDGE.toLowerCase()}`) {
    return Promise.resolve(jsonResponse(200, {
      address_hash: EDGE, symbol: "EDGE", decimals: "18",
      total_supply: "1000000000000000000000", holders_count: null,
      type: "ERC-20",
    }));
  }
  return Promise.resolve(jsonResponse(404, { message: "Not found" }));
}

/** The same canned Blockscout, plus CoinGecko (search + coin detail)
 *  and Etherscan token pages. Blockscout search for SAFE returns no
 *  match here — that is the real behaviour in miniature: the search is
 *  too slow to be usable, so SAFE must resolve via CoinGecko. */
function stubFetchWithEtherscan(url) {
  const u = new URL(url);
  if (u.host === "api.coingecko.com") {
    if (u.pathname === "/api/v3/search") {
      // CoinGecko's search param is `query` (Blockscout's is `q`).
      const q = (u.searchParams.get("query") ?? "").toUpperCase();
      if (q === "SAFE") {
        return Promise.resolve(jsonResponse(200, { coins: [
          { id: "safe", name: "Safe", symbol: "SAFE", market_cap_rank: 329 },
          { id: "safecoin", name: "SAFEbit", symbol: "SAFE", market_cap_rank: 1158 },
          { id: "safe-coin-2", name: "SafeCoin", symbol: "SAFE", market_cap_rank: 2149 },
          { id: "safe-2", name: "SAFE", symbol: "SAFE", market_cap_rank: 9580 },
          { id: "safe-anwang", name: "SAFE(AnWang)", symbol: "SAFE", market_cap_rank: null },
        ] }));
      }
      if (q === "TRUSD") {
        return Promise.resolve(jsonResponse(200, { coins: [
          { id: "tori-trusd", name: "Tori trUSD", symbol: "TRUSD", market_cap_rank: 304 },
          { id: "tori-ecosystem-vault", name: "Tori Ecosystem Vault", symbol: "ETRUSD", market_cap_rank: 1155 },
        ] }));
      }
      return Promise.resolve(jsonResponse(200, { coins: [] }));
    }
    if (u.pathname === "/api/v3/coins/safe") {
      return Promise.resolve(jsonResponse(200, {
        id: "safe", symbol: "safe", name: "Safe",
        platforms: { ethereum: SAFE.toLowerCase(), xdai: "0x4d18815d14fe5c3304e87b3fa18318baa5c23820" },
      }));
    }
    if (u.pathname === "/api/v3/coins/tori-trusd") {
      return Promise.resolve(jsonResponse(200, {
        id: "tori-trusd", symbol: "trusd", name: "Tori trUSD",
        platforms: { ethereum: TRUSD },
      }));
    }
    return Promise.resolve(jsonResponse(404, { error: "coin not found" }));
  }
  if (u.host === "etherscan.io" && u.pathname.startsWith("/token/")) {
    const addr = u.pathname.split("/")[2].toLowerCase();
    const counts = {
      [USDT.toLowerCase()]: "15,479,211",
      [SAFE.toLowerCase()]: "12,310",
      [TRUSD.toLowerCase()]: "561",
      [EDGE.toLowerCase()]: "42",
    };
    const c = counts[addr];
    if (c) {
      return Promise.resolve(textResponse(200,
        `<html><body><span title="Holders: ${c} | As at Dec-02-2026 08:00:00 AM (UTC)">Holders: ${c} | As at Dec-02-2026 08:00:00 AM (UTC)</span></body></html>`));
    }
    return Promise.resolve(textResponse(404, "<html>not found</html>"));
  }
  return stubFetch(url);
}

// CoinGecko rate-limited: every search returns 429.
function rateLimitedFetch(url) {
  const u = new URL(url);
  if (u.host === "api.coingecko.com") {
    return Promise.resolve(jsonResponse(429, { error: "rate limit" }));
  }
  return stubFetch(url);
}

const throwingFetch = async () => {
  throw new Error("no network in tests");
};

test("live: parseTokenRecord accepts a real ERC-20 record, rejects non-tokens", () => {
  const ok = parseTokenRecord(
    { type: "ERC-20", symbol: "USDT", decimals: "6",
      total_supply: "80281676136944737", holders_count: "17028042",
      address_hash: USDT },
    "ethereum", "https://eth.blockscout.com",
  );
  assert.ok(ok);
  assert.equal(ok.symbol, "USDT");
  assert.equal(ok.decimals, 6);
  assert.equal(ok.holdersCount, 17028042);
  assert.equal(ok.source, `https://eth.blockscout.com/token/${USDT}`);
  assert.equal(parseTokenRecord({ type: null, total_supply: null }, "ethereum", "https://eth.blockscout.com"), null);
  assert.equal(parseTokenRecord({ type: "ERC-20", total_supply: "abc", decimals: "6" }, "ethereum", "https://eth.blockscout.com"), null);
  assert.equal(parseTokenRecord(null, "ethereum", "https://eth.blockscout.com"), null);
});

test("live: lookupByAddress finds USDT on ethereum, 404s unknown addresses", async () => {
  const usdt = await lookupByAddress(stubFetch, USDT, "ethereum");
  assert.ok(usdt);
  assert.equal(usdt.symbol, "USDT");
  assert.equal(usdt.chain, "ethereum");
  const nope = await lookupByAddress(
    stubFetch, "0x0000000000000000000000000000000000000001", "ethereum",
  );
  assert.equal(nope, null);
});

test("live: lookupByAddress with no chain tries ethereum first", async () => {
  const dai = await lookupByAddress(stubFetch, DAI);
  assert.ok(dai);
  assert.equal(dai.symbol, "DAI");
  assert.equal(dai.chain, "ethereum");
});

test("live: lookupBySymbol resolves USDT via search, misses unknown symbols", async () => {
  const usdt = await lookupBySymbol(stubFetch, "USDT", "ethereum");
  assert.ok(usdt);
  assert.equal(usdt.symbol, "USDT");
  assert.equal(await lookupBySymbol(stubFetch, "NOPE", "ethereum"), null);
});

test("live: resolveLive handles addresses, symbols, and token:chain hints", async () => {
  const byAddr = await resolveLive(stubFetch, USDT);
  assert.ok(byAddr && byAddr.symbol === "USDT");
  const bySymbol = await resolveLive(stubFetch, "USDT", "ethereum");
  assert.ok(bySymbol && bySymbol.symbol === "USDT");
  const hinted = await resolveLive(stubFetch, `${USDT}:ethereum`);
  assert.ok(hinted && hinted.chain === "ethereum");
  assert.equal(await resolveLive(stubFetch, "NOPE"), null);
  assert.equal(await resolveLive(throwingFetch, USDT), null, "network failure -> null, never a guess");
});

test("live: chain normalisation and token/chain splitting", () => {
  assert.equal(normalizeChain("Ethereum"), "ethereum");
  assert.equal(normalizeChain("ETH"), "ethereum");
  assert.equal(normalizeChain("base_sepolia"), "base-sepolia");
  assert.equal(normalizeChain("OP-Mainnet"), "optimism");
  assert.deepEqual(splitTokenChain("USDT:ethereum"), { token: "USDT", chain: "ethereum" });
  assert.deepEqual(splitTokenChain("USDT"), { token: "USDT" });
  assert.equal(isContractAddress(USDT), true);
  assert.equal(isContractAddress("USDT"), false);
});

test("intent TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL: live USDT answer via stub fetch", async () => {
  const out = await answerTotalSupply(
    registry, { token: USDT }, { fetchImpl: stubFetch },
  );
  assert.equal(out.ok, true);
  assert.equal(out.status, 200);
  assert.ok(Math.abs(out.answer.total_supply - 80281676136.944737) < 0.001);
  assert.equal(out.answer.token_symbol, "USDT");
  assert.equal(out.answer.live, true);
  assert.ok(String(out.answer.source).includes("eth.blockscout.com/token/"));
  assert.equal(out.answer.snapshot, undefined);
});

test("intent TOKEN_HOLDER_COUNT_GENERAL: live USDT holders via stub fetch", async () => {
  const out = await answerHolderCount(
    registry, { token: "USDT", chain: "ethereum" }, { fetchImpl: stubFetch },
  );
  assert.equal(out.ok, true);
  assert.equal(out.answer.holders_count, 17028042);
  assert.equal(out.answer.token_symbol, "USDT");
  assert.equal(out.answer.live, true);
});

test("intent: live lookup failure stays 404 INSUFFICIENT_EVIDENCE", async () => {
  const supply = await answerTotalSupply(
    registry, { token: "0x0000000000000000000000000000000000000001" },
    { fetchImpl: stubFetch },
  );
  assert.equal(supply.status, 404);
  assert.equal(supply.error.status, "INSUFFICIENT_EVIDENCE");
  const holders = await answerHolderCount(
    registry,
    { token: "0x0000000000000000000000000000000000000001", chain: "ethereum" },
    { fetchImpl: throwingFetch },
  );
  assert.equal(holders.status, 404);
  const nonToken = await answerTotalSupply(
    registry,
    { token: "0x5C69bEe701ef814a2B6a3EDD4B1652CB7eF75aF2C" },
    { fetchImpl: stubFetch },
  );
  assert.equal(nonToken.status, 404, "non-token contract is no data, not a zero supply");
});

// --- Fourth activation rejection (2026-12-02): CoinGecko symbol
// resolution + Etherscan-family holder counts. -------------------------

test("live: resolveAddressViaCoinGecko picks the best-ranked exact-symbol match", async () => {
  const safe = await resolveAddressViaCoinGecko(
    stubFetchWithEtherscan, "SAFE", "ethereum",
  );
  assert.ok(safe);
  assert.equal(safe.address.toLowerCase(), SAFE.toLowerCase());
  assert.equal(safe.chain, "ethereum");
  const trusd = await resolveAddressViaCoinGecko(
    stubFetchWithEtherscan, "trUSD", "ethereum",
  );
  assert.ok(trusd);
  assert.equal(trusd.address, TRUSD);
  assert.equal(
    await resolveAddressViaCoinGecko(stubFetchWithEtherscan, "NOPE", "ethereum"),
    null,
    "no exact symbol match -> null, never a name-only guess",
  );
  assert.equal(
    await resolveAddressViaCoinGecko(rateLimitedFetch, "SAFE", "ethereum"),
    null,
    "CoinGecko 429 -> null, caller falls back to Blockscout search",
  );
  assert.equal(
    await resolveAddressViaCoinGecko(stubFetchWithEtherscan, "SAFE", "base-sepolia"),
    null,
    "testnet chains have no CoinGecko platform -> null",
  );
});

test("live: parseEtherscanHolders extracts the count from a token page", () => {
  assert.equal(
    parseEtherscanHolders('<span>Holders: 927,254 | As at Dec-02-2026 07:58:00 AM (UTC)</span>'),
    927254,
  );
  assert.equal(
    parseEtherscanHolders('<span>Holders: 1,383 | As at Dec-02-2026 08:06:01 AM (UTC)</span>'),
    1383,
  );
  assert.equal(parseEtherscanHolders("<html>no holders here</html>"), null);
  assert.equal(
    parseEtherscanHolders('<span>Holders: 0 | As at Dec-02-2026 08:00:49 AM (UTC)</span>'),
    0,
    "a zero is parsed (the caller treats it as no data)",
  );
});

test("live: fetchEtherscanHolders reads the count, 0 and 404 are no data", async () => {
  const safe = await fetchEtherscanHolders(
    stubFetchWithEtherscan, SAFE, "ethereum",
  );
  assert.ok(safe);
  assert.equal(safe.count, 12310);
  assert.ok(safe.source.includes("etherscan.io/token/"));
  assert.equal(
    await fetchEtherscanHolders(
      stubFetchWithEtherscan, "0x0000000000000000000000000000000000000001", "ethereum",
    ),
    null,
    "page 404 -> null",
  );
  assert.equal(
    await fetchEtherscanHolders(stubFetch, USDT, "ethereum"),
    null,
    "plain stub has no Etherscan page -> null (Blockscout fallback)",
  );
});

test("live: lookupBySymbol resolves SAFE via CoinGecko when Blockscout search is unusable", async () => {
  // The stub's Blockscout search returns no match for SAFE (the real
  // search takes 38–94 s and always times out), so this only passes if
  // CoinGecko is tried first.
  const safe = await lookupBySymbol(stubFetchWithEtherscan, "SAFE", "ethereum");
  assert.ok(safe);
  assert.equal(safe.symbol, "SAFE");
  assert.equal(safe.chain, "ethereum");
  assert.equal(safe.holdersCount, 12278);
  const trusd = await lookupBySymbol(stubFetchWithEtherscan, "trUSD", "ethereum");
  assert.ok(trusd);
  assert.equal(trusd.symbol, "TRUSD");
  assert.equal(trusd.holdersCount, 562);
});

test("live: resolveLiveHolders answers with the Etherscan count when available", async () => {
  const usdt = await resolveLiveHolders(stubFetchWithEtherscan, USDT, "ethereum");
  assert.ok(usdt);
  // Etherscan 15,479,211 is the answered count; Blockscout 17,028,042
  // is kept as the cross-check, not silently averaged in.
  assert.equal(usdt.holdersCount, 15479211);
  assert.equal(usdt.holdersCountEtherscan, 15479211);
  assert.equal(usdt.holdersCountBlockscout, 17028042);
  assert.ok(usdt.source.includes("etherscan.io/token/"));
});

test("live: resolveLiveHolders falls back to Blockscout when Etherscan is unavailable", async () => {
  const usdt = await resolveLiveHolders(stubFetch, USDT, "ethereum");
  assert.ok(usdt);
  assert.equal(usdt.holdersCount, 17028042);
  assert.equal(usdt.holdersCountEtherscan, null);
  assert.equal(usdt.holdersCountBlockscout, 17028042);
  assert.ok(usdt.source.includes("eth.blockscout.com/token/"));
});

test("live: resolveLiveHolders answers from Etherscan when Blockscout has no count", async () => {
  const edge = await resolveLiveHolders(stubFetchWithEtherscan, EDGE, "ethereum");
  assert.ok(edge);
  assert.equal(edge.holdersCount, 42);
  assert.equal(edge.holdersCountEtherscan, 42);
  assert.equal(edge.holdersCountBlockscout, null);
});

test("intent TOKEN_HOLDER_COUNT_GENERAL: live SAFE answer (the grading question that 404'd)", async () => {
  const out = await answerHolderCount(
    registry, { token: "SAFE", chain: "ethereum" },
    { fetchImpl: stubFetchWithEtherscan },
  );
  assert.equal(out.ok, true);
  assert.equal(out.status, 200);
  assert.equal(out.answer.holders_count, 12310);
  assert.equal(out.answer.token_symbol, "SAFE");
  assert.equal(out.answer.live, true);
  assert.ok(String(out.answer.source).includes("etherscan.io/token/"));
  assert.equal(out.answer.holders_count_etherscan, 12310);
  assert.equal(out.answer.holders_count_blockscout, 12278);
});

test("intent TOKEN_HOLDER_COUNT_GENERAL: live USDT holders uses the Etherscan count", async () => {
  const out = await answerHolderCount(
    registry, { token: "USDT", chain: "ethereum" },
    { fetchImpl: stubFetchWithEtherscan },
  );
  assert.equal(out.ok, true);
  // Etherscan 15,479,211, NOT the Blockscout 17,028,042 (+10% high).
  assert.equal(out.answer.holders_count, 15479211);
  assert.equal(out.answer.holders_count_etherscan, 15479211);
  assert.equal(out.answer.holders_count_blockscout, 17028042);
});
