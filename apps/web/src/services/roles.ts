/**
 * Etiquetas UI de roles de membresía — data/roles.md §1 y §4.3
 * El valor persistido/enviado es SIEMPRE el id snake_case del catálogo;
 * este mapa es solo presentación. Único mapa permitido (T-02).
 *
 * EL MAPA SUBIÓ A `@vt/contracts` y aquí se reexporta, así que ningún consumidor
 * de este archivo cambia. Se movió porque la prueba de la portada pública lo
 * necesita —comprueba que la cara pública no invente ni renombre roles, y ya
 * pasó dos veces— y la portada se separa a su propia aplicación: un catálogo
 * copiado es un catálogo que se desincroniza.
 *
 * Las reglas de permiso de más abajo NO se movieron, a propósito: responden a
 * los guards del API, la portada no las necesita, y llevarlas a un paquete que
 * consume código público sería mudar de sitio decisiones de autorización.
 */
export { ROLE_LABELS } from '@vt/contracts';
import { organizationKindLabel } from './labels';
import {
  ROLE_LABELS,
  TIPO_QUE_REGISTRA_NECESIDADES,
  TIPO_QUE_REGISTRA_CAPACIDADES,
  esTipoDeOrganizacion,
  rolesValidosParaTipo,
} from '@vt/contracts';

/**
 * Etiqueta UI del rol. Si el id no está en el catálogo,
 * devuelve el id crudo (no se inventa una etiqueta).
 */
export function getRoleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role;
}

/**
 * El rol junto al tipo de su organización: «Gestor regional · Operador»,
 * «Gestor regional · Organización territorial» (#469).
 *
 * El rol solo no distingue a quien registra brechas por el canal (gestor de una
 * organización territorial) de la Secretaría Técnica (gestor de un operador):
 * los dos son `gestor_regional`, y el catálogo sigue en tres roles a propósito.
 * Lo que los separa es el tipo, y la pantalla lo dice. Sin tipo —un API
 * anterior a #333— queda el rol solo, que es lo que había.
 */
export function getRoleWithKindLabel(role: string, organizationKind?: string | null): string {
  const rol = getRoleLabel(role);
  return organizationKind ? `${rol} · ${organizationKindLabel(organizationKind)}` : rol;
}

/**
 * Act-as de plataforma (sin membership.role). No eleva una membresía real:
 * si hay rol de catálogo, manda ese rol (C1 Brief L35).
 */
export function isPlatformActing(
  platformAdmin?: boolean,
  role?: string,
): boolean {
  return Boolean(platformAdmin) && !role;
}

/**
 * Policy `need.create`: quién registra una necesidad.
 *
 * C1 Brief L35: la industria registra. Act-as no finge representante (CB-H1).
 *
 * ──────────────────────────────── ROL **Y** TIPO DE ORGANIZACIÓN (#333, I-4)
 *
 * Hasta el 07-10-2026 esto miraba sólo el rol. El dueño lo vio en producción:
 * «Registrar necesidad» dentro de una universidad, porque había una membresía
 * de representante empresarial en una organización que no es una empresa. El
 * servidor decide ahora con las dos cosas atadas (`policy.guard.ts`,
 * `NEED_CREATE_ORGANIZATION_KIND`, y el disparador de la migración 0085), y
 * esta función dice lo mismo: el rol es representante empresarial Y la
 * organización del contexto es una empresa.
 *
 * `organizationKind` es el que manda el servidor en el contexto activo
 * (`session.activeContext.organizationKind`). SI NO VIENE —un API anterior a
 * #333, o un contexto a medio cargar— LA RESPUESTA ES NO: no saber de qué tipo
 * es la organización no autoriza a ofrecer el alta. Es lo más protector, y el
 * coste de equivocarse hacia ese lado es un botón que falta hasta que el API
 * se despliega; hacia el otro, la pantalla que promete lo que el servidor niega.
 *
 * El segundo parámetro es obligatorio en la firma a propósito: quien llame
 * tiene que decidir qué tipo pasa, y si no lo tiene, pasar `undefined` a la vista.
 */
export function canRegisterNeed(
  role: string | undefined,
  organizationKind: string | undefined | null,
): boolean {
  return role === 'representante_empresarial' && organizationKind === TIPO_QUE_REGISTRA_NECESIDADES;
}

/**
 * El formulario del canal territorial (#005, US1): quién puede usar
 * `/canal-territorial/nueva`.
 *
 * Mismo criterio que `canRegisterNeed` (#333): rol Y tipo de la organización,
 * los dos atados. El servidor decide `need.create` con
 * `NEED_CREATE_ORGANIZATION_KIND = 'empresa' | 'territorial'` y
 * `NEED_CREATE_ROLES` (que desde T007 incluye `gestor_regional`); esta función
 * dice lo mismo para EL CANAL: la organización del contexto es territorial y
 * el rol es el de su tipo. Y el tipo que no venga del servidor es NO, igual
 * que arriba: no saber no autoriza a ofrecer lo que el servidor puede negar.
 */
export function canUseCanalTerritorial(
  role: string | undefined,
  organizationKind: string | undefined | null,
): boolean {
  return role === 'gestor_regional' && organizationKind === 'territorial';
}

/**
 * Policy capability.create y capability.update (#330, decisión interina I-4).
 *
 * Crea y edita capacidades quien tiene `gestor_institucional` Y cuya
 * organización del contexto es `universidad`.
 *
 * Si el servidor no mandó el tipo de la organización (`organizationKind`),
 * LA RESPUESTA ES NO: no saber de qué tipo es la organización no autoriza
 * a ofrecer la gestión (mismo criterio que `canRegisterNeed`, #333).
 */
export function canManageCapabilities(
  role: string | undefined,
  organizationKind: string | undefined | null,
): boolean {
  return role === 'gestor_institucional' && organizationKind === TIPO_QUE_REGISTRA_CAPACIDADES;
}


/**
 * Los roles que se pueden DAR en una organización de ese tipo, con su etiqueta,
 * listos para un selector (#333, I-4): en una empresa, representante
 * empresarial; en una universidad, gestor institucional; en una secretaría
 * técnica o un organismo del Estado, gestor regional.
 *
 * Hoy es uno por tipo. Se devuelve una lista y no un valor para que la pantalla
 * siga pintando un selector —con una sola opción— y no haya que rehacerla si
 * la regla cambia.
 *
 * Sin tipo conocido la lista viene VACÍA: el selector no ofrece nada y la
 * pantalla lo dice (`sinRolesQueDar`). Ofrecer los tres «por si acaso» sería
 * volver al defecto: el servidor rechazaría dos.
 */
export function rolesQueSePuedenDar(
  organizationKind: string | undefined | null,
): { value: string; label: string }[] {
  return rolesValidosParaTipo(organizationKind).map((rol) => ({
    value: rol,
    label: getRoleLabel(rol),
  }));
}

/**
 * La bandeja de procesos de la región (#331) — quién la VE en navegación.
 *
 * La lee el gobierno regional: organismo del Estado (`organizationKind`
 * `'estado'`) con el rol de su tipo (`gestor_regional`, I-3/I-4). La
 * Secretaría Técnica (`operador`) gestiona el matching pero NO entra en esta
 * fila (I-2, decisión del dueño del 13-10), y CORFO/SERCOTEC son `estado` que
 * publica financiación y no observa: por eso el rol solo no basta, va atado al
 * tipo igual que `canRegisterNeed` (#333).
 *
 * Mismo criterio que las demás reglas de este archivo: sin tipo conocido la
 * respuesta es NO, y es «cortesía, no control» — la relación de observación
 * vigente la exige el SERVIDOR (vive en la base); una organización `estado`
 * sin relación verá la entrada, pedirá y recibirá 403 con la frase del API,
 * que la pantalla enseña tal cual.
 */
export function puedeVerProcesosDeLaRegion(
  role: string | undefined,
  organizationKind: string | undefined | null,
): boolean {
  return role === 'gestor_regional' && organizationKind === 'estado';
}

/**
 * Las cifras del territorio (#332 pieza D, I-11/I-35) — quién VE la entrada.
 *
 * El servidor (`regional.analytics.view`) las da al gobierno regional
 * —organismo del Estado con `gestor_regional` Y relación de observación
 * vigente— y a quien administra la plataforma, por su camino y aunque tenga
 * una organización activa (6.7). La relación vive en la base y la sesión no la
 * expone: el menú sólo puede atar rol y tipo, igual que
 * `puedeVerProcesosDeLaRegion`. Es cortesía, no control: CORFO o SERCOTEC
 * (`estado` sin relación) verán la entrada, pedirán y recibirán el 403 con la
 * frase del API. Empresa, universidad y Secretaría Técnica no la ven.
 */
export function puedeVerCifrasDelTerritorio(
  role: string | undefined,
  organizationKind: string | undefined | null,
  platformAdmin: boolean,
): boolean {
  return platformAdmin || puedeVerProcesosDeLaRegion(role, organizationKind);
}

/**
 * ¿Se SABE de qué tipo es la organización? — «tipo ausente» no es «tipo distinto».
 *
 * `canRegisterNeed` y `rolesQueSePuedenDar` responden «no» en los dos casos, y
 * está bien: sin saberlo no se ofrece. Pero lo que la pantalla DICE no puede ser
 * lo mismo. Con un API anterior a #333 —que no manda `organizationKind`— la
 * primera versión le decía a una empresa «Agrícola Las Vegas no lo es», y
 * rotulaba todas las membresías «no corresponde a este tipo de organización»
 * (hallazgo de QA del 07-10-2026). Eran afirmaciones falsas sobre algo que la
 * pantalla no había podido comprobar.
 *
 * Con esto las pantallas eligen: si el tipo se conoce, dicen lo que es; si no,
 * dicen `TIPO_SIN_COMPROBAR` y nada más.
 */
export function seConoceElTipo(organizationKind: string | undefined | null): boolean {
  return esTipoDeOrganizacion(organizationKind);
}

/** Lo único que se afirma cuando el servidor no dijo de qué tipo es la organización. */
export const TIPO_SIN_COMPROBAR =
  'No se pudo comprobar el tipo de organización. Recarga la página.';

/** Lo que se le dice a quien administra cuando, por eso mismo, no hay rol que ofrecer. */
export const SIN_ROLES_QUE_DAR = `${TIPO_SIN_COMPROBAR} Hasta entonces no se puede elegir un rol.`;

/**
 * Quién puede pedir asistencia y aplicar sugerencias sobre una necesidad.
 *
 * Es la policy `need.update` del servidor (`NEED_UPDATE_ROLES` en
 * `policy.guard.ts`): representante empresarial y gestor institucional. Hasta
 * el 01-10-2026 aquí sólo estaba el gestor, así que quien ESCRIBE la necesidad
 * —el representante— no veía el asistente aunque el API se lo aceptaba: la
 * interfaz era más estricta que el servidor y dejaba sin ayuda justo a quien
 * redacta. Act-as de plataforma (sin rol de catálogo) sigue sin fingir ninguno.
 */
export const ROLES_QUE_ESTRUCTURAN_NECESIDADES = [
  'representante_empresarial',
  'gestor_institucional',
] as const;

export function canStructureNeed(role: string | undefined): boolean {
  return (ROLES_QUE_ESTRUCTURAN_NECESIDADES as readonly string[]).includes(role ?? '');
}

export function canEditNeedDraft(role: string | undefined): boolean {
  // Editar el borrador es `need.update`, que el servidor decide SÓLO por rol
  // (representante empresarial o gestor institucional, en su organización): una
  // necesidad anterior a #333 que es de una universidad se sigue pudiendo
  // editar. Por eso aquí no entra el tipo de organización, que sólo gobierna
  // el alta. Antes esto era `canRegisterNeed(role) || canStructureNeed(role)`;
  // los dos conjuntos de rol son el mismo, así que el resultado no cambia.
  return canStructureNeed(role);
}

/**
 * Policy `need.convert`: quién convierte una necesidad en desafío. En
 * `policy.guard.ts` comparte conjunto con `need.update` (`NEED_UPDATE_ROLES`:
 * representante empresarial y gestor institucional), y por eso hoy devuelve lo
 * mismo que `canEditNeedDraft`.
 *
 * Es una función aparte y no un alias en el sitio que la usa porque responde a
 * OTRA policy del servidor: si mañana convertir y editar se separan en el
 * guard, se cambia aquí y la pantalla de desafíos no vuelve a ofrecer un
 * camino que el API rechaza (#224).
 */
export const ROLES_QUE_CONVIERTEN_NECESIDADES = [
  'representante_empresarial',
  'gestor_institucional',
] as const;

export function canConvertNeed(role: string | undefined): boolean {
  return (ROLES_QUE_CONVIERTEN_NECESIDADES as readonly string[]).includes(role ?? '');
}

/**
 * Policy unit.manage — VT-M01-RF-002. Misma regla que administrar membresías, y
 * por el mismo motivo: la estructura interna de una institución la ordena quien
 * la gestiona. Es cortesía de interfaz; el control está en el guard del API.
 */
/**
 * Policy `challenge.review`: quién declara admisible un desafío.
 *
 * ──────────────────────── NO ES `canEditNeedDraft`, Y CONFUNDIRLAS COSTABA CARO
 *
 * Medido el 09-09-2026 comparando cada policy del guard con su regla de
 * interfaz. `ChallengeLifecycle` enseñaba los tres botones de revisión
 * —admisible, pedir antecedentes, inadmisible— con `canEditNeedDraft`, que es
 * `[representante_empresarial, gestor_institucional]`. El endpoint
 * `POST /challenges/:id/actions/review` pide `challenge.review`, que en
 * `policy.guard.ts` es `[gestor_regional, gestor_institucional]`.
 *
 * Los conjuntos se cruzan en uno solo, así que fallaba por los DOS lados:
 *
 *   · al REPRESENTANTE EMPRESARIAL le ofrecía botones que el servidor rechaza
 *     con «La revisión de admisibilidad corresponde a quien gestiona, no a
 *     quien registra el desafío»;
 *   · y al GESTOR REGIONAL —de quien ES el trabajo— se los escondía, y encima
 *     le decía «hacerlo avanzar corresponde a quien registra o estructura».
 *     La interfaz le negaba al revisor que revisar fuera suyo.
 *
 * El resto del ciclo (`submit`, `send-to-matching`, `close`) sí pide
 * `challenge.create`, y para eso `canEditNeedDraft` es la regla correcta. Por
 * eso son dos funciones y no una: son dos permisos distintos del servidor.
 */
export const ROLES_QUE_REVISAN_ADMISIBILIDAD = [
  'gestor_regional',
  'gestor_institucional',
] as const;

export function canReviewChallenge(role: string | undefined): boolean {
  // Decide el rol, y SOLO el rol: `policy.guard.ts:364` exige que `ctx.role`
  // esté en CHALLENGE_REVIEW_ROLES y no mira `platformAdmin` para nada. Por eso
  // esta función ya no recibe ese parámetro: uno que se ignora es una trampa.
  return (ROLES_QUE_REVISAN_ADMISIBILIDAD as readonly string[]).includes(role ?? '');
}

export const ROLES_QUE_ADMINISTRAN_UNIDADES = [
  "gestor_institucional",
  "gestor_regional",
] as const;

export function canManageUnits(role: string | undefined): boolean {
  return (ROLES_QUE_ADMINISTRAN_UNIDADES as readonly string[]).includes(role ?? '');
}

/**
 * ROLES_QUE_ADMINISTRAN_MEMBRESIAS — vacía por la decisión del dueño del
 * 07-10-2026 (L-196): «nadie puede administrar o auto administrar su
 * organización; ese rol y acción sólo queda disponible para la administración».
 *
 * Mismo conjunto que `MEMBERSHIP_ADMIN_ROLES` en el guard del API (`bde307f`).
 */
export const ROLES_QUE_ADMINISTRAN_MEMBRESIAS: readonly string[] = [];

/**
 * Roles autorizados para VER quiénes integran su organización (`membership.view`),
 * sin poder mutar membresías (L-196).
 */
export const ROLES_QUE_VEN_MEMBRESIAS = [
  "gestor_institucional",
  "gestor_regional",
] as const;

/**
 * Policy membership.manage (G-R-2) — solo administración de plataforma (L-196).
 */
export function canManageMemberships(
  role?: string,
  platformAdmin?: boolean,
): boolean {
  // La plataforma administra una organización sólo si tiene una membresía en
  // ella y la tiene de contexto (decisión del dueño del 08-10, opción A): sin
  // rol en el contexto el API responde 403 VT_CONTEXT_INVALID, y ofrecer la
  // pantalla sería prometer lo que el servidor niega.
  return Boolean(platformAdmin) && Boolean(role);
}

/**
 * Policy membership.view — roles de organización gestores o administración de plataforma.
 */
export function canViewMemberships(
  role: string | undefined,
  platformAdmin?: boolean,
): boolean {
  return Boolean(platformAdmin) || (ROLES_QUE_VEN_MEMBRESIAS as readonly string[]).includes(role ?? '');
}

/**
 * Los que pueden LLEVARSE el catálogo entero. Mismo conjunto que `EXPORT_ROLES`
 * en el guard del API: si se separan, la interfaz vuelve a prometer lo que el
 * servidor niega.
 */
export const ROLES_QUE_EXPORTAN = ['gestor_institucional', 'gestor_regional'] as const;

/**
 * ¿Puede descargarse el catálogo completo? VT-INT-EXP-001 (P0) exige «distinguir
 * permiso de visualización de permiso de exportación masiva», y esa distinción
 * existía SÓLO en el servidor: la exportación no tenía botón en ninguna pantalla
 * --medido el 19-09-2026: cero archivos del front mencionaban `exports`-- así que
 * un requisito P0 con su política, su bitácora y su tope de filas era alcanzable
 * únicamente con `curl`.
 *
 * A quien NO puede no se le enseña el enlace, y no es por esconder: ver una ficha
 * deja a la persona dentro del sistema, bajar el catálogo saca una copia que ya
 * vive fuera. No hay salida que explicarle a quien no tiene ese permiso, así que
 * un botón apagado sería ruido con forma de promesa.
 */
export function canExportCatalogue(role: string | undefined): boolean {
  return (ROLES_QUE_EXPORTAN as readonly string[]).includes(role ?? '');
}

export function canSeeMembershipsNav(
  role: string | undefined,
  platformAdmin: boolean,
): boolean {
  return (ROLES_QUE_VEN_MEMBRESIAS as readonly string[]).includes(role ?? '') || (platformAdmin && !role);
}
