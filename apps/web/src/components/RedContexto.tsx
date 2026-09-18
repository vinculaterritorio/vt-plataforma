/**
 * RedContexto — carga la red del contexto y monta el grafo y la coropleta.
 *
 * Separado de la pantalla para que la CARGA se pueda probar sin el Shell ni la
 * sesión: aquí vive el estado (cargando / error / datos) y los dos componentes
 * puros que lo pintan. La página sólo le pone la cabecera.
 *
 * El grafo desaparece cuando no hay vínculos —no hay nada que dibujar—, pero la
 * coropleta se queda: el país en cero también es información, y esconderla sería
 * el mismo defecto de «ausencia leída como dato» que el resto del producto evita.
 */
'use client';

import { useEffect, useState } from 'react';
import { getNetwork, type Red } from '@/services/network';
import { GrafoVinculos } from './GrafoVinculos';
import { CoropletaRegiones } from './CoropletaRegiones';
import styles from './RedContexto.module.css';

export function RedContexto() {
  const [red, setRed] = useState<Red | null>(null);
  const [error, setError] = useState<string | null>(null);
  // El puente entre grafo y coropleta: la región que se está señalando en
  // cualquiera de los dos. Vive aquí porque ninguno es dueño del otro.
  const [regionActiva, setRegionActiva] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const r = await getNetwork();
        if (vivo) setRed(r);
      } catch (e: unknown) {
        if (vivo) setError(e instanceof Error ? e.message : 'No se pudo cargar la red.');
      }
    })();
    return () => {
      vivo = false;
    };
  }, []);

  if (error) {
    return (
      <div className={styles.error} role="alert">
        {error}
      </div>
    );
  }

  if (!red) {
    return <div className={styles.cargando}>Cargando la red de vínculos…</div>;
  }

  // A escala nacional el backend recorta la red y lo declara (`truncado`). La
  // pantalla lo dice en vez de enseñar «una parte» como si fuera el todo.
  const recortada = red.truncado === true;

  return (
    <>
      {recortada && (
        <p role="status" className={styles.avisoTope}>
          Se muestran {red.edges.length} de {red.totalVinculos} vínculos. Afina el
          contexto para ver el resto.
        </p>
      )}
      <div className={styles.contenedor}>
      <section className={styles.panel} aria-labelledby="red-grafo-titulo">
        <h2 id="red-grafo-titulo" className={styles.subtitulo}>
          Vínculos
        </h2>
        <GrafoVinculos
          nodes={red.nodes}
          edges={red.edges}
          regionExterna={regionActiva}
          onRegionHover={setRegionActiva}
        />
      </section>
      <section className={styles.panel} aria-labelledby="red-mapa-titulo">
        <h2 id="red-mapa-titulo" className={styles.subtitulo}>
          Por región
        </h2>
        <CoropletaRegiones
          byRegion={red.byRegion}
          regionExterna={regionActiva}
          onRegionHover={setRegionActiva}
        />
      </section>
      </div>
    </>
  );
}
