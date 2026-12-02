/**
 * Dry run: starts the miner on an ephemeral port and exercises every route
 * with the labelled fixture data. No network, no payment, no registration.
 * Exit 0 only if every check passes.
 */
import { createServer } from "./server.js";
import { buildCaseCObject, loadRegistry, semanticCaseB } from "./miner.js";
import { computeEvidenceRoot, computeObjectRoot, usdcVsUsdcE, validateObject } from "./noema.js";

type Check = { name: string; pass: boolean; detail: string };
const checks: Check[] = [];
function check(name: string, pass: boolean, detail = "") {
  checks.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

async function main() {
  const registry = loadRegistry();
  const server = createServer(registry);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("no listen address");
  const base = `http://127.0.0.1:${addr.port}`;

  async function req(path: string, init?: RequestInit) {
    const res = await fetch(`${base}${path}`, init);
    const text = await res.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* keep raw */
    }
    return { status: res.status, json: json as Record<string, unknown> | null, text };
  }

  // /health
  const health = await req("/health");
  check("GET /health 200 + ok", health.status === 200 && health.json?.status === "ok", JSON.stringify(health.json?.supported_intents));

  // /telegraph.yaml byte-for-byte
  const yamlRes = await fetch(`${base}/telegraph.yaml`);
  const yamlText = await yamlRes.text();
  check("GET /telegraph.yaml 200 + kind miner", yamlRes.status === 200 && yamlText.includes("kind: miner"), `bytes=${yamlText.length}`);

  // /resolve USDC Base Sepolia
  const usdc = await req("/resolve", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ contract: "0x036CbD53842c5426634e7929541eC2318f3dCF7e", chain: "base-sepolia" }),
  });
  const obj = usdc.json?.object as Record<string, unknown> | undefined;
  check("POST /resolve USDC 200 + known", usdc.status === 200 && usdc.json?.known === true);
  check("resolve: 20 fields present", !!obj && ["id","version","classification","identifiers","representations","relationships","parties","rights","obligations","restrictions","economics","claims","evidence","attestations","exceptions","provenance","verification","status","createdAt","updatedAt"].every((f) => f in obj), `status=${obj?.status}`);
  check("resolve: validation clean", Array.isArray(usdc.json?.validationViolations) && (usdc.json?.validationViolations as unknown[]).length === 0, JSON.stringify(usdc.json?.validationViolations));
  if (obj) {
    const replayRoot = computeObjectRoot(obj as never);
    const replayEvidence = computeEvidenceRoot((obj.evidence as never[]).map((e) => e as never));
    const ver = obj.verification as Record<string, unknown>;
    check("resolve: objectRoot replays", replayRoot === ver.objectRoot, `${replayRoot.slice(0, 18)}…`);
    check("resolve: evidenceRoot replays", replayEvidence === ver.evidenceRoot);
    check("resolve: status RESOLVED", obj.status === "RESOLVED");
  }

  // /resolve unknown contract -> 404 + INSUFFICIENT_EVIDENCE
  const unknown = await req("/resolve", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ contract: "0x0000000000000000000000000000000000000000", chain: "base-sepolia" }),
  });
  check("POST /resolve unknown 404 + INSUFFICIENT_EVIDENCE", unknown.status === 404 && (unknown.json?.object as Record<string, unknown>)?.status === "INSUFFICIENT_EVIDENCE");

  // /resolve OUSG vs USDY -> ambiguous, never hard-coded similar
  const pair = await req("/resolve", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      contract: "0x1B19C19393e2d034D8Ff31ff34c81252FcBbee92",
      chain: "ethereum",
      compareWith: { contract: "0x96F6eF951840721AdBF46Ac996b59E0235CB985C", chain: "ethereum" },
    }),
  });
  const pairObj = pair.json?.object as Record<string, unknown> | undefined;
  const pairExceptions = (pairObj?.exceptions as { type: string }[] | undefined) ?? [];
  check("resolve OUSG vs USDY: RELATIONSHIP_AMBIGUOUS, not hard-coded similar", pairExceptions.some((e) => e.type === "RELATIONSHIP_AMBIGUOUS"), `status=${pairObj?.status}`);

  // per-intent endpoints
  const holders = await req("/token-holders", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: "0x036CbD53842c5426634e7929541eC2318f3dCF7e", chain: "base-sepolia" }),
  });
  check("POST /token-holders shape", holders.status === 200 && holders.json?.holders_count === 986496 && holders.json?.token_symbol === "USDC", JSON.stringify(holders.json));
  const holdersUnknown = await req("/token-holders", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: "0x0000000000000000000000000000000000000001", chain: "base-sepolia" }),
  });
  check("POST /token-holders unknown 404, no invented count", holdersUnknown.status === 404);
  const supply = await req("/token-supply", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: "OUSG", chain: "ethereum" }),
  });
  check("POST /token-supply shape (whole tokens)", supply.status === 200 && typeof supply.json?.total_supply === "number" && (supply.json?.total_supply as number) > 1000000, JSON.stringify(supply.json));
  const reserve = await req("/reserve", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ asset: "USDC" }),
  });
  check("POST /reserve fail-closed 503", reserve.status === 503 && (reserve.json as Record<string, unknown>)?.status === "INSUFFICIENT_EVIDENCE");
  const sanctions = await req("/sanctions-screen", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "Jane Example" }),
  });
  check("POST /sanctions-screen fail-closed 503 (no false clearance)", sanctions.status === 503 && (sanctions.json as Record<string, unknown>)?.status === "INSUFFICIENT_EVIDENCE");
  const audit = await req("/audit", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ contract: "0x036CbD53842c5426634e7929541eC2318f3dCF7e", chain: "base-sepolia" }),
  });
  check("POST /audit NOT-READY 503", audit.status === 503 && (audit.json as Record<string, unknown>)?.status === "NOT_READY");

  // Semantic cases (code-level)
  const b = semanticCaseB(registry);
  check("Case B: institutional vs retail -> SIMILAR_EXPOSURE_TO / NOT_EQUIVALENT", b.relationship === "SIMILAR_EXPOSURE_TO" && b.equivalence === "NOT_EQUIVALENT");
  const usdcE = usdcVsUsdcE();
  check("USDC vs USDC.e: never equivalent", usdcE.outcome === "SIMILAR_EXPOSURE_TO");
  const c = buildCaseCObject();
  check("Case C: STALE NAV -> object STALE", c.object.status === "STALE");
  check("Case C: STALE NAV -> mandate BLOCK", c.decisionReceipt.decision === "BLOCK", c.decisionReceipt.reasonCodes.join(","));
  check("Case C: object validates", validateObject(c.object).length === 0);

  // Reproducibility: resolve twice -> same roots
  const usdc2 = await req("/resolve", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ contract: "0x036CbD53842c5426634e7929541eC2318f3dCF7e", chain: "base-sepolia" }),
  });
  const v1 = (usdc.json?.object as Record<string, unknown>)?.verification as Record<string, unknown>;
  const v2 = (usdc2.json?.object as Record<string, unknown>)?.verification as Record<string, unknown>;
  check("reproducibility: same inputs -> same objectRoot + evidenceRoot", v1?.objectRoot === v2?.objectRoot && v1?.evidenceRoot === v2?.evidenceRoot);

  server.close();
  const failed = checks.filter((c) => !c.pass).length;
  console.log(`\ndry-run: ${checks.length - failed}/${checks.length} checks passed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error("dry-run error:", err);
  process.exit(1);
});
