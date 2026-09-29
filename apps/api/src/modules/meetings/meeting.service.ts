/**
 * Servicio de dominio Reuniones — M09 (VT-M09-RF-001 a RF-009).
 * DDL: db/migrations/0016_reuniones_y_acuerdos.sql.
 *
 * ------------------------------------------------------------------ EL CONTROL
 *
 * **El sistema nunca revela un nombre que quien pregunta no supiera ya.**
 *
 * No lo pide ningún requisito con esas palabras, y aun así es lo más importante
 * de este módulo. `membership` y `person` NO están bajo RLS —son el plano de
 * identidad global, ADR-045—. Si una organización pudiera añadir cualquier
 * `membership_id` como participante de una reunión suya y luego listar
 * participantes, tendría un traductor de identificadores a nombres: prueba
 * uuids, lee nombres, y `membership` además revela afiliación laboral (CL-2,
 * `data/privacidad.md`).
 *
 * Por eso una membresía sólo entra si YA era alcanzable: la organización que
 * minuta, o —cuando la reunión cuelga de un proyecto— las que participan de ese
 * proyecto. Es el mismo conjunto que `listarCandidatos` de M05, por el mismo
 * motivo.
 *
 * Y para todos los demás está `external_label`: un nombre que quien minuta
 * ESCRIBE porque ya lo sabía, no uno que el sistema le entrega. Esa es toda la
 * diferencia, y es la razón de que el campo exista.
 */
import { comoDia } from "../../bandeja/pendiente";
import type { RequestContext } from "@vt/contracts";
import {
  DomainError,
  ErrorCodes,
  MIN_ACTA,
  MIN_ACUERDO,
  MIN_ETIQUETA_PARTICIPANTE,
} from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";
import { isUuid } from "../../db/membership.repository";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

export const MODALIDADES = ["presencial", "remota", "mixta"] as const;
export const TIPOS_DE_SUJETO = ["need", "challenge", "project"] as const;
export const PAPELES_DE_PARTICIPANTE = [
  "convoca",
  "asistente",
  "invitado",
  "contraparte",
] as const;
export const ESTADOS_DE_ACUERDO = [
  "abierto",
  "cumplido",
  "incumplido",
  "cancelado",
] as const;

/** Sólo dos, y por lo mismo que en 0013: no hay modelo de región. */
export const VISIBILIDADES = ["institucional", "participantes"] as const;

/**
 * Nombre de tabla por tipo de sujeto. Sale de este mapa y NUNCA de la petición:
 * interpolar `subject_type` en el SQL dejaría elegir la tabla a quien llama.
 */
const TABLA_DE_SUJETO: Record<string, string> = {
  need: "need",
  challenge: "challenge",
  project: "project",
};

/*
 * Los mínimos del acuerdo, del acta y del nombre de un participante sin
 * membresía viven en `@vt/contracts` (#280).
 */

export interface ReunionInput {
  title?: string;
  heldAt?: string;
  modality?: string;
  place?: string;
  subjectType?: string;
  subjectId?: string;
  visibility?: string;
}

export interface ParticipanteInput {
  membershipId?: string;
  externalLabel?: string;
  role?: string;
  attended?: boolean;
}

export interface AcuerdoInput {
  description?: string;
  assigneeMembershipId?: string;
  dueOn?: string;
}

const validacion = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensaje);
};

const noEncontrada = (que: string): never => {
  throw new DomainError(ErrorCodes.NOT_FOUND, `${que} no existe o no está disponible.`);
};

/**
 * ------------------------------------------------------------------- RF-007
 *
 * **`visibility` impone un límite o no debería existir.**
 *
 * RLS separa organizaciones y nada más: `organization_id = vt_current_org()`.
 * Con eso, una reunión marcada 'participantes' la leía —acta incluida—
 * cualquier colega de la organización que no hubiera estado en ella. Medido el
 * 05-09-2026 con dos cuentas de UnACh.
 *
 * La migración 0013 ya había nombrado este error y jurado no repetirlo: «Ese
 * error ya está en el repositorio y conviene nombrarlo: `need.visibility` y
 * `challenge.visibility` […] la política RLS de ambas tablas ignora el campo
 * por completo. Hoy son decoración. **Aquí no.**» Y 0016 lo repitió.
 *
 * Quién alcanza una reunión reservada: quien la registró y quien figura como
 * participante con su membresía. Nadie más de la organización.
 *
 * Los `external_label` no entran porque no son cuentas: no hay a quién dejar
 * pasar. Y el registrador entra siempre porque, si no, se puede crear una
 * reunión y perderla en el mismo gesto.
 *
 * No va en RLS —donde estaría mejor— porque la política tendría que leer
 * `vt.identity_id`, que hoy no se fija en la sesión de base de datos: sólo se
 * fija la organización. Cambiarlo es tocar `withTenantContext`, que es de
 * todos. Queda anotado.
 */
const alcanzable = (alias: string, ident: number) => `(
    ${alias}.visibility <> 'participantes'
    OR ${alias}.created_by = $${ident}
    OR EXISTS (SELECT 1
                 FROM meeting_participant mp
                 JOIN membership mb ON mb.id = mp.membership_id
                WHERE mp.meeting_id = ${alias}.id
                  AND mb.vt_identity_id = $${ident})
  )`;

/**
 * Reunión de la organización activa y alcanzable por quien pregunta, o 404.
 *
 * El `isUuid` no es cosmético. `WHERE id = $1` con algo que no es uuid revienta
 * en PostgreSQL —«invalid input syntax for type uuid»— y sale como 500, de modo
 * que la respuesta cambia según la FORMA del identificador y deja de ser
 * indistinguible de la de una reunión ajena. Mismo corte que `leerConvenio` de
 * M06.
 */
const exigirReunion = async (t: Tx, ctx: RequestContext, id: string): Promise<Row> => {
  if (!isUuid(id)) noEncontrada("Esa reunión");
  const fila = rows(
    await t.query(`SELECT m.* FROM meeting m WHERE m.id = $1 AND ${alcanzable("m", 2)}`, [
      id,
      ctx.identityId,
    ]),
  )[0];
  if (!fila || String(fila.organization_id) !== ctx.organizationId) noEncontrada("Esa reunión");
  return fila!;
};

/** El código que PostgreSQL usa para una violación de restricción UNIQUE. */
const UNICIDAD_VIOLADA = "23505";
const codigoDeError = (e: unknown): string =>
  typeof e === "object" && e !== null && "code" in e ? String((e as { code: unknown }).code) : "";

/** RF-001 y RF-002. */
export const crearReunion = async (
  tx: Tx,
  ctx: RequestContext,
  input: ReunionInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const title = String(input.title ?? "").trim();
    if (!title) validacion("La reunión necesita un título.");
    if (!input.heldAt) {
      // La fecha del hecho, no la del registro. Una reunión se minuta días
      // después, y ordenar el historial por `created_at` pondría el acta tardía
      // después de cosas que ocurrieron más tarde que la reunión.
      validacion("La reunión necesita la fecha en que se celebró.");
    }
    // Y que sea una fecha. Sin esto llegaba cruda al INSERT y el rechazo de
    // PostgreSQL salía como 500: la única validación que faltaba de las cinco.
    if (Number.isNaN(new Date(String(input.heldAt)).getTime())) {
      validacion("La fecha en que se celebró la reunión no se entiende.");
    }

    const modality = input.modality ?? "presencial";
    if (!(MODALIDADES as readonly string[]).includes(modality)) {
      validacion(`Modalidad inválida. Válidas: ${MODALIDADES.join(", ")}.`);
    }

    const visibility = input.visibility ?? "institucional";
    if (!(VISIBILIDADES as readonly string[]).includes(visibility)) {
      validacion(`Visibilidad inválida. Válidas: ${VISIBILIDADES.join(", ")}.`);
    }

    if (input.subjectType || input.subjectId) {
      if (!input.subjectType || !input.subjectId) {
        validacion("Para colgar la reunión de algo hacen falta el tipo y el identificador.");
      }
      const tabla = TABLA_DE_SUJETO[input.subjectType!];
      if (!tabla) {
        validacion(`Tipo de objeto inválido. Válidos: ${TIPOS_DE_SUJETO.join(", ")}.`);
      }
      // Un id con forma de basura no llega al SELECT: allí sería un 500 y no un
      // 404, y la diferencia delata qué identificadores tienen forma válida.
      if (!isUuid(String(input.subjectId))) noEncontrada("Ese objeto");
      // Aquí NO hay clave foránea que ayude: la relación es polimórfica. Y
      // aunque la hubiera, las comprobaciones de integridad de PostgreSQL no
      // atraviesan RLS. La comprobación está aquí o no está.
      const visible = rows(
        await t.query(`SELECT 1 FROM ${tabla} WHERE id = $1`, [input.subjectId]),
      );
      if (visible.length === 0) noEncontrada("Ese objeto");
    }

    const fila = rows(
      await t.query(
        `INSERT INTO meeting
           (organization_id, created_by, title, held_at, modality, place,
            subject_type, subject_id, visibility)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
          ctx.organizationId, // de ctx, nunca del input
          ctx.identityId,
          title,
          input.heldAt,
          modality,
          input.place ?? null,
          input.subjectType ?? null,
          input.subjectId ?? null,
          visibility,
        ],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "MeetingRecorded",
      subjectType: input.subjectType ?? "meeting",
      subjectId: String(input.subjectId ?? fila?.id ?? ""),
    });
    return fila!;
  });

/**
 * Organizaciones cuyas membresías se pueden nombrar desde esta reunión: la que
 * minuta, más —si la reunión cuelga de un proyecto— las que participan de él.
 * Ver EL CONTROL en la cabecera.
 */
const organizacionesAlcanzables = async (
  t: Tx,
  ctx: RequestContext,
  reunion: Row,
): Promise<Set<string>> => {
  const permitidas = new Set([String(ctx.organizationId)]);
  if (reunion.subject_type !== "project" || !reunion.subject_id) return permitidas;

  const participantes = rows(
    await t.query(`SELECT organization_id FROM project_organization WHERE project_id = $1`, [
      reunion.subject_id,
    ]),
  );
  for (const p of participantes) permitidas.add(String(p.organization_id));
  return permitidas;
};

/** RF-003. */
export const agregarParticipante = async (
  tx: Tx,
  ctx: RequestContext,
  meetingId: string,
  input: ParticipanteInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const etiqueta = String(input.externalLabel ?? "").trim();
    const tieneMembresia = Boolean(input.membershipId);

    if (tieneMembresia && etiqueta) {
      validacion(
        "Indica una membresía o un nombre, no las dos: dos nombres para la misma " +
          "persona es como se duplican los registros.",
      );
    }
    if (!tieneMembresia && etiqueta.length < MIN_ETIQUETA_PARTICIPANTE) {
      validacion(
        "Cada participante se identifica por su membresía o por su nombre, de al menos " +
          `${MIN_ETIQUETA_PARTICIPANTE} caracteres. Un acta que no dice quién estuvo no sirve de acta.`,
      );
    }

    const role = input.role ?? "asistente";
    if (!(PAPELES_DE_PARTICIPANTE as readonly string[]).includes(role)) {
      validacion(`Papel inválido. Válidos: ${PAPELES_DE_PARTICIPANTE.join(", ")}.`);
    }

    const reunion = await exigirReunion(t, ctx, meetingId);

    if (tieneMembresia) {
      // Desde la 0075 (#263, ADR-077) la base sólo deja ver membresías del
      // tenant o de organizaciones que participan en un proyecto suyo; una sin
      // relación sale como inexistente. El control de abajo sigue haciendo
      // falta: una co-ejecutora de OTRO proyecto también es visible, y no vale
      // para ESTA reunión. Ver EL CONTROL.
      if (!isUuid(String(input.membershipId))) noEncontrada("Esa membresía");
      const membresia = rows(
        await t.query(`SELECT organization_id FROM membership WHERE id = $1`, [
          input.membershipId,
        ]),
      )[0];
      if (!membresia) {
        throw new DomainError(
          ErrorCodes.NOT_FOUND,
          "Esa membresía no existe o no es de una organización de esta reunión. " +
            "Si la persona estuvo presente, anótala por su nombre.",
        );
      }

      const permitidas = await organizacionesAlcanzables(t, ctx, reunion);
      if (!permitidas.has(String(membresia!.organization_id))) {
        validacion(
          "Esa persona no pertenece a tu organización ni a una que participe del " +
            "proyecto de esta reunión. Si estuvo presente, anótala por su nombre.",
        );
      }
    }

    // `meeting_participant_unico` impide anotar dos veces a la misma persona, y
    // quien minuta hace justo eso porque no ve si ya la había anotado. Sin este
    // catch la violación subía cruda y salía como 500.
    let fila: Row | undefined;
    try {
      fila = rows(
        await t.query(
          `INSERT INTO meeting_participant (meeting_id, membership_id, external_label, role, attended)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING *`,
          [
            meetingId,
            input.membershipId ?? null,
            tieneMembresia ? null : etiqueta,
            role,
            input.attended ?? true,
          ],
        ),
      )[0];
    } catch (error) {
      if (codigoDeError(error) === UNICIDAD_VIOLADA) {
        throw new DomainError(
          ErrorCodes.CONFLICT,
          "Esa persona ya está anotada en esta reunión.",
        );
      }
      throw error;
    }
    return fila!;
  });

/**
 * Participantes con nombre. El de una membresía de OTRA organización no se
 * resuelve: se dice de qué institución venía. Mismo recorte que RF-006 de M02, y
 * por la misma razón —`person.full_name` es CL-2—.
 */
export const listarParticipantes = async (
  tx: Tx,
  ctx: RequestContext,
  meetingId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    await exigirReunion(t, ctx, meetingId);
    return rows(
      await t.query(
        `SELECT mp.id, mp.role, mp.attended, mp.external_label,
                m.organization_id, o.legal_name,
                CASE WHEN m.organization_id = $2 THEN p.full_name ELSE NULL END AS full_name
           FROM meeting_participant mp
           LEFT JOIN membership m     ON m.id = mp.membership_id
           LEFT JOIN organization o   ON o.id = m.organization_id
           LEFT JOIN vt_identity vi   ON vi.id = m.vt_identity_id
           LEFT JOIN person p         ON p.id = vi.person_id
          WHERE mp.meeting_id = $1
          ORDER BY mp.added_at`,
        [meetingId, ctx.organizationId],
      ),
    );
  });

/** RF-004 y RF-009. El acuerdo siempre sabe de qué reunión salió. */
export const crearAcuerdo = async (
  tx: Tx,
  ctx: RequestContext,
  meetingId: string,
  input: AcuerdoInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const description = String(input.description ?? "").trim();
    if (description.length < MIN_ACUERDO) {
      validacion(
        `El acuerdo necesita al menos ${MIN_ACUERDO} caracteres que digan a qué se ` +
          "comprometió alguien. Un acuerdo sin enunciar no se puede exigir.",
      );
    }
    await exigirReunion(t, ctx, meetingId);

    const fila = rows(
      await t.query(
        `INSERT INTO meeting_agreement
           (organization_id, meeting_id, description, assignee_membership_id, due_on, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [
          ctx.organizationId,
          meetingId,
          description,
          input.assigneeMembershipId ?? null,
          input.dueOn ?? null,
          ctx.identityId,
        ],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "AgreementRecorded",
      subjectType: "meeting",
      subjectId: meetingId,
    });
    return fila!;
  });

/**
 * Cerrar un acuerdo. `cumplido` e `incumplido` sellan fecha; `cancelado` no,
 * porque no se cumplió ni se dejó de cumplir: se retiró. El CHECK de la base
 * exige exactamente eso.
 */
export const cerrarAcuerdo = async (
  tx: Tx,
  ctx: RequestContext,
  agreementId: string,
  estado: string,
  nota?: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!(ESTADOS_DE_ACUERDO as readonly string[]).includes(estado) || estado === "abierto") {
      validacion(
        `Estado inválido para cerrar. Válidos: ${ESTADOS_DE_ACUERDO.filter((e) => e !== "abierto").join(", ")}.`,
      );
    }
    if (!isUuid(agreementId)) noEncontrada("Ese acuerdo");
    const actual = rows(
      await t.query(`SELECT * FROM meeting_agreement WHERE id = $1`, [agreementId]),
    )[0];
    if (!actual || String(actual.organization_id) !== ctx.organizationId) {
      noEncontrada("Ese acuerdo");
    }
    // El acuerdo se localiza por SU id, así que sin esto la reunión reservada
    // tenía una puerta de atrás: quien conociera el uuid del acuerdo lo cerraba
    // sin poder ver la reunión de la que salió. «Aunque conozca su
    // identificador» es el caso rector de ADR-003.
    await exigirReunion(t, ctx, String(actual!.meeting_id ?? ""));

    if (actual!.status !== "abierto") {
      throw new DomainError(ErrorCodes.CONFLICT, "Ese acuerdo ya está cerrado.");
    }

    const sella = estado === "cumplido" || estado === "incumplido";
    const fila = rows(
      await t.query(
        `UPDATE meeting_agreement
            SET status = $2,
                completed_at = CASE WHEN $3 THEN now() ELSE NULL END,
                completion_note = $4,
                updated_at = now()
          WHERE id = $1
        RETURNING *`,
        [agreementId, estado, sella, nota ?? null],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "AgreementClosed",
      subjectType: "meeting",
      subjectId: String(actual!.meeting_id ?? ""),
      detail: { disposition: estado },
    });
    return fila!;
  });

/**
 * RF-008. Emitir una versión nueva del acta. Nunca reescribir: la base tampoco
 * concede UPDATE sobre `meeting_minutes`. Un acta ya distribuida que se corrige
 * encima reescribe lo que se acordó, que es el registro que M09 protege.
 */
export const emitirActa = async (
  tx: Tx,
  ctx: RequestContext,
  meetingId: string,
  contenido: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const texto = String(contenido ?? "").trim();
    if (texto.length < MIN_ACTA) {
      validacion(`El acta necesita contenido: al menos ${MIN_ACTA} caracteres.`);
    }

    await exigirReunion(t, ctx, meetingId);

    const previa = rows(
      await t.query(`SELECT max(version) AS maxima FROM meeting_minutes WHERE meeting_id = $1`, [
        meetingId,
      ]),
    )[0];
    const version = Number(previa?.maxima ?? 0) + 1;

    const fila = rows(
      await t.query(
        `INSERT INTO meeting_minutes (meeting_id, version, content, author)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [meetingId, version, texto, ctx.identityId],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "MinutesIssued",
      subjectType: "meeting",
      subjectId: meetingId,
      detail: { version },
    });
    return fila!;
  });

/*
 * El MISMO criterio para contar y para listar, construido una sola vez.
 *
 * Devuelve `null` cuando NI UNA fila puede casar —un `subjectId` que no es
 * uuid—, y los dos usos tienen que respetarlo igual: si el contador se saltara
 * esa salida, la pantalla ensenaria cero filas y a la vez diria «de 47», que es
 * afirmar que hay 47 escondidas que no existen.
 *
 * $1 es siempre la identidad: el filtro de RF-007 va en TODA la lista, con
 * sujeto o sin el.
 */
const dondeDeReunion = (
  ctx: RequestContext,
  filtros: { subjectType?: string | undefined; subjectId?: string | undefined },
): { donde: string; params: unknown[] } | null => {
  const params: unknown[] = [ctx.identityId];
  let donde = "";
  if (filtros.subjectType && filtros.subjectId) {
    if (!TABLA_DE_SUJETO[filtros.subjectType]) {
      validacion(`Tipo de objeto inválido. Válidos: ${TIPOS_DE_SUJETO.join(", ")}.`);
    }
    // Un filtro con un id mal formado no es un error del sistema: es una
    // consulta que no puede casar con nada. Dejarlo llegar al `=` de PostgreSQL
    // era un 500.
    if (!isUuid(filtros.subjectId)) return null;
    params.push(filtros.subjectType, filtros.subjectId);
    donde = ` AND m.subject_type = $2 AND m.subject_id = $3`;
  }
  return { donde, params };
};

/** Cuantas casan EN TOTAL, con el filtro puesto y respetando la salida temprana. */
export const contarReuniones = async (
  tx: Tx,
  ctx: RequestContext,
  filtros: { subjectType?: string | undefined; subjectId?: string | undefined } = {},
): Promise<number> =>
  withTenantContext(tx, ctx, async (t) => {
    const criterio = dondeDeReunion(ctx, filtros);
    if (criterio === null) return 0;
    const fila = rows(
      await t.query(
        `SELECT count(*)::int AS n FROM meeting m WHERE ${alcanzable("m", 1)}${criterio.donde}`,
        criterio.params,
      ),
    )[0] as { n?: number } | undefined;
    return Number(fila?.n ?? 0);
  });

/*
 * Acotado desde el 12-09-2026, con la misma forma que convenios y proyectos.
 *
 * El LIMIT no puede ir con un numero fijo: los parametros son DINAMICOS —$1 es
 * la identidad y el filtro por sujeto anade $2 y $3—, asi que su posicion se
 * calcula desde la longitud de `params`. Escribirlo a mano seria correcto hoy y
 * equivocado el dia que se anada otro filtro.
 */
export const listarReuniones = async (
  tx: Tx,
  ctx: RequestContext,
  filtros: { subjectType?: string | undefined; subjectId?: string | undefined } = {},
  opciones: { limite: number; desplazamiento: number } = { limite: 100, desplazamiento: 0 },
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const criterio = dondeDeReunion(ctx, filtros);
    if (criterio === null) return [];
    const { donde, params } = criterio;
    return rows(
      await t.query(
        `SELECT m.* FROM meeting m WHERE ${alcanzable("m", 1)}${donde}
          ORDER BY m.held_at DESC
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, opciones.limite, opciones.desplazamiento],
      ),
    );
  });

export const listarAcuerdos = async (
  tx: Tx,
  ctx: RequestContext,
  meetingId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    await exigirReunion(t, ctx, meetingId);
    return rows(
      await t.query(
        `SELECT * FROM meeting_agreement WHERE meeting_id = $1 ORDER BY created_at`,
        [meetingId],
      ),
    );
  });

export const listarActas = async (
  tx: Tx,
  ctx: RequestContext,
  meetingId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    await exigirReunion(t, ctx, meetingId);
    return rows(
      await t.query(
        `SELECT id, version, content, author, created_at
           FROM meeting_minutes WHERE meeting_id = $1 ORDER BY version DESC`,
        [meetingId],
      ),
    );
  });

/**
 * Acuerdos de reunión abiertos con fecha — VT-CORE-RF-001.
 *
 * Es el pendiente más literal del producto: alguien se comprometió a algo, con
 * fecha, y consta por escrito. La descripción del acuerdo ES el título, porque
 * un acuerdo no tiene otro nombre.
 */
export const pendientes = async (tx: Tx, ctx: RequestContext) =>
  withTenantContext(tx, ctx, async (t) => {
    const filas = rows(
      await t.query(
        `SELECT id, description, status, due_on
           FROM meeting_agreement
          WHERE status = 'abierto' AND due_on IS NOT NULL
          ORDER BY due_on ASC`,
      ),
    );
    return filas.map((f) => ({
      tipo: "meeting_agreement",
      id: String(f.id),
      titulo: String(f.description),
      estado: String(f.status),
      siguienteAccion: "Cerrar el acuerdo con su nota de cumplimiento, o reprogramarlo con fecha nueva.",
      plazo: comoDia(f.due_on),
    }));
  });
