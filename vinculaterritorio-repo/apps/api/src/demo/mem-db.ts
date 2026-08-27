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

/**
 * Fixtures: las personas y organizaciones del PROTOTIPO C1 congelado
 * (definicion/03_Ejecucion/C1_Diseno/C1_Prototipo_VS-01/prototipo.html — CONTEXTOS/NOMBRES),
 * incluida la membresía REVOCADA para demostrar VT-IAM-RF-010 en vivo.
 * Datos del corpus, no inventados (VT-SEC-SDLC-001: sintéticos en pruebas).
 */
export function seed(): MemStore {
  const s: MemStore = { organization: [], person: [], vt_identity: [], membership: [], need: [], challenge: [], audit_event: [] };
  const org = (legal_name: string, kind: string, eco: string | null) => {
    const o = { id: randomUUID(), legal_name, kind, eco, created_at: now() };
    s.organization.push(o); return o;
  };
  const person = (full_name: string) => {
    const p = { id: randomUUID(), full_name, created_at: now() };
    const i = { id: randomUUID(), person_id: p.id, created_at: now() };
    s.person.push(p); s.vt_identity.push(i); return i;
  };
  const member = (idn: Row, o: Row, role: string, status: "active" | "revoked" = "active") => {
    const m = { id: randomUUID(), vt_identity_id: idn.id, organization_id: o.id, role, status, valid_from: now(), valid_until: null };
    s.membership.push(m); return m;
  };

  const unach = org("Universidad Adventista de Chile", "universidad", "Ñuble");
  const stn   = org("Secretaría Técnica Ñuble", "operador", "Ñuble");
  const andes = org("Consultora Andes SpA", "empresa", null);
  const agro  = org("Agrícola Las Vegas Ltda.", "empresa", "Ñuble");
  const ubb   = org("Universidad del Biobío", "universidad", "Biobío");

  const maria   = person("María Fuentes");   // caso crítico multi-membresía (Paquete §III.3)
  const rodrigo = person("Rodrigo Pérez");
  const carla   = person("Carla Muñoz");

  member(maria, unach, "gestor_institucional");
  member(maria, stn, "gestor_regional");
  member(maria, andes, "gestor_institucional", "revoked"); // aparece deshabilitada; activarla → 403
  member(rodrigo, agro, "representante_empresarial");
  member(carla, ubb, "gestor_institucional");

  // Necesidad de ejemplo del propio prototipo (placeholder de WF-05) para María/UnACh.
  s.need.push({ id: randomUUID(), organization_id: unach.id, created_by: maria.id, title: "Pérdidas post-cosecha en productores de frambuesa", description: "Los productores pierden fruta porque no alcanzan a enfriarla ni a llevarla a tiempo al centro de acopio.", original_text: "Los productores pierden fruta porque no alcanzan a enfriarla ni a llevarla a tiempo al centro de acopio.", territory: "San Carlos", status: "draft", visibility: "private", created_at: now(), updated_at: now() });
  // Necesidad de OTRA organización (Agrícola) — objetivo del test cross-tenant "aunque conozca su ID".
  s.need.push({ id: randomUUID(), organization_id: agro.id, created_by: rodrigo.id, title: "Trazabilidad de origen en miel", description: "Sólo Agrícola Las Vegas debe verla", original_text: "Sólo Agrícola Las Vegas debe verla", territory: "Quillón", status: "draft", visibility: "private", created_at: now(), updated_at: now() });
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
