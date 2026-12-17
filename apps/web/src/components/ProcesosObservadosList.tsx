/**
 * Los procesos de la región que observa el gobierno regional — #331.
 *
 * La bandeja: cada desafío publicado o cerrado de una empresa de la región que
 * observa la organización del contexto y que llegó a invitación (I-10), con su
 * título, estado, región, fechas y cuántas invitaciones hay en cada estado.
 * Los datos llegan YA RECORTADOS del servidor (0116): una celda `null` es
 * «existe y no se dice cuánto» (small-N, k = 5 o más), nunca un 0, y el total
 * sólo viene si ninguna otra cifra está oculta. Aquí se pinta `null` como «—»
 * y se explica una vez debajo de la tabla: convertir un `null` en 0 sería
 * publicar un número que la base se negó a dar, y dejarlo en blanco se leería
 * como «no cargó».
 *
 * SIN NADA MÁS, a propósito: ni candidatos (I-10 — las alternativas que evalúa
 * una institución son suyas—), ni nombres de organizaciones o capacidades, ni
 * textos, ni personas (I-34). Tampoco acciones: leer aquí no deja ningún
 * control de «gestionar», porque gobernar un candidato o una invitación es
 * `match.manage`, de la Secretaría Técnica, y el gobierno regional recibe 403
 * allí. La fila se abre SÓLO para leer la ficha, que trae exactamente lo mismo
 * que la fila, pedida por su id (`GET /regional-observation/challenges/{id}`).
 *
 * Los tres estados de la consulta se distinguen (#310): cargando, falló y
 * vacío. Y el 403 tiene su propia rama: no es un fallo — es «esta organización
 * no observa ninguna región», con la frase que manda el servidor
 * (`common/quien-observa.ts`), que ya dice a quién pedírselo.
 */

'use client';

import { useCallback, useEffect, useId, useState, type ReactNode } from 'react';
import { Eye } from 'lucide-react';
import { EmptyState } from '@vt/ui';
import {
  listarProcesosObservados,
  obtenerProcesoObservado,
  type RegionalObservedProcess,
} from '@/services/procesos';
import { challengeStatusLabel } from '@/services/labels';
import { diaDeInstante } from '@/lib/fechaLegible';
import { useSession } from '@/contexts/SessionContext';
import { puedePedirObservacionRegional } from '@/services/permiso-regional';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';
import { Badge } from './Badge';
import styles from './NeedsList.module.css';
import propios from './ProcesosObservadosList.module.css';

type EstadoDeLaLista =
  | { tipo: 'cargando' }
  | { tipo: 'fallo'; detalle: string | null }
  | { tipo: 'no_observa'; mensaje: string }
  | { tipo: 'vacia' }
  | { tipo: 'lista'; procesos: RegionalObservedProcess[] };

/** Una celda de recuento: el número, o «—» cuando el servidor la suprimió. */
function Cifra({ valor }: { valor: number | null }) {
  return valor === null ? <span className={propios.suprimida}>—</span> : <>{valor}</>;
}

/** Los cinco recuentos, en una línea que se envuelve: «5 enviadas · — aceptadas · …». */
function Recuentos({ invitaciones }: { invitaciones: RegionalObservedProcess['invitations'] }) {
  const partes: Array<[string, number | null]> = [
    ['enviadas', invitaciones.enviada],
    ['aceptadas', invitaciones.aceptada],
    ['rechazadas', invitaciones.rechazada],
    ['expiradas', invitaciones.expirada],
    ['total', invitaciones.total],
  ];
  return (
    <ul className={propios.recuentos}>
      {partes.map(([rotulo, valor]) => (
        <li key={rotulo}>
          <Cifra valor={valor} /> {rotulo}
        </li>
      ))}
    </ul>
  );
}

type EstadoDelDetalle =
  | { tipo: 'cerrado' }
  | { tipo: 'abriendo' }
  | { tipo: 'fallo'; detalle: string | null }
  | { tipo: 'listo'; proceso: RegionalObservedProcess };

function FichaDelProceso({ proceso }: { proceso: RegionalObservedProcess }) {
  return (
    <dl className={propios.ficha}>
      <div>
        <dt>Estado</dt>
        <dd>{challengeStatusLabel(proceso.status)}</dd>
      </div>
      <div>
        <dt>Región</dt>
        <dd>{proceso.region?.trim() || 'Sin región declarada'}</dd>
      </div>
      <div>
        <dt>Publicado</dt>
        <dd>{diaDeInstante(proceso.publishedAt) ?? 'Sin fecha'}</dd>
      </div>
      <div>
        <dt>Cerrado</dt>
        <dd>{diaDeInstante(proceso.closedAt) ?? '—'}</dd>
      </div>
      <div>
        <dt>Invitaciones</dt>
        <dd>
          <Recuentos invitaciones={proceso.invitations} />
        </dd>
      </div>
    </dl>
  );
}

function FilaDeProceso({ proceso }: { proceso: RegionalObservedProcess }) {
  const base = useId();
  const idBoton = `${base}-abrir`;
  const idDetalle = `${base}-detalle`;
  const [detalle, setDetalle] = useState<EstadoDelDetalle>({ tipo: 'cerrado' });

  const abrir = useCallback(async () => {
    setDetalle({ tipo: 'abriendo' });
    try {
      setDetalle({ tipo: 'listo', proceso: await obtenerProcesoObservado(proceso.challengeId) });
    } catch (err) {
      setDetalle({ tipo: 'fallo', detalle: detalleDelFallo(err) });
    }
  }, [proceso.challengeId]);

  const alternar = useCallback(() => {
    if (detalle.tipo === 'cerrado') {
      void abrir();
      return;
    }
    setDetalle({ tipo: 'cerrado' });
  }, [detalle.tipo, abrir]);

  return (
    <>
      <tr>
        <td data-label="Título">
          <button
            id={idBoton}
            type="button"
            className={propios.titulo}
            aria-expanded={detalle.tipo !== 'cerrado'}
            aria-controls={idDetalle}
            onClick={() => void alternar()}
          >
            {proceso.title || 'Sin título'}
          </button>
        </td>
        <td data-label="Estado">
          <Badge status={proceso.status === 'closed' ? 'archived' : 'converted'}>
            {challengeStatusLabel(proceso.status)}
          </Badge>
        </td>
        <td data-label="Región">{proceso.region?.trim() || 'Sin región declarada'}</td>
        <td data-label="Publicado" className={styles.date}>
          {diaDeInstante(proceso.publishedAt) ?? 'Sin fecha'}
        </td>
        <td data-label="Cerrado" className={styles.date}>
          {diaDeInstante(proceso.closedAt) ?? '—'}
        </td>
        <td data-label="Invitaciones">
          <Recuentos invitaciones={proceso.invitations} />
        </td>
      </tr>
      {detalle.tipo !== 'cerrado' && (
        <tr className={propios.filaDetalle}>
          <td colSpan={6}>
            <div id={idDetalle} role="region" aria-labelledby={idBoton} className={propios.detalle}>
              {detalle.tipo === 'abriendo' ? (
                <Cargando variante="linea">Cargando la ficha del proceso…</Cargando>
              ) : detalle.tipo === 'fallo' ? (
                <FalloDeCarga
                  tono="nota"
                  que="No se pudo cargar la ficha de este proceso."
                  detalle={detalle.detalle}
                  onReintentar={() => void abrir()}
                />
              ) : (
                <FichaDelProceso proceso={detalle.proceso} />
              )}
              <p className={propios.notaLectura}>
                Sólo lectura. Gestionar el matching es de la Secretaría Técnica; aquí no hay
                nada que hacer.
              </p>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

export function ProcesosObservadosList() {
  const { session } = useSession();
  const [estado, setEstado] = useState<EstadoDeLaLista>({ tipo: 'cargando' });
  const pide = puedePedirObservacionRegional(session);

  const leer = useCallback(async () => {
    setEstado({ tipo: 'cargando' });
    /*
     * Sin candidato a regional.analytics.view no se llama: un 403 esperado
     * no debe aparecer en la consola (#332, mismo patrón que RedContexto).
     * `pide` es booleano estable: no depender del objeto `session` entero
     * (cada render del mock de prueba devolvería otra referencia y entraría
     * en bucle de setState).
     */
    if (!pide) {
      setEstado({
        tipo: 'no_observa',
        mensaje:
          'Esta vista es del gobierno regional que observa su región. Si tu organización debería tenerla, pídeselo a la administración de la plataforma.',
      });
      return;
    }
    try {
      const procesos = await listarProcesosObservados();
      setEstado(procesos.length === 0 ? { tipo: 'vacia' } : { tipo: 'lista', procesos });
    } catch (err) {
      // 403 residual: organismo estado sin relación de observación vigente.
      if ((err as { status?: number } | null)?.status === 403) {
        setEstado({
          tipo: 'no_observa',
          mensaje: err instanceof Error && err.message.trim() !== '' ? err.message : '',
        });
      } else {
        setEstado({ tipo: 'fallo', detalle: detalleDelFallo(err) });
      }
    }
  }, [pide]);

  useEffect(() => {
    void leer();
  }, [leer]);

  let cuerpo: ReactNode;
  if (estado.tipo === 'cargando') {
    cuerpo = <Cargando>Cargando los procesos de la región…</Cargando>;
  } else if (estado.tipo === 'fallo') {
    cuerpo = (
      <FalloDeCarga
        que="No se pudieron cargar los procesos de la región."
        detalle={estado.detalle}
        onReintentar={() => void leer()}
      />
    );
  } else if (estado.tipo === 'no_observa') {
    cuerpo = (
      <EmptyState
        icon={<Eye aria-hidden="true" focusable="false" />}
        headingLevel={2}
        title="Esta organización no observa ninguna región"
        description={
          estado.mensaje ||
          'Esta vista es del gobierno regional que observa su región. Si tu organización debería tenerla, pídeselo a la administración de la plataforma.'
        }
      />
    );
  } else if (estado.tipo === 'vacia') {
    cuerpo = (
      <EmptyState
        icon={<Eye aria-hidden="true" focusable="false" />}
        headingLevel={2}
        title="Todavía no hay procesos que contar"
        description="Aquí aparecerán los desafíos publicados o cerrados de empresas de tu región que lleguen a invitación. Los candidatos que una institución evalúa sin invitar no se cuentan."
      />
    );
  } else {
    cuerpo = (
      <>
        <table className={styles.table}>
          <caption className={propios.oculto}>
            Procesos de la región que observa tu organización
          </caption>
          <thead>
            <tr>
              <th scope="col">Título</th>
              <th scope="col">Estado</th>
              <th scope="col">Región</th>
              <th scope="col">Publicado</th>
              <th scope="col">Cerrado</th>
              <th scope="col">Invitaciones</th>
            </tr>
          </thead>
          <tbody>
            {estado.procesos.map((p) => (
              <FilaDeProceso key={p.challengeId} proceso={p} />
            ))}
          </tbody>
        </table>
        {/*
         * «—» es un dato, no un fallo de pintura: la base suprime las celdas con
         * menos de 5 casos (small-N, P-16) y el total cuando cualquiera está
         * oculta (R-1 del CONTRA de #331). Decirlo una vez bajo la tabla evita
         * que cada «—» se lea como «no cargó».
         */}
        <p className={propios.leyenda}>
          «—» es una cifra que no se publica: hay menos de 5 casos. El total sólo se publica
          cuando ninguna otra cifra está oculta. No hay candidatos ni nombres de organizaciones
          en esta vista: la profundidad de lectura del gobierno regional llega hasta la
          invitación (I-10).
        </p>
      </>
    );
  }

  return <div className={propios.lista}>{cuerpo}</div>;
}
