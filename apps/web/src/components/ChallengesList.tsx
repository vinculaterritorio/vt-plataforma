/**
 * Lista de desafíos — S-007, con las dos dimensiones de RF-007 separadas.
 *
 * Estado y prioridad van en COLUMNAS distintas, y sólo el estado lleva insignia
 * de color. Pintar las dos con la misma insignia las haría leer como una única
 * escala —«borrador, media, publicado»— que es exactamente la confusión que
 * VT-M03-RF-007 prohíbe. La prioridad va en texto y se puede ordenar por ella
 * sin que arrastre nada del estado.
 */

'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { EnlaceAccion } from './EnlaceAccion';
import { ListaCortada } from './ListaCortada';
import {
  challengePriorityLabel,
  listChallenges,
  TOPE_DEL_LISTADO,
  type Challenge,
} from '@/services/challenges';
import { challengeStatusLabel, visibilityLabel } from '@/services/labels';
import { Badge } from './Badge';
import styles from './NeedsList.module.css';

/**
 * Los CINCO estados del CHECK de 0002, cada uno con su tono. Antes eran dos
 * —«draft» y todo lo demás como «converted»—, lo que era inofensivo mientras
 * ningún desafío salía de borrador y deja de serlo desde 0036: un desafío
 * cerrado se pintaba con el mismo verde que uno publicado.
 */
const TONO_POR_ESTADO: Record<string, 'draft' | 'structured' | 'converted' | 'archived'> = {
  draft: 'draft',
  submitted: 'structured',
  admissible: 'structured',
  published: 'converted',
  closed: 'archived',
};

/**
 * @param canExport ¿Se le ofrece llevarse el catálogo entero? Lo decide quien monta
 * la lista con `canExportCatalogue`, espejo de `EXPORT_ROLES` del guard del API.
 */
export function ChallengesList({ canExport = false }: { canExport?: boolean }) {
  const [rows, setRows] = useState<Challenge[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        setRows(await listChallenges());
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudieron cargar los desafíos. Revisa tu conexión e intenta de nuevo.',
        );
        setRows([]);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) {
    return <div className={styles.loading}>Cargando desafíos…</div>;
  }

  if (error) {
    return (
      <div className={styles.error} role="alert">
        {error}
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className={styles.empty}>
        <p>No hay desafíos en esta organización</p>
        <p className={styles.emptyHint}>
          Un desafío nace al convertir una necesidad, o queda en borrador. Guardar
          no publica.
        </p>
      </div>
    );
  }

  return (
    <div className={styles.list}>
      {/* El corte se dice. Sin `X-Total-Count` no se puede afirmar cuantos hay,
          asi que solo se avisa cuando la lista llego JUSTO al tope. */}
      <ListaCortada mostradas={rows.length} total={null} tope={TOPE_DEL_LISTADO} />
      {/*
        `GET /exports/challenges.csv` existía con su política, su bitácora y su tope
        y NINGUNA pantalla la alcanzaba. Se le puso botón a necesidades y no a
        desafíos, que es la mitad del requisito: VT-INT-EXP-001 habla del catálogo,
        y el catálogo son los dos.

        Sin filtro de estado que llevarse: esta lista no lo tiene todavía, así que
        el archivo trae lo mismo que la pantalla.
      */}
      {canExport ? (
        <div className={styles.acciones}>
          <EnlaceAccion href="/api/v1/exports/challenges.csv" descarga>
            <Download aria-hidden="true" focusable="false" />
            Descargar CSV
          </EnlaceAccion>
        </div>
      ) : null}
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Título</th>
            <th scope="col">Estado</th>
            <th scope="col">Prioridad</th>
            <th scope="col">Creado</th>
            <th scope="col">Quién puede verlo</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((ch) => (
            <tr key={ch.id}>
              <td data-label="Título">
                <Link href={`/challenges/${ch.id}`} className={styles.titleLink}>
                  {ch.title || 'Sin título'}
                </Link>
              </td>
              <td data-label="Estado">
                <Badge status={TONO_POR_ESTADO[ch.status] ?? 'draft'}>
                  {challengeStatusLabel(ch.status)}
                </Badge>
              </td>
              {/* RF-007. Celda propia y sin insignia: el color es del estado y
                  sólo del estado. Con las dos en insignia la fila se lee como
                  una escala única. */}
              <td data-label="Prioridad">{challengePriorityLabel(ch.priority)}</td>
              <td data-label="Creado" className={styles.date}>
                {new Date(ch.createdAt).toLocaleDateString('es-CL', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                })}
              </td>
              <td data-label="Quién puede verlo" className={styles.visibility}>
                {visibilityLabel(ch.visibility)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
