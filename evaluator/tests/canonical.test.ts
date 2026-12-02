import test from "node:test";
import assert from "node:assert/strict";
import {
  canonicalStringify,
  computeEvidenceRoot,
  computeObjectRoot,
  hashCanonical,
  keccakHex,
} from "../src/canonical.js";
import { makeMinimalAnswer } from "./helpers.js";

test("keccak256 vectors (Keccak-256, NOT NIST SHA3-256)", () => {
  // Well-known Keccak-256 test vectors.
  assert.equal(
    keccakHex(""),
    "0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470",
  );
  assert.equal(
    keccakHex("abc"),
    "0x4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45",
  );
  // SHA3-256 of "" would be 0xa7ffc6f8... — a different digest; this guards
  // against accidentally using the NIST variant.
  assert.notEqual(
    keccakHex(""),
    "0xa7ffc6f8bf1ed76651c14756a061d662f580ff4de43b49fa82d80a4b80f8434a",
  );
});

test("JCS: object keys sorted by UTF-16 code units, no whitespace", () => {
  assert.equal(canonicalStringify({ b: 1, a: 2 }), '{"a":2,"b":1}');
  assert.equal(
    canonicalStringify({ z: { b: 1, a: [3, 2, { d: 4, c: 5 }] } }),
    '{"z":{"a":[3,2,{"c":5,"d":4}],"b":1}}',
  );
});

test("JCS: number serialisation follows ECMAScript Number::toString", () => {
  assert.equal(canonicalStringify({ n: 1e30 }), '{"n":1e+30}');
  assert.equal(canonicalStringify({ n: 0.000001 }), '{"n":0.000001}');
  assert.equal(canonicalStringify({ n: -0 }), '{"n":0}');
  assert.equal(canonicalStringify({ n: 333333333.33333329 }), '{"n":333333333.3333333}');
});

test("JCS: string escaping (controls, quotes, lone surrogates)", () => {
  assert.equal(canonicalStringify({ s: 'a"b\\c\nd' }), '{"s":"a\\"b\\\\c\\nd"}');
  assert.equal(canonicalStringify({ s: "\u0001" }), '{"s":"\\u0001"}');
  assert.equal(canonicalStringify({ s: "\u001f" }), '{"s":"\\u001f"}');
  assert.equal(canonicalStringify({ s: "\ud800" }), '{"s":"\\ud800"}');
  assert.equal(canonicalStringify({ s: "\ud800\udc00" }), '{"s":"\u{10000}"}');
});

test("JCS: undefined/function/symbol properties are omitted, null in arrays", () => {
  assert.equal(canonicalStringify({ a: 1, u: undefined }), '{"a":1}');
  assert.equal(canonicalStringify({ a: 1, f: () => 1 }), '{"a":1}');
  assert.equal(canonicalStringify([1, undefined, 2]), "[1,null,2]");
});

test("JCS: rejects values that cannot be represented as valid JSON", () => {
  assert.throws(() => canonicalStringify({ n: Number.NaN }), /non-finite/);
  assert.throws(() => canonicalStringify({ n: Infinity }), /non-finite/);
  assert.throws(() => canonicalStringify({ b: 1n }), /cannot be represented/);
  const circular: Record<string, unknown> = {};
  circular.self = circular;
  assert.throws(() => canonicalStringify(circular), /circular/);
});

/** Deep-clone a JSON value with every object's keys in reverse order. */
function reverseKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reverseKeys);
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).reverse();
    return Object.fromEntries(entries.map(([k, v]) => [k, reverseKeys(v)]));
  }
  return value;
}

test("object root: key order in the input does not change the root", () => {
  const a = makeMinimalAnswer();
  const shuffled = reverseKeys(a.object);
  assert.equal(computeObjectRoot(a.object), computeObjectRoot(shuffled as never));
});

test("object root: createdAt/updatedAt do not affect the root", () => {
  const a = makeMinimalAnswer();
  const b = makeMinimalAnswer();
  b.object.createdAt += 1;
  b.object.updatedAt += 1_000_000;
  assert.equal(computeObjectRoot(a.object), computeObjectRoot(b.object));
});

test("object root: a semantic change changes the root", () => {
  const a = makeMinimalAnswer();
  const b = makeMinimalAnswer();
  b.object.claims[0].value = { currency: "USD", amount: "2.00" };
  assert.notEqual(computeObjectRoot(a.object), computeObjectRoot(b.object));
});

test("evidence root: empty set hashes {domain, leaves: []}", () => {
  assert.equal(
    computeEvidenceRoot([]),
    hashCanonical({ domain: "noema:evidence-merkle:v1", leaves: [] }),
  );
});

test("evidence root: leaf order does not change the root", () => {
  const a = makeMinimalAnswer();
  const ev2 = {
    ...a.object.evidence[0],
    id: "ev:2",
    metadata: { note: "second" },
  };
  const rootAB = computeEvidenceRoot([a.object.evidence[0], ev2]);
  const rootBA = computeEvidenceRoot([ev2, a.object.evidence[0]]);
  assert.equal(rootAB, rootBA);
  // ...but leaf content does.
  const rootDifferent = computeEvidenceRoot([
    a.object.evidence[0],
    { ...ev2, metadata: { note: "third" } },
  ]);
  assert.notEqual(rootAB, rootDifferent);
});

test("evidence root: single leaf is the leaf digest", () => {
  const a = makeMinimalAnswer();
  assert.equal(
    computeEvidenceRoot([a.object.evidence[0]]),
    hashCanonical({
      domain: "noema:evidence-leaf:v1",
      id: "ev:1",
      type: "API_RESPONSE",
      source: "snap:ev:1",
      contentHash: a.object.evidence[0].contentHash,
      locator: "https://example.invalid/nav",
      observedAt: a.object.evidence[0].observedAt,
      fetchedAt: a.object.evidence[0].fetchedAt,
      authority: "INDEPENDENT_ORACLE",
      freshness: "FRESH",
      metadata: {},
    }),
  );
});
