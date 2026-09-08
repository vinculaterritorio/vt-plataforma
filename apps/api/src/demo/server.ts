/**
 * DEMO LOCAL VS-01 — arnés de demostración, NO producción (ver mem-db.ts).
 * Expone por HTTP los servicios de dominio REALES (los mismos con 7/7 tests):
 * contexto activo, needs, conversión Need→Challenge y auditoría, con el envelope
 * de error y códigos VT_* del contrato OpenAPI (B3 §30-31).
 * Además sirve: la demo UI (tokens v2), el prototipo C1, el design system y Swagger UI.
 *
 *   corepack pnpm --dir apps/api exec tsx src/demo/server.ts
 *   → http://localhost:8787
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { join, resolve, normalize, extname, dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import type { RequestContext } from "@vt/contracts";
import { DomainError } from "@vt/contracts";
import * as needs from "../modules/needs/need.service";
import * as challenges from "../modules/challenges/challenge.service";
import { seed, makeTx, type MemStore } from "./mem-db";

const PORT = 8787;
// La raíz se BUSCA, no se cuenta con `..`. Hay dos formas documentadas de
// arrancar esto y cada una deja un `process.cwd()` distinto:
//
//   corepack pnpm --dir apps/api exec tsx src/demo/server.ts   → cwd = apps/api
//   pnpm exec tsx apps/api/src/demo/server.ts                  → cwd = la raíz
//
// Con un número fijo de `..` una de las dos sirve 404 en todas las rutas. Se
// sube hasta encontrar `pnpm-workspace.yaml`, que sólo existe en la raíz.
//
// Desde el 08-09-2026 el monorepo ES la raíz del repositorio: `definicion/` y
// `specs/` son hermanos de `apps/`. Antes colgaba de `vinculaterritorio-repo/` y
// hacían falta dos rutas distintas; ahora WORKSPACE y REPO_ROOT coinciden y se
// conservan los dos nombres sólo para no tocar los cinco usos de abajo.
function buscarRaiz(desde: string): string {
  let dir = resolve(desde);
  for (;;) {
    if (existsSync(join(dir, "pnpm-workspace.yaml"))) return dir;
    const padre = dirname(dir);
    if (padre === dir) {
      throw new Error(
        `No se encontró pnpm-workspace.yaml subiendo desde ${desde}. ` +
          `El arnés de demo no sabe dónde está la raíz del repositorio.`,
      );
    }
    dir = padre;
  }
}
const REPO_ROOT = buscarRaiz(process.cwd());
const WORKSPACE = REPO_ROOT;

const store: MemStore = seed();

// ── contextos (fixtures del seed: membership real por identidad) ─────────────
type Session = { identityId: string; membershipId: string; organizationId: string; who: string; orgName: string; role: string };
const sessions = new Map<string, Session>();
const contexts = store.membership.map((m) => {
  const idn = store.vt_identity.find((i) => i.id === m.vt_identity_id)!;
  const per = store.person.find((p) => p.id === idn.person_id)!;
  const org = store.organization.find((o) => o.id === m.organization_id)!;
  return { membershipId: m.id as string, organizationId: org.id as string, organizationName: org.legal_name as string, role: m.role as string, who: per.full_name as string, identityId: idn.id as string, ecosystemName: (org.eco as string) ?? null, revoked: m.status === "revoked" };
});

const err = (res: ServerResponse, status: number, code: string, message: string, correlationId: string) => {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify({ error: { code, message, correlationId, details: [] } }));
};
const json = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
};
const readBody = (req: IncomingMessage) => new Promise<any>((ok) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { try { ok(b ? JSON.parse(b) : {}); } catch { ok({}); } }); });
const getSession = (req: IncomingMessage): Session | null => {
  const sid = /vt_sid=([a-f0-9-]+)/.exec(req.headers.cookie ?? "")?.[1];
  return sid ? sessions.get(sid) ?? null : null;
};
const ctxOf = (s: Session, correlationId: string): RequestContext => ({
  requestId: randomUUID(), correlationId, identityId: s.identityId, membershipId: s.membershipId,
  organizationId: s.organizationId, role: s.role, scope: [],
});

// ── estáticos ────────────────────────────────────────────────────────────────
const MIME: Record<string, string> = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".yaml": "text/yaml; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml" };
const serveFile = (res: ServerResponse, abs: string) => {
  if (!existsSync(abs)) { res.writeHead(404); res.end("no existe"); return; }
  res.writeHead(200, { "content-type": MIME[extname(abs)] ?? "application/octet-stream" });
  res.end(readFileSync(abs));
};
const safeJoin = (base: string, rel: string) => {
  const abs = normalize(join(base, rel));
  if (!abs.startsWith(normalize(base))) throw new Error("path traversal");
  return abs;
};

const SWAGGER = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>API VS-01 · docs</title>
<link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css"></head><body>
<div id="ui"></div><script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>SwaggerUIBundle({url:"/contracts/openapi.yaml",dom_id:"#ui",tryItOutEnabled:true})</script></body></html>`;

// ── API ──────────────────────────────────────────────────────────────────────
async function api(req: IncomingMessage, res: ServerResponse, path: string) {
  const correlationId = randomUUID();
  const s = getSession(req);
  try {
    if (path === "/api/v1/contexts" && req.method === "GET")
      return json(res, 200, contexts.map(({ identityId: _i, ...c }) => ({ ...c, ecosystemId: null, lastUsed: false })));

    if (path === "/api/v1/contexts/actions/activate" && req.method === "POST") {
      const { membershipId } = await readBody(req);
      const c = contexts.find((x) => x.membershipId === membershipId);
      if (!c || c.revoked) return err(res, 403, "VT_CONTEXT_INVALID", "Membresía inválida o revocada.", correlationId);
      const sid = randomUUID();
      sessions.set(sid, { identityId: c.identityId, membershipId: c.membershipId, organizationId: c.organizationId, who: c.who, orgName: c.organizationName, role: c.role });
      res.setHeader("set-cookie", `vt_sid=${sid}; Path=/; HttpOnly; SameSite=Lax`);
      store.audit_event.push({ id: store.audit_event.length + 1, organization_id: c.organizationId, actor_identity: c.identityId, event_type: "ContextSwitched", subject_type: "membership", subject_id: c.membershipId, performed_by_ai: false, detail: JSON.stringify({ subjectId: c.membershipId }), correlation_id: correlationId, occurred_at: new Date().toISOString() });
      return json(res, 200, { identityId: c.identityId, displayName: c.who, activeContext: { membershipId: c.membershipId, organizationId: c.organizationId, organizationName: c.organizationName, role: c.role } });
    }

    if (!s) return err(res, 401, "VT_AUTH_REQUIRED", "Inicia sesión activando un contexto.", correlationId);
    const ctx = ctxOf(s, correlationId);
    const tx = makeTx(store);

    // DEMO-ONLY: entrega un ID real de una need de OTRA organización para probar el aislamiento "aunque conozca su ID" (TC0).
    if (path === "/api/v1/_demo/foreign-need-id") {
      const foreign = store.need.find((n) => n.organization_id !== s.organizationId);
      return json(res, 200, { id: foreign ? foreign.id : null });
    }
    if (path === "/api/v1/session") return json(res, 200, { identityId: s.identityId, displayName: s.who, activeContext: { membershipId: s.membershipId, organizationId: s.organizationId, organizationName: s.orgName, role: s.role } });
    if (path === "/api/v1/needs" && req.method === "GET") return json(res, 200, await needs.listarNecesidades(tx, ctx));
    if (path === "/api/v1/needs" && req.method === "POST") {
      const body = await readBody(req); // nota: si el cliente contrabandea organizationId, el servicio lo ignora (test T2)
      return json(res, 201, await needs.crearNecesidad(tx, ctx, { title: body.title, description: body.description, territory: body.territory ?? null }));
    }
    let m = /^\/api\/v1\/needs\/([a-f0-9-]+)$/.exec(path);
    if (m && req.method === "GET") return json(res, 200, await needs.obtenerNecesidad(tx, ctx, m[1]!));
    if (m && req.method === "PATCH") return json(res, 200, await needs.guardarBorrador(tx, ctx, m[1]!, await readBody(req)));
    m = /^\/api\/v1\/needs\/([a-f0-9-]+)\/actions\/convert$/.exec(path);
    if (m && req.method === "POST") return json(res, 201, await needs.convertirEnDesafio(tx, ctx, m[1]!, await readBody(req)));

    // ── AI-01 (S-006) — adapter MOCK del contrato (VT-ES-0021: provider mock/adapter en VS-01).
    // Las sugerencias son las del prototipo C1 congelado (contenido del corpus, no inventado).
    m = /^\/api\/v1\/needs\/([a-f0-9-]+)\/actions\/structure-with-ai$/.exec(path);
    if (m && req.method === "POST") {
      if (req.headers["x-demo-ia-caida"] === "1")
        return err(res, 503, "VT_AI_PROVIDER_UNAVAILABLE", "La asistencia de IA no está disponible en este momento. Puedes seguir trabajando y guardar con normalidad.", correlationId);
      await needs.obtenerNecesidad(tx, ctx, m[1]!); // valida existencia + tenant (404 si es ajena)
      store.audit_event.push({ id: store.audit_event.length + 1, organization_id: s.organizationId, actor_identity: s.identityId, event_type: "AsistenciaIAUtilizada", subject_type: "need", subject_id: m[1], performed_by_ai: true, detail: JSON.stringify({ subjectId: m[1] }), correlation_id: correlationId, occurred_at: new Date().toISOString() });
      return json(res, 200, { suggestions: [
        { suggestionId: "sug-1", kind: "Síntesis del problema", text: "Productores de frambuesa del secano interior pierden parte de su cosecha por falta de frío y de logística de acopio en las primeras 48 horas." },
        { suggestionId: "sug-2", kind: "Objetivo esperado", text: "Reducir la pérdida post-cosecha mediante una solución de acopio y enfriamiento compartida entre productores." },
        { suggestionId: "sug-3", kind: "Antecedente faltante", text: "No se indica el volumen anual estimado ni el número de productores afectados." },
        { suggestionId: "sug-4", kind: "Capacidad potencialmente necesaria", text: "Ingeniería en alimentos · logística · agronegocios. (No ejecuta matching todavía.)" },
      ] });
    }
    m = /^\/api\/v1\/needs\/([a-f0-9-]+)\/actions\/apply-suggestion$/.exec(path);
    if (m && req.method === "POST") {
      const need = await needs.obtenerNecesidad(tx, ctx, m[1]!);
      const b = await readBody(req); // { suggestionId, finalText, disposition: applied|applied_edited|discarded }
      const ev = b.disposition === "discarded" ? "SugerenciaDescartada" : b.disposition === "applied_edited" ? "SugerenciaAplicadaConEdicion" : "SugerenciaAplicada";
      store.audit_event.push({ id: store.audit_event.length + 1, organization_id: s.organizationId, actor_identity: s.identityId, event_type: ev, subject_type: "need", subject_id: m[1]!, performed_by_ai: true, detail: JSON.stringify({ subjectId: m[1]!, suggestionId: b.suggestionId }), correlation_id: correlationId, occurred_at: new Date().toISOString() });
      return json(res, 200, need);
    }
    if (path === "/api/v1/challenges" && req.method === "GET") return json(res, 200, await challenges.listarDesafios(tx, ctx));
    m = /^\/api\/v1\/challenges\/([a-f0-9-]+)$/.exec(path);
    if (m && req.method === "GET") return json(res, 200, await challenges.obtenerDesafio(tx, ctx, m[1]!));
    m = /^\/api\/v1\/audit\/(need|challenge)\/([a-f0-9-]+)$/.exec(path);
    if (m && req.method === "GET") {
      const rows = store.audit_event.filter((e) => e.organization_id === s.organizationId && e.subject_type === m![1] && e.subject_id === m![2]);
      return json(res, 200, rows.map((e) => ({ eventType: e.event_type, actorDisplayName: s.who, performedByAi: e.performed_by_ai, occurredAt: e.occurred_at, detail: e.detail ? JSON.parse(String(e.detail)) : {} })));
    }
    return err(res, 404, "VT_NOT_FOUND", "Recurso no encontrado.", correlationId);
  } catch (e) {
    if (e instanceof DomainError) {
      const status = e.code === "VT_NOT_FOUND" ? 404 : e.code === "VT_NEED_ALREADY_CONVERTED" ? 409 : e.code === "VT_VALIDATION_FAILED" ? 400 : 403;
      return err(res, status, e.code, e.message, correlationId);
    }
    console.error(e);
    return err(res, 500, "VT_CONFLICT", "Error interno.", correlationId); // sin stack al cliente (B3 §32)
  }
}

// ── router ───────────────────────────────────────────────────────────────────
createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  if (path.startsWith("/api/")) return api(req, res, path);
  if (path === "/" || path === "/index.html") return serveFile(res, join(REPO_ROOT, "apps/api/src/demo/index.html"));
  if (path === "/favicon.ico") { res.writeHead(204); return res.end(); }
  if (path === "/docs") { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return res.end(SWAGGER); }
  if (path === "/prototipo") return serveFile(res, join(REPO_ROOT, "apps/api/src/demo/prototipo-conectado.html")); // WF-01..10 contra la API real
  if (path === "/prototipo-congelado") return serveFile(res, join(WORKSPACE, "definicion/03_Ejecucion/C1_Diseno/C1_Prototipo_VS-01/prototipo.html"));
  if (path === "/contracts/openapi.yaml") return serveFile(res, join(WORKSPACE, "specs/001-vs01/contracts/openapi.yaml"));
  if (path.startsWith("/design/")) return serveFile(res, safeJoin(join(WORKSPACE, "specs/001-vs01-ui/design"), path.slice(8)));
  res.writeHead(404); res.end("no existe");
}).listen(PORT, () => console.log(`DEMO VS-01 → http://localhost:${PORT}  (UI demo) · /prototipo · /design/00-sistema-tokens.html · /docs`));
