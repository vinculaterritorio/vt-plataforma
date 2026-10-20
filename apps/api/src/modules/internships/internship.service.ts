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
 * Desde #364 (14-10-2026) la persona ya no viene del cuerpo: el API la tomaba
 * sin mirar pertenencia ni consentimiento. Y desde #314 grupo 2 (decisión del
 * dueño D-20.1, 20-10-2026, «Postula la universidad») postula un gestor
 * institucional de una universidad, a SU estudiante, que figura por el nombre
 * que escribe su universidad (`applicant_label`, migración 0118): no hay
 * `person` detrás. Ver `registrarPostulacion` y `retirarPostulacion`.
 */
import type { RequestContext } from "@vt/contracts";
import {
  DomainError,
  ErrorCodes,
  MAX_NOMBRE_ESTUDIANTE,
  MIN_MOTIVO_DESCARTE_POSTULACION,
  MIN_NOMBRE_ESTUDIANTE,
  MIN_NOTA_CIERRE_PRACTICA,
  MIN_RESUMEN_SEGUIMIENTO,
} from "@vt/contracts";
import { withIdentityContext, withTenantContext, type Tx } from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";
import { esFecha, esFechaOVacia } from "../../common/fecha";
import { ES_UUID } from "../../common/uuid";
import { traducirRestricciones } from "../../common/errores-pg";
import { impedimentoParaPostular, mensajeDeNoPostular } from "../../common/quien-postula-a-practicas";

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
    if (input.subjectType && !["challenge", "project"].includes(input.subjectType)) {
      validacion("Sólo se puede colgar de un desafío o de un proyecto.");
    }

    const fila = rows(
      await t.query(
        `INSERT INTO internship_opportunity
           (organization_id, created_by, kind, title, description, vacancies,
            starts_on, ends_on, subject_type, subject_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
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
          input.subjectType ?? null,
          input.subjectId ?? null,
        ],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "InternshipOpportunityCreated",
      subjectType: input.subjectType ?? "organization",
      subjectId: String(input.subjectId ?? ctx.organizationId),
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
/** Cuantas hay EN TOTAL, que es lo que una pagina llena no dice. */
export const contarOportunidades = async (tx: Tx, ctx: RequestContext): Promise<number> =>
  withTenantContext(tx, ctx, async (t) => {
    const fila = rows(
      await t.query(`SELECT count(*)::int AS n FROM internship_opportunity`, []),
    )[0] as { n?: number } | undefined;
    return Number(fila?.n ?? 0);
  });

/*
 * Acotado desde el 12-09-2026. El frontend YA mandaba `limit` —via `conTope`—
 * y este endpoint lo IGNORABA: la pantalla creia estar acotando y no lo estaba.
 * Medido sobre los siete servicios que mandan tope: cinco no lo leian.
 */
export const listarOportunidades = async (
  tx: Tx,
  ctx: RequestContext,
  opciones: { limite: number; desplazamiento: number } = { limite: 100, desplazamiento: 0 },
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT o.*, org.legal_name AS organization_name
           FROM internship_opportunity o
           JOIN organization org ON org.id = o.organization_id
          -- Desempate por id: ver capability.service. Sin el, paginar repite filas.
          ORDER BY o.applications_close_on NULLS LAST, o.title, o.id
          LIMIT $1 OFFSET $2`,
        [opciones.limite, opciones.desplazamiento],
      ),
    ),
  );

/**
 * Lo que admite el alta de una postulación (#314 g2, D-20.1): el nombre de la
 * persona estudiante y, si se quiere, la motivación. `applicantPersonId`
 * figura SÓLO para poder rechazarlo con nombre (#364): ver `registrarPostulacion`.
 */
export interface PostulacionInput {
  applicantName?: unknown;
  motivation?: unknown;
  applicantPersonId?: unknown;
}

/** #364. Qué pasó y qué hacer, sin nombrar el campo ni el identificador. */
export const MENSAJE_POSTULANTE_EN_EL_CUERPO =
  "La persona estudiante se indica por su nombre, no eligiendo a una persona de la plataforma. " +
  "Envía la postulación con su nombre escrito.";

/** Descartar o retirar una postulación que ya tiene práctica asignada (CONTRA de la 0111, H2). */
export const MENSAJE_POSTULACION_ASIGNADA =
  "Esa postulación ya tiene una práctica asignada: ciérrala primero desde Asignaciones.";

/**
 * #364. El MISMO texto para las tres causas —la identidad no tiene persona, la
 * persona está deshabilitada o la membresía del contexto no está vigente en
 * esta organización—: decir cuál sería contar algo de la cuenta a quien quizá
 * no es su dueño.
 */
export const MENSAJE_SESION_SIN_POSTULANTE =
  "No pudimos confirmar que esta sesión sea de una persona con una membresía vigente " +
  "en la organización activa, así que no puede postular. Vuelve a elegir tu " +
  "organización o entra de nuevo; si sigue pasando, avisa a la administración de la plataforma.";

export const MENSAJE_NOMBRE_DE_ESTUDIANTE =
  `Escribe el nombre de la persona estudiante que postulas (de ${MIN_NOMBRE_ESTUDIANTE} a ` +
  `${MAX_NOMBRE_ESTUDIANTE} caracteres). La empresa lo verá sólo si la selecciona.`;

export const MENSAJE_YA_POSTULADA =
  "Tu universidad ya postuló a una persona con ese nombre a esta oportunidad. Si son dos " +
  "personas distintas, escribe el nombre completo de la segunda (con su segundo apellido) " +
  "para distinguirlas.";

export const MENSAJE_OPORTUNIDAD_PROPIA =
  "Esa oportunidad la publicó tu propia organización: se postula a las que publican otras. " +
  "Si quieres asignarla a alguien de tu universidad, hazlo fuera de la postulación.";

/** El nombre tal como se guarda: sin espacios en los extremos ni repetidos. */
export const normalizarNombre = (v: unknown): string =>
  typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "";

/**
 * Que quien tiene la sesión es una persona habilitada con membresía vigente en
 * la organización del contexto. Todo sale de `ctx` —identidad y membresía las
 * fija el servidor desde la cookie (ADR-026)—, nunca de la petición.
 *
 * `vt_identity` y `person` no llevan RLS (medido el 14-10-2026 sobre una base
 * construida desde cero: `relrowsecurity = false` en las dos), así que el
 * filtro por la identidad de la sesión ES la barrera. `membership` sí la lleva
 * (0075): bajo el inquilino sólo se leen las de la organización activa.
 */
const sesionConMembresiaVigente = async (t: Tx, ctx: RequestContext): Promise<boolean> => {
  if (!ES_UUID.test(String(ctx.identityId ?? "")) || !ES_UUID.test(String(ctx.membershipId ?? ""))) {
    return false;
  }
  const fila = rows(
    await t.query(
      `SELECT 1
         FROM vt_identity vi
         JOIN person p     ON p.id = vi.person_id AND p.deactivated_at IS NULL
         JOIN membership m ON m.vt_identity_id = vi.id
        WHERE vi.id = $1
          AND m.id = $2
          AND m.organization_id = $3
          AND m.status = 'active'
          AND m.valid_from <= now()
          AND (m.valid_until IS NULL OR m.valid_until > now())`,
      [ctx.identityId, ctx.membershipId, ctx.organizationId],
    ),
  )[0];
  return Boolean(fila);
};

/** Rol y tipo (D-20.1), dicho con la misma frase que el guard. */
const exigirQuePostule = (ctx: RequestContext): void => {
  const impedimento = impedimentoParaPostular(ctx);
  if (impedimento) throw new DomainError(ErrorCodes.AUTH_FORBIDDEN, mensajeDeNoPostular(impedimento));
};

/**
 * RF-005 · #314 grupo 2, decisión del dueño D-20.1 («Postula la universidad»).
 *
 * Un gestor institucional de una universidad (`exigirQuePostule`; también lo
 * comprueba el guard) postula a SU estudiante, que figura por el nombre que
 * escribe (`applicant_label`, 0118): la estudiante no tiene cuenta y no se le
 * inventa una `person`. La postulante es la organización del CONTEXTO
 * (ADR-026) y el alta la firma la identidad de la sesión (`registered_by`,
 * 0111).
 *
 * Un cuerpo que trae `applicantPersonId` se sigue rechazando con 400 (#364),
 * aunque nombre a la propia persona, y antes de leer nada: ignorarlo en
 * silencio haría creer al cliente que registró a la persona que nombró.
 *
 * El orden de las respuestas: 400 por la forma del cuerpo (no depende de nada
 * de la base) → 403 por la sesión → 404 si la oportunidad no se ve → 409 si es
 * propia, no está publicada, cerró el plazo o ese nombre ya está postulado.
 */
export const registrarPostulacion = async (
  tx: Tx,
  ctx: RequestContext,
  opportunityId: string,
  input: PostulacionInput,
): Promise<Row> => {
  exigirQuePostule(ctx);
  // CONTRA de #364: un cuerpo que no es un objeto plano (un array, por
  // ejemplo `[{"applicantPersonId":…}]`) no cumple el contrato y se rechaza,
  // en vez de ignorarse en silencio.
  if (input != null && (typeof input !== "object" || Array.isArray(input))) {
    validacion("El cuerpo de la postulación tiene que ser un objeto con el nombre de la persona estudiante y, si quieres, la motivación.");
  }
  if (input && Object.prototype.hasOwnProperty.call(input, "applicantPersonId")) {
    throw new DomainError(ErrorCodes.VALIDATION_FAILED, MENSAJE_POSTULANTE_EN_EL_CUERPO, [
      { field: "applicantPersonId" },
    ]);
  }
  const nombre = normalizarNombre(input?.applicantName);
  if (nombre.length < MIN_NOMBRE_ESTUDIANTE || nombre.length > MAX_NOMBRE_ESTUDIANTE) {
    throw new DomainError(ErrorCodes.VALIDATION_FAILED, MENSAJE_NOMBRE_DE_ESTUDIANTE, [
      { field: "applicantName" },
    ]);
  }
  if (input?.motivation != null && typeof input.motivation !== "string") {
    throw new DomainError(ErrorCodes.VALIDATION_FAILED, "La motivación se escribe como texto.", [
      { field: "motivation" },
    ]);
  }
  const motivacion = typeof input?.motivation === "string" && input.motivation.trim()
    ? input.motivation.trim()
    : null;

  return withTenantContext(tx, ctx, async (t) => {
    // Primero quién pregunta, y después por qué: la respuesta a una sesión sin
    // membresía vigente no depende de la oportunidad que nombre.
    if (!(await sesionConMembresiaVigente(t, ctx))) {
      throw new DomainError(ErrorCodes.AUTH_FORBIDDEN, MENSAJE_SESION_SIN_POSTULANTE);
    }

    // Bajo el inquilino: la RLS decide qué oportunidad se ve. Una en borrador
    // de otra organización y una inexistente dan el mismo 404.
    const oportunidad = rows(
      await t.query(`SELECT * FROM internship_opportunity WHERE id = $1`, [opportunityId]),
    )[0];
    if (!oportunidad) noEncontrado("Esa oportunidad");

    if (String(oportunidad!.organization_id) === ctx.organizationId) {
      throw new DomainError(ErrorCodes.CONFLICT, MENSAJE_OPORTUNIDAD_PROPIA);
    }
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

    // La UNIQUE parcial de la 0118 (`internship_application_nombre_unico`) es
    // la que lo impide de verdad, también con dos altas a la vez; la consulta
    // previa sólo da el 409 sin pasar por el error del motor.
    const yaEsta = rows(
      await t.query(
        `SELECT 1 FROM internship_application
          WHERE opportunity_id = $1 AND applicant_organization_id = $2
            AND applicant_label IS NOT NULL
            AND lower(regexp_replace(btrim(applicant_label), '\\s+', ' ', 'g')) = lower($3)`,
        [opportunityId, ctx.organizationId, nombre],
      ),
    );
    if (yaEsta.length > 0) throw new DomainError(ErrorCodes.CONFLICT, MENSAJE_YA_POSTULADA);

    // 0111: el alta la firma la identidad de la SESIÓN (`registered_by =
    // vt_current_identity()`); se fija aquí, en la misma transacción.
    const fila = rows(
      await traducirRestricciones(
        () =>
          withIdentityContext(t, String(ctx.identityId ?? ""), (ti) => ti.query(
            `INSERT INTO internship_application
               (opportunity_id, applicant_person_id, applicant_label, applicant_organization_id,
                registered_by, motivation)
             VALUES ($1, NULL, $2, $3, $4, $5)
             RETURNING *`,
            [
              opportunityId,
              nombre, // lo escribe la universidad (D-20.1); ninguna `person`
              ctx.organizationId, // de ctx, nunca del cuerpo
              ctx.identityId,
              motivacion,
            ],
          )),
        { internship_application_nombre_unico: { mensaje: MENSAJE_YA_POSTULADA } },
      ),
    )[0];

    // Sin PII: el identificador de la postulación y nada de su contenido.
    await registrarEvento(t, ctx, {
      eventType: "InternshipApplicationSubmitted",
      subjectType: "internship_opportunity",
      subjectId: opportunityId,
      detail: { applicationId: String(fila!.id) },
    });
    return fila!;
  });
};

/**
 * La postulante se retira (#314 g2; acta del 15-10, §2: «retirarse
 * anonimiza», Ley 21.719). Sólo la organización postulante, desde `postulada`
 * o `seleccionada` sin práctica asignada. En la MISMA escritura se borran la
 * persona, el nombre y la motivación: la 0118 lo admite sólo así, sólo a NULL
 * y sólo para la postulante. Lo que queda es que hubo una postulación
 * retirada, sin saber de quién.
 *
 * Una postulación ajena —o de una oportunidad que no se ve— da el mismo 404
 * que una inexistente.
 */
export const retirarPostulacion = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row> => {
  exigirQuePostule(ctx);
  return withTenantContext(tx, ctx, async (t) => {
    const actual = rows(
      await t.query(`SELECT * FROM internship_application WHERE id = $1`, [id]),
    )[0];
    if (!actual || String(actual.applicant_organization_id) !== ctx.organizationId) {
      noEncontrado("Esa postulación");
    }
    if (actual!.status !== "postulada" && actual!.status !== "seleccionada") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        `Esa postulación está «${actual!.status}»: sólo se retira una que sigue en pie.`,
      );
    }
    const asignada = rows(
      await t.query(`SELECT 1 FROM internship_assignment WHERE application_id = $1`, [id]),
    );
    if (asignada.length > 0) throw new DomainError(ErrorCodes.CONFLICT, MENSAJE_POSTULACION_ASIGNADA);

    const fila = rows(
      await t.query(
        `UPDATE internship_application
            SET status = 'retirada', selected_by = NULL, selected_at = NULL, rejected_reason = NULL,
                applicant_person_id = NULL, applicant_label = NULL, motivation = NULL,
                updated_at = now()
          WHERE id = $1 RETURNING *`,
        [id],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "InternshipApplicationWithdrawn",
      subjectType: "internship_application",
      subjectId: id,
    });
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
                     THEN COALESCE(a.applicant_label, p.full_name) END AS full_name,
                CASE WHEN a.applicant_organization_id = $2 OR a.status = 'seleccionada'
                     THEN a.motivation END AS motivation,
                org.legal_name AS applicant_organization_name
           FROM internship_application a
           -- 0118: una postulación de universidad no tiene persona (la
           -- estudiante va por su nombre), y una retirada se anonimiza.
           LEFT JOIN person p   ON p.id = a.applicant_person_id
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
    if (input.tutorMembershipId != null && !ES_UUID.test(String(input.tutorMembershipId))) {
      validacion("La persona tutora no es válida: elígela de la lista de tu organización.");
    }
    const actual = await exigirPostulacionDeMiOportunidad(t, ctx, applicationId);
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
            [applicationId, input.tutorMembershipId ?? null, input.startsOn, input.endsOn || null],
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

    await leerAsignacion(t, assignmentId);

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
        `SELECT s.*, a.applicant_person_id, COALESCE(a.applicant_label, p.full_name) AS full_name,
                o.title AS opportunity_title
           FROM internship_assignment s
           JOIN internship_application a  ON a.id = s.application_id
           JOIN internship_opportunity o  ON o.id = a.opportunity_id
           LEFT JOIN person p             ON p.id = a.applicant_person_id
          ORDER BY s.starts_on DESC`,
        [],
      ),
    ),
  );
