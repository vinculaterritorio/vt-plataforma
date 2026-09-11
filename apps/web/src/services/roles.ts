/**
 * Etiquetas UI de roles de membresía — data/roles.md §1 y §4.3
 * El valor persistido/enviado es SIEMPRE el id snake_case del catálogo;
 * este mapa es solo presentación. Único mapa permitido (T-02).
 */

export const ROLE_LABELS: Record<string, string> = {
  gestor_institucional: 'Gestor institucional',
  gestor_regional: 'Gestor regional',
  representante_empresarial: 'Representante empresarial',
};

/**
 * Etiqueta UI del rol. Si el id no está en el catálogo,
 * devuelve el id crudo (no se inventa una etiqueta).
 */
export function getRoleLabel(role: string): string {
  return ROLE_LABELS[role] ?? role;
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

/** C1 Brief L35: la industria registra. Act-as no finge representante (CB-H1). */
export function canRegisterNeed(
  role: string | undefined,
  _platformAdmin?: boolean,
): boolean {
  return role === 'representante_empresarial';
}

/** C1 Brief L36: la universidad estructura (WF-06/07). Act-as no finge gestor. */
export function canStructureNeed(
  role: string | undefined,
  _platformAdmin?: boolean,
): boolean {
  return role === 'gestor_institucional';
}

export function canEditNeedDraft(
  role: string | undefined,
  platformAdmin?: boolean,
): boolean {
  return canRegisterNeed(role, platformAdmin) || canStructureNeed(role, platformAdmin);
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

export function canReviewChallenge(
  role: string | undefined,
  platformAdmin?: boolean,
): boolean {
  // Misma forma que `canManageMemberships`: con rol de catálogo decide el rol,
  // aunque además administre la plataforma (`isPlatformActing`, C1 Brief L35).
  if (role) {
    return (ROLES_QUE_REVISAN_ADMISIBILIDAD as readonly string[]).includes(role);
  }
  return Boolean(platformAdmin);
}

export function canManageUnits(
  role: string | undefined,
  platformAdmin?: boolean,
): boolean {
  return canManageMemberships(role, platformAdmin);
}

/** Los del catálogo que administran membresías. Mismo conjunto que
 * `MEMBERSHIP_ADMIN_ROLES` en el guard del API: si se separan, la interfaz
 * vuelve a prometer lo que el servidor niega. */
export const ROLES_QUE_ADMINISTRAN_MEMBRESIAS = [
  "gestor_institucional",
  "gestor_regional",
] as const;

/**
 * Policy membership.manage (G-R-2) o capacidad de plataforma (C-16).
 *
 * ─────────────────────────────────── EL ROL REAL MANDA SOBRE EL DE PLATAFORMA
 *
 * Corregido el 09-09-2026, medido en vivo. Esto decía
 * `Boolean(platformAdmin) || role === …`, y ese `||` primero se lo cargaba
 * todo: con `platformAdmin` en true daba permiso SIN MIRAR EL ROL.
 *
 * Lo que se veía: María Fuentes, administradora de plataforma y representante
 * empresarial en la Universidad Adventista, abría /memberships y le salía la
 * pantalla ENTERA de gestión —«Otorgar membresía», «Otorgar la primera», la
 * tabla de miembros— mientras cada carga recibía 403 del API. La interfaz
 * ofrecía acciones que no podían funcionar.
 *
 * El servidor no tiene ninguna duda: `policy.guard.ts` exige que `ctx.role`
 * esté en `MEMBERSHIP_ADMIN_ROLES` y no mira `platformAdmin` para nada. Y este
 * mismo archivo ya lo tenía escrito tres funciones más arriba, en
 * `isPlatformActing`: «no eleva una membresía real: si hay rol de catálogo,
 * manda ese rol (C1 Brief L35)». `canRegisterNeed` y `canStructureNeed` ya lo
 * respetaban. Ésta era la que se lo saltaba.
 *
 * La combinación rota —rol de catálogo QUE NO ADMINISTRA más `platformAdmin`—
 * no estaba en ninguna prueba: se fijaban «gestor», «representante» y
 * «plataforma sin rol» por separado, nunca las dos a la vez.
 *
 * QUÉ SIGUE SIN CUADRAR, y no se toca aquí: con `platformAdmin` y NINGÚN rol
 * esto devuelve true, y el servidor también responde 403 —«Activa un contexto
 * para continuar»—. Se deja porque ahí la pantalla SÍ guía («elige un
 * contexto») en vez de ofrecer botones muertos, y quitar la entrada del menú
 * dejaría a quien acaba de reclamar el puesto sin camino visible. Es una
 * decisión de producto, no un despiste, y está anotada como tal.
 */
export function canManageMemberships(
  role: string | undefined,
  platformAdmin?: boolean,
): boolean {
  // Con rol de catálogo decide el rol, aunque además administre la plataforma.
  if (role) {
    return (ROLES_QUE_ADMINISTRAN_MEMBRESIAS as readonly string[]).includes(role);
  }
  return Boolean(platformAdmin);
}
