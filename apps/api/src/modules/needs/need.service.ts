/**
 * Servicio de dominio Need — VS-01 (VT-ES-0017, VT-ES-0019).
 * Specs: S-005, S-007 (specs/001-vs01/spec.md). DDL: db/migrations/0002.
 *
 * Reglas inviolables materializadas aquí:
 *  - organization_id SIEMPRE de ctx (jamás del input) — VT-TST-VS01-013, ADR-026.
 *  - Toda query corre dentro de withTenantContext (RLS, ADR-042).
 *  - original_text y visibility no se tocan por guardado ordinario (VT-AI-01-001, VT-SEC-VIS-001).
 *  - audit_event.detail: solo IDs/códigos — nunca texto libre (data/privacidad.md §2.2).
 */
import { validarDetalle } from "../../bitacora/detalle";
import { TOPE_DEL_LISTADO } from "../../listado/tope";
import { aConsulta } from "../../busqueda/consulta";
import { esValidoCUT, validarCampoDeNecesidad } from "../../common/sanitize";
import { validarAccesoATenant, validarActualizacionAhora } from "../../common/tenant-access";
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes, type NeedDraftInput, type ChallengeDraftInput } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

/**
 * Un id que no es un UUID no llega a PostgreSQL.
 *
 * `need.id` y `challenge.id` son de tipo `uuid`, así que `WHERE id = $1` con
 * «no-es-un-uuid» no devuelve cero filas: revienta con 22P02 «invalid input
 * syntax for type uuid», el filtro global no reconoce esa excepción y sale un
 * **500 VT_INTERNAL_ERROR** donde el contrato promete 404. Además de ser un
 * error de servidor por un dato del cliente, distingue: un id malformado se
 * respondía distinto que uno válido-pero-ajeno, y B3 §33 exige que
 * inexistente y no-visible sean indistinguibles.
 *
 * Se comprueba en el servicio y no en cada controlador porque las siete rutas
 * del módulo pasan por estas cinco funciones; puesto arriba, una ruta nueva
 * nace protegida.
 */
// El hogar es `common/uuid`: «qué forma tiene un identificador» no es un
// concepto de este módulo. Se reexporta para no romper a quien ya lo importaba
// de aquí —`modules/challenges`, arista publicada de ADR-001— y para que no
// existan dos definiciones del mismo patrón, que es como empiezan a diferir.
import { ES_UUID } from "../../common/uuid";
export { ES_UUID };

/** El mismo 404 que da RLS, palabra por palabra: no se puede distinguir. */
const noExiste = (): never => {
  throw new DomainError(ErrorCodes.NOT_FOUND, "La necesidad no existe o no está disponible.");
};

/**
 * ¿El cliente mandó esta clave, aunque valga `null`?
 *
 * El UPDATE usaba `COALESCE($n, columna)`, que trata `null` como «no lo
 * toques». La pantalla manda `territory: null` justo cuando la persona BORRA el
 * campo, así que borrar y guardar no borraba nada: la recarga repintaba el
 * valor viejo bajo un «Borrador guardado». Con presencia explícita, ausente
 * sigue significando «no lo toques» —el guardado progresivo depende de eso— y
 * `null` significa «déjalo vacío», que es lo que la persona pidió.
 */
const mandado = (input: object, clave: string): boolean =>
  Object.prototype.hasOwnProperty.call(input, clave) &&
  (input as Record<string, unknown>)[clave] !== undefined;

/**
 * Claves que `audit_event.detail` puede llevar. Es una lista blanca y no una
 * convención: la regla «sólo identificadores y códigos» estaba escrita en tres sitios
 * y no la imponía nadie, así que bastaba un descuido para dejar un correo o un token
 * en una tabla append-only, de la que no se puede borrar (VT-SEC-AUD-001).
 *
 * Añadir una clave aquí es una decisión revisable en el PR; añadirla en la llamada, no.
 */
/*
 * La lista blanca de CLAVES que vivía aquí se retiró el 07-09-2026.
 *
 * Tenía diecisiete nombres de campo y sólo la aplicaba este módulo; los otros
 * dos caminos a la bitácora hacían un INSERT crudo. Y no la adoptaron por un
 * motivo concreto: adoptarla los habría roto, porque `rowCount`, `format`,
 * `from`, `to`, `code`, `label`, `sizeBytes` y una docena más se escriben hoy
 * y ninguno estaba en la lista.
 *
 * Una lista que nadie puede usar no es un control. Lo que sí se sostiene en los
 * doce módulos —y es lo que el motor comprueba— es la forma del VALOR, y eso
 * vive ahora en `bitacora/detalle.ts`, aplicado en las tres puertas.
 */

/**
 * Registra un evento de negocio. `detalle` admite sólo identificadores y códigos
 * estables: nada de texto libre, correos ni nombres (data/privacidad.md §2.2, L-049).
 * Lo que no cumpla, no se escribe: se lanza.
 */
export async function auditar(
  tx: Tx,
  ctx: RequestContext,
  eventType: string,
  subjectType: string,
  subjectId: unknown,
  performedByAi = false,
  detalle: Record<string, string | boolean | null> = {},
): Promise<void> {
  validarDetalle(detalle);
  // audit_event está bajo RLS con FORCE: su política exige
  // organization_id = vt_current_org(). Cuando auditar se llama desde una
  // transacción propia -el controlador lo hace al registrar la asistencia de
  // IA- nadie ha fijado vt.organization_id y el INSERT lo rechaza la política,
  // no un error de datos: el endpoint devolvía 500. Fijarlo aquí es inocuo
  // dentro de las funciones que ya abrieron contexto: es el mismo set_config
  // LOCAL con el mismo valor.
  //
  // El merge del 07-09-2026 traía aquí la misma consulta con la forma
  // `return withTenantContext(...)`. Es equivalente —la promesa se espera igual—
  // y se descartó para no perder el comentario de arriba, que es lo único que
  // explica por qué el withTenantContext existe. Quién lo mide: cualquier prueba
  // que audite desde una transacción propia; sin el contexto, la política RLS
  // rechaza el INSERT y el endpoint devuelve 500, no un error de datos.
  await withTenantContext(tx, ctx, async (t) =>
    t.query(
    `INSERT INTO audit_event (organization_id, actor_identity, event_type, subject_type, subject_id, performed_by_ai, detail, correlation_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
    [
      ctx.organizationId,
      ctx.identityId,
      eventType,
      subjectType,
      subjectId,
      performedByAi,
      JSON.stringify({ subjectId, ...detalle }),
      ctx.correlationId,
    ],
  ));
}

const audit = auditar;

/** Lee el historial de negocio de un objeto. RLS decide qué es visible. */
export const listarAuditoria = async (
  tx: Tx,
  ctx: RequestContext,
  subjectType: string,
  subjectId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT a.event_type, a.performed_by_ai, a.occurred_at, a.detail, p.full_name AS actor_name
           FROM audit_event a
           LEFT JOIN vt_identity i ON i.id = a.actor_identity
           LEFT JOIN person p      ON p.id = i.person_id
          WHERE a.subject_type = $1 AND a.subject_id = $2
          ORDER BY a.occurred_at ASC`,
        [subjectType, subjectId],
      ),
    ),
  );

/**
 * Separa el nombre que se lee del código oficial, sin rechazar el texto.
 *
 * Un CUT de cinco dígitos que existe en `comuna` se guarda en `commune_cut` y
 * el nombre oficial queda en `territory`, que es lo que las listas ya muestran.
 * Cualquier otro texto —«San Carlos», «Ñuble», vacío— se queda en `territory`.
 * `commune_cut` sólo recibe un CUT que la tabla conoce: la clave foránea
 * rechazaría «San Carlos» y el alta que ya existía dejaría de guardar.
 */
async function partirTerritorio(
  t: Tx,
  crudo: string | null | undefined,
): Promise<{ territory: string | null; commune_cut: string | null }> {
  if (crudo == null || crudo.trim() === "") return { territory: null, commune_cut: null };
  if (esValidoCUT(crudo)) {
    const fila = rows(await t.query(`SELECT nombre FROM comuna WHERE cut = $1`, [crudo]))[0];
    if (fila) return { territory: String(fila.nombre), commune_cut: crudo };
    return { territory: crudo, commune_cut: null };
  }
  const fila = rows(
    await t.query(`SELECT cut FROM comuna WHERE lower(nombre) = lower($1) LIMIT 1`, [crudo]),
  )[0];
  return { territory: crudo, commune_cut: fila ? String(fila.cut) : null };
}

/** Crear necesidad en borrador. Privada por defecto (default del DDL); org derivada del contexto. */
export const crearNecesidad = async (tx: Tx, ctx: RequestContext, input: NeedDraftInput): Promise<Row> => {
  validarCampoDeNecesidad("title", input.title);
  validarCampoDeNecesidad("description", input.description);

  return withTenantContext(tx, ctx, async (t) => {
    const lugar = await partirTerritorio(t, input.territory);
    const res = await t.query(
      `INSERT INTO need (organization_id, created_by, title, description, original_text, territory, commune_cut)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [
        ctx.organizationId, // nunca de input
        ctx.identityId,
        input.title ?? "",
        input.description ?? "",
        input.description ?? null, // texto original preservado desde el primer guardado (WF-06)
        lugar.territory,
        lugar.commune_cut,
      ],
    );
    const need = rows(res)[0];
    if (!need) throw new DomainError(ErrorCodes.CONFLICT, "La necesidad no pudo crearse.");
    await audit(t, ctx, "NeedCreated", "need", need.id);
    return need;
  });
};

/** Los cuatro del CHECK de `need.status`. Si la tabla gana uno, esta lista también. */
const ESTADOS_DE_NECESIDAD = ["draft", "structured", "converted", "archived"] as const;

export interface FiltrosDeListado {
  status?: string | undefined;
  q?: string | undefined;
  /** Cuántas filas como mucho. Ver TOPE_DEL_LISTADO. */
  limite?: number | undefined;
  desplazamiento?: number | undefined;
}


/**
 * Listado del tenant, con filtros opcionales.
 *
 * Un status que no existe es **400**, no una lista vacía: la lista vacía es
 * indistinguible de "no hay ninguna" y esconde la errata de quien llama
 * (S-009/CF3-3). La validación ocurre antes de abrir la transacción, porque no
 * necesita base para saber que `colombiana` no es un estado.
 *
 * `q` viaja SIEMPRE como parámetro. Interpolarlo le daría a cualquiera con
 * sesión un SELECT arbitrario dentro de su propio tenant, y RLS no protege de
 * un OR añadido al WHERE: filtra filas, no repara consultas.
 *
 * La búsqueda va por el índice GIN `need.busqueda` (0047: to_tsvector de
 * title+description), NO por `title ILIKE '%q%'`: aquel hacía scan secuencial
 * —insostenible a escala nacional, donde una organización grande tiene miles de
 * necesidades— y no usaba el índice que ya existía. `aConsulta` es el mismo
 * conversor del buscador global: normaliza la eñe, pone prefijo en la última
 * palabra («riego arand» encuentra «riego para arándanos») y deja fuera todo lo
 * que no sea letra o dígito —el `%`, el `_` y las comillas del ataque no llegan
 * a existir como consulta, en vez de escaparse a mano—.
 */
/**
 * El WHERE del listado, en un solo sitio: lo usan la consulta que trae la página
 * y la que cuenta el total. Copiarlo sería garantizar que un día digan cosas
 * distintas sobre las mismas filas.
 */
const condicionesDeListado = (filtros: FiltrosDeListado) => {
  const condiciones: string[] = [];
  const params: unknown[] = [];

  if (filtros.status !== undefined && filtros.status !== "") {
    if (!(ESTADOS_DE_NECESIDAD as readonly string[]).includes(filtros.status)) {
      throw new DomainError(
        ErrorCodes.VALIDATION_FAILED,
        `El estado "${filtros.status}" no existe. Estados válidos: ${ESTADOS_DE_NECESIDAD.join(", ")}.`,
      );
    }
    params.push(filtros.status);
    condiciones.push(`status = $${params.length}`);
  }

  if (filtros.q !== undefined && filtros.q !== "") {
    // `aConsulta` puede devolver null (texto demasiado corto o sólo símbolos):
    // `to_tsquery('spanish', NULL)` es NULL y `busqueda @@ NULL` no trae filas,
    // que es la respuesta correcta a «no hay bastante que buscar».
    params.push(aConsulta(filtros.q));
    condiciones.push(`busqueda @@ to_tsquery('spanish', $${params.length})`);
  }

  return { donde: condiciones.length > 0 ? ` WHERE ${condiciones.join(" AND ")}` : "", params };
};

export const listarNecesidades = async (
  tx: Tx,
  ctx: RequestContext,
  filtros: FiltrosDeListado = {},
): Promise<Row[]> => {
  const { donde, params } = condicionesDeListado(filtros);

  // El tope va en la CONSULTA, no en un slice después: traer diez mil filas para
  // devolver doscientas es el mismo trabajo para la base y el mismo tiempo para
  // quien espera. Y el orden es estable —`updated_at` puede repetirse, `id` no—
  // porque sin desempate una página puede repetir o saltarse filas.
  params.push(filtros.limite ?? TOPE_DEL_LISTADO);
  const limite = `$${params.length}`;
  params.push(filtros.desplazamiento ?? 0);
  const desplazamiento = `$${params.length}`;

  return withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT * FROM need${donde} ORDER BY updated_at DESC, id DESC LIMIT ${limite} OFFSET ${desplazamiento}`,
        params,
      ),
    ),
  );
};

/**
 * Cuántas hay EN TOTAL con esos mismos filtros, sin tope y sin desplazamiento.
 *
 * Existe por un defecto que duró un día: el tope del listado se puso el 06-09 y
 * se puso mudo, así que cien filas de cien y cien de ciento tres se leían igual.
 * Sin este número, el corte no se puede decir; y un corte que no se dice es una
 * lista incompleta que parece completa.
 *
 * Los filtros se construyen con el MISMO código que la consulta de arriba —
 * `condicionesDeListado`— y no copiados. Dos listas de condiciones que hay que
 * mantener a la par son dos listas que un día dejan de estarlo, y entonces el
 * total contaría una cosa y la página mostraría otra.
 */
export const contarNecesidades = async (
  tx: Tx,
  ctx: RequestContext,
  filtros: FiltrosDeListado = {},
): Promise<number> => {
  const { donde, params } = condicionesDeListado(filtros);
  return withTenantContext(tx, ctx, async (t) => {
    const fila = rows(
      await t.query(`SELECT count(*)::text AS n FROM need${donde}`, params),
    )[0] as { n: string } | undefined;
    return Number(fila?.n ?? 0);
  });
};

export const obtenerNecesidad = async (tx: Tx, ctx: RequestContext, id: string): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!ES_UUID.test(id)) noExiste();
    const need = rows(await t.query(`SELECT * FROM need WHERE id = $1`, [id]))[0];
    // RLS ya filtró: inexistente y no-autorizado son indistinguibles (B3 §33).
    if (!need) noExiste();
    // Validación explícita de tenant (VT-08: IDOR prevention, defensa en profundidad)
    validarAccesoATenant(need, ctx, `need/${id}`);
    return need!;
  });

/**
 * Estados en los que la necesidad ya no es un borrador.
 *
 * La pantalla lo sabe desde siempre (`locked` en `needs/[id]/page.tsx`) y el
 * stepper de conversión se lo dice a la persona: «la necesidad se conserva y
 * deja de ser editable como borrador». Pero era un control de navegador: el
 * PATCH seguía abierto por HTTP y devolvía 200, así que el texto que el desafío
 * cita se podía reescribir por detrás. El servicio hermano de desafíos ya
 * impone exactamente esta regla (`editarBorrador` → 409 fuera de `draft`).
 *
 * `origin/main` no trae este control. Se conserva: es lo único que cierra el
 * PATCH por HTTP, y perderlo en el merge dejaría el agujero abierto otra vez.
 */
const NO_EDITABLES = new Set(["converted", "archived"]);

/** Guardado progresivo: no publica, no toca original_text ni visibility (S-005).
 *  B-06 (de `origin/main`): validación optimista de versión como precondición.
 */
export const guardarBorrador = async (tx: Tx, ctx: RequestContext, id: string, input: NeedDraftInput): Promise<Row> => {
  if (mandado(input, "title")) validarCampoDeNecesidad("title", input.title);
  if (mandado(input, "description")) validarCampoDeNecesidad("description", input.description);

  return withTenantContext(tx, ctx, async (t) => {
    if (!ES_UUID.test(id)) noExiste();
    const need = rows(await t.query(`SELECT * FROM need WHERE id = $1`, [id]))[0];
    // `noExiste()` en vez del `throw` literal de origin/main: es la misma
    // respuesta, escrita en un solo sitio y ya usada por el resto del archivo.
    if (!need) noExiste();
    if (NO_EDITABLES.has(String(need!.status))) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Esta necesidad ya no está en borrador y no puede editarse.",
      );
    }

    /*
     * B-06, bloqueo optimista, de `origin/main`. La columna `version` la crea
     * `0048_bloqueo_optimista_y_ultimo_contexto.sql` —su migración 0012,
     * renumerada al final porque aquí ya hay 41 selladas—.
     */
    if (input.expectedVersion !== undefined && input.expectedVersion !== need!.version) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "La necesidad fue modificada por otro usuario. Recarga y reinicia el cambio.",
      );
    }

    /*
     * Solo las columnas que el cliente mandó. `null` significa «déjalo vacío»;
     * ausente significa «no lo toques» (guardado progresivo, S-005).
     *
     * De origin/main se toma el bloqueo optimista y el `version = version + 1`,
     * y se descarta su COALESCE, que convierte el «déjalo vacío» en «no lo
     * toques» y devuelve el valor viejo bajo un «Borrador guardado».
     */
    const asignaciones: string[] = [];
    const params: unknown[] = [id];
    const poner = (columna: string, valor: unknown) => {
      params.push(valor);
      asignaciones.push(`${columna} = $${params.length}`);
    };
    if (mandado(input, "title")) poner("title", input.title ?? "");
    if (mandado(input, "description")) poner("description", input.description ?? "");
    if (mandado(input, "territory")) {
      const lugar = await partirTerritorio(t, input.territory);
      poner("territory", lugar.territory);
      poner("commune_cut", lugar.commune_cut);
    }

    const res = await t.query(
      `UPDATE need SET ${[...asignaciones, "version = version + 1", "updated_at = now()"].join(", ")} WHERE id = $1 RETURNING *`,
      params,
    );
    const updated = rows(res)[0];
    if (!updated) throw new DomainError(ErrorCodes.CONFLICT, "El borrador no pudo guardarse.");
    // Validación de tenant en resultado (VT-08: IDOR prevention)
    validarActualizacionAhora(updated, ctx);
    await audit(t, ctx, "NeedUpdated", "need", id);
    return updated;
  });
};

/** Conversión transaccional Need→Challenge: conserva la Need y el vínculo (S-007, VT-M03-RF-002). */
export const convertirEnDesafio = async (tx: Tx, ctx: RequestContext, needId: string, input: ChallengeDraftInput): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!ES_UUID.test(needId)) noExiste();
    const need = rows(await t.query(`SELECT * FROM need WHERE id = $1 FOR UPDATE`, [needId]))[0];
    if (!need) noExiste();
    if (need!.status === "converted")
      throw new DomainError(ErrorCodes.NEED_ALREADY_CONVERTED, "Esta necesidad ya fue convertida en desafío.");
    const res = await t.query(
      `INSERT INTO challenge (organization_id, need_id, created_by, title, objective, scope)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [ctx.organizationId, needId, ctx.identityId, input.title ?? need!.title, input.objective ?? null, input.scope ?? null],
    );
    const challenge = rows(res)[0];
    if (!challenge) throw new DomainError(ErrorCodes.CONFLICT, "El desafío no pudo crearse.");
    await t.query(`UPDATE need SET status = 'converted', updated_at = now() WHERE id = $1`, [needId]);
    await audit(t, ctx, "ChallengeCreated", "challenge", challenge.id);
    await audit(t, ctx, "NeedConverted", "need", needId);
    return challenge;
  });
