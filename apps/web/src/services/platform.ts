/**
 * Capacidad de plataforma (C-16). organizationId no viaja como autoridad.
 *
 * Aquí NO hay cómo obtenerla (#346). Hasta el 08-10-2026 este servicio traía
 * `getPlatformStatus()` —¿está libre el puesto?— y `claimPlatform()` —me lo
 * quedo—, que alimentaban el botón de «Mi trabajo». Orden del dueño del 07-10:
 * «esto jamás debe y puede ser un ofrecimiento real». Se retiraron las dos, y
 * en el API sus rutas. Si alguien administra la plataforma lo dice
 * `session.platformAdmin`, que lo resuelve el servidor en cada petición.
 */

import type { TipoDeOrganizacion } from "@vt/contracts";
import { apiClient } from "./api";
import type { Session } from "./session";
import type { OrganizationFicha } from "./organizations";

export interface PlatformOrganization {
  organizationId: string;
  organizationName: string;
  kind: string;
}

/** Una membresia vigente, con la organizacion y su TIPO ya resueltos. */
export interface PlatformPersonMembership {
  membershipId: string;
  organizationId: string;
  organizationName: string;
  /** 'universidad' | 'empresa' | 'estado' | 'operador' | 'territorial' — el tipo, no la organizacion. */
  organizationKind: string;
  role: string;
}

export interface PlatformPerson {
  personId: string;
  vtIdentityId: string;
  fullName: string;
  deactivated: boolean;
  /**
   * El correo con el que entra. Viene de `authentication_identity.email`, que
   * es donde lo deja el intercambio OIDC; `null` si el proveedor no lo dio.
   * Sirve para distinguir dos personas con el mismo nombre, y para nada mas:
   * la autoridad es `vtIdentityId`.
   */
  email: string | null;
  /** Vacio = sin organizacion. Es un estado valido, no un error. */
  memberships: PlatformPersonMembership[];
}

export interface ResultadoAsignacion {
  membershipId: string;
  /** 'creada' | 'reactivada' | 'ya_existia' — el servidor decide cual fue. */
  resultado: string;
  personId: string;
  organizationId: string;
  organizationName: string | null;
  organizationKind: string | null;
  role: string;
}

export function listOrganizations(): Promise<PlatformOrganization[]> {
  return apiClient.get<PlatformOrganization[]>("/admin/organizations");
}

export function createOrganization(input: {
  legalName: string;
  /** Los tipos del contrato (`TIPOS_DE_ORGANIZACION`), territorial incluido (#469). */
  kind: TipoDeOrganizacion;
  /**
   * Comuna oficial (CUT). OPCIONAL, y hasta el 19-09-2026 no estaba.
   *
   * El API la acepta desde la migración 0057 y esta función nunca la mandó, así
   * que no había MANERA de que una organización naciera ubicada: ni por aquí ni
   * por ninguna pantalla. Medido en la base: cero organizaciones con comuna, y el
   * mapa entero en «sin ubicar» sobre un catálogo de 346 comunas que sí existía.
   */
  comunaCut?: string | null;
}): Promise<PlatformOrganization> {
  return apiClient.post<PlatformOrganization>("/admin/organizations", input);
}

/** El veredicto de una fila del listado. Lo decide el servidor, no la pantalla. */
export interface VeredictoDeFila {
  estado: "nueva" | "ya-existe" | "rechazada";
  fila: { numero: number; nombreLegal: string; tipo: string; cut: string };
  motivo?: string;
  organizationId?: string;
}

/** Lo que responde la importación. Es un INFORME: puede describir cero creaciones. */
export interface InformeDeImportacion {
  separador: string;
  problemas: string[];
  leidas: number;
  nuevas: number;
  yaExistian: number;
  rechazadas: number;
  sinTerritorio: number;
  aplicado: boolean;
  veredictos: VeredictoDeFila[];
}

/**
 * Carga un listado de organizaciones.
 *
 * `aplicar` es explícito y por defecto NO: el servidor sólo escribe si se le pide,
 * y esta función no lo pide sola. Que el parámetro se vea en la llamada es parte
 * del diseño —quien lea este código tiene que poder distinguir el ensayo de la
 * carga sin abrir el servidor—.
 */
export function importarOrganizaciones(
  csv: string,
  aplicar: boolean,
): Promise<InformeDeImportacion> {
  return apiClient.post<InformeDeImportacion>(
    `/admin/organizations/import${aplicar ? "?aplicar=1" : ""}`,
    { csv },
  );
}

/**
 * Edición de ficha de organización bajo platform_admin — S-010.
 *
 * Solo platform_admin puede editar cualquier organización. Ausente = no tocar.
 * `null` = borrar.
 */
export interface CambiosDeFicha {
  abbreviation?: string | null;
  email?: string | null;
  website?: string | null;
  description?: string | null;
  comunaCut?: string | null;
}

export function updateOrganizationAdmin(
  organizationId: string,
  cambios: CambiosDeFicha,
): Promise<{ organizationId: string; organizationName: string; kind: string }> {
  return apiClient.patch(`/admin/organizations/${encodeURIComponent(organizationId)}`, cambios);
}

/**
 * #392: la ficha completa de una organización bajo `platform.admin`, SIN
 * contexto de inquilino. La ficha de administración (`admin/organizations/[id]`)
 * la pedía a `GET /organizations/:id` (`obtenerOrganizacion`), que exige
 * contexto activo: quien administra la plataforma sin membresías no tiene
 * ninguno que activar, recibía 403 «Activa un contexto para continuar» y no se
 * pintaba ni la ficha ni la sección de observación regional (#355, H5 del
 * CONTRA). Misma forma de respuesta que la ficha pública: la elige el
 * servidor, aquí sólo se pinta.
 */
export function getOrganizationAsAdmin(organizationId: string): Promise<OrganizationFicha> {
  return apiClient.get<OrganizationFicha>(
    `/admin/organizations/${encodeURIComponent(organizationId)}`,
  );
}

/**
 * #355 (interina I-29): la relación de observación del gobierno regional.
 * La organización es la de la RUTA, elegida por quien administra; ni la región
 * ni el sello viajan en el cuerpo: los pone el servidor.
 */
export interface RegionalObservation {
  regionalObservationId: string;
  organizationId: string;
  /** La región FIJADA en la relación al otorgarla. */
  region: string;
  grantedAt: string;
  /** `null` mientras está vigente. */
  revokedAt: string | null;
}

export interface RegionalObservationStatus {
  /** La relación vigente; `null` si no observa. */
  current: RegionalObservation | null;
  /**
   * La región que se fijaría al otorgar: la que la organización declara, sin la
   * que la ficha pública resuelve por comuna. `null` = no declara, y otorgar
   * respondería 409.
   */
  declaredRegion: string | null;
}

export function getRegionalObservation(organizationId: string): Promise<RegionalObservationStatus> {
  return apiClient.get<RegionalObservationStatus>(
    `/admin/organizations/${encodeURIComponent(organizationId)}/regional-observation`,
  );
}

export function grantRegionalObservation(organizationId: string): Promise<RegionalObservation> {
  return apiClient.post<RegionalObservation>(
    `/admin/organizations/${encodeURIComponent(organizationId)}/regional-observation`,
  );
}

export function revokeRegionalObservation(organizationId: string): Promise<RegionalObservation> {
  return apiClient.post<RegionalObservation>(
    `/admin/organizations/${encodeURIComponent(organizationId)}/regional-observation/actions/revoke`,
  );
}

export function actAsOrganization(organizationId: string): Promise<Session> {
  return apiClient.post<Session>(
    `/admin/organizations/${organizationId}/actions/act-as`,
  );
}

export function listPersonDirectory(): Promise<PlatformPerson[]> {
  return apiClient.get<PlatformPerson[]>("/admin/persons/directory");
}

export function deactivatePerson(personId: string): Promise<PlatformPerson> {
  return apiClient.post<PlatformPerson>(
    `/admin/persons/${personId}/actions/deactivate`,
  );
}

export function reactivatePerson(personId: string): Promise<PlatformPerson> {
  return apiClient.post<PlatformPerson>(
    `/admin/persons/${personId}/actions/reactivate`,
  );
}

/**
 * Da a una persona una membresia en una organizacion existente.
 *
 * El `personId` va en la ruta y la identidad la resuelve el servidor: el
 * navegador no manda a quien se toca (ADR-026). El rol viaja porque el modelo
 * lo exige y lo elige quien administra; no hay rol por defecto.
 */
export function assignPersonToOrganization(
  personId: string,
  organizationId: string,
  role: string,
): Promise<ResultadoAsignacion> {
  return apiClient.post<ResultadoAsignacion>(
    `/admin/persons/${personId}/actions/assign-organization`,
    { organizationId, role },
  );
}

/**
 * Conteos BRUTOS de plataforma. No son las métricas M-01…M-04 del diccionario:
 * no tienen ventana ni exclusiones, y `totalUsers` cuenta identidades con
 * alguna membresía (revocadas incluidas), no personas activas. `definicion`
 * trae del servidor qué es cada uno, para rotularlos sin inventar (#315).
 */
export interface PlatformMetrics {
  totalNeeds: number;
  totalChallenges: number;
  totalUsers: number;
  totalOrganizations: number;
  /** Ausente en un API anterior a #315. */
  definicion?: {
    naturaleza: string;
    ventana: string;
    exclusiones: string;
    totalNeeds: string;
    totalChallenges: string;
    totalUsers: string;
    totalOrganizations: string;
    /**
     * Indicador del diccionario al que cada conteo se parece sin serlo
     * (`{ totalNeeds: 'M-03', … }`). Es para quien audita: NO se pinta. Los
     * cuatro textos de arriba sí, y por eso no llevan códigos.
     */
    noEquivaleA?: Record<string, string>;
  };
}

export interface AdminOrganization {
  organizationId: string;
  organizationName: string;
  kind: string;
  /** `null`: el umbral small-N lo suprime (#282). No es cero. */
  totalMembers: number | null;
  totalNeeds: number | null;
}

export interface AdminMembership {
  membershipId: string;
  vtIdentityId: string;
  organizationId: string;
  organizationName: string;
  fullName: string;
  role: string;
  status: string;
  validFrom: string;
  validUntil: string | null;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    total: number;
    page: number;
    limit: number;
  };
}

/**
 * Qué es la tabla de organizaciones del panel de plataforma (#282, P-16).
 * Decisión del dueño del 06-10-2026 (opción A): dato operativo, CON umbral
 * small-N, no publicable. El servidor lo dice en `clasificacion`; ausente en un
 * API anterior.
 */
export interface ClasificacionTablaDePlataforma {
  naturaleza: string;
  publicable: boolean;
  umbralSmallN: string;
  k: number;
  audiencia: string;
  aviso: string;
  decision: string;
}

/**
 * El aviso que la pantalla escribe junto a la tabla cuando el servidor no manda
 * el suyo. NO afirma el umbral: un API sin `clasificacion` es uno anterior a
 * #282, que sirve los números reales, y decir «menos de 5 no se muestra» junto
 * a un «2» visible sería falso (QA, 07-10-2026). El umbral lo dice el servidor
 * que lo aplica, en `clasificacion.aviso`.
 */
export const AVISO_TABLA_DE_PLATAFORMA =
  'Dato operativo de la administración de plataforma. No es publicable: no debe copiarse a informes, exportaciones ni vistas comparativas.';

export function getMetrics(): Promise<PlatformMetrics> {
  return apiClient.get<PlatformMetrics>("/admin/metrics");
}

export function listOrganizationsAudit(): Promise<
  PaginatedResponse<AdminOrganization> & { clasificacion?: ClasificacionTablaDePlataforma }
> {
  return apiClient.get<
    PaginatedResponse<AdminOrganization> & { clasificacion?: ClasificacionTablaDePlataforma }
  >("/admin/organizations/audit");
}

export function listMembershipsAudit(): Promise<PaginatedResponse<AdminMembership>> {
  return apiClient.get<PaginatedResponse<AdminMembership>>("/admin/memberships/audit");
}
