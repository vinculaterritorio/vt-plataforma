/**
 * Indicadores del contexto — C-17. Snapshot operacional, no M10.
 */

'use client';

import { useEffect, useState } from 'react';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import { IndicatorCatalog } from '@/components/IndicatorCatalog';
import { IndicadoresPorTerritorio } from '@/components/IndicadoresPorTerritorio';
import { TableroDeRol } from '@/components/TableroDeRol';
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
import { PageHeader } from '@/components/PageHeader';
import { EmptyState } from '@vt/ui';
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
        <PageHeader
          titulo="Cifras de operación"
          bajada="Elige un contexto. Los números son de esa organización, no del ecosistema."
        />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <PageHeader
        organizacion={org.organizationName}
        titulo="Cifras de operación"
        bajada={
          <>
            Cifras de la organización seleccionada, actualizadas al consultarlas.
            {data?.propuesta ? ' Las fórmulas son propuestas pendientes de aprobación.' : ''}
            {' '}Describen actividad; no permiten atribuir resultados a la plataforma.
          </>
        }
      />

      <TableroDeRol />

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
        <EmptyState
          headingLevel={2}
          title="Todavía no hay cifras de operación"
          description={`No hay datos para ${conPunto(org.organizationName)}`}
        />
      ) : (
        <div className={listStyles.list}>
          <table className={listStyles.table} aria-label="Cifras de operación">
            <thead>
              <tr>
                <th scope="col">Indicador</th>
                <th scope="col">Valor</th>
                <th scope="col">Casos considerados</th>
                <th scope="col">Qué se contó</th>
              </tr>
            </thead>
            <tbody>
              {/* Sin códigos internos (M-03…) en UI: sólo el título en castellano.
                  m10-indicadores.spec.ts exige el nCelda visible. */}
              {filas.map((row) => (
                <tr key={row.id}>
                  <td data-label="Indicador">
                    {indicatorTitle(row.id)}
                    {row.propuesta ? ' (propuesta)' : ''}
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
