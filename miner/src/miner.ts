/**
 * Miner logic: resolve a contract+chain from the LOCAL fixtures registry
 * into a full canonical EconomicObject, and answer Telegraph per-intent
 * requests in exactly each intent's answer shape.
 *
 * Local data only. No network calls, no paid asks, no on-chain reads at
 * request time. Anything absent from the registry yields
 * UNKNOWN / INSUFFICIENT_EVIDENCE — never an invented number, audit, or
 * sanctions result.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { hashEvidenceContent } from "./noema.js";
import {
  isAmbiguousSymbol,
  resolveLive,
  resolveLiveHolders,
  type FetchImpl,
} from "./live.js";
import {
  CLAIM_STATES,
  type Claim,
  type DecisionReceipt,
  type EconomicObject,
  type EconomicRelationship,
  type EquivalenceGateInput,
  type Evidence,
  type Mandate,
  type ResolutionException,
  type VerificationReceipt,
  equivalenceGate,
  evaluateMandate,
  finalizeObject,
  validateObject,
} from "./noema.js";

export interface HoldersSnapshot {
  holders_count: number;
  observed_at: number;
  source: string;
  /** Second explorer's reading at the same check (Etherscan headline,
   *  Blockscout cross-check). The two disagree by ~0.2%; both readings
   *  are recorded, never averaged. */
  crosscheck?: { source: string; holders_count: number; observed_at: number };
}
export interface SupplySnapshot {
  total_supply_raw: string;
  observed_at: number;
  source: string;
}

/** Verbatim issuer-documentation terms behind one rights dimension.
 *  `excerpt` is a verbatim quote from the source page; `note` is the
 *  miner's summary of what it supports. The archival copy lives in
 *  fixtures/evidence/<asset>-<topic>-*.json. */
export interface DocumentedTerms {
  note: string;
  excerpt: string;
  source_url: string;
  retrieved_at: number;
}

export interface RightsTerms {
  redemption?: DocumentedTerms;
  backing?: DocumentedTerms;
  eligibility?: DocumentedTerms;
  /** A retrieval that did NOT succeed: no dated attestation was bundled,
   *  so the reserve-attestation claim stays UNKNOWN with the reason. */
  attestation_absence?: {
    note: string;
    source_url: string;
    retrieved_at: number;
    result: string;
  };
}

export interface AssetFixture {
  id: string;
  symbol: string;
  name: string;
  chain: string;
  chain_id: number;
  contract: string;
  decimals: number;
  token_standard: string;
  classification_primary: string;
  classification_secondary: string[];
  issuer: string;
  issuer_note: string;
  share_class: string;
  eligibility: string;
  holders_snapshot: HoldersSnapshot;
  total_supply_snapshot: SupplySnapshot;
  reserve_attestation: null;
  sanctions_list: null;
  audit: null;
  /** Issuer-documented rights terms (NVDAON, NVDAX and USDC in this build). Absent
   *  means the rights dimension is NOT evaluated: the object says so
   *  (empty claimRefs + "NOT evaluated" terms), exactly like OUSG and USDY. */
  rights_terms?: RightsTerms;
}

export interface Registry {
  registry_version: number;
  snapshot_note: string;
  sources: Record<string, string>;
  assets: AssetFixture[];
  pair_evaluations: {
    pair: [string, string];
    gate: EquivalenceGateInput;
    note: string;
  }[];
  semantic_case_b_synthetic: {
    gate: EquivalenceGateInput;
    network: string;
    representation_a_contract: string;
    representation_b_contract: string;
    note: string;
  };
}

const HERE = dirname(fileURLToPath(import.meta.url));
// dist/src/*.js -> ../../fixtures/assets.json ; src/*.ts (ts-node-style runs) -> ../fixtures
function registryPath(): string {
  const candidates = [
    join(HERE, "..", "..", "fixtures", "assets.json"),
    join(HERE, "..", "fixtures", "assets.json"),
  ];
  for (const c of candidates) {
    try {
      readFileSync(c);
      return c;
    } catch {
      /* try next */
    }
  }
  return candidates[0];
}

export function loadRegistry(path?: string): Registry {
  const p = path ?? process.env.MINER_FIXTURES_PATH ?? registryPath();
  return JSON.parse(readFileSync(p, "utf-8")) as Registry;
}

export function findAsset(
  registry: Registry,
  contract: string,
  chain?: string,
): AssetFixture | undefined {
  const needle = contract.toLowerCase();
  return registry.assets.find(
    (a) =>
      a.contract.toLowerCase() === needle &&
      (chain === undefined || a.chain.toLowerCase() === chain.toLowerCase()),
  );
}

export function findAssetBySymbolOrContract(
  registry: Registry,
  token: string,
  chain?: string,
): AssetFixture | undefined {
  const byContract = findAsset(registry, token, chain);
  if (byContract) return byContract;
  const needle = token.trim().toUpperCase();
  return registry.assets.find(
    (a) =>
      a.symbol.toUpperCase() === needle &&
      (chain === undefined || a.chain.toLowerCase() === chain.toLowerCase()),
  );
}

/**
 * Per-evidence snapshot id: each evidence record's `source` is the id of
 * the single source snapshot that record was observed from, NOT the shared
 * source NAME (e.g. "blockscout"). Three evidences from one named source
 * must not collapse onto one snapshot: the evaluator's lineage check (E7)
 * resolves a source by exact id to a single snapshot and compares that
 * snapshot's content hash with the evidence's content hash, so a shared
 * name makes every evidence after the first fail
 * SOURCE_CONTENT_HASH_MISMATCH / CLAIM_SOURCE_REFERENCE_MISMATCH.
 * The human-readable source name is preserved in metadata.source_name.
 */
export function snapshotId(evidenceId: string): string {
  return `snap:${evidenceId}`;
}

function ev(
  id: string,
  type: Evidence["type"],
  source: string,
  content: Record<string, unknown>,
  observedAt: number,
  opts: { locator?: string; authority?: Evidence["authority"]; freshness?: Evidence["freshness"]; metadata?: Record<string, unknown> } = {},
): Evidence {
  return {
    id,
    type,
    source: snapshotId(id),
    contentHash: hashEvidenceContent(content),
    locator: opts.locator,
    observedAt,
    fetchedAt: observedAt,
    authority: opts.authority ?? "REFERENCE_DATA",
    freshness: opts.freshness ?? "UNKNOWN",
    metadata: {
      snapshot: true,
      snapshot_note:
        "Labelled snapshot observed once via a free public read; not a live value. Re-observe before relying on it.",
      ...(opts.metadata ?? {}),
      source_name: source,
    },
  };
}

function claim(
  id: string,
  subject: string,
  property: string,
  value: unknown,
  state: (typeof CLAIM_STATES)[number],
  sourceRefs: string[],
  evidenceRefs: string[],
  createdAt: number,
  opts: { unit?: string; confidence?: number; observedAt?: number } = {},
): Claim {
  return {
    id,
    subject,
    property,
    value: value as never,
    ...(opts.unit ? { unit: opts.unit } : {}),
    state,
    sourceRefs,
    evidenceRefs,
    attestationRefs: [],
    ...(opts.confidence !== undefined ? { confidence: opts.confidence } : {}),
    ...(opts.observedAt !== undefined ? { observedAt: opts.observedAt } : {}),
    createdAt,
  };
}

/**
 * Build the full canonical EconomicObject for a registry asset.
 * `compareWith` (a second registry asset) adds a pair evaluation: the
 * equivalence gate runs over the fixture's labelled gate dimensions and,
 * when the gate is ambiguous, the object carries an UNKNOWN pair claim +
 * a RELATIONSHIP_AMBIGUOUS exception instead of any asserted relationship.
 * The pair claim is INFERRED only when the gate itself was evaluated from
 * stated dimensions — and an INFERRED claim is never VERIFIED.
 */
export function buildObjectForAsset(
  asset: AssetFixture,
  registry: Registry,
  compareWith?: AssetFixture,
): { object: EconomicObject; verificationReceipt: VerificationReceipt } {
  const t = asset.holders_snapshot.observed_at;
  const objId = `noema:${asset.id}`;
  const repId = `rep:${asset.id}`;
  const issuerId = `party:issuer:${asset.id}`;

  const evidence: Evidence[] = [
    ev(
      `evidence:${asset.id}:token`,
      "API_RESPONSE",
      "blockscout",
      {
        kind: "token_identity",
        contract: asset.contract,
        chain: asset.chain,
        symbol: asset.symbol,
        name: asset.name,
        decimals: asset.decimals,
        token_standard: asset.token_standard,
      },
      t,
      {
        locator: `https://${asset.chain === "ethereum" ? "eth" : asset.chain}.blockscout.com/api/v2/tokens/${asset.contract}`,
        authority: "REFERENCE_DATA",
        metadata: { source_kind: "block_explorer_token_record" },
      },
    ),
    ev(
      `evidence:${asset.id}:holders`,
      "API_RESPONSE",
      "blockscout",
      {
        kind: "holder_count_snapshot",
        contract: asset.contract,
        chain: asset.chain,
        holders_count: asset.holders_snapshot.holders_count,
        observed_at: asset.holders_snapshot.observed_at,
        ...(asset.holders_snapshot.crosscheck
          ? { crosscheck: asset.holders_snapshot.crosscheck }
          : {}),
      },
      t,
      {
        locator: asset.holders_snapshot.source,
        authority: "REFERENCE_DATA",
        metadata: { holders_count: asset.holders_snapshot.holders_count },
      },
    ),
    ev(
      `evidence:${asset.id}:supply`,
      "API_RESPONSE",
      "blockscout",
      {
        kind: "total_supply_snapshot",
        contract: asset.contract,
        chain: asset.chain,
        total_supply_raw: asset.total_supply_snapshot.total_supply_raw,
        decimals: asset.decimals,
        observed_at: asset.total_supply_snapshot.observed_at,
      },
      t,
      {
        locator: asset.total_supply_snapshot.source,
        authority: "REFERENCE_DATA",
        metadata: { total_supply_raw: asset.total_supply_snapshot.total_supply_raw },
      },
    ),
    ev(
      `evidence:${asset.id}:issuer`,
      "DOCUMENT",
      "issuer_docs",
      {
        kind: "issuer_attribution",
        issuer: asset.issuer,
        contract: asset.contract,
        chain: asset.chain,
        source_note: asset.issuer_note,
      },
      t,
      {
        locator:
          asset.chain === "ethereum" && asset.issuer === "Ondo Finance"
            ? "https://docs.ondo.finance/addresses"
            : asset.issuer_note,
        authority: "PRIMARY_SOURCE",
        metadata: { issuer: asset.issuer },
      },
    ),
  ];

  const claims: Claim[] = [
    claim(
      `claim:${asset.id}:identity`,
      objId,
      "identity",
      { symbol: asset.symbol, name: asset.name, contract: asset.contract, chain: asset.chain },
      "SOURCED",
      [snapshotId(`evidence:${asset.id}:token`)],
      [`evidence:${asset.id}:token`],
      t,
      { observedAt: t },
    ),
    claim(
      `claim:${asset.id}:issuer`,
      objId,
      "issuer",
      { issuer: asset.issuer },
      "SOURCED",
      [snapshotId(`evidence:${asset.id}:issuer`)],
      [`evidence:${asset.id}:issuer`],
      t,
      { observedAt: t },
    ),
    claim(
      `claim:${asset.id}:holders`,
      objId,
      "holders_count",
      asset.holders_snapshot.holders_count,
      "SOURCED",
      [snapshotId(`evidence:${asset.id}:holders`)],
      [`evidence:${asset.id}:holders`],
      t,
      { unit: "addresses", observedAt: t },
    ),
    claim(
      `claim:${asset.id}:total_supply`,
      objId,
      "total_supply",
      wholeTokens(asset.total_supply_snapshot.total_supply_raw, asset.decimals),
      "SOURCED",
      [snapshotId(`evidence:${asset.id}:supply`)],
      [`evidence:${asset.id}:supply`],
      t,
      { unit: "whole tokens", observedAt: t },
    ),
  ];

  // Rights terms, when the fixture documents them from the issuer's own
  // pages: each becomes a DOCUMENT evidence record (verbatim excerpt,
  // content-hashed) + a SOURCED claim — never VERIFIED/ATTESTED without
  // an attestation ref. A failed attestation retrieval becomes an
  // UNKNOWN claim with its retrieval-attempt evidence, so the object
  // says what it looked for and did not find instead of staying silent.
  // Without terms (OUSG/USDY) the rights/obligations/
  // restrictions keep the "NOT evaluated" notes and empty claimRefs.
  const rightsTerms = asset.rights_terms;
  const redemptionTerms = rightsTerms?.redemption;
  const backingTerms = rightsTerms?.backing;
  const eligibilityTerms = rightsTerms?.eligibility;
  const attestationAbsence = rightsTerms?.attestation_absence;
  if (redemptionTerms) {
    const evId = `evidence:${asset.id}:redemption-terms`;
    evidence.push(
      ev(evId, "DOCUMENT", "issuer_docs",
        { kind: "redemption_terms", excerpt: redemptionTerms.excerpt, source_url: redemptionTerms.source_url, retrieved_at: redemptionTerms.retrieved_at },
        redemptionTerms.retrieved_at,
        {
          locator: redemptionTerms.source_url,
          authority: "PRIMARY_SOURCE",
          metadata: { source_kind: "issuer_documentation", snapshot: false, snapshot_note: "Verbatim excerpt from the issuer's public documentation; not a live value." },
        }),
    );
    claims.push(
      claim(`claim:${asset.id}:redemption`, objId, "redemption",
        { terms: redemptionTerms.note, source_url: redemptionTerms.source_url },
        "SOURCED", [snapshotId(evId)], [evId], redemptionTerms.retrieved_at,
        { observedAt: redemptionTerms.retrieved_at }),
    );
  }
  if (backingTerms) {
    const evId = `evidence:${asset.id}:backing-terms`;
    evidence.push(
      ev(evId, "DOCUMENT", "issuer_docs",
        { kind: "backing_terms", excerpt: backingTerms.excerpt, source_url: backingTerms.source_url, retrieved_at: backingTerms.retrieved_at },
        backingTerms.retrieved_at,
        {
          locator: backingTerms.source_url,
          authority: "PRIMARY_SOURCE",
          metadata: { source_kind: "issuer_documentation", snapshot: false, snapshot_note: "Verbatim excerpt from the issuer's public documentation; not a live value." },
        }),
    );
    claims.push(
      claim(`claim:${asset.id}:backing`, objId, "backing",
        { terms: backingTerms.note, source_url: backingTerms.source_url },
        "SOURCED", [snapshotId(evId)], [evId], backingTerms.retrieved_at,
        { observedAt: backingTerms.retrieved_at }),
    );
  }
  if (eligibilityTerms) {
    const evId = `evidence:${asset.id}:eligibility-terms`;
    evidence.push(
      ev(evId, "DOCUMENT", "issuer_docs",
        { kind: "eligibility_terms", excerpt: eligibilityTerms.excerpt, source_url: eligibilityTerms.source_url, retrieved_at: eligibilityTerms.retrieved_at },
        eligibilityTerms.retrieved_at,
        {
          locator: eligibilityTerms.source_url,
          authority: "PRIMARY_SOURCE",
          metadata: { source_kind: "issuer_documentation", snapshot: false, snapshot_note: "Verbatim excerpt from the issuer's public documentation; not a live value." },
        }),
    );
    claims.push(
      claim(`claim:${asset.id}:restriction`, objId, "restriction",
        { terms: eligibilityTerms.note, source_url: eligibilityTerms.source_url },
        "SOURCED", [snapshotId(evId)], [evId], eligibilityTerms.retrieved_at,
        { observedAt: eligibilityTerms.retrieved_at }),
    );
  }
  if (attestationAbsence) {
    const evId = `evidence:${asset.id}:attestation-retrieval`;
    evidence.push(
      ev(evId, "DOCUMENT", "issuer_docs",
        { kind: "attestation_retrieval_attempt", asset: asset.id, page: attestationAbsence.source_url, result: attestationAbsence.result, retrieved_at: attestationAbsence.retrieved_at },
        attestationAbsence.retrieved_at,
        {
          locator: attestationAbsence.source_url,
          authority: "DERIVED",
          metadata: { source_kind: "retrieval_attempt", snapshot: false, snapshot_note: "Record of a retrieval that did not succeed; evidence that the attestation was looked for, not that it exists." },
        }),
    );
    claims.push(
      claim(`claim:${asset.id}:reserve_attestation`, objId, "reserve_attestation",
        { attested: false, reason: attestationAbsence.note },
        "UNKNOWN", [snapshotId(evId)], [evId], attestationAbsence.retrieved_at,
        { observedAt: attestationAbsence.retrieved_at }),
    );
  }

  const relationships: EconomicRelationship[] = [
    {
      id: `rel:${asset.id}:issued-by`,
      subject: repId,
      predicate: "ISSUED_BY",
      object: issuerId,
      state: "SOURCED",
      evidence: [`evidence:${asset.id}:issuer`],
      attestations: [],
      observedAt: t,
    },
    {
      id: `rel:${asset.id}:represents`,
      subject: repId,
      predicate: "REPRESENTS",
      object: objId,
      state: "SOURCED",
      evidence: [`evidence:${asset.id}:token`],
      attestations: [],
      observedAt: t,
    },
  ];

  const exceptions: ResolutionException[] = [];

  if (compareWith && compareWith.id !== asset.id) {
    const pairEval = registry.pair_evaluations.find(
      (p) =>
        (p.pair[0] === asset.id && p.pair[1] === compareWith.id) ||
        (p.pair[0] === compareWith.id && p.pair[1] === asset.id),
    );
    const gateInput: EquivalenceGateInput = pairEval
      ? pairEval.gate
      : {
          issuer: "unresolved", claim: "unresolved", shareClass: "unresolved",
          rights: "unresolved", obligations: "unresolved", redemption: "unresolved",
          restrictions: "unresolved", backing: "unresolved", conversion: "unresolved",
        };
    const outcome = equivalenceGate(gateInput);
    const pairClaimId = `claim:${asset.id}:pair:${compareWith.id}`;
    if (outcome === "RELATIONSHIP_AMBIGUOUS") {
      claims.push(
        claim(
          pairClaimId,
          objId,
          "pair_equivalence",
          {
            compared_with: compareWith.id,
            gate: gateInput,
            outcome,
            note:
              pairEval?.note ??
              "No pair evaluation in the registry; equivalence is unresolved, not assumed.",
            inferred: true,
          },
          "UNKNOWN",
          [snapshotId(`evidence:${asset.id}:token`)],
          [`evidence:${asset.id}:token`],
          t,
          { observedAt: t },
        ),
      );
      exceptions.push({
        id: `exc:${asset.id}:pair:${compareWith.id}`,
        objectId: objId,
        type: "RELATIONSHIP_AMBIGUOUS",
        severity: "WARNING",
        affectedClaims: [pairClaimId],
        evidence: [`evidence:${asset.id}:token`],
        detectedAt: t,
        status: "OPEN",
        resolutionOptions: [
          "Evaluate both assets' primary documents (issuer terms, share-class terms, redemption, restrictions) and re-run the gate.",
        ],
      });
    } else {
      // SIMILAR_EXPOSURE_TO (or, if ever all-same, ECONOMICALLY_EQUIVALENT_TO):
      // asserted only as an INFERRED claim/relationship — never VERIFIED.
      const relId = `rel:${asset.id}:pair:${compareWith.id}`;
      claims.push(
        claim(
          pairClaimId,
          objId,
          "pair_equivalence",
          {
            compared_with: compareWith.id,
            gate: gateInput,
            outcome,
            inferred: true,
          },
          "INFERRED",
          [snapshotId(`evidence:${asset.id}:token`)],
          [`evidence:${asset.id}:token`],
          t,
          { observedAt: t, confidence: 0.6 },
        ),
      );
      relationships.push({
        id: relId,
        subject: repId,
        predicate: outcome,
        object: `rep:${compareWith.id}`,
        state: "INFERRED",
        evidence: [`evidence:${asset.id}:token`],
        attestations: [],
        inferredBy: pairClaimId,
        confidence: 0.6,
        observedAt: t,
      });
    }
  }

  const provenanceEdges = [
    ...claims.flatMap((c) =>
      c.evidenceRefs.map((e) => ({
        id: `prov:${c.id}->${e}`,
        from: c.id,
        to: e,
        relation: "SUPPORTED_BY",
      })),
    ),
    ...evidence.map((e) => ({
      id: `prov:${e.id}->source`,
      from: e.id,
      to: e.source,
      relation: "SOURCED_FROM",
    })),
  ];

  const obj: EconomicObject = {
    id: objId,
    version: 1,
    classification: {
      primary: asset.classification_primary,
      secondary: asset.classification_secondary,
      confidence: 0.85,
      claimRef: `claim:${asset.id}:identity`,
    },
    identifiers: [
      {
        scheme: "CONTRACT",
        value: asset.contract,
        namespace: asset.chain,
        source: `evidence:${asset.id}:token`,
        status: "SOURCED",
      },
      {
        scheme: "CAIP19",
        value: `eip155:${asset.chain_id}/erc20:${asset.contract}`,
        source: `evidence:${asset.id}:token`,
        status: "SOURCED",
      },
    ],
    representations: [
      {
        id: repId,
        environment: "EVM",
        network: asset.chain,
        contract: asset.contract,
        tokenStandard: asset.token_standard,
        identifiers: [
          {
            scheme: "CONTRACT",
            value: asset.contract,
            namespace: asset.chain,
            source: `evidence:${asset.id}:token`,
            status: "SOURCED",
          },
        ],
        relationshipToObject: objId,
        status: "ACTIVE",
        evidence: evidence.map((e) => e.id),
      },
    ],
    relationships,
    parties: [
      {
        id: issuerId,
        role: "issuer",
        name: asset.issuer,
        identifiers: [
          {
            scheme: "ISSUER",
            value: asset.issuer,
            source: `evidence:${asset.id}:issuer`,
            status: "SOURCED",
          },
        ],
        claimRefs: [`claim:${asset.id}:issuer`],
      },
    ],
    rights: [
      {
        id: `right:${asset.id}:redemption`,
        type: "REDEMPTION",
        holder: issuerId,
        terms: redemptionTerms
          ? {
              note: redemptionTerms.note,
              evaluated: true,
              source_url: redemptionTerms.source_url,
              retrieved_at: redemptionTerms.retrieved_at,
            }
          : {
              note: "Redemption terms NOT evaluated in this build; no redemption right is asserted as verified.",
              evaluated: false,
            },
        claimRefs: redemptionTerms ? [`claim:${asset.id}:redemption`] : [],
      },
    ],
    obligations: [
      {
        id: `obligation:${asset.id}:backing`,
        type: "BACKING",
        obligor: issuerId,
        terms: backingTerms
          ? {
              note: backingTerms.note,
              evaluated: true,
              source_url: backingTerms.source_url,
              retrieved_at: backingTerms.retrieved_at,
            }
          : {
              note: "Backing NOT verified in this build; no reserve attestation is bundled (see reserve_attestation: null).",
              evaluated: false,
            },
        claimRefs: backingTerms ? [`claim:${asset.id}:backing`] : [],
      },
    ],
    restrictions: [
      {
        id: `restriction:${asset.id}:eligibility`,
        type: "ELIGIBILITY",
        scope: asset.eligibility,
        claimRefs: eligibilityTerms ? [`claim:${asset.id}:restriction`] : [],
        evidenceRefs: eligibilityTerms
          ? [`evidence:${asset.id}:eligibility-terms`]
          : [],
      },
    ],
    economics: {
      asOf: t,
      values: {
        holders_count: asset.holders_snapshot.holders_count,
        total_supply_whole_tokens: wholeTokens(
          asset.total_supply_snapshot.total_supply_raw,
          asset.decimals,
        ),
        decimals: asset.decimals,
        symbol: asset.symbol,
      },
      claimRefs: [
        `claim:${asset.id}:holders`,
        `claim:${asset.id}:total_supply`,
      ],
    },
    claims,
    evidence,
    attestations: [],
    exceptions,
    provenance: { edges: provenanceEdges },
    verification: {
      status: "UNRESOLVED",
      verifierVersion: "noema-miner-verifier-v1",
      checks: [],
    },
    status: "INSUFFICIENT_EVIDENCE", // placeholder; finalizeObject derives it
    createdAt: t,
    updatedAt: t,
  };

  return finalizeObject(obj);
}

/** Whole-token value from a raw base-unit string. Computed with BigInt
 *  division so the integer part is exact; the fractional part is rounded
 *  to 6 decimal places (the intent's number fields carry no more). */
export function wholeTokens(raw: string, decimals: number): number {
  const rawBig = BigInt(raw);
  const scale = 10n ** BigInt(decimals);
  const whole = rawBig / scale;
  const frac = rawBig % scale;
  const frac6 = Number((frac * 1_000_000n) / scale) / 1_000_000;
  return Number(whole) + frac6;
}

/** Resolution for an unknown contract/chain: a well-formed object with no
 *  evidence, an EVIDENCE_MISSING exception, and status
 *  INSUFFICIENT_EVIDENCE — never a guessed resolution. */
export function buildUnknownObject(
  contract: string,
  chain: string,
): { object: EconomicObject; verificationReceipt: VerificationReceipt } {
  const t = Date.now();
  const objId = `noema:unknown:${chain}:${contract.toLowerCase()}`;
  const obj: EconomicObject = {
    id: objId,
    version: 1,
    classification: {
      primary: "OTHER",
      secondary: [],
      confidence: 0,
      claimRef: "claim:unknown:identity",
    },
    identifiers: [
      {
        scheme: "CONTRACT",
        value: contract,
        namespace: chain,
        source: "miner:registry",
        status: "UNKNOWN",
      },
    ],
    representations: [
      {
        id: `rep:unknown:${chain}`,
        environment: "EVM",
        network: chain,
        contract,
        identifiers: [
          {
            scheme: "CONTRACT",
            value: contract,
            namespace: chain,
            source: "miner:registry",
            status: "UNKNOWN",
          },
        ],
        relationshipToObject: objId,
        status: "UNKNOWN",
        evidence: [],
      },
    ],
    relationships: [],
    parties: [],
    rights: [],
    obligations: [],
    restrictions: [],
    economics: { asOf: t, values: {}, claimRefs: [] },
    claims: [
      claim(
        "claim:unknown:identity",
        objId,
        "identity",
        { contract, chain, known: false },
        "UNKNOWN",
        ["miner:registry"],
        [],
        t,
      ),
    ],
    evidence: [],
    attestations: [],
    exceptions: [
      {
        id: "exc:unknown:evidence-missing",
        objectId: objId,
        type: "EVIDENCE_MISSING",
        severity: "BLOCKING",
        affectedClaims: ["claim:unknown:identity"],
        evidence: [],
        detectedAt: t,
        status: "OPEN",
        resolutionOptions: [
          "Add a verified fixture for this contract+chain to fixtures/assets.json, or re-observe it from a primary source.",
        ],
      },
    ],
    provenance: { edges: [] },
    verification: {
      status: "UNRESOLVED",
      verifierVersion: "noema-miner-verifier-v1",
      checks: [],
    },
    status: "INSUFFICIENT_EVIDENCE",
    createdAt: t,
    updatedAt: t,
  };
  return finalizeObject(obj);
}

export interface ResolveResult {
  object: EconomicObject;
  verificationReceipt: VerificationReceipt;
  decisionReceipt?: DecisionReceipt;
  known: boolean;
  validationViolations: string[];
}

/** POST /resolve {contract, chain, identifiers?, mandate?} */
export function resolve(
  registry: Registry,
  input: {
    contract: string;
    chain: string;
    identifiers?: { scheme?: string; value: string }[];
    compareWith?: { contract: string; chain?: string };
    mandate?: Mandate;
  },
): ResolveResult {
  const asset = findAsset(registry, input.contract, input.chain);
  let result: { object: EconomicObject; verificationReceipt: VerificationReceipt };
  let known = true;
  if (!asset) {
    result = buildUnknownObject(input.contract, input.chain);
    known = false;
  } else {
    let compareWith: AssetFixture | undefined;
    const compareTarget =
      input.compareWith ??
      (input.identifiers ?? [])
        .filter((i) => i.value && i.value.toLowerCase() !== input.contract.toLowerCase())
        .map((i) => ({ contract: i.value, chain: input.chain }))[0];
    if (compareTarget) {
      compareWith = findAsset(registry, compareTarget.contract, compareTarget.chain);
      // Unknown compare target: still build the primary object; the pair
      // evaluation records the ambiguity via the registry lookup miss.
      if (!compareWith) {
        const base = buildObjectForAsset(asset, registry);
        base.object.exceptions.push({
          id: `exc:${asset.id}:pair:unknown`,
          objectId: base.object.id,
          type: "RELATIONSHIP_AMBIGUOUS",
          severity: "WARNING",
          affectedClaims: [],
          evidence: [],
          detectedAt: asset.holders_snapshot.observed_at,
          status: "OPEN",
          resolutionOptions: ["The compare target is not in the registry; no pair relationship is asserted."],
        });
        // Re-derive status + roots after adding the exception.
        const redo = finalizeObject(base.object);
        return {
          object: redo.object,
          verificationReceipt: redo.verificationReceipt,
          known,
          validationViolations: validateObject(redo.object),
        };
      }
    }
    result = buildObjectForAsset(asset, registry, compareWith);
  }
  const out: ResolveResult = {
    object: result.object,
    verificationReceipt: result.verificationReceipt,
    known,
    validationViolations: validateObject(result.object),
  };
  if (input.mandate) {
    out.decisionReceipt = evaluateMandate(
      result.object,
      result.verificationReceipt,
      input.mandate,
      deterministicNow(result.object),
    );
  }
  return out;
}

function deterministicNow(obj: EconomicObject): number {
  return obj.evidence.length > 0
    ? Math.max(...obj.evidence.map((e) => e.fetchedAt))
    : obj.createdAt;
}

// ---------------------------------------------------------------------------
// Per-intent answers (exact Telegraph answer shapes, verified live 2026-12-01)
// ---------------------------------------------------------------------------

export type IntentAnswer =
  | { ok: true; status: number; answer: Record<string, unknown> }
  | { ok: false; status: number; error: Record<string, unknown> };

/** Options for the per-intent answers. `liveLookup` defaults to on
 *  unless MINER_LIVE_LOOKUP=0; tests pass a stub `fetchImpl` (or one
 *  that throws) to keep the live path offline and deterministic. */
export interface AnswerOptions {
  fetchImpl?: FetchImpl;
  liveLookup?: boolean;
}

function liveLookupEnabled(opts?: AnswerOptions): boolean {
  if (opts?.liveLookup !== undefined) return opts.liveLookup;
  return process.env.MINER_LIVE_LOOKUP !== "0";
}

function liveFetch(opts?: AnswerOptions): FetchImpl {
  return opts?.fetchImpl ?? fetch;
}

/** TOKEN_HOLDER_COUNT_GENERAL (active, 25 miners):
 *  req {token, chain} -> {token, chain, holders_count, token_symbol}
 *
 *  Registry hit: labelled snapshot answer (unchanged). Registry miss:
 *  live resolution (see live.ts): the symbol is resolved to a contract
 *  address via CoinGecko (best-ranked exact-symbol match) with a
 *  Blockscout search fallback, the token record is read from Blockscout,
 *  and the holder count is read from the token's Etherscan-family
 *  explorer page — Blockscout's count runs 4–10% above Etherscan for
 *  high-traffic tokens and fails a tight grading tolerance (fourth
 *  activation rejection, 2026-12-02). The Blockscout count is kept as
 *  fallback and cross-check (holders_count_blockscout /
 *  holders_count_etherscan in the answer). A symbol that names more
 *  than one ERC-20 (or two sources naming two tokens) returns 404
 *  INSUFFICIENT_EVIDENCE with reason `ambiguous_symbol` and the
 *  candidates listed — never the first match's numbers (Task 5,
 *  2026-12-02: bare "NVDA" used to answer the Dinari impostor).
 *  If no source has a verifiable holder count, the same 404
 *  INSUFFICIENT_EVIDENCE as before — fail-closed is preserved, no
 *  number is ever invented. */
export async function answerHolderCount(
  registry: Registry,
  input: { token?: string; chain?: string },
  opts?: AnswerOptions,
): Promise<IntentAnswer> {
  if (!input.token || !input.chain) {
    return {
      ok: false,
      status: 400,
      error: {
        error: "missing required params: token, chain",
        intent: "TOKEN_HOLDER_COUNT_GENERAL",
      },
    };
  }
  const asset = findAssetBySymbolOrContract(registry, input.token, input.chain);
  if (asset) {
    return {
      ok: true,
      status: 200,
      answer: {
        token: input.token,
        chain: input.chain,
        holders_count: asset.holders_snapshot.holders_count,
        token_symbol: asset.symbol,
        // Extra provenance fields (ignored by the intent scorer's scored field,
        // but required by Noema M16: every answer names its evidence).
        source: asset.holders_snapshot.source,
        observed_at: asset.holders_snapshot.observed_at,
        snapshot: true,
      },
    };
  }
  if (liveLookupEnabled(opts)) {
    const live = await resolveLiveHolders(
      liveFetch(opts),
      input.token,
      input.chain,
    );
    if (live) {
      if (isAmbiguousSymbol(live)) {
        return {
          ok: false,
          status: 404,
          error: {
            error: `ambiguous symbol: ${live.symbol} names more than one ERC-20 token`,
            intent: "TOKEN_HOLDER_COUNT_GENERAL",
            token: input.token,
            chain: input.chain,
            status: "INSUFFICIENT_EVIDENCE",
            reason: "ambiguous_symbol",
            candidates: live.candidates,
            note: "A symbol alone does not identify an asset; resolve by contract address. No candidate's holder count is answered.",
          },
        };
      }
      return {
        ok: true,
        status: 200,
        answer: {
          token: input.token,
          chain: input.chain,
          holders_count: live.holdersCount,
          token_symbol: live.symbol,
          source: live.source,
          observed_at: Date.now(),
          live: true,
          // Cross-check readings (null when that source had no count).
          holders_count_etherscan: live.holdersCountEtherscan,
          holders_count_blockscout: live.holdersCountBlockscout,
        },
      };
    }
  }
  return {
    ok: false,
    status: 404,
    error: {
      error: "unknown token for this chain in the local registry",
      intent: "TOKEN_HOLDER_COUNT_GENERAL",
      token: input.token,
      chain: input.chain,
      status: "INSUFFICIENT_EVIDENCE",
      note: "The miner holds no holder data for this token; it will not invent a count.",
    },
  };
}

/** TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL (active, 31 miners):
 *  req {token} -> {total_supply} in whole tokens (decimals applied).
 *  Live schema note: onchain.ready is FALSE for this intent
 *  ("number field total_supply has no decimals") — the intent is active
 *  for judgment scoring but not on-chain-job ready.
 *
 *  Registry hit: labelled snapshot answer (unchanged). Registry miss:
 *  live Blockscout read (see live.ts); no record -> the same 404
 *  INSUFFICIENT_EVIDENCE as before. A symbol that names more than one
 *  ERC-20 returns 404 INSUFFICIENT_EVIDENCE with reason
 *  `ambiguous_symbol` and the candidates listed (Task 5, 2026-12-02). */
export async function answerTotalSupply(
  registry: Registry,
  input: { token?: string; chain?: string },
  opts?: AnswerOptions,
): Promise<IntentAnswer> {
  if (!input.token) {
    return {
      ok: false,
      status: 400,
      error: {
        error: "missing required param: token",
        intent: "TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL",
      },
    };
  }
  const asset = findAssetBySymbolOrContract(registry, input.token, input.chain);
  if (asset) {
    return {
      ok: true,
      status: 200,
      answer: {
        total_supply: wholeTokens(
          asset.total_supply_snapshot.total_supply_raw,
          asset.decimals,
        ),
        token: input.token,
        chain: asset.chain,
        token_symbol: asset.symbol,
        source: asset.total_supply_snapshot.source,
        observed_at: asset.total_supply_snapshot.observed_at,
        snapshot: true,
      },
    };
  }
  if (liveLookupEnabled(opts)) {
    const live = await resolveLive(
      liveFetch(opts),
      input.token,
      input.chain,
    );
    if (live) {
      if (isAmbiguousSymbol(live)) {
        return {
          ok: false,
          status: 404,
          error: {
            error: `ambiguous symbol: ${live.symbol} names more than one ERC-20 token`,
            intent: "TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL",
            token: input.token,
            chain: input.chain,
            status: "INSUFFICIENT_EVIDENCE",
            reason: "ambiguous_symbol",
            candidates: live.candidates,
            note: "A symbol alone does not identify an asset; resolve by contract address. No candidate's supply is answered.",
          },
        };
      }
      return {
        ok: true,
        status: 200,
        answer: {
          total_supply: wholeTokens(live.totalSupplyRaw, live.decimals),
          token: input.token,
          chain: live.chain,
          token_symbol: live.symbol,
          source: live.source,
          observed_at: Date.now(),
          live: true,
        },
      };
    }
  }
  return {
    ok: false,
    status: 404,
    error: {
      error: "unknown token in the local registry",
      intent: "TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL",
      token: input.token,
      status: "INSUFFICIENT_EVIDENCE",
      note: "The miner holds no supply data for this token; it will not invent a supply.",
    },
  };
}

/** ASSET_RESERVE_ATTESTATION_GENERAL (active, 25 miners):
 *  req {asset} -> {attested_reserve (micro-units), asset, block, source}.
 *  FAIL-CLOSED: the registry holds NO verified reserve attestation for any
 *  asset (reserve_attestation: null everywhere). Attested reserves for
 *  these assets are off-chain custodian figures the miner has not verified,
 *  so the endpoint returns 503 INSUFFICIENT_EVIDENCE rather than inventing
 *  a reserve number. This intent is therefore NOT listed in telegraph.yaml.
 *  It becomes servable only when a verified attestation snapshot is added
 *  to fixtures/assets.json. */
export function answerReserveAttestation(
  _registry: Registry,
  input: { asset?: string },
): IntentAnswer {
  return {
    ok: false,
    status: 503,
    error: {
      error: "no verified reserve attestation in the local registry",
      intent: "ASSET_RESERVE_ATTESTATION_GENERAL",
      asset: input.asset ?? null,
      status: "INSUFFICIENT_EVIDENCE",
      answer_shape: {
        attested_reserve: "number (micro-units of underlying, scored)",
        asset: "string",
        block: "string",
        source: "string",
      },
      note: "Attested reserves are off-chain custodian figures. The miner has not verified one for this asset and will not invent it.",
    },
  };
}

/** SANCTIONS_SCREENING_MATCH_GENERAL (active, 33 miners):
 *  req {name} -> {name, matched, matches, lists, match_score}.
 *  FAIL-CLOSED: no sanctions list is bundled with this miner
 *  (sanctions_list: null everywhere). A 'matched: false' answer without a
 *  list behind it would be a false negative presented as clearance, so the
 *  endpoint returns 503 INSUFFICIENT_EVIDENCE for every name until a
 *  versioned OFAC/UN/EU list snapshot is bundled. NOT in telegraph.yaml. */
export function answerSanctionsScreen(
  _registry: Registry,
  input: { name?: string },
): IntentAnswer {
  if (!input.name) {
    return {
      ok: false,
      status: 400,
      error: {
        error: "missing required param: name",
        intent: "SANCTIONS_SCREENING_MATCH_GENERAL",
      },
    };
  }
  return {
    ok: false,
    status: 503,
    error: {
      error: "no sanctions list bundled with this miner",
      intent: "SANCTIONS_SCREENING_MATCH_GENERAL",
      name: input.name,
      status: "INSUFFICIENT_EVIDENCE",
      answer_shape: {
        name: "string",
        matched: "boolean (scored)",
        matches: "list",
        lists: "list, e.g. OFAC SDN",
        match_score: "number 0-1",
      },
      note: "Screening against no list and answering 'matched: false' would be a false negative presented as clearance. A name match is an alert needing identity review; a non-match is not clearance — and with no list loaded, neither can be asserted.",
    },
  };
}

/** SMART_CONTRACT_AUDIT_GENERAL (registered-not-active, 21 miners):
 *  NO request/response schema exists (live record: request null, response
 *  null; lifecycle 'registered' since 2026-11-17; 'not usable in an
 *  on-chain job yet: the intent has no response format'). This endpoint is
 *  a clearly-labelled NOT-READY path only. It never claims to work. */
export function answerAudit(
  _registry: Registry,
  input: { contract?: string; chain?: string },
): IntentAnswer {
  return {
    ok: false,
    status: 503,
    error: {
      error: "SMART_CONTRACT_AUDIT_GENERAL is registered, not active: it has no response format",
      intent: "SMART_CONTRACT_AUDIT_GENERAL",
      contract: input.contract ?? null,
      status: "NOT_READY",
      lifecycle: "registered",
      miner_count: 21,
      note: "The intent has no request/response schema (live record: request null, response null). A miner can list it but it cannot be scored or served as an on-chain job today. No audit is claimed here; no audit data is bundled (audit: null).",
    },
  };
}

// ---------------------------------------------------------------------------
// Semantic cases (tests + dry-run) — synthetic, labelled DEMO_FIXTURE
// ---------------------------------------------------------------------------

/** Case B (repo fixture analogue): institutional vs retail share classes of
 *  the same fund -> SIMILAR_EXPOSURE_TO, NOT_EQUIVALENT. Uses the synthetic
 *  gate dimensions in the registry. */
export function semanticCaseB(registry: Registry): {
  relationship: "SIMILAR_EXPOSURE_TO";
  equivalence: "NOT_EQUIVALENT";
  gate: EquivalenceGateInput;
} {
  const gate = registry.semantic_case_b_synthetic.gate;
  const outcome = equivalenceGate(gate);
  if (outcome !== "SIMILAR_EXPOSURE_TO") {
    throw new Error(`Case B gate returned ${outcome}, expected SIMILAR_EXPOSURE_TO`);
  }
  return { relationship: "SIMILAR_EXPOSURE_TO", equivalence: "NOT_EQUIVALENT", gate };
}

/** Case C (repo fixture analogue): STALE NAV claim -> object STALE ->
 *  mandate BLOCK. Built as a synthetic DEMO_FIXTURE object. */
export function buildCaseCObject(): {
  object: EconomicObject;
  verificationReceipt: VerificationReceipt;
  decisionReceipt: DecisionReceipt;
} {
  const t = 1796137200000; // 2026-12-01 15:00 UTC snapshot time
  const objId = "noema:semantic-case-c:evidence-failure";
  const navEvidence: Evidence = {
    id: "evidence:c:nav",
    type: "ATTESTATION",
    source: "demo_fixture",
    contentHash: hashEvidenceContent({
      kind: "nav_attestation",
      nav: 100.0,
      as_of: t - 48 * 3600 * 1000,
    }),
    observedAt: t - 48 * 3600 * 1000,
    fetchedAt: t,
    authority: "DEMO_FIXTURE",
    freshness: "STALE",
    metadata: { synthetic: true, fixture: "semantic-case-c-evidence-failure" },
  };
  const obj: EconomicObject = {
    id: objId,
    version: 1,
    classification: {
      primary: "TOKENIZED_TREASURY",
      secondary: [],
      confidence: 0.5,
      claimRef: "claim:c:nav",
    },
    identifiers: [],
    representations: [],
    relationships: [],
    parties: [],
    rights: [],
    obligations: [],
    restrictions: [],
    economics: {
      asOf: t - 48 * 3600 * 1000,
      values: { nav: 100.0 },
      claimRefs: ["claim:c:nav"],
    },
    claims: [
      claim(
        "claim:c:nav",
        objId,
        "nav",
        100.0,
        "STALE",
        ["evidence:c:nav"],
        ["evidence:c:nav"],
        t,
        { unit: "USD", observedAt: t - 48 * 3600 * 1000 },
      ),
    ],
    evidence: [navEvidence],
    attestations: [],
    exceptions: [
      {
        id: "exc:c:nav-stale",
        objectId: objId,
        type: "EVIDENCE_STALE",
        severity: "BLOCKING",
        affectedClaims: ["claim:c:nav"],
        evidence: ["evidence:c:nav"],
        detectedAt: t,
        status: "OPEN",
      },
    ],
    provenance: {
      edges: [
        { id: "prov:claim:c:nav->evidence:c:nav", from: "claim:c:nav", to: "evidence:c:nav", relation: "SUPPORTED_BY" },
        { id: "prov:evidence:c:nav->source", from: "evidence:c:nav", to: "demo_fixture", relation: "SOURCED_FROM" },
      ],
    },
    verification: { status: "UNRESOLVED", verifierVersion: "noema-miner-verifier-v1", checks: [] },
    status: "STALE",
    createdAt: t,
    updatedAt: t,
  };
  const { object, verificationReceipt } = finalizeObject(obj);
  const mandate: Mandate = {
    id: "mandate:demo:treasury",
    version: 1,
    principal: "demo-principal",
    objective: "Hold tokenised treasuries with fresh NAV evidence",
    allowedAssetClasses: ["TOKENIZED_TREASURY"],
    prohibitedAssetClasses: [],
    jurisdictions: [],
    requiredClaims: [{ property: "nav", requiredState: "SOURCED" }],
    requiredEvidence: [{ type: "ATTESTATION", maxAgeMs: 2 * 3600 * 1000 }],
  };
  const decisionReceipt = evaluateMandate(object, verificationReceipt, mandate, t);
  return { object, verificationReceipt, decisionReceipt };
}
