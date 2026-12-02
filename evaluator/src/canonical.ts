/**
 * Canonical hashing per HASHING_SPEC.md (E1 contract):
 * RFC 8785 JSON Canonicalization Scheme (JCS) + Keccak-256 (NOT NIST
 * SHA3-256), lowercase 0x-prefixed hex, domain as a JSON field inside the
 * hashed object — never as a string prefix (the listing-desk
 * `hashWithDomain` prefix construction is non-conformant; see
 * research/noema-ground-truth.md §17).
 *
 * This module is the replay implementation. It rejects values that cannot be
 * represented as valid JSON and never uses arbitrary JSON.stringify output
 * as canonical JSON.
 */
import jsSha3 from "js-sha3";

// js-sha3 is CommonJS; under ESM only its default export (module.exports)
// is visible, so pull keccak256 off it. keccak256(string) hashes UTF-8.
const { keccak256 } = jsSha3 as unknown as {
  keccak256: (data: string) => string;
};
import type { EconomicObject, Evidence, Hex, JsonObject } from "./types.js";

export const DOMAINS = {
  object: "noema:economic-object:v1",
  evidenceLeaf: "noema:evidence-leaf:v1",
  merkle: "noema:evidence-merkle:v1",
} as const;

export const SCORER_VERSION = "noema-evaluator-ref/0.1.0";
export const RULE_VERSION = "noema-evaluator-rules/0.1.0";

/** Lowercase 0x-prefixed 64-hex-char Keccak-256 digest. */
export function isKeccak256Hex(value: unknown): value is Hex {
  return (
    typeof value === "string" && /^0x[0-9a-f]{64}$/.test(value)
  );
}

/** Keccak-256 of a UTF-8 string, lowercase 0x-prefixed hex. */
export function keccakHex(data: string): Hex {
  return `0x${keccak256(data)}`;
}

/**
 * RFC 8785 JCS serialization.
 * - Object keys sorted by UTF-16 code units (JS default string ordering).
 * - Numbers via ECMAScript Number::toString, with -0 serialised as "0".
 * - Strings escaped per JCS: `"` `\` \b \t \n \f \r, other control chars
 *   U+0000–U+001F as \u00xx, lone surrogates as \uXXXX.
 * - Object properties whose value is undefined, a function, or a symbol
 *   are omitted; such values in arrays serialise as null (RFC 8785
 *   §3.2.2.2, same as JSON.stringify).
 * - Throws on values that cannot be represented as valid JSON at all
 *   (non-finite numbers, bigint, circular refs).
 */
export function canonicalStringify(value: unknown): string {
  const seen = new Set<object>();
  return stringifyValue(value, seen);
}

function stringifyValue(value: unknown, seen: Set<object>): string {
  if (value === null) return "null";
  if (
    value === undefined ||
    typeof value === "function" ||
    typeof value === "symbol"
  ) {
    // Top-level or array element: null (RFC 8785 §3.2.2.2).
    return "null";
  }
  switch (typeof value) {
    case "boolean":
      return value ? "true" : "false";
    case "number": {
      if (!Number.isFinite(value)) {
        throw new Error(
          `canonicalStringify: non-finite number cannot be represented as JSON: ${value}`,
        );
      }
      // ECMAScript Number::toString; String(-0) is already "0".
      return String(value);
    }
    case "string":
      return stringifyString(value);
    case "object": {
      if (seen.has(value as object)) {
        throw new Error("canonicalStringify: circular structure");
      }
      seen.add(value as object);
      try {
        if (Array.isArray(value)) {
          return `[${value.map((v) => stringifyValue(v, seen)).join(",")}]`;
        }
        const keys = Object.keys(value as Record<string, unknown>).sort();
        const parts: string[] = [];
        for (const key of keys) {
          const v = (value as Record<string, unknown>)[key];
          if (
            v === undefined ||
            typeof v === "function" ||
            typeof v === "symbol"
          ) {
            continue; // omitted, per RFC 8785 §3.2.2.2
          }
          if (typeof v === "bigint") {
            throw new Error(
              `canonicalStringify: bigint value for key "${key}" cannot be represented as JSON`,
            );
          }
          parts.push(`${stringifyString(key)}:${stringifyValue(v, seen)}`);
        }
        return `{${parts.join(",")}}`;
      } finally {
        seen.delete(value as object);
      }
    }
    default:
      throw new Error(
        `canonicalStringify: value of type ${typeof value} cannot be represented as JSON`,
      );
  }
}

function stringifyString(s: string): string {
  let out = '"';
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    const ch = s[i];
    if (ch === '"') out += '\\"';
    else if (ch === "\\") out += "\\\\";
    else if (ch === "\b") out += "\\b";
    else if (ch === "\t") out += "\\t";
    else if (ch === "\n") out += "\\n";
    else if (ch === "\f") out += "\\f";
    else if (ch === "\r") out += "\\r";
    else if (code < 0x20) out += `\\u${code.toString(16).padStart(4, "0")}`;
    else if (code >= 0xd800 && code <= 0xdbff) {
      // High surrogate: lone if not followed by a low surrogate.
      const next = i + 1 < s.length ? s.charCodeAt(i + 1) : 0;
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += ch + s[i + 1];
        i++;
      } else {
        out += `\\u${code.toString(16).padStart(4, "0")}`;
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      // Lone low surrogate.
      out += `\\u${code.toString(16).padStart(4, "0")}`;
    } else {
      out += ch;
    }
  }
  return `${out}"`;
}

/** Keccak-256 of the JCS canonical form of a JSON value. */
export function hashCanonical(value: unknown): Hex {
  return keccakHex(canonicalStringify(value));
}

// ---------------------------------------------------------------------------
// Object root — 20-field projection (HASHING_SPEC.md §10.1)
// ---------------------------------------------------------------------------

/** Arrays with a stable `id` are sorted by it (reducer-normalised input).
 *  ExternalIdentifier has no `id`; it sorts by scheme then value. */
function sortById<T extends { id: string }>(arr: readonly T[]): T[] {
  return [...arr].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function sortIdentifiers(
  arr: readonly { scheme: string; value: string }[],
): { scheme: string; value: string }[] {
  return [...arr].sort((a, b) =>
    a.scheme === b.scheme
      ? a.value < b.value
        ? -1
        : a.value > b.value
          ? 1
          : 0
      : a.scheme < b.scheme
        ? -1
        : 1,
  );
}

export function objectProjection(obj: EconomicObject): Record<string, unknown> {
  return {
    id: obj.id,
    version: obj.version,
    classification: obj.classification,
    identifiers: sortIdentifiers(obj.identifiers),
    representations: sortById(obj.representations),
    relationships: sortById(obj.relationships),
    parties: sortById(obj.parties),
    rights: sortById(obj.rights),
    obligations: sortById(obj.obligations),
    restrictions: sortById(obj.restrictions),
    economics: obj.economics,
    claims: sortById(obj.claims),
    evidence: sortById(obj.evidence),
    attestations: sortById(obj.attestations),
    exceptions: sortById(obj.exceptions),
    provenance: {
      edges: sortById(obj.provenance.edges),
    },
    status: obj.status,
    verification: {
      status: obj.verification.status,
      verifierVersion: obj.verification.verifierVersion,
      checks: sortById(obj.verification.checks),
    },
  };
}

/**
 * Object root: Keccak-256 of the canonical JSON of
 * `{ domain: "noema:economic-object:v1", ...projection }`.
 * Excluded: createdAt, updatedAt, verification.objectRoot,
 * verification.evidenceRoot.
 */
export function computeObjectRoot(obj: EconomicObject): Hex {
  return hashCanonical({ domain: DOMAINS.object, ...objectProjection(obj) });
}

// ---------------------------------------------------------------------------
// Evidence leaves + sorted Merkle evidence root (HASHING_SPEC.md §10.2–10.3)
// ---------------------------------------------------------------------------

export function evidenceLeafObject(ev: Evidence): JsonObject {
  return {
    domain: DOMAINS.evidenceLeaf,
    id: ev.id,
    type: ev.type,
    source: ev.source,
    contentHash: ev.contentHash,
    locator: ev.locator ?? "",
    observedAt: ev.observedAt,
    fetchedAt: ev.fetchedAt,
    authority: ev.authority,
    freshness: ev.freshness ?? "UNKNOWN",
    metadata: ev.metadata,
  };
}

/** Keccak-256 of the canonical JSON of the §10.2 leaf object. */
export function computeEvidenceLeaf(ev: Evidence): Hex {
  return hashCanonical(evidenceLeafObject(ev));
}

/**
 * Sorted Merkle evidence root: leaves sorted lexicographically by digest;
 * each pair sorted lexicographically and hashed as the canonical object
 * `{ domain: "noema:evidence-merkle:v1", left, right }`; an odd final node
 * is duplicated; an empty evidence set hashes `{ domain, leaves: [] }`.
 */
export function computeEvidenceRoot(evidence: readonly Evidence[]): Hex {
  const leaves = evidence.map(computeEvidenceLeaf).sort();
  if (leaves.length === 0) {
    return hashCanonical({ domain: DOMAINS.merkle, leaves: [] });
  }
  let level = leaves;
  while (level.length > 1) {
    const next: Hex[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = i + 1 < level.length ? level[i + 1] : level[i];
      const [a, b] = [left, right].sort();
      next.push(
        hashCanonical({ domain: DOMAINS.merkle, left: a, right: b }),
      );
    }
    level = next;
  }
  return level[0];
}
