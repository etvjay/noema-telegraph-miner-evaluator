/**
 * Miner HTTP service — Node `http` only, no framework.
 *
 * Routes:
 *   GET  /health          -> liveness + miner identity
 *   GET  /                -> miner info
 *   GET  /telegraph.yaml  -> registration YAML, byte-for-byte
 *   POST /resolve         -> full EconomicObject resolution
 *   POST /token-holders   -> TOKEN_HOLDER_COUNT_GENERAL
 *   POST /token-supply    -> TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL
 *   POST /reserve         -> ASSET_RESERVE_ATTESTATION_GENERAL (fail-closed 503)
 *   POST /sanctions-screen-> SANCTIONS_SCREENING_MATCH_GENERAL (fail-closed 503)
 *   POST /audit           -> SMART_CONTRACT_AUDIT_GENERAL (NOT-READY 503)
 * GET with query params is also accepted on the per-intent routes for
 * curl convenience; POST JSON bodies are the canonical form.
 *
 * The service is LOCAL ONLY in this build: no public host, no TLS, no
 * auth (auth: none in telegraph.yaml). Do not expose it publicly without
 * putting it behind HTTPS and re-checking the registration docs.
 */
import { createServer as createHttpServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  answerAudit,
  answerHolderCount,
  answerReserveAttestation,
  answerSanctionsScreen,
  answerTotalSupply,
  loadRegistry,
  resolve,
  type IntentAnswer,
  type Registry,
} from "./miner.js";

export const MINER_NAME = "Noema Economic Object Miner";
export const MINER_SLUG = "noema-economic-object";
export const MINER_ID = 91007;
export const MINER_VERSION = "1.0.0";
export const SUPPORTED_INTENTS = [
  "TOKEN_HOLDER_COUNT_GENERAL",
  "TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL",
] as const;
/** Intents present as fail-closed / not-ready paths only — NOT registered. */
export const NOT_READY_INTENTS = [
  "ASSET_RESERVE_ATTESTATION_GENERAL",
  "SANCTIONS_SCREENING_MATCH_GENERAL",
  "SMART_CONTRACT_AUDIT_GENERAL",
] as const;

const HERE = dirname(fileURLToPath(import.meta.url));

export function loadYaml(): Buffer {
  const candidates = [
    join(HERE, "..", "..", "telegraph.yaml"),
    join(HERE, "..", "telegraph.yaml"),
  ];
  for (const c of candidates) {
    try {
      return readFileSync(c);
    } catch {
      /* try next */
    }
  }
  throw new Error("telegraph.yaml not found next to the miner");
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(text),
  });
  res.end(text);
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  const text = Buffer.concat(chunks).toString("utf-8").trim();
  if (!text) return {};
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("body must be a JSON object");
  }
  return parsed as Record<string, unknown>;
}

function queryParams(req: IncomingMessage): Record<string, string> {
  const url = new URL(req.url ?? "/", "http://localhost");
  const out: Record<string, string> = {};
  for (const [k, v] of url.searchParams) out[k] = v;
  return out;
}

function asString(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}

export function createServer(registry: Registry) {
  return createHttpServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const path = url.pathname;
      const method = req.method ?? "GET";

      if (path === "/health" && method === "GET") {
        sendJson(res, 200, {
          status: "ok",
          miner: MINER_SLUG,
          name: MINER_NAME,
          version: MINER_VERSION,
          supported_intents: [...SUPPORTED_INTENTS],
          not_ready_intents: [...NOT_READY_INTENTS],
          registry_version: registry.registry_version,
          assets: registry.assets.map((a) => `${a.symbol} (${a.chain})`),
          time: new Date().toISOString(),
        });
        return;
      }

      if (path === "/" && method === "GET") {
        sendJson(res, 200, {
          miner: MINER_SLUG,
          name: MINER_NAME,
          version: MINER_VERSION,
          description:
            "Evidence-bounded Economic Object resolutions for real-world assets, served as a Telegraph miner. Local data only; unknown assets fail closed.",
          supported_intents: [...SUPPORTED_INTENTS],
          endpoints: [
            "POST /resolve",
            "POST /token-holders",
            "POST /token-supply",
            "POST /reserve (fail-closed)",
            "POST /sanctions-screen (fail-closed)",
            "POST /audit (NOT-READY)",
            "GET /health",
            "GET /telegraph.yaml",
          ],
        });
        return;
      }

      if (path === "/telegraph.yaml" && method === "GET") {
        const yaml = loadYaml();
        res.writeHead(200, {
          "content-type": "application/yaml",
          "content-length": yaml.length,
        });
        res.end(yaml);
        return;
      }

      if (path === "/resolve" && method === "POST") {
        const body = await readJsonBody(req);
        const contract = asString(body.contract);
        const chain = asString(body.chain);
        if (!contract || !chain) {
          sendJson(res, 400, {
            error: "missing required fields: contract, chain",
          });
          return;
        }
        const identifiers = Array.isArray(body.identifiers)
          ? (body.identifiers as { scheme?: string; value: string }[])
          : undefined;
        const compareWith =
          body.compareWith && typeof body.compareWith === "object"
            ? (body.compareWith as { contract: string; chain?: string })
            : undefined;
        const mandate =
          body.mandate && typeof body.mandate === "object"
            ? (body.mandate as never)
            : undefined;
        const result = resolve(registry, {
          contract,
          chain,
          identifiers,
          compareWith,
          mandate,
        });
        sendJson(res, result.known ? 200 : 404, {
          object: result.object,
          verificationReceipt: result.verificationReceipt,
          ...(result.decisionReceipt
            ? { decisionReceipt: result.decisionReceipt }
            : {}),
          known: result.known,
          validationViolations: result.validationViolations,
        });
        return;
      }

      const intentRoutes: Record<
        string,
        (
          body: Record<string, unknown>,
        ) => IntentAnswer | Promise<IntentAnswer>
      > = {
        "/token-holders": (b) =>
          answerHolderCount(registry, {
            token: asString(b.token),
            chain: asString(b.chain),
          }),
        "/token-supply": (b) =>
          answerTotalSupply(registry, {
            token: asString(b.token),
            chain: asString(b.chain),
          }),
        "/reserve": (b) =>
          answerReserveAttestation(registry, { asset: asString(b.asset) }),
        "/sanctions-screen": (b) =>
          answerSanctionsScreen(registry, { name: asString(b.name) }),
        "/audit": (b) =>
          answerAudit(registry, {
            contract: asString(b.contract),
            chain: asString(b.chain),
          }),
      };

      if (path in intentRoutes && (method === "POST" || method === "GET")) {
        const started = Date.now();
        const body =
          method === "POST"
            ? await readJsonBody(req)
            : (queryParams(req) as Record<string, unknown>);
        const out = await intentRoutes[path](body);
        // One-line request log (stdout -> journald): the token/chain asked
        // and the outcome. This is how the 2026-12-02 grading rounds were
        // diagnosed — the devnode never tells us the questions, so the
        // miner must record them itself. No secrets ever pass through here.
        console.log(
          JSON.stringify({
            ts: new Date().toISOString(),
            route: path,
            token:
              asString(body.token) ??
              asString(body.contract) ??
              asString(body.name) ??
              asString(body.asset) ??
              null,
            chain: asString(body.chain) ?? null,
            status: out.status,
            ms: Date.now() - started,
          }),
        );
        if (out.ok) sendJson(res, out.status, out.answer);
        else sendJson(res, out.status, out.error);
        return;
      }

      sendJson(res, 404, { error: `unknown route: ${method} ${path}` });
    } catch (err) {
      sendJson(res, 400, {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });
}

export function startServer(port: number, host = "127.0.0.1") {
  const registry = loadRegistry();
  const server = createServer(registry);
  server.listen(port, host);
  return server;
}

// Run standalone: `node dist/server.js` (PORT env or 8080).
if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT ?? 8080);
  const server = startServer(port);
  server.on("listening", () => {
    console.log(
      `noema-miner listening on http://127.0.0.1:${port} (slug ${MINER_SLUG}, intents: ${SUPPORTED_INTENTS.join(", ")})`,
    );
  });
}
