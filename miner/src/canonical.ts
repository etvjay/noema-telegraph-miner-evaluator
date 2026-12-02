/**
 * Canonical JSON + Keccak-256 hashing, per Noema HASHING_SPEC.md (E1 contract).
 *
 * - Canonical serialization: RFC 8785 JSON Canonicalization Scheme (JCS).
 *   Object keys sorted lexicographically (UTF-16 code units — JS default
 *   Array.sort() order), arrays keep order, ECMAScript JSON number
 *   serialisation, no whitespace. NEVER use arbitrary JSON.stringify output
 *   as canonical JSON (key order is not stable).
 * - Text encoding: UTF-8. Digest: Keccak-256 (NOT NIST SHA3-256),
 *   lowercase 0x-prefixed hex.
 *
 * CORRECTION vs the hackathon listing desk (`noema-telegraph-hackathon/src/
 * canonical.ts` `hashWithDomain`): the desk hashed
 *   keccak256(domain + "\n" + canonicalJSON(value))
 * i.e. the domain as a STRING PREFIX. HASHING_SPEC.md instead embeds the
 * domain as a FIELD INSIDE the hashed JSON object:
 *   { "domain": "noema:evidence-leaf:v1", ... }
 * The two constructions produce different digests for the same input. This
 * file implements the spec construction only; the prefix construction is
 * NOT present here. `hashWithDomainPrefix` exists in the test suite only,
 * as a regression check that the two differ.
 */
import jsSha3 from "js-sha3";

// js-sha3 is CommonJS; Node's ESM loader cannot statically resolve its
// named exports, so take keccak256 off the default export.
const { keccak256 } = jsSha3;

export const HASH_ALGORITHM = "keccak-256" as const;

export const DOMAINS = {
  economicObject: "noema:economic-object:v1",
  evidenceLeaf: "noema:evidence-leaf:v1",
  evidenceMerkle: "noema:evidence-merkle:v1",
} as const;

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

/**
 * RFC 8785 JCS canonicalisation (subset sufficient for JSON-representable
 * values). Rejects anything that cannot be represented as valid JSON:
 * undefined, functions, symbols, bigint, non-finite numbers, and circular
 * structures. Note: -0 serialises as "0" (JSON.stringify(-0) === "0"),
 * which matches RFC 8785; lone surrogates are escaped by JSON.stringify,
 * which matches RFC 8785's required \uXXXX escaping.
 */
export function canonicalStringify(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error("canonicalStringify: non-finite number cannot be represented as JSON");
    }
    return JSON.stringify(value);
  }
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  if (Array.isArray(value)) {
    return "[" + value.map(canonicalStringify).join(",") + "]";
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    const parts = keys.map(
      (k) => JSON.stringify(k) + ":" + canonicalStringify(obj[k]),
    );
    return "{" + parts.join(",") + "}";
  }
  throw new Error(
    `canonicalStringify: value of type ${typeof value} cannot be represented as valid JSON`,
  );
}

/** Keccak-256 of a UTF-8 string, lowercase 0x hex. */
export function keccak256Hex(input: string): string {
  return "0x" + keccak256(input);
}

/** Keccak-256 of the canonical JSON of `value` (no domain). */
export function hashCanonical(value: unknown): string {
  return keccak256Hex(canonicalStringify(value));
}

/**
 * Spec-conformant domain separation: hash the canonical JSON of the object
 * with `domain` embedded as a field. `value` must be a plain object; the
 * domain field is added (overwriting any existing `domain` key, which a
 * caller must never set on a hash input).
 */
export function hashWithDomainField(
  domain: string,
  value: Record<string, unknown>,
): string {
  return hashCanonical({ ...value, domain });
}

export function isKeccak256Hex(value: unknown): value is string {
  return typeof value === "string" && /^0x[0-9a-f]{64}$/.test(value);
}
