/**
 * Servicio del formulario del canal territorial (#005, US1).
 *
 * El formulario breve del gestor: comuna de catálogo, sector, texto del
 * problema y correo de la organización (FR-001). El envío es `POST /needs` —
 * el MISMO alta de siempre: el servidor deriva `origin` del tipo de la
 * organización de la sesión (`canal_formulario` sólo para territoriales) y el
 * `organizationId` lo pone la sesión, jamás el cliente (FR-006). La página no
 * manda ni puede mandar la organización.
 */

import { apiClient } from './api';
import type { Need, NeedVisibility } from './needs';

/** Lo que el formulario del canal exige para poder enviarse (FR-001, FR-020). */
export interface EnvioDelCanal {
  /** Título opcional: el caso se cuenta en el texto. */
  title?: string;
  /** El texto del problema, verbatim: el servidor lo conserva tal cual (SC-002). */
  description: string;
  /** Código CUT de la comuna elegida del catálogo. */
  communeCut: string;
  /** Código del sector elegido del catálogo `need_sector`. */
  sectorCode: string;
  /** Correo institucional de la organización: el identificador del registro (FR-019). */
  contactEmail: string;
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
