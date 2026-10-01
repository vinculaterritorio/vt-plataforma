/**
 * Lista de proyectos — M05. Fila accionable = enlace real al título.
 *
 * Reutiliza `NeedsList.module.css` a propósito: la tabla de necesidades, la de
 * desafíos y ésta son la misma tabla con otras columnas, y duplicar la hoja
 * garantizaría que se separen en cuanto alguien toque una.
 *
 * El filtrado lo hace el API, no el navegador. Filtrar aquí mentiría en cuanto
 * la lista pasara de una página: diría «no hay proyectos en ejecución» habiendo
 * mirado sólo los primeros que llegaron.
 */

'use client';

import Link from 'next/link';
import { ListaCortada } from './ListaCortada';
import { TOPE_DEL_LISTADO } from '@/services/listado';
import { useEffect, useState } from 'react';
import { Input, Select } from '@vt/ui';
import { listProjects, type Project } from '@/services/projects';
import { PROJECT_STATUSES, projectStatusLabel } from '@/services/labels';
import { EmptyState } from '@vt/ui';
import { ListFilters } from './ListFilters';
import { Badge } from './Badge';
import { CabeceraOrdenable, puestoEnCiclo, useOrden, type ColumnaOrdenable } from './TablaOrdenable';
import styles from './NeedsList.module.css';
import { Cargando } from './Cargando';

/** Los estados en los que un proyecto está vivo; el resto se pinta apagado. */
const EN_MARCHA = new Set(['ejecucion', 'formulacion', 'aprobacion']);

type ColumnaDeProyectos = 'title' | 'status' | 'updated';

/**
 * El estado, por el orden del flujo (`PROJECT_STATUSES`, el del CHECK de 0012),
 * no por abecedario. Por defecto, «Última actividad, más reciente primero»: es
 * el `ORDER BY updated_at DESC` de `project.service.ts`.
 */
const COLUMNAS_DE_PROYECTOS: Record<ColumnaDeProyectos, ColumnaOrdenable<Project>> = {
  title: { valor: (p) => p.title },
  status: { valor: (p) => puestoEnCiclo(PROJECT_STATUSES, p.status) },
  updated: { valor: (p) => new Date(p.updatedAt).getTime(), primera: 'desc' },
};

export function ProjectsList() {
  const [rows, setRows] = useState<Project[]>([]);
  /** Cuantos hay en total, CON el filtro puesto. `null` es «no lo se». */
  const [totalProyectos, setTotalProyectos] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const { filas: ordenadas, orden, alternar } = useOrden(rows, COLUMNAS_DE_PROYECTOS, {
    clave: 'updated',
    direccion: 'desc',
  });

  useEffect(() => {
    let vigente = true;
    (async () => {
      try {
        setLoading(true);
        const { proyectos: filas, total } = await listProjects({ status, q });
        // Una respuesta que llega tarde no debe pisar a una más nueva: entre
        // dos teclas se disparan dos consultas y no siempre vuelven en orden.
        if (!vigente) return;
        setRows(filas);
        setTotalProyectos(total);
        setError(null);
      } catch (err) {
        if (!vigente) return;
        // «No pudimos preguntarlo» no es «no tienes ninguno». Confundirlas hace
        // que alguien cree un proyecto que ya existía.
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudieron cargar los proyectos. Revisa tu conexión e intenta de nuevo.',
        );
        setRows([]);
      } finally {
        if (vigente) setLoading(false);
      }
    })();
    return () => {
      vigente = false;
    };
  }, [status, q]);

  const filtrando = status !== '' || q !== '';

  const filtros = (
    <ListFilters etiqueta="Filtros de proyectos">
      <Select
        id="filtro-estado"
        label="Estado"
        size="compact"
        value={status}
        onChange={(e) => setStatus(e.target.value)}
        options={[
          // «Todos» vale cadena vacía y el servicio no la manda: el API responde
          // 400 a un estado que no existe, y "" no existe.
          { value: '', label: 'Todos' },
          ...PROJECT_STATUSES.map((s) => ({ value: s, label: projectStatusLabel(s) })),
        ]}
      />
      <Input
        id="filtro-texto"
        label="Buscar"
        type="search"
        size="compact"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
    </ListFilters>
  );

  let cuerpo: React.ReactNode;

  if (loading) {
    cuerpo = <Cargando>Cargando proyectos…</Cargando>;
  } else if (error) {
    cuerpo = (
      <div className={styles.error} role="alert">
        {error}
      </div>
    );
  } else if (rows.length === 0) {
    // Con filtro puesto se dice otra cosa: «no hay proyectos» a secas hace que
    // alguien cree uno que ya existe en otro estado.
    /*
     * El `EmptyState` de `@vt/ui`, que estaba construido y con CERO consumidores
     * mientras trece pantallas escribían su propio vacío a mano. Trae `role="status"`
     * —que este bloque no tenía, así que el cambio no se anunciaba a quien usa
     * lector de pantalla— y la jerarquía correcta: el motivo es un encabezado,
     * no un párrafo suelto en negrita.
     */
    cuerpo = filtrando ? (
      <EmptyState
        headingLevel={2}
        title="Ningún proyecto coincide con ese filtro"
        description="Prueba con «Todos» en Estado, o borra el texto de búsqueda."
      />
    ) : (
      /*
       * SIN BOTÓN, y ésa es la corrección del 15-09-2026.
       *
       * «Crear un proyecto» ya vive en la cabecera de la pantalla
       * (`projects/page.tsx`). Con el listado vacío salían los DOS, uno encima
       * del otro, para la misma acción y con el mismo rótulo: quien mira no
       * puede saber si hacen lo mismo, y el ojo tiene que decidir dos veces lo
       * que ya estaba decidido. El vacío dice dónde está la acción; no la
       * duplica.
       */
      <EmptyState
        headingLevel={2}
        title="No hay proyectos en esta organización"
        description="Un proyecto nace de un desafío o se crea directamente con «Crear un proyecto», arriba. Empieza en revisión y avanza por el flujo hasta el cierre."
      />
    );
  } else {
    cuerpo = (
      <>
      <ListaCortada mostradas={rows.length} total={totalProyectos} tope={TOPE_DEL_LISTADO} />
      <table className={styles.table} aria-label="Proyectos">
        <thead>
          <tr>
            <CabeceraOrdenable clave="title" orden={orden} alternar={alternar}>
              Título
            </CabeceraOrdenable>
            <CabeceraOrdenable clave="status" orden={orden} alternar={alternar}>
              Estado
            </CabeceraOrdenable>
            <CabeceraOrdenable clave="updated" orden={orden} alternar={alternar}>
              Última actividad
            </CabeceraOrdenable>
          </tr>
        </thead>
        <tbody>
          {ordenadas.map((p) => (
            <tr key={p.id}>
              <td data-label="Título">
                <Link href={`/projects/${p.id}`} className={styles.titleLink}>
                  {p.title || 'Sin título'}
                </Link>
              </td>
              <td data-label="Estado">
                <Badge status={EN_MARCHA.has(p.status) ? 'converted' : 'draft'}>
                  {projectStatusLabel(p.status)}
                </Badge>
              </td>
              <td data-label="Última actividad" className={styles.date}>
                {new Date(p.updatedAt).toLocaleDateString('es-CL', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                })}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </>
    );
  }

  return (
    <div className={styles.list}>
      {filtros}
      {cuerpo}
    </div>
  );
}
