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
import {
  withIdentityContext,
  withInvitationContext,
  withMatchingManagementContext,
  withTenantContext,
  type Tx,
} from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";
import { codigoPg, traducirRestricciones, type Traduccion } from "../../common/errores-pg";
import {
  impedimentoParaGestionarElMatching,
  mensajeDeNoGestionarElMatching,
} from "../../common/quien-gestiona-el-matching";
import { validarCampoDeTexto } from "../../common/sanitize";
import { ES_UUID } from "../../common/uuid";
import { diaEnChileSQL } from "../../common/fecha";
import { LADO_EN_LA_BASE, ladoDeLaRespuesta } from "../../common/lado-de-la-respuesta";
import { TOPE_DEL_LISTADO } from "../../listado/tope";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

/*
 * ─────────────────────────────────────── LA ORGANIZACIÓN INVITADA (0089, #343)
 *
 * Hasta el 08-10-2026 este módulo sólo tenía un lado: el de la organización
 * que busca. La invitada no veía ni el desafío ni su invitación, y quien
 * «respondía» era la propia organización que invita. La 0089 sella en cada
 * invitación a quién se invitó (`invited_organization_id`), a qué desafío y por
 * qué capacidad, y con eso abre el otro lado.
 *
 * DECISIONES INTERINAS (08-10-2026, I-10; a ratificar por el dueño). Las reglas
 * NO están en este archivo: viven en la base (`vt_invitacion_vigente()` y las
 * políticas de la 0089). Aquí sólo se decide QUÉ operaciones declaran el
 * alcance de invitación, y son cinco funciones:
 *
 *   · leer UN desafío al que se fue invitada (`leerDesafioComoInvitada`),
 *   · listarlos (`listarDesafiosComoInvitada`) y
 *   · contarlos (`contarDesafiosComoInvitada`),
 *   · la bandeja (`pendientes`), y
 *   · responder la invitación recibida (`responderInvitacion`: el segundo
 *     camino y, desde #353, la ESCRITURA del primero, cuando la invitada es la
 *     propia dueña).
 *
 * Todo lo demás corre SIN el alcance, así que para la invitada el desafío ajeno
 * no existe en esas rutas: buscar compatibles, proponer, listar candidatos,
 * poner en lista corta, descartar, invitar y caducar siguen siendo de la dueña.
 * La invitada NO lee `match_candidate` por ninguna ruta: qué alternativas
 * evaluó una organización antes de invitar es información suya (0014, I-10).
 *
 * Lo que la invitada recibe del desafío lo recorta el controlador
 * (`comoDesafio`): RLS decide qué FILAS, el API decide qué CAMPOS.
 */

/*
 * ──────────────────────── QUIEN GESTIONA EL MATCHING (0095, #351; L-214)
 *
 * Decisión del dueño del 13-10-2026: el matching de un desafío PUBLICADO lo
 * inicia y lo gestiona la Secretaría Técnica (`organization.kind = 'operador'`),
 * y la empresa conserva el acto de abrirlo (`send-to-matching`, RF-008). La
 * 0095 (#351) fue ADITIVA; el corte es #353 (0100): la dueña que no es
 * operador LEE su lista corta y sus invitaciones y no escribe nada. Las rutas
 * de gestión se lo niegan en el guard (`match.manage`, rol y tipo atados) y la
 * base en las políticas; lo que aquí queda es decir con la MISMA frase lo que
 * niegue la base si el guard fallara (`laBaseNoLoDejo`), y responder como
 * INVITADA la invitación que la dueña recibió por una capacidad suya.
 *
 * Las reglas viven en la base (`vt_organizaciones_cuyo_matching_gestiona()` y
 * las políticas de la 0095). Aquí sólo se decide CUÁNDO se declara el alcance
 * de matching, y es una sola situación: la organización del contexto es
 * `operador` y el desafío (o el candidato) NO es suyo. Siempre se prueba primero
 * el camino propio, sin alcance; sólo si no hay fila propia, y sólo para un
 * operador, se prueba el gestionado. Si tampoco hay fila, el 404 es el mismo,
 * palabra por palabra, que el de algo que no existe.
 *
 * Las operaciones que lo declaran son siete: buscar compatibles, proponer,
 * listar candidatos, poner en lista corta, descartar, invitar y —desde #368
 * (0101)— dar por vencidas las invitaciones vencidas de ESE desafío
 * (`caducarVencidasDelDesafio`). NO lo declara responder: es sólo de la
 * invitada (I-19, #357; la 0098 lo exige en la base). La ruta global de
 * caducar (`caducarVencidas`) sigue siendo la de su organización, sin alcance.
 * De una invitación ajena, la 0101 sólo le deja pasar `enviada` vencida a
 * `expirada`, sin tocar ninguna otra columna.
 *
 * Lo que escribe el operador queda a nombre de la DUEÑA del desafío
 * (`organization_id`, leído de la base bajo RLS, nunca del cliente) y de la
 * PERSONA que actúa (`created_by`, `shortlisted_by`, `sent_by`: la de la
 * sesión). El rastro va a la bitácora de la organización que ACTUÓ —la del
 * contexto— con el desafío como sujeto y, en `organizationId`, la organización
 * dueña: es un id, no un nombre.
 */

/** Sobre qué desafío se actúa: el propio, o uno ajeno cuyo matching se gestiona. */
interface Lado {
  /** La organización dueña del desafío: la que firma las filas que se escriben. */
  duena: string;
  /** `true` cuando el desafío es de otra organización (alcance de matching). */
  ajeno: boolean;
}

/** «No hay fila por este camino»: distinto de cualquier valor que devuelva `fn`. */
const NO_ALCANZA: unique symbol = Symbol("no alcanza");

/**
 * ¿Merece la pena declarar el alcance de matching? Sólo para un operador. La
 * base lo comprueba además —y la región—: esto sólo evita declarar un alcance
 * que para cualquier otra organización daría cero filas. El ROL no se mira
 * aquí: lo mira el guard (`match.manage`) en las rutas de gestión, y la
 * lectura (`match.view`) es de cualquier rol del operador.
 */
const gestionaElMatching = (ctx: RequestContext): boolean =>
  ctx.organizationKind === "operador" && ES_UUID.test(String(ctx.organizationId ?? ""));

/** Lo que añade al detalle de un evento quien actúa sobre un desafío ajeno. */
const deQuienEsElDesafio = (lado: Lado): Record<string, string> =>
  lado.ajeno ? { organizationId: lado.duena } : {};

/**
 * #384 (I-33, opción B). ¿Esta capacidad es de la organización que gestiona el
 * matching del desafío? Misma regla territorial de la 0095 que `offered_by_manager`
 * en `listarCandidatos` —operador, misma región declarada que la dueña, y no la
 * dueña—, calculada por el servidor al escribir la bitácora: el evento guarda
 * el dato (`selfOffer: true`) porque la bitácora no puede recalcularlo al leer
 * —la región o el tipo de una organización pueden cambiar, y la marca refleja
 * cómo era la cosa CUANDO se actuó. Cuando no hay conflicto la clave no se
 * escribe: en la bitácora, como en la lista, «no hay marca». Las dos EXISTS de
 * este archivo y la de `listarCandidatos` son la MISMA regla: si la 0095
 * cambia, cambian las tres.
 *
 * Esta variante cruza la capacidad porque los caminos que la usan —proponer,
 * pasar a lista corta e invitar— YA leen la capacidad al actuar.
 */
const esOfrecimientoPropio = async (t: Tx, duena: string, capabilityId: string): Promise<boolean> => {
  const fila = rows(
    await t.query(
      `SELECT EXISTS (
         SELECT 1
           FROM capability c
           JOIN organization gestora ON gestora.id = c.organization_id
           JOIN organization d       ON d.id = $2::uuid
          WHERE c.id = $1
            AND gestora.kind = 'operador'
            AND gestora.id <> d.id
            AND public.vt_misma_region_declarada(gestora.region, d.region)
       ) AS propia`,
      [capabilityId, duena],
    ),
  )[0];
  return fila?.propia === true;
};

/**
 * La MISMA regla, sobre la oferente ya conocida. La usa la respuesta a la
 * invitación, que no lee la capacidad por ningún camino —en el de la invitada
 * la capacidad ni se lee—, pero la invitación la sella en
 * `invited_organization_id` (0089): la oferente es la invitada. Sólo se lee
 * `organization`, que se lee en todos los alcances (es el directorio).
 */
const oferenteGestionaElMatchingDe = async (t: Tx, duena: string, oferente: string): Promise<boolean> => {
  const fila = rows(
    await t.query(
      `SELECT EXISTS (
         SELECT 1
           FROM organization gestora
           JOIN organization d ON d.id = $2::uuid
          WHERE gestora.id = $1::uuid
            AND gestora.kind = 'operador'
            AND gestora.id <> d.id
            AND public.vt_misma_region_declarada(gestora.region, d.region)
       ) AS propia`,
      [oferente, duena],
    ),
  )[0];
  return fila?.propia === true;
};

/** La marca de bitácora: la clave sólo viaja cuando el conflicto existió. */
const marcaDeOfrecimientoPropio = (propia: boolean): Record<string, unknown> =>
  propia ? { selfOffer: true } : {};

/**
 * Corre `fn` sobre un desafío por el camino que corresponda: el propio, sin
 * alcance, o —sólo para un operador y sólo si no es suyo— el gestionado, con el
 * alcance de matching declarado. Ninguno de los dos: 404.
 */
const enElMatchingDelDesafio = async <T>(
  tx: Tx,
  ctx: RequestContext,
  challengeId: string,
  fn: (t: Tx, lado: Lado) => Promise<T>,
): Promise<T> => {
  const propio = await withTenantContext(tx, ctx, async (t) => {
    const fila = rows(await t.query(`SELECT organization_id FROM challenge WHERE id = $1`, [challengeId]))[0];
    if (!fila || String(fila.organization_id) !== String(ctx.organizationId)) return NO_ALCANZA;
    // Lo propio también va con la persona de la sesión: la 0100 (H2) exige al
    // operador dueño que proponga, selle e invite a nombre de quien tiene la
    // sesión (`vt_current_identity()`), igual que la 0095 a quien gestiona lo
    // ajeno. A una organización que no es operador no le cambia nada: no escribe.
    return conLaPersonaDeLaSesion(t, ctx, (tt) =>
      fn(tt, { duena: String(fila.organization_id), ajeno: false }),
    );
  });
  if (propio !== NO_ALCANZA) return propio;
  if (!gestionaElMatching(ctx)) return noEncontrado("Ese desafío");

  const gestionado = await withMatchingManagementContext(tx, ctx, async (t) => {
    const fila = rows(
      await t.query(`SELECT organization_id FROM challenge WHERE id = $1 AND organization_id <> $2`, [
        challengeId,
        ctx.organizationId,
      ]),
    )[0];
    if (!fila) return NO_ALCANZA;
    return fn(t, { duena: String(fila.organization_id), ajeno: true });
  });
  if (gestionado === NO_ALCANZA) return noEncontrado("Ese desafío");
  return gestionado;
};

/**
 * Lo mismo para un candidato, que se localiza por su propio identificador.
 * `fn` recibe la fila tal como la deja ver la base por ese camino.
 */
const conElCandidato = async <T>(
  tx: Tx,
  ctx: RequestContext,
  candidateId: string,
  fn: (t: Tx, actual: Row, lado: Lado) => Promise<T>,
): Promise<T> => {
  const propio = await withTenantContext(tx, ctx, async (t) => {
    const fila = rows(await t.query(`SELECT * FROM match_candidate WHERE id = $1`, [candidateId]))[0];
    if (!fila || String(fila.organization_id) !== String(ctx.organizationId)) return NO_ALCANZA;
    // Con la persona de la sesión, como en `enElMatchingDelDesafio`.
    return conLaPersonaDeLaSesion(t, ctx, (tt) =>
      fn(tt, fila, { duena: String(fila.organization_id), ajeno: false }),
    );
  });
  if (propio !== NO_ALCANZA) return propio;
  if (!gestionaElMatching(ctx)) return noEncontrado("Ese candidato");

  const gestionado = await withMatchingManagementContext(tx, ctx, async (t) => {
    const fila = rows(
      await t.query(`SELECT * FROM match_candidate WHERE id = $1 AND organization_id <> $2`, [
        candidateId,
        ctx.organizationId,
      ]),
    )[0];
    if (!fila) return NO_ALCANZA;
    return fn(t, fila, { duena: String(fila.organization_id), ajeno: true });
  });
  if (gestionado === NO_ALCANZA) return noEncontrado("Ese candidato");
  return gestionado;
};

/**
 * #368 (concilio, O2). El estado de una invitación TAL COMO SE LEE: una
 * `enviada` cuyo plazo pasó se devuelve `expirada`, la haya materializado
 * alguien o no. Proyección, no escritura: la vigencia la da el reloj (0014,
 * 0089), y sin esto la empresa en lectura —que no escribe (0100)—, o la de un
 * desafío cerrado —que ya nadie gestiona—, leían «enviada» una que venció.
 * `now()` es el de la sentencia, el mismo que usa la RLS de la invitada.
 */
const ESTADO_PROYECTADO = (alias: string): string =>
  `CASE WHEN ${alias}.status = 'enviada' AND ${alias}.expires_at <= now() THEN 'expirada' ELSE ${alias}.status END`;

/**
 * Lo que una invitada lee de SU invitación. Ni el candidato ni quién la envió.
 * De quién la respondió, sólo el LADO (`responded_side`): la persona
 * (`responded_by`) no se trae, para que no pueda salir.
 */
const INVITACION_RECIBIDA = `SELECT i.id, i.challenge_id, ${ESTADO_PROYECTADO("i")} AS status, i.message, i.sent_at, i.expires_at,
            i.responded_at, i.response_note, i.responded_side, i.capability_id, k.title AS capability_title
       FROM collaboration_invitation i
       LEFT JOIN capability k ON k.id = i.capability_id`;

/** El desafío con el nombre de quien lo presenta, igual que en el módulo de desafíos. */
const DESAFIO_CON_ORGANIZACION = `SELECT c.*, o.legal_name AS organization_name
       FROM challenge c
       JOIN organization o ON o.id = c.organization_id`;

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

/**
 * #353 (0100). LA BASE NO LO DEJÓ: la dueña de un desafío que no es operador
 * no escribe ni sus candidatos ni sus invitaciones. Por las rutas no se llega
 * —el guard responde antes (`match.manage`)—; esto es para que, si el guard
 * fallara, salga la frase del guard y no un 500, y para que NUNCA quede en la
 * bitácora un acto que la base no dejó hacer:
 *   · un INSERT lo rechaza RLS con 42501, y aquí se traduce;
 *   · un UPDATE lo deja RLS en cero filas, sin error, y aquí se dice.
 * En el camino de quien gestiona lo ajeno (0095), cero filas es otra cosa —el
 * candidato cambió de estado o el desafío se cerró entre leer y escribir—, y
 * se dice como conflicto.
 */
const NO_GESTIONA = (ctx: RequestContext): DomainError =>
  new DomainError(
    ErrorCodes.AUTH_FORBIDDEN,
    mensajeDeNoGestionarElMatching(ctx, impedimentoParaGestionarElMatching(ctx) ?? "tipo_de_organizacion"),
  );

const CAMBIO_MIENTRAS_TANTO =
  "Ese candidato cambió mientras lo mirabas, o su desafío ya no está abierto: vuelve a cargar los candidatos.";

// #353 (H2): el operador DUEÑO también puede encontrarse con que la base ya no
// le deja escribir —su desafío se cerró entre leer y escribir (0100 exige el
// desafío publicado, como la 0095)—, y eso es un cambio, no que no gestione.
const laBaseNoLoDejo = (ctx: RequestContext, lado: Lado): DomainError =>
  lado.ajeno || gestionaElMatching(ctx)
    ? new DomainError(ErrorCodes.CONFLICT, CAMBIO_MIENTRAS_TANTO)
    : NO_GESTIONA(ctx);

/**
 * Un INSERT que RLS rechaza (42501) es la base diciendo que no: a la dueña que
 * no es operador, que no gestiona; a quien gestiona —lo ajeno o lo propio—, que
 * algo cambió entre leer y escribir (el desafío se cerró, la región cambió).
 */
const sinPermisoDeLaBase = async <T>(ctx: RequestContext, lado: Lado, fn: () => Promise<T>): Promise<T> => {
  try {
    return await fn();
  } catch (e) {
    if (codigoPg(e) === "42501") throw laBaseNoLoDejo(ctx, lado);
    throw e;
  }
};

/** La frase del 404, en un solo sitio: lo ajeno y lo inexistente dicen lo mismo. */
const fraseDeNoEncontrado = (que: string): string => `${que} no existe o no está disponible.`;

const noEncontrado = (que: string): never => {
  throw new DomainError(ErrorCodes.NOT_FOUND, fraseDeNoEncontrado(que));
};

/** 0037: sólo se recomienda sobre un desafío que alguien envió a matching. */
const NO_ENVIADO =
  "Ese desafío todavía no se envió a matching. Envíalo desde su ficha y vuelve a proponer la capacidad.";

/** 0089: no se invita por una capacidad que su dueña dejó de compartir. */
const CAPACIDAD_RETIRADA =
  "La capacidad de ese candidato ya no está compartida con tu organización: quien la ofrecía " +
  "dejó de publicarla. No se puede invitar por ella; busca otra capacidad compatible.";

const YA_NO_ESTA_PENDIENTE = "Esa invitación ya no está pendiente.";

/*
 * 0095 (#351, H2 del CONTRA). Lo que quien gestiona el matching propone o envía
 * a nombre de la empresa dueña del desafío, la empresa tiene que poder verlo. La
 * base rechaza una capacidad que la dueña no lee (no compartida con el
 * ecosistema y no suya); esto es la frase, con qué hacer.
 */
const CAPACIDAD_QUE_LA_DUENA_NO_LEE =
  "Esa capacidad no está compartida con la organización dueña del desafío: no la vería entre sus " +
  "candidatos. Propón una capacidad compartida con el ecosistema, o pide a quien la ofrece que la comparta.";
const INVITACION_POR_CAPACIDAD_QUE_LA_DUENA_NO_LEE =
  "La capacidad de ese candidato ya no está compartida con la organización dueña del desafío, y no se " +
  "invita en su nombre por algo que ella no puede ver. Busca otra capacidad compatible o pide que vuelva a compartirse.";

/*
 * 0095 (#351, H3 del CONTRA). En el camino de quien gestiona, cada hora la fija
 * la base (la de la transacción). Hoy no se alcanza: el servicio escribe `now()`
 * o deja el valor por defecto. Si un camino futuro pasara una hora, ésta es la
 * frase en vez de un 500. La base rechazó la escritura entera.
 */
const SIN_SU_HORA =
  "No se pudo registrar: la hora la fija el sistema al guardarlo y esta vez no coincidió. " +
  "No se guardó nada; vuelve a intentarlo.";

/*
 * 0095. Otra persona movió el candidato entre la lectura y la escritura (lo
 * descartó o lo puso en lista corta), y el disparador de quien gestiona ya no
 * deja esa transición. Es un conflicto con el estado, no un error interno.
 */
const CANDIDATO_CAMBIO =
  "Ese candidato cambió mientras tanto: otra persona lo puso en la lista corta o lo descartó. " +
  "Vuelve a cargar los candidatos del desafío para ver cómo quedó.";

const RECHAZOS_AL_DECIDIR: Readonly<Record<string, Traduccion>> = {
  match_candidate_con_su_hora: { mensaje: SIN_SU_HORA, codigo: ErrorCodes.CONFLICT },
  match_candidate_quien_gestiona_solo_decide: { mensaje: CANDIDATO_CAMBIO, codigo: ErrorCodes.CONFLICT },
};

/**
 * C-2 (#343, 13-10-2026). Lo que recibe la organización que INVITA cuando quiere
 * anotar una respuesta y la invitación ya no admite ninguna: la respondió la
 * invitada, ya la anotó otra persona de su organización, o se marcó expirada.
 * Vale igual si lo ve al leerla que si ocurrió entre su lectura y su escritura.
 *
 * Dice qué pasó y qué hacer. Lo segundo depende de cómo quedó, y por eso manda a
 * mirarlo: tras un rechazo o un vencimiento se puede invitar de nuevo; tras una
 * aceptación no hace falta (`invitar` lo dice si se intenta).
 */
const YA_NO_ADMITE_RESPUESTA =
  "Esa invitación ya no está pendiente: ya tiene respuesta o venció, y lo que quedó registrado no se cambia. " +
  "Vuelve a cargar los candidatos del desafío para ver cómo quedó; si no fue aceptada y sigue interesando, " +
  "envía una invitación nueva.";

const INVITACION_VENCIDA_ENVIADA = "Esa invitación venció. Si sigue interesando, envía una nueva.";

/**
 * I-19 (#357; concilio del 14-10-2026, interina a ratificar por el dueño). SÓLO
 * RESPONDE LA INVITADA: la organización que invita ya no registra «aceptó» o
 * «rechazó» en nombre de otra. Lo que recibe si lo intenta: qué pasó y qué
 * hacer. No dice nada del estado de la invitación —eso lo ve en su lista de
 * candidatos— y no cambia según esté pendiente, respondida o vencida.
 */
const LA_RESPONDE_LA_INVITADA =
  "Esta invitación la responde la organización invitada: tu organización la envió y no puede " +
  "registrar su respuesta en su nombre. Si te contestó por otro medio, pídele que la responda en la " +
  "plataforma; verás su respuesta en la lista de candidatos del desafío.";

/** 0089, decisión interina B: se responde mientras el desafío sigue publicado. */
const DESAFIO_YA_NO_ABIERTO =
  "El desafío de esa invitación ya no está abierto: su organización lo cerró y no hay nada que responder.";

const INVITACION_VENCIDA_RECIBIDA =
  "Esa invitación venció y ya no se puede responder. Si sigue interesando, pide a la organización " +
  "que la envió que te invite de nuevo.";

/**
 * P8 (concilio del 13-10-2026). Toda respuesta queda a nombre de la persona de
 * la sesión, y la base no la acepta sin ella. Una sesión de verdad siempre trae
 * persona; esto es la frase para quien llegue sin una, en vez de un 500.
 */
const SIN_PERSONA_EN_LA_SESION =
  "No se pudo registrar la respuesta porque tu sesión no identifica a una persona. " +
  "Vuelve a iniciar sesión e inténtalo de nuevo.";

/**
 * Q-5 del CONTRA de #343 (0094, #360). La hora de una respuesta es `now()` de
 * su transacción, también para quien invita. Los dos `UPDATE` de abajo la
 * escriben así en la misma sentencia, de modo que hoy no se alcanza: es la
 * frase para un camino futuro que la pase como parámetro, en vez de un 500. Ese
 * camino sería un defecto del API, no de la persona: la frase no invita a
 * reintentar (H-1 del CONTRA de #360).
 */
const RESPUESTA_FUERA_DE_HORA =
  "No se pudo registrar la respuesta por un fallo de la plataforma: no quedó nada registrado y " +
  "reintentar no lo arregla. Avisa a la administración de la plataforma con la hora en que ocurrió.";

const COMUNES_A_LA_RESPUESTA: Readonly<Record<string, Traduccion>> = {
  collaboration_invitation_responde_la_persona_de_la_sesion: {
    mensaje: SIN_PERSONA_EN_LA_SESION,
    codigo: ErrorCodes.AUTH_REQUIRED,
  },
  collaboration_invitation_respuesta_con_su_hora: {
    mensaje: RESPUESTA_FUERA_DE_HORA,
    codigo: ErrorCodes.CONFLICT,
  },
  /*
   * 0096 (#357). Una respuesta anterior al envío. Los dos `UPDATE` escriben
   * `responded_at = now()` sobre una invitación que ya existe, así que hoy no
   * se alcanza: haría falta un `sent_at` futuro escrito por SQL. Si llega, es
   * un dato de la plataforma, no de la persona: la misma frase que la hora.
   */
  collaboration_invitation_respondida_despues_de_enviada: {
    mensaje: RESPUESTA_FUERA_DE_HORA,
    codigo: ErrorCodes.CONFLICT,
  },
};

/**
 * Lo que el disparador `collaboration_invitation_la_invitada_solo_responde`
 * (0089) puede rechazar, con la frase que le corresponde. El servicio lo
 * comprueba antes; esto cubre la carrera entre leer y escribir, y a quien
 * llegue a la base por otro camino. Todas son un conflicto con el estado de la
 * invitación, no un dato mal escrito.
 */
const RECHAZOS_AL_RESPONDER: Readonly<Record<string, Traduccion>> = {
  collaboration_invitation_solo_se_responde_la_pendiente: {
    mensaje: YA_NO_ESTA_PENDIENTE,
    codigo: ErrorCodes.CONFLICT,
  },
  collaboration_invitation_no_se_responde_vencida: {
    mensaje: INVITACION_VENCIDA_RECIBIDA,
    codigo: ErrorCodes.CONFLICT,
  },
  collaboration_invitation_desafio_abierto: {
    mensaje: DESAFIO_YA_NO_ABIERTO,
    codigo: ErrorCodes.CONFLICT,
  },
  ...COMUNES_A_LA_RESPUESTA,
};

/**
 * Lo mismo para la organización que INVITA (C-2). A ella el disparador sólo le
 * impide una cosa: dejar en `aceptada` o `rechazada` una invitación que no
 * estaba `enviada`, o cambiarle la hora o la nota a una respuesta ya dada. El
 * `UPDATE` del servicio ya lo evita con su propia condición; esto es la frase
 * para quien llegue ahí de todos modos, en vez de un 500.
 */
const RECHAZOS_AL_ANOTAR: Readonly<Record<string, Traduccion>> = {
  collaboration_invitation_solo_se_responde_la_pendiente: {
    mensaje: YA_NO_ADMITE_RESPUESTA,
    codigo: ErrorCodes.CONFLICT,
  },
  // 0096 (#357): desde ahí la base le exige el plazo también a quien invita. El
  // `UPDATE` ya lleva `expires_at > now()`, así que una que venció entre leer y
  // escribir da cero filas y no llega aquí; esto es por si llega.
  collaboration_invitation_no_se_responde_vencida: {
    mensaje: INVITACION_VENCIDA_ENVIADA,
    codigo: ErrorCodes.CONFLICT,
  },
  // 0098 (#357): la base exige I-19 también. El servicio ya responde 403 antes
  // de escribir a quien invita a otra organización; esto es por si el servicio
  // y la base dejan de estar de acuerdo, para que salga la misma frase y no un 500.
  collaboration_invitation_solo_responde_la_invitada: {
    mensaje: LA_RESPONDE_LA_INVITADA,
    codigo: ErrorCodes.AUTH_FORBIDDEN,
  },
  // 0100 (#353, H1 del CONTRA): quien llega aquí responde como invitada, y la
  // base le exige el desafío abierto. El servicio lo comprueba antes; esto es
  // la carrera (el desafío se cierra entre leer y escribir), con su frase.
  collaboration_invitation_desafio_abierto: {
    mensaje: DESAFIO_YA_NO_ABIERTO,
    codigo: ErrorCodes.CONFLICT,
  },
  ...COMUNES_A_LA_RESPUESTA,
};

/**
 * La persona de la sesión, o `null` si el contexto no trae un uuid. Con `null`
 * la base rechaza la respuesta (`…responde_la_persona_de_la_sesion`) y sale la
 * frase de arriba; con un texto que no fuera un uuid, PostgreSQL reventaría al
 * convertirlo (22P02) y saldría un 500.
 */
const personaDeLaSesion = (ctx: RequestContext): string | null => {
  const identidad = String(ctx.identityId ?? "");
  return ES_UUID.test(identidad) ? identidad : null;
};

/**
 * Escribe una respuesta con la persona de la sesión fijada en la transacción
 * (`vt.identity_id`): es contra lo que el disparador de la 0089 contrasta
 * `responded_by`, igual que `reviewed_by` en la decisión de admisibilidad
 * (0081). Sale SIEMPRE de la sesión, nunca del cuerpo de la petición (ADR-026).
 *
 * Al terminar se RETIRA, como los alcances: con la identidad puesta la base
 * abre además a esa persona sus membresías en otras organizaciones (0075), y lo
 * que el controlador componga después en la misma transacción no tiene por qué
 * heredarlo. Si `fn` lanza, la transacción se deshace entera.
 *
 * Se retira a VACÍO, no al valor anterior: hoy nadie fija la identidad antes de
 * llamar a `responderInvitacion` (el controlador abre la transacción sólo para
 * esto). Si un día se compone dentro de otra operación que la necesite puesta,
 * esto se la quita, y habrá que devolverle la suya.
 */
const conLaPersonaDeLaSesion = async <T>(
  t: Tx,
  ctx: RequestContext,
  fn: (t: Tx, persona: string | null) => Promise<T>,
): Promise<T> => {
  const persona = personaDeLaSesion(ctx);
  const resultado = await withIdentityContext(t, persona ?? "", (tt) => fn(tt, persona));
  await t.query("SELECT set_config('vt.identity_id', '', true) AS _id_set");
  return resultado;
};

/*
 * Hasta #351 aquí vivía `exigirPropia`: leía un candidato y exigía que fuera de
 * la organización activa, «cinturón y tirantes» por si un día la tabla ganaba
 * una política de lectura ampliada. Ese día llegó dos veces: con la 0089 para
 * las invitaciones (la invitada lee la suya) y con la 0095 para los candidatos
 * (los lee quien gestiona el matching). La comparación de organización sigue,
 * ahora en `conElCandidato`, que además sabe por qué camino se leyó la fila.
 */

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
  enElMatchingDelDesafio(tx, ctx, challengeId, async (t) => {
    // El título es lo único que se usa del desafío (para puntuar). La necesidad
    // de origen no hace falta: por eso la 0095 no la abre al operador.
    const desafio = rows(await t.query(`SELECT c.title FROM challenge c WHERE c.id = $1`, [challengeId]))[0];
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
  enElMatchingDelDesafio(tx, ctx, challengeId, async (t, lado) => {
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
      await sinPermisoDeLaBase(ctx, lado, () => traducirRestricciones(
        () =>
          t.query(
            `INSERT INTO match_candidate
               (organization_id, challenge_id, capability_id, origin, rationale, score, created_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             RETURNING *`,
            [
              // La dueña del desafío, leída de la base bajo RLS: la del contexto
              // por el camino propio, la del desafío gestionado por el otro
              // (0095). Nunca del input.
              lado.duena,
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
          match_candidate_capacidad_que_la_duena_no_lee: {
            mensaje: CAPACIDAD_QUE_LA_DUENA_NO_LEE,
            codigo: ErrorCodes.CONFLICT,
          },
          match_candidate_con_su_hora: { mensaje: SIN_SU_HORA, codigo: ErrorCodes.CONFLICT },
          /*
           * 0099 (#358). El candidato es de la organización DUEÑA del desafío,
           * y lo impone el motor con una clave compuesta. Por esta ruta hoy no
           * se llega: el desafío se lee arriba con el inquilino, y sin alcance
           * declarado sólo se lee el propio. Llegaría una sesión que LEE un
           * desafío ajeno —una lectura entre organizaciones como las de la
           * 0081, la 0089 o la 0095— e intenta proponer a nombre propio. Es lo
           * ajeno: el mismo 404 que un desafío que no existe, ni un 500 ni una
           * frase que confirme de quién es.
           */
          match_candidate_desafio_de_su_organizacion: {
            mensaje: fraseDeNoEncontrado("Ese desafío"),
            codigo: ErrorCodes.NOT_FOUND,
          },
        },
      )),
    )[0];
    if (!fila) throw laBaseNoLoDejo(ctx, lado);

    await registrarEvento(t, ctx, {
      eventType: "MatchCandidateProposed",
      subjectType: "challenge",
      subjectId: challengeId,
      detail: {
        disposition: String(input.origin),
        ...deQuienEsElDesafio(lado),
        ...marcaDeOfrecimientoPropio(await esOfrecimientoPropio(t, lado.duena, capabilityId)),
      },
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
  conElCandidato(tx, ctx, candidateId, async (t, actual, lado) => {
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
      await traducirRestricciones(
        () =>
          t.query(
            `UPDATE match_candidate
                SET status = 'en_shortlist', shortlisted_by = $2, shortlisted_at = now(),
                    updated_at = now()
              WHERE id = $1
            RETURNING *`,
            [candidateId, ctx.identityId],
          ),
        RECHAZOS_AL_DECIDIR,
      ),
    )[0];
    // Cero filas: la base no lo dejó. Nada a la bitácora (#353).
    if (!fila) throw laBaseNoLoDejo(ctx, lado);

    await registrarEvento(t, ctx, {
      eventType: "MatchCandidateShortlisted",
      subjectType: "challenge",
      subjectId: String(actual.challenge_id ?? ""),
      detail: {
        ...deQuienEsElDesafio(lado),
        ...marcaDeOfrecimientoPropio(await esOfrecimientoPropio(t, lado.duena, String(actual.capability_id ?? ""))),
      },
    });
    return fila!;
  });

export const descartarCandidato = async (
  tx: Tx,
  ctx: RequestContext,
  candidateId: string,
  motivo: string,
): Promise<Row> => {
  const limpio = String(motivo ?? "").trim();
    // Hasta #280 bastaba con «no vacío» y la pantalla pedía 3 por su cuenta.
  if (limpio.length < MIN_MOTIVO_DESCARTE_CANDIDATO) {
    validacion(
      `Descartar necesita un motivo de al menos ${MIN_MOTIVO_DESCARTE_CANDIDATO} caracteres: ` +
        "sin decir por qué queda un hueco que nadie puede revisar después.",
    );
  }
  return conElCandidato(tx, ctx, candidateId, async (t, actual, lado) => {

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
      await traducirRestricciones(
        () =>
          t.query(
            `UPDATE match_candidate
                SET status = 'descartado', discarded_reason = $2,
                    shortlisted_by = NULL, shortlisted_at = NULL, updated_at = now()
              WHERE id = $1
            RETURNING *`,
            [candidateId, limpio],
          ),
        RECHAZOS_AL_DECIDIR,
      ),
    )[0];
    // Cero filas: la base no lo dejó. Nada a la bitácora (#353).
    if (!fila) throw laBaseNoLoDejo(ctx, lado);

    await registrarEvento(t, ctx, {
      eventType: "MatchCandidateDiscarded",
      subjectType: "challenge",
      subjectId: String(actual.challenge_id ?? ""),
      detail: deQuienEsElDesafio(lado),
    });
    return fila!;
  });
};

/** RF-006. */
export const invitar = async (
  tx: Tx,
  ctx: RequestContext,
  candidateId: string,
  input: InvitacionInput,
): Promise<Row> => {
  const dias = input.expiresInDays ?? DIAS_DE_VIGENCIA_POR_DEFECTO;
  if (!Number.isInteger(dias) || dias < 1) {
    validacion("La invitación necesita al menos un día de vigencia.");
  }
  return conElCandidato(tx, ctx, candidateId, async (t, actual, lado) => {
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

    /*
     * 0089. La invitación nace SELLADA: a quién se invita, a qué desafío y por
     * qué capacidad lo pone el motor, leyéndolo del candidato y de su capacidad
     * con el rol de esta organización. Una capacidad que su dueña dejó de
     * compartir ya no se ve, y entonces la base rechaza la invitación. Se dice
     * antes, con qué hacer; la traducción de abajo cubre la carrera.
     */
    const capacidad = rows(
      await t.query(`SELECT 1 FROM capability WHERE id = $1`, [actual.capability_id]),
    );
    if (capacidad.length === 0) throw new DomainError(ErrorCodes.CONFLICT, CAPACIDAD_RETIRADA);

    // El vencimiento se calcula EN LA BASE. Con el reloj del proceso, dos relojes
    // distintos harían fallar `expires_at > sent_at` por segundos.
    const fila = rows(
      await sinPermisoDeLaBase(ctx, lado, () => traducirRestricciones(
        () =>
          t.query(
            `INSERT INTO collaboration_invitation
               (organization_id, candidate_id, message, sent_by, expires_at)
             VALUES ($1, $2, $3, $4, now() + ($5 || ' days')::interval)
             RETURNING *`,
            // La dueña del desafío firma la invitación (la clave compuesta de la
            // 0089 lo exige); quien actúa queda en `sent_by`.
            [lado.duena, candidateId, input.message ?? null, ctx.identityId, dias],
          ),
        {
          collaboration_invitation_capacidad_visible: {
            mensaje: CAPACIDAD_RETIRADA,
            codigo: ErrorCodes.CONFLICT,
          },
          // 0095 (#351): el camino de quien gestiona el matching.
          collaboration_invitation_capacidad_que_la_duena_no_lee: {
            mensaje: INVITACION_POR_CAPACIDAD_QUE_LA_DUENA_NO_LEE,
            codigo: ErrorCodes.CONFLICT,
          },
          collaboration_invitation_envio_con_su_hora: { mensaje: SIN_SU_HORA, codigo: ErrorCodes.CONFLICT },
          /*
           * C-4 (#343, 13-10-2026). El desafío de una invitación es de la
           * organización que invita, y lo impone la base con una clave
           * compuesta. Por las rutas del API no se llega aquí: un candidato se
           * propone sobre un desafío que la organización lee. Llegaba quien
           * tuviera un candidato colgado del desafío de OTRA —la 0014 lo admitía
           * por SQL; desde la 0099 (#358) el motor ya no lo deja entrar—, y la
           * invitación sobre él le abriría ese desafío a la invitada. Se
           * conserva: es la segunda barrera. Es lo ajeno, y lo ajeno responde
           * 404 con la frase de siempre: ni un 500, ni una frase que confirme
           * que ese desafío existe.
           */
          collaboration_invitation_desafio_fkey: {
            mensaje: fraseDeNoEncontrado("Ese candidato"),
            codigo: ErrorCodes.NOT_FOUND,
          },
        },
      )),
    )[0];
    if (!fila) throw laBaseNoLoDejo(ctx, lado);

    await registrarEvento(t, ctx, {
      eventType: "CollaborationInvitationSent",
      subjectType: "challenge",
      subjectId: String(actual.challenge_id ?? ""),
      detail: {
        ...deQuienEsElDesafio(lado),
        ...marcaDeOfrecimientoPropio(await esOfrecimientoPropio(t, lado.duena, String(actual.capability_id ?? ""))),
      },
    });
    return fila!;
  });
};

/**
 * RF-007. Sólo aceptar o rechazar: «expirada» la pone el tiempo, no una persona.
 *
 * SÓLO RESPONDE LA INVITADA (I-19, #357; concilio del 14-10-2026, interina a
 * ratificar por el dueño). Hasta ese día la organización que invita podía
 * «registrar que aceptó / rechazó» en nombre de la invitada. Con #351 quien
 * invita pasará a ser la Secretaría Técnica, y entonces sería un tercero el que
 * aceptara por otra organización; además `responded_side` tiene dos lados para
 * lo que serían tres partes. Mientras eso no se decida, el servicio no lo hace.
 *
 * El servicio elige por DE QUIÉN es la invitación, nunca por algo que diga el
 * cliente:
 *
 *   1. La invitación es de la organización del contexto (la que INVITA): 403
 *      con qué pasó y qué hacer, sin escribir nada ni dejar rastro, y antes de
 *      mirar su estado: vale igual pendiente, respondida o vencida. LA ÚNICA
 *      EXCEPCIÓN es la invitación cuya invitada es la propia organización (la
 *      Secretaría Técnica la invitó, en su nombre, por una capacidad suya; o
 *      un operador que se invitó a sí mismo): ahí quien invita ES la invitada
 *      y no responde por nadie. Se lee como dueña, se escribe COMO INVITADA
 *      (lado `invitada`, #352 H1) y, desde #353, con el alcance de invitación
 *      (la 0100 le quitó a la dueña la escritura), sólo sobre una invitación
 *      que SIGUE enviada y en plazo (C-2); una respuesta ya dada no se pisa: 409.
 *   2. La invitación la RECIBIÓ la organización del contexto (0089, #343): la
 *      responde ella misma. Declara el alcance de invitación; la base comprueba
 *      que es la invitada, que la invitación está enviada y en plazo y que el
 *      desafío sigue publicado, y el disparador impide que toque otra columna.
 *
 * Quien no es ni una ni otra recibe el mismo 404, palabra por palabra, que
 * quien pregunta por una invitación que no existe.
 *
 * QUÉ RECIBE UN SEGUNDO INTENTO, que no es lo mismo para las dos y la pantalla
 * tiene que saberlo:
 *   · quien invita a OTRA organización, sobre cualquiera ....... 403 (I-19)
 *   · quien se invitó a sí misma, sobre una respondida ......... 409
 *   · la invitada, sobre la que ACEPTÓ (la sigue leyendo) ...... 409
 *   · la invitada, sobre la que RECHAZÓ, o la que venció ....... 404: dejó de
 *     leerla al confirmar la respuesta o al pasar el plazo (decisión interina
 *     A), y para ella es como si no existiera.
 *
 * El rastro va a la bitácora de QUIEN RESPONDE, que es la del contexto: la
 * invitada no escribe en la bitácora de la organización que la invitó. El
 * evento nombra el desafío, la capacidad por la que se invitó y de qué lado
 * vino la respuesta; la nota que escribe la persona vive en `response_note`,
 * no en la bitácora.
 *
 * QUIÉN RESPONDIÓ QUEDA EN LA FILA (concilio del 13-10-2026, P8). Los dos
 * caminos escriben de qué LADO vino la respuesta (`responded_side`:
 * `quien_invita` el primero, `invitada` el segundo) y qué PERSONA la registró
 * (`responded_by`, la de la sesión). La base comprueba las dos cosas contra
 * quien escribe: ninguna organización firma por la otra, ni nadie por otra
 * persona. Una organización que se invitó a sí misma entra por el primer
 * camino, y eso es lo que queda escrito.
 *
 * CUANDO INVITA LA SECRETARÍA TÉCNICA (0095, #351). La invitación queda a
 * nombre de la empresa dueña del desafío (`organization_id`) y de la persona
 * de la Secretaría Técnica que la envió (`sent_by`). Para esta ruta eso no
 * cambia nada: la empresa entra por el primer camino y recibe el 403 de I-19
 * —salvo que la invitada sea ella misma—, y la Secretaría Técnica, que no es
 * dueña de la fila ni la invitada, recibe el 404 de lo ajeno. Responder no
 * declara el alcance de matching. La 0098 lo exige también en la base (H1 del
 * concilio del 14-10-2026).
 *
 * Lo que esto NO decide: reinvitar tras un rechazo ni retirar una aceptada
 * (C-7). Son del dueño. Lo que I-19 retira se deshace quitando la condición
 * marcada con «I-19» en el primer camino.
 */
export const responderInvitacion = async (
  tx: Tx,
  ctx: RequestContext,
  invitationId: string,
  respuesta: string,
  nota?: string,
): Promise<Row> => {
  if (!(RESPUESTAS as readonly string[]).includes(respuesta)) {
    validacion(
      `Respuesta inválida. Válidas: ${RESPUESTAS.join(", ")}. «expirada» no es una ` +
        "respuesta: la marca el paso del tiempo.",
    );
  }
  // La nota es texto de una persona que acaba en una fila: texto o nada (#219).
  validarCampoDeTexto("note", nota);

  const anotar = async (t: Tx, fila: Row) => {
    // #384 (I-33, opción B): la marca de «la Secretaría Técnica es también la
    // oferente» acompaña la respuesta. Quien responde una autoinvitación es el
    // propio gestor; la oferente es la invitada, sellada en la invitación
    // (0089), y la bitácora de quien responde —la del contexto— lleva el dato.
    const propia = await oferenteGestionaElMatchingDe(
      t,
      String(fila.organization_id ?? ""),
      String(fila.invited_organization_id ?? ""),
    );
    await registrarEvento(t, ctx, {
      eventType: "CollaborationInvitationAnswered",
      subjectType: "challenge",
      // Hasta la 0089 aquí iba el id del CANDIDATO bajo `subject_type =
      // 'challenge'`: la invitación no sabía de qué desafío era, y el evento no
      // aparecía en el historial de ninguno. Ahora la fila lo trae sellado.
      subjectId: String(fila.challenge_id),
      detail: {
        disposition: respuesta,
        capabilityId: String(fila.capability_id),
        // De qué lado vino, tal como QUEDÓ en la fila (lo devuelve el UPDATE):
        // no lo que este código cree haber escrito.
        respondedBy: ladoDeLaRespuesta(fila.responded_side),
        ...marcaDeOfrecimientoPropio(propia),
      },
    });
  };

  // 1. Es de mi organización: o me invité a mí misma, o no la respondo yo (I-19).
  const comoQuienInvita = await withTenantContext(tx, ctx, async (t) => {
    const actual = rows(
      await t.query(
        // VT-IAM-RF-009, «invitaciones y accesos temporales deben poder expirar
        // o revocarse»: la vigencia la calcula la BASE, aquí y en `invitar`
        // (`status = 'enviada' AND expires_at > now()`), nunca el reloj de este
        // proceso. Desde la 0089 esa misma vigencia decide además qué lee la
        // organización invitada (`vt_invitacion_vigente`). La otra mitad
        // —revocar— vive en las membresías; revocar una invitación ya aceptada
        // no tiene ruta: hoy sólo se corta cerrando el desafío.
        // `<=` y no `<`: es el complemento exacto de la condición con que se
        // escribe más abajo (`expires_at > now()`), que es la de la base.
        //
        // #353 (H1 del CONTRA). Y el estado del desafío, como el segundo
        // camino: quien responde aquí responde COMO INVITADA, y la base
        // (0089/0098; desde la 0100 también para la dueña con el alcance de
        // invitación) no deja responder con el desafío cerrado. Se dice antes
        // de escribir. Es su propio desafío: lo lee en cualquier estado.
        `SELECT *, (expires_at <= now()) AS vencida,
                (SELECT c.status FROM challenge c WHERE c.id = challenge_id) AS challenge_status
           FROM collaboration_invitation WHERE id = $1`,
        [invitationId],
      ),
    )[0];
    if (!actual || String(actual.organization_id) !== ctx.organizationId) return null;
    /*
     * I-19 (#357). La invitación es mía y la RECIBIÓ otra organización: no la
     * respondo yo. Va ANTES de mirar el estado, para que la respuesta no cambie
     * con él —pendiente, respondida o vencida, la misma frase— y para que no
     * salga ninguna escritura hacia la base. `invited_organization_id` lo pone
     * el motor al invitar (0089) y no se cambia: no viene del cliente.
     */
    if (String(actual.invited_organization_id) !== ctx.organizationId) {
      throw new DomainError(ErrorCodes.AUTH_FORBIDDEN, LA_RESPONDE_LA_INVITADA);
    }
    if (actual.status !== "enviada") throw new DomainError(ErrorCodes.CONFLICT, YA_NO_ADMITE_RESPUESTA);
    if (actual.vencida === true) {
      // Aceptar una invitación caducada es lo mismo que no tener plazo. La
      // comparación la hace la base, no el reloj de este proceso.
      throw new DomainError(ErrorCodes.CONFLICT, INVITACION_VENCIDA_ENVIADA);
    }
    if (actual.challenge_status !== "published") {
      throw new DomainError(ErrorCodes.CONFLICT, DESAFIO_YA_NO_ABIERTO);
    }
    /*
     * C-2 (#343, 13-10-2026). La escritura lleva la MISMA condición que la
     * lectura de arriba, en la misma sentencia: sigue enviada y sigue en plazo.
     * Hasta ese día filtraba sólo por `id`. Leer y escribir son dos sentencias,
     * y si entre una y otra respondía la invitada —por su propia ruta, en otra
     * transacción— ésta pisaba su respuesta: el estado, la hora y la nota
     * (medido contra PostgreSQL en `m04-la-invitada-lee-y-responde-http.test.ts`).
     * Con READ COMMITTED el `UPDATE` ve lo que la otra transacción confirmó, y
     * entonces no encuentra fila. Desde I-19 (#357) a esta escritura sólo llega
     * la organización que se invitó a sí misma; la carrera sigue cerrada igual.
     */
    /*
     * #353 (0100). La escritura va con el ALCANCE DE INVITACIÓN: responde la
     * INVITADA, por la política de la invitada (0089). Hasta #353 iba por la
     * política de la dueña (0014, FOR ALL), que la 0100 retiró: la dueña que no
     * es operador ya no escribe sus invitaciones. Sin esto, la empresa a la que
     * la Secretaría Técnica invitó por una capacidad suya dejaría de poder
     * responder (cero filas → 409), y la regla de #343 e I-19 es que responde
     * la invitada. La lectura de arriba sigue sin alcance: es la de la dueña.
     */
    const fila = rows(
      await withInvitationContext(t, ctx, (ti) => conLaPersonaDeLaSesion(ti, ctx, (tt, persona) =>
        traducirRestricciones(
          () =>
            tt.query(
              `UPDATE collaboration_invitation
                  SET status = $2, responded_at = now(), response_note = $3,
                      responded_side = $4, responded_by = $5
                WHERE id = $1
                  AND status = 'enviada'
                  AND expires_at > now()
              RETURNING *`,
              // H1 del CONTRA de #352. El LADO es el de la INVITADA. A esta
              // escritura sólo llega una organización que es a la vez la que
              // figura como dueña de la invitación y la invitada (comprobado
              // arriba), y responde COMO INVITADA: la propia empresa a la que
              // la Secretaría Técnica invitó en su nombre (0095), o la que se
              // invitó a sí misma. Hasta #352 aquí iba `quien_invita`, y las
              // dos pantallas decían «anotada por quien invita (la invitada no
              // la respondió en la plataforma)», que era falso: la invitada
              // respondió, en la plataforma. La 0089/0098 admite los dos lados
              // cuando las dos organizaciones coinciden.
              [invitationId, respuesta, nota ?? null, LADO_EN_LA_BASE.invitada, persona],
            ),
          RECHAZOS_AL_ANOTAR,
        ),
      )),
    )[0];
    // Cero filas no es un mensaje, y tampoco una respuesta registrada: ni se
    // devuelve nada ni se deja rastro en la bitácora.
    if (!fila) throw new DomainError(ErrorCodes.CONFLICT, YA_NO_ADMITE_RESPUESTA);
    await anotar(t, fila);
    return fila;
  });
  if (comoQuienInvita) return comoQuienInvita;
  if (!conOrganizacion(ctx)) noEncontrado("Esa invitación");

  // 2. La recibí: la respondo yo. Sólo aquí se declara el alcance de invitación.
  return withInvitationContext(tx, ctx, async (t) => {
    const actual = rows(
      await t.query(
        // LEFT JOIN a propósito: un desafío cerrado ya no se lee (decisión B), y
        // entonces `challenge_status` llega nulo y se puede decir qué pasó.
        `SELECT i.*, (i.expires_at <= now()) AS vencida, c.status AS challenge_status
           FROM collaboration_invitation i
           LEFT JOIN challenge c ON c.id = i.challenge_id
          WHERE i.id = $1
            AND i.invited_organization_id = $2
            AND i.organization_id <> $2`,
        [invitationId, ctx.organizationId],
      ),
    )[0];
    if (!actual) noEncontrado("Esa invitación");
    if (actual!.status !== "enviada") throw new DomainError(ErrorCodes.CONFLICT, YA_NO_ESTA_PENDIENTE);
    // RLS ya no muestra una vencida; el control se queda donde tiene que estar
    // por si la regla de vigencia cambia un día.
    if (actual!.vencida === true) throw new DomainError(ErrorCodes.CONFLICT, INVITACION_VENCIDA_RECIBIDA);
    if (actual!.challenge_status !== "published") {
      throw new DomainError(ErrorCodes.CONFLICT, DESAFIO_YA_NO_ABIERTO);
    }

    const fila = rows(
      await conLaPersonaDeLaSesion(t, ctx, (tt, persona) =>
        traducirRestricciones(
          () =>
            tt.query(
              `UPDATE collaboration_invitation
                  SET status = $2, responded_at = now(), response_note = $3,
                      responded_side = $4, responded_by = $5
                WHERE id = $1
              RETURNING *`,
              [invitationId, respuesta, nota ?? null, LADO_EN_LA_BASE.invitada, persona],
            ),
          RECHAZOS_AL_RESPONDER,
        ),
      ),
    )[0];
    // La base sólo deja escribir sobre una invitación enviada y en plazo; fuera
    // de eso el UPDATE afecta a cero filas sin error, y cero filas no es un
    // mensaje: otra respuesta llegó antes, o venció entre leer y escribir.
    if (!fila) throw new DomainError(ErrorCodes.CONFLICT, YA_NO_ESTA_PENDIENTE);

    await anotar(t, fila);
    return fila;
  });
};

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

/**
 * #368. La misma salida de RF-007, acotada a UN desafío y por el camino que le
 * toca a quien llama (`enElMatchingDelDesafio`): el propio —el operador dueño,
 * con el inquilino— o, para la Secretaría Técnica que gestiona el matching de
 * un desafío ajeno, con el alcance de matching declarado. Las invitaciones que
 * envía la Secretaría Técnica son de la empresa dueña (`organization_id`), y
 * la ruta global, que corre con el inquilino, no las alcanzaba: quedaban
 * «enviada» con el plazo pasado y la pantalla no ofrecía «Invitar de nuevo».
 *
 * La base decide qué alcanza (0101): una invitación `enviada` cuyo plazo pasó,
 * de un desafío publicado cuyo matching se gestiona, y sólo hacia `expirada`.
 * Un desafío que no se alcanza por ningún camino es el mismo 404 que uno que no
 * existe. `expires_at <= now()` es el reloj de la base, como en la política.
 *
 * Sin evento de bitácora, como la ruta global: no lo decide nadie, lo marca el
 * reloj. Devuelve cuántas quedaron vencidas.
 */
export const caducarVencidasDelDesafio = async (
  tx: Tx,
  ctx: RequestContext,
  challengeId: string,
): Promise<number> =>
  enElMatchingDelDesafio(tx, ctx, challengeId, async (t) => {
    const filas = rows(
      await t.query(
        `UPDATE collaboration_invitation
            SET status = 'expirada'
          WHERE challenge_id = $1 AND status = 'enviada' AND expires_at <= now()
        RETURNING id`,
        [challengeId],
      ),
    );
    return filas.length;
  });

export const listarCandidatos = async (
  tx: Tx,
  ctx: RequestContext,
  challengeId: string,
): Promise<Row[]> =>
  enElMatchingDelDesafio(tx, ctx, challengeId, async (t, lado) => {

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
    //
    // De quién la respondió se trae el LADO (`responded_side`), no la persona:
    // si la invitación figura aceptada, la pantalla tiene que poder decir si la
    // aceptó la organización invitada o si lo anotó la propia (P8, 13-10-2026).
    //
    // Y si es una invitación a SÍ MISMA (I-19, #357): ahí quien invita es la
    // invitada, y es la única que responde desde esta lista —por las demás,
    // responde la otra organización—. Sale de `invited_organization_id`, que
    // sella el motor al invitar; `false` sin invitación.
    //
    // «Sí misma» es la organización que LEE la lista, no la dueña del desafío
    // (#352). Hasta la 0095 eran la misma; desde que la Secretaría Técnica lee
    // los candidatos de un desafío ajeno, comparar con `mc.organization_id` le
    // decía «te invitaste a ti misma» cuando invitaba a la empresa dueña. Para
    // la dueña no cambia nada: su organización es `mc.organization_id`.
    //
    // LA CAPACIDAD QUE QUIEN GESTIONA NO LEE (CONTRA de #351). La capacidad se
    // cruza con la RLS de quien pregunta. Una institucional de la empresa no la
    // lee la Secretaría Técnica (0013), y con un JOIN obligatorio ese candidato
    // DESAPARECÍA de su lista sin aviso: gestionaba sobre una lista incompleta
    // sin saberlo. Por el camino de quien gestiona el JOIN es LEFT: el
    // candidato sale —la base ya se lo deja leer (0095)— sin título, tipo ni
    // organización de la capacidad, y con `capability_visible = false`. La
    // lectura de la capacidad NO se abre: lo que no se lee llega nulo.
    //
    // Por el camino propio NO cambia: la empresa sigue sin ver el candidato de
    // una capacidad que dejó de leer (una compartida que su dueña retiró). Es
    // la misma omisión, anterior a #351; abrirla cambia la pantalla de la
    // empresa, que hoy está en producción, y se decide aparte.
    //
    // LA MARCA DE OFRECIMIENTO PROPIO (#384, I-33, opción B; concilio del
    // 15-10-2026). `offered_by_manager`: la capacidad del candidato es de la
    // MISMA organización que gestiona el matching del desafío —la Secretaría
    // Técnica es también la oferente—. Se calcula aquí, con la MISMA regla
    // territorial de la 0095: el dueño de la capacidad es `operador`, declara
    // la misma región que la dueña del desafío y no ES la dueña (quien
    // gestiona su propio desafío no se marca a sí misma: allá la marca de
    // «invitación a sí misma» es `invitationToOwnOrganization`). Visible y sin
    // bloqueo: la empresa decide con ese dato en pantalla, y nada de esto
    // cambia los 404/409 de siempre.
    return rows(
      await t.query(
        `SELECT mc.*, c.title AS capability_title, c.subject_type, o.legal_name,
                (c.id IS NOT NULL) AS capability_visible,
                i.id AS invitation_id, i.status AS invitation_status,
                i.expires_at AS invitation_expires_at,
                i.responded_side AS invitation_responded_side,
                COALESCE(i.invited_organization_id = $2::uuid, false)
                  AS invitation_to_own_organization,
                EXISTS (
                  SELECT 1
                    FROM organization gestora
                    JOIN organization duena ON duena.id = mc.organization_id
                   WHERE gestora.id = c.organization_id
                     AND gestora.kind = 'operador'
                     AND gestora.id <> duena.id
                     AND public.vt_misma_region_declarada(gestora.region, duena.region)
                ) AS offered_by_manager
           FROM match_candidate mc
           LEFT JOIN capability c   ON c.id = mc.capability_id
           LEFT JOIN organization o ON o.id = c.organization_id
           LEFT JOIN LATERAL (
                  SELECT ci.id, ${ESTADO_PROYECTADO("ci")} AS status, ci.expires_at, ci.responded_side,
                         ci.invited_organization_id
                    FROM collaboration_invitation ci
                   WHERE ci.candidate_id = mc.id
                   ORDER BY ci.sent_at DESC, ci.id DESC
                   LIMIT 1
                ) i ON true
          WHERE mc.challenge_id = $1
            AND (c.id IS NOT NULL OR $3::boolean)
          ORDER BY mc.status, mc.created_at`,
        [challengeId, ctx.organizationId, lado.ajeno],
      ),
    );
  });

// ===========================================================================
// El lado de la organización INVITADA — migración 0089, #343.
// Ver la nota larga de la cabecera: qué operaciones declaran el alcance.
// ===========================================================================

/** Un desafío leído por invitación, con las invitaciones propias que lo abren. */
export interface DesafioComoInvitada {
  desafio: Row;
  /** Las invitaciones VIGENTES de la organización del contexto a ese desafío. */
  invitaciones: Row[];
}

/**
 * ¿Trae el contexto una organización con forma de uuid? Las consultas de abajo
 * la comparan con columnas `uuid`: con un valor vacío PostgreSQL no devuelve
 * cero filas, revienta con 22P02 y sale un 500 (ver `common/uuid.ts`). Sin
 * organización no hay invitada: se responde «nada», no un error.
 */
const conOrganizacion = (ctx: RequestContext): boolean => ES_UUID.test(String(ctx.organizationId ?? ""));

/**
 * Las invitaciones que el inquilino RECIBIÓ a esos desafíos. Se llama con el
 * alcance ya declarado: RLS deja ver sólo las vigentes, y `organization_id <>`
 * aparta las que la propia organización envió.
 */
const invitacionesRecibidas = async (
  t: Tx,
  ctx: RequestContext,
  challengeIds: readonly string[],
): Promise<Map<string, Row[]>> => {
  const porDesafio = new Map<string, Row[]>();
  if (challengeIds.length === 0) return porDesafio;
  const filas = rows(
    await t.query(
      `${INVITACION_RECIBIDA}
        WHERE i.challenge_id = ANY ($1::uuid[])
          AND i.invited_organization_id = $2
          AND i.organization_id <> $2
        ORDER BY i.sent_at DESC, i.id DESC`,
      [challengeIds, ctx.organizationId],
    ),
  );
  for (const f of filas) {
    const clave = String(f.challenge_id);
    porDesafio.set(clave, [...(porDesafio.get(clave) ?? []), f]);
  }
  return porDesafio;
};

/**
 * Leer UN desafío de otra organización al que la del contexto fue invitada.
 *
 * `null` si no hay tal cosa: el id está mal escrito, el desafío no existe, no
 * la invitaron, la invitación ya no está vigente o el desafío dejó de estar
 * publicado. Quien llama responde a los cinco con el mismo 404.
 *
 * Los propios quedan fuera a propósito (`organization_id <>`): ésos se leen por
 * su camino, con su proyección entera.
 */
export const leerDesafioComoInvitada = async (
  tx: Tx,
  ctx: RequestContext,
  challengeId: string,
): Promise<DesafioComoInvitada | null> => {
  if (!ES_UUID.test(challengeId) || !conOrganizacion(ctx)) return null;
  return withInvitationContext(tx, ctx, async (t) => {
    const desafio = rows(
      await t.query(`${DESAFIO_CON_ORGANIZACION} WHERE c.id = $1 AND c.organization_id <> $2`, [
        challengeId,
        ctx.organizationId,
      ]),
    )[0];
    if (!desafio) return null;
    const invitaciones = (await invitacionesRecibidas(t, ctx, [challengeId])).get(challengeId) ?? [];
    return { desafio, invitaciones };
  });
};

/**
 * Los desafíos de otras organizaciones a los que la del contexto tiene una
 * invitación vigente, con tope y paginado como cualquier listado.
 *
 * Es una lista APARTE de `GET /challenges` a secas y no se mezcla con ella: el
 * GUC de alcance lleva un solo valor, y fundir en una página lo propio, lo que
 * se revisa y lo invitado obligaría a paginar sobre tres lecturas.
 */
export const listarDesafiosComoInvitada = async (
  tx: Tx,
  ctx: RequestContext,
  opciones: { limite?: number; desplazamiento?: number } = {},
): Promise<DesafioComoInvitada[]> => {
  if (!conOrganizacion(ctx)) return [];
  return withInvitationContext(tx, ctx, async (t) => {
    const desafios = rows(
      await t.query(
        `${DESAFIO_CON_ORGANIZACION}
          WHERE c.organization_id <> $1
          ORDER BY c.created_at DESC, c.id DESC LIMIT $2 OFFSET $3`,
        [ctx.organizationId, opciones.limite ?? TOPE_DEL_LISTADO, opciones.desplazamiento ?? 0],
      ),
    );
    const invitaciones = await invitacionesRecibidas(
      t,
      ctx,
      desafios.map((d) => String(d.id)),
    );
    return desafios.map((desafio) => ({
      desafio,
      invitaciones: invitaciones.get(String(desafio.id)) ?? [],
    }));
  });
};

/** El total de esa lista, con su mismo alcance. */
export const contarDesafiosComoInvitada = async (tx: Tx, ctx: RequestContext): Promise<number> => {
  if (!conOrganizacion(ctx)) return 0;
  return withInvitationContext(tx, ctx, async (t) =>
    Number(
      rows(
        await t.query(`SELECT count(*)::int AS n FROM challenge WHERE organization_id <> $1`, [
          ctx.organizationId,
        ]),
      )[0]?.n ?? 0,
    ),
  );
};

/**
 * A CUÁNTAS organizaciones les abre hoy cada desafío PROPIO una invitación.
 *
 * Es el dato que le faltaba a la pantalla de la dueña para decir quién lo lee:
 * hasta la 0089 decía «Ecosistema», que es el valor de `challenge.visibility` y
 * no describe a nadie —ninguna política consulta esa columna—.
 *
 * Cuenta lo mismo que la política `challenge_lo_lee_la_organizacion_invitada`
 * deja pasar: invitación vigente (la regla es de la base, `vt_invitacion_vigente`)
 * y desafío publicado. ESTA SEGUNDA CONDICIÓN ES LA DECISIÓN INTERINA B y está
 * en dos sitios, la política y aquí: si el dueño la cambia, se cambian los dos.
 *
 * Corre SIN alcance: son invitaciones de la propia organización. Para un
 * desafío ajeno no devuelve nada, y quien llama no lo informa (ver `comoDesafio`).
 */
export const contarOrganizacionesInvitadas = async (
  tx: Tx,
  ctx: RequestContext,
  challengeIds: readonly string[],
): Promise<Map<string, number>> => {
  const porDesafio = new Map<string, number>();
  const ids = challengeIds.filter((id) => ES_UUID.test(id));
  if (ids.length === 0 || !conOrganizacion(ctx)) return porDesafio;
  return withTenantContext(tx, ctx, async (t) => {
    const filas = rows(
      await t.query(
        `SELECT i.challenge_id, count(DISTINCT i.invited_organization_id)::int AS n
           FROM collaboration_invitation i
           JOIN challenge c ON c.id = i.challenge_id
          WHERE i.challenge_id = ANY ($1::uuid[])
            AND i.organization_id = $2
            AND i.invited_organization_id <> i.organization_id
            AND c.status = 'published'
            AND vt_invitacion_vigente(i.status, i.expires_at)
          GROUP BY i.challenge_id`,
        [ids, ctx.organizationId],
      ),
    );
    for (const f of filas) porDesafio.set(String(f.challenge_id), Number(f.n));
    return porDesafio;
  });
};

/**
 * #352. De estos desafíos AJENOS, cuáles gestiona en su matching la
 * organización del contexto. La respuesta es la de la BASE: se pregunta con el
 * alcance de matching declarado, el mismo que usan las seis operaciones que lo
 * declaran (`enElMatchingDelDesafio`), así que lo que la ficha ofrece y lo que
 * las rutas aceptan salen de la misma política (0095): publicado, organización
 * `operador` y misma región DECLARADA por las dos (D-13.4).
 *
 * Existe para que la pantalla no decida por el tipo de organización ni por el
 * rol (L-205): la Secretaría Técnica LEE por el alcance de admisibilidad
 * desafíos que no gestiona —la 0081 no exige región; la 0095 sí—, y una ficha
 * que ofreciera el matching a todo lo que lee daría 404 al primer clic.
 *
 * Los propios no se cuentan aquí: el lado de la dueña lo decide `comoDesafio`.
 */
export const desafiosCuyoMatchingGestiona = async (
  tx: Tx,
  ctx: RequestContext,
  challengeIds: readonly string[],
): Promise<Set<string>> => {
  const ids = challengeIds.filter((id) => ES_UUID.test(id));
  if (ids.length === 0 || !gestionaElMatching(ctx)) return new Set();
  return withMatchingManagementContext(tx, ctx, async (t) => {
    const filas = rows(
      await t.query(`SELECT id FROM challenge WHERE id = ANY ($1::uuid[]) AND organization_id <> $2`, [
        ids,
        ctx.organizationId,
      ]),
    );
    return new Set(filas.map((f) => String(f.id)));
  });
};

/**
 * Lo que falta hacer con una invitación — VT-CORE-RF-001 y VT-UX-NEXT-001.
 *
 * Un solo pendiente, y es de la INVITADA: responder. Vive aquí y no en la
 * bandeja por lo mismo que los demás: «qué falta» es una pregunta de dominio.
 * Del lado de quien invita no hay pendiente: esperar una respuesta no es algo
 * que esa organización tenga que hacer.
 *
 * Éste sí tiene fecha: el plazo de la invitación (`expires_at`). El `JOIN` con
 * `challenge` pasa por RLS con el alcance declarado, así que una invitación a
 * un desafío que ya se cerró no aparece: no habría nada que abrir ni que
 * responder (decisión interina B).
 *
 * EL DÍA DEL PLAZO ES EL DE CHILE, Y LO CALCULA LA BASE (#343, 13-10-2026).
 * `expires_at` es un INSTANTE; `plazo` es un día. Hasta ese día se convertía
 * aquí con `comoDia`, que lee las partes locales del proceso —está hecha para
 * columnas `date`—. El API de producción corre en UTC: una invitación que
 * vence a las 22:30 de Chile salía en la bandeja con el día SIGUIENTE, mientras
 * la ficha —que entrega el instante— leída en Chile daba el anterior. Medido
 * corriendo la prueba HTTP con TZ=UTC: «expected '2026-10-19' to be
 * '2026-10-18'». En una máquina con el huso de Chile no se veía.
 *
 * Ahora la consulta pide el día en la zona del negocio (`common/fecha.ts`, la
 * misma constante que los convenios) y de la base no sale ningún instante que
 * este proceso pueda convertir con su propio huso. Quien pinte `expiresAt` en
 * la ficha tiene que hacerlo en esa misma zona para decir el mismo día.
 *
 * `desafioId` viaja porque el pendiente es la invitación y la ficha a la que
 * lleva es la del desafío.
 *
 * LA INVITACIÓN A SÍ MISMA TAMBIÉN ES UN PENDIENTE (#371, H6 del CONTRA de
 * #353). Hasta el 15-10-2026 la consulta excluía `i.organization_id = $1`:
 * `organization_id` es la DUEÑA del desafío, y cuando la Secretaría Técnica
 * invita a la empresa por una capacidad de la propia empresa las dos columnas
 * coinciden. La empresa la responde como invitada (I-19, #352), y no la veía
 * en «Mi trabajo». La invitación que la dueña envía a OTRA organización sigue
 * fuera: la filtra `invited_organization_id`. Como la dueña lee su desafío
 * aunque esté cerrado, la consulta exige además `published`, la misma regla
 * con la que responder da 409: no se pide hacer lo que se va a rechazar.
 */
export const pendientes = async (tx: Tx, ctx: RequestContext) => {
  if (!conOrganizacion(ctx)) return [];
  return withInvitationContext(tx, ctx, async (t) => {
    const filas = rows(
      await t.query(
        `SELECT i.id, to_char(${diaEnChileSQL("i.expires_at")}, 'YYYY-MM-DD') AS plazo_dia,
                c.id AS challenge_id, c.title, o.legal_name AS organization_name,
                (i.organization_id = i.invited_organization_id) AS a_si_misma
           FROM collaboration_invitation i
           JOIN challenge c    ON c.id = i.challenge_id
           JOIN organization o ON o.id = c.organization_id
          WHERE i.invited_organization_id = $1
            AND i.status = 'enviada'
            AND i.expires_at > now()
            AND c.status = 'published'
          ORDER BY i.expires_at ASC, i.id ASC`,
        [ctx.organizationId],
      ),
    );
    return filas.map((f) => ({
      tipo: "collaboration_invitation",
      id: String(f.id),
      titulo: String(f.title),
      estado: "enviada",
      siguienteAccion: f.a_si_misma
        ? "Responder la invitación a colaborar, con una capacidad de tu organización, en este desafío " +
          "de tu propia organización: aceptarla o rechazarla antes de que venza el plazo."
        : `Responder la invitación de ${String(f.organization_name)} a colaborar en este desafío: ` +
          "aceptarla o rechazarla antes de que venza el plazo.",
      // `AAAA-MM-DD`, tal como lo dio la base. `expires_at` no es nulo, así que
      // el `null` sólo cubre un doble de prueba que no lo traiga.
      plazo: f.plazo_dia === null || f.plazo_dia === undefined ? null : String(f.plazo_dia),
      // El contrato: `organizacion` es null si es propio. En la autoinvitación
      // la dueña es la misma organización, y «Te invita <ella misma>» además
      // sería falso: la envió la Secretaría Técnica (H1 del CONTRA de #371).
      organizacion: f.a_si_misma ? null : String(f.organization_name),
      desafioId: String(f.challenge_id),
    }));
  });
};
