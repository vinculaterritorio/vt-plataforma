/**
 * Tipos espejo del contrato OpenAPI VS-01 — specs/001-vs01/contracts/openapi.yaml.
 * Fuente de campos: DDL real (db/migrations/0002) vía data/modelo-logico.md. No inventar campos aquí:
 * si no está en el DDL o en el OpenAPI, no existe.
 */

export type NeedStatus = "draft" | "structured" | "converted" | "archived";
export type ChallengeStatus = "draft" | "submitted" | "admissible" | "published" | "closed";
export type Visibility = "private" | "ecosystem" | "public";

export interface Need {
  id: string;
  title: string;
  description: string;
  /** Inmutable desde que existe — la IA nunca lo sobrescribe (VT-AI-01-001). */
  originalText: string | null;
  /**
   * Texto que se muestra. Con comuna (`communeCut`) es SIEMPRE el nombre oficial
   * del catálogo; sin ella, el texto libre de las necesidades anteriores a #296.
   */
  territory: string | null;
  /** CUT de la comuna (5 dígitos, catálogo `comuna`), o null. #296, DDL 0069. */
  communeCut: string | null;
  /** Derivados del catálogo a partir de `communeCut`; null si no hay comuna. */
  communeName: string | null;
  regionCode: string | null;
  regionName: string | null;
  status: NeedStatus;
  visibility: Visibility;
  createdAt: string;
  updatedAt: string;
  /** B-06: versión para validación optimista (precondición esperada en PATCH). */
  version: number;
  /**
   * SÓLO en `GET /needs` y `GET /needs/{id}` (`readOnly` en el OpenAPI; las
   * respuestas de escritura no lo llevan): nombre de la organización dueña. El
   * id de la organización y los datos de quien creó la necesidad no viajan.
   */
  organizationName?: string | null;
  /**
   * SÓLO en `GET /needs` y `GET /needs/{id}`: `true` si la necesidad es de la
   * organización del contexto activo; `false` si es de otra y se lee en sólo
   * lectura (0081, 0083, #327 con la 0092). La interfaz decide con este campo
   * qué ofrecer, no con una lista de roles, y FALLA CERRADO (#329): ausente no
   * es «propia». El OpenAPI lo declaraba; este espejo no.
   */
  ownedByActiveOrganization?: boolean;
}

/**
 * #355 (interina I-29, migración 0112): la ficha MÍNIMA de una necesidad que
 * lee el gobierno regional por su relación de observación, en `GET /needs` y
 * `GET /needs/{id}` (OpenAPI §NeedObservada). Se distingue de `Need` por
 * `observada: true`; lo dice el servidor.
 */
export interface NeedObservada {
  id: string;
  title: string;
  status: "converted";
  /** La región que declara la organización dueña. */
  region: string | null;
  observada: true;
  ownedByActiveOrganization: false;
}

/** #355: la relación de observación de un gobierno regional (OpenAPI §RegionalObservation). */
export interface RegionalObservation {
  regionalObservationId: string;
  organizationId: string;
  /** La región fijada en la relación al otorgarla. */
  region: string;
  grantedAt: string;
  /** `null` mientras está vigente. */
  revokedAt: string | null;
}

/** #355: si la organización observa su región ahora (OpenAPI §RegionalObservationStatus). */
export interface RegionalObservationStatus {
  /** La relación vigente; `null` si no observa. */
  current: RegionalObservation | null;
  /** La región que se fijaría al otorgar; `null` si no declara (otorgar daría 409). */
  declaredRegion: string | null;
}

/**
 * #331 (0116, I-10 e I-34): un proceso que CUENTA el gobierno regional
 * (OpenAPI §RegionalObservedProcess). Sin candidatos, nombres ni textos.
 */
export interface RegionalObservedProcess {
  challengeId: string;
  title: string;
  status: "published" | "closed";
  /** La región que declara la empresa dueña (la observada). */
  region: string | null;
  /** Cuándo se envió a matching (se publicó). */
  publishedAt: string | null;
  closedAt: string | null;
  /** Recuentos por estado con small-N: `null` = suprimido (existe y no se dice cuánto), nunca 0 por vacío. */
  invitations: {
    enviada: number | null;
    aceptada: number | null;
    rechazada: number | null;
    expirada: number | null;
    total: number | null;
  };
}

/** #332 pieza C (0117): las métricas de la vista territorial (6.5). */
export type TerritorialMetricId = "M-03" | "M-04" | "M-05";

/**
 * #332 pieza C (0117, I-11 y propuesta I-35): una celda del agregado del
 * territorio (OpenAPI §TerritorialIndicatorCell). `valor`, `nOrganizaciones` y
 * `nCasos` son `null` cuando la celda está suprimida —bajo k de organizaciones
 * o de casos, por complemento, o sin ningún caso—: nunca 0 por vacío.
 */
export interface TerritorialIndicatorCell {
  metrica: TerritorialMetricId;
  /** Código CUT de la región del catálogo; `null` = «Sin ubicar» (sin comuna). */
  regionCodigo: string | null;
  /** Nombre corto de la región del catálogo, o «Sin ubicar». */
  region: string;
  /** Mes calendario en UTC, `YYYY-MM`. */
  mes: string;
  /** M-03 y M-04: recuento; M-05: porcentaje con un decimal. `null` = suprimida. */
  valor: number | null;
  nOrganizaciones: number | null;
  nCasos: number | null;
  suprimida: boolean;
}

/** #332 pieza C: `GET /regional-observation/indicators`. Vista interna sin blankear por k. */
export interface TerritorialIndicators {
  kind: "territorial";
  /** `false` en vistas internas (decisión 17-12-2026); legado podía ser `true`. */
  propuesta: boolean;
  aviso: string;
  /** De quién es la vista: el gobierno regional (con la región que observa) o la plataforma. */
  ambito: { tipo: "observacion"; region: string } | { tipo: "plataforma"; region: null };
  /** En vista interna es 0 (no blankea). En vistas públicas/comparativas sigue siendo ≥ 5. */
  umbralSmallN: number;
  ventana: { tipo: "meses"; desde: string; hasta: string; meses: number };
  metricas: { id: TerritorialMetricId; nombre: string; unidad: "necesidades" | "desafios" | "porcentaje"; definicion: string }[];
  celdas: TerritorialIndicatorCell[];
}

export interface NeedDraftInput {
  title?: string;
  description?: string;
  territory?: string | null;
  /**
   * CUT de la comuna (#296). Si viene, MANDA sobre `territory`: el servidor
   * guarda el código y deriva el nombre del catálogo. `null` quita la comuna;
   * ausente no la toca.
   */
  communeCut?: string | null;
  /** B-06: precondición optimista (opcional en VS-01). */
  expectedVersion?: number;
  /** #005 canal territorial: sector del problema (catálogo `need_sector`, 0121). */
  sectorCode?: string;
  /** #005: correo de contacto de la organización. PII mínima, jamás en logs. */
  contactEmail?: string;
  /** #005: estimación de personas afectadas. Ausente = null, nunca 0 (FR-012). */
  estimatedBeneficiaries?: number;
  /** #005: el DESEO de visibilidad del gestor. Nunca gobierna: la visibilidad
   * efectiva la fija quien valida (FR-003, Q2=A). */
  desiredVisibility?: string;
  /** #005, FR-016: personas, familias, organizaciones o territorio. Obligatorio
   *  en el alta del canal; el alta de plataforma lo ignora. */
  beneficiaryKind?: string;
  /** #005, FR-016: baja, media o alta. Obligatorio en el alta del canal. */
  urgency?: string;
  /** #005, FR-020: la declaración del formulario. El alta del canal exige
   *  `true`; sin ella responde 400 y no crea el borrador. */
  consent?: boolean;
}

/**
 * Por qué lee un desafío la organización activa — 0089, #343.
 *   owner                 es suyo;
 *   admissibility_review  se lo enviaron a revisar (0081): lee y decide;
 *   invitation            la invitaron a colaborar (0089): lee y responde.
 */
export type ChallengeAccess = "owner" | "admissibility_review" | "invitation";

/**
 * Quién puede LEER un desafío en este momento, calculado de lo que la base deja
 * pasar. Es lo que la pantalla tiene que decir en vez de `visibility`, que es el
 * valor guardado y ninguna política consulta (#343).
 */
export interface ChallengeVisibleTo {
  /** Su organización lo lee siempre. */
  owner: true;
  /** Lo lee además quien revisa su admisibilidad: tiene un envío vigente (0082). */
  admissibilityReviewer: boolean;
  /**
   * A cuántas organizaciones les abre el desafío una invitación vigente mientras
   * está publicado. `null` cuando quien lee no es la dueña: «no se informa», no
   * «ninguna».
   */
  invitedOrganizations: number | null;
}

/** Estados en que la invitada sigue leyendo su invitación (DECISIÓN INTERINA, I-10). */
export type ReceivedInvitationStatus = "enviada" | "aceptada";

/**
 * Lo que la organización INVITADA lee de su invitación (0089). Sin el candidato
 * ni quién la envió: el candidato es de la organización que busca.
 */
export interface ReceivedInvitation {
  /** Con él se responde: POST /collaboration-invitations/{id}/actions/respond. */
  id: string;
  status: ReceivedInvitationStatus;
  message: string | null;
  sentAt: string;
  /** Hasta cuándo se puede responder. */
  expiresAt: string;
  respondedAt: string | null;
  responseNote: string | null;
  /**
   * De qué LADO vino la respuesta (0089, #343; concilio del 13-10-2026, P8):
   * `invited`, la respondió la propia organización invitada; `inviter`, la dejó
   * anotada la organización que invita. `null` mientras está pendiente. Es un
   * código de parte, no una persona. Opcional como en el OpenAPI
   * (`ReceivedInvitation.required` no lo lista): un API anterior no lo manda.
   */
  respondedBy?: "invited" | "inviter" | null;
  /** La capacidad PROPIA por la que la invitan. */
  capabilityId: string;
  capabilityTitle: string | null;
}

/** Qué hace con el matching la organización activa (#352). Ver `Challenge.matchingAccess`. */
export type ChallengeMatchingAccess = "manage" | "shortlist";

/** Cómo se cerró un desafío (#350, E1). Ver `Challenge.closedAs`. */
export type ChallengeClosedAs = "withdrawn_from_review" | "inadmissible" | "closed";

export interface Challenge {
  id: string;
  needId: string | null;
  title: string;
  objective: string | null;
  scope: string | null;
  status: ChallengeStatus;
  /** El valor guardado. NO dice quién lo lee: para eso está `visibleTo`. */
  visibility: Visibility;
  createdAt: string;
  updatedAt: string;
  /** B-06: versión para validación optimista (precondición esperada en PATCH). */
  version: number;
  /*
   * 0089 (#343). `access` y `visibleTo` van en todas las respuestas de
   * /challenges. Son opcionales aquí porque POST /needs/{id}/actions/convert
   * arma su Challenge aparte y no los trae: ahí el desafío acaba de nacer en
   * borrador y sólo lo lee su organización.
   */
  access?: ChallengeAccess;
  visibleTo?: ChallengeVisibleTo;
  /**
   * #352. Qué hace con el matching la organización activa: `manage` lo
   * gestiona (la Secretaría Técnica de la región, por la 0095), `shortlist` lo
   * sigue (la dueña: lista corta e invitaciones), `null` no lo lee. Lo calcula
   * el servidor; la pantalla decide con esto qué ofrece. Opcional por lo mismo
   * que `access`. Desde #353 (0100) las rutas dicen lo mismo: con `shortlist`
   * cada ruta de gestión (`match.manage`) responde 403 y
   * `GET /challenges/{id}/candidates` trae sólo los candidatos `en_shortlist`;
   * `manage` exige además el rol `gestor_regional` en una organización
   * `operador` (TIPO_QUE_GESTIONA_EL_MATCHING).
   */
  matchingAccess?: ChallengeMatchingAccess | null;
  /**
   * #350. Quien mira puede decidir la admisibilidad en
   * `POST /challenges/{id}/actions/review`: el desafío está `submitted`, lo lee
   * como dueña o por el alcance de revisión, su rol revisa y NO lo presentó
   * (ni creó el desafío ni registró su necesidad de origen). Lo calcula el servidor; la pantalla decide con esto si ofrece los
   * controles, no con una lista de roles. Opcional por lo mismo que `access`.
   */
  puedeDecidirAdmisibilidad?: boolean;
  /**
   * Qué pasó y qué hacer cuando hay una decisión pendiente y quien mira no
   * puede tomarla: el mismo texto del 403. `null` si puede, y también si no
   * hay nada que decidir (no está `submitted`, o se lee por invitación).
   */
  motivoNoPuedeDecidirAdmisibilidad?: string | null;
  /**
   * #350, E1. CÓMO se cerró, calculado en el servidor del evento de cierre:
   * `withdrawn_from_review` (su organización lo cerró estando en revisión: lo
   * retiró), `inadmissible` (lo declaró quien revisa) o `closed` (cualquier
   * otro cierre). `null` si no está cerrado, y `null` también —«no se
   * informa»— para quien no lee el historial de la dueña. La pantalla sólo dice
   * «inadmisible» con `inadmissible`.
   */
  closedAs?: ChallengeClosedAs | null;
  /**
   * Presente SÓLO cuando `access` es `invitation`. Con `owner` y
   * `admissibility_review` el campo no viaja: no llega como lista vacía.
   */
  receivedInvitations?: ReceivedInvitation[];
}

export interface ChallengeDraftInput {
  title?: string;
  objective?: string;
  scope?: string;
  /** B-06: precondición optimista (opcional en VS-01). */
  expectedVersion?: number;
}

/**
 * El acto de validar un borrador del canal — #005, US2 (FR-007, Q2=A;
 * specs/005-canal-territorial/contracts/validacion.md).
 *
 * Quien lo envía es la organización con mandato vigente en `canal_validador`
 * (0122); para cualquier otra el endpoint responde el mismo 404 que si la
 * necesidad no existiera (FR-010).
 */
export interface NeedValidacionInput {
  /**
   * `admitir` (draft → structured; fija la visibilidad), `pedir_antecedentes`
   * (sin transición; constancia en la bitácora y el borrador sigue draft) o
   * `archivar` (draft → archived).
   */
  accion?: string;
  /**
   * Sólo con `admitir`. `ecosystem` por defecto; `public` (o `private`) sólo
   * si se fija explícitamente. El `desiredVisibility` del gestor queda como
   * nota y jamás gobierna (FR-003). Ignorada en las demás acciones.
   */
  visibility?: string;
  /**
   * Texto libre opcional para quien valida. Jamás a logs ni a
   * `audit_event.detail` si contiene datos personales (data/privacidad.md
   * §2.2): este corte no lo persiste; la constancia del acto es el evento.
   */
  nota?: string;
}

/**
 * La ficha MÍNIMA de la cola de validación del canal — #005, US2 (T013,
 * FR-007; specs/005-canal-territorial/contracts/validacion.md). Espejo exacto
 * de `comoBorradorDeLaCola` en `apps/api/src/controllers/canal-territorial.controller.ts`:
 * título, sector, comuna, fecha y el `desiredVisibility` del gestor como NOTA —
 * el deseo nunca gobierna (FR-003). El `contactEmail` NO viaja aquí jamás: es
 * PII mínima (FR-001) y sólo sale en la ficha individual de quien valida.
 */
export interface BorradorEnColaDelCanal {
  id: string;
  title: string;
  /** Código del catálogo `need_sector`; `null` si la fila no lo trae. */
  sectorCode: string | null;
  /** CUT de la comuna; `null` si la fila no la trae. */
  communeCut: string | null;
  /** Nombre oficial del catálogo; `null` sin comuna. */
  communeName: string | null;
  createdAt: string;
  /**
   * El DESEO del gestor (FR-003): nota, no visibilidad vigente. `null` cuando
   * el gestor no marcó nada.
   */
  desiredVisibility: Visibility | null;
}

/** La cola de quien valida: `GET /canal-territorial/borradores` (200). */
export interface ColaDeValidacionDelCanal {
  items: BorradorEnColaDelCanal[];
  total: number;
}

/**
 * La ficha individual de quien valida — #005, US2 (T013/T014). Espejo exacto de
 * `comoBorradorDelCanal`: la de la cola más el texto, el estado, la visibilidad
 * VIGENTE (la que quien valida fijó al admitir), de quién es y el contacto.
 * Ésta es la ÚNICA respuesta del API donde el `contactEmail` de una necesidad
 * del canal sale a otra organización, y sólo para la que tiene el mandato
 * (0122, FR-010).
 */
export interface BorradorDelCanal extends BorradorEnColaDelCanal {
  description: string;
  status: NeedStatus;
  /** La visibilidad VIGENTE, decidida al admitir; el deseo viaja en `desiredVisibility`. */
  visibility: Visibility;
  organizationName: string | null;
  /** Sólo en esta ficha, nunca en listados ni agregados (FR-001, SC-005). */
  contactEmail: string | null;
}

/* ─────────────────────────────── #005, US3 (T020–T023): la carga por archivo.
 * Espejo de `apps/api/src/modules/canal/carga.service.ts` y de las rutas
 * `POST /canal-territorial/imports` y `GET /canal-territorial/imports/:id`
 * (specs/005-canal-territorial/contracts/carga.md). El `csv` viaja como texto
 * en el cuerpo: el JSON de esta plataforma admite 100 KB y el tope de filas
 * (`FILAS_MAXIMAS` de la ingesta) cabe de sobra.
 */

/** El veredicto de UNA fila (regla a regla del contrato, carga.md). */
export type ResultadoDeLaCarga = "creada" | "rechazada" | "candidata";

/** El resumen que responde el POST: el informe que cuadra (SC-004). */
export interface ResumenDeLaCargaDelCanal {
  importId: string;
  /** Ensayo por defecto; `?aplicar=1` escribe los borradores. */
  ensayo: boolean;
  filas: number;
  creadas: number;
  rechazadas: number;
  candidatas: number;
}

/** Una fila del informe persistente: lo que el GET devuelve fila a fila. */
export interface ItemDelInformeDeLaCarga {
  nroFila: number;
  resultado: ResultadoDeLaCarga;
  /** Por qué se rechazó, o de qué fila del mismo archivo es repetida
   *  («Misma comuna y sector que la fila N de este archivo.», en los dos
   *  modos, #470); `null` en las creadas y en las candidatas de un borrador
   *  que ya existía. */
  motivo: string | null;
  /** El borrador creado; `null` en ensayo (no se escribe) y en rechazadas. */
  needId: string | null;
  /** El borrador con el que chocó (misma comuna + mismo sector, Q3=A): el que
   *  ya existía, o el que creó la fila anterior del mismo archivo. En ensayo
   *  esa fila no escribe, así que la repetida del archivo trae `null` y el
   *  motivo nombra la fila (#470). */
  candidataDe: string | null;
  /** Sólo las candidatas de un lote APLICADO: 'pendiente' hasta que alguien
   *  la resuelve (T024). `null` en creadas, rechazadas y en las candidatas de
   *  un ensayo, que no se resuelven (#470). */
  resolucion: "pendiente" | "fusionada" | "descartada" | null;
}

/** El reporte persistente del lote: `GET /canal-territorial/imports/:id`. */
export interface InformeDeLaCargaDelCanal extends ResumenDeLaCargaDelCanal {
  items: ItemDelInformeDeLaCarga[];
}

/* ─────────────────────────────── #005, US3 (T024–T026): candidatas a fusionar.
 * Espejo de `listarCandidatasDelCanal` / `resolverCandidataDelCanal` y de
 * `GET|POST /canal-territorial/candidatas` (contracts/candidatas.md).
 */

/** El borrador existente con el que chocó la fila. */
export interface BorradorDeLaCandidataDelCanal {
  id: string;
  title: string;
  sectorCode: string | null;
  communeCut: string | null;
  communeName: string | null;
  createdAt: string;
}

/** Una fila del archivo que espera decisión humana. El `id` es el de la fila. */
export interface CandidataDelCanal {
  id: string;
  nroFila: number;
  columnas: Record<string, unknown>;
  candidataDe: BorradorDeLaCandidataDelCanal | null;
  lote: { importId: string; createdAt: string; ensayo: boolean };
}

export interface ListaDeCandidatasDelCanal {
  items: CandidataDelCanal[];
  total: number;
}

export type ResolucionDeLaCandidata = "fusionar" | "descartar";

/** Códigos estables del envelope de error (B3 §30-31). */
export const ErrorCodes = {
  AUTH_REQUIRED: "VT_AUTH_REQUIRED",
  AUTH_FORBIDDEN: "VT_AUTH_FORBIDDEN",
  TENANT_ACCESS_DENIED: "VT_TENANT_ACCESS_DENIED",
  CONTEXT_INVALID: "VT_CONTEXT_INVALID",
  NEED_ALREADY_CONVERTED: "VT_NEED_ALREADY_CONVERTED",
  VALIDATION_FAILED: "VT_VALIDATION_FAILED",
  CONFLICT: "VT_CONFLICT",
  AI_PROVIDER_UNAVAILABLE: "VT_AI_PROVIDER_UNAVAILABLE",
  NOT_FOUND: "VT_NOT_FOUND",
} as const;
export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes];

/**
 * Error de dominio: viaja al envelope sin stack ni SQL (B3 §32).
 *
 * `details` va al `error.details` del envelope (el contrato ya lo declara como
 * lista de objetos). Sólo códigos y nombres de campo —`{ field: "territory" }`—,
 * nunca el valor rechazado: devolverlo sería darle al ataque un sitio donde
 * pintarse. Lo usa la pantalla para marcar el campo culpable (#219).
 */
export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details: ReadonlyArray<Record<string, string>> = [],
  ) {
    super(message);
    this.name = "DomainError";
  }
}
