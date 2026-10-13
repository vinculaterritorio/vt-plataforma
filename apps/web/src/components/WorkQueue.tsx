/**
 * La bandeja de trabajo, en la pantalla — VT-CORE-RF-001, VT-UX-WQ-001,
 * VT-UX-NEXT-001, VT-UX-STATE-001.
 *
 * Medido antes de escribir esto: «Mi trabajo» no traía ni la palabra
 * «pendiente», ni «plazo», ni «atraso», y la siguiente acción existía sólo de
 * forma implícita —qué botones quedaban habilitados—, que obliga a cada persona
 * a deducir de la interfaz lo que el sistema ya sabe.
 *
 * ─────────────────────────────────────────── LA URGENCIA NO SE PINTA SÓLO CON COLOR
 *
 * Cada pendiente lleva su urgencia ESCRITA —«Atrasado», «Por vencer»— además del
 * color. Un semáforo sin palabra deja fuera a quien no distingue rojo de ámbar,
 * y el contraste de este repositorio se comprueba en la puerta justamente porque
 * el color no puede ser el único portador de un significado (WCAG 2.2, 1.4.1).
 *
 * ──────────────────────────────────────────────── LA LISTA VACÍA DICE ALGO
 *
 * «No hay nada pendiente» no es lo mismo que una lista en blanco: lo segundo se
 * lee como «esto no cargó». Se dice con palabras.
 */
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  getWorkQueue,
  rutaDe,
  TIPO_INVITACION_RECIBIDA,
  tipoLabel,
  urgenciaLabel,
  type Bandeja,
  type Pendiente,
} from "@/services/bandeja";
import { diaDeCalendario } from "@/lib/fechaLegible";
import styles from "./WorkQueue.module.css";
import { Cargando } from './Cargando';

function Fila({ p }: { p: Pendiente }) {
  const ruta = rutaDe(p);
  const titulo = ruta ? <Link href={ruta}>{p.titulo}</Link> : <span>{p.titulo}</span>;
  const esInvitacion = p.tipo === TIPO_INVITACION_RECIBIDA;

  return (
    <li className={styles.item} data-urgencia={p.urgencia}>
      <div className={styles.cabecera}>
        <span className={styles.tipo}>{tipoLabel(p.tipo)}</span>
        <span className={styles.urgencia} data-urgencia={p.urgencia}>
          {urgenciaLabel(p.urgencia)}
        </span>
        {p.plazo && (
          <span className={styles.plazo}>
            {/* 0089: en una invitación el plazo es hasta cuándo se responde, y
                se dice así: «Plazo» a secas se leería como el del desafío. */}
            {esInvitacion ? 'Responder hasta el ' : 'Plazo: '}
            {/* H-02 (#343). `plazo` es un DÍA de calendario («2026-10-20»), no
                un instante: se escribe para leerse y sin pasarlo por un huso.
                La fecha de máquina va sólo en `dateTime`. Es el mismo día, y
                la misma frase, que el listado y la ficha sacan de `expiresAt`
                en la zona del negocio (`lib/fechaLegible.ts`). Si lo que
                llega no es un día, se pinta tal cual antes que nada. */}
            <time dateTime={p.plazo}>{diaDeCalendario(p.plazo) ?? p.plazo}</time>
          </span>
        )}
      </div>
      <p className={styles.titulo}>{titulo}</p>
      {/* 0081: un pendiente que llegó de OTRA organización lo dice. Sin esto, el
          desafío de una empresa aparece en la bandeja de quien revisa como si
          fuera suyo. */}
      {/* 0089 (#343): una invitación recibida dice quién invita; el título es
          el del desafío de ESA organización, no uno propio. */}
      {p.organizacion && (
        <p className={styles.origen}>
          {esInvitacion ? 'Te invita ' : 'Presentado por '}
          <strong>{p.organizacion}</strong>
        </p>
      )}
      {/* VT-UX-NEXT-001: escrita, no deducida de los botones que quedan. */}
      <p className={styles.siguiente}>
        <span className={styles.etiquetaSiguiente}>Siguiente acción:</span> {p.siguienteAccion}
      </p>
    </li>
  );
}

export function WorkQueue() {
  const [bandeja, setBandeja] = useState<Bandeja | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getWorkQueue()
      .then((b) => {
        setBandeja(b);
        setError(null);
      })
      .catch(() =>
        // Sin inventar una bandeja vacía: «no hay pendientes» y «no se pudo
        // cargar» son cosas distintas, y confundirlas hace que alguien se vaya
        // tranquilo con trabajo atrasado encima.
        setError("No se pudieron cargar los pendientes. Recarga la página."),
      );
  }, []);

  if (error) {
    return (
      <section className={styles.seccion} aria-labelledby="bandeja-titulo">
        <h2 id="bandeja-titulo" className={styles.tituloSeccion}>
          Pendientes
        </h2>
        <p className={styles.error} role="alert">
          {error}
        </p>
      </section>
    );
  }

  // «Todavía no sé» se dice (#311). Antes no se pintaba NADA mientras llegaba
  // la bandeja: ni el título de la sección, y la pantalla saltaba al llegar.
  if (!bandeja) {
    return (
      <section className={styles.seccion} aria-labelledby="bandeja-titulo">
        <h2 id="bandeja-titulo" className={styles.tituloSeccion}>
          Pendientes
        </h2>
        <Cargando variante="linea">Cargando tus pendientes…</Cargando>
      </section>
    );
  }

  const { items, resumen } = bandeja;

  return (
    <section className={styles.seccion} aria-labelledby="bandeja-titulo">
      <h2 id="bandeja-titulo" className={styles.tituloSeccion}>
        Pendientes
      </h2>

      <p className={styles.resumen}>
        {resumen.total === 0
          ? "No hay nada pendiente en esta organización."
          : `${resumen.total} ${resumen.total === 1 ? 'pendiente' : 'pendientes'} · ${resumen.atrasados} ${resumen.atrasados === 1 ? 'atrasado' : 'atrasados'} · ${resumen.porVencer} por vencer`}
      </p>

      {items.length > 0 && (
        <ul className={styles.lista} aria-label="Pendientes de la organización">
          {items.map((p) => (
            <Fila key={`${p.tipo}-${p.id}`} p={p} />
          ))}
        </ul>
      )}
    </section>
  );
}
