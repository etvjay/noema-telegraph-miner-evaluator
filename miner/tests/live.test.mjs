import test from "node:test";
import assert from "node:assert/strict";
import {
  answerHolderCount,
  answerTotalSupply,
  loadRegistry,
} from "../dist/miner.js";
import {
  isContractAddress,
  lookupByAddress,
  lookupBySymbol,
  normalizeChain,
  parseTokenRecord,
  resolveLive,
  splitTokenChain,
} from "../dist/live.js";

const registry = loadRegistry();

const USDT = "0xdAC17F958D2ee523a2206206994597C13D831ec7";
const DAI = "0x6B175474E89094C44Da98b954EedeAC495271d0F";

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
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
  return Promise.resolve(jsonResponse(404, { message: "Not found" }));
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
