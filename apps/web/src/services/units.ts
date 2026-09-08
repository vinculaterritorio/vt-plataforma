/**
 * Unidades organizacionales — VT-M01-RF-002.
 *
 * El API devuelve la lista PLANA, ordenada por profundidad: un padre siempre
 * llega antes que sus hijas. `enArbol` aprovecha eso para armar el árbol de una
 * pasada, sin recursión ni ordenar dos veces.
 */

import { apiClient } from "./api";

export interface Unit {
  id: string;
  parentId: string | null;
  name: string;
  depth: number;
  status: "active" | "inactive";
  createdAt: string;
}

/** Una unidad con sus hijas colgando, para pintar. */
export interface UnitNode extends Unit {
  children: UnitNode[];
}

export function listUnits(): Promise<Unit[]> {
  return apiClient.get<Unit[]>("/units");
}

export function createUnit(input: { name: string; parentId?: string | null }): Promise<Unit> {
  return apiClient.post<Unit>("/units", input);
}

export function deactivateUnit(id: string): Promise<Unit> {
  return apiClient.post<Unit>(`/units/${id}/actions/deactivate`);
}

/**
 * De lista plana a árbol.
 *
 * Una unidad cuyo padre no esté en la lista se trata como raíz en vez de
 * desaparecer. No debería pasar —el API devuelve la organización entera,
 * activas e inactivas—, pero perder una rama en silencio es peor que pintarla
 * de más: quien mira no tendría forma de notar que le falta.
 */
export function enArbol(filas: Unit[]): UnitNode[] {
  const porId = new Map<string, UnitNode>();
  for (const f of filas) porId.set(f.id, { ...f, children: [] });

  const raices: UnitNode[] = [];
  for (const f of filas) {
    const nodo = porId.get(f.id)!;
    const padre = f.parentId ? porId.get(f.parentId) : undefined;
    if (padre) padre.children.push(nodo);
    else raices.push(nodo);
  }
  return raices;
}
