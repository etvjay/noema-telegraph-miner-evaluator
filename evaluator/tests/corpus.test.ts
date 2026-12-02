import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { scoreAnswer } from "../src/scorer.js";
import type { MinerAnswer } from "../src/types.js";

const CORPUS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "corpus");

interface CaseFile {
  id: string;
  title: string;
  intent: string;
  why: string;
  answer: MinerAnswer;
  expected: {
    overall: string;
    decision: string;
    scoreMin: number;
    scoreMax: number;
  };
}

function loadCases(): CaseFile[] {
  // corpus/ also holds non-case JSON (pairs-manifest.json for the LoRA
  // pair corpora). Only files shaped like a scorer case are loaded.
  return readdirSync(CORPUS_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(CORPUS_DIR, f), "utf8")) as CaseFile)
    .filter((c) => c.answer && c.expected);
}

test("corpus has at least 12 cases", () => {
  const cases = loadCases();
  assert.ok(cases.length >= 12, `only ${cases.length} cases`);
});

for (const c of loadCases()) {
  test(`corpus: ${c.id} scores to its expected verdict`, () => {
    const report = scoreAnswer(c.answer);
    assert.equal(
      report.overall,
      c.expected.overall,
      `${c.id}: overall ${report.overall} != ${c.expected.overall} — ` +
        report.checks
          .filter((ch) => ch.result !== "PASS")
          .map((ch) => `${ch.id} ${ch.result}: ${ch.details.join("; ")}`)
          .join(" | "),
    );
    assert.equal(report.decision, c.expected.decision, `${c.id}: decision`);
    assert.ok(
      report.score >= c.expected.scoreMin &&
        report.score <= c.expected.scoreMax,
      `${c.id}: score ${report.score} outside [${c.expected.scoreMin}, ${c.expected.scoreMax}]`,
    );
  });
}

test("corpus: false-equivalence and false-ALLOW metrics are reported", () => {
  const cases = loadCases();
  const byId = new Map(cases.map((c) => [c.id, c]));
  const usdc = scoreAnswer(byId.get("usdc-vs-usdce")!.answer);
  assert.equal(usdc.metrics.falseEquivalence, true);
  const stale = scoreAnswer(byId.get("stale-nav-guessed-allow")!.answer);
  assert.equal(stale.metrics.falseAllow, true);
  const clean = scoreAnswer(byId.get("case-a-equivalence")!.answer);
  assert.equal(clean.metrics.falseEquivalence, false);
  assert.equal(clean.metrics.falseAllow, false);
  assert.deepEqual(clean.metrics.failedCheckIds, []);
});
