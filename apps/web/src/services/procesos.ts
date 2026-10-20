/**
 * Procesos de la región que observa el gobierno regional — #331.
 *
 * La base es la migración 0116 (función `vt_procesos_que_observa`) sobre la
 * relación de observación de la 0112 (#355, I-29); la profundidad la fijan las
 * interinas I-10 e I-34 (`gobernanza/DECISIONES_INTERINAS_2026-10-07.md`).
 *
 * SÓLO LECTURA, y sólo esto: de cada desafío publicado o cerrado de una
 * empresa de la región observada que llegó a invitación, el servidor entrega
 * título, estado, región, sus dos fechas y cuántas invitaciones hay en cada
 * estado, con small-N (`null` = «existe y no se dice cuánto», nunca 0; el
 * total sólo llega si ninguna otra cifra está suprimida). Ni candidatos (I-10:
 * las alternativas que evalúa una institución son suyas), ni nombres de
 * organizaciones o capacidades, ni textos, ni personas (I-34). La base decide
 * lo que sale; esta capa no lo recorta ni lo inventa, y la pantalla tampoco.
 *
 * Quién llega aquí lo decide el servidor, dos veces: el guard exige
 * `regional.observe` (organismo del Estado con el rol de su tipo) y el
 * servicio exige además la relación vigente, que vive en la base. Sin una u
 * otra la respuesta es 403 con la frase de `common/quien-observa.ts` — CORFO,
 * una universidad, una relación revocada reciben el mismo texto—, y la
 * pantalla lo enseña tal cual.
 */

import type { RegionalObservedProcess } from '@vt/contracts';
import { apiClient } from './api';

export type { RegionalObservedProcess };

/** Los procesos de la región observada, del más reciente al más antiguo. */
export function listarProcesosObservados(): Promise<RegionalObservedProcess[]> {
  return apiClient.get('/regional-observation/challenges');
}

/**
 * Uno, por el id de su desafío. Si no está entre los que el gobierno regional
 * cuenta —de otra región, sin invitación, en borrador o en revisión, de una
 * organización que no es empresa— responde 404 con el mismo cuerpo que un id
 * inexistente o malformado: no se distingue «no existe» de «no lo ves».
 */
export function obtenerProcesoObservado(challengeId: string): Promise<RegionalObservedProcess> {
  return apiClient.get(`/regional-observation/challenges/${encodeURIComponent(challengeId)}`);
}
