/**
 * Self-score: runs the reference scorer over every case in corpus/*.json,
 * prints pass/fail per case and aggregate accuracy, and exits non-zero if
 * any case scores outside its expected verdict / decision / score band.
 *
 * Usage: npm run self-score
 */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { scoreAnswer } from "../src/scorer.js";
import type { MinerAnswer } from "../src/types.js";

const CORPUS_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "corpus");

interface CaseFile {
  id: string;
  title: string;
  answer: MinerAnswer;
  expected: {
    overall: string;
    decision: string;
    scoreMin: number;
    scoreMax: number;
  };
}

const files = readdirSync(CORPUS_DIR)
  .filter((f) => f.endsWith(".json"))
  .sort();

let passed = 0;
let failed = 0;
const failures: string[] = [];

for (const file of files) {
  const c = JSON.parse(readFileSync(join(CORPUS_DIR, file), "utf8")) as CaseFile;
  // corpus/ also holds non-case JSON (e.g. pairs-manifest.json for the
  // LoRA pair corpora). Only files shaped like a scorer case are scored.
  if (!c.answer || !c.expected) {
    console.log(`SKIP ${file}: not a scorer case (no answer/expected)`);
    continue;
  }
  const report = scoreAnswer(c.answer);
  const okOverall = report.overall === c.expected.overall;
  const okDecision = report.decision === c.expected.decision;
  const okScore =
    report.score >= c.expected.scoreMin && report.score <= c.expected.scoreMax;
  const ok = okOverall && okDecision && okScore;
  if (ok) {
    passed++;
    console.log(
      `PASS ${c.id}: ${report.overall}/${report.decision} score=${report.score}`,
    );
  } else {
    failed++;
    const problems: string[] = [];
    if (!okOverall) {
      problems.push(`overall ${report.overall} != expected ${c.expected.overall}`);
    }
    if (!okDecision) {
      problems.push(`decision ${report.decision} != expected ${c.expected.decision}`);
    }
    if (!okScore) {
      problems.push(
        `score ${report.score} outside [${c.expected.scoreMin}, ${c.expected.scoreMax}]`,
      );
    }
    console.log(`FAIL ${c.id}: ${problems.join("; ")}`);
    for (const check of report.checks.filter((ch) => ch.result !== "PASS")) {
      console.log(`     ${check.id} ${check.result}: ${check.details.join(" | ")}`);
    }
    failures.push(c.id);
  }
}

console.log(
  `\nself-score: ${passed} passed, ${failed} failed, ${passed + failed} total — accuracy ${((passed / (passed + failed)) * 100).toFixed(1)}%`,
);
if (failed > 0) {
  console.log(`failing cases: ${failures.join(", ")}`);
  process.exit(1);
}
