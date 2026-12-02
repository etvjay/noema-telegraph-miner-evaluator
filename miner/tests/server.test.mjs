import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "../dist/server.js";
import { loadRegistry } from "../dist/miner.js";
import { createHash } from "node:crypto";

// Server tests stay offline/deterministic: the live Blockscout fallback
// is covered by tests/live.test.mjs with a stub fetch.
process.env.MINER_LIVE_LOOKUP = "0";

const registry = loadRegistry();
let base;
let server;

test.before(async () => {
  server = createServer(registry);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  base = `http://127.0.0.1:${addr.port}`;
});

test.after(() => {
  server.close();
});

async function post(path, body) {
  const res = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: await res.json() };
}

test("GET /health returns ok + supported intents", async () => {
  const res = await fetch(`${base}/health`);
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.status, "ok");
  assert.deepEqual(json.supported_intents, [
    "TOKEN_HOLDER_COUNT_GENERAL",
    "TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL",
  ]);
  assert.ok(json.not_ready_intents.includes("SMART_CONTRACT_AUDIT_GENERAL"));
});

test("GET /telegraph.yaml serves the file byte-for-byte", async () => {
  const res = await fetch(`${base}/telegraph.yaml`);
  assert.equal(res.status, 200);
  const served = Buffer.from(await res.arrayBuffer());
  const onDisk = readFileSync(new URL("../telegraph.yaml", import.meta.url));
  assert.ok(served.equals(onDisk), "served YAML must equal the file on disk (hash discipline)");
  const hash = createHash("sha256").update(served).digest("hex");
  assert.match(hash, /^[0-9a-f]{64}$/);
});

test("POST /resolve over HTTP: USDC 200, unknown 404", async () => {
  const ok = await post("/resolve", {
    contract: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
    chain: "base-sepolia",
  });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.object.status, "RESOLVED");
  const unknown = await post("/resolve", {
    contract: "0x0000000000000000000000000000000000000000",
    chain: "base-sepolia",
  });
  assert.equal(unknown.status, 404);
  assert.equal(unknown.json.object.status, "INSUFFICIENT_EVIDENCE");
});

test("per-intent endpoints over HTTP incl. GET query form", async () => {
  const holders = await post("/token-holders", {
    token: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
    chain: "base-sepolia",
  });
  assert.equal(holders.status, 200);
  assert.equal(holders.json.holders_count, 986496);

  const getHolders = await fetch(
    `${base}/token-holders?token=USDC&chain=base-sepolia`,
  );
  assert.equal(getHolders.status, 200);
  assert.equal((await getHolders.json()).holders_count, 986496);

  const supply = await post("/token-supply", { token: "OUSG", chain: "ethereum" });
  assert.equal(supply.status, 200);
  assert.ok(typeof supply.json.total_supply === "number");

  const reserve = await post("/reserve", { asset: "USDC" });
  assert.equal(reserve.status, 503);
  const sanctions = await post("/sanctions-screen", { name: "Jane Example" });
  assert.equal(sanctions.status, 503);
  const audit = await post("/audit", {
    contract: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
    chain: "base-sepolia",
  });
  assert.equal(audit.status, 503);
  assert.equal(audit.json.status, "NOT_READY");
});

test("unknown route -> 404 JSON", async () => {
  const res = await fetch(`${base}/nope`);
  assert.equal(res.status, 404);
});

test("unknown intent token -> 404 INSUFFICIENT_EVIDENCE (live lookup off in tests)", async () => {
  const supply = await post("/token-supply", { token: "NOPE" });
  assert.equal(supply.status, 404);
  assert.equal(supply.json.status, "INSUFFICIENT_EVIDENCE");
  const holders = await post("/token-holders", {
    token: "0x0000000000000000000000000000000000000001",
    chain: "base-sepolia",
  });
  assert.equal(holders.status, 404);
  assert.equal(holders.json.status, "INSUFFICIENT_EVIDENCE");
});
