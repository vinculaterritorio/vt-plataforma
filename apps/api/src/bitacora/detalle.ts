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
import { LADOS_DE_LA_RESPUESTA } from "../common/lado-de-la-respuesta";
import { esUrlDeBitacora } from "../common/url-oficial";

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
  // La lección aprendida que se registró (#314 G3, I-31). Su texto vive en
  // `knowledge_lesson.statement`; aquí sólo el identificador.
  "lessonId",
  // LA MARCA DE OFRECIMIENTO PROPIO (#384, I-33, opción B): el acto —proponer,
  // pasar a lista corta, invitar, responder— fue sobre una capacidad de la
  // MISMA organización que gestiona el matching del desafío. Es la marca que
  // en la lista viaja como `offeredByManager`; aquí va sólo cuando el conflicto
  // existió (`true`), y se guarda AL ACTUAR porque la regla territorial de la
  // 0095 (operador, región declarada) no se puede recalcular al leer la
  // bitácora. Booleano, sin texto.
  "selfOffer",
  // QUIÉN DECIDIÓ, cuando la decisión de admisibilidad la toma otra organización
  // (0081). El evento vive en la bitácora de la dueña del desafío, y sin esta
  // clave su historial no podría decir qué organización lo revisó. Es un uuid de
  // organización, no de persona; la base exige que sea el inquilino que escribe.
  "reviewerOrganizationId",
  // DE QUÉ LADO vino la respuesta a una invitación de colaboración (0089, #343,
  // concilio del 13-10-2026): `invited` (respondió la organización invitada) o
  // `inviter` (la organización que invita anotó la que le dieron). Es un código
  // de dos valores, el mismo que publica el API; no nombra a ninguna persona
  // —quién firma el evento ya está en `actor_identity`—. Sólo lo admite
  // `CollaborationInvitationAnswered`, con su vocabulario cerrado.
  "respondedBy",
  // Qué pasó, en códigos.
  "disposition", "outcomeCode", "reason", "code", "status", "role", "origin",
  "priority", "previous", "from", "to", "format", "depth", "kind", "result", "gapId",
  // La visibilidad que fijó quien valida al admitir un borrador del canal
  // (#005, 0124; evento `NeedAdmitted`). Es un código del CHECK de `need`
  // (private/ecosystem/public), nunca texto libre; el DESEO del gestor no
  // viaja — vive en su columna y jamás gobierna (FR-003).
  "visibility",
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
  // La dirección oficial de un instrumento de financiamiento antes y después de
  // corregirla (#314 G4b, I-31). Es la página pública donde lo publica CORFO,
  // SERCOTEC o quien sea: catálogo, no dato de nadie. La forma de URL sólo la
  // admite el detalle cerrado de `FundingInstrumentUpdated`; en cualquier otro
  // evento valen como un código más, con `VALOR_SEGURO`.
  "previousUrl", "officialUrl",
]);

/**
 * EL DETALLE CERRADO de los eventos cuyo acto lleva texto de una persona (#287,
 * segunda parte; decisión del dueño del 06-10-2026).
 *
 * La forma del valor y la lista de claves no bastan para estos eventos, y el
 * hueco no es teórico: `reason` está en la lista —es un código en otros
 * módulos— y `VALOR_SEGURO` admite cualquier palabra suelta, así que
 * `{ reason: "Confidencial" }` pasaba las dos mitades y el CHECK de la 0040
 * (que sólo mira espacios). Pedir antecedentes, declarar inadmisible y cerrar
 * son justo los tres actos en los que una persona escribe un motivo, y el
 * motivo vive en su columna: `challenge.info_request` y
 * `challenge.closure_reason`.
 *
 * Para las transiciones del desafío el detalle es, entonces, una lista CERRADA
 * con su vocabulario: de qué estado a qué estado, y qué organización decidió
 * cuando decidió otra (0081). Ninguna otra clave entra, y los valores no son
 * «algo sin espacios» sino un estado del ciclo o un uuid.
 *
 * Sirve en los dos sentidos: al ESCRIBIR (`validarDetalle`) y al LEER
 * (`detalleParaLeer`), que es lo que impide que una fila anterior a esta regla
 * salga por el API con algo que hoy no se dejaría escribir.
 */
const ESTADOS_DE_DESAFIO = new Set(["draft", "submitted", "admissible", "published", "closed"]);
const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Regla = (valor: unknown) => boolean;
const esEstadoDeDesafio: Regla = (v) => typeof v === "string" && ESTADOS_DE_DESAFIO.has(v);
const esUuid: Regla = (v) => typeof v === "string" && ES_UUID.test(v);

const TRANSICION_DE_DESAFIO: Readonly<Record<string, Regla>> = {
  subjectId: esUuid,
  from: esEstadoDeDesafio,
  to: esEstadoDeDesafio,
  reviewerOrganizationId: esUuid,
};

/*
 * La RESPUESTA a una invitación de colaboración (0089, #343) es el cuarto acto
 * de esta familia: quien responde puede escribir una nota, y la nota vive en su
 * columna (`collaboration_invitation.response_note`). Desde la 0089 la escribe
 * además OTRA organización —la invitada—, así que con más razón el detalle es
 * cerrado: qué se respondió, por qué capacidad se invitó y DE QUÉ LADO vino la
 * respuesta, y nada más. El desafío va en `subject_id`.
 *
 * El lado (`respondedBy`, concilio del 13-10-2026) hace falta porque las dos
 * organizaciones pueden dejar una respuesta en la misma invitación: la invitada,
 * que responde la suya, y la que invita, que anota la que le dieron. El evento
 * vive en la bitácora de quien respondió, así que su organización ya dice el
 * lado… salvo para quien lee UN evento suelto sin saber quién invitaba a quién.
 * Son dos códigos, los mismos que publica el API (`common/lado-de-la-respuesta`).
 */
const RESPUESTAS_A_UNA_INVITACION = new Set(["aceptada", "rechazada"]);
const esRespuestaAUnaInvitacion: Regla = (v) => typeof v === "string" && RESPUESTAS_A_UNA_INVITACION.has(v);
const esLadoDeLaRespuesta: Regla = (v) => typeof v === "string" && (LADOS_DE_LA_RESPUESTA as readonly string[]).includes(v);
const esBooleano: Regla = (v) => typeof v === "boolean";

const RESPUESTA_A_UNA_INVITACION: Readonly<Record<string, Regla>> = {
  subjectId: esUuid,
  disposition: esRespuestaAUnaInvitacion,
  capabilityId: esUuid,
  respondedBy: esLadoDeLaRespuesta,
  // #384 (I-33, opción B): si la invitación era por una capacidad de quien
  // gestiona el matching, la respuesta también lleva la marca.
  selfOffer: esBooleano,
};

/*
 * La CORRECCIÓN de un instrumento de financiamiento (#314 G4b, I-31). Cambiar la
 * dirección oficial cambia lo que el catálogo cita, y el concilio pidió que la
 * bitácora diga de cuál a cuál. Sólo eso: el identificador y las dos URL. Ni el
 * nombre ni la descripción, que viven en su fila.
 *
 * Una URL no cabe en `VALOR_SEGURO` (pasa de 64 y lleva `@` o `%`), así que
 * estas dos claves llevan su propia regla y SUSTITUYEN la forma genérica. Es la
 * MISMA regla del alta y la edición (`common/url-oficial.ts`, CONTRA R1): si
 * fueran dos, una URL legítima pasaría una y la otra la rechazaría. Y además
 * sin consulta ni fragmento (O3): ahí viajan correos, RUT y tokens, y esta
 * tabla no se borra. Quien escribe recorta con `urlParaBitacora`.
 */
const esUrlDeCatalogo: Regla = (v) => esUrlDeBitacora(v);

const CORRECCION_DE_INSTRUMENTO: Readonly<Record<string, Regla>> = {
  subjectId: esUuid,
  previousUrl: esUrlDeCatalogo,
  officialUrl: esUrlDeCatalogo,
};

/*
 * Los TRES ACTOS de validar el canal (#005, 21-10-2026; migración 0124;
 * specs/005-canal-territorial/contracts/validacion.md). Quien valida puede
 * escribir una nota de texto libre en la petición, y la nota NO puede entrar
 * en la bitácora (data/privacidad.md §2.2): el detalle queda cerrado, como en
 * las transiciones del desafío. De qué estado a cuál —y, al admitir, la
 * visibilidad fijada—; al pedir antecedentes no hay transición y consta el
 * estado vigente. El deseo del gestor no viaja: no gobierna (FR-003).
 */
const ESTADOS_DE_NECESIDAD = new Set(["draft", "structured", "converted", "archived"]);
const VISIBILIDADES_DE_NECESIDAD = new Set(["private", "ecosystem", "public"]);
const esEstadoDeNecesidad: Regla = (v) => typeof v === "string" && ESTADOS_DE_NECESIDAD.has(v);
const esVisibilidadDeNecesidad: Regla = (v) => typeof v === "string" && VISIBILIDADES_DE_NECESIDAD.has(v);

const ADMISION_DE_LA_NECESIDAD: Readonly<Record<string, Regla>> = {
  subjectId: esUuid,
  from: esEstadoDeNecesidad,
  to: esEstadoDeNecesidad,
  visibility: esVisibilidadDeNecesidad,
  // Quién validó: la constancia cae en el historial de la DUEÑA (0124), y sin
  // esta clave su historial no podría decir qué organización lo revisó. Mismo
  // papel que en las transiciones del desafío (0081).
  reviewerOrganizationId: esUuid,
};
const ARCHIVO_DE_LA_NECESIDAD: Readonly<Record<string, Regla>> = {
  subjectId: esUuid,
  from: esEstadoDeNecesidad,
  to: esEstadoDeNecesidad,
  reviewerOrganizationId: esUuid,
};
const ANTECEDENTES_DE_LA_NECESIDAD: Readonly<Record<string, Regla>> = {
  subjectId: esUuid,
  status: esEstadoDeNecesidad,
  reviewerOrganizationId: esUuid,
};
const CONVERSION_DE_LA_NECESIDAD: Readonly<Record<string, Regla>> = {
  subjectId: esUuid,
  from: esEstadoDeNecesidad,
  to: esEstadoDeNecesidad,
  // Sólo cuando convierte el mandato sobre una necesidad del canal ajena; la
  // dueña convierte la suya sin esta firma (su organización ya es la del acto).
  reviewerOrganizationId: esUuid,
};

/** Las reglas que, cumplidas, reemplazan la forma genérica del valor. */
const REGLAS_CON_FORMA_PROPIA: ReadonlySet<Regla> = new Set([esUrlDeCatalogo]);

export const DETALLE_CERRADO: Readonly<Record<string, Readonly<Record<string, Regla>>>> = {
  ChallengeSubmitted: TRANSICION_DE_DESAFIO,
  ChallengeAdmitted: TRANSICION_DE_DESAFIO,
  ChallengeInfoRequested: TRANSICION_DE_DESAFIO,
  ChallengeRejected: TRANSICION_DE_DESAFIO,
  ChallengeSentToMatching: TRANSICION_DE_DESAFIO,
  ChallengeClosed: TRANSICION_DE_DESAFIO,
  CollaborationInvitationAnswered: RESPUESTA_A_UNA_INVITACION,
  FundingInstrumentUpdated: CORRECCION_DE_INSTRUMENTO,
  // #005 (0124): los actos de validar el canal y la conversión por el mandato.
  NeedAdmitted: ADMISION_DE_LA_NECESIDAD,
  NeedArchived: ARCHIVO_DE_LA_NECESIDAD,
  NeedInfoRequested: ANTECEDENTES_DE_LA_NECESIDAD,
  NeedConverted: CONVERSION_DE_LA_NECESIDAD,
};

const rechaza = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensaje);
};

/**
 * Lanza si el detalle no cumple el contrato. No devuelve nada: o pasa, o no se
 * escribe.
 *
 * `eventType` es opcional sólo para no romper a quien valida un detalle suelto;
 * las puertas a la bitácora lo pasan SIEMPRE, y con él se aplica además el
 * detalle cerrado del evento, si lo tiene (`DETALLE_CERRADO`).
 */
export const validarDetalle = (
  detalle: Record<string, unknown> | undefined | null,
  eventType?: string,
): void => {
  if (!detalle) return;

  const cerrado = eventType ? DETALLE_CERRADO[eventType] : undefined;

  for (const [clave, valor] of Object.entries(detalle)) {
    if (cerrado) {
      const regla = Object.prototype.hasOwnProperty.call(cerrado, clave) ? cerrado[clave] : undefined;
      if (!regla) {
        rechaza(
          `El evento ${eventType} no admite el campo "${clave}" en la auditoría. El motivo o la solicitud que escribe una persona vive en su columna del dominio, no en la bitácora (data/privacidad.md §2.2).`,
        );
      }
      if (valor !== null && valor !== undefined && !regla!(valor)) {
        rechaza(
          `El valor de "${clave}" en ${eventType} no es de su vocabulario: se espera un estado del ciclo o un identificador, no texto.`,
        );
      }
    }
    if (!CLAVES_DE_DETALLE.has(clave)) {
      rechaza(
        `La auditoría no admite el campo "${clave}". Si hace falta, se añade a CLAVES_DE_DETALLE con su motivo; lo que no se puede es colar un campo que nadie previó.`,
      );
    }
    if (valor === null || valor === undefined) continue;
    // Una URL del catálogo ya pasó su regla, más estricta que la genérica para
    // lo que importa (sin espacios ni arroba), y la genérica la rechazaría.
    if (cerrado && REGLAS_CON_FORMA_PROPIA.has(cerrado[clave]!)) continue;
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

/**
 * El detalle tal como puede SALIR por el API: sólo lo que hoy se dejaría
 * escribir (#287).
 *
 * La bitácora es append-only: una fila escrita antes de una regla no se
 * reescribe ni se borra. Lo que sí se decide es qué se sirve, y se sirve lo que
 * cumple el contrato —clave prevista, valor con forma de id, código o contador,
 * y el detalle cerrado del evento si lo tiene—. Lo demás se queda en la fila,
 * para quien tenga que peritarla con permisos propios, y no viaja.
 *
 * Clave a clave y no «todo o nada»: una fila vieja con un campo de más no
 * pierde por eso su `from` y su `to`, que son los que cuentan el recorrido.
 */
export const detalleParaLeer = (
  eventType: string,
  detalle: Record<string, unknown> | undefined | null,
): Record<string, unknown> => {
  const limpio: Record<string, unknown> = {};
  if (!detalle || typeof detalle !== "object" || Array.isArray(detalle)) return limpio;
  for (const [clave, valor] of Object.entries(detalle)) {
    try {
      validarDetalle({ [clave]: valor }, eventType);
      limpio[clave] = valor;
    } catch {
      // No cumple el contrato de hoy: no sale.
    }
  }
  return limpio;
};
