/**
 * Tablero ECharts por rol (universidad / empresa) para `/indicators`.
 */
'use client';

import { useEffect, useMemo, useState, type ChangeEvent } from 'react';
import type { EChartsOption } from 'echarts';
import { Select } from '@vt/ui';
import {
  obtenerAnaliticaRol,
  type TableroRol,
  type VentanaAnalitica,
} from '@/services/analytics';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';
import { EChart } from './charts/EChart';
import styles from './CifrasDelTerritorio.module.css';

const RECUENTO = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 });

export function TableroDeRol() {
  const [ventana, setVentana] = useState<VentanaAnalitica>('12m');
  const [datos, setDatos] = useState<TableroRol | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let vivo = true;
    setCargando(true);
    obtenerAnaliticaRol({ ventana })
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

  const serieOpt: EChartsOption | null = useMemo(() => {
    const serie = datos?.serie;
    if (!serie || serie.length === 0) return null;
    return {
      tooltip: { trigger: 'axis' },
      legend: { data: ['Necesidades', 'Desafíos'], top: 0 },
      grid: { left: 48, right: 16, top: 48, bottom: 56 },
      xAxis: { type: 'category', data: serie.map((s) => s.periodo) },
      yAxis: { type: 'value', minInterval: 1 },
      series: [
        { name: 'Necesidades', type: 'line', data: serie.map((s) => s.necesidades) },
        { name: 'Desafíos', type: 'bar', data: serie.map((s) => s.desafios) },
      ],
    };
  }, [datos]);

  const embudoOpt: EChartsOption | null = useMemo(() => {
    const embudo = datos?.embudo;
    if (!embudo || embudo.length === 0) return null;
    return {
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

  const practicasOpt: EChartsOption | null = useMemo(() => {
    const p = datos?.practicas?.embudo;
    if (!p || p.length === 0) return null;
    return {
      tooltip: { trigger: 'item' },
      series: [
        {
          type: 'pie',
          radius: ['35%', '65%'],
          label: { formatter: '{b}: {c}' },
          data: p.map((x) => ({ name: x.etapa, value: x.valor })),
        },
      ],
    };
  }, [datos]);

  if (cargando) return <Cargando />;
  if (fallo) {
    return (
      <FalloDeCarga
        que="No se pudo cargar el tablero de tu organización."
        detalle={fallo}
        onReintentar={() => setVentana((v) => v)}
      />
    );
  }
  // Un mock/intercept que responde `[]` no es un tablero.
  if (!datos || Array.isArray(datos) || !Array.isArray(datos.kpis)) return null;

  const cap = datos.capacidadesVsDemanda;

  return (
    <div className={styles.contenedor}>
      <Select
        id="rol-ventana"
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
      <p className={styles.rotulo}>{datos.aviso}</p>

      <ul className={styles.kpis}>
        {datos.kpis.slice(0, 4).map((k) => (
          <li key={k.id} className={styles.kpi}>
            <h3>{k.nombre}</h3>
            <p className={styles.kpiValor}>
              {RECUENTO.format(k.valor)}
              {k.unidad === '%' ? ' %' : ''}
            </p>
          </li>
        ))}
      </ul>

      {cap && (
        <section aria-labelledby="cap-demanda">
          <h2 id="cap-demanda" className={styles.seccionTitulo}>
            Capacidades e invitaciones
          </h2>
          <ul className={styles.kpis}>
            <li className={styles.kpi}>
              <h3>Capacidades</h3>
              <p className={styles.kpiValor}>{cap.capacidades}</p>
            </li>
            <li className={styles.kpi}>
              <h3>Invitaciones recibidas</h3>
              <p className={styles.kpiValor}>{cap.invitacionesRecibidas}</p>
            </li>
            <li className={styles.kpi}>
              <h3>Aceptadas</h3>
              <p className={styles.kpiValor}>{cap.invitacionesAceptadas}</p>
            </li>
            <li className={styles.kpi}>
              <h3>Tiempo de respuesta (mediana)</h3>
              <p className={styles.kpiValor}>
                {cap.tiempoRespuestaP50 == null
                  ? '—'
                  : `${RECUENTO.format(cap.tiempoRespuestaP50)} días`}
              </p>
            </li>
          </ul>
        </section>
      )}

      {serieOpt && (
        <section aria-labelledby="serie-rol">
          <h2 id="serie-rol" className={styles.seccionTitulo}>
            Evolución
          </h2>
          <EChart option={serieOpt} ariaLabel="Evolución de necesidades y desafíos" height={280} />
        </section>
      )}

      {embudoOpt && (
        <section aria-labelledby="embudo-rol">
          <h2 id="embudo-rol" className={styles.seccionTitulo}>
            Embudo operativo
          </h2>
          <EChart option={embudoOpt} ariaLabel="Embudo operativo de la organización" height={320} />
        </section>
      )}

      {practicasOpt && (
        <section aria-labelledby="practicas-rol">
          <h2 id="practicas-rol" className={styles.seccionTitulo}>
            Prácticas
          </h2>
          <EChart option={practicasOpt} ariaLabel="Distribución de postulaciones a prácticas" height={280} />
        </section>
      )}

      {(datos.calidad?.length ?? 0) > 0 && (
        <section aria-labelledby="calidad-rol">
          <h2 id="calidad-rol" className={styles.seccionTitulo}>
            Calidad de datos
          </h2>
          <ul className={styles.alertas}>
            {datos.calidad!.map((c) => (
              <li key={c.indicador}>
                {c.indicador}:{' '}
                {c.sinRegistros || c.porcentaje == null
                  ? 'Sin registros'
                  : `${RECUENTO.format(c.porcentaje)} %`}
                {!c.sinRegistros && c.incompletos > 0
                  ? ` (${c.incompletos} incompletos)`
                  : ''}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
