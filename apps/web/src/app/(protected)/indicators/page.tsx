/**
 * Indicadores del contexto — C-17. Snapshot operacional, no M10.
 */

'use client';

import { useEffect, useState } from 'react';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import { IndicatorCatalog } from '@/components/IndicatorCatalog';
import { IndicadoresPorTerritorio } from '@/components/IndicadoresPorTerritorio';
import {
  formatIndicatorValue,
  getIndicatorSnapshot,
  indicatorTitle,
  indicatorExplanation,
  type IndicatorSnapshot,
} from '@/services/indicators';
import { conPunto } from '@/services/labels';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga, detalleDelFallo } from '@/components/FalloDeCarga';
import styles from '../needs/page.module.css';
import listStyles from '@/components/NeedsList.module.css';
import formStyles from '../needs/[id]/page.module.css';
import propio from './page.module.css';

export default function IndicatorsPage() {
  const { session, loading: sessionLoading } = useSession();
  const org = workingOrganization(session);
  const [data, setData] = useState<IndicatorSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  /**
   * La lectura falló. Es una RAMA, no un aviso encima (#310): antes se pintaba
   * el error y, debajo, la tabla con sus cabeceras y ninguna fila —que se lee
   * «esta organización no tiene cifras»—.
   */
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);
  /** Sube con «Reintentar»: vuelve a pedir la foto. */
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    if (!org) {
      setLoading(false);
      return;
    }
    (async () => {
      try {
        setLoading(true);
        setData(await getIndicatorSnapshot());
        setFallo(null);
      } catch (err) {
        setFallo({ detalle: detalleDelFallo(err) });
        setData(null);
      } finally {
        setLoading(false);
      }
    })();
  }, [org?.organizationId, intento]);

  // Sólo la PRIMERA carga de sesión tapa: cambiar de contexto no desmonta.
  if (sessionLoading && !session) {
    return <Cargando />;
  }

  const filas = data?.indicators ?? [];

  if (!org) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>Cifras de operación</h1>
        <p className={styles.subtitle}>
          Elige un contexto. Los números son de esa organización, no del
          ecosistema.
        </p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <p className={styles.breadcrumb}>{`${org.organizationName} · Cifras de operación`}</p>
        <h1 className={styles.title}>Cifras de operación</h1>
        <p className={formStyles.caption}>
          Cifras de la organización seleccionada, actualizadas al consultarlas.
          {data?.propuesta ? ' Las fórmulas son propuestas pendientes de aprobación.' : ''}
          {' '}Describen actividad; no permiten atribuir resultados a la plataforma.
        </p>
      </div>

      {/* Rama única: cargando / fallo / vacío / datos. Nunca dos a la vez. */}
      {loading ? (
        <Cargando>Cargando indicadores…</Cargando>
      ) : fallo ? (
        <FalloDeCarga
          que="No se pudieron cargar las cifras de operación."
          detalle={fallo.detalle}
          onReintentar={() => setIntento((n) => n + 1)}
        />
      ) : filas.length === 0 ? (
        <p className={formStyles.caption}>
          Todavía no hay cifras de operación para {conPunto(org.organizationName)}
        </p>
      ) : (
        <div className={listStyles.list}>
          <table className={listStyles.table}>
            <thead>
              <tr>
                <th scope="col">Indicador</th>
                <th scope="col">Valor</th>
                <th scope="col">Casos considerados</th>
                <th scope="col">Qué se contó</th>
              </tr>
            </thead>
            <tbody>
              {/* Se descarta la reescritura de celdas del remoto, que para las filas
                  con `propuesta` pintaba '—' en "n de celda" y 'N/D (propuesta)' en
                  "Valor". No es un riesgo, es rojo seguro: en snapshot.service.ts el
                  objeto `base` lleva `propuesta: true as const` (linea 58) y se hace
                  `...base` en los cinco indicadores (143,154,165,175,186), asi que
                  TODAS las filas son propuesta. m10-indicadores.spec.ts:59 exige
                  toHaveText(String(ind.nCelda)). Traia ademas color '#666' y
                  opacity 0.6 en estilo inline, que ni check-contrast.mjs ni el axe
                  de /indicators (tope: 0) saben mirar. */}
              {filas.map((row) => (
                <tr key={row.id}>
                  <td data-label="Indicador">
                    {row.id} · {indicatorTitle(row.id)}
                    {row.propuesta ? ' · Propuesta' : ''}
                  </td>
                  <td data-label="Valor">{formatIndicatorValue(row)}</td>
                  <td data-label="Casos considerados">{row.nCelda}</td>
                  <td data-label="Qué se contó">{indicatorExplanation(row.id)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* El desglose territorial de M-03 se servía desde #265 y ninguna pantalla
          lo pintaba (#315). Sólo cuando hay respuesta: sin ella no hay tabla
          vacía que se lea como «cero necesidades». */}
      {!loading && data?.porTerritorio && (
        <IndicadoresPorTerritorio
          filas={data.porTerritorio}
          umbral={data.umbralSmallN}
        />
      )}

      {/* Catalogo de M10. Va debajo y no en lugar de la tabla de arriba: son
          cosas distintas. Arriba, la foto de operacion calculada al vuelo;
          aqui, el catalogo con su estado de firma y las mediciones registradas,
          que es lo que RF-001 a RF-008 piden. */}
      <div className={`${styles.header} ${propio.catalogo}`}>
        <h2 className={styles.title}>Catálogo de indicadores</h2>
        {/* Cuántas están firmadas lo dice `IndicatorCatalog`, que es quien tiene
            los datos delante. Aquí estaba escrito a mano —«ninguna fórmula está
            firmada todavía»— y habría seguido diciéndolo después de la primera
            firma, contradiciendo a las tarjetas de debajo. */}
        <p className={formStyles.caption}>
          Las definiciones y lo que se ha medido de cada una.
        </p>
      </div>
      <IndicatorCatalog />
    </div>
  );
}
