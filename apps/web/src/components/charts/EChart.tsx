/**
 * Wrapper reutilizable de Apache ECharts (client-only, responsive, tema VT).
 */
'use client';

import { useEffect, useRef } from 'react';
import type { ECharts, EChartsOption } from 'echarts';
import styles from './EChart.module.css';

export interface EChartProps {
  option: EChartsOption;
  height?: number | string;
  className?: string;
  ariaLabel: string;
}

function esTemaOscuro(): boolean {
  if (typeof document === 'undefined') return false;
  const root = document.documentElement;
  return (
    root.getAttribute('data-theme') === 'dark' ||
    root.classList.contains('vt-theme-dark') ||
    root.dataset.vtTheme === 'dark'
  );
}

function colorSem(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

export function EChart({ option, height = 320, className, ariaLabel }: EChartProps) {
  const host = useRef<HTMLDivElement>(null);
  const chart = useRef<ECharts | null>(null);

  useEffect(() => {
    let cancelled = false;
    let ro: ResizeObserver | null = null;

    (async () => {
      const echarts = await import('echarts');
      if (cancelled || !host.current) return;

      const dark = esTemaOscuro();
      const texto = colorSem('--vt-sem-fg-default', dark ? '#e8e6e3' : '#1c1917');
      const borde = colorSem('--vt-sem-border-subtle', dark ? '#3f3a36' : '#d6d3d1');
      const fondo = colorSem('--vt-sem-bg-surface', dark ? '#1c1917' : '#ffffff');

      chart.current = echarts.init(host.current, dark ? 'dark' : undefined, {
        renderer: 'canvas',
      });

      const merged: EChartsOption = {
        backgroundColor: fondo,
        textStyle: { color: texto, fontFamily: 'inherit' },
        color: [
          colorSem('--vt-sem-brand-primary', '#0f766e'),
          colorSem('--vt-sem-fg-muted', '#78716c'),
          colorSem('--vt-sem-status-info', '#0369a1'),
          colorSem('--vt-sem-status-warning', '#b45309'),
          colorSem('--vt-sem-status-danger', '#b91c1c'),
        ],
        tooltip: {
          trigger: 'axis',
          backgroundColor: fondo,
          borderColor: borde,
          textStyle: { color: texto },
        },
        ...option,
      };
      chart.current.setOption(merged, true);

      ro = new ResizeObserver(() => {
        chart.current?.resize();
      });
      ro.observe(host.current);
    })();

    return () => {
      cancelled = true;
      ro?.disconnect();
      chart.current?.dispose();
      chart.current = null;
    };
  }, [option]);

  return (
    <div
      className={[styles.host, className].filter(Boolean).join(' ')}
      style={{ height: typeof height === 'number' ? `${height}px` : height }}
      role="img"
      aria-label={ariaLabel}
      ref={host}
    />
  );
}

export default EChart;
