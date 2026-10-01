/**
 * Servicio de dominio Matching — M04 (VT-M04-RF-001 a RF-008, RF-010).
 * DDL: db/migrations/0014_matching.sql.
 *
 * RF-004 es el único P0 del módulo y lo impone el MOTOR, no este archivo: un
 * candidato sin sello humano no es `invitable`, y la clave foránea compuesta de
 * `collaboration_invitation` lo rechaza. Lo que hace el servicio es responder
 * 409 con una frase entendible en vez de dejar que reviente la restricción con
 * su nombre dentro (B3 §32) y un 500.
 *
 * El control que sí vive AQUÍ, porque la base no puede: una capacidad que no se
 * ve no se puede proponer como candidata. Las comprobaciones de integridad
 * referencial de PostgreSQL no atraviesan RLS —medido el 05-09-2026 con la
 * evidencia de entregables: `INSERT 0 1` sobre una fila invisible—, así que sin
 * esta consulta una organización engancharía una capacidad `institucional` de
 * otra y vería su título al listar sus propios candidatos.
 */
import type { RequestContext } from "@vt/contracts";
import {
  DomainError,
  ErrorCodes,
  MIN_FUNDAMENTO_CANDIDATO,
  MIN_MOTIVO_DESCARTE_CANDIDATO,
} from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";
import { traducirRestricciones } from "../../common/errores-pg";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

export const ORIGENES = ["manual", "ia"] as const;
/**
 * VT-AI-03-001 (P0) y VT-BPM-MATCH-001 (P0), que dicen lo mismo desde la IA y
 * desde el proceso: «una recomendación de matching no crea automáticamente
 * participación o invitación» y «un match o recomendación IA no constituye selección
 * automática». Por eso son TRES estados y no dos: un candidato nace
 * `propuesto` —lo proponga una persona o la IA— y sólo una persona lo mueve a
 * `en_shortlist`. Invitar exige haber pasado por ahí, así que entre la
 * recomendación y el contacto hay siempre un acto humano.
 */
export const ESTADOS_DE_CANDIDATO = ["propuesto", "en_shortlist", "descartado"] as const;
export const ESTADOS_DE_INVITACION = [
  "enviada",
  "aceptada",
  "rechazada",
  "expirada",
] as const;

/** Lo que una persona puede responder. «expirada» no está: no la responde nadie. */
const RESPUESTAS = ["aceptada", "rechazada"] as const;

/** Dos semanas. No sale del backlog congelado: es un valor operativo, cambiable. */
export const DIAS_DE_VIGENCIA_POR_DEFECTO = 14;

/*
 * Un fundamento tiene que decir algo. El CHECK de la base exige 10 caracteres
 * sin espacios; aquí se pide algo más para poder dar un mensaje útil antes. El
 * número vive en `@vt/contracts` (`MIN_FUNDAMENTO_CANDIDATO`, #280).
 */

/**
 * Cuántas capacidades compatibles se devuelven como mucho. Es un TOP-N de
 * sugerencias, no un listado navegable: la persona afina el texto, no pagina.
 * El front tiene su copia (`TOPE_DE_COMPATIBLES` en services/matching.ts) para
 * avisar cuando la lista llega a este borde en vez de pintar el tope y callar;
 * las dos se citan, y si una cambia sin la otra, el aviso deja de casar.
 */
const TOPE_DE_COMPATIBLES = 50;

export interface CandidatoInput {
  origin?: string | undefined;
  rationale?: string | undefined;
  score?: number | undefined;
}

/** Lo que acepta `invitar`. Igual: el cuerpo HTTP trae `undefined`, no ausencia. */
export interface InvitacionInput {
  message?: string | undefined;
  expiresInDays?: number | undefined;
}

const validacion = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensaje);
};

const noEncontrado = (que: string): never => {
  throw new DomainError(ErrorCodes.NOT_FOUND, `${que} no existe o no está disponible.`);
};

/** 0037: sólo se recomienda sobre un desafío que alguien envió a matching. */
const NO_ENVIADO =
  "Ese desafío todavía no se envió a matching. Envíalo desde su ficha y vuelve a proponer la capacidad.";

/**
 * Lee una fila y exige que sea de la organización activa. En `match_candidate` y
 * `collaboration_invitation` RLS ya aísla, así que esto es cinturón y tirantes;
 * se mantiene porque el día que alguna gane una política de lectura ampliada
 * —como pasó en `capability`— la comprobación ya está donde tiene que estar.
 */
const exigirPropia = async (
  t: Tx,
  ctx: RequestContext,
  tabla: "match_candidate" | "collaboration_invitation",
  id: string,
  que: string,
): Promise<Row> => {
  const extra =
    // VT-IAM-RF-009, «invitaciones y accesos temporales deben poder expirar o
    // revocarse»: la vigencia se calcula aquí y se IMPONE abajo, en la condición
    // `status = 'enviada' AND expires_at > now()`. La otra mitad —revocar— vive
    // en las membresías, y desde el 06-09 revocar además corta la sesión viva.
    tabla === "collaboration_invitation" ? ", (expires_at < now()) AS vencida" : "";
  const fila = rows(
    await t.query(`SELECT *${extra} FROM ${tabla} WHERE id = $1`, [id]),
  )[0];
  if (!fila || String(fila.organization_id) !== ctx.organizationId) noEncontrado(que);
  return fila!;
};

/**
 * RF-001. Capacidades que podrían servir para este desafío: las propias y las
 * que otras organizaciones compartieron con el ecosistema, filtradas por texto.
 *
 * Es búsqueda ESTRUCTURADA y no semántica, y la diferencia importa: aquí no se
 * inventa un criterio de «compatibilidad». Quien decide qué es compatible es la
 * persona que lee el resultado, o el asistente de M12 cuando exista —RF-002 en
 * su mitad de IA—, y en ese caso el candidato nace igual: `propuesto`.
 */
export const buscarCompatibles = async (
  tx: Tx,
  ctx: RequestContext,
  challengeId: string,
  q?: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const desafio = rows(
      await t.query(
        `SELECT c.*, n.territory AS need_territory
           FROM challenge c
           LEFT JOIN need n ON n.id = c.need_id
          WHERE c.id = $1`,
        [challengeId],
      ),
    )[0];
    if (!desafio) noEncontrado("Ese desafío");

    const tituloDesafio = String(desafio!.title ?? "");
    const params: unknown[] = [challengeId, tituloDesafio];
    let filtro = "";

    // Filtro de texto opcional cuando la persona lo especifica
    if (q && q.trim().length > 0) {
      const literal = q.trim().replace(/[\\%_]/g, (c) => `\\${c}`);
      params.push(`%${literal}%`);
      filtro = ` AND (c.title ILIKE $${params.length} ESCAPE '\\' OR c.description ILIKE $${params.length} ESCAPE '\\')`;
    }

    // Algoritmo de Score de Compatibilidad (0.00 a 1.00):
    // a) Taxonomía (peso 0.40): coincidencia con taxonomía del desafío (challenge_taxonomy o jerarquía).
    // b) Afinidad territorial (peso 0.35): institución y capacidades ubicadas en Región de Ñuble.
    // c) Validación institucional (peso 0.25): validada (1.0) > en_revision (0.6) > declarada (0.3).
    return rows(
      await t.query(
        `SELECT c.id, c.title, c.description, c.organization_id, c.validation_status,
                o.legal_name, tx.label AS taxonomy_label,
                ROUND((
                  -- a) Coincidencia de taxonomía (0.40)
                  (CASE
                    WHEN c.taxonomy_id IS NOT NULL AND EXISTS (
                      SELECT 1 FROM challenge_taxonomy ct
                       WHERE ct.challenge_id = $1 AND ct.taxonomy_id = c.taxonomy_id
                    ) THEN 1.0
                    WHEN c.taxonomy_id IS NOT NULL AND EXISTS (
                      SELECT 1 FROM challenge_taxonomy ct
                       JOIN capability_taxonomy ctx_tax ON ctx_tax.id = ct.taxonomy_id
                      WHERE ct.challenge_id = $1
                        AND (ctx_tax.parent_id = c.taxonomy_id OR c.taxonomy_id = ctx_tax.parent_id)
                    ) THEN 0.75
                    WHEN tx.label IS NOT NULL AND $2 <> '' AND (
                      POSITION(LOWER(tx.label) IN LOWER($2)) > 0
                      OR POSITION(LOWER($2) IN LOWER(tx.label)) > 0
                    ) THEN 0.50
                    ELSE 0.0
                  END) * 0.40
                  +
                  -- b) Afinidad territorial con Región de Ñuble (0.35)
                  (CASE
                    WHEN o.region ILIKE '%Ñuble%' OR o.region ILIKE '%Nuble%' OR o.region = '16'
                      OR LEFT(COALESCE(o.comuna_cut, ''), 2) = '16'
                      OR EXISTS (
                        SELECT 1 FROM organization_cobertura oc
                         WHERE oc.organization_id = o.id
                           AND (oc.region_codigo = '16' OR LEFT(COALESCE(oc.comuna_cut, ''), 2) = '16')
                      ) THEN 1.0
                    ELSE 0.20
                  END) * 0.35
                  +
                  -- c) Nivel de validación institucional (0.25)
                  (CASE c.validation_status
                    WHEN 'validada' THEN 1.0
                    WHEN 'en_revision' THEN 0.60
                    WHEN 'declarada' THEN 0.30
                    ELSE 0.0
                  END) * 0.25
                )::numeric, 2)::float AS score
           FROM capability c
           JOIN organization o ON o.id = c.organization_id
           LEFT JOIN capability_taxonomy tx ON tx.id = c.taxonomy_id
          WHERE NOT EXISTS (
                  SELECT 1 FROM match_candidate mc
                   WHERE mc.challenge_id = $1 AND mc.capability_id = c.id)
                ${filtro}
          ORDER BY score DESC, c.validation_status DESC, o.legal_name, c.title, c.id
          LIMIT ${TOPE_DE_COMPATIBLES}`,
        params,
      ),
    );
  });

/** RF-002 y RF-003. Nace `propuesto`: los DEFAULT del DDL, no se tocan. */
export const proponerCandidato = async (
  tx: Tx,
  ctx: RequestContext,
  challengeId: string,
  capabilityId: string,
  input: CandidatoInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!(ORIGENES as readonly string[]).includes(String(input.origin))) {
      validacion(`Origen inválido. Válidos: ${ORIGENES.join(", ")}.`);
    }
    const rationale = String(input.rationale ?? "").trim();
    if (rationale.length < MIN_FUNDAMENTO_CANDIDATO) {
      validacion(
        `El fundamento necesita al menos ${MIN_FUNDAMENTO_CANDIDATO} caracteres que expliquen ` +
          "por qué esta capacidad sirve para este desafío. Sin eso el match no se " +
          "puede discutir, y lo que no se puede discutir no se puede rechazar.",
      );
    }

    const desafio = rows(
      await t.query(`SELECT matchable FROM challenge WHERE id = $1`, [challengeId]),
    );
    if (desafio.length === 0) noEncontrado("Ese desafío");
    // La FK compuesta de 0037 lo impide, pero reventaba como 500 (H-71-05, #284).
    // Se dice antes, con qué hacer; la traducción de abajo cubre la carrera.
    if (desafio[0]!.matchable !== true) throw new DomainError(ErrorCodes.CONFLICT, NO_ENVIADO);

    // La comprobación que la clave foránea NO hace. Ver la cabecera.
    const capacidad = rows(
      await t.query(`SELECT 1 FROM capability WHERE id = $1`, [capabilityId]),
    );
    if (capacidad.length === 0) noEncontrado("Esa capacidad");

    const yaEsta = rows(
      await t.query(
        `SELECT 1 FROM match_candidate WHERE challenge_id = $1 AND capability_id = $2`,
        [challengeId, capabilityId],
      ),
    );
    if (yaEsta.length > 0) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Esa capacidad ya está propuesta para este desafío.",
      );
    }

    // Las dos comprobaciones de arriba se leen y luego se escribe: entre medias
    // otra petición puede proponer lo mismo o sacar el desafío de matching. El
    // motor lo para igual; esto sólo evita que se lea como 500.
    const fila = rows(
      await traducirRestricciones(
        () =>
          t.query(
            `INSERT INTO match_candidate
               (organization_id, challenge_id, capability_id, origin, rationale, score, created_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             RETURNING *`,
            [
              ctx.organizationId, // de ctx, nunca del desafío ni del input
              challengeId,
              capabilityId,
              input.origin,
              rationale,
              input.score ?? null,
              ctx.identityId,
            ],
          ),
        {
          match_candidate_desafio_enviado: { mensaje: NO_ENVIADO },
          match_candidate_unico: { mensaje: "Esa capacidad ya está propuesta para este desafío." },
        },
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "MatchCandidateProposed",
      subjectType: "challenge",
      subjectId: challengeId,
      detail: { disposition: String(input.origin) },
    });
    return fila!;
  });

/**
 * RF-005 y RF-004. El sello humano sale del contexto y no del cuerpo de la
 * petición: quien pone en shortlist es quien tiene la sesión, siempre.
 */
export const ponerEnShortlist = async (
  tx: Tx,
  ctx: RequestContext,
  candidateId: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const actual = await exigirPropia(t, ctx, "match_candidate", candidateId, "Ese candidato");
    if (actual.status === "descartado") {
      // Rehabilitar un descarte no es un clic: obliga a proponerlo otra vez con
      // su fundamento, que es lo que RF-010 necesita que quede escrito.
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Ese candidato está descartado. Si vuelve a servir, proponlo de nuevo con " +
          "el fundamento que lo justifica.",
      );
    }
    if (actual.status === "en_shortlist") {
      throw new DomainError(ErrorCodes.CONFLICT, "Ese candidato ya está en la lista corta.");
    }

    const fila = rows(
      await t.query(
        `UPDATE match_candidate
            SET status = 'en_shortlist', shortlisted_by = $2, shortlisted_at = now(),
                updated_at = now()
          WHERE id = $1
        RETURNING *`,
        [candidateId, ctx.identityId],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "MatchCandidateShortlisted",
      subjectType: "challenge",
      subjectId: String(actual.challenge_id ?? ""),
    });
    return fila!;
  });

export const descartarCandidato = async (
  tx: Tx,
  ctx: RequestContext,
  candidateId: string,
  motivo: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const limpio = String(motivo ?? "").trim();
    // Hasta #280 bastaba con «no vacío» y la pantalla pedía 3 por su cuenta.
    if (limpio.length < MIN_MOTIVO_DESCARTE_CANDIDATO) {
      validacion(
        `Descartar necesita un motivo de al menos ${MIN_MOTIVO_DESCARTE_CANDIDATO} caracteres: ` +
          "sin decir por qué queda un hueco que nadie puede revisar después.",
      );
    }
    const actual = await exigirPropia(t, ctx, "match_candidate", candidateId, "Ese candidato");

    // Descartar apaga `invitable`, que es una columna GENERADA a partir de
    // `status`, y la clave foránea compuesta de 0014 apunta justo a ella: si el
    // candidato ya tiene una invitación, PostgreSQL aborta la transacción con
    // el nombre de la restricción dentro y esto era un 500 «Error interno del
    // servidor». La restricción es correcta —una invitación cuelga de alguien
    // que está en lista corta— y lo que faltaba era decirlo antes de chocar.
    const invitado = rows(
      await t.query(
        `SELECT 1 FROM collaboration_invitation WHERE candidate_id = $1 LIMIT 1`,
        [candidateId],
      ),
    );
    if (invitado.length > 0) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "A ese candidato ya se le envió una invitación, y una invitación no puede " +
          "quedar colgando de alguien que se descartó. Deja que la invitación se " +
          "responda o venza; el historial se conserva igual.",
      );
    }

    const fila = rows(
      await t.query(
        `UPDATE match_candidate
            SET status = 'descartado', discarded_reason = $2,
                shortlisted_by = NULL, shortlisted_at = NULL, updated_at = now()
          WHERE id = $1
        RETURNING *`,
        [candidateId, limpio],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "MatchCandidateDiscarded",
      subjectType: "challenge",
      subjectId: String(actual.challenge_id ?? ""),
    });
    return fila!;
  });

/** RF-006. */
export const invitar = async (
  tx: Tx,
  ctx: RequestContext,
  candidateId: string,
  input: InvitacionInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const dias = input.expiresInDays ?? DIAS_DE_VIGENCIA_POR_DEFECTO;
    if (!Number.isInteger(dias) || dias < 1) {
      validacion("La invitación necesita al menos un día de vigencia.");
    }

    const actual = await exigirPropia(t, ctx, "match_candidate", candidateId, "Ese candidato");
    if (actual.status !== "en_shortlist") {
      // La clave foránea compuesta ya lo impide, pero reventaría con el nombre
      // de la restricción dentro y un 500. Aquí se explica.
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Sólo se invita a quien está en la lista corta. Ponlo primero en la lista: " +
          "así queda registrado quién decidió invitarlo y cuándo.",
      );
    }

    /**
     * Una invitación EN CURSO bloquea la siguiente. Sin esto, un doble clic en
     * la pantalla mandaba dos —medido en el navegador el 05-09-2026: dos filas
     * con 16 ms de diferencia— y el candidato salía duplicado en la lista para
     * siempre. No lo puede impedir la base: un UNIQUE sobre `candidate_id`
     * prohibiría también la reinvitación legítima de RF-010.
     *
     * Bloquean la viva y la aceptada. La vencida y la rechazada NO: volver a
     * invitar después es precisamente lo que el propio mensaje de expiración
     * pide —«si sigue interesando, envía una nueva»—. La comparación de plazo
     * la hace la base, no el reloj de este proceso.
     */
    const enCurso = rows(
      await t.query(
        `SELECT status FROM collaboration_invitation
          WHERE candidate_id = $1
            AND (status = 'aceptada' OR (status = 'enviada' AND expires_at > now()))
          LIMIT 1`,
        [candidateId],
      ),
    )[0];
    if (enCurso) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        enCurso.status === "aceptada"
          ? "Ese candidato ya aceptó la invitación. No hace falta invitarlo otra vez."
          : "Ya hay una invitación en curso para ese candidato. Espera la respuesta o " +
            "a que venza el plazo antes de enviar otra.",
      );
    }

    // El vencimiento se calcula EN LA BASE. Con el reloj del proceso, dos relojes
    // distintos harían fallar `expires_at > sent_at` por segundos.
    const fila = rows(
      await t.query(
        `INSERT INTO collaboration_invitation
           (organization_id, candidate_id, message, sent_by, expires_at)
         VALUES ($1, $2, $3, $4, now() + ($5 || ' days')::interval)
         RETURNING *`,
        [ctx.organizationId, candidateId, input.message ?? null, ctx.identityId, dias],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "CollaborationInvitationSent",
      subjectType: "challenge",
      subjectId: String(actual.challenge_id ?? ""),
    });
    return fila!;
  });

/** RF-007. Sólo aceptar o rechazar: «expirada» la pone el tiempo, no una persona. */
export const responderInvitacion = async (
  tx: Tx,
  ctx: RequestContext,
  invitationId: string,
  respuesta: string,
  nota?: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!(RESPUESTAS as readonly string[]).includes(respuesta)) {
      validacion(
        `Respuesta inválida. Válidas: ${RESPUESTAS.join(", ")}. «expirada» no es una ` +
          "respuesta: la marca el paso del tiempo.",
      );
    }
    const actual = await exigirPropia(
      t,
      ctx,
      "collaboration_invitation",
      invitationId,
      "Esa invitación",
    );
    if (actual.status !== "enviada") {
      throw new DomainError(ErrorCodes.CONFLICT, "Esa invitación ya no está pendiente.");
    }
    if (actual.vencida === true) {
      // Aceptar una invitación caducada es lo mismo que no tener plazo. La
      // comparación la hace la base, no el reloj de este proceso.
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Esa invitación venció. Si sigue interesando, envía una nueva.",
      );
    }

    const fila = rows(
      await t.query(
        `UPDATE collaboration_invitation
            SET status = $2, responded_at = now(), response_note = $3
          WHERE id = $1
        RETURNING *`,
        [invitationId, respuesta, nota ?? null],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "CollaborationInvitationAnswered",
      subjectType: "challenge",
      subjectId: String(actual.candidate_id ?? ""),
      detail: { disposition: respuesta },
    });
    return fila!;
  });

/**
 * RF-007, la tercera salida. Materializa el paso del tiempo sobre las que nadie
 * respondió. NO sella `responded_at`: no la respondió nadie, y el CHECK de la
 * base sólo lo exige para aceptada y rechazada.
 */
export const caducarVencidas = async (tx: Tx, ctx: RequestContext): Promise<number> =>
  withTenantContext(tx, ctx, async (t) => {
    const filas = rows(
      await t.query(
        `UPDATE collaboration_invitation
            SET status = 'expirada'
          WHERE status = 'enviada' AND expires_at < now()
        RETURNING id`,
        [],
      ),
    );
    return filas.length;
  });

export const listarCandidatos = async (
  tx: Tx,
  ctx: RequestContext,
  challengeId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const desafio = rows(
      await t.query(`SELECT 1 FROM challenge WHERE id = $1`, [challengeId]),
    );
    if (desafio.length === 0) noEncontrado("Ese desafío");

    // El nombre de la persona NO se trae aunque la capacidad sea de persona: el
    // recorte de RF-006 vale igual aquí, y traerlo «por si acaso» es cómo se
    // filtran los datos personales.
    //
    // LATERAL … LIMIT 1 y no un LEFT JOIN llano: un candidato puede acumular
    // varias invitaciones —la que venció y la que se envió después, RF-010— y
    // con el JOIN llano devolvía UNA FILA POR INVITACIÓN. La pantalla usa el id
    // del candidato como key de React, así que el mismo candidato aparecía dos
    // veces y la consola avisaba «two children with the same key». Manda la
    // última enviada, que es la única que sigue significando algo.
    return rows(
      await t.query(
        `SELECT mc.*, c.title AS capability_title, c.subject_type, o.legal_name,
                i.id AS invitation_id, i.status AS invitation_status,
                i.expires_at AS invitation_expires_at
           FROM match_candidate mc
           JOIN capability c   ON c.id = mc.capability_id
           JOIN organization o ON o.id = c.organization_id
           LEFT JOIN LATERAL (
                  SELECT ci.id, ci.status, ci.expires_at
                    FROM collaboration_invitation ci
                   WHERE ci.candidate_id = mc.id
                   ORDER BY ci.sent_at DESC, ci.id DESC
                   LIMIT 1
                ) i ON true
          WHERE mc.challenge_id = $1
          ORDER BY mc.status, mc.created_at`,
        [challengeId],
      ),
    );
  });
