/**
 * ARNÉS DE DEMO LOCAL — NO ES PRODUCCIÓN.
 * Tx en memoria que interpreta exactamente las sentencias SQL de los servicios
 * de dominio y emula el comportamiento de RLS (ADR-042): el contexto de tenant
 * se fija con set_config y, sin contexto, ninguna fila pasa (fallo seguro).
 * En producción esto lo hace PostgreSQL con las políticas de 0003_roles_rls.sql;
 * aquí sirve para ver los servicios REALES funcionando sin base de datos local.
 */
import { randomUUID } from "node:crypto";
import type { Tx } from "@vt/auth";

type Row = Record<string, unknown>;

export interface MemStore {
  organization: Row[];
  person: Row[];
  vt_identity: Row[];
  membership: Row[];
  need: Row[];
  challenge: Row[];
  audit_event: Row[];
}

const now = () => new Date().toISOString();

/** Fixtures del seed real (db/tests/seed-test-tenants.sql) — Org A / Org B. */
export function seed(): MemStore {
  const s: MemStore = { organization: [], person: [], vt_identity: [], membership: [], need: [], challenge: [], audit_event: [] };
  const mk = (name: string, kind: string, person: string) => {
    const org = { id: randomUUID(), legal_name: name, kind, created_at: now() };
    const per = { id: randomUUID(), full_name: person, created_at: now() };
    const idn = { id: randomUUID(), person_id: per.id, created_at: now() };
    const mem = { id: randomUUID(), vt_identity_id: idn.id, organization_id: org.id, role: "gestor_institucional", status: "active", valid_from: now(), valid_until: null };
    s.organization.push(org); s.person.push(per); s.vt_identity.push(idn); s.membership.push(mem);
    return { org, idn, mem, per };
  };
  const a = mk("Org A", "universidad", "Persona A");
  const b = mk("Org B", "empresa", "Persona B");
  s.need.push({ id: randomUUID(), organization_id: a.org.id, created_by: a.idn.id, title: "Necesidad privada de A", description: "Sólo A debe verla", original_text: "Sólo A debe verla", territory: null, status: "draft", visibility: "private", created_at: now(), updated_at: now() });
  const nb = { id: randomUUID(), organization_id: b.org.id, created_by: b.idn.id, title: "Necesidad privada de B", description: "Sólo B debe verla", original_text: "Sólo B debe verla", territory: null, status: "draft", visibility: "private", created_at: now(), updated_at: now() };
  s.need.push(nb);
  s.challenge.push({ id: randomUUID(), organization_id: b.org.id, need_id: nb.id, created_by: b.idn.id, title: "Desafío privado de B", objective: null, scope: null, status: "draft", visibility: "private", created_at: now(), updated_at: now() });
  return s;
}

/** Tx de una "transacción": comparte el store, aísla el contexto (como tx-local). */
export function makeTx(store: MemStore): Tx & { org: () => string | null } {
  let org: string | null = null; // sin set_config ⇒ ninguna fila (fallo seguro, ADR-042)
  const visible = (rows: Row[]) => rows.filter((r) => org !== null && r.organization_id === org);
  const clone = (r: Row) => ({ ...r });

  const query = (sql: string, params: unknown[] = []): Promise<unknown> => {
    // contexto de tenant
    if (sql.includes("set_config('vt.organization_id'")) { org = String(params[0]); return Promise.resolve([]); }

    // ── need ──
    if (sql.includes("INSERT INTO need")) {
      const [organization_id, created_by, title, description, original_text, territory] = params as string[];
      if (organization_id !== org) throw new Error("WITH CHECK: fila atribuida a otra organización"); // política 0003:44
      const row = { id: randomUUID(), organization_id, created_by, title, description, original_text, territory, status: "draft", visibility: "private", created_at: now(), updated_at: now() };
      store.need.push(row); return Promise.resolve([clone(row)]);
    }
    if (sql.includes("SELECT * FROM need WHERE id")) {
      return Promise.resolve(visible(store.need).filter((r) => r.id === params[0]).map(clone));
    }
    if (sql.includes("UPDATE need SET status = 'converted'")) {
      visible(store.need).filter((r) => r.id === params[0]).forEach((r) => { r.status = "converted"; r.updated_at = now(); });
      return Promise.resolve([]);
    }
    if (sql.includes("UPDATE need SET title")) {
      const [id, title, description, territory] = params as (string | null)[];
      const rows = visible(store.need).filter((r) => r.id === id);
      rows.forEach((r) => { if (title !== null) r.title = title; if (description !== null) r.description = description; if (territory !== null) r.territory = territory; r.updated_at = now(); });
      return Promise.resolve(rows.map(clone));
    }
    if (sql.includes("SELECT * FROM need ORDER BY")) {
      return Promise.resolve(visible(store.need).slice().sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at))).map(clone));
    }

    // ── challenge ──
    if (sql.includes("INSERT INTO challenge")) {
      const direct = sql.includes("NULL"); // crearDesafio directo (VT-M03-RF-003)
      const p = params as (string | null)[];
      const row = direct
        ? { id: randomUUID(), organization_id: p[0], need_id: null, created_by: p[1], title: p[2], objective: p[3], scope: p[4] }
        : { id: randomUUID(), organization_id: p[0], need_id: p[1], created_by: p[2], title: p[3], objective: p[4], scope: p[5] };
      if (row.organization_id !== org) throw new Error("WITH CHECK: fila atribuida a otra organización");
      const full = { ...row, status: "draft", visibility: "private", created_at: now(), updated_at: now() };
      store.challenge.push(full); return Promise.resolve([clone(full)]);
    }
    if (sql.includes("SELECT * FROM challenge WHERE id")) {
      return Promise.resolve(visible(store.challenge).filter((r) => r.id === params[0]).map(clone));
    }
    if (sql.includes("UPDATE challenge SET title")) {
      const [id, title, objective, scope] = params as (string | null)[];
      const rows = visible(store.challenge).filter((r) => r.id === id && r.status === "draft");
      rows.forEach((r) => { if (title !== null) r.title = title; if (objective !== null) r.objective = objective; if (scope !== null) r.scope = scope; r.updated_at = now(); });
      return Promise.resolve(rows.map(clone));
    }
    if (sql.includes("SELECT * FROM challenge ORDER BY")) {
      return Promise.resolve(visible(store.challenge).slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map(clone));
    }

    // ── audit (append-only; sin UPDATE/DELETE, como los GRANT de 0003:22-23) ──
    if (sql.includes("INSERT INTO audit_event")) {
      const [organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail, correlation_id] = params as unknown[];
      store.audit_event.push({ id: store.audit_event.length + 1, organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail, correlation_id, occurred_at: now() });
      return Promise.resolve([]);
    }

    throw new Error(`mem-db: sentencia no reconocida (agregar handler): ${sql.slice(0, 80)}`);
  };

  return { query, org: () => org };
}
