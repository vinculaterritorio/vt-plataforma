/**
 * Directorio de organizaciones — lo que RF-003 necesita para ser usable.
 *
 * El otro listado, `/admin/organizations` en platform.ts, exige `platform.admin`.
 * Éste lo puede llamar cualquiera con contexto activo: sirve para elegir una
 * contraparte y para ver la ficha de una.
 *
 * PEDIR UNA NO ES BUSCARLA EN EL LISTADO (10-09-2026)
 * ---------------------------------------------------
 * La ficha `/organizations/[id]` resolvía su nombre llamando al LISTADO y
 * buscando el id dentro. Ese listado tenía tope y no decía cuál, así que a
 * partir de la organización 51 la ficha mostraba «Organización del ecosistema»
 * en vez del nombre —sin error y sin aviso—. Para pedir una está
 * `obtenerOrganizacion`, que responde 404 si no existe: «no existe» y «existe y
 * no sé su nombre» son cosas distintas.
 */

import { apiClient } from "./api";

export interface OrganizationOption {
  id: string;
  legalName: string;
}

/** La ficha completa. Lo opcional viene `null` cuando nadie lo llenó. */
export interface OrganizationFicha extends OrganizationOption {
  kind: string;
  abbreviation: string | null;
  /**
   * La región, resuelta por el CATÁLOGO del Estado cuando la organización
   * declara comuna, y por el texto libre heredado cuando no. Lo decide el
   * servidor con un COALESCE: aquí no se elige, se pinta.
   */
  region: string | null;
  /** La comuna oficial y su código. `null` mientras nadie la declare. */
  comuna: string | null;
  comunaCut: string | null;
  email: string | null;
  website: string | null;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Lo devuelto y CUÁNTAS hay. `total` es `null` cuando la cabecera no llega, y
 * null NO es cero: significa «no sé», y quien lo pinta no debe afirmar un
 * número que no tiene.
 */
export interface Directorio {
  filas: OrganizationOption[];
  total: number | null;
}

/** Para selectores: sólo id y nombre, sin preguntar cuántas hay. */
export function listOrganizationDirectory(q?: string): Promise<OrganizationOption[]> {
  const cola = q ? `?q=${encodeURIComponent(q)}` : "";
  return apiClient.get<OrganizationOption[]>(`/organizations${cola}`);
}

/** El directorio diciendo cuántas hay en total, para poder avisar del corte. */
export async function listarDirectorio(opciones: {
  q?: string;
  limite?: number;
  desplazamiento?: number;
} = {}): Promise<Directorio> {
  const p = new URLSearchParams();
  if (opciones.q) p.set("q", opciones.q);
  if (opciones.limite !== undefined) p.set("limit", String(opciones.limite));
  if (opciones.desplazamiento !== undefined) p.set("offset", String(opciones.desplazamiento));
  const cola = p.toString() ? `?${p.toString()}` : "";

  const { datos, total } = await apiClient.getConTotal<OrganizationOption[]>(
    `/organizations${cola}`,
  );
  return { filas: datos, total };
}

/** Una organización por su id. Lanza si no existe: 404 no es una ficha vacía. */
export function obtenerOrganizacion(id: string): Promise<OrganizationFicha> {
  return apiClient.get<OrganizationFicha>(`/organizations/${encodeURIComponent(id)}`);
}

/**
 * Lo que una organización puede cambiar de su PROPIA ficha — VT-M01-RF-002.
 *
 * Ausente = no tocar. `null` = borrar. Son cosas distintas y el servidor las
 * distingue, así que aquí no se rellenan huecos con cadenas vacías.
 *
 * No están `legalName` ni `kind`, y no es un olvido: el nombre legal no es único
 * en la base, así que renombrarse a voluntad permitiría adoptar el de otra
 * institución; y el tipo decide cómo entra en el emparejamiento. Las dos las
 * cambia quien administra la plataforma, que puede comprobarlas. Desde #391
 * tampoco la comuna (`comunaCut`): el servidor rechaza la petición entera si
 * llega, y se cambia con `updateOrganizationAdmin` (services/platform).
 */
export interface CambiosDeFicha {
  abbreviation?: string | null;
  email?: string | null;
  website?: string | null;
  description?: string | null;
}

export function actualizarMiOrganizacion(
  cambios: CambiosDeFicha,
): Promise<{ organizationId: string; organizationName: string; kind: string }> {
  return apiClient.patch('/organizations/mine', cambios);
}

/**
 * Dónde OPERA mi organización — ADR-075. No es dónde ESTÁ: eso es `comunaCut`,
 * que es una sola comuna y va en la ficha.
 *
 * `comunaCut` nulo aquí significa **la región entera**. Es lo que permite que
 * alcance nacional sean 16 entradas y no 346.
 */
export interface EntradaDeCobertura {
  regionCodigo: string;
  comunaCut: string | null;
}

export function getCobertura(): Promise<{ cobertura: EntradaDeCobertura[] }> {
  return apiClient.get('/organizations/mine/cobertura');
}

/**
 * Reemplaza la cobertura ENTERA. Una lista vacía la borra, y es una operación
 * legítima: una organización puede dejar de declarar dónde opera.
 *
 * Devuelve además lo que el servidor descartó por estar ya incluido en una
 * región declarada entera, para podérselo decir a quien lo escribió en vez de
 * tragárselo.
 */
export function fijarCobertura(
  cobertura: EntradaDeCobertura[],
): Promise<{ cobertura: EntradaDeCobertura[]; subsumidas: EntradaDeCobertura[] }> {
  return apiClient.put('/organizations/mine/cobertura', { cobertura });
}

/**
 * Edición de organización bajo platform_admin — S-010.
 *
 * Solo platform_admin puede editar cualquier organización; la organización
 * MISMA (via /organizations/mine) usa actualizarMiOrganizacion.
 */
export function updateOrganizationAdmin(
  organizationId: string,
  cambios: CambiosDeFicha,
): Promise<{ organizationId: string; organizationName: string; kind: string }> {
  return apiClient.patch(`/admin/organizations/${encodeURIComponent(organizationId)}`, cambios);
}
