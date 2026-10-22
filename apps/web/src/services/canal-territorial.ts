/**
 * Servicio del canal territorial (#005): el formulario del gestor (US1) y la
 * validación de quien tiene mandato (US2).
 *
 * El formulario breve del gestor: comuna de catálogo, sector, texto del
 * problema y correo de la organización (FR-001). El envío es `POST /needs` —
 * el MISMO alta de siempre: el servidor deriva `origin` del tipo de la
 * organización de la sesión (`canal_formulario` sólo para territoriales) y el
 * `organizationId` lo pone la sesión, jamás el cliente (FR-006). La página no
 * manda ni puede mandar la organización.
 *
 * La cola y el acto de validar (T017): `GET /canal-territorial/borradores`
 * devuelve la cola de quien valida —para quien no tiene mandato, 200 con la
 * cola vacía, no un 403; la LECTURA no filtra por parámetros lo que la
 * identidad no puede ver (validacion.md)—, la ficha individual lleva el
 * `contactEmail` y `POST /needs/:id/validacion` ejecuta los tres actos
 * (FR-007). 404 indistinguible y 409 decidida por otro: lo decide el servidor.
 */

import { apiClient } from './api';
import type { Need, NeedVisibility } from './needs';
import type {
  BorradorDelCanal,
  CandidataDelCanal,
  ColaDeValidacionDelCanal,
  InformeDeLaCargaDelCanal,
  ListaDeCandidatasDelCanal,
  ResolucionDeLaCandidata,
  NeedValidacionInput,
  ResumenDeLaCargaDelCanal,
} from '@vt/contracts';

/** Lo que el formulario del canal exige para poder enviarse (FR-001, FR-016, FR-020). */
export interface EnvioDelCanal {
  /** Título del registro. El alta del canal no lo acepta vacío. */
  title: string;
  /** El texto del problema, verbatim: el servidor lo conserva tal cual (SC-002). */
  description: string;
  /** Código CUT de la comuna elegida del catálogo. */
  communeCut: string;
  /** Código del sector elegido del catálogo `need_sector`. */
  sectorCode: string;
  /** Correo institucional de la organización: el identificador del registro (FR-019). */
  contactEmail: string;
  /** FR-016: personas, familias, organizaciones o territorio. */
  beneficiaryKind: 'personas' | 'familias' | 'organizaciones' | 'territorio';
  /** FR-016: baja, media o alta. */
  urgency: 'baja' | 'media' | 'alta';
  /** FR-020: la declaración marcada. El servidor responde 400 sin ella. */
  consent: true;
  /** El deseo de visibilidad (FR-003): no es la visibilidad vigente. */
  desiredVisibility?: NeedVisibility;
}

/**
 * Crea el borrador del canal con UNA clave de idempotencia por envío (#005,
 * T009/T011): la página la genera al montar el formulario y la reutiliza en
 * cada reintento, y el servidor devuelve el borrador ya creado en vez de una
 * ráfaga. La clave no sale de aquí: es de quien llama.
 */
export function crearNecesidadDelCanal(
  envio: EnvioDelCanal,
  idempotencyKey: string,
): Promise<Need> {
  return apiClient.postConIdempotencia<Need>('/needs', envio, idempotencyKey);
}

/* ─────────────────────────────── #005, US2 (T013–T017): la validación.
 * Lo que cada sesión lee lo decide la base (canal_validador, 0122; el alcance
 * canal_validacion, 0124), no este cliente: sin mandato la cola viene vacía
 * y el acto da 404 indistinguible. La web sólo habla por `apiClient`, igual
 * que el resto de los servicios.
 */

/**
 * Las dos vistas de la cola (validacion.md): `draft` son los pendientes,
 * `archivados` los que el canal archivó. Cualquier otra cosa la rechaza el
 * servidor con 400 — aquí la firma lo impide antes.
 */
export type VistaDeLaColaDelCanal = 'draft' | 'archivados';

/**
 * La cola de quien valida (FR-007). `estado` va como `?estado=`; el defecto
 * del servidor es `draft`, y se manda igual para que la URL se lea entera.
 */
export function listarColaDelCanal(
  estado: VistaDeLaColaDelCanal,
): Promise<ColaDeValidacionDelCanal> {
  return apiClient.get<ColaDeValidacionDelCanal>(
    `/canal-territorial/borradores?estado=${estado}`,
  );
}

/**
 * La ficha individual: el texto completo y el `contactEmail` (FR-001), que
 * jamás viaja en listados. Para quien no tiene mandato —o para lo que la
 * política no deja ver— el MISMO 404 que si no existiera (FR-010).
 */
export function obtenerBorradorDelCanal(id: string): Promise<BorradorDelCanal> {
  return apiClient.get<BorradorDelCanal>(`/canal-territorial/borradores/${id}`);
}

/** Las tres acciones del acto (T014). El servidor valida el vocabulario. */
export type AccionDeValidacion = 'admitir' | 'pedir_antecedentes' | 'archivar';

/**
 * El acto de validar (FR-007): `admitir` (con la visibilidad decidida; el
 * defecto `ecosystem` lo pone quien llama al arrancar el selector en
 * «Del ecosistema», y `public`/`private` sólo llegan si se eligen),
 * `pedir_antecedentes` (el borrador sigue pendiente) y `archivar`. 409 si
 * otra persona decidió entre la lectura y el envío.
 */
export function validarBorradorDelCanal(
  id: string,
  acto: NeedValidacionInput,
): Promise<BorradorDelCanal> {
  return apiClient.post<BorradorDelCanal>(`/needs/${id}/validacion`, acto);
}

/* ─────────────────────────────── #005, US3 (T020/T021/T023): la carga por
 * archivo. Misma autoridad que la validación: el MANDATO es dato de la base
 * (canal_validador, 0122), no de la sesión; sin él el servidor responde 404
 * indistinguible y esta capa lo único que hace es dejarlo subir.
 */

/**
 * La carga (FR-008, FR-009): ensayo por defecto, `aplicar = true` escribe.
 * La respuesta es el resumen del contrato; el detalle fila a fila se lee con
 * `obtenerInformeDeLaCarga` (el lote se persiste en ambos modos).
 */
export function cargarArchivoDelCanal(
  csv: string,
  aplicar: boolean,
): Promise<ResumenDeLaCargaDelCanal> {
  return apiClient.post<ResumenDeLaCargaDelCanal>(
    `/canal-territorial/imports${aplicar ? '?aplicar=1' : ''}`,
    { csv },
  );
}

/** El reporte persistente del lote, fila a fila (SC-004). 404 indistinguible
 *  para quien no tiene mandato (FR-010). */
export function obtenerInformeDeLaCarga(
  importId: string,
): Promise<InformeDeLaCargaDelCanal> {
  return apiClient.get<InformeDeLaCargaDelCanal>(
    `/canal-territorial/imports/${importId}`,
  );
}

/* ─────────────────────────────── #005, US3 (T024/T026): candidatas a fusionar.
 * Misma autoridad que la carga: sin mandato el servidor responde 404
 * indistinguible. Fusionar vincula la fila al borrador que ya existe; no
 * copia ni borra. Descartar cierra la fila. 409 si otra persona ya decidió.
 */

export function listarCandidatasDelCanal(): Promise<ListaDeCandidatasDelCanal> {
  return apiClient.get<ListaDeCandidatasDelCanal>('/canal-territorial/candidatas');
}

export function resolverCandidataDelCanal(
  id: string,
  resolucion: ResolucionDeLaCandidata,
): Promise<CandidataDelCanal> {
  return apiClient.post<CandidataDelCanal>(`/canal-territorial/candidatas/${id}`, {
    resolucion,
  });
}
