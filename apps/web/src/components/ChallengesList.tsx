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
import { EmptyState, buttonLinkProps } from '@vt/ui';
import { EnlaceAccion } from './EnlaceAccion';
import { ListaCortada } from './ListaCortada';
import {
  challengePriorityLabel,
  listChallenges,
  TOPE_DEL_LISTADO,
  type Challenge,
} from '@/services/challenges';
import { challengeStatusLabel, quienVeElDesafio, visibilityLabel } from '@/services/labels';
import { getRoleLabel, ROLES_QUE_CONVIERTEN_NECESIDADES } from '@/services/roles';
import { Badge } from './Badge';
import { CabeceraOrdenable, puestoEnCiclo, useOrden, type ColumnaOrdenable } from './TablaOrdenable';
import styles from './NeedsList.module.css';
import { Cargando } from './Cargando';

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

/** Los cinco estados en el orden en que se recorren (CHECK de 0002 y 0036). */
const CICLO_DEL_DESAFIO = ['draft', 'submitted', 'admissible', 'published', 'closed'] as const;

/**
 * La prioridad se ordena por PESO, no por abecedario («Alta, Baja, Media»). Va
 * de mayor a menor peso y arranca descendente, así que `aria-sort="descending"`
 * dice la verdad: primero lo más prioritario. «Sin priorizar» no tiene peso y
 * va al final en los dos sentidos, que no es lo mismo que «baja».
 */
const PESO_DE_PRIORIDAD: Record<string, number> = { alta: 3, media: 2, baja: 1 };

type ColumnaDeDesafios = 'title' | 'status' | 'priority' | 'created';

/**
 * Por defecto, «Creado, más reciente primero»: es el `ORDER BY created_at DESC`
 * de `challenge.service.ts`, así que al entrar se ve la página del servidor tal
 * cual llegó.
 */
const COLUMNAS_DE_DESAFIOS: Record<ColumnaDeDesafios, ColumnaOrdenable<Challenge>> = {
  title: { valor: (c) => c.title },
  status: { valor: (c) => puestoEnCiclo(CICLO_DEL_DESAFIO, c.status) },
  priority: { valor: (c) => (c.priority ? PESO_DE_PRIORIDAD[c.priority] : null), primera: 'desc' },
  created: { valor: (c) => new Date(c.createdAt).getTime(), primera: 'desc' },
};

/** «Representante empresarial o Gestor institucional», con las etiquetas del catálogo. */
const QUIEN_CONVIERTE = ROLES_QUE_CONVIERTEN_NECESIDADES.map(getRoleLabel).join(' o ');

/**
 * @param canExport ¿Se le ofrece llevarse el catálogo entero? Lo decide quien monta
 * la lista con `canExportCatalogue`, espejo de `EXPORT_ROLES` del guard del API.
 */
export function ChallengesList({
  canExport = false,
  canConvert = false,
}: {
  canExport?: boolean;
  /**
   * ¿Puede convertir una necesidad en desafío? Lo decide quien monta la lista
   * con `canConvertNeed`, espejo de la policy `need.convert` del guard. Sólo
   * gobierna la salida del estado vacío (#224).
   */
  canConvert?: boolean;
}) {
  const [rows, setRows] = useState<Challenge[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { filas: ordenadas, orden, alternar } = useOrden(rows, COLUMNAS_DE_DESAFIOS, {
    clave: 'created',
    direccion: 'desc',
  });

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
    return <Cargando>Cargando desafíos…</Cargando>;
  }

  if (error) {
    return (
      <div className={styles.error} role="alert">
        {error}
      </div>
    );
  }

  if (rows.length === 0) {
    /*
     * UN CALLEJÓN CON SALIDA (#224, VT-10).
     *
     * El vacío decía «un desafío nace al convertir una necesidad» y no ofrecía
     * por dónde. No hay «Crear desafío» a propósito: el API sí expone la
     * creación directa (`POST /challenges`, VT-M03-RF-003) pero el front no
     * tiene pantalla para ella —`createChallenge` no tiene llamadores—, y un
     * botón hacia un formulario que no existe sería peor que callar. La salida
     * lleva al camino que SÍ está construido de punta a punta: la lista de
     * necesidades, desde cuya ficha se convierte
     * (`POST /needs/:id/actions/convert`).
     *
     * Y sólo a quien puede convertir (`need.convert`). A los demás se les dice
     * QUIÉN lo hace, con las etiquetas del catálogo: un botón que termina en un
     * 403 es una promesa rota, y un vacío sin explicación es un callejón.
     */
    return (
      <EmptyState
        headingLevel={2}
        title="No hay desafíos en esta organización"
        description="Un desafío no se crea en blanco: nace al convertir una necesidad desde su ficha, y queda en borrador. Guardar no publica."
        nota={
          canConvert
            ? undefined
            : `Convierte necesidades en desafíos quien tiene rol de ${QUIEN_CONVIERTE} en esta organización.`
        }
      >
        {canConvert ? (
          <Link href="/needs" {...buttonLinkProps()}>
            Elegir una necesidad para convertir
          </Link>
        ) : null}
      </EmptyState>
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
      <table className={styles.table} aria-label="Desafíos">
        <thead>
          <tr>
            <CabeceraOrdenable clave="title" orden={orden} alternar={alternar}>
              Título
            </CabeceraOrdenable>
            <CabeceraOrdenable clave="status" orden={orden} alternar={alternar}>
              Estado
            </CabeceraOrdenable>
            <CabeceraOrdenable clave="priority" orden={orden} alternar={alternar}>
              Prioridad
            </CabeceraOrdenable>
            <CabeceraOrdenable clave="created" orden={orden} alternar={alternar}>
              Creado
            </CabeceraOrdenable>
            <th scope="col">Quién puede verlo</th>
          </tr>
        </thead>
        <tbody>
          {ordenadas.map((ch) => (
            <tr key={ch.id}>
              <td data-label="Título">
                <Link href={`/challenges/${ch.id}`} className={styles.titleLink}>
                  {ch.title || 'Sin título'}
                </Link>
                {/* 0081: un desafío de otra organización, enviado a la revisión
                    de admisibilidad de ésta, se nombra con quien lo presenta. */}
                {ch.ownedByActiveOrganization === false && (
                  <span className={styles.presentadoPor}>
                    Presentado por {ch.organizationName ?? 'otra organización'}
                    {ch.status === 'submitted' ? ' · Para revisar su admisibilidad' : ''}
                  </span>
                )}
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
                {/* De un desafío ajeno, «Privado» a secas sería falso: lo ve su
                    organización y, porque lo envió a revisión, también ésta. */}
                {/* Y de uno propio también, en cuanto deja de ser borrador: la
                    Secretaría Técnica lo lee desde que se envía y lo sigue
                    leyendo después de decidir. */}
                {ch.ownedByActiveOrganization === false
                  ? ch.visibility === 'private'
                    ? 'Su organización y quien revisa su admisibilidad'
                    : visibilityLabel(ch.visibility)
                  : quienVeElDesafio(ch)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
