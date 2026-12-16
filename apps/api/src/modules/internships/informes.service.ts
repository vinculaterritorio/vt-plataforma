/**
 * Plantillas, rúbricas e informes — M07 Oleada B, fase B3.
 * DDL: 0133, 0134. D20 (nota univ. 1,0–7,0), D21 (vigente inmutable),
 * D22 (asistencia = attended_hours), D25 (sólo univ. administra plantillas).
 */
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { withIdentityContext, withTenantContext, type Tx } from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";
import { ES_UUID } from "../../common/uuid";
import { traducirRestricciones } from "../../common/errores-pg";
import { exigirUniversidad } from "./oferta.service";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

const validacion = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensaje);
};

const noEncontrado = (que: string): never => {
  throw new DomainError(
    ErrorCodes.NOT_FOUND,
    `${que} no existe o no está disponible.`,
  );
};

const AUDIENCIAS = ["empresa", "universidad"] as const;
const TIPOS_INFORME = ["parcial", "final"] as const;

export type PlantillaInput = {
  code?: string;
  title?: string;
  audience?: string;
  reportKind?: string;
  programId?: string | null;
  sections?: unknown;
  includesAttendance?: boolean;
  criteria?: CriterioInput[];
};

export type CriterioInput = {
  code?: string;
  label?: string;
  descriptor?: string;
  weight?: number;
  position?: number;
};

export type InformeInput = {
  templateId?: string;
  periodLabel?: string;
  content?: Record<string, unknown>;
  attendedHours?: number | null;
  finalGrade?: number | null;
  scores?: { criterionId: string; score: number; comment?: string }[];
};

const validarSecciones = (sections: unknown): unknown[] => {
  if (!Array.isArray(sections) || sections.length < 1 || sections.length > 30) {
    validacion("La plantilla necesita entre 1 y 30 secciones.");
  }
  const lista = sections as unknown[];
  for (const s of lista) {
    if (!s || typeof s !== "object") {
      validacion("Cada sección es un objeto con código y título.");
    }
    const o = s as Record<string, unknown>;
    if (!String(o.code ?? "").trim() || !String(o.title ?? "").trim()) {
      validacion("Cada sección necesita código y título.");
    }
  }
  return lista;
};

export const listarPlantillas = async (
  tx: Tx,
  ctx: RequestContext,
  filtro: { status?: string; audience?: string } = {},
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const params: unknown[] = [];
    const where: string[] = [];
    if (filtro.status) {
      params.push(filtro.status);
      where.push(`t.status = $${params.length}`);
    }
    if (filtro.audience) {
      params.push(filtro.audience);
      where.push(`t.audience = $${params.length}`);
    }
    const sql = `SELECT t.*, o.legal_name AS organization_name
                   FROM internship_report_template t
                   JOIN organization o ON o.id = t.organization_id
                  ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
                  ORDER BY t.code, t.version DESC`;
    return rows(await t.query(sql, params));
  });

export const crearPlantilla = async (
  tx: Tx,
  ctx: RequestContext,
  input: PlantillaInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirUniversidad(ctx);
    const code = String(input.code ?? "").trim();
    const title = String(input.title ?? "").trim();
    if (code.length < 2) validacion("El código de la plantilla necesita al menos 2 caracteres.");
    if (title.length < 3) validacion("El título de la plantilla necesita al menos 3 caracteres.");
    if (!(AUDIENCIAS as readonly string[]).includes(String(input.audience))) {
      validacion(`Audiencia inválida. Válidas: ${AUDIENCIAS.join(", ")}.`);
    }
    if (!(TIPOS_INFORME as readonly string[]).includes(String(input.reportKind))) {
      validacion(`Tipo de informe inválido. Válidos: ${TIPOS_INFORME.join(", ")}.`);
    }
    const sections = validarSecciones(input.sections ?? [{ code: "resumen", title: "Resumen" }]);
    const fila = await traducirRestricciones(
      async () =>
        rows(
          await t.query(
            `INSERT INTO internship_report_template
               (organization_id, program_id, code, title, audience, report_kind,
                sections, includes_attendance, created_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)
             RETURNING *`,
            [
              ctx.organizationId,
              input.programId || null,
              code,
              title,
              input.audience,
              input.reportKind,
              JSON.stringify(sections),
              input.includesAttendance !== false,
              ctx.identityId,
            ],
          ),
        )[0]!,
      {
        internship_report_template_unica: {
          mensaje: "Ya hay una plantilla con ese código y versión. Usa otro código o publica una versión nueva.",
        },
        m07_solo_universidad: {
          mensaje: "Sólo una universidad administra plantillas de informe.",
        },
        internship_report_template_sello_publicacion: {
          mensaje: "Al publicar, el sello debe ser quien publica ahora.",
        },
        internship_report_template_vigente_inmutable: {
          mensaje: "Una plantilla vigente no se edita: publica una versión nueva.",
        },
      },
    );
    if (input.criteria?.length) {
      await reemplazarCriterios(t, ctx, String(fila.id), input.criteria);
    }
    await registrarEvento(t, ctx, {
      eventType: "InternshipReportTemplateCreated",
      subjectType: "organization",
      subjectId: String(ctx.organizationId),
    });
    return fila;
  });

const reemplazarCriterios = async (
  t: Tx,
  ctx: RequestContext,
  templateId: string,
  criteria: CriterioInput[],
): Promise<void> => {
  await t.query(`DELETE FROM internship_rubric_criterion WHERE template_id = $1`, [templateId]);
  let pos = 1;
  for (const c of criteria) {
    const code = String(c.code ?? "").trim();
    const label = String(c.label ?? "").trim();
    if (code.length < 1 || label.length < 3) {
      validacion("Cada criterio necesita código y etiqueta (mín. 3 caracteres).");
    }
    const weight = Number(c.weight);
    if (!(weight > 0 && weight <= 100)) {
      validacion("El peso de cada criterio va entre 0 exclusivo y 100 inclusive.");
    }
    await t.query(
      `INSERT INTO internship_rubric_criterion
         (template_id, organization_id, code, label, descriptor, weight, position)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        templateId,
        ctx.organizationId,
        code,
        label,
        c.descriptor?.trim() || null,
        weight,
        c.position ?? pos,
      ],
    );
    pos += 1;
  }
};

export const editarPlantilla = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: PlantillaInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirUniversidad(ctx);
    const actual = rows(
      await t.query(`SELECT * FROM internship_report_template WHERE id = $1`, [id]),
    )[0];
    if (!actual || String(actual.organization_id) !== ctx.organizationId) {
      return noEncontrado("Esa plantilla");
    }
    if (String(actual.status) !== "borrador") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Una plantilla vigente o retirada no se edita: publica una versión nueva.",
      );
    }
    const title =
      input.title !== undefined ? String(input.title).trim() : String(actual.title);
    if (title.length < 3) validacion("El título de la plantilla necesita al menos 3 caracteres.");
    const sections =
      input.sections !== undefined
        ? validarSecciones(input.sections)
        : actual.sections;
    const fila = rows(
      await t.query(
        `UPDATE internship_report_template
            SET title = $2,
                sections = $3::jsonb,
                includes_attendance = COALESCE($4, includes_attendance),
                program_id = COALESCE($5, program_id),
                updated_at = now()
          WHERE id = $1 AND organization_id = $6 AND status = 'borrador'
          RETURNING *`,
        [
          id,
          title,
          JSON.stringify(sections),
          input.includesAttendance,
          input.programId === undefined ? null : input.programId || null,
          ctx.organizationId,
        ],
      ),
    )[0];
    if (!fila) return noEncontrado("Esa plantilla");
    if (input.criteria) {
      await reemplazarCriterios(t, ctx, id, input.criteria);
    }
    return fila;
  });

export const publicarPlantilla = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirUniversidad(ctx);
    const actual = rows(
      await t.query(`SELECT * FROM internship_report_template WHERE id = $1`, [id]),
    )[0];
    if (!actual || String(actual.organization_id) !== ctx.organizationId) {
      return noEncontrado("Esa plantilla");
    }
    if (String(actual.status) !== "borrador") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Sólo se publica una plantilla en borrador.",
      );
    }
    const criterios = rows(
      await t.query(
        `SELECT 1 FROM internship_rubric_criterion WHERE template_id = $1 LIMIT 1`,
        [id],
      ),
    );
    if (!criterios.length) {
      validacion("Antes de publicar, agrega al menos un criterio de rúbrica.");
    }
    // Retira la versión vigente anterior del mismo código (D21).
    await t.query(
      `UPDATE internship_report_template
          SET status = 'retirada', updated_at = now()
        WHERE organization_id = $1 AND code = $2 AND status = 'vigente'`,
      [ctx.organizationId, actual.code],
    );
    const fila = await traducirRestricciones(
      async () =>
        rows(
          await withIdentityContext(t, String(ctx.identityId ?? ""), (ti) =>
            ti.query(
              `UPDATE internship_report_template
                  SET status = 'vigente',
                      published_by = $2,
                      published_at = now(),
                      updated_at = now()
                WHERE id = $1 AND organization_id = $3 AND status = 'borrador'
                RETURNING *`,
              [id, ctx.identityId, ctx.organizationId],
            ),
          ),
        )[0]!,
      {
        internship_report_template_sello_publicacion: {
          mensaje: "Al publicar, el sello debe ser quien publica ahora.",
        },
        internship_report_template_vigente_inmutable: {
          mensaje: "Una plantilla vigente no se edita: publica una versión nueva.",
        },
      },
    );
    if (!fila) return noEncontrado("Esa plantilla");
    await registrarEvento(t, ctx, {
      eventType: "InternshipReportTemplatePublished",
      subjectType: "organization",
      subjectId: String(ctx.organizationId),
    });
    return fila;
  });

/** D21: nueva versión en borrador a partir de una vigente. */
export const nuevaVersionPlantilla = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirUniversidad(ctx);
    const actual = rows(
      await t.query(`SELECT * FROM internship_report_template WHERE id = $1`, [id]),
    )[0];
    if (!actual || String(actual.organization_id) !== ctx.organizationId) {
      return noEncontrado("Esa plantilla");
    }
    if (String(actual.status) !== "vigente") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Sólo se versiona una plantilla vigente.",
      );
    }
    const max = rows(
      await t.query(
        `SELECT COALESCE(MAX(version), 0) AS v
           FROM internship_report_template
          WHERE organization_id = $1 AND code = $2`,
        [ctx.organizationId, actual.code],
      ),
    )[0];
    const version = Number(max?.v ?? 0) + 1;
    const fila = rows(
      await t.query(
        `INSERT INTO internship_report_template
           (organization_id, program_id, code, version, title, audience, report_kind,
            sections, includes_attendance, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10)
         RETURNING *`,
        [
          ctx.organizationId,
          actual.program_id,
          actual.code,
          version,
          actual.title,
          actual.audience,
          actual.report_kind,
          JSON.stringify(actual.sections),
          actual.includes_attendance,
          ctx.identityId,
        ],
      ),
    )[0]!;
    const criterios = rows(
      await t.query(
        `SELECT * FROM internship_rubric_criterion WHERE template_id = $1 ORDER BY position`,
        [id],
      ),
    );
    for (const c of criterios) {
      await t.query(
        `INSERT INTO internship_rubric_criterion
           (template_id, organization_id, code, label, descriptor, weight, position)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          fila.id,
          ctx.organizationId,
          c.code,
          c.label,
          c.descriptor,
          c.weight,
          c.position,
        ],
      );
    }
    return fila;
  });

export const listarCriterios = async (
  tx: Tx,
  ctx: RequestContext,
  templateId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!ES_UUID.test(templateId)) validacion("El id de la plantilla no es válido.");
    const plantilla = rows(
      await t.query(`SELECT 1 FROM internship_report_template WHERE id = $1`, [templateId]),
    );
    if (!plantilla.length) return noEncontrado("Esa plantilla");
    return rows(
      await t.query(
        `SELECT * FROM internship_rubric_criterion
          WHERE template_id = $1 ORDER BY position, code`,
        [templateId],
      ),
    );
  });

export const listarInformes = async (
  tx: Tx,
  ctx: RequestContext,
  assignmentId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!ES_UUID.test(assignmentId)) validacion("El id de la asignación no es válido.");
    const padre = rows(
      await t.query(`SELECT 1 FROM internship_assignment WHERE id = $1`, [assignmentId]),
    );
    if (!padre.length) return noEncontrado("Esa asignación");
    return rows(
      await t.query(
        `SELECT r.* FROM internship_report r
          WHERE r.assignment_id = $1
          ORDER BY r.created_at`,
        [assignmentId],
      ),
    );
  });

export const crearInforme = async (
  tx: Tx,
  ctx: RequestContext,
  assignmentId: string,
  input: InformeInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!ES_UUID.test(assignmentId)) validacion("El id de la asignación no es válido.");
    if (!input.templateId || !ES_UUID.test(input.templateId)) {
      validacion("Falta la plantilla del informe.");
    }
    const asg = rows(
      await t.query(
        `SELECT asg.*, a.applicant_organization_id, o.organization_id AS publisher_organization_id
           FROM internship_assignment asg
           JOIN internship_application a ON a.id = asg.application_id
           JOIN internship_opportunity o ON o.id = a.opportunity_id
          WHERE asg.id = $1`,
        [assignmentId],
      ),
    )[0];
    if (!asg) return noEncontrado("Esa asignación");
    if (String(asg.status) !== "en_curso") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "El informe se escribe mientras la práctica está en curso.",
      );
    }
    const periodLabel = String(input.periodLabel ?? "final").trim() || "final";
    const content = input.content && typeof input.content === "object" ? input.content : {};
    let finalGrade: number | null = null;
    if (input.finalGrade !== undefined && input.finalGrade !== null) {
      // D20: sólo la universidad pone la nota oficial.
      if (ctx.organizationKind !== "universidad") {
        validacion("La nota oficial (1,0–7,0) la registra la universidad.");
      }
      finalGrade = Number(input.finalGrade);
      if (!(finalGrade >= 1.0 && finalGrade <= 7.0)) {
        validacion("La nota oficial va de 1,0 a 7,0.");
      }
    }
    let attendedHours: number | null = null;
    if (input.attendedHours !== undefined && input.attendedHours !== null) {
      attendedHours = Number(input.attendedHours);
      if (!(attendedHours >= 0 && attendedHours <= 3000)) {
        validacion("Las horas de asistencia van entre 0 y 3000.");
      }
    }
    const fila = await traducirRestricciones(
      async () =>
        rows(
          await t.query(
            `INSERT INTO internship_report
               (assignment_id, template_id, author_organization_id, period_label,
                content, attended_hours, final_grade, created_by)
             VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8)
             RETURNING *`,
            [
              assignmentId,
              input.templateId,
              ctx.organizationId,
              periodLabel,
              JSON.stringify(content),
              attendedHours,
              finalGrade,
              ctx.identityId,
            ],
          ),
        )[0]!,
      {
        internship_report_unico: {
          mensaje: "Ya hay un informe con esa plantilla y período para esta asignación.",
        },
        internship_report_autor_contexto: {
          mensaje: "Sólo la universidad postulante o la empresa publicadora escriben el informe.",
        },
        internship_report_plantilla_calza: {
          mensaje:
            "Usa una plantilla vigente de la audiencia que te corresponde (universidad o empresa).",
        },
        internship_report_nace_borrador: {
          mensaje: "El informe nace en borrador.",
        },
      },
    );
    if (input.scores?.length) {
      await guardarPuntajes(t, String(fila.id), input.scores);
    }
    await registrarEvento(t, ctx, {
      eventType: "InternshipReportCreated",
      subjectType: "organization",
      subjectId: String(ctx.organizationId),
    });
    return fila;
  });

const guardarPuntajes = async (
  t: Tx,
  reportId: string,
  scores: { criterionId: string; score: number; comment?: string }[],
): Promise<void> => {
  for (const s of scores) {
    if (!ES_UUID.test(s.criterionId)) validacion("Hay un criterio con id inválido.");
    const score = Number(s.score);
    if (!(score >= 1.0 && score <= 7.0)) {
      validacion("Cada puntaje de rúbrica va de 1,0 a 7,0.");
    }
    await traducirRestricciones(
      async () => {
        await t.query(
          `INSERT INTO internship_report_score (report_id, criterion_id, score, comment)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (report_id, criterion_id) DO UPDATE
             SET score = EXCLUDED.score, comment = EXCLUDED.comment`,
          [reportId, s.criterionId, score, s.comment?.trim() || null],
        );
      },
      {
        check_violation: {
          mensaje: "Los puntajes sólo se cargan en un informe en borrador.",
        },
        insufficient_privilege: {
          mensaje: "Sólo quien escribe el borrador carga puntajes de rúbrica.",
        },
      },
    );
  }
};

export const editarInforme = async (
  tx: Tx,
  ctx: RequestContext,
  reportId: string,
  input: InformeInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const actual = rows(
      await t.query(`SELECT * FROM internship_report WHERE id = $1`, [reportId]),
    )[0];
    if (!actual) return noEncontrado("Ese informe");
    if (String(actual.status) !== "borrador") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Un informe firmado o recibido no se reescribe.",
      );
    }
    if (String(actual.author_organization_id) !== ctx.organizationId) {
      return noEncontrado("Ese informe");
    }
    const content =
      input.content !== undefined && typeof input.content === "object"
        ? input.content
        : actual.content;
    let finalGrade =
      actual.final_grade === null || actual.final_grade === undefined
        ? null
        : Number(actual.final_grade);
    if (input.finalGrade !== undefined) {
      if (input.finalGrade === null) {
        finalGrade = null;
      } else {
        if (ctx.organizationKind !== "universidad") {
          validacion("La nota oficial (1,0–7,0) la registra la universidad.");
        }
        finalGrade = Number(input.finalGrade);
        if (!(finalGrade >= 1.0 && finalGrade <= 7.0)) {
          validacion("La nota oficial va de 1,0 a 7,0.");
        }
      }
    }
    let attendedHours =
      actual.attended_hours === null || actual.attended_hours === undefined
        ? null
        : Number(actual.attended_hours);
    if (input.attendedHours !== undefined) {
      if (input.attendedHours === null) {
        attendedHours = null;
      } else {
        attendedHours = Number(input.attendedHours);
        if (!(attendedHours >= 0 && attendedHours <= 3000)) {
          validacion("Las horas de asistencia van entre 0 y 3000.");
        }
      }
    }
    const fila = rows(
      await t.query(
        `UPDATE internship_report
            SET content = $2::jsonb,
                attended_hours = $3,
                final_grade = $4,
                human_reviewed = true,
                updated_at = now()
          WHERE id = $1 AND status = 'borrador'
          RETURNING *`,
        [reportId, JSON.stringify(content), attendedHours, finalGrade],
      ),
    )[0];
    if (!fila) return noEncontrado("Ese informe");
    if (input.scores) {
      await guardarPuntajes(t, reportId, input.scores);
    }
    return fila;
  });

export const firmarInforme = async (
  tx: Tx,
  ctx: RequestContext,
  reportId: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const actual = rows(
      await t.query(`SELECT * FROM internship_report WHERE id = $1`, [reportId]),
    )[0];
    if (!actual || String(actual.author_organization_id) !== ctx.organizationId) {
      return noEncontrado("Ese informe");
    }
    if (String(actual.status) !== "borrador") {
      throw new DomainError(ErrorCodes.CONFLICT, "Sólo se firma un informe en borrador.");
    }
    if (actual.ai_assisted === true && actual.human_reviewed !== true) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Un borrador asistido por IA exige revisión humana antes de firmar.",
      );
    }
    // D20: la universidad firma con nota oficial en informes de audiencia universidad.
    if (ctx.organizationKind === "universidad" && actual.final_grade == null) {
      const plantilla = rows(
        await t.query(
          `SELECT audience FROM internship_report_template WHERE id = $1`,
          [actual.template_id],
        ),
      )[0];
      if (plantilla && String(plantilla.audience) === "universidad") {
        validacion("Antes de firmar, registra la nota oficial (1,0–7,0).");
      }
    }
    const fila = await traducirRestricciones(
      async () =>
        rows(
          await withIdentityContext(t, String(ctx.identityId ?? ""), (ti) =>
            ti.query(
              `UPDATE internship_report
                  SET status = 'firmado',
                      signed_by = $2,
                      signed_at = now(),
                      human_reviewed = true,
                      updated_at = now()
                WHERE id = $1 AND status = 'borrador'
                RETURNING *`,
              [reportId, ctx.identityId],
            ),
          ),
        )[0]!,
      {
        internship_report_sello_firma: {
          mensaje: "Al firmar, el sello debe ser quien firma ahora.",
        },
        internship_report_ia_revisada: {
          mensaje: "Un borrador asistido por IA exige revisión humana antes de firmar.",
        },
      },
    );
    if (!fila) return noEncontrado("Ese informe");
    await registrarEvento(t, ctx, {
      eventType: "InternshipReportSigned",
      subjectType: "organization",
      subjectId: String(ctx.organizationId),
    });
    return fila;
  });

export const recibirInforme = async (
  tx: Tx,
  ctx: RequestContext,
  reportId: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const actual = rows(
      await t.query(`SELECT * FROM internship_report WHERE id = $1`, [reportId]),
    )[0];
    if (!actual) return noEncontrado("Ese informe");
    if (String(actual.status) !== "firmado") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Sólo se acusa recibo de un informe ya firmado.",
      );
    }
    const fila = await traducirRestricciones(
      async () =>
        rows(
          await withIdentityContext(t, String(ctx.identityId ?? ""), (ti) =>
            ti.query(
              `UPDATE internship_report
                  SET status = 'recibido',
                      received_by = $2,
                      received_at = now(),
                      updated_at = now()
                WHERE id = $1 AND status = 'firmado'
                RETURNING *`,
              [reportId, ctx.identityId],
            ),
          ),
        )[0]!,
      {
        internship_report_sello_recibo: {
          mensaje: "Al acusar recibo, el sello debe ser quien recibe ahora.",
        },
      },
    );
    if (!fila) return noEncontrado("Ese informe");
    await registrarEvento(t, ctx, {
      eventType: "InternshipReportReceived",
      subjectType: "organization",
      subjectId: String(ctx.organizationId),
    });
    return fila;
  });

export const listarPuntajes = async (
  tx: Tx,
  ctx: RequestContext,
  reportId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const informe = rows(
      await t.query(`SELECT 1 FROM internship_report WHERE id = $1`, [reportId]),
    );
    if (!informe.length) return noEncontrado("Ese informe");
    return rows(
      await t.query(
        `SELECT s.*, c.label AS criterion_label, c.weight AS criterion_weight
           FROM internship_report_score s
           JOIN internship_rubric_criterion c ON c.id = s.criterion_id
          WHERE s.report_id = $1
          ORDER BY c.position`,
        [reportId],
      ),
    );
  });
