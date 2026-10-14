// ARNÉS TEMPORAL DE MEDICIÓN (#71). NO SE COMMITEA. Corre sólo contra vt_b071.
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import {
  MARIA_VT_IDENTITY, MEMBERSHIP_MARIA_UNACH, ORG_UNACH, MEMBERSHIP_MARIA_ST_NUBLE, ORG_ST_NUBLE,
  RODRIGO_VT_IDENTITY, ORG_AGRICOLA_LAS_VEGAS, MEMBERSHIP_RODRIGO_AGRICOLA, NEED_MIEL_AGRICOLA,
} from "./mocks/mock-corpus";

if (!String(process.env.DATABASE_URL).endsWith("/vt_b071")) throw new Error("sólo contra vt_b071");

const doc = parse(readFileSync(resolve(__dirname, "../../../specs/001-vs01/contracts/openapi.yaml"), "utf8"));
const deref = (s: any): any => (s?.$ref ? s.$ref.slice(2).split("/").reduce((v: any, k: string) => v[k], doc) : s);
const errores: string[] = [];
const validar = (v: any, raw: any, label: string): void => {
  const s = deref(raw);
  if (!s) return;
  if (v === null) { if (!s.nullable) errores.push(`${label}: null no nullable`); return; }
  if (s.allOf) { for (const p of s.allOf) validar(v, p, label); return; }
  if (s.enum && !s.enum.includes(v)) errores.push(`${label}: ${JSON.stringify(v)} fuera de ${JSON.stringify(s.enum)}`);
  if (s.type === "object") {
    if (typeof v !== "object" || Array.isArray(v)) { errores.push(`${label}: no objeto`); return; }
    for (const k of s.required ?? []) if (!(k in v)) errores.push(`${label}.${k}: falta`);
    for (const [k, c] of Object.entries(s.properties ?? {})) if (k in v) validar(v[k], c, `${label}.${k}`);
    if (s.properties && s.additionalProperties === undefined) {
      for (const k of Object.keys(v)) if (!(k in s.properties)) errores.push(`${label}.${k}: NO DECLARADO`);
    }
  } else if (s.type === "array") {
    if (!Array.isArray(v)) { errores.push(`${label}: no array`); return; }
    v.slice(0, 5).forEach((x: any, i: number) => validar(x, s.items, `${label}[${i}]`));
  } else if (s.type === "integer") { if (!Number.isInteger(v)) errores.push(`${label}: no entero (${JSON.stringify(v)})`); }
  else if (s.type === "number") { if (typeof v !== "number") errores.push(`${label}: no número (${JSON.stringify(v)})`); }
  else if (s.type && typeof v !== s.type) errores.push(`${label}: ${typeof v} != ${s.type} (${JSON.stringify(v)})`);
  if (s.format === "uuid" && typeof v === "string" && !/^[0-9a-f-]{36}$/i.test(v)) errores.push(`${label}: no uuid ${v}`);
  if (s.format === "date" && typeof v === "string" && !/^\d{4}-\d{2}-\d{2}$/.test(v)) errores.push(`${label}: no date ${v}`);
};
const plantilla = (method: string, ruta: string) => {
  const casa = (t: string) => { const a = t.split("/"), b = ruta.split("/"); return a.length === b.length && a.every((x, i) => (x.startsWith("{") ? b[i]!.length > 0 : x === b[i])); };
  return Object.keys(doc.paths).filter((t) => casa(t) && doc.paths[t][method.toLowerCase()]).sort((a, b) => (a.match(/\{/g) ?? []).length - (b.match(/\{/g) ?? []).length)[0];
};

describe("medición #71", () => {
  let app: INestApplication; let base = ""; let migr: Pool; let restaurar: () => Promise<void>;
  const S = { maria: "bbbb1071-0000-4000-8000-000000000001", rodrigo: "bbbb1071-0000-4000-8000-000000000002", regional: "bbbb1071-0000-4000-8000-000000000003", admin: "bbbb1071-0000-4000-8000-000000000004" };
  const log: string[] = [];
  const pedir = async (method: string, ruta: string, sid: string, body?: unknown) => {
    const r = await fetch(`${base}/api/v1${ruta}`, { method, redirect: "manual", headers: { cookie: `vt_sid=${sid}`, ...(body !== undefined ? { "content-type": "application/json" } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const txt = await r.text();
    let json: any = null; try { json = JSON.parse(txt); } catch { /* */ }
    const t = plantilla(method, ruta.split("?")[0]!);
    const op = t ? doc.paths[t][method.toLowerCase()] : null;
    const declarada = op?.responses?.[String(r.status)];
    if (!op) errores.push(`${method} ${ruta}: sin operación`);
    else if (!declarada) errores.push(`${method} ${t}: status ${r.status} NO DECLARADO (${json?.error?.code ?? ""})`);
    else if (json && r.headers.get("content-type")?.includes("json")) {
      const sch = deref(declarada)?.content?.["application/json"]?.schema ?? (r.status >= 400 ? doc.components.schemas.Error : null);
      if (sch) validar(json, sch, `${method} ${t} ${r.status}`);
    }
    log.push(`${r.status} ${method} ${ruta} ${json?.error?.code ?? ""} ${json?.error?.message ?? ""} ${r.headers.get("x-total-count") ? "X-Total-Count=" + r.headers.get("x-total-count") : ""}`);
    return { status: r.status, json };
  };

  beforeAll(async () => {
    const m = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = m.createNestApplication(); app.setGlobalPrefix("api/v1"); await app.init(); await app.listen(0);
    base = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
    const ss = app.get(SessionService);
    await ss.registerFixture(S.maria, { identityId: MARIA_VT_IDENTITY, displayName: "María", organizationId: ORG_UNACH, membershipId: MEMBERSHIP_MARIA_UNACH, role: "gestor_institucional" });
    await ss.registerFixture(S.rodrigo, { identityId: RODRIGO_VT_IDENTITY, displayName: "Rodrigo", organizationId: ORG_AGRICOLA_LAS_VEGAS, membershipId: MEMBERSHIP_RODRIGO_AGRICOLA, role: "representante_empresarial" });
    await ss.registerFixture(S.regional, { identityId: MARIA_VT_IDENTITY, displayName: "María", organizationId: ORG_ST_NUBLE, membershipId: MEMBERSHIP_MARIA_ST_NUBLE, role: "gestor_regional" });
    await ss.registerFixture(S.admin, { identityId: MARIA_VT_IDENTITY, displayName: "María" });
    migr = new Pool({ connectionString: process.env.DATABASE_MIGRATION_URL, max: 1 });
    restaurar = await aislarPlatformAdmin(migr, [MARIA_VT_IDENTITY]);
  }, 60000);
  afterAll(async () => {
    writeFileSync(resolve(__dirname, "../../../.b071/medicion.txt"), log.join("\n") + "\n\nERRORES DE FORMA:\n" + errores.join("\n"));
    await restaurar?.(); await migr?.end(); await app?.close(); await closePool();
  });

  it("recorre", async () => {
    const M = S.maria;
    // listados sin parámetros, validados contra el contrato
    for (const r of ["/projects", "/agreements", "/agreements/expiring", "/funding/sources", "/funding/instruments", "/funding/calls", "/funding/prescreens", "/funding/applications",
      "/internships/opportunities", "/internships/assignments", "/training/gaps", "/training/clusters", "/training/offers", "/meetings", "/knowledge/assets",
      "/capabilities", "/capabilities?onlyMine=true", "/capability-taxonomy", "/units", "/search?q=miel", "/search?q=a", "/network", "/work-queue", "/territorio/regiones", "/territorio/comunas?region=16",
      "/indicators/definitions", "/audit/exports", "/needs/ai/usage", "/organizations", "/organizations?region=16", "/organizations/mine/cobertura",
      "/admin/memberships/invitations", "/admin/memberships/substitutions", "/mis-datos-personales"]) await pedir("GET", r, M);
    await pedir("GET", "/challenges", M);
    await pedir("GET", "/indicators/definitions/xx-no/series", M);
    await pedir("GET", `/organizations/${ORG_UNACH}`, M);
    await pedir("GET", `/audit/need/${NEED_MIEL_AGRICOLA}`, S.rodrigo);
    await pedir("GET", "/exports/needs.csv", M);
    await pedir("GET", "/exports/needs.csv", S.rodrigo);
    // Plataforma, sin contexto
    for (const r of ["/admin/metrics", "/admin/organizations/audit", "/admin/memberships/audit", "/admin/incidents"]) await pedir("GET", r, S.admin);
    await pedir("POST", "/admin/incidents", S.admin, { severity: "baja", title: "medicion b071", scope: "medicion b071", impact: "medicion b071", actions: "medicion b071" });
    await pedir("POST", "/admin/organizations/import", S.admin, { csv: "nombre_legal,tipo\nOrg B071 Ensayo,empresa\n" });
    // C1: id malformado
    for (const r of ["/projects/no-es-uuid", "/projects/no-es-uuid/milestones", "/funding/applications/no-es-uuid/items", "/knowledge/assets/no-es-uuid", "/meetings/no-es-uuid/participants",
      "/agreements/no-es-uuid/organizations", "/capabilities/no-es-uuid", "/organizations/no-es-uuid", "/challenges/no-es-uuid/taxonomies", "/internships/assignments/no-es-uuid/checkpoints", "/training/clusters/no-es-uuid/members"]) await pedir("GET", r, M);
    await pedir("POST", "/units/no-es-uuid/actions/deactivate", M);
    await pedir("POST", "/training/gaps/no-es-uuid/actions/share", M);
    await pedir("DELETE", "/admin/memberships/invitations/no-es-uuid", M);
    await pedir("PATCH", "/admin/organizations/no-es-uuid", S.admin, { website: "x" });
    await pedir("POST", "/admin/incidents/no-es-uuid/actions/set-status", S.regional, { status: "contenido" });
    // C2: fechas de convenio
    const conv = await pedir("POST", "/agreements", M, { title: "Convenio B071", validFrom: "2026-12-01", validUntil: "2027-12-01", signedOn: "2026-11-15" });
    // C3
    if (conv.json?.id) { await pedir("POST", `/agreements/${conv.json.id}/projects`, M, {}); await pedir("POST", `/agreements/${conv.json.id}/actions/activate`, M, {}); }
    // H-71-04: unidades
    const u = await pedir("POST", "/units", M, { name: `Unidad B071 ${Date.now()}` });
    if (u.json?.id) await pedir("POST", `/units/${u.json.id}/actions/deactivate`, M);
    // C5
    await pedir("POST", "/training/gaps", M, { title: "Brecha B071", scopeType: "sector", scopeLabel: "agro", priority: "urgente" });
    await pedir("POST", "/training/offers", M, { title: "Oferta B071", visibility: "planeta" });
    const of = await pedir("POST", "/training/offers", M, { title: "Oferta B071 ok", startsOn: "2026-10-01" });
    // proyecto con hito de fecha
    const pr = await pedir("POST", "/projects", M, { title: "Proyecto B071" });
    if (pr.json?.id) { await pedir("POST", `/projects/${pr.json.id}/milestones`, M, { title: "Hito", plannedOn: "no-fecha" }); await pedir("POST", `/projects/${pr.json.id}/milestones`, M, { title: "Hito", plannedOn: "2026-12-01" }); await pedir("GET", `/projects/${pr.json.id}/members`, M); }
    // C6: taxonomía con padre inexistente
    const tax = await pedir("GET", "/capability-taxonomy", M);
    const nodo = tax.json?.[0]?.id;
    if (nodo) await pedir("PATCH", `/capability-taxonomy/${nodo}/parent`, S.admin, { parentId: "11111111-1111-4111-8111-111111111111" });
    // C4: prácticas, doble asignación
    const persona = (await migr.query("SELECT person_id FROM vt_identity WHERE id = $1", [MARIA_VT_IDENTITY])).rows[0]?.person_id;
    const op = await pedir("POST", "/internships/opportunities", M, { kind: "practica", title: "Práctica B071", startsOn: "2026-10-01" });
    if (op.json?.id) {
      await pedir("POST", `/internships/opportunities/${op.json.id}/actions/publish`, M, { applicationsCloseOn: "2030-01-01" });
      const ap = await pedir("POST", `/internships/opportunities/${op.json.id}/applications`, M, { applicantPersonId: persona, motivation: "b071" });
      const apId = ap.json?.[0]?.id;
      if (apId) {
        await pedir("POST", `/internships/applications/${apId}/actions/select`, M);
        await pedir("POST", `/internships/applications/${apId}/assignment`, M, { startsOn: "2026-10-01" });
        await pedir("POST", `/internships/applications/${apId}/assignment`, M, { startsOn: "2026-10-01" });
      }
    }
    // valores medidos
    log.push(`C2 convenio validFrom=${JSON.stringify(conv.json?.validFrom)} validUntil=${JSON.stringify(conv.json?.validUntil)} signedOn=${JSON.stringify(conv.json?.signedOn)}`);
    const met = await pedir("GET", "/admin/metrics", S.admin);
    log.push(`H8 metrics=${JSON.stringify(met.json)}`);
    const oa = await pedir("GET", "/admin/organizations/audit", S.admin);
    log.push(`H8 orgs/audit meta=${JSON.stringify(oa.json?.meta)} primera=${JSON.stringify(oa.json?.data?.[0])}`);
    const ma = await pedir("GET", "/admin/memberships/audit", S.admin);
    log.push(`H8 memberships/audit meta=${JSON.stringify(ma.json?.meta)}`);
    // listados con filas, para validar formas de ítems
    for (const r of ["/projects", "/agreements", "/training/offers", "/internships/opportunities", "/internships/assignments", "/units", "/agreements/expiring?days=400"]) await pedir("GET", r, M);
    if (pr.json?.id) await pedir("GET", `/projects/${pr.json.id}/milestones`, M);
    if (of.json?.id) { await pedir("POST", `/training/offers/${of.json.id}/enrollments`, M, { personLabel: "Persona B071" }); await pedir("GET", `/training/offers/${of.json.id}/enrollments`, M); }
    // C6 con nodo creado
    const ex = await pedir("GET", "/audit/exports", M); log.push(`EXP ${JSON.stringify(ex.json?.[0])}`);
    const inc = await pedir("POST", "/admin/incidents", M, { severity: "baja", title: "medicion b071", scope: "medicion b071", impact: "medicion b071", actions: "medicion b071" }); if (inc.json?.id) await pedir("POST", `/admin/incidents/${inc.json.id}/actions/set-status`, M, { status: "cerrado", closureNote: "cierre de medicion b071 largo" });
    const n1 = await pedir("POST", "/capability-taxonomy", M, { code: `b071-${Date.now()}`, label: "B071" });
    if (n1.json?.id) await pedir("PATCH", `/capability-taxonomy/${n1.json.id}/parent`, M, { parentId: "11111111-1111-4111-8111-111111111111" });
    const km = await pedir("POST", "/knowledge/assets", M, { title: "Activo B071", sourceType: "project", sourceId: pr.json?.id });
    log.push(`K publishedBy=${JSON.stringify(km.json?.publishedBy)}`);
    await pedir("GET", "/knowledge/assets", M);
    await pedir("GET", "/meetings", M);
    const reu = await pedir("POST", "/meetings", M, { title: "Reunión B071", heldAt: "2026-09-01T10:00:00Z" });
    if (reu.json?.id) { await pedir("POST", `/meetings/${reu.json.id}/agreements`, M, { description: "Acuerdo de prueba B071", dueOn: "2026-10-10" }); await pedir("GET", `/meetings/${reu.json.id}/agreements`, M); await pedir("POST", `/meetings/${reu.json.id}/minutes`, M, { content: "Acta de prueba B071" }); await pedir("GET", "/work-queue", M); }
    const cap = await pedir("POST", "/capabilities", M, { subjectType: "organizacion", title: "Capacidad B071" });
    if (cap.json?.id) await pedir("PATCH", `/capabilities/${cap.json.id}/visibility`, M, { visibility: "regional" });
    const ch = await pedir("POST", "/challenges", M, { title: "Desafío B071", objective: "Objetivo de prueba", scope: "Alcance de prueba" });
    if (ch.json?.id) { await pedir("POST", `/challenges/${ch.json.id}/actions/submit`, M); await pedir("POST", `/challenges/${ch.json.id}/actions/review`, M, { outcome: "admisible" }); await pedir("PATCH", `/challenges/${ch.json.id}/priority`, M, { priority: "alta" }); await pedir("GET", `/audit/challenge/${ch.json.id}/times`, M);
      if (cap.json?.id) { const c = await pedir("POST", `/challenges/${ch.json.id}/candidates`, M, { capabilityId: cap.json.id, origin: "manual", rationale: "Fundamento de prueba B071 largo", score: 0.5 }); log.push(`score=${JSON.stringify(c.json?.score)}`); await pedir("GET", `/challenges/${ch.json.id}/candidates`, M); await pedir("GET", `/challenges/${ch.json.id}/compatible-capabilities`, M); } }
    await pedir("GET", "/indicators/definitions", M);
    // indicadores comparación sin umbral
    const defs = await pedir("GET", "/indicators/definitions", M);
    if (defs.json?.[0]?.code) { await pedir("GET", `/indicators/definitions/${defs.json[0].code}/comparison?from=2026-01-01&to=2026-12-31`, M); await pedir("GET", `/indicators/definitions/${defs.json[0].code}/aggregate`, M); await pedir("POST", `/indicators/definitions/${defs.json[0].code}/actions/sign`, S.admin); }
    expect(true).toBe(true);
  }, 120000);
});
