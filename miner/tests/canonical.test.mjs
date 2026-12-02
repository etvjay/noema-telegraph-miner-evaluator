import test from "node:test";
import assert from "node:assert/strict";
import jsSha3 from "js-sha3";
const { keccak256 } = jsSha3;
import {
  canonicalStringify,
  hashCanonical,
  hashWithDomainField,
  keccak256Hex,
  DOMAINS,
} from "../dist/canonical.js";

test("JCS: keys sorted, no whitespace, arrays keep order", () => {
  assert.equal(canonicalStringify({ b: 1, a: { d: 4, c: 3 } }), '{"a":{"c":3,"d":4},"b":1}');
  assert.equal(canonicalStringify([3, 1, 2]), "[3,1,2]");
  assert.equal(canonicalStringify({ z: [2, 1] }), '{"z":[2,1]}');
});

test("JCS: key order does not change the canonical form", () => {
  assert.equal(
    canonicalStringify({ b: 1, a: 2 }),
    canonicalStringify({ a: 2, b: 1 }),
  );
  assert.notEqual(JSON.stringify({ b: 1, a: 2 }), canonicalStringify({ a: 2, b: 1 }));
});

test("JCS: rejects values that cannot be represented as valid JSON", () => {
  assert.throws(() => canonicalStringify(undefined), /cannot be represented/);
  assert.throws(() => canonicalStringify(() => 1), /cannot be represented/);
  assert.throws(() => canonicalStringify(Number.NaN), /non-finite/);
  assert.throws(() => canonicalStringify(10n), /cannot be represented/);
  const circ = {};
  circ.self = circ;
  assert.throws(() => canonicalStringify(circ), /circular|Maximum call stack/i);
});

test("Keccak-256 known vector: empty string", () => {
  // keccak256("") = c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470
  assert.equal(keccak256Hex(""), "0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470");
  // And it is Keccak-256, NOT NIST SHA3-256 (which would be a572...).
  assert.notEqual(keccak256Hex(""), "0xa57272e0c9a5b0c0d... ");
  assert.equal(keccak256(""), "c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470");
});

test("domain is a FIELD inside the hashed object, not a string prefix (regression vs hackathon bug)", () => {
  const value = { id: "e1", type: "API_RESPONSE" };
  const specHash = hashWithDomainField(DOMAINS.evidenceLeaf, value);
  // The old, non-conformant construction from the listing desk:
  const prefixHash = keccak256Hex(DOMAINS.evidenceLeaf + "\n" + canonicalStringify(value));
  assert.notEqual(specHash, prefixHash, "prefix construction must differ from the spec construction");
  // The spec construction equals hashing the object that literally contains the domain field.
  assert.equal(specHash, hashCanonical({ ...value, domain: DOMAINS.evidenceLeaf }));
  assert.equal(DOMAINS.economicObject, "noema:economic-object:v1");
  assert.equal(DOMAINS.evidenceLeaf, "noema:evidence-leaf:v1");
  assert.equal(DOMAINS.evidenceMerkle, "noema:evidence-merkle:v1");
});
