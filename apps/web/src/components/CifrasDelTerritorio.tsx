/**
 * Cifras del territorio — tablero ejecutivo con ECharts (GORE / admin).
 * Sin jerga interna; filtros de ventana, comuna y sector.
 */
'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { Eye, LogIn, MapPinned } from 'lucide-react';
import { EmptyState, Select, Skeleton, buttonLinkProps } from '@vt/ui';
import type { EChartsOption } from 'echarts';
import {
  obtenerAnaliticaTerritorio,
  type FiltrosAnalitica,
  type TableroTerritorio,
  type VentanaAnalitica,
} from '@/services/analytics';
import { getComunas, getSectoresDelCanal } from '@/services/territorio';
import { useClaveDeContexto } from '@/contexts/clave-de-contexto';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';
import { EChart } from './charts/EChart';
import styles from './CifrasDelTerritorio.module.css';

type Estado =
  | { tipo: 'cargando' }
  | { tipo: 'fallo'; detalle: string | null }
  | { tipo: 'sin_sesion' }
  | { tipo: 'sin_contexto' }
  | { tipo: 'no_observa'; mensaje: string | null }
  | { tipo: 'listo'; datos: TableroTerritorio };

const RECUENTO = new Intl.NumberFormat('es-CL', { maximumFractionDigits: 1 });

function variacionLegible(v: number | null): string {
  if (v == null) return 'sin base previa';
  const signo = v > 0 ? '+' : '';
  return `${signo}${RECUENTO.format(v)} % vs. mitad anterior`;
}

export function CifrasDelTerritorio() {
  const clave = useClaveDeContexto();
  const [estado, setEstado] = useState<Estado>({ tipo: 'cargando' });
  const [ventana, setVentana] = useState<VentanaAnalitica>('12m');
  const [comuna, setComuna] = useState('');
  const [sector, setSector] = useState('');
  const [comunas, setComunas] = useState<{ value: string; label: string }[]>([]);
  const [sectores, setSectores] = useState<{ value: string; label: string }[]>([]);

  useEffect(() => {
    getComunas()
      .then((lista) =>
        setComunas([
          { value: '', label: 'Todas las comunas' },
          ...lista.map((c) => ({ value: c.cut, label: c.nombre })),
        ]),
      )
      .catch(() => setComunas([{ value: '', label: 'Todas las comunas' }]));
    getSectoresDelCanal()
      .then((lista) =>
        setSectores([
          { value: '', label: 'Todos los sectores' },
          ...lista.map((s) => ({ value: s.code, label: s.name })),
        ]),
      )
      .catch(() => setSectores([{ value: '', label: 'Todos los sectores' }]));
  }, []);

  const cargar = useCallback(async () => {
    setEstado({ tipo: 'cargando' });
    const filtros: FiltrosAnalitica = {
      ventana,
      comuna: comuna || undefined,
      sector: sector || undefined,
    };
    try {
      const datos = await obtenerAnaliticaTerritorio(filtros);
      setEstado({ tipo: 'listo', datos });
    } catch (err: unknown) {
      const e = err as { status?: number; code?: string; message?: string };
      if (e?.status === 401) {
        setEstado({ tipo: 'sin_sesion' });
        return;
      }
      if (e?.status === 403 && e.code === 'VT_CONTEXT_INVALID') {
        setEstado({ tipo: 'sin_contexto' });
        return;
      }
      if (e?.status === 403) {
        setEstado({ tipo: 'no_observa', mensaje: e.message ?? null });
        return;
      }
      setEstado({ tipo: 'fallo', detalle: detalleDelFallo(err) });
    }
  }, [ventana, comuna, sector]);

  useEffect(() => {
    void cargar();
  }, [cargar, clave]);

  const serieOpt: EChartsOption | null = useMemo(() => {
    if (estado.tipo !== 'listo') return null;
    const s = estado.datos.serie;
    return {
      tooltip: { trigger: 'axis' },
      legend: { data: ['Necesidades', 'Desafíos'], top: 0, left: 'center' },
      grid: { left: 48, right: 16, top: 48, bottom: 56 },
      xAxis: { type: 'category', data: s.map((p) => p.periodo), axisLabel: { hideOverlap: true } },
      yAxis: { type: 'value', minInterval: 1 },
      series: [
        { name: 'Necesidades', type: 'line', smooth: true, data: s.map((p) => p.necesidades) },
        { name: 'Desafíos', type: 'bar', data: s.map((p) => p.desafios) },
      ],
    };
  }, [estado]);

  const embudoOpt: EChartsOption | null = useMemo(() => {
    if (estado.tipo !== 'listo') return null;
    const e = estado.datos.embudo;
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
          data: e.map((x) => ({ name: x.etapa, value: x.valor })),
        },
      ],
    };
  }, [estado]);

  const calorOpt: EChartsOption | null = useMemo(() => {
    if (estado.tipo !== 'listo') return null;
    const c = estado.datos.calor.slice(0, 40);
    const comunasU = [...new Set(c.map((x) => x.comuna))];
    const sectoresU = [...new Set(c.map((x) => x.sector))];
    const data = c.map((x) => [
      sectoresU.indexOf(x.sector),
      comunasU.indexOf(x.comuna),
      x.brecha,
    ]);
    return {
      tooltip: {
        formatter: (p: unknown) => {
          const v = p as { value?: number[] };
          const val = v.value ?? [0, 0, 0];
          return `${comunasU[val[1]!] ?? ''} × ${sectoresU[val[0]!] ?? ''}<br/>Índice de brecha: ${val[2]}`;
        },
      },
      grid: { left: 100, right: 24, top: 16, bottom: 96 },
      xAxis: { type: 'category', data: sectoresU, axisLabel: { rotate: 30, margin: 12 } },
      yAxis: { type: 'category', data: comunasU },
      visualMap: {
        min: 0,
        max: 100,
        calculable: true,
        orient: 'horizontal',
        left: 'center',
        bottom: 8,
        itemWidth: 12,
        itemHeight: 120,
      },
      series: [{ type: 'heatmap', data, label: { show: false } }],
    };
  }, [estado]);

  const calidadOpt: EChartsOption | null = useMemo(() => {
    if (estado.tipo !== 'listo') return null;
    const c = estado.datos.calidad;
    const etiquetasCortas = c.map((x) => {
      if (x.indicador.includes('comuna')) return 'Comuna';
      if (x.indicador.includes('sector')) return 'Sector';
      if (x.indicador.includes('urgencia')) return 'Urgencia';
      if (x.indicador.includes('Desafíos')) return 'Vínculo';
      if (x.indicador.includes('Capacidades')) return 'Taxonomía';
      return x.indicador;
    });
    return {
      tooltip: {
        trigger: 'axis',
        formatter: (params: unknown) => {
          const arr = params as { dataIndex?: number; value?: number | null }[];
          const i = arr[0]?.dataIndex ?? 0;
          const fila = c[i];
          if (!fila) return '';
          if (fila.sinRegistros || fila.porcentaje == null) {
            return `${fila.indicador}<br/>Sin registros`;
          }
          return `${fila.indicador}<br/>${fila.porcentaje} %`;
        },
      },
      grid: { left: 72, right: 16, top: 24, bottom: 24, containLabel: true },
      // Barras horizontales: en 390 px las etiquetas del eje no se pisan.
      yAxis: {
        type: 'category',
        data: etiquetasCortas,
        axisLabel: { interval: 0, width: 88, overflow: 'truncate' },
      },
      xAxis: { type: 'value', max: 100, axisLabel: { formatter: '{value} %' } },
      series: [
        {
          type: 'bar',
          data: c.map((x) => ({
            value: x.sinRegistros || x.porcentaje == null ? 0 : x.porcentaje,
            itemStyle: {
              color:
                x.sinRegistros || x.porcentaje == null
                  ? '#94a3b8'
                  : x.porcentaje >= 90
                    ? '#0f766e'
                    : x.porcentaje >= 70
                      ? '#b45309'
                      : '#b91c1c',
            },
          })),
        },
      ],
    };
  }, [estado]);

  if (estado.tipo === 'cargando') {
    return (
      <div className={styles.contenedor} aria-busy="true">
        <Cargando />
        <Skeleton height={48} />
        <Skeleton height={240} />
      </div>
    );
  }

  if (estado.tipo === 'sin_sesion') {
    return (
      <EmptyState
        headingLevel={2}
        icon={<LogIn aria-hidden />}
        title="Inicia sesión"
        description="Para ver las cifras del territorio necesitas una sesión activa."
      >
        <Link href="/login" {...buttonLinkProps({ variant: 'primary' })}>
          Ir al ingreso
        </Link>
      </EmptyState>
    );
  }

  if (estado.tipo === 'sin_contexto') {
    return (
      <EmptyState
        headingLevel={2}
        icon={<MapPinned aria-hidden />}
        title="Elige un contexto"
        description="Las cifras se calculan con el contexto activo del gobierno regional o de la plataforma."
      />
    );
  }

  if (estado.tipo === 'no_observa') {
    return (
      <EmptyState
        headingLevel={2}
        icon={<Eye aria-hidden />}
        title="Vista del gobierno regional"
        description={
          estado.mensaje ??
          'Esta vista es del gobierno regional que observa su región. Si tu organización debería tenerla, pídeselo a la administración de la plataforma.'
        }
      />
    );
  }

  if (estado.tipo === 'fallo') {
    return (
      <FalloDeCarga
        que="No se pudieron cargar las cifras del territorio."
        detalle={estado.detalle}
        onReintentar={() => void cargar()}
      />
    );
  }

  const { datos } = estado;
  const tiempoPrincipal = datos.tiempos[0];

  const histOpt: EChartsOption | null = tiempoPrincipal
    ? {
        tooltip: { trigger: 'axis' },
        grid: { left: 40, right: 16, top: 40, bottom: 40 },
        xAxis: {
          type: 'category',
          data: tiempoPrincipal.histograma.map((h) => h.etiqueta),
          name: 'Días',
        },
        yAxis: { type: 'value', name: 'Casos', minInterval: 1 },
        series: [
          {
            type: 'bar',
            data: tiempoPrincipal.histograma.map((h) => h.cantidad),
            markLine: {
              data: [
                ...(tiempoPrincipal.p50 != null
                  ? [{ xAxis: String(Math.round(tiempoPrincipal.p50)), name: 'p50', label: { formatter: 'p50' } }]
                  : []),
                ...(tiempoPrincipal.p90 != null
                  ? [{ xAxis: String(Math.round(tiempoPrincipal.p90)), name: 'p90', label: { formatter: 'p90' } }]
                  : []),
              ],
            },
          },
        ],
      }
    : null;

  return (
    <div className={styles.contenedor}>
      <div className={styles.filtros} role="group" aria-label="Filtros del tablero">
        <Select
          id="cifras-ventana"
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
        <Select
          id="cifras-comuna"
          label="Comuna"
          value={comuna}
          onChange={(e: ChangeEvent<HTMLSelectElement>) => setComuna(e.target.value)}
          options={comunas}
        />
        <Select
          id="cifras-sector"
          label="Sector"
          value={sector}
          onChange={(e: ChangeEvent<HTMLSelectElement>) => setSector(e.target.value)}
          options={sectores}
        />
      </div>

      <p className={styles.rotulo}>{datos.aviso}</p>

      <section aria-labelledby="kpis-titulo">
        <h2 id="kpis-titulo" className={styles.seccionTitulo}>
          Indicadores ejecutivos
        </h2>
        <ul className={styles.kpis}>
          {datos.kpis.map((k) => (
            <li key={k.id} className={styles.kpi}>
              <h3>{k.nombre}</h3>
              <p className={styles.kpiValor}>
                {RECUENTO.format(k.valor)}
                {k.unidad === '%' ? ' %' : ''}
              </p>
              <p className={styles.kpiVar}>{variacionLegible(k.variacionPct)}</p>
            </li>
          ))}
        </ul>
      </section>

      {serieOpt && (
        <section aria-labelledby="serie-titulo">
          <h2 id="serie-titulo" className={styles.seccionTitulo}>
            Evolución mensual
          </h2>
          <EChart option={serieOpt} ariaLabel="Serie temporal de necesidades y desafíos por mes" height={320} />
        </section>
      )}

      {embudoOpt && (
        <section aria-labelledby="embudo-titulo">
          <h2 id="embudo-titulo" className={styles.seccionTitulo}>
            Embudo de vinculación
          </h2>
          <EChart option={embudoOpt} ariaLabel="Embudo de conversión del ecosistema" height={360} />
        </section>
      )}

      {histOpt && (
        <section aria-labelledby="tiempos-titulo">
          <h2 id="tiempos-titulo" className={styles.seccionTitulo}>
            Tiempos de ciclo
          </h2>
          {datos.cuellosDeBotella[0] && (
            <p className={styles.avisoCuello}>
              Cuello de botella principal: {datos.cuellosDeBotella[0].etapa} (p90{' '}
              {RECUENTO.format(datos.cuellosDeBotella[0].p90)} días)
              {datos.cuellosDeBotella[0].superaHistorico ? ' — supera el doble de la mediana.' : '.'}
            </p>
          )}
          <EChart
            option={histOpt}
            ariaLabel="Histograma de días desde necesidad a desafío con referencias p50 y p90"
            height={300}
          />
        </section>
      )}

      {calorOpt && datos.calor.length > 0 && (
        <section aria-labelledby="calor-titulo">
          <h2 id="calor-titulo" className={styles.seccionTitulo}>
            Mapa de calor comuna × sector
          </h2>
          <EChart option={calorOpt} ariaLabel="Mapa de calor de brecha por comuna y sector" height={400} />
          <h3 className={styles.subTitulo}>Ranking de brecha</h3>
          <ol className={styles.ranking}>
            {datos.rankingBrecha.slice(0, 8).map((r) => (
              <li key={`${r.comuna}-${r.sector ?? ''}`}>
                {r.comuna}
                {r.sector ? ` · ${r.sector}` : ''}: índice {RECUENTO.format(r.indice)}
              </li>
            ))}
          </ol>
        </section>
      )}

      {calidadOpt && (
        <section aria-labelledby="calidad-titulo">
          <h2 id="calidad-titulo" className={styles.seccionTitulo}>
            Calidad de datos
          </h2>
          <EChart option={calidadOpt} ariaLabel="Completitud de campos clave en porcentaje" height={300} />
          {datos.alertas.length > 0 && (
            <ul className={styles.alertas}>
              {datos.alertas.map((a, i) => (
                <li key={`${a.tipo}-${i}`}>{a.mensaje}</li>
              ))}
            </ul>
          )}
        </section>
      )}

      {datos.priorizacion && datos.priorizacion.length > 0 && (
        <section aria-labelledby="prio-titulo">
          <h2 id="prio-titulo" className={styles.seccionTitulo}>
            Priorización de desafíos
          </h2>
          <table className={`${styles.tabla} ${styles.tablaPriorizacion}`}>
            <caption>Puntaje explicable por urgencia, antigüedad, beneficiarios y afinidad</caption>
            <thead>
              <tr>
                <th scope="col">Desafío</th>
                <th scope="col">Comuna</th>
                <th scope="col">Estado</th>
                <th scope="col">Puntaje</th>
              </tr>
            </thead>
            <tbody>
              {datos.priorizacion.slice(0, 10).map((p) => (
                <tr key={p.desafioId}>
                  <td>
                    <Link href={`/challenges/${p.desafioId}`}>{p.titulo ?? 'Desafío'}</Link>
                  </td>
                  <td>{p.comuna}</td>
                  <td>{p.estado}</td>
                  <td className={styles.cifra}>{RECUENTO.format(p.puntaje)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <details className={styles.nota}>
        <summary>Nota metodológica</summary>
        <p>
          Ventana en zona America/Santiago. Agregados internos sin ocultar celdas por umbral de
          privacidad (ese umbral se reserva a vistas públicas o comparativas de terceros). No se
          publican nombres de empresas.
        </p>
      </details>
    </div>
  );
}

export default CifrasDelTerritorio;
