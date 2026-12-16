/**
 * Servicio de dominio Prácticas y tesis — M07 (VT-M07-RF-001 a RF-009).
 * DDL: db/migrations/0019_practicas_y_tesis.sql.
 *
 * ------------------------------------------------------ VERLO Y DECIDIRLO
 *
 * RF-009 hace que una postulación la vean DOS organizaciones: la que publicó la
 * oportunidad y la que registró a la postulante. Eso lo impone RLS.
 *
 * Pero ver y decidir son cosas distintas: **seleccionar sólo lo puede hacer
 * quien publicó**. La institución que acompaña a la estudiante ve su postulación
 * y su seguimiento —los necesita— y no elige por la empresa. RLS no puede
 * expresar esa asimetría, porque para RLS las dos partes son iguales; vive aquí.
 *
 * -------------------------------------------------- NO EXISTE EL ROL ESTUDIANTE
 *
 * Medido el 05-09-2026: el catálogo de roles tiene tres y ninguno es
 * «estudiante». La migración 0019 pensó que la institución registrara la
 * postulación a nombre de la persona, y por eso `registered_by` sale del
 * contexto. Ver la cabecera de la migración 0019 y la decisión 5 de
 * gobernanza/DECISIONES_PENDIENTES.
 *
 * Desde #364 (14-10-2026) eso NO se hace: el API tomaba a la persona del
 * cuerpo sin mirar pertenencia ni consentimiento. Hasta que el dueño decida
 * quién postula (#314, grupo 2), la postulante es la persona de la sesión.
 * Ver `registrarPostulacion`.
 */
import type { RequestContext } from "@vt/contracts";
import {
  DomainError,
  ErrorCodes,
  MIN_AREA_EMPRESA_PRACTICA,
  MIN_MOTIVO_DESCARTE_POSTULACION,
  MIN_NOMBRE_ESTUDIANTE,
  MIN_NOTA_CIERRE_PRACTICA,
  MIN_RESUMEN_SEGUIMIENTO,
} from "@vt/contracts";
import {
  withIdentityContext,
  withInvitationContext,
  withTenantContext,
  type Tx,
} from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";
import { esFecha, esFechaOVacia } from "../../common/fecha";
import { ES_UUID } from "../../common/uuid";
import {
  leerPoliticas,
  MENSAJE_CANAL_UNIVERSIDAD_APAGADO,
  MENSAJE_CANAL_EMPRESA_APAGADO,
  MENSAJE_CANAL_ESTUDIANTE_APAGADO,
} from "./politicas.service";
import {
  condicionMercadoSinMarcoAbierto,
  exigirMarcoSiDirigida,
  hayMarcoVigente,
} from "./marco.service";
import { traducirRestricciones } from "../../common/errores-pg";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

export const TIPOS_DE_OPORTUNIDAD = ["practica", "tesis", "memoria", "pasantia"] as const;
export const ESTADOS_DE_POSTULACION = [
  "postulada",
  "seleccionada",
  "descartada",
  "retirada",
] as const;
export const TIPOS_DE_SEGUIMIENTO = [
  "seguimiento",
  "evaluacion_intermedia",
  "evaluacion_final",
] as const;
export const CIERRES_DE_ASIGNACION = ["completada", "interrumpida"] as const;

/*
 * Los mínimos de motivo, nota de cierre y resumen viven en `@vt/contracts`
 * (#280): la pantalla que los envía lee el mismo número.
 */

export interface OportunidadInput {
  kind?: string;
  title?: string;
  description?: string;
  vacancies?: number;
  startsOn?: string;
  endsOn?: string;
  subjectType?: string;
  subjectId?: string;
  /** B1 · D18: área de la empresa donde se hace la práctica. */
  hostArea?: string;
  unitId?: string;
  /** #478: marco univ↔empresa (cupo dirigido). Sin él = mercado abierto. */
  frameworkId?: string | null;
  /** Horas / semanas (empresa o univ). UI: jornadas = h/8; semanas ≈ ceil(h/40). */
  hoursRequired?: number | null;
  durationWeeks?: number | null;
}

const validacion = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensaje);
};

/**
 * #323 — lo que el 404 de un LISTADO le dice a la persona que haga. «Los
 * errores dicen qué pasó y qué hacer»: a esos listados se llega por un enlace
 * o desde su listado padre, y esas son las dos salidas. Es el mismo texto para
 * el padre ajeno y para el inexistente; no nombra nada interno.
 */
const QUE_HACER_CON_UN_LISTADO = " Revisa el enlace o vuelve al listado.";

const noEncontrado = (que: string, queHacer = ""): never => {
  throw new DomainError(ErrorCodes.NOT_FOUND, `${que} no existe o no está disponible.${queHacer}`);
};

/** Día ISO. `node-pg` devuelve `date` como Date: ver la lección de M06. */
const dia = (v: unknown): string | null => {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = String(v);
  return s.length >= 10 ? s.slice(0, 10) : s;
};

const hoy = () => new Date().toISOString().slice(0, 10);

/** Oportunidad de la organización activa, o 404. Sólo la propia se gobierna. */
const exigirOportunidadPropia = async (
  t: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row> => {
  const fila = rows(
    await t.query(`SELECT * FROM internship_opportunity WHERE id = $1`, [id]),
  )[0];
  if (!fila || String(fila.organization_id) !== ctx.organizationId) {
    noEncontrado("Esa oportunidad");
  }
  return fila!;
};

/**
 * #400 — el nombre de la organización acompaña a la oportunidad, como en
 * desafíos, capacidades, matching y convenios. Los `INSERT/UPDATE … RETURNING *`
 * no lo traen, y la respuesta tiene que tener la misma forma venga de una
 * lectura o de una acción. Mismo truco que `conOrganizacion` de
 * challenge.service.
 */
const conOrganizacion = async (t: Tx, fila: Row): Promise<Row> => {
  const org = rows(
    await t.query(`SELECT legal_name FROM organization WHERE id = $1`, [
      fila.organization_id,
    ]),
  )[0];
  return { ...fila, organization_name: org?.legal_name ?? null };
};

/**
 * Ancla a desafío/proyecto (RF-003). Mismo texto si el id no existe, es ajeno
 * o no es visible bajo la RLS de quien pide (#323): no se distingue.
 */
export const MENSAJE_ANCLA_NO_DISPONIBLE =
  "Ese desafío o proyecto no existe o no está disponible para anclar esta oportunidad.";

/** Seguimiento sólo sobre una práctica en curso (Oleada A). */
export const MENSAJE_SEGUIMIENTO_FUERA_DE_CURSO =
  "Esa práctica ya no está en curso: el seguimiento se registra antes de cerrarla.";

/** D7 / #481: cerrar sólo la organización que publicó la oportunidad. */
export const MENSAJE_CIERRE_SOLO_PUBLICADOR =
  "Sólo la organización que publicó la oportunidad puede cerrar esta práctica.";

/** Tutor: membresía vigente de quien publica, no de otra organización. */
export const MENSAJE_TUTOR_AJENO =
  "La persona tutora no es válida: elígela de la lista de tu organización.";

/**
 * D13 / RF-003 · Oleada A + B2 + B5 (D24-a). El ancla tiene que existir y estar
 * disponible:
 *  - desafío: de la organización activa O con invitación de colaboración
 *    vigente (0136 / `vt_puede_anclar_oportunidad_a_desafio`). Como invitada
 *    sólo tesis o memorias.
 *  - proyecto: de la organización activa O con fila en `project_organization`
 *    (participa). Requiere la RLS 0128.
 * Mismo 400 si es ajeno o inexistente (#323). ADR-001: lectura SQL directa.
 */
const exigirAnclaPropiaOParticipada = async (
  t: Tx,
  ctx: RequestContext,
  subjectType: string | undefined | null,
  subjectId: string | undefined | null,
  kind?: string | undefined | null,
): Promise<{ subjectType: string | null; subjectId: string | null }> => {
  const tipo = subjectType == null || subjectType === "" ? null : String(subjectType);
  const id = subjectId == null || subjectId === "" ? null : String(subjectId);
  if (tipo == null && id == null) return { subjectType: null, subjectId: null };
  if (tipo == null || id == null) {
    validacion("Para anclar hay que indicar el tipo y el identificador juntos.");
  }
  if (!["challenge", "project"].includes(tipo!)) {
    validacion("Sólo se puede colgar de un desafío o de un proyecto.");
  }
  if (!ES_UUID.test(id!)) {
    validacion(MENSAJE_ANCLA_NO_DISPONIBLE);
  }

  if (tipo === "challenge") {
    // Dueña sin alcance especial. Invitada: vt_desafios_con_invitacion_vigente
    // exige vt.alcance='invitacion' (0089 / LEARN-040: sin SECURITY DEFINER).
    const propia = rows(
      await t.query(
        `SELECT 1 FROM challenge WHERE id = $1 AND organization_id = $2`,
        [id, ctx.organizationId],
      ),
    );
    if (propia.length === 0) {
      // vt.alcance='invitacion' vive en @vt/auth (withInvitationContext), no
      // set_config suelto aquí: A5b exige un solo módulo del API fijando alcance.
      const permitido = await withInvitationContext(t, ctx, async (ti) =>
        rows(await ti.query(`SELECT vt_puede_anclar_oportunidad_a_desafio($1) AS ok`, [id]))[0],
      );
      if (!permitido?.ok) validacion(MENSAJE_ANCLA_NO_DISPONIBLE);
      // D24-a: como invitada sólo tesis o memorias.
      const k = String(kind ?? "");
      if (k !== "tesis" && k !== "memoria") {
        validacion(
          "Como organización invitada sólo puedes anclar una tesis o una memoria a este desafío.",
        );
      }
    } else {
      const permitido = rows(
        await t.query(`SELECT vt_puede_anclar_oportunidad_a_desafio($1) AS ok`, [id]),
      )[0];
      if (!permitido?.ok) validacion(MENSAJE_ANCLA_NO_DISPONIBLE);
    }
  } else {
    // Dueña O participa (D13). Con 0128 el participante lee `project` y su fila PO.
    const fila = rows(
      await t.query(
        `SELECT 1 FROM project p
          WHERE p.id = $1
            AND (
              p.organization_id = $2
              OR EXISTS (
                SELECT 1 FROM project_organization po
                 WHERE po.project_id = p.id AND po.organization_id = $2
              )
            )`,
        [id, ctx.organizationId],
      ),
    );
    if (fila.length === 0) validacion(MENSAJE_ANCLA_NO_DISPONIBLE);
  }
  return { subjectType: tipo, subjectId: id };
};

/** Filtro opcional de listado/conteo por ancla y/o carrera (B1). */
export type FiltroAncla = {
  // `| undefined` explícito: con exactOptionalPropertyTypes, `?:` no admite
  // pasar la clave con valor undefined desde el controlador.
  subjectType?: string | undefined;
  subjectId?: string | undefined;
  /** B1: oportunidades dirigidas a una carrera. */
  programId?: string | undefined;
};

const normalizarFiltroAncla = (filtro?: FiltroAncla): { tipo: string; id: string } | null => {
  if (!filtro) return null;
  const tipo = filtro.subjectType?.trim() || "";
  const id = filtro.subjectId?.trim() || "";
  if (!tipo && !id) return null;
  if (!tipo || !id) {
    validacion("Para filtrar por ancla hay que enviar subjectType y subjectId juntos.");
  }
  if (!["challenge", "project"].includes(tipo)) {
    validacion("Sólo se filtra por desafío o proyecto.");
  }
  if (!ES_UUID.test(id)) {
    validacion("El identificador del ancla no es válido.");
  }
  return { tipo, id };
};

/** Fragmento WHERE + params compartido por contar y listar (ancla A + programId B1). */
const whereOportunidades = (
  filtro?: FiltroAncla,
): { sql: string; params: unknown[] } => {
  const ancla = normalizarFiltroAncla(
    filtro
      ? { subjectType: filtro.subjectType, subjectId: filtro.subjectId }
      : undefined,
  );
  const params: unknown[] = [];
  const partes: string[] = [];
  if (ancla) {
    params.push(ancla.tipo);
    const iTipo = params.length;
    params.push(ancla.id);
    const iId = params.length;
    partes.push(`o.subject_type = $${iTipo} AND o.subject_id = $${iId}`);
  }
  const programId = filtro?.programId?.trim() || "";
  if (programId) {
    if (!ES_UUID.test(programId)) {
      validacion("El filtro de carrera no es válido.");
    }
    params.push(programId);
    partes.push(
      `EXISTS (SELECT 1 FROM internship_opportunity_program op
                WHERE op.opportunity_id = o.id AND op.program_id = $${params.length})`,
    );
  }
  return {
    sql: partes.length ? `WHERE ${partes.join(" AND ")}` : "",
    params,
  };
};

/** RF-001 a RF-003. Nace en borrador: publicar es otro acto. */
export const crearOportunidad = async (
  tx: Tx,
  ctx: RequestContext,
  input: OportunidadInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const title = String(input.title ?? "").trim();
    if (!title) validacion("La oportunidad necesita un título.");
    if (!(TIPOS_DE_OPORTUNIDAD as readonly string[]).includes(String(input.kind))) {
      validacion(`Tipo inválido. Válidos: ${TIPOS_DE_OPORTUNIDAD.join(", ")}.`);
    }
    const ancla = await exigirAnclaPropiaOParticipada(
      t,
      ctx,
      input.subjectType,
      input.subjectId,
      input.kind,
    );

    const hostArea = input.hostArea?.trim() || null;
    if (
      hostArea &&
      (hostArea.length < MIN_AREA_EMPRESA_PRACTICA || hostArea.length > 120)
    ) {
      validacion(
        `El área de la empresa debe tener entre ${MIN_AREA_EMPRESA_PRACTICA} y 120 caracteres.`,
      );
    }
    const frameworkId = input.frameworkId?.trim() || null;
    await exigirMarcoSiDirigida(t, frameworkId);
    const hoursRequired =
      input.hoursRequired === undefined || input.hoursRequired === null
        ? null
        : Number(input.hoursRequired);
    if (hoursRequired !== null && (!Number.isInteger(hoursRequired) || hoursRequired < 1 || hoursRequired > 3000)) {
      validacion("Las horas van entre 1 y 3000.");
    }
    const durationWeeks =
      input.durationWeeks === undefined || input.durationWeeks === null
        ? null
        : Number(input.durationWeeks);
    if (
      durationWeeks !== null &&
      (!Number.isInteger(durationWeeks) || durationWeeks < 1 || durationWeeks > 104)
    ) {
      validacion("Las semanas van entre 1 y 104.");
    }
    const fila = rows(
      await t.query(
        `INSERT INTO internship_opportunity
           (organization_id, created_by, kind, title, description, vacancies,
            starts_on, ends_on, subject_type, subject_id, host_area, unit_id,
            framework_id, hours_required, duration_weeks)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         RETURNING *`,
        [
          ctx.organizationId, // de ctx, nunca del input
          ctx.identityId,
          input.kind,
          title,
          input.description ?? null,
          input.vacancies ?? 1,
          input.startsOn ?? null,
          input.endsOn ?? null,
          ancla.subjectType,
          ancla.subjectId,
          hostArea,
          input.unitId || null,
          frameworkId,
          hoursRequired,
          durationWeeks,
        ],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "InternshipOpportunityCreated",
      subjectType: ancla.subjectType ?? "organization",
      subjectId: String(ancla.subjectId ?? ctx.organizationId),
    });
    return conOrganizacion(t, fila!);
  });

export const publicarOportunidad = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: { applicationsCloseOn?: string },
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const actual = await exigirOportunidadPropia(t, ctx, id);
    const plazo = input.applicationsCloseOn ?? dia(actual.applications_close_on);
    if (!plazo) {
      // El CHECK ya lo impide; aquí se dice qué falta y por qué importa.
      validacion(
        "Hace falta decir hasta cuándo se puede postular. Publicar sin plazo deja " +
          "a la gente esperando una respuesta que nadie prometió.",
      );
    }

    const fila = rows(
      await t.query(
        `UPDATE internship_opportunity
            SET status = 'publicada', applications_close_on = $2, updated_at = now()
          WHERE id = $1 RETURNING *`,
        [id, plazo],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "InternshipOpportunityPublished",
      subjectType: "organization",
      subjectId: String(ctx.organizationId),
    });
    return conOrganizacion(t, fila!);
  });

/** Lo que se ve: la propia y las publicadas de las demás (política FOR SELECT). */
/**
 * Cuantas hay EN TOTAL, que es lo que una pagina llena no dice.
 * El filtro de ancla usa el MISMO WHERE que `listarOportunidades`.
 */
export const contarOportunidades = async (
  tx: Tx,
  ctx: RequestContext,
  filtro?: FiltroAncla,
): Promise<number> =>
  withTenantContext(tx, ctx, async (t) => {
    const w = whereOportunidades(filtro);
    const mercado = await condicionMercadoSinMarcoAbierto(t, ctx, w.params);
    const where = w.sql
      ? `${w.sql}${mercado.sql}`
      : mercado.sql
        ? `WHERE true${mercado.sql}`
        : "";
    const fila = rows(
      await t.query(
        `SELECT count(*)::int AS n FROM internship_opportunity o ${where}`,
        mercado.params.length ? mercado.params : w.params,
      ),
    )[0] as { n?: number } | undefined;
    return Number(fila?.n ?? 0);
  });

/*
 * Acotado desde el 12-09-2026. El frontend YA mandaba `limit` —via `conTope`—
 * y este endpoint lo IGNORABA: la pantalla creia estar acotando y no lo estaba.
 * Medido sobre los siete servicios que mandan tope: cinco no lo leian.
 *
 * Oleada A: filtro opcional `subjectType`+`subjectId` (mismo WHERE que el conteo).
 */
export const listarOportunidades = async (
  tx: Tx,
  ctx: RequestContext,
  opciones: {
    limite: number;
    desplazamiento: number;
    subjectType?: string | undefined;
    subjectId?: string | undefined;
    programId?: string | undefined;
  } = { limite: 100, desplazamiento: 0 },
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const w = whereOportunidades({
      subjectType: opciones.subjectType,
      subjectId: opciones.subjectId,
      programId: opciones.programId,
    });
    const mercado = await condicionMercadoSinMarcoAbierto(t, ctx, w.params);
    const baseParams = mercado.params.length ? mercado.params : w.params;
    const where = w.sql
      ? `${w.sql}${mercado.sql}`
      : mercado.sql
        ? `WHERE true${mercado.sql}`
        : "";
    const params = [...baseParams, opciones.limite, opciones.desplazamiento];
    const lim = params.length - 1;
    const off = params.length;
    return rows(
      await t.query(
        `SELECT o.*, org.legal_name AS organization_name
           FROM internship_opportunity o
           JOIN organization org ON org.id = o.organization_id
          ${where}
          -- Desempate por id: ver capability.service. Sin el, paginar repite filas.
          ORDER BY o.applications_close_on NULLS LAST, o.title, o.id
          LIMIT $${lim} OFFSET $${off}`,
        params,
      ),
    );
  });

/**
 * Lo que admite el alta de una postulación. `applicantPersonId` figura SÓLO
 * para poder rechazarlo con nombre: ver `registrarPostulacion`.
 */
export interface PostulacionInput {
  motivation?: string;
  /** B2 · D14: inscripción de la estudiante (nunca applicantPersonId). */
  enrollmentId?: string;
  applicantPersonId?: unknown;
}

/** #364. Qué pasó y qué hacer, sin nombrar el campo ni el identificador. */
export const MENSAJE_POSTULANTE_EN_EL_CUERPO =
  "La postulación se registra a partir de una inscripción de tu universidad: " +
  "no indiques a la persona en el cuerpo. Usa el identificador de la inscripción.";

export const MENSAJE_INSCRIPCION_REQUERIDA =
  "Indica la inscripción de la estudiante (enrollmentId) por la que postula tu universidad.";

export const MENSAJE_INSCRIPCION_NO_DISPONIBLE =
  "Esa inscripción no está disponible para postular: comprueba que exista, sea de tu " +
  "universidad y tenga el consentimiento registrado.";
/**
 * #364. El MISMO texto para las tres causas —la identidad no tiene persona, la
 * persona está deshabilitada o la membresía del contexto no está vigente en
 * esta organización—: decir cuál sería contar algo de la cuenta a quien quizá
 * no es su dueño.
 */
/**
 * #314 grupo 2 · interina I-30 (acta del concilio del 15-10-2026, §2). Quién
 * postula —la estudiante con cuenta propia o la institución en su nombre— lo
 * decide el dueño, y hasta entonces la ruta de postular responde 403 con este
 * mensaje ANTES de cualquier otra validación salvo la sesión (la guarda
 * `PostulacionCerrada` del controlador). Dice qué pasó y qué hacer, sin
 * internos. La reversa es quitar la guarda.
 */
export const MENSAJE_POSTULACION_CERRADA =
  "La postulación institucional la hace una universidad a nombre de su estudiante. " +
  "Si te interesa esta práctica y no eres una universidad, contacta a la organización que la publica.";
/** Descartar una postulación que ya tiene práctica asignada (CONTRA de la 0111, H2). */
export const MENSAJE_POSTULACION_ASIGNADA =
  "Esa postulación ya tiene una práctica asignada: ciérrala primero desde Asignaciones.";

export const MENSAJE_SESION_SIN_POSTULANTE =
  "No pudimos confirmar que esta sesión sea de una persona con una membresía vigente " +
  "en la organización activa, así que no puede postular. Vuelve a elegir tu " +
  "organización o entra de nuevo; si sigue pasando, avisa a la administración de la plataforma.";

const MENSAJE_YA_POSTULASTE =
  "Ya postulaste a esta oportunidad, quizá desde otra de tus organizaciones. Si necesitas " +
  "cambiar algo, avisa a quien la publicó.";

/**
 * B2 · D14 (+ #364): la universidad postula con `enrollmentId`. Un cuerpo con
 * `applicantPersonId` se RECHAZA con 400. La persona sale de la inscripción
 * (RLS de la universidad); ya no se toma de la sesión ni del cuerpo.
 */
export const registrarPostulacion = async (
  tx: Tx,
  ctx: RequestContext,
  opportunityId: string,
  input: PostulacionInput,
): Promise<Row> => {
  // CONTRA de #364: un cuerpo que no es un objeto plano (un array, por
  // ejemplo `[{"applicantPersonId":…}]`) no cumple el contrato y se rechaza,
  // en vez de ignorarse en silencio.
  if (input != null && (typeof input !== "object" || Array.isArray(input))) {
    validacion(
      "El cuerpo de la postulación tiene que ser un objeto con la inscripción y, si quieres, la motivación.",
    );
  }
  if (input && Object.prototype.hasOwnProperty.call(input, "applicantPersonId")) {
    throw new DomainError(ErrorCodes.VALIDATION_FAILED, MENSAJE_POSTULANTE_EN_EL_CUERPO, [
      { field: "applicantPersonId" },
    ]);
  }
  return withTenantContext(tx, ctx, async (t) => {
    // #477: canal B apagable desde súper admin.
    const politicas = await leerPoliticas(t);
    if (!politicas.allowUniversityApply) {
      throw new DomainError(ErrorCodes.AUTH_FORBIDDEN, MENSAJE_CANAL_UNIVERSIDAD_APAGADO);
    }
    // B2 · D14: la universidad postula por una inscripción que sólo ella ve.
    if (ctx.organizationKind !== "universidad") {
      throw new DomainError(ErrorCodes.AUTH_FORBIDDEN, MENSAJE_POSTULACION_CERRADA);
    }
    const enrollmentId = String(input?.enrollmentId ?? "").trim();
    if (!enrollmentId || !ES_UUID.test(enrollmentId)) {
      validacion(MENSAJE_INSCRIPCION_REQUERIDA);
    }
    const inscrita = rows(
      await t.query(
        `SELECT person_id, organization_id, status, consent_recorded_at
           FROM student_enrollment WHERE id = $1`,
        [enrollmentId],
      ),
    )[0];
    // 404 indistinguible si es ajena (RLS) o no existe.
    if (!inscrita) return noEncontrado("Esa inscripción");
    if (
      String(inscrita.organization_id) !== ctx.organizationId ||
      String(inscrita.status) !== "disponible" ||
      !inscrita.consent_recorded_at
    ) {
      throw new DomainError(ErrorCodes.CONFLICT, MENSAJE_INSCRIPCION_NO_DISPONIBLE);
    }
    const postulante = String(inscrita.person_id);

    const oportunidad = rows(
      await t.query(`SELECT * FROM internship_opportunity WHERE id = $1`, [opportunityId]),
    )[0];
    if (!oportunidad) return noEncontrado("Esa oportunidad");

    if (oportunidad!.status !== "publicada") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Esa oportunidad todavía no está publicada.",
      );
    }
    const cierre = dia(oportunidad!.applications_close_on);
    if (cierre && cierre < hoy()) {
      // Aceptar tarde es peor que rechazar: crea una expectativa que nadie va a
      // cumplir.
      throw new DomainError(
        ErrorCodes.CONFLICT,
        `El plazo para postular cerró el ${cierre}.`,
      );
    }

    const yaEsta = rows(
      await t.query(
        `SELECT 1 FROM internship_application
          WHERE opportunity_id = $1 AND applicant_person_id = $2`,
        [opportunityId, postulante],
      ),
    );
    if (yaEsta.length > 0) {
      throw new DomainError(ErrorCodes.CONFLICT, MENSAJE_YA_POSTULASTE);
    }

    /*
     * La consulta de arriba ve sólo lo que la RLS deja ver a ESTA organización.
     * Una persona con membresías en dos organizaciones que ya postuló desde la
     * otra no aparece ahí, y la que lo impide es la UNIQUE de 0019: sin
     * traducir, salía 500 con el nombre de la restricción dentro (B3 §32). Es
     * su propia postulación, así que decírselo no cuenta nada ajeno.
     */
    // 0111: el alta la firma la identidad de la SESIÓN (`registered_by =
    // vt_current_identity()`); se fija aquí, en la misma transacción.
    const fila = rows(
      await traducirRestricciones(
        () =>
          withIdentityContext(t, String(ctx.identityId ?? ""), (ti) => ti.query(
            `INSERT INTO internship_application
               (opportunity_id, applicant_person_id, applicant_organization_id,
                registered_by, motivation)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING *`,
            [
              opportunityId,
              postulante, // de la sesión, nunca del cuerpo (#364)
              ctx.organizationId, // de ctx
              ctx.identityId,
              input.motivation ?? null,
            ],
          )),
        { internship_application_unica: { mensaje: MENSAJE_YA_POSTULASTE } },
      ),
    )[0];
    return fila!;
  });
};

/**
 * Lee la postulación y exige que quien pregunta sea **quien publicó**. Ver y
 * decidir son cosas distintas: RLS deja ver a las dos partes; decidir es de una.
 */
const exigirPostulacionDeMiOportunidad = async (
  t: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row> => {
  const fila = rows(
    await t.query(`SELECT * FROM internship_application WHERE id = $1`, [id]),
  )[0];
  if (!fila) noEncontrado("Esa postulación");
  const oportunidad = rows(
    await t.query(`SELECT * FROM internship_opportunity WHERE id = $1`, [
      fila!.opportunity_id,
    ]),
  )[0];
  if (!oportunidad || String(oportunidad.organization_id) !== ctx.organizationId) {
    noEncontrado("Esa postulación");
  }
  return fila!;
};

/** RF-006. El sello sale del contexto: quien selecciona es quien tiene la sesión. */
export const seleccionarPostulacion = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const actual = await exigirPostulacionDeMiOportunidad(t, ctx, id);
    if (actual.status !== "postulada") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        `Esa postulación está «${actual.status}»: sólo se selecciona una que sigue en pie.`,
      );
    }

    // 0111: el sello es de la identidad de la SESIÓN (`selected_by =
    // vt_current_identity()`, `selected_at = now()`); la base lo comprueba.
    const fila = rows(
      await withIdentityContext(t, String(ctx.identityId ?? ""), (ti) =>
        ti.query(
          `UPDATE internship_application
              SET status = 'seleccionada', selected_by = $2, selected_at = now(),
                  rejected_reason = NULL, updated_at = now()
            WHERE id = $1 RETURNING *`,
          [id, ctx.identityId],
        ),
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "InternshipApplicationSelected",
      subjectType: "organization",
      subjectId: String(ctx.organizationId),
    });
    return fila!;
  });

export const descartarPostulacion = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  motivo: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const limpio = String(motivo ?? "").trim();
    if (limpio.length < MIN_MOTIVO_DESCARTE_POSTULACION) {
      validacion(
        `Descartar necesita un motivo de al menos ${MIN_MOTIVO_DESCARTE_POSTULACION} caracteres. ` +
          "Sin él, quien postuló no sabe qué mejorar para la próxima.",
      );
    }
    const actual = await exigirPostulacionDeMiOportunidad(t, ctx, id);
    // 0111 (#314 g2): se descarta desde `postulada` o `seleccionada`, nada más.
    // Descartar una ya descartada reescribía su motivo, y una retirada borraba
    // la decisión de la persona; la base ahora lo rechaza, y sin esta guarda
    // saldría un 500.
    if (actual.status !== "postulada" && actual.status !== "seleccionada") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        `Esa postulación está «${actual.status}»: sólo se descarta una que sigue en pie.`,
      );
    }
    // CONTRA de la 0111 (H2): una seleccionada que ya tiene práctica asignada
    // no se descarta; la clave compuesta de la asignación lo impide y, sin
    // esta guarda, salía 500 con el nombre de la restricción.
    const asignada = rows(
      await t.query(`SELECT 1 FROM internship_assignment WHERE application_id = $1`, [id]),
    );
    if (asignada.length > 0) {
      throw new DomainError(ErrorCodes.CONFLICT, MENSAJE_POSTULACION_ASIGNADA);
    }

    return rows(
      await t.query(
        `UPDATE internship_application
            SET status = 'descartada', rejected_reason = $2,
                selected_by = NULL, selected_at = NULL, updated_at = now()
          WHERE id = $1 RETURNING *`,
        [id, limpio],
      ),
    )[0]!;
  });

export const listarPostulaciones = async (
  tx: Tx,
  ctx: RequestContext,
  opportunityId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    // Sin comprobación de propiedad: RLS ya deja ver sólo a las dos partes, y
    // quien acompaña a la postulante TIENE que poder ver su postulación.
    //
    // #314 g2 · interina I-30: el NOMBRE de la persona y la MOTIVACIÓN (texto
    // libre sobre ella: se midió que lleva localidad y teléfono; CONTRA de la
    // 0111, H4) los recibe la organización postulante siempre, y la que
    // publica sólo cuando la postulación está `seleccionada`. Antes de
    // decidir, la empresa ve la institución que acompaña y el estado. Lo
    // decide la base en la misma consulta: lo que no debe salir tampoco llega
    // a este proceso. Por eso las columnas van por nombre y no `a.*`: ni
    // `applicant_person_id` ni `registered_by` ni la motivación en crudo
    // llegan aquí.
    const filas = rows(
      await t.query(
        `SELECT a.id, a.opportunity_id, a.applicant_organization_id, a.status,
                a.selected_at, a.rejected_reason, a.created_at,
                CASE WHEN a.applicant_organization_id = $2 OR a.status = 'seleccionada'
                     THEN p.full_name END AS full_name,
                CASE WHEN a.applicant_organization_id = $2 OR a.status = 'seleccionada'
                     THEN a.motivation END AS motivation,
                org.legal_name AS applicant_organization_name
           FROM internship_application a
           JOIN person p        ON p.id = a.applicant_person_id
           JOIN organization org ON org.id = a.applicant_organization_id
          WHERE a.opportunity_id = $1
          ORDER BY a.created_at`,
        [opportunityId, ctx.organizationId],
      ),
    );
    /*
     * #323. Sin filas hay dos casos y antes se respondía igual a los dos, 200
     * con `[]`: la oportunidad existe y no tiene nada, o no existe —o es de otra
     * organización, que para quien pregunta es lo mismo—. La existencia se
     * mira AQUÍ, bajo el inquilino: es la RLS quien decide qué «existe», y por
     * eso lo ajeno y lo inexistente salen con el mismo 404. Se mira sólo cuando
     * no hay filas: quien ve alguna postulación ya tiene derecho a la lista, y
     * exigirle además ver el padre le quitaría una lectura que la política le da.
     */
    // El caso que lo hace necesario: quien registró una postulación la sigue
    // viendo cuando la oportunidad se cierra y deja de mostrársele.
    if (filas.length === 0) {
      const padre = rows(await t.query(`SELECT 1 FROM internship_opportunity WHERE id = $1`, [opportunityId]));
      if (padre.length === 0) noEncontrado("Esa oportunidad", QUE_HACER_CON_UN_LISTADO);
    }
    return filas;
  });

/** RF-007. */
export const crearAsignacion = async (
  tx: Tx,
  ctx: RequestContext,
  applicationId: string,
  input: { startsOn?: string; endsOn?: string; tutorMembershipId?: string },
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!input.startsOn) validacion("La asignación necesita la fecha en que empieza.");
    if (!esFecha(String(input.startsOn)) || !esFechaOVacia(input.endsOn)) {
      validacion("Las fechas de la asignación se escriben como aaaa-mm-dd.");
    }
    // Primero la postulación (404/409); después el tutor (400). Si se valida el
    // tutor antes, un id de postulación ajeno puede salir como 400 de tutor.
    const actual = await exigirPostulacionDeMiOportunidad(t, ctx, applicationId);
    let tutorId: string | null = null;
    if (input.tutorMembershipId != null && String(input.tutorMembershipId).trim() !== "") {
      if (!ES_UUID.test(String(input.tutorMembershipId))) {
        validacion(MENSAJE_TUTOR_AJENO);
      }
      // Oleada A: el tutor debe ser membresía vigente de quien PUBLICA (ctx).
      const tutor = rows(
        await t.query(
          `SELECT m.id
             FROM membership m
             JOIN vt_identity vi ON vi.id = m.vt_identity_id
             JOIN person p ON p.id = vi.person_id AND p.deactivated_at IS NULL
            WHERE m.id = $1
              AND m.organization_id = $2
              AND m.status = 'active'
              AND m.valid_from <= now()
              AND (m.valid_until IS NULL OR m.valid_until > now())`,
          [input.tutorMembershipId, ctx.organizationId],
        ),
      );
      if (tutor.length === 0) {
        validacion(MENSAJE_TUTOR_AJENO);
      }
      tutorId = String(input.tutorMembershipId);
    }
    if (actual.status !== "seleccionada") {
      // La clave foránea compuesta ya lo impide, pero reventaría con un 500 y el
      // nombre de la restricción dentro (B3 §32).
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Sólo se asigna a quien fue seleccionado. Selecciónalo primero: así queda " +
          "registrado quién lo decidió y cuándo.",
      );
    }

    // Una postulación, una asignación: lo impone la UNIQUE de 0019. Sin traducir,
    // la segunda asignación salía 500 (H-71-05, #284).
    const fila = rows(
      await traducirRestricciones(
        () =>
          t.query(
            `INSERT INTO internship_assignment
               (application_id, tutor_membership_id, starts_on, ends_on)
             VALUES ($1, $2, $3, $4) RETURNING *`,
            [applicationId, tutorId, input.startsOn, input.endsOn || null],
          ),
        {
          internship_assignment_unica: {
            mensaje:
              "Esa postulación ya tiene una asignación. Búscala en «Asignaciones» y registra " +
              "allí el seguimiento; si hay que cambiarla, ciérrala primero.",
          },
        },
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "InternshipAssigned",
      subjectType: "organization",
      subjectId: String(ctx.organizationId),
    });
    return fila!;
  });

const leerAsignacion = async (t: Tx, id: string): Promise<Row> => {
  // RLS ya acota a las dos partes: si se ve, se puede hacer seguimiento. La
  // institución que acompaña también evalúa, y por eso aquí NO se exige ser
  // quien publicó.
  const fila = rows(
    await t.query(`SELECT * FROM internship_assignment WHERE id = $1`, [id]),
  )[0];
  if (!fila) noEncontrado("Esa asignación");
  return fila!;
};

/** RF-008. Append-only: la base tampoco concede UPDATE sobre el seguimiento. */
export const registrarSeguimiento = async (
  tx: Tx,
  ctx: RequestContext,
  assignmentId: string,
  input: { occurredOn?: string; kind?: string; summary?: string; score?: number },
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const summary = String(input.summary ?? "").trim();
    if (summary.length < MIN_RESUMEN_SEGUIMIENTO) {
      validacion(
        `El seguimiento necesita decir qué se observó, en al menos ${MIN_RESUMEN_SEGUIMIENTO} caracteres.`,
      );
    }
    if (!input.occurredOn) validacion("Falta la fecha del seguimiento.");
    if (!esFecha(String(input.occurredOn))) {
      validacion("La fecha del seguimiento se escribe como aaaa-mm-dd.");
    }

    const kind = input.kind ?? "seguimiento";
    if (!(TIPOS_DE_SEGUIMIENTO as readonly string[]).includes(kind)) {
      validacion(`Tipo inválido. Válidos: ${TIPOS_DE_SEGUIMIENTO.join(", ")}.`);
    }
    if (input.score !== undefined && input.score !== null) {
      if (!Number.isInteger(input.score) || input.score < 1 || input.score > 7) {
        validacion("La nota va de 1 a 7.");
      }
    }

    const actual = await leerAsignacion(t, assignmentId);
    // Oleada A: no se aceptan seguimientos después del cierre.
    if (actual.status !== "en_curso") {
      throw new DomainError(ErrorCodes.CONFLICT, MENSAJE_SEGUIMIENTO_FUERA_DE_CURSO);
    }

    return rows(
      await t.query(
        `INSERT INTO internship_checkpoint
           (assignment_id, occurred_on, kind, summary, score, author)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
        [assignmentId, input.occurredOn, kind, summary, input.score ?? null, ctx.identityId],
      ),
    )[0]!;
  });

export const listarSeguimiento = async (
  tx: Tx,
  ctx: RequestContext,
  assignmentId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const filas = rows(
      await t.query(
        `SELECT * FROM internship_checkpoint WHERE assignment_id = $1 ORDER BY occurred_on`,
        [assignmentId],
      ),
    );
    // #323: mismo corte que en `listarPostulaciones`. La asignación «existe»
    // para las dos partes de su postulación y para nadie más (RLS).
    if (filas.length === 0) {
      const padre = rows(await t.query(`SELECT 1 FROM internship_assignment WHERE id = $1`, [assignmentId]));
      if (padre.length === 0) noEncontrado("Esa asignación", QUE_HACER_CON_UN_LISTADO);
    }
    return filas;
  });

export const cerrarAsignacion = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  estado: string,
  nota: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!(CIERRES_DE_ASIGNACION as readonly string[]).includes(estado)) {
      validacion(`Cierre inválido. Válidos: ${CIERRES_DE_ASIGNACION.join(", ")}.`);
    }
    const limpia = String(nota ?? "").trim();
    if (limpia.length < MIN_NOTA_CIERRE_PRACTICA) {
      validacion(
        `Cerrar una práctica necesita decir cómo terminó, en al menos ${MIN_NOTA_CIERRE_PRACTICA} ` +
          "caracteres: es lo que queda cuando alguien pida una referencia dentro de dos años.",
      );
    }
    const actual = await leerAsignacion(t, id);
    if (actual.status !== "en_curso") {
      throw new DomainError(ErrorCodes.CONFLICT, "Esa asignación ya está cerrada.");
    }

    // D7 / #481: la UI ya ocultaba el botón; la API ahora lo exige.
    const publicadora = rows(
      await t.query(
        `SELECT o.organization_id
           FROM internship_assignment s
           JOIN internship_application a ON a.id = s.application_id
           JOIN internship_opportunity o ON o.id = a.opportunity_id
          WHERE s.id = $1`,
        [id],
      ),
    )[0];
    if (!publicadora || String(publicadora.organization_id) !== ctx.organizationId) {
      throw new DomainError(ErrorCodes.AUTH_FORBIDDEN, MENSAJE_CIERRE_SOLO_PUBLICADOR);
    }

    return rows(
      await t.query(
        `UPDATE internship_assignment
            SET status = $2, closing_note = $3, updated_at = now()
          WHERE id = $1 RETURNING *`,
        [id, estado, limpia],
      ),
    )[0]!;
  });

export const listarAsignaciones = async (
  tx: Tx,
  ctx: RequestContext,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        // Oleada A: opportunity_id + ancla (columnas ya existentes) para la UI.
        `SELECT s.*, a.applicant_person_id, a.opportunity_id,
                p.full_name, o.title AS opportunity_title,
                o.subject_type, o.subject_id,
                o.organization_id AS publisher_organization_id
           FROM internship_assignment s
           JOIN internship_application a  ON a.id = s.application_id
           JOIN internship_opportunity o  ON o.id = a.opportunity_id
           JOIN person p                  ON p.id = a.applicant_person_id
          ORDER BY s.starts_on DESC`,
        [],
      ),
    ),
  );

/** #479 Modo C: la empresa registra a quien ya tomó (sin marketplace). */
export type RegistroEmpresaInput = {
  fullName?: string;
  startsOn?: string;
  endsOn?: string;
  motivation?: string;
  /** Vínculo mínimo opcional: organización universitaria conocida (no inventa matrícula). */
  universityOrganizationId?: string;
};

export const registrarAlumnoPorEmpresa = async (
  tx: Tx,
  ctx: RequestContext,
  opportunityId: string,
  input: RegistroEmpresaInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const politicas = await leerPoliticas(t);
    if (!politicas.allowCompanyRegister) {
      throw new DomainError(ErrorCodes.AUTH_FORBIDDEN, MENSAJE_CANAL_EMPRESA_APAGADO);
    }
    if (ctx.organizationKind !== "empresa") {
      throw new DomainError(
        ErrorCodes.AUTH_FORBIDDEN,
        "Sólo una empresa registra a un alumno ya tomado.",
      );
    }
    const oportunidad = await exigirOportunidadPropia(t, ctx, opportunityId);
    if (String(oportunidad.status) === "cerrada") {
      throw new DomainError(ErrorCodes.CONFLICT, "Esa oportunidad está cerrada.");
    }
    const fullName = String(input.fullName ?? "").trim();
    if (fullName.length < MIN_NOMBRE_ESTUDIANTE) {
      validacion(
        `Indica el nombre de la estudiante (al menos ${MIN_NOMBRE_ESTUDIANTE} caracteres).`,
      );
    }
    if (!input.startsOn || !esFecha(String(input.startsOn))) {
      validacion("Indica la fecha de inicio (aaaa-mm-dd).");
    }
    if (!esFechaOVacia(input.endsOn)) {
      validacion("La fecha de término se escribe como aaaa-mm-dd.");
    }

    // 0111: quien da de alta es la org postulante. En canal C la empresa
    // acompaña sin inventar matrícula universitaria (universityOrganizationId
    // sólo queda como nota de vínculo mínimo para el informe).
    const univId = String(input.universityOrganizationId ?? "").trim();
    let notaUniv = "";
    if (univId) {
      if (!ES_UUID.test(univId)) validacion("La universidad indicada no es válida.");
      const univ = rows(
        await t.query(`SELECT id, kind, legal_name FROM organization WHERE id = $1`, [univId]),
      )[0];
      if (!univ || String(univ.kind) !== "universidad") {
        validacion("La universidad indicada no es válida.");
      } else {
        if (!politicas.openMarketWithoutFramework) {
          const ok = await hayMarcoVigente(t, univId, String(ctx.organizationId));
          if (!ok) {
            throw new DomainError(
              ErrorCodes.VALIDATION_FAILED,
              "Sin marco vigente con esa universidad no se puede anclar el registro.",
            );
          }
        }
        notaUniv = ` Universidad de referencia: ${univ.legal_name ?? univId}.`;
      }
    }
    const applicantOrgId = String(ctx.organizationId);

    const persona = rows(
      await t.query(`INSERT INTO person (full_name) VALUES ($1) RETURNING id`, [fullName]),
    )[0];
    const personId = String(persona!.id);

    // 0111: el alta nace como `postulada`; la selección es acto de quien publica.
    // En canal C la empresa es ambas partes.
    const appInsert = rows(
      await traducirRestricciones(
        () =>
          withIdentityContext(t, String(ctx.identityId ?? ""), (ti) =>
            ti.query(
              `INSERT INTO internship_application
                 (opportunity_id, applicant_person_id, applicant_organization_id,
                  registered_by, motivation)
               VALUES ($1, $2, $3, $4, $5)
               RETURNING *`,
              [
                opportunityId,
                personId,
                applicantOrgId,
                ctx.identityId,
                (input.motivation?.trim() ||
                  "Registro directo por la empresa (canal C).") + notaUniv,
              ],
            ),
          ),
        { internship_application_unica: { mensaje: MENSAJE_YA_POSTULASTE } },
      ),
    )[0];
    const app = rows(
      await withIdentityContext(t, String(ctx.identityId ?? ""), (ti) =>
        ti.query(
          `UPDATE internship_application
              SET status = 'seleccionada', selected_by = $2, selected_at = now(),
                  updated_at = now()
            WHERE id = $1 RETURNING *`,
          [appInsert!.id, ctx.identityId],
        ),
      ),
    )[0];
    if (!app) {
      throw new DomainError(ErrorCodes.CONFLICT, "No se pudo seleccionar el registro directo.");
    }

    const assignment = rows(
      await traducirRestricciones(
        () =>
          t.query(
            `INSERT INTO internship_assignment
               (application_id, starts_on, ends_on)
             VALUES ($1, $2, $3) RETURNING *`,
            [app.id, input.startsOn, input.endsOn || null],
          ),
        {
          internship_assignment_unica: {
            mensaje: "Esa persona ya tiene una asignación en esta oportunidad.",
          },
        },
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "InternshipAssigned",
      subjectType: "organization",
      subjectId: String(ctx.organizationId),
    });
    return {
      ...assignment,
      application_id: app!.id,
      applicant_person_id: personId,
      full_name: fullName,
      opportunity_id: opportunityId,
      opportunity_title: oportunidad.title,
      publisher_organization_id: ctx.organizationId,
    };
  });

/**
 * #480 Modo A: la persona de la sesión solicita (flag allow_student_apply).
 * Debe tener inscripción disponible en la universidad activa (D14 / 0141).
 */
export const postularComoEstudiante = async (
  tx: Tx,
  ctx: RequestContext,
  opportunityId: string,
  input: { motivation?: string; enrollmentId?: string },
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const politicas = await leerPoliticas(t);
    if (!politicas.allowStudentApply) {
      throw new DomainError(ErrorCodes.AUTH_FORBIDDEN, MENSAJE_CANAL_ESTUDIANTE_APAGADO);
    }
    if (ctx.organizationKind !== "universidad" || !ctx.identityId || !ctx.organizationId) {
      throw new DomainError(
        ErrorCodes.AUTH_FORBIDDEN,
        "La solicitud directa del estudiante se hace desde el contexto de su universidad.",
      );
    }
    const yo = rows(
      await t.query(
        `SELECT vi.person_id
           FROM vt_identity vi
           JOIN person p ON p.id = vi.person_id AND p.deactivated_at IS NULL
          WHERE vi.id = $1`,
        [ctx.identityId],
      ),
    )[0];
    if (!yo?.person_id) {
      throw new DomainError(
        ErrorCodes.AUTH_FORBIDDEN,
        "Tu cuenta no tiene una persona asociada para postular.",
      );
    }
    const postulante = String(yo.person_id);

    // Inscripción propia (D14): la persona de la sesión, disponible, con consentimiento.
    let enrollmentId = String(input.enrollmentId ?? "").trim();
    if (enrollmentId && !ES_UUID.test(enrollmentId)) {
      validacion("La inscripción indicada no es válida.");
    }
    const inscrita = rows(
      await t.query(
        enrollmentId
          ? `SELECT id, person_id, organization_id, status, consent_recorded_at
               FROM student_enrollment WHERE id = $1`
          : `SELECT id, person_id, organization_id, status, consent_recorded_at
               FROM student_enrollment
              WHERE person_id = $1 AND organization_id = $2 AND status = 'disponible'
                AND consent_recorded_at IS NOT NULL
              ORDER BY created_at DESC LIMIT 1`,
        enrollmentId ? [enrollmentId] : [postulante, ctx.organizationId],
      ),
    )[0];
    if (
      !inscrita ||
      String(inscrita.person_id) !== postulante ||
      String(inscrita.organization_id) !== ctx.organizationId ||
      String(inscrita.status) !== "disponible" ||
      !inscrita.consent_recorded_at
    ) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Necesitas una inscripción disponible de tu universidad (con consentimiento) para solicitar.",
      );
    }

    const oportunidad = rows(
      await t.query(`SELECT * FROM internship_opportunity WHERE id = $1`, [opportunityId]),
    )[0];
    if (!oportunidad) return noEncontrado("Esa oportunidad");
    if (oportunidad.status !== "publicada") {
      throw new DomainError(ErrorCodes.CONFLICT, "Esa oportunidad todavía no está publicada.");
    }
    const cierre = dia(oportunidad.applications_close_on);
    if (cierre && cierre < hoy()) {
      throw new DomainError(ErrorCodes.CONFLICT, `El plazo para postular cerró el ${cierre}.`);
    }

    if (oportunidad.framework_id) {
      await exigirMarcoSiDirigida(t, String(oportunidad.framework_id));
    } else if (!politicas.openMarketWithoutFramework) {
      const ok = await hayMarcoVigente(
        t,
        String(ctx.organizationId),
        String(oportunidad.organization_id),
      );
      if (!ok) {
        throw new DomainError(
          ErrorCodes.AUTH_FORBIDDEN,
          "Esa oportunidad exige un marco de prácticas vigente con tu universidad.",
        );
      }
    }

    const yaEsta = rows(
      await t.query(
        `SELECT 1 FROM internship_application
          WHERE opportunity_id = $1 AND applicant_person_id = $2`,
        [opportunityId, postulante],
      ),
    );
    if (yaEsta.length > 0) {
      throw new DomainError(ErrorCodes.CONFLICT, MENSAJE_YA_POSTULASTE);
    }

    const fila = rows(
      await traducirRestricciones(
        () =>
          withIdentityContext(t, String(ctx.identityId ?? ""), (ti) =>
            ti.query(
              `INSERT INTO internship_application
                 (opportunity_id, applicant_person_id, applicant_organization_id,
                  registered_by, motivation)
               VALUES ($1, $2, $3, $4, $5)
               RETURNING *`,
              [
                opportunityId,
                postulante,
                ctx.organizationId,
                ctx.identityId,
                input.motivation ?? null,
              ],
            ),
          ),
        { internship_application_unica: { mensaje: MENSAJE_YA_POSTULASTE } },
      ),
    )[0];
    return fila!;
  });
