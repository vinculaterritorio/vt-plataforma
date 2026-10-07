/**
 * Servicio de auditoría — S-008 (VT-SEC-AUD-001, WF-10).
 * DDL: db/migrations/0002:46-58. Append-only: vt_app_runtime solo INSERT/SELECT
 * (0003:22); no existe borrado ni "clearEvents" — la evidencia no se limpia.
 *
 * detail = SOLO IDs/códigos/contadores (data/privacidad.md §2.2): jamás texto
 * libre, títulos, emails ni displayName. El nombre de quien actuó NO se guarda
 * en la bitácora: `listarHistorial` lo resuelve al leer, y el controlador sólo
 * lo sirve a quien administra (interina del 02-10-2026, #287).
 */
import { validarDetalle } from "../../bitacora/detalle";
import type { RequestContext } from "@vt/contracts";
import { withIdentityContext, withTenantContext, type Tx } from "@vt/auth";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

export interface AuditEventInput {
  eventType: string;
  /** 'need' | 'challenge' | 'membership' (ContextSwitched). */
  subjectType: string;
  subjectId: string;
  performedByAi?: boolean;
  /** Solo IDs/códigos adicionales (p. ej. suggestionId, disposition). */
  detail?: Record<string, unknown>;
}

/**
 * INSERT append-only bajo el tenant del contexto (RLS WITH CHECK, 0003:51-53).
 *
 * Y VT-NFR-OBS-002, «correlation IDs para rastrear operaciones relevantes»: cada
 * evento lleva el `correlationId` de la petición que lo produjo, así que una
 * operación que tocó cinco tablas se sigue entera desde su identificador.
 *
 * `subjectType`/`subjectId` siguen siendo OBLIGATORIOS. El lado remoto los hizo
 * opcionales para poder reutilizar esta función en el login, que no tiene
 * sujeto; no se acepta, porque los veintitantos llamadores de hoy los pasan
 * todos —comprobado uno a uno— y volverlos opcionales convierte un olvido en
 * una fila muda que ya no se puede borrar. El caso sin sujeto tiene su propia
 * función aquí abajo.
 */
export const registrarEvento = async (
  tx: Tx,
  ctx: RequestContext,
  ev: AuditEventInput,
): Promise<void> =>
  withTenantContext(tx, ctx, async (t) => {
    // El contrato de `detail`, comprobado ANTES de llegar al motor. Hasta el
    // 07-09-2026 esta puerta no comprobaba nada: era un INSERT crudo, y por aquí
    // pasa la inmensa mayoría de lo que se escribe.
    validarDetalle({ subjectId: ev.subjectId, ...(ev.detail ?? {}) }, ev.eventType);
    await t.query(
      `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail, correlation_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
      [
        ctx.organizationId,
        ctx.identityId,
        ev.eventType,
        ev.subjectType,
        ev.subjectId,
        ev.performedByAi ?? false,
        JSON.stringify({ subjectId: ev.subjectId, ...(ev.detail ?? {}) }),
        ctx.correlationId,
      ],
    );
  });

/**
 * Evento de sesion (SessionStarted) — llega del lado remoto, T-02, y alimenta
 * M-02 (usuarios activos = PersonIds distintos con SessionStarted).
 *
 * No tiene sujeto: el login no le pasa nada a ninguna fila del dominio. Por eso
 * no reutiliza `registrarEvento` —cuyo contrato exige subjectType/subjectId— y
 * por eso `subject_type` y `subject_id` van NULL, que la 0002:67-68 admite.
 *
 * TRES CAMBIOS SOBRE LA VERSION QUE LLEGO, y ninguno es de estilo:
 *
 * 1. `validarDetalle` PRIMERO, antes incluso de consultar la membresia. El
 *    remoto hacia `JSON.stringify(detail ?? {})` y lo metia crudo: era la cuarta
 *    puerta a `audit_event` sin comprobar, de la misma clase que las tres que
 *    cerro 495065f. El CHECK de la 0040 solo rechaza valores CON ESPACIOS, asi
 *    que un ISO-8601 o un JWT pasan por el motor sin que nadie los pare; lo que
 *    los para es la lista de claves de bitacora/detalle.ts. Va primero para no
 *    gastar una consulta en algo que no se va a escribir.
 *
 * 2. `withTenantContext` en vez de `set_config('vt.organization_id', $1, false)`.
 *    El tercer argumento `false` fija la variable a nivel de SESION, no de
 *    transaccion: al terminar el COMMIT la conexion vuelve al pool
 *    (packages/auth/src/db.ts:111) con el tenant de la ultima persona que hizo
 *    login todavia puesto, y la siguiente peticion que tome esa conexion sin
 *    fijar el suyo lee y escribe bajo una organizacion ajena. `withTenantContext`
 *    usa `true`, que es local a la transaccion y se deshace sola en el COMMIT.
 *
 * 3. Sigue sin `correlation_id`, y eso es deuda declarada, no descuido: la firma
 *    que trajo el remoto no recibe uno y ampliarla toca
 *    modules/auth/auth.controller.ts, que no es de este grupo. Contra
 *    VT-NFR-OBS-002 un SessionStarted no se puede enlazar hoy con el resto de la
 *    peticion que lo produjo.
 *
 * ENTRA SIN PRUEBA: ninguna suite de ninguna de las dos ramas ejerce esta
 * funcion. Lo unico que la ejercita es un login real contra PostgreSQL.
 */
export const registrarEventoSesion = async (
  tx: Tx,
  identityId: string,
  eventType: string,
  detail?: Record<string, unknown>,
): Promise<void> => {
  validarDetalle(detail ?? {}, eventType);

  // #263 (0075, ADR-077): sin inquilino, sólo se ven las membresías de la
  // identidad fijada. `identityId` es la que acaba de autenticarse en el login
  // (auth.events.ts), no un dato del cliente.
  const membershipRow = rows(
    await withIdentityContext(tx, identityId, (t) =>
      t.query(
        `SELECT organization_id
           FROM active_membership
          WHERE vt_identity_id = $1
          ORDER BY valid_from ASC
          LIMIT 1`,
        [identityId],
      ),
    ),
  )[0];

  const organizationId =
    membershipRow && typeof membershipRow.organization_id === "string"
      ? membershipRow.organization_id
      : null;

  // Sin una membresía activa no hay tenant válido para auditoría bajo RLS, y
  // `audit_event.organization_id` es NOT NULL (0002:64). Se sale en silencio, y
  // eso significa que el PRIMER login de alguien —el que todavía no tiene
  // membresía— no deja fila: M-02 cuenta de menos y no avisa.
  if (!organizationId) return;

  await withTenantContext(
    tx,
    // Sólo se usa `organizationId`: withTenantContext (packages/auth/src/db-context.ts:21)
    // no lee ningún otro campo. El resto va vacío a propósito para que nadie lea
    // este objeto como un contexto de petición de verdad.
    {
      requestId: "",
      correlationId: "",
      identityId,
      membershipId: "",
      organizationId,
      role: "",
      scope: [],
    },
    async (t) => {
      await t.query(
        `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, detail, correlation_id)
         VALUES ($1, $2, $3, NULL, NULL, $4::jsonb, NULL)`,
        [organizationId, identityId, eventType, JSON.stringify(detail ?? {})],
      );
    },
  );
};

/**
 * Un evento en una organización CONCRETA, fuera de una petición.
 *
 * ─────────────────────────────────────────────────────── POR QUÉ NO BASTA EL DE ARRIBA
 *
 * `registrarEventoSesion` elige la organización sola: la primera membresía activa
 * por `valid_from`. Para «empezó una sesión» da igual cuál sea. Para «a esta
 * persona se le concedió una membresía EN ESTA organización» no da igual en
 * absoluto: quien lee la bitácora de su institución tiene que ver ahí el acceso
 * que se dio ahí, y con el otro escritor el evento podría aterrizar en una
 * organización distinta de la que lo provocó --justo en el caso en que alguien
 * pertenece a varias, que es cuando importa--.
 *
 * Nunca inventa el inquilino: se lo dan. Y pasa por `validarDetalle` y por
 * `withTenantContext` igual que todo lo demás, porque `audit_event` lleva FORCE
 * ROW LEVEL SECURITY y sin contexto la fila no entra.
 */
export const registrarEventoDeOrganizacion = async (
  tx: Tx,
  organizationId: string,
  identityId: string,
  eventType: string,
  subjectType: string | null,
  subjectId: string | null,
  detail?: Record<string, unknown>,
): Promise<void> => {
  validarDetalle({ ...(subjectId ? { subjectId } : {}), ...(detail ?? {}) }, eventType);
  await withTenantContext(
    tx,
    // Igual que arriba: sólo se lee `organizationId`; el resto va vacío a
    // propósito para que nadie confunda esto con un contexto de petición.
    {
      requestId: "",
      correlationId: "",
      identityId,
      membershipId: "",
      organizationId,
      role: "",
      scope: [],
    },
    async (t) => {
      await t.query(
        `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, detail, correlation_id)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, NULL)`,
        [
          organizationId,
          identityId,
          eventType,
          subjectType,
          subjectId,
          JSON.stringify({ ...(subjectId ? { subjectId } : {}), ...(detail ?? {}) }),
        ],
      );
    },
  );
};

/** Qué clase de actor firmó un evento. El asistente nunca firma solo: asiste a una persona. */
export type TipoDeActor = "persona" | "asistente" | "sistema";

export interface EventoDelHistorial {
  event_type: string;
  performed_by_ai: boolean;
  occurred_at: unknown;
  detail: Record<string, unknown> | null;
  /** `person.full_name`. Dato personal: el controlador decide si sale (#287). */
  actor_name: string | null;
  actor_kind: TipoDeActor;
  /** El rol de quien actuó en ESTA organización, si es uno solo. */
  actor_role: string | null;
}

/**
 * El historial de negocio de un objeto, con QUÉ CLASE de actor firmó cada
 * evento y con qué rol — #287, decisión interina del 02-10-2026.
 *
 * Hasta hoy el historial sólo sabía decir el nombre de la persona, así que
 * quitárselo a alguien dejaba el evento sin autor. Ahora cada evento lleva:
 *
 *   · `actor_kind`: `persona` si lo firma una identidad; si no la hay,
 *     `asistente` cuando el evento es del asistente de IA y `sistema` en el
 *     resto. No es dato personal.
 *   · `actor_role`: el rol de esa identidad en la organización del evento.
 *     `audit_event` guarda la identidad, NO la membresía con la que actuó, así
 *     que cuando la persona tiene dos roles distintos en la organización —pasa:
 *     el corpus trae a una gestora que además es representante— no se elige
 *     uno: sale `null`. Un rol adivinado es un dato falso con buena pinta.
 *   · `actor_name`: se lee siempre y el CONTROLADOR decide si lo sirve. Se
 *     resuelve aquí y no se guarda en la bitácora (`data/privacidad.md` §2.2).
 *
 * `membership` se lee bajo la RLS del contexto (`organization_id =
 * vt_current_org()`), la misma que acota `audit_event`: no cruza inquilinos.
 */
export const listarHistorial = async (
  tx: Tx,
  ctx: RequestContext,
  subjectType: string,
  subjectId: string,
): Promise<EventoDelHistorial[]> =>
  withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT a.event_type, a.performed_by_ai, a.occurred_at, a.detail,
                p.full_name AS actor_name,
                CASE WHEN a.actor_identity IS NOT NULL THEN 'persona'
                     WHEN a.performed_by_ai THEN 'asistente'
                     ELSE 'sistema' END AS actor_kind,
                (SELECT CASE WHEN count(DISTINCT m.role) = 1 THEN min(m.role) END
                   FROM membership m
                  WHERE m.vt_identity_id = a.actor_identity
                    AND m.organization_id = a.organization_id) AS actor_role
           FROM audit_event a
           LEFT JOIN vt_identity i ON i.id = a.actor_identity
           LEFT JOIN person p      ON p.id = i.person_id
          WHERE a.subject_type = $1 AND a.subject_id = $2
          ORDER BY a.occurred_at ASC, a.id ASC`,
        [subjectType, subjectId],
      ),
    ) as unknown as EventoDelHistorial[],
  );

/**
 * Las exportaciones masivas de la organización activa — VT-SEC-EXP-001.
 *
 * La bitácora de exportaciones se escribía desde el 06-09 y **no la podía leer
 * nadie**: `subject_type = 'export'` no estaba entre los tipos que acepta el
 * lector por sujeto, y además el sujeto de una exportación es la organización
 * entera, no una fila. Lo señaló una revisión adversarial el 07-09.
 *
 * Un registro que no se puede consultar no cumple «auditar exportaciones
 * masivas»: cumple escribirlas. Esto es la mitad que faltaba, y va por
 * organización porque es la pregunta que se hace de verdad —«quién se ha
 * descargado el catálogo y cuántas veces»— y no «qué le pasó a este objeto».
 */
export const listarExportaciones = async (tx: Tx, ctx: RequestContext): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT id, event_type, actor_identity, occurred_at, detail
           FROM audit_event
          WHERE subject_type = 'export'
          ORDER BY occurred_at DESC, id DESC
          LIMIT 200`,
      ),
    ),
  );

