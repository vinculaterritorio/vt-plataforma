/**
 * Tablero ECharts de prácticas y tesis para `/internships`.
 */
'use client';

import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import type { EChartsOption } from 'echarts';
import { Select } from '@vt/ui';
import {
  obtenerAnaliticaPracticas,
  type TableroPracticas,
  type VentanaAnalitica,
} from '@/services/analytics';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';
import { EChart } from './charts/EChart';
import styles from './CifrasDelTerritorio.module.css';

const RECUENTO = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 });

export function TableroDePracticas() {
  const [ventana, setVentana] = useState<VentanaAnalitica>('12m');
  const [datos, setDatos] = useState<TableroPracticas | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let vivo = true;
    setCargando(true);
    obtenerAnaliticaPracticas({ ventana })
      .then((d) => {
        if (vivo) {
          setDatos(d);
          setFallo(null);
        }
      })
      .catch((err) => {
        if (vivo) {
          setFallo(detalleDelFallo(err));
          setDatos(null);
        }
      })
      .finally(() => {
        if (vivo) setCargando(false);
      });
    return () => {
      vivo = false;
    };
  }, [ventana]);

  const embudoOpt: EChartsOption | null = useMemo(() => {
    const embudo = datos?.embudo;
    if (!embudo || embudo.length === 0) return null;
    return {
      tooltip: { trigger: 'item' },
      series: [
        {
          type: 'funnel',
          sort: 'none',
          left: '4%',
          width: '72%',
          label: {
            show: true,
            position: 'inside',
            formatter: '{b}: {c}',
            overflow: 'truncate',
          },
          labelLine: { show: false },
          data: embudo.map((e) => ({ name: e.etapa, value: e.valor })),
        },
      ],
    };
  }, [datos]);

  const notasOpt: EChartsOption | null = useMemo(() => {
    const h = datos?.notas?.histograma;
    if (!h || h.length === 0) return null;
    return {
      tooltip: { trigger: 'axis' },
      legend: { data: ['Notas'], top: 0 },
      grid: { left: 48, right: 16, top: 40, bottom: 48 },
      xAxis: { type: 'category', data: h.map((x) => x.etiqueta) },
      yAxis: { type: 'value', minInterval: 1, name: 'Informes' },
      series: [{ name: 'Notas', type: 'bar', data: h.map((x) => x.cantidad) }],
    };
  }, [datos]);

  const horasOpt: EChartsOption | null = useMemo(() => {
    const h = datos?.horas?.histograma;
    if (!h || h.length === 0) return null;
    return {
      tooltip: { trigger: 'axis' },
      legend: { data: ['Horas'], top: 0 },
      grid: { left: 48, right: 16, top: 40, bottom: 48 },
      xAxis: { type: 'category', data: h.map((x) => x.etiqueta) },
      yAxis: { type: 'value', minInterval: 1, name: 'Informes' },
      series: [{ name: 'Horas', type: 'bar', data: h.map((x) => x.cantidad) }],
    };
  }, [datos]);

  if (cargando) return <Cargando />;
  if (fallo) {
    return (
      <FalloDeCarga
        que="No se pudo cargar la analítica de prácticas."
        detalle={fallo}
        onReintentar={() => setVentana((v) => v)}
      />
    );
  }
  // Un mock/intercept que responde `[]` no es un tablero: no tumbar /internships.
  if (!datos || Array.isArray(datos) || !Array.isArray(datos.embudo)) return null;

  return (
    <div className={styles.contenedor}>
      <div className={styles.filtros} role="group" aria-label="Filtros de prácticas">
        <Select
          id="practicas-ventana"
          label="Ventana"
          value={ventana}
          onChange={(e: ChangeEvent<HTMLSelectElement>) =>
            setVentana(e.target.value as VentanaAnalitica)
          }
          options={[
            { value: '3m', label: '3 meses' },
            { value: '6m', label: '6 meses' },
            { value: '12m', label: '12 meses' },
            { value: 'todo', label: 'Todo' },
          ]}
        />
      </div>

      <p className={styles.rotulo}>{datos.aviso}</p>

      <section aria-labelledby="practicas-kpis">
        <h2 id="practicas-kpis" className={styles.seccionTitulo}>
          Resumen de prácticas
        </h2>
        <ul className={styles.kpis}>
          {(datos.embudo ?? []).map((e) => (
            <li key={e.etapa} className={styles.kpi}>
              <h3>{e.etapa}</h3>
              <p className={styles.kpiValor}>{RECUENTO.format(e.valor)}</p>
            </li>
          ))}
          <li className={styles.kpi}>
            <h3>Tasa de término</h3>
            <p className={styles.kpiValor}>
              {datos.tasaTermino == null ? '—' : `${RECUENTO.format(datos.tasaTermino)} %`}
            </p>
          </li>
        </ul>
      </section>

      {embudoOpt && (
        <section aria-labelledby="practicas-embudo">
          <h2 id="practicas-embudo" className={styles.seccionTitulo}>
            Embudo de prácticas
          </h2>
          <EChart
            option={embudoOpt}
            ariaLabel="Embudo de ofertas, postulaciones, asignaciones y cierres"
            height={320}
          />
        </section>
      )}

      {notasOpt && (
        <section aria-labelledby="practicas-notas">
          <h2 id="practicas-notas" className={styles.seccionTitulo}>
            Distribución de notas
            {datos.notas.p50 != null
              ? ` (mediana ${RECUENTO.format(datos.notas.p50)}, p90 ${RECUENTO.format(datos.notas.p90 ?? 0)})`
              : ''}
          </h2>
          <EChart option={notasOpt} ariaLabel="Histograma de notas finales de prácticas" height={280} />
        </section>
      )}

      {horasOpt && (
        <section aria-labelledby="practicas-horas">
          <h2 id="practicas-horas" className={styles.seccionTitulo}>
            Distribución de horas
            {datos.horas.p50 != null
              ? ` (mediana ${RECUENTO.format(datos.horas.p50)} h)`
              : ''}
          </h2>
          <EChart option={horasOpt} ariaLabel="Histograma de horas asistidas en prácticas" height={280} />
        </section>
      )}
    </div>
  );
}

export default TableroDePracticas;
