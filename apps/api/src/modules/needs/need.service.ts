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
import { validarCampoDeNecesidad, validarCamposDeTexto } from "../../common/sanitize";
import { validarAccesoATenant, validarActualizacionAhora } from "../../common/tenant-access";
import { MotivoDeConflicto, motivoDeConflicto } from "../../common/motivo-de-conflicto";
import { traducirRestricciones } from "../../common/errores-pg";
import { RESTRICCION_NECESIDAD_DE_EMPRESA } from "../../common/rol-y-tipo";
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes, type NeedDraftInput, type ChallengeDraftInput, type NeedValidacionInput } from "@vt/contracts";
import { withAdmissibilityReviewContext, withCanalValidationContext, withTenantContext, type Tx } from "@vt/auth";
import { conLecturaDeLaRegion } from "./lectura-de-la-region";
import { esGobiernoRegional } from "../../common/actor";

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
 *
 * `organizacionDelHistorial` es, casi siempre, la del contexto. La excepción,
 * desde la 0124 (#005): la constancia de validar el canal —y la conversión de
 * una necesidad del canal ajena— se escribe en el historial de la DUEÑA de la
 * necesidad. Lo exige el disparador `audit_event_sujeto_need_valido` (un evento
 * sobre una necesidad es de su organización) y lo confirma la política
 * `audit_event_decision_de_validacion_del_canal`: ese INSERT sólo pasa con
 * mandato, identidad de la sesión, `detail.reviewerOrganizationId` = la del
 * contexto y la necesidad movida en ESTA transacción (mismo reparto que la
 * 0081 escribió en la bitácora de quien presenta el desafío).
 */
export async function auditar(
  tx: Tx,
  ctx: RequestContext,
  eventType: string,
  subjectType: string,
  subjectId: unknown,
  performedByAi = false,
  detalle: Record<string, unknown> = {},
  organizacionDelHistorial: string = ctx.organizationId ?? "",
): Promise<void> {
  validarDetalle(detalle, eventType);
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
      organizacionDelHistorial,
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
          ORDER BY a.occurred_at ASC, a.id ASC`,
        [subjectType, subjectId],
      ),
    ),
  );

/**
 * El texto libre de territorio, recortado. Es el camino del cliente que no
 * manda `communeCut`; con comuna, `territory` no sale de aquí sino del catálogo.
 */
function territorioComoNombre(crudo: string | null | undefined): string | null {
  if (crudo == null || crudo.trim() === "") return null;
  return crudo.trim();
}

/*
 * ─────────────────────────────────────────── El territorio es una COMUNA (#296)
 *
 * `need.commune_cut` (0069) lleva el Código Único Territorial y tiene clave
 * foránea a `comuna`. Hasta el 01-10-2026 no se escribía: la pantalla elegía
 * la comuna de una lista y mandaba sólo el NOMBRE, así que «Chillán» y
 * «Chillan» eran dos territorios en los indicadores.
 *
 * Las reglas, que son las mismas al crear y al guardar:
 *
 *  · Viene `communeCut` con un código → se comprueba contra el catálogo, se
 *    guarda, y `territory` pasa a ser el nombre OFICIAL de esa comuna.
 *  · Vienen `communeCut` y `territory` y no casan → MANDA EL CUT. El texto del
 *    cliente se descarta: es el dato que se puede escribir mal, y el código no.
 *    No es un 400 porque la pantalla de hoy manda los dos y un error ahí
 *    bloquearía un guardado que tiene una lectura inequívoca.
 *  · Viene `communeCut: null` → se quita la comuna. Si la necesidad TENÍA
 *    comuna, `territory` era su nombre derivado y se va con ella; si no la
 *    tenía, `territory` es texto libre anterior a #296 y no se toca: un null
 *    no borra lo que no puso. Con `territory` al lado, queda ese texto.
 *  · Sólo viene `territory` (cliente antiguo) → texto libre, como siempre, y
 *    `commune_cut` no se toca.
 *  · No viene ninguno → no se toca nada (guardado progresivo, S-005).
 *
 * El catálogo se consulta ANTES de escribir: la clave foránea rechazaría un
 * código inexistente con 23503, que el filtro global no traduce y saldría como
 * un 500 por un dato del cliente.
 */
const ES_CUT = /^[0-9]{5}$/;

const errorDeComuna = (que: string): DomainError =>
  new DomainError(
    ErrorCodes.VALIDATION_FAILED,
    `${que} y no se guardó nada. Vuelve a elegir la comuna de la lista.`,
    // Sólo el nombre del campo, nunca el valor rechazado (#219).
    [{ field: "communeCut" }],
  );

/**
 * Qué pidió el cliente sobre la comuna: `undefined` no la nombró, `null` la
 * quita, y una cadena es un CUT con la forma correcta (falta ver si existe).
 * No necesita base, así que se llama antes de abrir la transacción.
 */
function comunaPedida(input: NeedDraftInput): string | null | undefined {
  if (!mandado(input, "communeCut")) return undefined;
  const crudo: unknown = input.communeCut;
  if (crudo === null) return null;
  if (typeof crudo === "string") {
    const cut = crudo.trim();
    // Vacío es «sin comuna», igual que en la ficha de organización (`comunaCut`).
    if (cut === "") return null;
    if (ES_CUT.test(cut)) return cut;
  }
  throw errorDeComuna("La comuna se identifica con su código territorial de 5 dígitos");
}

/** La comuna del catálogo, o el 400 de «no existe». Va dentro de la transacción. */
async function comunaDelCatalogo(t: Tx, cut: string): Promise<{ cut: string; nombre: string }> {
  const fila = rows(await t.query(`SELECT cut, nombre FROM comuna WHERE cut = $1`, [cut]))[0];
  if (!fila) throw errorDeComuna("La comuna elegida no está en el catálogo de comunas");
  return { cut: String(fila.cut), nombre: String(fila.nombre) };
}

/**
 * Lo que la lectura añade a la fila de `need`: el nombre de la comuna y su
 * región, DERIVADOS del catálogo en cada lectura y no guardados aparte. Si el
 * Estado renombra una comuna, la ficha lo dice sin migrar nada. `n` es el alias
 * de la fila de necesidad en la consulta que lo use.
 */
const CON_COMUNA = `n.*, c.nombre AS commune_name, r.codigo AS region_code, r.nombre_corto AS region_name`;
const UNIR_COMUNA = `LEFT JOIN comuna c ON c.cut = n.commune_cut LEFT JOIN region r ON r.codigo = c.region_codigo`;

/**
 * Los tres campos de texto que escribe una necesidad, validados por el MISMO
 * código al crear y al guardar (#219). Antes cada camino tenía su lista y
 * ninguna incluía `territory`: el PATCH guardaba `<img onerror>` con 200.
 *
 * `territory` NO se valida contra el catálogo `comuna`: mandado solo, sigue
 * siendo texto (`boundary.test.ts` B-TERR-3). Lo que sí se valida contra el
 * catálogo es `communeCut` (#296, `comunaPedida`), y cuando viene, `territory`
 * se deriva de él. Rechazar el texto libre es una decisión de producto.
 *
 * El pipe global ya rechaza estas marcas en el cuerpo; esto es defensa en
 * profundidad para quien llame al servicio sin pasar por HTTP.
 */
const CAMPOS_DE_TEXTO = ["title", "description", "territory"] as const;
/** El tope que el contrato promete para el título (`NeedDraftInput.title maxLength`). */
const TITULO_MAXIMO = 300;
function validarTextosDeNecesidad(input: NeedDraftInput): void {
  for (const campo of CAMPOS_DE_TEXTO) validarCampoDeNecesidad(campo, input[campo]);
  // El contrato dice 300 y hasta el 01-10-2026 sólo lo cumplía el `maxLength`
  // del formulario: ni el DDL ni este servicio acotaban nada (dictamen BE, H-01).
  if (typeof input.title === "string" && input.title.length > TITULO_MAXIMO) {
    throw new DomainError(
      ErrorCodes.VALIDATION_FAILED,
      `El título no puede pasar de ${TITULO_MAXIMO} caracteres y no se guardó nada. Acórtalo y vuelve a guardar.`,
      [{ field: "title" }],
    );
  }
}

/* ─────────────────────────────────────────── #005: los campos del canal
 *
 * Sólo una sesión TERRITORIAL los escribe (el formulario del canal); cualquier
 * otra sesión los ignora y su alta sigue naciendo `plataforma` con las columnas
 * del canal en NULL. `origin` lo fija la SESIÓN, jamás el cliente (ADR-026):
 * «de dónde nace» es procedencia, no un dato que se elige. Los valores se
 * validan aquí —contra catálogo y forma— porque un rechazo del DDL saldría
 * como 500 por un dato del cliente.
 */
const VISIBILIDADES_DESEADAS = ["private", "ecosystem", "public"] as const;
/** Los mismos CHECK de la 0125. El archivo los repite en `carga.service`: este
 *  módulo no importa el interior del canal (ADR-001). */
const BENEFICIARIOS_DEL_CANAL = ["personas", "familias", "organizaciones", "territorio"] as const;
const URGENCIAS_DEL_CANAL = ["baja", "media", "alta"] as const;
/** `need.estimated_beneficiaries` es `integer`: una cifra mayor llegaba a la
 *  base y volvía 500. El mismo tope está en `carga.service` (#470). */
const TOPE_DE_PERSONAS_AFECTADAS = 2_147_483_647;
const ES_CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const CAMPOS_DEL_CANAL_VACIOS = {
  desiredVisibility: null,
  sectorCode: null,
  contactEmail: null,
  estimatedBeneficiaries: null,
  beneficiaryKind: null,
  urgency: null,
} as const;

function validarCamposDelCanal(input: NeedDraftInput): {
  desiredVisibility: string | null;
  sectorCode: string | null;
  contactEmail: string | null;
  estimatedBeneficiaries: number | null;
  beneficiaryKind: string | null;
  urgency: string | null;
} {
  if (
    typeof input.desiredVisibility === "string" &&
    input.desiredVisibility.trim() !== "" &&
    !(VISIBILIDADES_DESEADAS as readonly string[]).includes(input.desiredVisibility)
  ) {
    throw new DomainError(
      ErrorCodes.VALIDATION_FAILED,
      "La visibilidad que marcaste no es una de las opciones y no se guardó nada. Elígela de la lista.",
      [{ field: "desiredVisibility" }],
    );
  }
  if (typeof input.contactEmail === "string" && input.contactEmail.trim() !== "" && !ES_CORREO.test(input.contactEmail.trim())) {
    throw new DomainError(
      ErrorCodes.VALIDATION_FAILED,
      "El correo de la organización no tiene forma de correo y no se guardó nada. Revísalo.",
      [{ field: "contactEmail" }],
    );
  }
  if (
    input.estimatedBeneficiaries != null &&
    (!Number.isInteger(input.estimatedBeneficiaries) ||
      input.estimatedBeneficiaries < 0 ||
      input.estimatedBeneficiaries > TOPE_DE_PERSONAS_AFECTADAS)
  ) {
    throw new DomainError(
      ErrorCodes.VALIDATION_FAILED,
      `La cantidad de personas afectadas tiene que ser un número entero entre 0 y ${TOPE_DE_PERSONAS_AFECTADAS}, y no se guardó nada. Revísala.`,
      [{ field: "estimatedBeneficiaries" }],
    );
  }
  return {
    desiredVisibility:
      typeof input.desiredVisibility === "string" && input.desiredVisibility.trim() !== ""
        ? input.desiredVisibility
        : null,
    sectorCode:
      typeof input.sectorCode === "string" && input.sectorCode.trim() !== "" ? input.sectorCode.trim() : null,
    contactEmail:
      typeof input.contactEmail === "string" && input.contactEmail.trim() !== "" ? input.contactEmail.trim() : null,
    estimatedBeneficiaries: input.estimatedBeneficiaries ?? null,
    beneficiaryKind: deCatalogoDelCanal(
      input.beneficiaryKind,
      BENEFICIARIOS_DEL_CANAL,
      "beneficiaryKind",
      "El tipo de beneficiario no es uno de la lista y no se guardó nada. Elígelo de nuevo.",
    ),
    urgency: deCatalogoDelCanal(
      input.urgency,
      URGENCIAS_DEL_CANAL,
      "urgency",
      "La urgencia no es una de la lista (baja, media o alta) y no se guardó nada. Elígela de nuevo.",
    ),
  };
}

/** Un valor del catálogo, o null si no vino. Fuera de la lista es 400: un
 *  CHECK del DDL saldría como 500 por un dato del cliente. */
function deCatalogoDelCanal(
  valor: unknown,
  lista: readonly string[],
  campo: string,
  invalido: string,
): string | null {
  if (typeof valor !== "string" || valor.trim() === "") return null;
  if ((lista as readonly string[]).includes(valor)) return valor;
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, invalido, [{ field: campo }]);
}

/** Crear necesidad en borrador. Privada por defecto (default del DDL); org derivada del contexto. */
export const crearNecesidad = async (
  tx: Tx,
  ctx: RequestContext,
  input: NeedDraftInput,
  idempotencyKey?: string,
): Promise<Row> => {
  validarTextosDeNecesidad(input);
  const pedida = comunaPedida(input);
  // #005 (T009): la clave de idempotencia acota su longitud; el UNIQUE la
  // hace de segunda llave y el advisory lock serializa a las concurrentes.
  const clave = idempotencyKey && idempotencyKey.trim() !== "" ? idempotencyKey.trim().slice(0, 200) : null;

  /*
   * #333 (I-4), ampliada por #005 (0120): una necesidad la registra una
   * empresa o una organización territorial. Quien lo decide primero es el
   * guard (`need.create` mira `ctx.organizationKind`); la base lo impone por su
   * cuenta con el disparador `need_la_registra_una_empresa` (0085/0120), que
   * mira a la organización dueña y no a la membresía. Si alguien llega aquí sin
   * pasar por el guard, ese rechazo sale como 403 con la misma frase, no como
   * un 500 con el texto del motor.
   */
  // #005: el canal sólo se escribe desde una sesión territorial; el origen
  // lo fija la sesión, no el cliente.
  // Canal: todos los campos del formulario. Plataforma/empresa: sector opcional
  // en el parseo, pero comuna y sector pasan a ser obligatorios en el alta nueva
  // (decisión de calidad en origen, 17-12-2026). Históricos con NULL se conservan.
  const delCanal =
    ctx.organizationKind === "territorial"
      ? validarCamposDelCanal(input)
      : {
          ...CAMPOS_DEL_CANAL_VACIOS,
          sectorCode:
            typeof input.sectorCode === "string" && input.sectorCode.trim() !== ""
              ? input.sectorCode.trim()
              : null,
        };
  const origin = ctx.organizationKind === "territorial" ? "canal_formulario" : "plataforma";

  /*
   * #005 (T010): el formulario del canal se envía completo o no se envía. La
   * comuna, el sector, el correo, el título (formulario.md), el tipo de
   * beneficiario y la urgencia (FR-016) y la declaración (FR-020) son del
   * alta del canal, y su ausencia es un 400 que dice cuál falta. El alta de
   * plataforma (empresa) exige comuna del catálogo y sector; puede nacer sin
   * título (S-005). El guardado progresivo (`guardarBorrador`) sigue campo a
   * campo.
   */
  const tituloDelCanal = typeof input.title === "string" ? input.title.trim() : "";
  if (ctx.organizationKind === "empresa") {
    if (typeof pedida !== "string") {
      throw new DomainError(
        ErrorCodes.VALIDATION_FAILED,
        "Falta la comuna del catálogo y no se guardó nada. Elígela de la lista y vuelve a enviar.",
        [{ field: "communeCut" }],
      );
    }
    if (delCanal.sectorCode === null) {
      throw new DomainError(
        ErrorCodes.VALIDATION_FAILED,
        "Falta el sector y no se guardó nada. Elígelo de la lista y vuelve a enviar.",
        [{ field: "sectorCode" }],
      );
    }
  }
  if (ctx.organizationKind === "territorial") {
    if (typeof pedida !== "string") {
      throw new DomainError(
        ErrorCodes.VALIDATION_FAILED,
        "Falta la comuna del catálogo y no se guardó nada. Elígela de la lista y vuelve a enviar.",
        [{ field: "communeCut" }],
      );
    }
    if (delCanal.sectorCode === null) {
      throw new DomainError(
        ErrorCodes.VALIDATION_FAILED,
        "Falta el sector y no se guardó nada. Elígelo de la lista y vuelve a enviar.",
        [{ field: "sectorCode" }],
      );
    }
    if (delCanal.contactEmail === null) {
      throw new DomainError(
        ErrorCodes.VALIDATION_FAILED,
        "Falta el correo de la organización y no se guardó nada. Escríbelo y vuelve a enviar.",
        [{ field: "contactEmail" }],
      );
    }
    if (tituloDelCanal === "") {
      throw new DomainError(
        ErrorCodes.VALIDATION_FAILED,
        "Falta el título y no se guardó nada. Escríbelo y vuelve a enviar.",
        [{ field: "title" }],
      );
    }
    if (delCanal.beneficiaryKind === null) {
      throw new DomainError(
        ErrorCodes.VALIDATION_FAILED,
        "Falta el tipo de beneficiario y no se guardó nada. Elígelo de la lista y vuelve a enviar.",
        [{ field: "beneficiaryKind" }],
      );
    }
    if (delCanal.urgency === null) {
      throw new DomainError(
        ErrorCodes.VALIDATION_FAILED,
        "Falta la urgencia y no se guardó nada. Elígela de la lista y vuelve a enviar.",
        [{ field: "urgency" }],
      );
    }
    /* FR-020: sin la declaración no hay borrador. Sólo `true` la declara: un
     * «true» de texto, un 1 o la ausencia no son una declaración. La pantalla
     * ya lo impide, pero el contrato (formulario.md) lo pide al servidor. */
    if (input.consent !== true) {
      throw new DomainError(
        ErrorCodes.VALIDATION_FAILED,
        "Falta la declaración de que la información se entrega para gestionar necesidades territoriales, y no se guardó nada. Márcala y vuelve a enviar.",
        [{ field: "consent" }],
      );
    }
  }

  return traducirRestricciones(() => withTenantContext(tx, ctx, async (t) => {
    // #005 (T009): con candado por (organización, clave), el reenvío devuelve
    // el borrador original —mismo 201— sin crear ni auditar de más.
    if (clave) {
      await t.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [`${ctx.organizationId}:${clave}`]);
      const previas = rows(
        await t.query(
          `SELECT need_id FROM need_idempotencia WHERE organization_id = $1 AND idempotency_key = $2`,
          [ctx.organizationId, clave],
        ),
      );
      if (previas.length > 0) {
        const original = rows(
          await t.query(`SELECT ${CON_COMUNA} FROM need n ${UNIR_COMUNA} WHERE n.id = $1`, [
            (previas[0] as { need_id: string }).need_id,
          ]),
        )[0];
        if (original) return original;
      }
    }
    const comuna = typeof pedida === "string" ? await comunaDelCatalogo(t, pedida) : null;
    // #005: el sector se valida contra el catálogo ANTES de escribir (23503
    // saldría como 500 por un dato del cliente).
    if (delCanal.sectorCode) {
      const sector = rows(await t.query(`SELECT 1 AS ok FROM need_sector WHERE code = $1`, [delCanal.sectorCode]));
      if (sector.length === 0) {
        throw new DomainError(
          ErrorCodes.VALIDATION_FAILED,
          "El sector que elegiste no está en el catálogo y no se guardó nada. Vuelve a elegirlo de la lista.",
          [{ field: "sectorCode" }],
        );
      }
    }
    const res = await t.query(
      `WITH n AS (
         INSERT INTO need (organization_id, created_by, title, description, original_text, territory, commune_cut,
                           origin, desired_visibility, sector_code, contact_email, estimated_beneficiaries,
                           beneficiary_kind, urgency)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) RETURNING *
       )
       SELECT ${CON_COMUNA} FROM n ${UNIR_COMUNA}`,
      [
        ctx.organizationId, // nunca de input
        ctx.identityId,
        ctx.organizationKind === "territorial" ? tituloDelCanal : (input.title ?? ""),
        input.description ?? "",
        input.description ?? null, // texto original preservado desde el primer guardado (WF-06)
        // Con comuna, el nombre sale del catálogo y no del cuerpo (#296).
        comuna ? comuna.nombre : territorioComoNombre(input.territory),
        comuna ? comuna.cut : null,
        origin, // #005: procedencia, la fija la sesión
        delCanal.desiredVisibility,
        delCanal.sectorCode,
        delCanal.contactEmail,
        delCanal.estimatedBeneficiaries,
        delCanal.beneficiaryKind,
        delCanal.urgency,
      ],
    );
    const need = rows(res)[0];
    if (!need) throw new DomainError(ErrorCodes.CONFLICT, "La necesidad no pudo crearse.");
    if (clave) {
      await t.query(
        `INSERT INTO need_idempotencia (organization_id, idempotency_key, need_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [ctx.organizationId, clave, need.id],
      );
    }
    await audit(t, ctx, "NeedCreated", "need", need.id);
    return need;
  }), {
    [RESTRICCION_NECESIDAD_DE_EMPRESA]: {
      codigo: ErrorCodes.AUTH_FORBIDDEN,
      mensaje:
        "Las necesidades las registra una empresa o una organización territorial, y la organización con la que estás trabajando no lo es. " +
        "Si representas a una empresa o a una organización territorial, cambia a ese contexto desde la barra superior; " +
        "si todavía no tienes acceso a ella, pídeselo a quien administra la plataforma.",
    },
  });
};

/** Los cuatro del CHECK de `need.status`. Si la tabla gana uno, esta lista también. */
const ESTADOS_DE_NECESIDAD = ["draft", "structured", "converted", "archived"] as const;

export interface FiltrosDeListado {
  status?: string | undefined;
  q?: string | undefined;
  /**
   * Sólo las de esta comuna, por su CUT (#296). Se filtra por el CÓDIGO y no
   * por el nombre: «Chillán» y «Chillan» son la misma comuna y un filtro por
   * texto las separaría otra vez.
   */
  communeCut?: string | undefined;
  /** Qué clase de territorio tiene la necesidad. Ver `TIPOS_DE_TERRITORIO`. */
  territorio?: string | undefined;
  /** Cuántas filas como mucho. Ver TOPE_DEL_LISTADO. */
  limite?: number | undefined;
  desplazamiento?: number | undefined;
}

/**
 * Las tres situaciones del territorio de una necesidad, que parten el listado
 * sin solaparse (#296):
 *
 *  · `comuna`  — tiene código: es una comuna del catálogo.
 *  · `texto`   — tiene texto y no tiene código: se escribió antes de que la
 *                comuna se eligiera de la lista y la conciliación no la pudo
 *                casar. Es la bandeja de «falta que una persona elija la comuna».
 *  · `ninguno` — no se indicó territorio.
 *
 * El predicado de `texto` es, letra por letra, el de las candidatas de
 * `tools/conciliar-territorio`: lo que el informe cuenta como «sin conciliar»
 * es lo que este filtro enseña.
 */
const TIPOS_DE_TERRITORIO: Record<string, string> = {
  comuna: `commune_cut IS NOT NULL`,
  texto: `commune_cut IS NULL AND NULLIF(TRIM(territory), '') IS NOT NULL`,
  ninguno: `commune_cut IS NULL AND NULLIF(TRIM(territory), '') IS NULL`,
};

/** El 400 del filtro de comuna. Como el de escritura, nombra el campo y no repite el valor. */
const errorDeFiltroDeComuna = (que: string): DomainError =>
  new DomainError(
    ErrorCodes.VALIDATION_FAILED,
    `${que}. Elige la comuna de la lista para filtrar.`,
    [{ field: "communeCut" }],
  );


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
const condicionesDeListado = (filtros: FiltrosDeListado, ctx?: RequestContext) => {
  const condiciones: string[] = [];
  const params: unknown[] = [];
  /*
   * #355 (0112, I-29): quien OBSERVA —un organismo del Estado; lo que lee de
   * otra organización es la ficha mínima (título, estado, región)— no filtra
   * por lo que la ficha no le enseña. Si buscara en la descripción o filtrara
   * por comuna, el recuento y la página le dirían qué palabras dice una
   * necesidad o en qué comuna está sin enseñárselas: un oráculo. Se mira el
   * TIPO y no la relación, a propósito: falla cerrado para cualquier organismo
   * del Estado, que no tiene necesidades propias (0085).
   */
  const observa = ctx?.organizationKind === "estado";
  if (observa && ((filtros.communeCut ?? "") !== "" || (filtros.territorio ?? "") !== "")) {
    throw new DomainError(
      ErrorCodes.VALIDATION_FAILED,
      "La lectura de un organismo del Estado no se filtra por comuna ni por territorio: filtra por estado o busca por título.",
      [{ field: (filtros.communeCut ?? "") !== "" ? "communeCut" : "territorio" }],
    );
  }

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
    // Quien observa busca SÓLO en el título (ver arriba): la descripción no le llega.
    condiciones.push(
      observa
        ? `to_tsvector('spanish', coalesce(title, '')) @@ to_tsquery('spanish', $${params.length})`
        : `busqueda @@ to_tsquery('spanish', $${params.length})`,
    );
  }

  if (filtros.communeCut !== undefined && filtros.communeCut !== "") {
    // La FORMA se mira aquí, sin base. Que EXISTA lo mira `exigirComunaDelFiltro`.
    if (!ES_CUT.test(filtros.communeCut)) {
      throw errorDeFiltroDeComuna("La comuna se filtra por su código territorial de 5 dígitos");
    }
    params.push(filtros.communeCut);
    condiciones.push(`commune_cut = $${params.length}`);
  }

  if (filtros.territorio !== undefined && filtros.territorio !== "") {
    const condicion = Object.prototype.hasOwnProperty.call(TIPOS_DE_TERRITORIO, filtros.territorio)
      ? TIPOS_DE_TERRITORIO[filtros.territorio]
      : undefined;
    if (!condicion) {
      throw new DomainError(
        ErrorCodes.VALIDATION_FAILED,
        `Ese filtro de territorio no existe. Usa uno de: ${Object.keys(TIPOS_DE_TERRITORIO).join(", ")}.`,
        [{ field: "territorio" }],
      );
    }
    // Texto constante de la tabla de arriba: nada del cliente llega al SQL.
    condiciones.push(`(${condicion})`);
  }

  return { donde: condiciones.length > 0 ? ` WHERE ${condiciones.join(" AND ")}` : "", params };
};

/**
 * Con qué alcance se LISTA — #327; decisiones I-5 e I-6, ratificadas el 13-10-2026.
 *
 * Por defecto, el de siempre: sólo lo de la organización del contexto. Con
 * `conLasDeLaRegion` el listado declara además el alcance de región
 * (`lectura-de-la-region.ts`), y la base le suma las necesidades CONVERTIDAS de
 * empresas de la misma región, si quien pregunta es una universidad con el rol
 * de su tipo (migración 0092).
 *
 * Es una OPCIÓN y no el comportamiento de `listarNecesidades` a secas, a
 * propósito: la exportación en CSV llama a esta misma función
 * (`exports.controller.ts`), y una exportación jamás se lleva datos de otra
 * organización (`data/privacidad.md` §2.4). Quien no la pide no cambia de
 * alcance. Hoy la pide un solo sitio: `GET /needs`.
 */
export interface OpcionesDeListado {
  conLasDeLaRegion?: boolean;
}

/**
 * El inquilino a secas, o la lectura de la región. QUIÉN recibe de verdad el
 * alcance no se decide aquí: lo comprueba `conLecturaDeLaRegion` por dentro
 * (rol y tipo atados), para que no dependa de quien la llame (C-6 del CONTRA).
 * Aquí sólo se mira si la ruta lo pidió.
 */
const contextoDelListado = (opciones: OpcionesDeListado) =>
  opciones.conLasDeLaRegion === true ? conLecturaDeLaRegion : withTenantContext;

export const listarNecesidades = async (
  tx: Tx,
  ctx: RequestContext,
  filtros: FiltrosDeListado = {},
  opciones: OpcionesDeListado = {},
): Promise<Row[]> => {
  const { donde, params } = condicionesDeListado(filtros, ctx);

  // El tope va en la CONSULTA, no en un slice después: traer diez mil filas para
  // devolver doscientas es el mismo trabajo para la base y el mismo tiempo para
  // quien espera. Y el orden es estable —`updated_at` puede repetirse, `id` no—
  // porque sin desempate una página puede repetir o saltarse filas.
  params.push(filtros.limite ?? TOPE_DEL_LISTADO);
  const limite = `$${params.length}`;
  params.push(filtros.desplazamiento ?? 0);
  const desplazamiento = `$${params.length}`;

  return contextoDelListado(opciones)(tx, ctx, async (t) => {
    /*
     * Un CUT bien formado que el catálogo no tiene es un **400**, no una lista
     * vacía: la lista vacía se lee «no hay necesidades en esa comuna» y esconde
     * la errata de quien llama, que es la misma razón por la que un `status`
     * inexistente no devuelve `[]`. El catálogo es público y no depende del
     * inquilino, así que la respuesta no dice nada de las necesidades de nadie.
     */
    if (filtros.communeCut !== undefined && filtros.communeCut !== "") {
      const existe = rows(await t.query(`SELECT 1 FROM comuna WHERE cut = $1`, [filtros.communeCut]))[0];
      if (!existe) throw errorDeFiltroDeComuna("Esa comuna no está en el catálogo de comunas");
    }
    return rows(
      await t.query(
        // La página se corta DENTRO (filtros, orden y tope sobre `need`) y la
        // comuna se une después: así el WHERE compartido con `contarNecesidades`
        // no necesita alias y el catálogo se consulta sólo para las filas que salen.
        //
        // #327: el nombre de la organización DUEÑA, para que el listado diga de
        // quién es cada fila. `organization` es el directorio y no lleva RLS;
        // qué filas de `need` salen lo sigue decidiendo sólo su política.
        `SELECT ${CON_COMUNA}, o.legal_name AS organization_name, btrim(o.region) AS organization_region
           FROM (SELECT * FROM need${donde} ORDER BY updated_at DESC, id DESC LIMIT ${limite} OFFSET ${desplazamiento}) n
           ${UNIR_COMUNA}
           JOIN organization o ON o.id = n.organization_id
          ORDER BY n.updated_at DESC, n.id DESC`,
        params,
      ),
    );
  });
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
  // El MISMO alcance que la página: si no, el total contaría unas filas y la
  // página enseñaría otras (#327).
  opciones: OpcionesDeListado = {},
): Promise<number> => {
  const { donde, params } = condicionesDeListado(filtros, ctx);
  return contextoDelListado(opciones)(tx, ctx, async (t) => {
    const fila = rows(
      await t.query(`SELECT count(*)::text AS n FROM need${donde}`, params),
    )[0] as { n: string } | undefined;
    return Number(fila?.n ?? 0);
  });
};

export const obtenerNecesidad = async (tx: Tx, ctx: RequestContext, id: string): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!ES_UUID.test(id)) noExiste();
    const need = rows(
      await t.query(`SELECT ${CON_COMUNA} FROM need n ${UNIR_COMUNA} WHERE n.id = $1`, [id]),
    )[0];
    // RLS ya filtró: inexistente y no-autorizado son indistinguibles (B3 §33).
    if (!need) noExiste();
    // Validación explícita de tenant (VT-08: IDOR prevention, defensa en profundidad)
    validarAccesoATenant(need, ctx, `need/${id}`);
    return need!;
  });

/**
 * Leer UNA necesidad para MOSTRARLA — y sólo para eso.
 *
 * Es la única lectura de necesidades que declara el alcance de revisión de
 * admisibilidad (migración 0081; decisión del dueño, ratificada el 07-10-2026;
 * interina desde el 02-10): quien revisa un desafío que otra organización le envió puede
 * leer la necesidad DE ORIGEN de ese desafío. Sin desafío enviado, la
 * necesidad ajena sigue siendo el 404 de siempre.
 *
 * `obtenerNecesidad`, la de arriba, NO cambia y sigue exigiendo que la
 * necesidad sea de la organización del contexto: es la que usan los caminos
 * que escriben (estructurar con IA, aplicar una sugerencia, convertir). Así,
 * que una necesidad ajena se pueda LEER no abre ninguna escritura.
 *
 * Desde la 0083 (DECISIÓN DEL DUEÑO del 02-10-2026) el mismo alcance abre una
 * segunda lectura, que decide la base y no este archivo: una universidad lee
 * la necesidad CONVERTIDA de una empresa, aunque su desafío siga en borrador.
 * En `draft`, `structured` o `archived`, o para otra empresa, sigue el 404. Y
 * desde la 0093 (decisión del dueño D-13.4, 13-10-2026) también cuando alguna de
 * las dos organizaciones no declara región, o declaran regiones distintas: la
 * ficha exige lo mismo que el listado.
 *
 * Devuelve además el nombre de la organización dueña, para que la pantalla
 * diga de quién es lo que se está leyendo, y el desafío nacido de la necesidad
 * SI quien lee puede verlo: la subconsulta pasa por la RLS de `challenge`, que
 * la 0083 no toca, así que a la universidad le llega nulo (no ve el borrador
 * ni el enviado) y a quien revisa sólo el que tiene envío vigente.
 *
 * #327 NO cambia esta función: la ficha no declara el alcance de región para
 * la universidad (lo mide `need.service.test.ts`, T8a).
 *
 * #355 (0112, interina I-29) SÍ la cambia para UN actor: el gobierno regional
 * —organismo del Estado con el rol de su tipo Y relación de observación
 * vigente (`esGobiernoRegional`)— abre la ficha con SU alcance, `observacion`
 * (`conLecturaDeLaRegion`), y no con el de admisibilidad, que a un organismo
 * del Estado no le abre nada (0081 exige operador; 0083, universidad). Lo que
 * viaja a quien observa lo recorta el controlador: ficha mínima.
 */
export const obtenerNecesidadParaLeer = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row> =>
  ((await esGobiernoRegional(tx, ctx)) ? conLecturaDeLaRegion : withAdmissibilityReviewContext)(tx, ctx, async (t) => {
    if (!ES_UUID.test(id)) noExiste();
    const need = rows(
      await t.query(
        `SELECT ${CON_COMUNA}, o.legal_name AS organization_name, btrim(o.region) AS organization_region,
                ch.challenge_id, ch.challenge_status
           FROM need n ${UNIR_COMUNA}
           JOIN organization o ON o.id = n.organization_id
           LEFT JOIN LATERAL (
             SELECT c.id AS challenge_id, c.status AS challenge_status
               FROM challenge c
              WHERE c.need_id = n.id
              ORDER BY c.created_at DESC
              LIMIT 1
           ) ch ON true
          WHERE n.id = $1`,
        [id],
      ),
    )[0];
    if (!need) noExiste();
    return need!;
  });

/*
 * ─────────────────────────────────────────── #005 (T013–T015): el canal se
 * valida CON MANDATO y cruza inquilinos SÓLO en la base.
 *
 * La cola y el acto de validar leen y escriben necesidades de CUALQUIER
 * organización territorial. Ningún filtro por organización se escribe aquí
 * (S-004): el alcance `canal_validacion` lo declara `withCanalValidationContext`
 * (@vt/auth) y la base decide qué filas existen para él — función, políticas y
 * disparador de la 0124, misma idea que la revisión de admisibilidad (0081).
 * Tres reglas que el servicio mantiene por encima de la base:
 *
 *   · Sin mandato la LECTURA devuelve cola vacía (200) y la FICHA/DECISIÓN dan
 *     el mismo 404 que «no existe» (validacion.md: la ruta de decisión es la
 *     que 404; el guard ya niega con ese cuerpo antes de llegar aquí).
 *   · Lo que la política SELECT no deja ver (plataforma, ajena, convertida)
 *     responde 404 indistinguible; lo que SÍ se ve pero ya no es un borrador
 *     pendiente responde 409: alguien decidió entre la lectura y el envío.
 *   · La `nota` de texto libre jamás entra en la bitácora ni en logs
 *     (data/privacidad.md §2.2); la constancia del acto es un evento propio
 *     con detalle cerrado (bitacora/detalle.ts).
 */

/**
 * ¿La organización del contexto tiene mandato vigente en `canal_validador`?
 * El mandato es dato, no código (0122): esta consulta es la única puerta del
 * servicio, y el guard la vuelve a exigir antes (policy.guard.ts, need.validate).
 * La tabla es catálogo sin RLS: se lee tal cual, con el inquilino de la sesión.
 */
const tieneMandatoDelCanal = async (tx: Tx, ctx: RequestContext): Promise<boolean> =>
  rows(
    await tx.query(`SELECT 1 AS ok FROM canal_validador WHERE organization_id = $1 AND vigente LIMIT 1`, [
      ctx.organizationId ?? "",
    ]),
  ).length > 0;

/** La cola conoce dos vistas; cualquier otra cosa es un 400, no una cola vacía
 *  que esconda la errata de quien llama (mismo criterio que `listarNecesidades`). */
const VISTAS_DE_LA_COLA = new Set(["draft", "archivados"]);

/** El WHERE de la cola: una sola política para ambas vistas, como la de arriba. */
const statusDeLaVista = (vista: string): string => (vista === "archivados" ? "archived" : "draft");

/**
 * La ficha individual de quien valida, fila completa. El `contact_email` sale
 * AQUÍ y sólo aquí (FR-001: PII mínima, jamás en listados). La comuna se une
 * del catálogo como en `CON_COMUNA`; el nombre de la organización dueña sí
 * viaja —el directorio no lleva RLS y quien valida decide sobre territorios
 * ajenos, tiene que saber de quién habla—.
 */
const CONSULTA_DE_FICHA_DEL_CANAL = `SELECT n.id, n.title, n.description, n.status, n.visibility, n.sector_code,
       n.commune_cut, c.nombre AS commune_name, n.created_at, n.desired_visibility,
       n.contact_email, o.legal_name AS organization_name
  FROM need n
  LEFT JOIN comuna c ON c.cut = n.commune_cut
  JOIN organization o ON o.id = n.organization_id`;

/**
 * La cola de quien valida (validacion.md). Ficha mínima: título, sector,
 * comuna, fecha y el deseo del gestor como nota — NUNCA el contacto, que es
 * sólo de la ficha individual. Sin mandato: 200 con la cola vacía.
 */
export const listarBorradoresDelCanal = async (
  tx: Tx,
  ctx: RequestContext,
  vista: string,
): Promise<{ items: Row[]; total: number }> => {
  if (!VISTAS_DE_LA_COLA.has(vista)) {
    throw new DomainError(
      ErrorCodes.VALIDATION_FAILED,
      `El estado "${vista}" no existe en la cola del canal. Usa draft o archivados.`,
      [{ field: "estado" }],
    );
  }
  // Sin mandato no se niega: se devuelve la cola vacía. El contrato de
  // validación lo dice así —la lectura no filtra por parámetros lo que la
  // identidad no puede ver— y además es la respuesta que menos dice: una
  // negación revelaría que la ruta distingue quién pregunta.
  if (!(await tieneMandatoDelCanal(tx, ctx))) return { items: [], total: 0 };
  return withCanalValidationContext(tx, ctx, async (t) => {
    const status = statusDeLaVista(vista);
    // FIFO: la cola se trabaja de la más vieja a la más nueva. El tope de la
    // cola es el del listado (200): son pocos borradores en el piloto y el
    // corte se dice con `total`.
    const items = rows(
      await t.query(
        `SELECT n.id, n.title, n.sector_code, n.commune_cut, c.nombre AS commune_name,
                n.created_at, n.desired_visibility
           FROM need n LEFT JOIN comuna c ON c.cut = n.commune_cut
          WHERE n.status = $1
          ORDER BY n.created_at ASC, n.id ASC
          LIMIT ${TOPE_DEL_LISTADO}`,
        [status],
      ),
    );
    const total = rows(
      await t.query(`SELECT count(*)::text AS n FROM need WHERE status = $1`, [status]),
    )[0] as { n: string } | undefined;
    return { items, total: Number(total?.n ?? 0) };
  });
};

/**
 * La ficha individual de quien valida: la de la cola MÁS el texto y el
 * `contact_email` (FR-001), que jamás sale en listados ni agregados. Sin
 * mandato, para una plataforma o para una convertida: el mismo 404 que si no
 * existiera (FR-010) — lo decide la política SELECT de la 0124.
 */
export const obtenerBorradorDelCanal = async (tx: Tx, ctx: RequestContext, id: string): Promise<Row> => {
  if (!(await tieneMandatoDelCanal(tx, ctx))) noExiste();
  return withCanalValidationContext(tx, ctx, async (t) => {
    if (!ES_UUID.test(id)) noExiste();
    const need = rows(await t.query(`${CONSULTA_DE_FICHA_DEL_CANAL} WHERE n.id = $1`, [id]))[0];
    if (!need) noExiste();
    return need!;
  });
};

const ACCIONES_DE_VALIDACION = new Set(["admitir", "pedir_antecedentes", "archivar"]);
const VISIBILIDADES_DEL_ACTO = new Set(["private", "ecosystem", "public"]);

/**
 * El acto de validar (T014, FR-007). Los tres actos y sus reglas están en
 * validacion.md; los errores, en el contrato: 404 indistinguible para quien no
 * tiene mandato o para lo que la política no deja ver, 409 si el borrador ya
 * fue decidido, 400 con `accion` desconocida.
 *
 * Devuelve la ficha individual del estado resultante: para `admitir` y
 * `archivar` la fila movida; para `pedir_antecedentes` el borrador intacto.
 */
export const validarBorradorDelCanal = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: NeedValidacionInput,
): Promise<Row> => {
  // 1. Sin mandato no se mira ni el cuerpo: la decisión es indistinguible de
  //    «no existe» (FR-010). El guard ya cerró esta misma puerta antes.
  if (!(await tieneMandatoDelCanal(tx, ctx))) noExiste();

  // 2. La acción se valida antes de tocar la base: su vocabulario es público
  //    (el contrato) y un cuerpo mal formado es un 400 del cliente, no un
  //    asunto de existencia.
  const accion = typeof input?.accion === "string" ? input.accion : "";
  if (!ACCIONES_DE_VALIDACION.has(accion)) {
    throw new DomainError(
      ErrorCodes.VALIDATION_FAILED,
      "La acción no existe. Usa admitir, pedir_antecedentes o archivar.",
      [{ field: "accion" }],
    );
  }
  if (input?.nota != null && typeof input.nota !== "string") {
    throw new DomainError(ErrorCodes.VALIDATION_FAILED, "La nota tiene que ser texto.", [{ field: "nota" }]);
  }
  let visibilidad: string | null = null;
  if (accion === "admitir") {
    // FR-007 (Q2=A): la visibilidad por defecto es la de ecosistema que ya
    // existe; `public` (o `private`) sólo si se fija explícitamente. El deseo
    // del gestor (`desired_visibility`) queda guardado en su columna como
    // nota y jamás gobierna: no se lee aquí a propósito.
    const pedida =
      typeof input?.visibility === "string" && input.visibility.trim() !== "" ? input.visibility.trim() : null;
    if (pedida !== null && !VISIBILIDADES_DEL_ACTO.has(pedida)) {
      throw new DomainError(
        ErrorCodes.VALIDATION_FAILED,
        "La visibilidad tiene que ser private, ecosystem o public, y no se guardó nada. Elígela de la lista.",
        [{ field: "visibility" }],
      );
    }
    visibilidad = pedida ?? "ecosystem";
  }

  return withCanalValidationContext(tx, ctx, async (t) => {
    if (!ES_UUID.test(id)) noExiste();
    /*
     * Primero la LECTURA, sin candado: decide la existencia (404 — lo que la
     * política SELECT no deja ver responde como si no existiera) y, sobre lo
     * visible, si aún es un borrador pendiente (409 si ya fue decidido).
     *
     * El candado va DESPUÉS y sólo sobre el borrador que esta transacción va a
     * mover, con el estado en el WHERE: FOR UPDATE exige que la fila pase la
     * política UPDATE, y ésta no admite la archivada (medido el 21-10-2026:
     * candadear a ciegas devolvía 404 donde el contrato dice 409). Sobre el
     * borrador pendiente la política sí pasa, y el WHERE re-check convierte la
     * carrera —otra sesión decidió entre la lectura y el candado— en el 409.
     */
    const visible = rows(await t.query(`SELECT * FROM need WHERE id = $1`, [id]))[0];
    if (!visible) noExiste();
    // El `!` tras el guard es la idiom de este archivo: `noExiste` no estrecha.
    if (visible!.status !== "draft") {
      // Lo que la cola enseñó como pendiente ya fue decidido —por esta u otra
      // sesión del mandato— entre la lectura y el envío. No es 404: la
      // necesidad existe y quien valida la ve; es 409, que se resuelve
      // recargando la cola.
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Este borrador ya fue decidido. Recarga la cola y vuelve a intentarlo.",
        motivoDeConflicto(MotivoDeConflicto.NO_ES_BORRADOR),
      );
    }
    const need = rows(
      await t.query(`SELECT * FROM need WHERE id = $1 AND status = 'draft' FOR UPDATE`, [id]),
    )[0];
    if (!need) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Este borrador ya fue decidido. Recarga la cola y vuelve a intentarlo.",
        motivoDeConflicto(MotivoDeConflicto.NO_ES_BORRADOR),
      );
    }

    if (accion === "admitir") {
      const movida = rows(
        await t.query(
          `WITH n AS (
             UPDATE need SET status = 'structured', visibility = $2, version = version + 1, updated_at = now()
              WHERE id = $1 AND status = 'draft' RETURNING *
           )
           SELECT id FROM n`,
          [id, visibilidad],
        ),
      )[0];
      if (!movida) {
        throw new DomainError(
          ErrorCodes.CONFLICT,
          "Este borrador ya fue decidido. Recarga la cola y vuelve a intentarlo.",
          motivoDeConflicto(MotivoDeConflicto.NO_ES_BORRADOR),
        );
      }
      await audit(t, ctx, "NeedAdmitted", "need", id, false, {
        from: "draft",
        to: "structured",
        visibility: visibilidad,
        // La constancia cae en el historial de la dueña (0124): quién validó
        // lo dice este campo, que la política exige igual al inquilino.
        reviewerOrganizationId: ctx.organizationId,
      }, String(need!.organization_id));
    } else if (accion === "archivar") {
      const movida = rows(
        await t.query(
          `WITH n AS (
             UPDATE need SET status = 'archived', version = version + 1, updated_at = now()
              WHERE id = $1 AND status = 'draft' RETURNING *
           )
           SELECT id FROM n`,
          [id],
        ),
      )[0];
      if (!movida) {
        throw new DomainError(
          ErrorCodes.CONFLICT,
          "Este borrador ya fue decidido. Recarga la cola y vuelve a intentarlo.",
          motivoDeConflicto(MotivoDeConflicto.NO_ES_BORRADOR),
        );
      }
      await audit(t, ctx, "NeedArchived", "need", id, false, {
        from: "draft",
        to: "archived",
        reviewerOrganizationId: ctx.organizationId,
      }, String(need!.organization_id));
    } else {
      // pedir_antecedentes: sin transición. La constancia ES el evento, en el
      // historial de la dueña (0124), con su detalle cerrado (estado vigente);
      // la nota de texto libre que pudo mandar quien valida jamás entra en
      // `detail` ni en logs.
      await audit(t, ctx, "NeedInfoRequested", "need", id, false, {
        status: "draft",
        reviewerOrganizationId: ctx.organizationId,
      }, String(need!.organization_id));
    }

    const ficha = rows(await t.query(`${CONSULTA_DE_FICHA_DEL_CANAL} WHERE n.id = $1`, [id]))[0];
    if (!ficha) throw new DomainError(ErrorCodes.CONFLICT, "El borrador no pudo leerse tras la decisión.");
    return ficha;
  });
};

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
  validarTextosDeNecesidad(input);
  // La FORMA del código se mira antes de abrir nada. Si EXISTE se mira después
  // de encontrar la necesidad: sobre una ajena, un «esa comuna no existe» diría
  // que la necesidad sí (B3 §33).
  const pedida = comunaPedida(input);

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
        motivoDeConflicto(MotivoDeConflicto.NO_ES_BORRADOR),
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
        motivoDeConflicto(MotivoDeConflicto.VERSION_DESFASADA),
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
    // El territorio: las cinco reglas de «El territorio es una COMUNA» (#296).
    if (typeof pedida === "string") {
      const comuna = await comunaDelCatalogo(t, pedida);
      poner("commune_cut", comuna.cut);
      poner("territory", comuna.nombre);
    } else if (pedida === null) {
      poner("commune_cut", null);
      if (mandado(input, "territory")) poner("territory", territorioComoNombre(input.territory));
      else if (need!.commune_cut != null) poner("territory", null);
    } else if (mandado(input, "territory")) {
      const texto = territorioComoNombre(input.territory);
      poner("territory", texto);
      // Con comuna guardada, `territory` ES su nombre oficial. Si llega sólo un
      // texto distinto (cliente antiguo), ese código ya no describe lo que la
      // ficha dice: se suelta. Conservarlo dejaba la ficha con un territorio y
      // el snapshot contando otra comuna.
      if (need!.commune_cut != null && texto !== need!.territory) poner("commune_cut", null);
    }

    /*
     * La versión va TAMBIÉN en el WHERE del UPDATE (#316). Compararla sólo al
     * leer deja una ventana: dos guardados con la misma `expectedVersion` leen
     * la misma fila, los dos pasan la comparación de arriba y el segundo pisa al
     * primero con un 200. Con la condición aquí, el que llega segundo espera el
     * candado de la fila, PostgreSQL vuelve a evaluar el WHERE contra la fila ya
     * confirmada y no actualiza ninguna: es el mismo conflicto, dicho igual.
     * Sin `expectedVersion` no hay condición: el último que escribe gana, que
     * es lo que el contrato promete hoy («opcional en VS-01»).
     */
    const conPrecondicion = input.expectedVersion !== undefined;
    if (conPrecondicion) params.push(input.expectedVersion);
    const soloSiNoCambio = conPrecondicion ? ` AND version = $${params.length}` : "";
    const res = await t.query(
      `WITH n AS (
         UPDATE need SET ${[...asignaciones, "version = version + 1", "updated_at = now()"].join(", ")} WHERE id = $1${soloSiNoCambio} RETURNING *
       )
       SELECT ${CON_COMUNA} FROM n ${UNIR_COMUNA}`,
      params,
    );
    const updated = rows(res)[0];
    if (!updated && conPrecondicion) {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "La necesidad fue modificada por otro usuario. Recarga y reinicia el cambio.",
        motivoDeConflicto(MotivoDeConflicto.VERSION_DESFASADA),
      );
    }
    if (!updated) throw new DomainError(ErrorCodes.CONFLICT, "El borrador no pudo guardarse.");
    // Validación de tenant en resultado (VT-08: IDOR prevention)
    validarActualizacionAhora(updated, ctx);
    await audit(t, ctx, "NeedUpdated", "need", id);
    return updated;
  });
};

/** Qué pasó y qué hacer, sin nombres internos: lo dicen las dos vías del 409 de la conversión. */
const YA_CONVERTIDA =
  "Esta necesidad ya fue convertida en desafío. Una necesidad se convierte una sola vez: abre el desafío que nació de ella.";

/**
 * La violación del índice `challenge_una_conversion_por_necesidad` (0103, #335
 * SB-2) es la misma respuesta que la comprobación de arriba: 409
 * `VT_NEED_ALREADY_CONVERTED`, no un 500. Hoy sólo la provoca un escritor que no
 * toma el candado de la fila de la necesidad —el `FOR UPDATE` de abajo
 * serializa las conversiones del API—, y la carrera se prueba con dos
 * conexiones en `m03-una-conversion-por-necesidad-http.test.ts`.
 *
 * La clave compuesta de la 0102 (`challenge_need_misma_organizacion`, 23503)
 * NO se traduce: desde esta ruta no es alcanzable. La necesidad se lee con
 * `FOR UPDATE`, que exige la política de UPDATE de `need`, y ésa es sólo la del
 * inquilino (`need_tenant_isolation`): una necesidad de otra organización da
 * 404 antes del INSERT. Si algún día llegara, seguiría siendo un 500, que es lo
 * honesto para un caso que nadie previó.
 */
const RESTRICCIONES_DE_LA_CONVERSION = {
  challenge_una_conversion_por_necesidad: { mensaje: YA_CONVERTIDA, codigo: ErrorCodes.NEED_ALREADY_CONVERTED },
} as const;

/**
 * Conversión transaccional Need→Challenge: conserva la Need y el vínculo (S-007, VT-M03-RF-002).
 *
 * #005 (T015, FR-005): la conversión la hace la dueña por el camino de siempre
 * Y la organización con mandato del canal sobre una necesidad del canal
 * ADMITIDA (structured). El alcance lo elige aquí y lo comprueba la base
 * (0124): con mandato se declara `canal_validacion` y la necesidad ajena del
 * canal se deja ver; sin él se abre el alcance de siempre y la ajena sigue
 * siendo un 404 indistinguible (FR-010). Al gestor territorial se lo niega
 * SIEMPRE, y más arriba: `need.convert` no admite su rol (policy.guard.ts).
 */
export const convertirEnDesafio = async (tx: Tx, ctx: RequestContext, needId: string, input: ChallengeDraftInput): Promise<Row> => {
  // Una consulta de más por conversión, sobre una tabla de una fila con PK:
  // es lo que cuesta no duplicar el camino de conversión para el canal.
  const alcance = (await tieneMandatoDelCanal(tx, ctx)) ? withCanalValidationContext : withTenantContext;
  return alcance(tx, ctx, async (t) => {
    validarCamposDeTexto(input, ["title", "objective", "scope"]);
    if (!ES_UUID.test(needId)) noExiste();
    /*
     * Primero la LECTURA, sin candado: decide la existencia (404) y, para
     * quien valida, si la ajena está admitida (409 — la conversión del canal
     * abre SÓLO la admitida; validacion.md, «seguir el camino existente»).
     * El candado va después con el estado en el WHERE: FOR UPDATE exige que
     * la fila pase la política UPDATE (que no admite la archivada), así que
     * sólo se candadeará la fila que esta transacción va a mover de verdad; y
     * el WHERE re-check convierte la carrera entre la lectura y el candado en
     * un conflicto que se resuelve reintentando.
     */
    const visible = rows(await t.query(`SELECT * FROM need WHERE id = $1`, [needId]))[0];
    if (!visible) noExiste();
    const ajena = String(visible!.organization_id) !== String(ctx.organizationId);
    if (ajena && visible!.status !== "structured") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Una necesidad del canal que no es de tu organización sólo se convierte admitida: " +
          "quien valida la admite primero y convierte después.",
        motivoDeConflicto(MotivoDeConflicto.NO_ES_BORRADOR),
      );
    }
    const candado = ajena
      ? `SELECT * FROM need WHERE id = $1 AND status = 'structured' FOR UPDATE`
      : `SELECT * FROM need WHERE id = $1 FOR UPDATE`;
    const need = rows(await t.query(candado, [needId]))[0];
    if (!need) {
      if (ajena) {
        throw new DomainError(
          ErrorCodes.CONFLICT,
          "La necesidad cambió mientras se convertía. Vuelve a abrirla.",
          motivoDeConflicto(MotivoDeConflicto.NO_ES_BORRADOR),
        );
      }
      noExiste();
    }
    if (need!.status === "converted") throw new DomainError(ErrorCodes.NEED_ALREADY_CONVERTED, YA_CONVERTIDA);
    const res = await traducirRestricciones(
      () =>
        t.query(
          `INSERT INTO challenge (organization_id, need_id, created_by, title, objective, scope)
           VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
          [
            /*
             * El desafío nace en la organización DE LA NECESIDAD. Para la dueña
             * es el mismo valor que `ctx.organizationId` (comportamiento intacto);
             * para quien valida lo exige la clave `challenge_need_misma_organizacion`
             * (0102): el desafío nacido de una necesidad es de su organización.
             * Quien convierte queda en `created_by`.
             */
            need!.organization_id,
            needId,
            ctx.identityId,
            input.title ?? need!.title,
            input.objective ?? null,
            input.scope ?? null,
          ],
        ),
      RESTRICCIONES_DE_LA_CONVERSION,
    );
    const challenge = rows(res)[0];
    if (!challenge) throw new DomainError(ErrorCodes.CONFLICT, "El desafío no pudo crearse.");
    await t.query(`UPDATE need SET status = 'converted', updated_at = now() WHERE id = $1`, [needId]);
    await audit(t, ctx, "ChallengeCreated", "challenge", challenge.id);
    // La constancia de la conversión cae en el historial de la dueña de la
    // necesidad cuando quien convierte es el mandato (0124): es ella quien
    // lee que su necesidad siguió el camino. Para la dueña, en la suya.
    const conversionAjena = String(need!.organization_id) !== String(ctx.organizationId);
    await audit(t, ctx, "NeedConverted", "need", needId, false, {
      from: "structured",
      to: "converted",
      ...(conversionAjena ? { reviewerOrganizationId: ctx.organizationId } : {}),
    }, String(need!.organization_id));
    return challenge;
  });
};
