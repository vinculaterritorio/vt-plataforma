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
 * «estudiante». Hoy la postulación la registra la institución a nombre de la
 * persona, y por eso `registered_by` sale del contexto. Ver la cabecera de la
 * migración 0019 y la decisión 5 de gobernanza/DECISIONES_PENDIENTES.
 *
 * Desde #364 (concilio del 14-10-2026) la PERSONA postulante también sale del
 * contexto: es la de la sesión. Antes venía del cuerpo y bastaba con que
 * existiera, lo que permitía postular a nombre de cualquiera. Quién postula en
 * el producto sigue abierto (#314, grupo 2).
 */
import type { RequestContext } from "@vt/contracts";
import {
  DomainError,
  ErrorCodes,
  MIN_MOTIVO_DESCARTE_POSTULACION,
  MIN_NOTA_CIERRE_PRACTICA,
  MIN_RESUMEN_SEGUIMIENTO,
} from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";
import { esFecha, esFechaOVacia } from "../../common/fecha";
import { ES_UUID } from "../../common/uuid";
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
    return fila!;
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
    return fila!;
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
        `SELECT o.*, org.legal_name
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
 * #364. La frase para una sesión que no identifica a una persona: una sesión de
 * verdad siempre la trae (`vt_identity.person_id` es NOT NULL); esto es para
 * quien llegue sin una, en vez de un 500. Mismo patrón que las respuestas a una
 * invitación (P8, `match.service.ts`).
 */
const SIN_PERSONA_EN_LA_SESION =
  "No se pudo registrar la postulación porque tu sesión no identifica a una persona. " +
  "Vuelve a iniciar sesión e inténtalo de nuevo.";

/**
 * #364. Lo que se le dice a quien manda un `applicantPersonId` que no es el de
 * la persona de la sesión: de otra persona o con otra forma (un número, una
 * lista). Es la MISMA frase para una persona de otra organización, una de la
 * suya, una sin cuenta, un id que no existe o un valor mal formado: `person` no
 * lleva RLS, y una respuesta distinta por caso convertiría esta ruta en un
 * sondeo de quién existe. Por eso no afirma «otra persona»: vale para los dos.
 */
const POSTULA_LA_PERSONA_DE_LA_SESION =
  "La postulación la hace la persona de la sesión, y el campo de la persona que postula no corresponde a ella. " +
  "Envíala sin ese campo, o pide a quien quiere postular que lo haga con su propia sesión.";

/**
 * #364 (H-2 del CONTRA). Una persona postula UNA vez a cada oportunidad
 * (`internship_application_unica`, 0019), aunque tenga membresías en dos
 * organizaciones. Desde la segunda organización la postulación de la primera no
 * se ve (RLS, RF-009), así que la comprobación previa no la encuentra y es la
 * base quien rechaza: esta frase evita el 500 y no nombra a la otra
 * organización ni a nadie más que a quien postula.
 */
const YA_POSTULASTE =
  "Ya postulaste a esta oportunidad; una persona postula una sola vez, aunque pertenezca a más de una organización.";

/**
 * #364 (H-3 del CONTRA). La forma de `applicantPersonId` es la del contrato
 * (`string`, uuid). Devuelve `null` si se omitió —ausente, `null`, `""` o sólo
 * espacios— y el texto normalizado si es un texto. Cualquier otro tipo (número,
 * booleano, objeto, lista) es `false`: no se compara, se rechaza. Sin esto,
 * `String([propio]) === propio` dejaba pasar una lista.
 */
const personaDelCuerpo = (valor: unknown): string | null | false => {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== "string") return false;
  const texto = valor.trim().toLowerCase();
  return texto === "" ? null : texto;
};

/**
 * La persona de la sesión: `vt_identity.person_id` de `ctx.identityId`. Sale
 * SIEMPRE del contexto, nunca del cuerpo (ADR-026). Con un identificador que no
 * es uuid, PostgreSQL reventaría al convertirlo (22P02) y saldría un 500; por eso
 * se mira antes. `vt_identity` no lleva RLS y aquí sólo se lee la fila propia.
 */
const personaDeLaSesion = async (t: Tx, ctx: RequestContext): Promise<string> => {
  const identidad = String(ctx.identityId ?? "");
  const fila = ES_UUID.test(identidad)
    ? rows(await t.query(`SELECT person_id FROM vt_identity WHERE id = $1`, [identidad]))[0]
    : undefined;
  if (!fila?.person_id) {
    throw new DomainError(ErrorCodes.AUTH_REQUIRED, SIN_PERSONA_EN_LA_SESION);
  }
  return String(fila.person_id);
};

/**
 * RF-005. Postula LA PERSONA DE LA SESIÓN, a nombre de la organización del
 * contexto (#364, concilio del 14-10-2026). Hasta #364 la persona venía del
 * cuerpo y sólo se comprobaba que existiera: cualquiera con `internship.apply`
 * postulaba en nombre de cualquier persona, también de otra organización.
 *
 * `applicantPersonId` se admite sólo si es la persona de la sesión
 * (compatibilidad); otro valor es 400 sin escribir nada. Quién postula en el
 * producto —la institución a nombre de su estudiante, o la estudiante con su
 * propio rol— sigue sin decidir (#314, grupo 2, y la cabecera de este archivo):
 * esto sólo cierra la suplantación.
 */
export const registrarPostulacion = async (
  tx: Tx,
  ctx: RequestContext,
  opportunityId: string,
  input: { applicantPersonId?: unknown; motivation?: string },
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const persona = await personaDeLaSesion(t, ctx);
    const delCuerpo = personaDelCuerpo(input.applicantPersonId);
    if (delCuerpo === false || (delCuerpo !== null && delCuerpo !== persona.toLowerCase())) {
      throw new DomainError(ErrorCodes.VALIDATION_FAILED, POSTULA_LA_PERSONA_DE_LA_SESION, [
        { field: "applicantPersonId" },
      ]);
    }

    const oportunidad = rows(
      await t.query(`SELECT * FROM internship_opportunity WHERE id = $1`, [opportunityId]),
    )[0];
    if (!oportunidad) noEncontrado("Esa oportunidad");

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
        [opportunityId, persona],
      ),
    );
    if (yaEsta.length > 0) {
      throw new DomainError(ErrorCodes.CONFLICT, YA_POSTULASTE);
    }

    // La comprobación de arriba sólo ve lo que RLS deja ver: la postulación que
    // la misma persona hizo desde OTRA de sus organizaciones la rechaza la base.
    const fila = rows(
      await traducirRestricciones(
        () =>
          t.query(
            `INSERT INTO internship_application
               (opportunity_id, applicant_person_id, applicant_organization_id,
                registered_by, motivation)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING *`,
            [
              opportunityId,
              persona, // la persona de la sesión, nunca la del cuerpo (#364)
              ctx.organizationId, // quien registra, de ctx
              ctx.identityId,
              input.motivation ?? null,
            ],
          ),
        { internship_application_unica: { mensaje: YA_POSTULASTE, codigo: ErrorCodes.CONFLICT } },
      ),
    )[0];
    return fila!;
  });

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

    const fila = rows(
      await t.query(
        `UPDATE internship_application
            SET status = 'seleccionada', selected_by = $2, selected_at = now(),
                rejected_reason = NULL, updated_at = now()
          WHERE id = $1 RETURNING *`,
        [id, ctx.identityId],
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
    await exigirPostulacionDeMiOportunidad(t, ctx, id);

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
    const filas = rows(
      await t.query(
        `SELECT a.*, p.full_name, org.legal_name AS applicant_organization_name
           FROM internship_application a
           JOIN person p        ON p.id = a.applicant_person_id
           JOIN organization org ON org.id = a.applicant_organization_id
          WHERE a.opportunity_id = $1
          ORDER BY a.created_at`,
        [opportunityId],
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
        `SELECT s.*, a.applicant_person_id, p.full_name, o.title AS opportunity_title
           FROM internship_assignment s
           JOIN internship_application a  ON a.id = s.application_id
           JOIN internship_opportunity o  ON o.id = a.opportunity_id
           JOIN person p                  ON p.id = a.applicant_person_id
          ORDER BY s.starts_on DESC`,
        [],
      ),
    ),
  );
