/**
 * La bandeja de trabajo — VT-CORE-RF-001, VT-UX-WQ-001, VT-UX-NEXT-001,
 * VT-UX-STATE-001.
 *
 * El API ya devuelve cada pendiente con su urgencia calculada y su siguiente
 * acción escrita. Aquí NO se recalcula nada: si la pantalla decidiera por su
 * cuenta qué está atrasado, habría dos relojes —el del servidor y el del
 * navegador— y el día que no coincidan nadie sabría cuál creer.
 *
 * Lo único que se hace aquí es traducir códigos a palabras.
 */

import { apiClient } from "./api";

export type Urgencia = "atrasado" | "por_vencer" | "sin_plazo";

export interface Pendiente {
  tipo: string;
  id: string;
  titulo: string;
  estado: string;
  /** Qué falta que ocurra, escrito para leerse. Viene del módulo dueño. */
  siguienteAccion: string;
  plazo: string | null;
  urgencia: Urgencia;
  /**
   * Quién lo presenta, cuando el pendiente NO es de la organización activa: un
   * desafío que otra organización envió a su revisión de admisibilidad (0081).
   */
  organizacion?: string | null;
}

export interface Bandeja {
  items: Pendiente[];
  resumen: { total: number; atrasados: number; porVencer: number };
}

export function getWorkQueue(): Promise<Bandeja> {
  return apiClient.get<Bandeja>("/work-queue");
}

const URGENCIA_LABEL: Record<Urgencia, string> = {
  atrasado: "Atrasado",
  por_vencer: "Por vencer",
  sin_plazo: "Sin urgencia",
};

export function urgenciaLabel(u: Urgencia): string {
  return URGENCIA_LABEL[u] ?? u;
}

const TIPO_LABEL: Record<string, string> = {
  challenge: "Desafío",
  project: "Proyecto",
  meeting_agreement: "Acuerdo de reunión",
  agreement: "Convenio",
};

export function tipoLabel(tipo: string): string {
  return TIPO_LABEL[tipo] ?? tipo;
}

/** A dónde lleva pulsar el pendiente. Lo que no tiene ficha propia, no enlaza. */
export function rutaDe(p: Pendiente): string | null {
  if (p.tipo === "challenge") return `/challenges/${p.id}`;
  if (p.tipo === "project") return `/projects/${p.id}`;
  // Los convenios no tienen ficha propia: `/agreements/<id>` no existe y el
  // enlace llevaba a «Aquí no hay nada» (dictamen FE-02). Van a la lista.
  if (p.tipo === "agreement") return "/agreements";
  return null;
}
