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
 *
 * ──────────────────────────── LA COMPOSICIÓN, Y POR QUÉ SE PARECE A LA DEMO
 *
 * El 18-09-2026 el dueño pidió que esta pantalla se lea como «Chile Vinculado»,
 * la demo libre: las cifras arriba, EL TERRITORIO a la izquierda y LA RED a la
 * derecha en dos tarjetas, y abajo cuatro cifras que resumen lo que se mira. Se
 * replica la composición, la densidad y el orden de lectura; lo que NO se
 * replica es su paleta escrita a mano: aquí todo el color sale de tokens, y por
 * eso esta pantalla funciona igual en claro y en oscuro —cosa que la demo, con
 * su tema propio, no hacía—.
 *
 * Las cifras se CALCULAN de la misma `Red` que se pinta, nunca llegan aparte:
 * una cifra que no cuadra con el dibujo que tiene al lado es peor que no
 * ponerla, porque las dos se leen como la misma verdad.
 */
'use client';

import { useEffect, useMemo, useState } from 'react';
import { getNetwork, type Red } from '@/services/network';
import { GrafoVinculos } from './GrafoVinculos';
import { CoropletaRegiones } from './CoropletaRegiones';
import { crearCanon } from '@/lib/regionesChile';
import { getRegiones, type RegionDelCatalogo } from '@/services/territorio';
import styles from './RedContexto.module.css';

/** Una cifra de cabecera: número grande y etiqueta corta. */
function Cifra({ valor, etiqueta }: { valor: string; etiqueta: string }) {
  return (
    <li className={styles.cifra}>
      <span className={styles.cifraValor}>{valor}</span>
      <span className={styles.cifraEtq}>{etiqueta}</span>
    </li>
  );
}

/** Una tarjeta del pie: etiqueta, dato y una línea que lo explica. */
function Lectura({
  etiqueta,
  dato,
  sufijo,
  pie,
}: {
  etiqueta: string;
  dato: string;
  sufijo?: string;
  pie: string;
}) {
  return (
    <li className={styles.lectura}>
      <p className={styles.lecturaEtq}>{etiqueta}</p>
      <p className={styles.lecturaDato}>
        <strong className={styles.lecturaFuerte}>{dato}</strong>
        {sufijo ? <span className={styles.lecturaSufijo}>{sufijo}</span> : null}
      </p>
      <p className={styles.lecturaPie}>{pie}</p>
    </li>
  );
}

export function RedContexto() {
  const [red, setRed] = useState<Red | null>(null);
  /*
   * El catálogo del Estado, pedido al API. Las dieciséis regiones estaban
   * escritas a mano en el frontend y eran una segunda copia de la tabla
   * `region`; las segundas copias se desincronizan, y Chile ha creado regiones
   * dos veces en veinte años.
   */
  const [regiones, setRegiones] = useState<RegionDelCatalogo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // El puente entre grafo y coropleta: la región que se está señalando en
  // cualquiera de los dos. Vive aquí porque ninguno es dueño del otro.
  const [regionActiva, setRegionActiva] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        // Las dos a la vez: la pantalla no sirve sin ninguna de ellas.
        const [r, cat] = await Promise.all([getNetwork(), getRegiones()]);
        if (vivo) {
          setRed(r);
          setRegiones(cat);
        }
      } catch (e: unknown) {
        if (vivo) setError(e instanceof Error ? e.message : 'No se pudo cargar la red.');
      }
    })();
    return () => {
      vivo = false;
    };
  }, []);

  /*
   * Las cifras, derivadas de lo mismo que se dibuja.
   *
   * `regionesConRed` cuenta regiones que CANONIZAN y tienen al menos una
   * organización: las que no casan ninguna de las dieciséis no son una región
   * más, son «sin ubicar», y la coropleta ya las cuenta aparte.
   *
   * `densidad` es vínculos por organización, con un decimal. Con cero nodos no
   * se divide: se dice que no hay red, que es distinto de «densidad 0».
   */
  /** Un solo canonizador para toda la pantalla: dos serían dos verdades. */
  const canonRegion = useMemo(() => crearCanon(regiones ?? []), [regiones]);

  const cifras = useMemo(() => {
    if (!red) return null;
    const nConv = red.edges.filter((e) => e.tipo === 'convenio').length;
    const nProy = red.edges.length - nConv;

    /*
     * De los NODOS, y no de `byRegion`. Aqui habia una cifra que mentia.
     *
     * Son dos universos distintos y estaban bajo el mismo rotulo: `byRegion`
     * cuenta las organizaciones de TODA la plataforma --`organization` no tiene
     * RLS, es un directorio publico, comprobado en `pg_class`--, mientras que
     * los nodos son el ecosistema de quien mira, acotado por la RLS de
     * `agreement` y `project`.
     *
     * Medido en produccion el 21-09-2026, con cero vinculos y tres
     * organizaciones en Nuble, la pantalla decia a la vez:
     *
     *   0 ORGANIZACIONES · 0 VINCULOS · 1 REGION
     *   REGIONES CON RED 1/16 · de Arica a Magallanes
     *   y la coropleta pintando Nuble con 3
     *
     * Tres numeros que no pueden ser ciertos juntos. Una cifra que se llama
     * «regiones con red» tiene que contar regiones donde hay RED, no regiones
     * donde hay alguien registrado.
     *
     * La prueba vieja no lo veia porque su fixture daba `byRegion` identico a
     * las regiones de los nodos: pasaba con las dos derivaciones. El fixture
     * nuevo las separa, que es el unico sitio donde la diferencia existe.
     */
    const regionesConRed = new Set(
      red.nodes
        .map((n) => canonRegion(n.region))
        .filter((r): r is string => r != null),
    ).size;

    // La más conectada: grado por nodo, contando las dos puntas de cada arista.
    const grado = new Map<string, number>(red.nodes.map((n) => [n.id, 0]));
    for (const e of red.edges) {
      grado.set(e.desde, (grado.get(e.desde) ?? 0) + 1);
      grado.set(e.hasta, (grado.get(e.hasta) ?? 0) + 1);
    }
    let masConectada: { nombre: string; grado: number } | null = null;
    for (const n of red.nodes) {
      const g = grado.get(n.id) ?? 0;
      if (g > 0 && (masConectada === null || g > masConectada.grado)) {
        masConectada = { nombre: n.nombre, grado: g };
      }
    }

    return {
      nOrgs: red.nodes.length,
      nVinculos: red.edges.length,
      nConv,
      nProy,
      regionesConRed,
      masConectada,
      densidad: red.nodes.length > 0 ? red.edges.length / red.nodes.length : null,
    };
  }, [red, canonRegion]);

  if (error) {
    return (
      <div className={styles.error} role="alert">
        {error}
      </div>
    );
  }

  if (!red || !cifras || !regiones) {
    return <div className={styles.cargando}>Cargando la red de vínculos…</div>;
  }

  /*
   * ¿Vino recortada? Se DEDUCE, no se cree a un solo campo.
   *
   * `truncado` viaja opcional, y tratar «ausente» como «no recortada» convierte
   * cualquier campo que falte —una versión desplegada antes que la otra, un
   * serializador que lo pierda— en un corte mudo, que es justo lo que este aviso
   * existe para evitar. Así que también cuenta: si el total declarado es mayor
   * que las aristas que llegaron, faltan, diga lo que diga la bandera.
   */
  const recortada =
    red.truncado === true ||
    (typeof red.totalVinculos === 'number' && red.totalVinculos > red.edges.length);

  return (
    <>
      <ul className={styles.cifras} aria-label="Cifras de la red">
        <Cifra valor={String(cifras.nOrgs)} etiqueta="ORGANIZACIONES VINCULADAS" />
        <Cifra valor={String(cifras.nVinculos)} etiqueta="VÍNCULOS" />
        <Cifra valor={String(cifras.regionesConRed)} etiqueta="REGIONES CON RED" />
      </ul>

      {recortada && (
        <p role="status" className={styles.avisoTope}>
          Se muestran {red.edges.length} de {red.totalVinculos} vínculos. Afina el
          contexto para ver el resto.
        </p>
      )}

      <div className={styles.contenedor}>
        <section className={styles.panel} aria-labelledby="red-mapa-titulo">
          <header className={styles.panelCab}>
            <h2 id="red-mapa-titulo" className={styles.subtitulo}>
              El territorio
            </h2>
            {/*
              * Dice DE QUIEN es el territorio. La coropleta pinta `byRegion`, que
              * son todas las organizaciones de la plataforma; el grafo de al lado
              * pinta solo tu ecosistema. Sin este renglon las dos mitades de la
              * pantalla parecen hablar de lo mismo y se contradicen a la vista.
              */}
            <p className={styles.pista}>
              todas las de la plataforma · clic en una región
            </p>
          </header>
          <CoropletaRegiones
            byRegion={red.byRegion}
            umbral={red.umbralSmallN}
            regiones={regiones}
            regionExterna={regionActiva}
            onRegionHover={setRegionActiva}
          />
        </section>
        <section className={styles.panel} aria-labelledby="red-grafo-titulo">
          <header className={styles.panelCab}>
            <h2 id="red-grafo-titulo" className={styles.subtitulo}>
              La red
            </h2>
            <p className={styles.pista}>pasa el cursor · arrastra los nodos</p>
          </header>
          <GrafoVinculos
            nodes={red.nodes}
            edges={red.edges}
            canonRegion={canonRegion}
            regionExterna={regionActiva}
            onRegionHover={setRegionActiva}
            /*
             * La política viene del servidor (decisión 3 de ADR-075). Ausente es
             * `false`, que es su default: un API que no la manda —uno viejo, o
             * uno sin desplegar— deja el mapa hablando de dónde ESTÁ la gente,
             * que es lo que decía antes de existir esta decisión.
             */
            realzaCobertura={red.realzaCobertura ?? false}
          />
        </section>
      </div>

      <ul className={styles.lecturas} aria-label="Lectura de la red">
        <Lectura
          etiqueta="REGIONES CON RED"
          dato={String(cifras.regionesConRed)}
          sufijo="/ 16"
          pie="de Arica a Magallanes"
        />
        <Lectura
          etiqueta="CONVENIOS Y PROYECTOS"
          dato={String(cifras.nConv)}
          sufijo={`· ${cifras.nProy}`}
          pie="acuerdos formales y trabajos activos"
        />
        <Lectura
          etiqueta="ORGANIZACIÓN MÁS CONECTADA"
          dato={cifras.masConectada?.nombre ?? '—'}
          pie={
            cifras.masConectada
              ? `${cifras.masConectada.grado} ${
                  cifras.masConectada.grado === 1 ? 'vínculo' : 'vínculos'
                }`
              : 'sin vínculos que contar'
          }
        />
        <Lectura
          etiqueta="DENSIDAD DE LA RED"
          dato={cifras.densidad === null ? '—' : cifras.densidad.toFixed(1)}
          sufijo={cifras.densidad === null ? undefined : 'vínc/org'}
          pie={`${cifras.nVinculos} ${
            cifras.nVinculos === 1 ? 'vínculo' : 'vínculos'
          } entre ${cifras.nOrgs} ${cifras.nOrgs === 1 ? 'organización' : 'organizaciones'}`}
        />
      </ul>
    </>
  );
}
