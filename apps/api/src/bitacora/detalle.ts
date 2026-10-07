/**
 * El contrato de `audit_event.detail`, en una sola puerta.
 *
 * `data/privacidad.md` §2.2 lo dice: «contrato de contenido = {ids, códigos,
 * contadores}; prohibido texto libre». La migración 0040 lo impone en el motor
 * —ningún valor puede llevar espacios— y esto lo comprueba antes, para que quien
 * escribe reciba un mensaje que se entiende en vez de un error de restricción.
 *
 * ───────────────────────────────────────────── POR QUÉ EXISTE ESTE ARCHIVO
 *
 * Había TRES caminos a `audit_event` —`registrarEvento` en el módulo de
 * auditoría, `auditar` en el de necesidades y `anotar` en el de desafíos— y sólo
 * uno comprobaba algo. Los otros dos hacían un INSERT crudo. Lo encontró una
 * revisión adversarial el 07-09-2026, y no era teórico: **todo lo escrito ayer
 * entró por los caminos sin comprobación**.
 *
 * ───────────────────────────────────────── LAS DOS MITADES, Y POR QUÉ HACEN FALTA
 *
 * **La forma del valor**: un identificador, un código, un número o un booleano.
 * Es lo mismo que comprueba el motor y se sostiene en los doce módulos.
 *
 * **Y la lista de claves.** Sin ella, `{ contacto: "ana" }` pasaría: «ana» es un
 * identificador perfectamente válido, y el nombre de pila de alguien acabaría en
 * un registro que no se puede borrar. Es un caso que la suite ya probaba y que
 * sólo la lista de claves atrapa.
 *
 * La lista que vivía en necesidades tenía diecisiete nombres y **no sobrevivió al
 * contacto con doce módulos**: `rowCount`, `format`, `from`, `to`, `code`,
 * `sizeBytes` y una docena más se escriben hoy y ninguno estaba en ella. Por eso
 * los otros dos caminos no la adoptaron —adoptarla los habría roto— y por eso el
 * control se quedó en una puerta de tres.
 *
 * La de abajo es la unión de lo que los doce módulos escriben de verdad. Se sacó
 * recorriendo el código —y el recorrido se dejó DOS fuera, `parentId` y
 * `version`, que sólo aparecieron al correr las 994 pruebas—. Ésa es exactamente
 * la razón por la que la lista no se puede escribir de memoria y por la que
 * ampliarla tiene que costar una línea y una decisión, no un descuido.
 *
 * ───────────────────────────────────────────────────────── LO QUE NO ADMITE
 *
 * Ni objetos ni arreglos anidados. El motor los aplanaría con `jsonb_each_text`
 * de una forma que hace que su contenido no pase por la comprobación de
 * espacios, así que un objeto dentro sería la puerta trasera del contrato.
 */
import { DomainError, ErrorCodes } from "@vt/contracts";

/**
 * Identificador o código estable: sin espacios, sin arroba, y CORTO.
 *
 * El tope de 64 no es estético. Un uuid ocupa 36 y un código de agente cinco; lo
 * que pasa de ahí y sigue sin espacios es, casi siempre, algo que no debería
 * estar: un JWT son tres tramos en base64 separados por puntos, y sin el límite
 * de longitud entraría entero. La suite lo prueba con uno de verdad.
 *
 * La barra está admitida porque un tipo MIME la lleva —`text/markdown`— y sigue
 * siendo un código: lo que separa un código de una frase es el espacio, y ése no
 * entra.
 */
export const VALOR_SEGURO = /^[A-Za-z0-9_.:/+=-]{1,64}$/;

/**
 * Los campos que los doce módulos escriben de verdad. Unión sacada del código.
 *
 * Se agrupan por para qué sirven, que es lo que permite ver de un vistazo si una
 * clave nueva encaja o es un cuerpo extraño.
 */
export const CLAVES_DE_DETALLE = new Set([
  // De qué objeto se habla.
  "subjectId", "needId", "challengeId", "projectId", "membershipId", "organizationId",
  "fileAssetId", "substitutionId", "successorMembershipId", "unitId", "taxonomyId",
  "capabilityId", "suggestionId", "parentId", "agreementId", "applicationId",
  "offerId", "targetIdentityId", "outgoing",
  // QUIÉN DECIDIÓ, cuando la decisión de admisibilidad la toma otra organización
  // (0081). El evento vive en la bitácora de la dueña del desafío, y sin esta
  // clave su historial no podría decir qué organización lo revisó. Es un uuid de
  // organización, no de persona; la base exige que sea el inquilino que escribe.
  "reviewerOrganizationId",
  // Qué pasó, en códigos.
  "disposition", "outcomeCode", "reason", "code", "status", "role", "origin",
  "priority", "previous", "from", "to", "format", "depth", "kind", "result", "gapId",
  // Contadores. `version` es el ordinal del documento de un convenio, no un
  // número de esquema: la carga N no reemplaza a la N-1 (M06 RF-004).
  // `subsumidas` (ADR-075): cuántas entradas de cobertura territorial descartó
  // el servidor por estar ya incluidas en una región declarada entera. Es el
  // CONTADOR y no la lista: la lista puede ser de 346 comunas, y para saber qué
  // cubre una organización se mira la cobertura, que es dato vivo.
  // `tablas`: cuántas tablas salieron en una portabilidad de organización. Es
  // la única clave NUEVA que ese endpoint necesita --las filas van en
  // `rowCount` y si la copia se recortó va en `status`-- y hace falta porque
  // sin ella quien audite no puede distinguir «se llevó la organización
  // entera» de «se llevó un catálogo»: las dos dejan un `rowCount` y un
  // `format`.
  // `rowCount` en `SuggestionEmitted` (#283) es cuántas sugerencias emitió el
  // asistente, y M-08 SUMA esos valores para su denominador
  // (`analytics/snapshot.service.ts`). Se reutiliza la clave —son las filas que
  // quedan en `ai_suggestion`— en vez de añadir otra; renombrarla o cambiarle el
  // tipo deja ese indicador a cero sin que nada falle aquí.
  "rowCount", "sizeBytes", "grantsTransferred", "groupingsUndone", "version", "subsumidas",
  "tablas",
  // Linaje de IA (B2 §54, RF-005): qué produjo una sugerencia y telemetría de consumo.
  "provider", "model", "agentCode", "totalTokens", "latencyMs",
  // Del archivo, nunca su nombre.
  "mimeType",
]);

const rechaza = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensaje);
};

/**
 * Lanza si el detalle no cumple el contrato. No devuelve nada: o pasa, o no se
 * escribe.
 */
export const validarDetalle = (detalle: Record<string, unknown> | undefined | null): void => {
  if (!detalle) return;

  for (const [clave, valor] of Object.entries(detalle)) {
    if (!CLAVES_DE_DETALLE.has(clave)) {
      rechaza(
        `La auditoría no admite el campo "${clave}". Si hace falta, se añade a CLAVES_DE_DETALLE con su motivo; lo que no se puede es colar un campo que nadie previó.`,
      );
    }
    if (valor === null || valor === undefined) continue;
    if (typeof valor === "boolean" || typeof valor === "number") continue;

    if (typeof valor !== "string") {
      // Un objeto o un arreglo: el motor los aplanaría y su contenido se
      // saltaría la comprobación de espacios.
      rechaza(
        `La auditoría no admite estructuras anidadas, y "${clave}" lo es. Escribe identificadores, códigos o contadores.`,
      );
    }

    // Vacío es «no hay», no un valor malo: `String(fila.x ?? "")` es un idioma
    // corriente en este repositorio y no significa que se esté colando nada.
    if (valor === "") continue;

    if (!VALOR_SEGURO.test(valor as string)) {
      rechaza(
        `El valor de "${clave}" no es un identificador, un código ni un contador. La bitácora no lleva texto libre (data/privacidad.md §2.2); el texto va en su columna del dominio.`,
      );
    }
  }
};
