/**
 * IndicadoresPorTerritorio — el desglose territorial de M-03 (#315).
 *
 * `GET /indicators/snapshot` servía `porTerritorio` desde #265 y ninguna
 * pantalla lo pintaba. Es M-03 —necesidades registradas en el mes— partido por
 * territorio, con la misma condición de PROPUESTA que el resto del snapshot.
 *
 * Lo único delicado es la celda sin número. El API agrupa los territorios que
 * quedan bajo el umbral k (P-16) y, cuando ni agrupados alcanzan k, manda
 * `total: null`. Eso NO es cero: hay necesidades y no se publica cuántas. Se
 * pinta «—» y se dice por qué con palabras, en la celda y en la nota, porque un
 * guion solo se lee como «sin datos».
 *
 * `umbral` viene del servidor. Aquí no se escribe ningún 5: si el API no lo
 * manda (uno anterior a #315), la explicación se da sin la cifra.
 *
 * Úsalo para el desglose del snapshot de `/indicators`. No lo uses para
 * comparar organizaciones entre sí: eso es `comparison` (RF-007) y tiene su
 * propia regla.
 */
import type { TerritorioDelSnapshot } from '@/services/indicators';
import listStyles from './NeedsList.module.css';
import styles from './IndicadoresPorTerritorio.module.css';

export function IndicadoresPorTerritorio({
  filas,
  umbral,
}: {
  filas: TerritorioDelSnapshot[];
  /** El k del servidor. Ausente = no se afirma ninguna cifra de umbral. */
  umbral?: number | undefined;
}) {
  const haySuprimida = filas.some((f) => f.total === null);
  const menosDe = typeof umbral === 'number' ? `menos de ${umbral}` : 'bajo el mínimo publicable';

  return (
    <section className={styles.seccion} aria-labelledby="por-territorio-titulo">
      <h2 id="por-territorio-titulo" className={styles.titulo}>
        M-03 · Necesidades registradas en el mes, por territorio · Propuesta
      </h2>
      <p className={styles.nota}>
        {typeof umbral === 'number'
          ? `Un territorio con menos de ${umbral} necesidades no se publica por separado: se agrupa con otros.`
          : 'Un territorio con muy pocas necesidades no se publica por separado: se agrupa con otros.'}
        {haySuprimida
          ? ` «—» significa que el grupo tiene ${menosDe} en total: hay necesidades, y no se dice cuántas. No es cero.`
          : ''}
      </p>

      {filas.length === 0 ? (
        <p className={styles.vacio}>Sin necesidades registradas en el mes.</p>
      ) : (
        <div className={listStyles.list}>
          <table className={listStyles.table}>
            <thead>
              <tr>
                <th scope="col">Territorio</th>
                <th scope="col">Necesidades del mes</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.territorio}>
                  <td data-label="Territorio">{f.territorio}</td>
                  <td data-label="Necesidades del mes">
                    {f.total === null ? (
                      <>
                        <span aria-hidden="true">—</span>{' '}
                        <span>({menosDe}; no se publica)</span>
                      </>
                    ) : (
                      f.total
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
