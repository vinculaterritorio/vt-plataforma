/**
 * Rol y tipo de organización van atados — #333, decisión interina I-4 del
 * 07-10-2026 (`gobernanza/DECISIONES_INTERINAS_2026-10-07.md`).
 *
 *   empresa     → representante_empresarial
 *   universidad → gestor_institucional
 *   operador    → gestor_regional
 *   estado      → gestor_regional      (I-3)
 *
 * El catálogo sigue en tres roles. Lo que cambia es que el rol ya no se elige
 * suelto: lo fija el tipo de la organización en la que se da.
 *
 * ─────────────────────────────────────────── POR QUÉ VIVE EN ESTE PAQUETE
 *
 * `roles.ts` dice que las reglas de PERMISO se quedan en la plataforma. Esto no
 * es una regla de permiso: no contesta «qué puede hacer este rol», contesta
 * «qué rol existe en este tipo de organización». Es catálogo, como el mapa de
 * etiquetas, y lo necesitan a la vez el API (para rechazar un alta con un
 * mensaje que se entienda) y la web (para no ofrecer en un selector lo que el
 * servidor va a rechazar). Escrito dos veces se desincroniza.
 *
 * LA AUTORIDAD ES LA BASE, no este archivo: la función
 * `vt_rol_que_corresponde_al_tipo` de la migración 0085 es la que impone la
 * regla en `membership`. `apps/api/src/rol-y-tipo-de-organizacion-http.test.ts`
 * (E1) compara las dos tablas, tipo por tipo, para que cambiar una sin la otra
 * ponga una prueba en rojo.
 *
 * PARA REVERTIR la decisión interina: se borra el disparador de la 0085 y esta
 * tabla deja de consultarse. No hay datos que deshacer: la regla no corrige
 * ninguna fila existente.
 */

/** Los cuatro valores del CHECK de `organization.kind` (migración 0010). */
export const TIPOS_DE_ORGANIZACION = ['universidad', 'empresa', 'estado', 'operador'] as const;

export type TipoDeOrganizacion = (typeof TIPOS_DE_ORGANIZACION)[number];

/** El único rol que se da en cada tipo de organización. */
export const ROL_POR_TIPO_DE_ORGANIZACION: Readonly<Record<TipoDeOrganizacion, string>> = {
  empresa: 'representante_empresarial',
  universidad: 'gestor_institucional',
  operador: 'gestor_regional',
  estado: 'gestor_regional',
};

/** Cómo se nombra cada tipo en una frase («en una universidad…»). */
export const TIPO_DE_ORGANIZACION_EN_FRASE: Readonly<Record<TipoDeOrganizacion, string>> = {
  empresa: 'una empresa',
  universidad: 'una universidad',
  operador: 'una secretaría técnica',
  estado: 'un organismo del Estado',
};

export function esTipoDeOrganizacion(valor: unknown): valor is TipoDeOrganizacion {
  return typeof valor === 'string' && (TIPOS_DE_ORGANIZACION as readonly string[]).includes(valor);
}

/**
 * El rol que corresponde a ese tipo, o `null` si el tipo no se conoce.
 *
 * `null` y no un rol por defecto: un tipo ausente o desconocido —un API anterior
 * que todavía no lo manda, un valor nuevo del catálogo— no autoriza ninguno.
 */
export function rolQueCorrespondeAlTipo(tipo: string | null | undefined): string | null {
  return esTipoDeOrganizacion(tipo) ? ROL_POR_TIPO_DE_ORGANIZACION[tipo] : null;
}

/** Los roles que se pueden dar en ese tipo: uno, o ninguno si el tipo no se conoce. */
export function rolesValidosParaTipo(tipo: string | null | undefined): readonly string[] {
  const rol = rolQueCorrespondeAlTipo(tipo);
  return rol ? [rol] : [];
}

/** ¿Ese rol es el que corresponde a ese tipo de organización? */
export function rolCorrespondeAlTipo(
  rol: string | null | undefined,
  tipo: string | null | undefined,
): boolean {
  const esperado = rolQueCorrespondeAlTipo(tipo);
  return esperado !== null && rol === esperado;
}

/**
 * Sólo una empresa registra necesidades. Es la mitad «tipo» de `need.create`;
 * la otra mitad —el rol— la sigue decidiendo cada aplicación con su lista.
 */
export const TIPO_QUE_REGISTRA_NECESIDADES: TipoDeOrganizacion = 'empresa';

/**
 * Sólo una universidad registra y mantiene capacidades (#330, decisión interina I-4).
 * Es la mitad «tipo» de `capability.create` y `capability.update`;
 * la otra mitad —el rol— la decide cada aplicación con su lista (gestor institucional).
 */
export const TIPO_QUE_REGISTRA_CAPACIDADES: TipoDeOrganizacion = 'universidad';

/**
 * Sólo una universidad postula a su estudiante a una práctica o tesis (#314
 * grupo 2, decisión del dueño D-20.1, «Postula la universidad»). Es la mitad
 * «tipo» de `internship.apply`; la otra mitad, el rol (gestor institucional),
 * la lleva cada aplicación (`apps/api/src/common/quien-postula-a-practicas.ts`).
 */
export const TIPO_QUE_POSTULA_A_PRACTICAS: TipoDeOrganizacion = 'universidad';

/**
 * Sólo la Secretaría Técnica (`operador`) mantiene el catálogo común de
 * financiamiento —fuentes, instrumentos y convocatorias— (#342).
 *
 * Es la mitad «tipo» de esa regla; la otra mitad, el rol (`gestor_regional`),
 * la lleva cada aplicación. El rol solo no bastaba: `gestor_regional` es
 * también el rol de un organismo del Estado (I-3), y hasta #342 se podía dar
 * en cualquier organización. Medido en navegador el 07-10-2026: con ese rol en
 * una organización que no es la Secretaría Técnica, `POST /funding/sources`
 * respondía 201 y la fuente la leían todas las demás.
 *
 * LA AUTORIDAD ES LA BASE: la migración 0088 sólo deja escribir esas tres
 * tablas con el inquilino de una organización `operador`
 * (`vt_inquilino_mantiene_el_catalogo_de_financiamiento`).
 */
export const TIPO_QUE_MANTIENE_EL_CATALOGO_DE_FINANCIAMIENTO: TipoDeOrganizacion = 'operador';

/**
 * Sólo la Secretaría Técnica (`operador`) gestiona el matching de un desafío
 * —buscar compatibles, proponer, pasar a lista corta, descartar, invitar y
 * caducar invitaciones— (#353; decisión del dueño del 13-10-2026, L-214).
 *
 * Es la mitad «tipo» de `match.manage`; la otra mitad, el rol
 * (`gestor_regional`), la lleva cada aplicación. La empresa dueña del desafío
 * LEE la lista corta y las invitaciones; no las gestiona.
 *
 * LA AUTORIDAD ES LA BASE: desde la migración 0100 la dueña de un desafío sólo
 * escribe sus candidatos y sus invitaciones si su organización es `operador`
 * (`vt_inquilino_gestiona_el_matching`), y quien gestiona lo ajeno lo hace por
 * las políticas de la 0095, que exigen el mismo tipo y la región declarada.
 */
export const TIPO_QUE_GESTIONA_EL_MATCHING: TipoDeOrganizacion = 'operador';
