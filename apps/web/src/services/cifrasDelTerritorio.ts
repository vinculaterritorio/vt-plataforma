/**
 * Las cifras del territorio — #332 pieza D, sobre la ruta de la pieza C (0117).
 *
 * `GET /regional-observation/indicators` entrega M-03, M-04 y M-05 por mes y
 * región del catálogo, en CELDAS y no en filas: ni nombres ni identificadores
 * de organizaciones. Lo decide la base (I-35): una celda se publica con k o
 * más organizaciones Y k o más casos, con supresión complementaria por métrica
 * y mes; la suprimida o sin ningún caso llega con `valor: null` y
 * `suprimida: true`, nunca 0. Esta capa no recorta, no suma ni rellena: lo que
 * llega es lo que se pinta.
 *
 * Quién llega aquí lo decide el SERVIDOR (`regional.analytics.view`, I-11): el
 * gobierno regional con relación de observación vigente (0112), y quien
 * administra la plataforma por su camino. Cualquier otro contexto —empresa,
 * universidad, Secretaría Técnica, CORFO, un organismo del Estado sin
 * relación— recibe 403 `VT_AUTH_FORBIDDEN` con la frase de
 * `common/quien-observa.ts`, que la pantalla enseña tal cual. El cliente no
 * manda `organizationId` (ADR-026): la autoridad es la sesión.
 */

import type {
  TerritorialIndicatorCell,
  TerritorialIndicators,
  TerritorialMetricId,
} from '@vt/contracts';
import { apiClient } from './api';

export type { TerritorialIndicatorCell, TerritorialIndicators, TerritorialMetricId };

/** Las celdas del territorio que la sesión puede ver. */
export function obtenerCifrasDelTerritorio(): Promise<TerritorialIndicators> {
  return apiClient.get<TerritorialIndicators>('/regional-observation/indicators');
}
