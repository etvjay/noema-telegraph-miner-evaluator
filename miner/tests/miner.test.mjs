import test from "node:test";
import assert from "node:assert/strict";
import {
  answerAudit,
  answerHolderCount,
  answerReserveAttestation,
  answerSanctionsScreen,
  answerTotalSupply,
  loadRegistry,
  resolve,
  wholeTokens,
} from "../dist/miner.js";
import { computeEvidenceRoot, computeObjectRoot } from "../dist/noema.js";

const registry = loadRegistry();
const USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
const OUSG = "0x1B19C19393e2d034D8Ff31ff34c81252FcBbee92";
const USDY = "0x96F6eF951840721AdBF46Ac996b59E0235CB985C";
const NVDAON = "0x2D1F7226Bd1F780AF6B9A49DCC0aE00E8Df4bDEE";
const NVDAX = "0xc845b2894dBddd03858fd2D643B4eF725fE0849d";

/** A fetch that always fails: proves the live fallback fails closed
 *  (404) when the network is unavailable, with no invented number. */
const throwingFetch = async () => {
  throw new Error("no network in tests");
};

test("registry: 5 real assets, all verified via free reads", () => {
  assert.equal(registry.assets.length, 5);
  assert.deepEqual(
    registry.assets.map((a) => a.symbol),
    ["USDC", "OUSG", "USDY", "NVDAON", "NVDAX"],
  );
  for (const a of registry.assets) {
    assert.equal(a.reserve_attestation, null, "no reserve attestation bundled");
    assert.equal(a.sanctions_list, null, "no sanctions list bundled");
    assert.equal(a.audit, null, "no audit bundled");
  }
});

test("resolve: USDC Base Sepolia returns a full 20-field canonical object", () => {
  const { object, verificationReceipt, known, validationViolations } = resolve(registry, {
    contract: USDC, chain: "base-sepolia",
  });
  assert.equal(known, true);
  assert.deepEqual(validationViolations, []);
  const fields = ["id","version","classification","identifiers","representations","relationships","parties","rights","obligations","restrictions","economics","claims","evidence","attestations","exceptions","provenance","verification","status","createdAt","updatedAt"];
  for (const f of fields) assert.ok(f in object, `missing field ${f}`);
  assert.equal(typeof object.version, "number");
  assert.equal(typeof object.createdAt, "number", "UnixMillis, not ISO strings");
  assert.equal(object.classification.primary, "OTHER");
  assert.equal(object.classification.claimRef, "claim:asset:usdc:base-sepolia:identity");
  assert.equal(object.status, "RESOLVED");
  assert.equal(object.verification.status, "PASS");
  assert.equal(object.verification.objectRoot, verificationReceipt.objectRoot);
  assert.equal(object.verification.evidenceRoot, verificationReceipt.evidenceRoot);
  // Roots replay from the returned object alone (evaluator E1/E3).
  assert.equal(computeObjectRoot(object), object.verification.objectRoot);
  assert.equal(computeEvidenceRoot(object.evidence), object.verification.evidenceRoot);
  // Claim states are never collapsed; all 9-state vocabulary respected.
  for (const cl of object.claims) {
    assert.ok(["UNKNOWN","OBSERVED","SOURCED","ATTESTED","VERIFIED","INFERRED","CONFLICTING","STALE","REVOKED"].includes(cl.state));
  }
  // Provenance links every claim to its evidence.
  for (const cl of object.claims) {
    for (const e of cl.evidenceRefs) {
      assert.ok(object.provenance.edges.some((edge) => edge.from === cl.id && edge.to === e));
    }
  }
});

test("resolve: NVDAON as a tokenized equity with sourced rights", () => {
  const { object, known, validationViolations } = resolve(registry, {
    contract: NVDAON, chain: "ethereum",
  });
  assert.equal(known, true);
  assert.deepEqual(validationViolations, []);
  assert.equal(object.classification.primary, "TOKENIZED_EQUITY");
  assert.equal(object.economics.values.holders_count, 7665);
  assert.ok(Math.abs(object.economics.values.total_supply_whole_tokens - 131301.421295) < 0.001);
  // Rights claims are SOURCED from Ondo's own documentation, with evidence refs.
  for (const property of ["redemption", "backing", "restriction"]) {
    const cl = object.claims.find((c) => c.property === property);
    assert.ok(cl, `missing ${property} claim`);
    assert.equal(cl.state, "SOURCED", `${property} claim must be SOURCED, never VERIFIED without an attestation`);
    assert.ok(cl.evidenceRefs.length > 0, `${property} claim needs an evidence ref`);
  }
  // The rights / obligations / restrictions wire the claims (no empty claimRefs).
  const redemption = object.claims.find((c) => c.property === "redemption");
  const backing = object.claims.find((c) => c.property === "backing");
  const restriction = object.claims.find((c) => c.property === "restriction");
  assert.ok(object.rights[0].claimRefs.includes(redemption.id));
  assert.ok(object.obligations[0].claimRefs.includes(backing.id));
  assert.ok(object.restrictions[0].claimRefs.includes(restriction.id));
  // The dated attestation was NOT retrieved (product page geo-restricted),
  // so the reserve-attestation claim stays UNKNOWN with the reason recorded
  // — and deriveStatus therefore yields PARTIALLY_RESOLVED, not RESOLVED.
  const attestation = object.claims.find((c) => c.property === "reserve_attestation");
  assert.ok(attestation, "missing reserve_attestation claim");
  assert.equal(attestation.state, "UNKNOWN");
  assert.ok(attestation.evidenceRefs.length > 0, "UNKNOWN attestation claim carries its retrieval-attempt evidence");
  assert.equal(object.status, "PARTIALLY_RESOLVED");
  // Review-focus pin (failure mode 1): resolving the bare symbol "NVDA"
  // must NOT return the NVDAON object — symbol alone does not identify
  // an asset. resolve() takes a contract address; a bare symbol is unknown.
  const bare = resolve(registry, { contract: "NVDA", chain: "ethereum" });
  assert.equal(bare.known, false);
  assert.equal(bare.object.status, "INSUFFICIENT_EVIDENCE");
  assert.notEqual(bare.object.id, object.id);
});

test("resolve: NVDAX fixture resolves as a tokenized equity with sourced rights", () => {
  const { object, known, validationViolations } = resolve(registry, {
    contract: NVDAX, chain: "ethereum",
  });
  assert.equal(known, true);
  assert.deepEqual(validationViolations, []);
  assert.equal(object.classification.primary, "TOKENIZED_EQUITY");
  assert.equal(object.economics.values.holders_count, 2436);
  assert.ok(Math.abs(object.economics.values.total_supply_whole_tokens - 110303.610088) < 0.001);
  // Backing + eligibility are SOURCED from Kraken's xStocks FAQ (2026-11-11);
  // the share class is a tracker certificate with no shareholder rights.
  for (const property of ["backing", "restriction"]) {
    const cl = object.claims.find((c) => c.property === property);
    assert.ok(cl, `missing ${property} claim`);
    assert.equal(cl.state, "SOURCED", `${property} claim must be SOURCED, never VERIFIED without an attestation`);
    assert.ok(cl.evidenceRefs.length > 0, `${property} claim needs an evidence ref`);
  }
  assert.ok(object.obligations[0].claimRefs.includes(object.claims.find((c) => c.property === "backing").id));
  assert.ok(object.restrictions[0].claimRefs.includes(object.claims.find((c) => c.property === "restriction").id));
  // Redemption stays NOT evaluated: no verbatim primary excerpt was
  // retrieved (Backed's legal docs were access-restricted from the build
  // environment), so the redemption right keeps empty claimRefs and no
  // redemption claim is asserted — the $5,000 minimum in secondary
  // summaries is NOT claimed here.
  assert.deepEqual(object.rights[0].claimRefs, []);
  assert.equal(object.rights[0].terms.evaluated, false);
  assert.equal(object.claims.find((c) => c.property === "redemption"), undefined);
  // No dated proof-of-reserves report was bundled, but the FAQ states it
  // is published weekly — so there is no UNKNOWN attestation claim either;
  // the backing claim is SOURCED, never ATTESTED, and the object stays RESOLVED.
  assert.equal(object.claims.find((c) => c.property === "reserve_attestation"), undefined);
  assert.equal(object.status, "RESOLVED");
});

test("intent: NVDAON/NVDAX answer from the labelled registry (snapshot, no live lookup)", async () => {
  // Task 5 deployment: the fixtures are served by the registry, so the
  // intent endpoints answer from the snapshot with the network disabled.
  const holders = await answerHolderCount(
    registry, { token: "NVDAON", chain: "ethereum" },
    { fetchImpl: throwingFetch },
  );
  assert.equal(holders.ok, true);
  assert.equal(holders.answer.holders_count, 7665);
  assert.equal(holders.answer.snapshot, true);
  assert.equal(holders.answer.token_symbol, "NVDAON");
  const supply = await answerTotalSupply(
    registry, { token: "NVDAX", chain: "ethereum" },
    { fetchImpl: throwingFetch },
  );
  assert.equal(supply.ok, true);
  assert.ok(Math.abs(supply.answer.total_supply - 110303.610088) < 0.001);
  assert.equal(supply.answer.snapshot, true);
  // Bare "NVDA" is not a registry symbol: with no network it 404s
  // (the live path is what must 404 ambiguous_symbol; see live.test.mjs).
  const bare = await answerTotalSupply(
    registry, { token: "NVDA" }, { fetchImpl: throwingFetch },
  );
  assert.equal(bare.status, 404);
});

test("resolve: E7 lineage — each evidence has its own per-evidence snapshot id", () => {
  // Regression test for the 2026-12-01 E7 defect: three evidences shared
  // one source NAME ("blockscout"), so the evaluator's exact-name snapshot
  // lookup collapsed them onto a single snapshot and the holders/supply
  // claims failed SOURCE_CONTENT_HASH_MISMATCH /
  // CLAIM_SOURCE_REFERENCE_MISMATCH (score 90, FAILED, BLOCK).
  // Every evidence's `source` is now snap:<evidence-id>, unique per
  // record, and every claim's sourceRefs name exactly the snapshot for
  // its evidence. The source name is preserved in metadata.source_name.
  for (const [contract, chain] of [[USDC, "base-sepolia"], [OUSG, "ethereum"], [USDY, "ethereum"], [NVDAON, "ethereum"], [NVDAX, "ethereum"]]) {
    const { object } = resolve(registry, { contract, chain });
    const sources = object.evidence.map((e) => e.source);
    assert.equal(new Set(sources).size, sources.length, "evidence sources must be unique per record");
    for (const ev of object.evidence) {
      assert.equal(ev.source, `snap:${ev.id}`);
      assert.ok(ev.metadata.source_name, "source name preserved in metadata");
    }
    for (const cl of object.claims) {
      for (const ref of cl.evidenceRefs) {
        assert.ok(
          cl.sourceRefs.includes(`snap:${ref}`),
          `claim ${cl.id} sourceRefs must include snap:${ref}`,
        );
      }
    }
  }
});

test("resolve: unknown contract -> known=false, INSUFFICIENT_EVIDENCE, EVIDENCE_MISSING", () => {
  const { object, known, validationViolations } = resolve(registry, {
    contract: "0x0000000000000000000000000000000000000000", chain: "base-sepolia",
  });
  assert.equal(known, false);
  assert.equal(object.status, "INSUFFICIENT_EVIDENCE");
  assert.ok(object.exceptions.some((x) => x.type === "EVIDENCE_MISSING"));
  assert.deepEqual(validationViolations, []);
});

test("resolve: OUSG/USD Y pair stays ambiguous (no hard-coded classification)", () => {
  const { object } = resolve(registry, {
    contract: OUSG, chain: "ethereum",
    compareWith: { contract: USDY, chain: "ethereum" },
  });
  assert.ok(object.exceptions.some((x) => x.type === "RELATIONSHIP_AMBIGUOUS"));
  // deriveStatus precedence: RELATIONSHIP_AMBIGUOUS exception (rule 4) beats
  // the UNKNOWN pair claim (rule 5) -> INSUFFICIENT_EVIDENCE.
  assert.equal(object.status, "INSUFFICIENT_EVIDENCE");
});

test("resolve: with mandate, returns a DecisionReceipt (ALLOW/BLOCK/CONDITIONAL)", () => {
  const mandate = {
    id: "mandate:test", version: 1, principal: "p", objective: "t",
    allowedAssetClasses: ["OTHER"], prohibitedAssetClasses: [],
    jurisdictions: [], requiredClaims: [], requiredEvidence: [],
  };
  const { decisionReceipt } = resolve(registry, { contract: USDC, chain: "base-sepolia", mandate });
  assert.ok(decisionReceipt);
  assert.equal(decisionReceipt.decision, "ALLOW");
  assert.equal(decisionReceipt.policyEngineVersion, "noema-policy-v1");
});

test("wholeTokens: BigInt-exact conversion of raw supply", () => {
  // Whole-token values need >15 significant digits, so compare within 0.001.
  assert.ok(Math.abs(wholeTokens("89291687856973928", 6) - 89291687856.973928) < 0.001);
  assert.ok(Math.abs(wholeTokens("1106567138893359347451310", 18) - 1106567.138893) < 0.001);
  assert.equal(wholeTokens("1000000", 6), 1);
  assert.equal(wholeTokens("0", 18), 0);
});

// TOKEN_HOLDER_COUNT_GENERAL: {token, chain} -> {token, chain, holders_count, token_symbol}
test("intent TOKEN_HOLDER_COUNT_GENERAL: exact answer shape for USDC", async () => {
  const out = await answerHolderCount(registry, { token: USDC, chain: "base-sepolia" });
  assert.equal(out.ok, true);
  assert.equal(out.status, 200);
  assert.equal(out.answer.token, USDC);
  assert.equal(out.answer.chain, "base-sepolia");
  assert.equal(out.answer.holders_count, 986496);
  assert.equal(out.answer.token_symbol, "USDC");
  assert.ok(out.answer.source, "answer names its evidence source");
});

test("intent TOKEN_HOLDER_COUNT_GENERAL: unknown token -> 404, never an invented count", async () => {
  const out = await answerHolderCount(
    registry,
    { token: "0x0000000000000000000000000000000000000001", chain: "base-sepolia" },
    { fetchImpl: throwingFetch },
  );
  assert.equal(out.ok, false);
  assert.equal(out.status, 404);
  assert.equal(out.error.status, "INSUFFICIENT_EVIDENCE");
});

test("intent TOKEN_HOLDER_COUNT_GENERAL: missing params -> 400", async () => {
  const out = await answerHolderCount(registry, { token: USDC });
  assert.equal(out.status, 400);
});

// TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL: {token} -> {total_supply} whole tokens
test("intent TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL: exact answer shape for OUSG", async () => {
  const out = await answerTotalSupply(registry, { token: "OUSG", chain: "ethereum" });
  assert.equal(out.ok, true);
  assert.ok(Math.abs(out.answer.total_supply - 1106567.138893) < 0.001);
  const usdy = await answerTotalSupply(registry, { token: USDY, chain: "ethereum" });
  assert.ok(Math.abs(usdy.answer.total_supply - 1100041474.721549) < 0.001);
});

test("intent TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL: unknown token -> 404", async () => {
  const out = await answerTotalSupply(
    registry,
    { token: "NOPE" },
    { fetchImpl: throwingFetch },
  );
  assert.equal(out.status, 404);
});

// ASSET_RESERVE_ATTESTATION_GENERAL: {asset} -> {attested_reserve, asset, block, source}
test("intent ASSET_RESERVE_ATTESTATION_GENERAL: fail-closed 503, no invented reserve", () => {
  const out = answerReserveAttestation(registry, { asset: "USDC" });
  assert.equal(out.ok, false);
  assert.equal(out.status, 503);
  assert.equal(out.error.status, "INSUFFICIENT_EVIDENCE");
  assert.equal(out.error.answer_shape.attested_reserve, "number (micro-units of underlying, scored)");
});

// SANCTIONS_SCREENING_MATCH_GENERAL: {name} -> {name, matched, matches, lists, match_score}
test("intent SANCTIONS_SCREENING_MATCH_GENERAL: fail-closed 503, no false clearance", () => {
  const out = answerSanctionsScreen(registry, { name: "Jane Example" });
  assert.equal(out.ok, false);
  assert.equal(out.status, 503);
  assert.equal(out.error.status, "INSUFFICIENT_EVIDENCE");
  assert.equal(out.error.answer_shape.matched, "boolean (scored)");
  assert.equal(out.error.answer_shape.match_score, "number 0-1");
});

// SMART_CONTRACT_AUDIT_GENERAL: registered, not active, NO schema
test("intent SMART_CONTRACT_AUDIT_GENERAL: NOT-READY 503, never claims to work", () => {
  const out = answerAudit(registry, { contract: USDC, chain: "base-sepolia" });
  assert.equal(out.ok, false);
  assert.equal(out.status, 503);
  assert.equal(out.error.status, "NOT_READY");
  assert.equal(out.error.lifecycle, "registered");
  assert.equal(out.error.miner_count, 21);
});
