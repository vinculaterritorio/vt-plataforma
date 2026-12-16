/**
 * Oferta universitaria — M07 Oleada B, fase B1.
 * Carreras (`academic_program`) y cupos (`internship_supply`).
 * DDL: 0129, 0130. D16, D17, D25.
 */
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes, MIN_NOMBRE_CARRERA } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";
import { ES_UUID } from "../../common/uuid";
import { traducirRestricciones } from "../../common/errores-pg";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

const validacion = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensaje);
};

const prohibido = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.AUTH_FORBIDDEN, mensaje);
};

const noEncontrado = (que: string): never => {
  throw new DomainError(
    ErrorCodes.NOT_FOUND,
    `${que} no existe o no está disponible.`,
  );
};

const NIVELES = ["tecnico", "profesional", "postgrado"] as const;
const TIPOS_CUPO = ["practica", "tesis", "memoria", "pasantia"] as const;
const PERIODO_RE = /^[0-9]{4}(-[12])?$/;

/** D25: sólo una universidad administra la oferta. */
export const exigirUniversidad = (ctx: RequestContext): void => {
  if (ctx.organizationKind !== "universidad") {
    prohibido(
      "Sólo una universidad administra carreras y cupos de prácticas. " +
        "Cambia al contexto de tu universidad o pide a quien la gestiona.",
    );
  }
};

export type CarreraInput = {
  name?: string;
  level?: string;
  campus?: string;
  unitId?: string;
  taxonomyId?: string;
};

export const listarCarreras = async (
  tx: Tx,
  ctx: RequestContext,
  filtro: { organizationId?: string; taxonomyId?: string } = {},
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const params: unknown[] = [];
    const where: string[] = [];
    if (filtro.organizationId) {
      if (!ES_UUID.test(filtro.organizationId)) validacion("La organización del filtro no es válida.");
      params.push(filtro.organizationId);
      where.push(`p.organization_id = $${params.length}`);
    }
    if (filtro.taxonomyId) {
      if (!ES_UUID.test(filtro.taxonomyId)) validacion("El área disciplinar del filtro no es válida.");
      params.push(filtro.taxonomyId);
      where.push(`p.taxonomy_id = $${params.length}`);
    }
    const sql = `SELECT p.*, o.legal_name AS organization_name
                   FROM academic_program p
                   JOIN organization o ON o.id = p.organization_id
                  ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
                  ORDER BY p.name`;
    return rows(await t.query(sql, params));
  });

export const crearCarrera = async (
  tx: Tx,
  ctx: RequestContext,
  input: CarreraInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirUniversidad(ctx);
    const name = String(input.name ?? "").trim();
    if (name.length < MIN_NOMBRE_CARRERA) {
      validacion(
        `El nombre de la carrera necesita al menos ${MIN_NOMBRE_CARRERA} caracteres.`,
      );
    }
    if (!(NIVELES as readonly string[]).includes(String(input.level))) {
      validacion(`Nivel inválido. Válidos: ${NIVELES.join(", ")}.`);
    }
    const fila = await traducirRestricciones(
      async () =>
        rows(
          await t.query(
            `INSERT INTO academic_program
               (organization_id, unit_id, name, level, campus, taxonomy_id, created_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             RETURNING *`,
            [
              ctx.organizationId,
              input.unitId || null,
              name,
              input.level,
              input.campus?.trim() || null,
              input.taxonomyId || null,
              ctx.identityId,
            ],
          ),
        )[0]!,
      {
        m07_solo_universidad: {
          mensaje: "Sólo una universidad declara carreras. Cambia al contexto adecuado.",
        },
        academic_program_unidad_propia: {
          mensaje: "La unidad tiene que ser de tu propia universidad.",
        },
      },
    );
    await registrarEvento(t, ctx, {
      eventType: "AcademicProgramCreated",
      subjectType: "organization",
      subjectId: String(ctx.organizationId),
    });
    return fila;
  });

export const editarCarrera = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: CarreraInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirUniversidad(ctx);
    const actual = rows(
      await t.query(`SELECT * FROM academic_program WHERE id = $1`, [id]),
    )[0];
    if (!actual || String(actual.organization_id) !== ctx.organizationId) {
      return noEncontrado("Esa carrera");
    }
    const name = input.name !== undefined ? String(input.name).trim() : String(actual.name);
    if (name.length < MIN_NOMBRE_CARRERA) {
      validacion(
        `El nombre de la carrera necesita al menos ${MIN_NOMBRE_CARRERA} caracteres.`,
      );
    }
    const level = input.level ?? String(actual.level);
    if (!(NIVELES as readonly string[]).includes(level)) {
      validacion(`Nivel inválido. Válidos: ${NIVELES.join(", ")}.`);
    }
    const fila = rows(
      await t.query(
        `UPDATE academic_program
            SET name = $2, level = $3, campus = $4, unit_id = $5, taxonomy_id = $6, updated_at = now()
          WHERE id = $1
          RETURNING *`,
        [
          id,
          name,
          level,
          input.campus !== undefined ? input.campus.trim() || null : actual.campus,
          input.unitId !== undefined ? input.unitId || null : actual.unit_id,
          input.taxonomyId !== undefined ? input.taxonomyId || null : actual.taxonomy_id,
        ],
      ),
    )[0];
    return fila!;
  });

export const archivarCarrera = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirUniversidad(ctx);
    const fila = rows(
      await t.query(
        `UPDATE academic_program SET status = 'archivada', updated_at = now()
          WHERE id = $1 AND organization_id = $2
          RETURNING *`,
        [id, ctx.organizationId],
      ),
    )[0];
    if (!fila) return noEncontrado("Esa carrera");
    return fila;
  });

export type CupoInput = {
  programId?: string;
  period?: string;
  kinds?: string[];
  studentsMin?: number;
  studentsMax?: number;
  durationWeeks?: number;
  hoursRequired?: number;
  startsFrom?: string;
  conditions?: string;
  visibility?: string;
};

export const listarCupos = async (
  tx: Tx,
  ctx: RequestContext,
  filtro: { period?: string; programId?: string; kind?: string } = {},
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const params: unknown[] = [];
    const where: string[] = [];
    if (filtro.period) {
      params.push(filtro.period);
      where.push(`s.period = $${params.length}`);
    }
    if (filtro.programId) {
      if (!ES_UUID.test(filtro.programId)) validacion("La carrera del filtro no es válida.");
      params.push(filtro.programId);
      where.push(`s.program_id = $${params.length}`);
    }
    if (filtro.kind) {
      params.push(filtro.kind);
      where.push(`$${params.length} = ANY (s.kinds)`);
    }
    // Fuera de la universidad propia la RLS ya oculta borradores/privadas.
    // Proyectamos siempre el rango (min/max), nunca un «exacto».
    const sql = `SELECT s.id, s.program_id, s.organization_id, s.period, s.kinds,
                        s.students_min, s.students_max, s.duration_weeks, s.hours_required,
                        s.starts_from, s.conditions, s.visibility, s.status,
                        s.published_at, p.name AS program_name
                   FROM internship_supply s
                   JOIN academic_program p ON p.id = s.program_id
                  ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
                  ORDER BY s.period DESC, p.name`;
    return rows(await t.query(sql, params));
  });

export const crearCupo = async (
  tx: Tx,
  ctx: RequestContext,
  input: CupoInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirUniversidad(ctx);
    if (!input.programId || !ES_UUID.test(input.programId)) {
      validacion("Hace falta una carrera de tu universidad.");
    }
    const period = String(input.period ?? "").trim();
    if (!PERIODO_RE.test(period)) {
      validacion("El período debe ser un año (2027) o un semestre (2027-1, 2027-2).");
    }
    const kinds = input.kinds ?? [];
    if (
      kinds.length === 0 ||
      kinds.some((k) => !(TIPOS_CUPO as readonly string[]).includes(k))
    ) {
      validacion(`Indica al menos un tipo válido: ${TIPOS_CUPO.join(", ")}.`);
    }
    const min = Number(input.studentsMin);
    const max = Number(input.studentsMax);
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min) {
      validacion("Los cupos van en un rango: mínimo ≥ 1 y máximo ≥ mínimo.");
    }
    const visibility = input.visibility ?? "ecosistema";
    if (!["ecosistema", "privada"].includes(visibility)) {
      validacion("La visibilidad es ecosistema o privada.");
    }
    const fila = await traducirRestricciones(
      async () =>
        rows(
          await t.query(
            `INSERT INTO internship_supply
               (program_id, organization_id, period, kinds, students_min, students_max,
                duration_weeks, hours_required, starts_from, conditions, visibility, created_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
             RETURNING *`,
            [
              input.programId,
              ctx.organizationId,
              period,
              kinds,
              min,
              max,
              input.durationWeeks ?? null,
              input.hoursRequired ?? null,
              input.startsFrom ?? null,
              input.conditions ?? null,
              visibility,
              ctx.identityId,
            ],
          ),
        )[0]!,
      {
        m07_solo_universidad: { mensaje: "Sólo una universidad declara cupos." },
        internship_supply_de_su_carrera: {
          mensaje: "Esa carrera no es de tu universidad o no existe.",
        },
        internship_supply_unica: {
          mensaje: "Ya hay un cupo para esa carrera y período.",
        },
      },
    );
    await registrarEvento(t, ctx, {
      eventType: "InternshipSupplyCreated",
      subjectType: "organization",
      subjectId: String(ctx.organizationId),
    });
    return fila;
  });

export const editarCupo = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: CupoInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirUniversidad(ctx);
    const actual = rows(
      await t.query(`SELECT * FROM internship_supply WHERE id = $1`, [id]),
    )[0];
    if (!actual || String(actual.organization_id) !== ctx.organizationId) {
      return noEncontrado("Ese cupo");
    }
    if (String(actual.status) !== "borrador") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Un cupo publicado o cerrado no se edita así: ciérralo o publica otro período.",
      );
    }
    const min = input.studentsMin ?? Number(actual.students_min);
    const max = input.studentsMax ?? Number(actual.students_max);
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min) {
      validacion("Los cupos van en un rango: mínimo ≥ 1 y máximo ≥ mínimo.");
    }
    const fila = rows(
      await t.query(
        `UPDATE internship_supply
            SET students_min = $2, students_max = $3,
                duration_weeks = $4, hours_required = $5,
                starts_from = $6, conditions = $7, visibility = $8,
                kinds = $9, updated_at = now()
          WHERE id = $1
          RETURNING *`,
        [
          id,
          min,
          max,
          input.durationWeeks !== undefined ? input.durationWeeks : actual.duration_weeks,
          input.hoursRequired !== undefined ? input.hoursRequired : actual.hours_required,
          input.startsFrom !== undefined ? input.startsFrom : actual.starts_from,
          input.conditions !== undefined ? input.conditions : actual.conditions,
          input.visibility ?? actual.visibility,
          input.kinds ?? actual.kinds,
        ],
      ),
    )[0];
    return fila!;
  });

export const publicarCupo = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirUniversidad(ctx);
    const actual = rows(
      await t.query(
        `SELECT * FROM internship_supply WHERE id = $1 AND organization_id = $2`,
        [id, ctx.organizationId],
      ),
    )[0];
    if (!actual) return noEncontrado("Ese cupo");
    if (String(actual.status) !== "borrador") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Ese cupo no está en borrador.",
      );
    }
    const fila = rows(
      await t.query(
        `UPDATE internship_supply
            SET status = 'publicada', published_by = $2, published_at = now(), updated_at = now()
          WHERE id = $1 AND organization_id = $3 AND status = 'borrador'
          RETURNING *`,
        [id, ctx.identityId, ctx.organizationId],
      ),
    )[0];
    if (!fila) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Ese cupo no está en borrador.",
      );
    }
    return fila;
  });

export const cerrarCupo = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirUniversidad(ctx);
    const actual = rows(
      await t.query(
        `SELECT * FROM internship_supply WHERE id = $1 AND organization_id = $2`,
        [id, ctx.organizationId],
      ),
    )[0];
    if (!actual) return noEncontrado("Ese cupo");
    if (String(actual.status) !== "publicada") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Sólo se cierra un cupo publicado de tu universidad.",
      );
    }
    const fila = rows(
      await t.query(
        `UPDATE internship_supply
            SET status = 'cerrada', updated_at = now()
          WHERE id = $1 AND organization_id = $2 AND status = 'publicada'
          RETURNING *`,
        [id, ctx.organizationId],
      ),
    )[0];
    if (!fila) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Sólo se cierra un cupo publicado de tu universidad.",
      );
    }
    return fila;
  });

/** Dirigir oportunidad a carreras (lista completa). 409 si publicada. */
export const reemplazarCarrerasDeOportunidad = async (
  tx: Tx,
  ctx: RequestContext,
  opportunityId: string,
  programIds: string[],
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const opp = rows(
      await t.query(`SELECT * FROM internship_opportunity WHERE id = $1`, [opportunityId]),
    )[0];
    if (!opp || String(opp.organization_id) !== ctx.organizationId) {
      return noEncontrado("Esa oportunidad");
    }
    if (String(opp.status) === "publicada") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Las carreras de una oportunidad publicada no se cambian. Crea otra oportunidad o retírala del listado.",
      );
    }
    for (const pid of programIds) {
      if (!ES_UUID.test(pid)) validacion("Hay un identificador de carrera que no es válido.");
    }
    await t.query(
      `DELETE FROM internship_opportunity_program WHERE opportunity_id = $1 AND organization_id = $2`,
      [opportunityId, ctx.organizationId],
    );
    for (const pid of programIds) {
      await t.query(
        `INSERT INTO internship_opportunity_program (opportunity_id, organization_id, program_id, added_by)
         VALUES ($1, $2, $3, $4)`,
        [opportunityId, ctx.organizationId, pid, ctx.identityId],
      );
    }
    return rows(
      await t.query(
        `SELECT * FROM internship_opportunity_program WHERE opportunity_id = $1`,
        [opportunityId],
      ),
    );
  });

export const reemplazarAreasDeOportunidad = async (
  tx: Tx,
  ctx: RequestContext,
  opportunityId: string,
  taxonomyIds: string[],
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const opp = rows(
      await t.query(`SELECT * FROM internship_opportunity WHERE id = $1`, [opportunityId]),
    )[0];
    if (!opp || String(opp.organization_id) !== ctx.organizationId) {
      return noEncontrado("Esa oportunidad");
    }
    if (String(opp.status) === "publicada") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Las áreas de una oportunidad publicada no se cambian.",
      );
    }
    for (const tid of taxonomyIds) {
      if (!ES_UUID.test(tid)) validacion("Hay un área disciplinar que no es válida.");
    }
    await t.query(
      `DELETE FROM internship_opportunity_area WHERE opportunity_id = $1 AND organization_id = $2`,
      [opportunityId, ctx.organizationId],
    );
    for (const tid of taxonomyIds) {
      await t.query(
        `INSERT INTO internship_opportunity_area (opportunity_id, organization_id, taxonomy_id, added_by)
         VALUES ($1, $2, $3, $4)`,
        [opportunityId, ctx.organizationId, tid, ctx.identityId],
      );
    }
    return rows(
      await t.query(
        `SELECT * FROM internship_opportunity_area WHERE opportunity_id = $1`,
        [opportunityId],
      ),
    );
  });

export const listarCarrerasDeOportunidad = async (
  tx: Tx,
  ctx: RequestContext,
  opportunityId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT op.program_id, p.name, p.organization_id AS program_organization_id
           FROM internship_opportunity_program op
           JOIN academic_program p ON p.id = op.program_id
          WHERE op.opportunity_id = $1`,
        [opportunityId],
      ),
    ),
  );
