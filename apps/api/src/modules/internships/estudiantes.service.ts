/**
 * Inscripción de estudiantes — M07 Oleada B, fase B2 (D14 A, D19).
 */
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes, MIN_NOMBRE_ESTUDIANTE } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";
import { ES_UUID } from "../../common/uuid";
import { traducirRestricciones } from "../../common/errores-pg";
import { exigirUniversidad } from "./oferta.service";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

const validacion = (m: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, m);
};
const noEncontrado = (q: string): never => {
  throw new DomainError(ErrorCodes.NOT_FOUND, `${q} no existe o no está disponible.`);
};

const PERIODO_RE = /^[0-9]{4}(-[12])?$/;

/** Busca persona por nombre normalizado sólo entre inscripciones de la univ. */
const buscarPersonaPropia = async (
  t: Tx,
  organizationId: string,
  nombre: string,
): Promise<string | null> => {
  const fila = rows(
    await t.query(
      `SELECT e.person_id
         FROM student_enrollment e
         JOIN person p ON p.id = e.person_id
        WHERE e.organization_id = $1
          AND lower(btrim(p.full_name)) = lower(btrim($2))
        LIMIT 1`,
      [organizationId, nombre],
    ),
  )[0];
  return fila ? String(fila.person_id) : null;
};

export const listarEstudiantes = async (
  tx: Tx,
  ctx: RequestContext,
  filtro: {
    programId?: string;
    period?: string;
    status?: string;
    cohortYear?: string | number;
    programYear?: string | number;
  } = {},
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirUniversidad(ctx);
    const params: unknown[] = [];
    const where: string[] = [];
    if (filtro.programId) {
      if (!ES_UUID.test(filtro.programId)) validacion("La carrera del filtro no es válida.");
      params.push(filtro.programId);
      where.push(`e.program_id = $${params.length}`);
    }
    if (filtro.period) {
      params.push(filtro.period);
      where.push(`e.period = $${params.length}`);
    }
    if (filtro.status) {
      params.push(filtro.status);
      where.push(`e.status = $${params.length}`);
    }
    if (filtro.cohortYear != null && String(filtro.cohortYear).trim() !== "") {
      const cy = Number(filtro.cohortYear);
      if (!Number.isInteger(cy)) validacion("El filtro de cohorte no es válido.");
      params.push(cy);
      where.push(`e.cohort_year = $${params.length}`);
    }
    if (filtro.programYear != null && String(filtro.programYear).trim() !== "") {
      const py = Number(filtro.programYear);
      if (!Number.isInteger(py)) validacion("El filtro de año de carrera no es válido.");
      params.push(py);
      where.push(`e.program_year = $${params.length}`);
    }
    return rows(
      await t.query(
        `SELECT e.*, p.full_name, ap.name AS program_name
           FROM student_enrollment e
           JOIN person p ON p.id = e.person_id
           JOIN academic_program ap ON ap.id = e.program_id
          ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
          ORDER BY p.full_name, e.period`,
        params,
      ),
    );
  });

export type AltaEstudianteInput = {
  fullName?: string;
  programId?: string;
  period?: string;
  /** D19: el alta registra el consentimiento en el mismo acto. */
  consentConfirmed?: boolean;
  /** Trayectoria académica (gestor univ.). */
  cohortYear?: number | null;
  programYear?: number | null;
  expectedGraduationYear?: number | null;
};

export const altaEstudiante = async (
  tx: Tx,
  ctx: RequestContext,
  input: AltaEstudianteInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirUniversidad(ctx);
    const fullName = String(input.fullName ?? "").trim();
    if (fullName.length < MIN_NOMBRE_ESTUDIANTE) {
      validacion(
        `Indica el nombre de la estudiante (al menos ${MIN_NOMBRE_ESTUDIANTE} caracteres).`,
      );
    }
    if (!input.programId || !ES_UUID.test(input.programId)) {
      validacion("Hace falta una carrera de tu universidad.");
    }
    const period = String(input.period ?? "").trim();
    if (!PERIODO_RE.test(period)) {
      validacion("El período debe ser un año (2027) o un semestre (2027-1, 2027-2).");
    }
    if (input.consentConfirmed !== true) {
      validacion(
        "Hay que confirmar el consentimiento de la estudiante para inscribirla como disponible.",
      );
    }

    let personId = await buscarPersonaPropia(t, String(ctx.organizationId), fullName);
    if (!personId) {
      const creada = rows(
        await t.query(`INSERT INTO person (full_name) VALUES ($1) RETURNING id`, [fullName]),
      )[0];
      personId = String(creada!.id);
    }

    const numOpc = (
      v: number | null | undefined,
      min: number,
      max: number,
      etiqueta: string,
    ): number | null => {
      if (v === undefined || v === null || String(v).trim() === "") return null;
      const n = Number(v);
      if (!Number.isInteger(n) || n < min || n > max) {
        validacion(`${etiqueta} no es válido.`);
      }
      return n;
    };
    const cohortYear = numOpc(input.cohortYear, 1990, 2100, "El año de cohorte");
    const programYear = numOpc(input.programYear, 1, 15, "El año de carrera");
    const expectedGraduationYear = numOpc(
      input.expectedGraduationYear,
      1990,
      2100,
      "El año de titulación",
    );

    const fila = await traducirRestricciones(
      async () =>
        rows(
          await t.query(
            `INSERT INTO student_enrollment
               (organization_id, person_id, program_id, period, status,
                consent_recorded_by, consent_recorded_at, created_by,
                cohort_year, program_year, expected_graduation_year)
             VALUES ($1, $2, $3, $4, 'disponible', $5, now(), $6, $7, $8, $9)
             RETURNING *`,
            [
              ctx.organizationId,
              personId,
              input.programId,
              period,
              ctx.identityId,
              ctx.identityId,
              cohortYear,
              programYear,
              expectedGraduationYear,
            ],
          ),
        )[0]!,
      {
        m07_solo_universidad: {
          mensaje: "Sólo una universidad inscribe estudiantes.",
        },
        student_enrollment_de_su_carrera: {
          mensaje: "Esa carrera no es de tu universidad.",
        },
        student_enrollment_unica: {
          mensaje: "Esa persona ya está inscrita en esa carrera y período.",
        },
        student_enrollment_sin_menores: {
          mensaje: "En esta oleada no se admiten menores de edad.",
        },
      },
    );

    await registrarEvento(t, ctx, {
      eventType: "StudentEnrollmentCreated",
      subjectType: "organization",
      subjectId: String(ctx.organizationId),
    });
    return {
      ...fila,
      full_name: fullName,
    };
  });
export const registrarConsentimiento = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirUniversidad(ctx);
    const actualizado = rows(
      await t.query(
        `UPDATE student_enrollment
            SET status = 'disponible',
                consent_recorded_by = $2,
                consent_recorded_at = now(),
                withdrawn_at = NULL,
                updated_at = now()
          WHERE id = $1 AND organization_id = $3
          RETURNING id`,
        [id, ctx.identityId, ctx.organizationId],
      ),
    )[0];
    if (!actualizado) return noEncontrado("Esa inscripción");
    const fila = rows(
      await t.query(
        `SELECT e.*, p.full_name
           FROM student_enrollment e
           JOIN person p ON p.id = e.person_id
          WHERE e.id = $1`,
        [id],
      ),
    )[0];
    if (!fila) return noEncontrado("Esa inscripción");
    return fila;
  });

export const retirarEstudiante = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirUniversidad(ctx);
    const fila = rows(
      await t.query(
        `UPDATE student_enrollment
            SET status = 'retirada', withdrawn_at = now(), updated_at = now()
          WHERE id = $1 AND organization_id = $2 AND status <> 'retirada'
          RETURNING *`,
        [id, ctx.organizationId],
      ),
    )[0];
    if (!fila) return noEncontrado("Esa inscripción");
    return fila;
  });

/** Resuelve enrollmentId bajo RLS de la universidad → person_id. */
export const personaDeInscripcion = async (
  t: Tx,
  enrollmentId: string,
): Promise<{ personId: string; organizationId: string; status: string } | null> => {
  if (!ES_UUID.test(enrollmentId)) return null;
  const fila = rows(
    await t.query(
      `SELECT person_id, organization_id, status, consent_recorded_at
         FROM student_enrollment WHERE id = $1`,
      [enrollmentId],
    ),
  )[0];
  if (!fila) return null;
  return {
    personId: String(fila.person_id),
    organizationId: String(fila.organization_id),
    status: String(fila.status),
  };
};
