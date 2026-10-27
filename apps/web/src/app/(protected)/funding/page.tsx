/**
 * Financiamiento y fomento — M13. La pantalla del CATÁLOGO.
 *
 * ─── Por qué existe ─────────────────────────────────────────────────────────
 *
 * RF-004 «Buscar convocatorias» tenía endpoint (`GET /funding/calls`) y función
 * de servicio (`listCalls`), y no había ninguna pantalla que la llamara ni ruta
 * `/funding`. El único sitio donde M13 asomaba era dentro de la ficha de un
 * proyecto, que sirve para «qué pasa con ESTE proyecto» y no para «qué hay
 * abierto ahora mismo», que es la pregunta de RF-004.
 *
 * Y RF-001 «Mantener fuentes de financiamiento» directamente no se podía hacer
 * por ninguna vía del producto: hasta la migración 0023 las tres tablas del
 * catálogo sólo tenían GRANT SELECT y no existía ruta de alta.
 *
 * ─── Quién mantiene qué ─────────────────────────────────────────────────────
 *
 * El catálogo lo ven TODAS las organizaciones —una convocatoria de CORFO no es
 * información de nadie— y lo mantiene sólo `gestor_regional`: la Secretaría
 * Técnica, que es regional y no pertenece a ninguna de las organizaciones que
 * postulan. Si escribiera una cualquiera, estaría cambiando lo que ven todas.
 *
 * Que aquí se escondan los formularios NO es el control: el control es el 403
 * del API (`exigirQuienMantieneElCatalogo` en funding.service.ts, probado por
 * los dos lados). Esconder un botón sólo evita ofrecer algo que va a fallar.
 */

'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ListaCortada } from '@/components/ListaCortada';
import { TOPE_DEL_LISTADO } from '@/services/listado';
import Link from 'next/link';
import { Button, EmptyState, Input, RequiredLegend, Select } from '@vt/ui';
import {
  MIN_NOMBRE_FINANCIAMIENTO,
  TIPO_QUE_MANTIENE_EL_CATALOGO_DE_FINANCIAMIENTO,
} from '@vt/contracts';
import { Megaphone } from 'lucide-react';
import { useSession } from '@/contexts/SessionContext';
import {
  listCalls,
  listSources,
  listInstruments,
  createSource,
  updateSource,
  createInstrument,
  createCall,
  updateCall,
  updateInstrument,
  formatDay,
  FUNDING_SOURCE_KINDS,
  ROL_QUE_MANTIENE_EL_CATALOGO,
  type FundingCall,
  type FundingSource,
  type FundingInstrument,
} from '@/services/funding';
import { ListFilters } from '@/components/ListFilters';
import { PageHeader } from '@/components/PageHeader';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga, detalleDelFallo } from '@/components/FalloDeCarga';
import styles from '../needs/page.module.css';
import lista from '@/components/NeedsList.module.css';
import propio from '@/components/ChallengeMatching.module.css';
import mio from '@/components/ProjectFunding.module.css';

const hoy = () => {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${String(d.getDate()).padStart(2, '0')}`;
};

/*
 * #314 CONTRA O1. La fecha de comprobación ya no se precarga al corregir: es
 * lo que renueva el sello, y puesta sola lo renovaba sin que nadie hubiera
 * vuelto a mirar la página oficial. Sólo es obligatoria si cambia lo
 * publicado; el API exige además que sea posterior a la vigente o de hoy.
 */
const NOTA_SELLO =
  'Escribe el día en que miraste la página oficial sólo si la miraste ahora. Si cambias la dirección o lo publicado, es obligatorio: tiene que ser posterior a la comprobación anterior, o de hoy.';
const AVISO_SELLO = (que: string) =>
  `Cambiaste ${que}: escribe en «Comprobado el» el día en que miraste la nueva publicación. Sin esa fecha, el catálogo seguiría diciendo que se comprobó algo que nadie miró.`;

const TIPOS = FUNDING_SOURCE_KINDS.map((k) => ({ value: k, label: k }));

export default function FundingPage() {
  const { session, loading: sessionLoading } = useSession();
  const rol = session?.activeContext?.role;
  const tipoOrg = session?.activeContext?.organizationKind;
  // #342: mantener el catálogo exige gestor_regional Y que la organización sea
  // la Secretaría Técnica (`operador`). Un organismo del Estado (I-3) o una
  // universidad no lo mantiene aunque tenga gestor regional.
  const mantieneElCatalogo =
    rol === ROL_QUE_MANTIENE_EL_CATALOGO &&
    tipoOrg === TIPO_QUE_MANTIENE_EL_CATALOGO_DE_FINANCIAMIENTO;

  const [convocatorias, setConvocatorias] = useState<FundingCall[]>([]);

  /** Cuantas hay en total. `null` es «no lo se», y no es cero. */

  const [totalConvocatorias, setTotalConvocatorias] = useState<number | null>(null);
  const [fuentes, setFuentes] = useState<FundingSource[]>([]);
  const [instrumentos, setInstrumentos] = useState<FundingInstrument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /**
   * El catálogo no se pudo leer. Es una RAMA, no un aviso encima (#310): antes
   * se pintaban a la vez el error y «No hay convocatorias que coincidan», y la
   * segunda frase afirmaba algo del catálogo que nadie había podido leer.
   * `error` queda para lo que falla al GUARDAR, que sí va arriba con el foco.
   */
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  /*
   * Reparo de QA (29-09): el aviso de error vive arriba, bajo el encabezado, y
   * el alta de convocatoria está al pie. Un envío forzado por debajo del mínimo
   * pintaba la alerta fuera de la vista: quien pulsó no veía nada. Se lleva el
   * foco a la alerta —que además la trae a la vista— sin animar el
   * desplazamiento (CLAUDE.md §Movimiento).
   */
  const errorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!error) return;
    errorRef.current?.scrollIntoView?.({ block: 'nearest' });
    errorRef.current?.focus();
  }, [error]);
  const [guardando, setGuardando] = useState(false);

  // RF-004. `soloAbiertas` arranca en true porque la pregunta habitual es «a qué
  // puedo postular hoy»; el resto del catálogo sigue a un clic, y hace falta:
  // una convocatoria cerrada explica a qué se postuló el año pasado.
  const [busqueda, setBusqueda] = useState('');
  const [consulta, setConsulta] = useState('');
  const [soloAbiertas, setSoloAbiertas] = useState(true);

  /**
   * Qué formulario está abierto: 'fuente' | 'instrumento' | 'convocatoria' |
   * `editar:<id>` (convocatoria) | `instrumento:<id>` (corregir un instrumento).
   */
  const [abierto, setAbierto] = useState<string | null>(null);

  const [nombre, setNombre] = useState('');
  const [tipo, setTipo] = useState<string>(FUNDING_SOURCE_KINDS[0]);
  const [url, setUrl] = useState('');
  const [verificadaEl, setVerificadaEl] = useState(hoy());
  const [fuenteElegida, setFuenteElegida] = useState('');
  const [instrumentoElegido, setInstrumentoElegido] = useState('');
  const [abre, setAbre] = useState('');
  const [cierra, setCierra] = useState('');
  const [monto, setMonto] = useState('');
  const [descripcion, setDescripcion] = useState('');

  const recargar = useCallback(async () => {
    const [c, f, i] = await Promise.all([
      listCalls(consulta || undefined, soloAbiertas),
      listSources(),
      listInstruments(),
    ]);
    setConvocatorias(c.convocatorias);
    setTotalConvocatorias(c.total);
    setFuentes(f);
    setInstrumentos(i);
  }, [consulta, soloAbiertas]);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      await recargar();
      setError(null);
      setFallo(null);
    } catch (err) {
      setFallo({ detalle: detalleDelFallo(err) });
    } finally {
      setLoading(false);
    }
  }, [recargar]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  /*
   * #314 CONTRA O4: el foco. Al abrir «Corregir» el botón se desmonta, y al
   * guardar se desmonta el formulario: en los dos casos el foco caía en BODY y
   * quien navega con teclado tenía que volver a empezar desde arriba. Se pide
   * aquí el id del elemento que debe recibirlo y se lo da el primer render en
   * que existe. El error ya lleva el foco a su alerta (`errorRef`).
   */
  const [enfocar, setEnfocar] = useState<string | null>(null);
  useEffect(() => {
    if (!enfocar) return;
    const el = document.getElementById(enfocar);
    if (el) {
      el.focus();
      setEnfocar(null);
    }
  });

  const accion = async (fn: () => Promise<unknown>, exito: string, volverA?: string) => {
    setError(null);
    setAviso(null);
    setGuardando(true);
    try {
      await fn();
      await recargar();
      setAbierto(null);
      setAviso(exito);
      if (volverA) setEnfocar(volverA);
    } catch (err) {
      // El API explica la regla —de quién es el catálogo, por qué no vale una
      // fecha futura— mejor de lo que puede hacerlo esta pantalla.
      setError(err instanceof Error ? err.message : 'No se pudo guardar.');
    } finally {
      setGuardando(false);
    }
  };

  const instrumentosDeLaFuente = useMemo(
    () => (fuenteElegida ? instrumentos.filter((i) => i.sourceId === fuenteElegida) : instrumentos),
    [instrumentos, fuenteElegida],
  );

  // Sólo la PRIMERA carga de sesión tapa: cambiar de contexto no desmonta.
  if (sessionLoading && !session) return <Cargando />;

  /*
   * El mismo mínimo que el API (`exigirNombre` en funding.service.ts), leído del
   * contrato compartido (#277). Los tres altas del catálogo comparten el campo
   * `nombre`; con el botón encendido desde el primer carácter, «AB» viajaba y
   * volvía en 400.
   */
  const nombreCorto = nombre.trim().length < MIN_NOMBRE_FINANCIAMIENTO;
  const avisarNombreCorto = (que: string) =>
    setError(
      `${que} necesita un nombre de al menos ${MIN_NOMBRE_FINANCIAMIENTO} caracteres. Escríbelo más largo y vuelve a añadirlo.`,
    );
  const notaNombre = (id: string, que: string) =>
    nombreCorto && (
      <p id={id} className={propio.meta}>
        Escribe un nombre de al menos {MIN_NOMBRE_FINANCIAMIENTO} caracteres para poder
        añadir {que}.
      </p>
    );

  return (
    <div className={styles.page}>
      {/*
        * Sin línea de sitio: el catálogo es común a todas las organizaciones
        * —lo dice la propia bajada— así que escribir el nombre de una arriba
        * prometería un alcance que la pantalla no tiene. Es el mismo criterio
        * que en el directorio de organizaciones.
        */}
      <PageHeader
        titulo="Convocatorias"
        bajada={
          <>
            El catálogo es común a todas las organizaciones y lo mantiene la
            Secretaría Técnica regional. Cada fila lleva la dirección oficial donde
            se publicó y la fecha en que se comprobó:{' '}
            <strong>sin eso sería un rumor</strong>.
          </>
        }
      />

      {error && (
        <div ref={errorRef} tabIndex={-1} className={styles.error} role="alert">
          {error}
        </div>
      )}
      {aviso && (
        <p className={propio.aviso} role="status">
          {aviso}
        </p>
      )}

      {/* RF-004 */}
      <ListFilters
        etiqueta="Filtros del catálogo de convocatorias"
        onSubmit={(e) => {
          e.preventDefault();
          setConsulta(busqueda.trim());
        }}
        acciones={
          <>
            <Button type="submit" variant="secondary">
              Buscar
            </Button>
            <Button
              type="button"
              variant="tertiary"
              aria-pressed={soloAbiertas}
              onClick={() => setSoloAbiertas((v) => !v)}
            >
              {soloAbiertas ? 'Viendo sólo abiertas' : 'Viendo todas'}
            </Button>
          </>
        }
      >
        <Input
          id="buscar-convocatoria"
          label="Buscar por convocatoria o instrumento"
          type="search"
          size="compact"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Capital Semilla, Voucher…"
        />
      </ListFilters>

      {/* Rama única: cargando / fallo / vacío / datos. Nunca dos a la vez. */}
      {loading ? (
        <Cargando>Cargando convocatorias…</Cargando>
      ) : fallo ? (
        <FalloDeCarga
          que="No se pudo cargar el catálogo de convocatorias."
          detalle={fallo.detalle}
          onReintentar={() => void cargar()}
        />
      ) : convocatorias.length === 0 ? (
        <EmptyState
          headingLevel={2}
          icon={<Megaphone aria-hidden="true" focusable="false" />}
          title="No hay convocatorias que coincidan"
          description={
            soloAbiertas
              ? 'Puede que las haya cerradas: pulsa «Viendo sólo abiertas» para ver también las que ya cerraron.'
              : 'El catálogo está vacío o la búsqueda no encuentra nada. Prueba con una palabra suelta.'
          }
        >
          <Link href="/projects" className={lista.titleLink}>
            Ver proyectos
          </Link>
        </EmptyState>
      ) : (
        <>
        <ListaCortada mostradas={convocatorias.length} total={totalConvocatorias} tope={TOPE_DEL_LISTADO} />
        <ul className={propio.lista}>
          {convocatorias.map((c) => (
            <li key={c.id} className={propio.fila} data-testid={`call-${c.id}`}>
              <span className={propio.texto}>
                <span className={propio.titulo}>{c.name}</span>
                {/* RF-002. Instrumento y fuente, siempre: «Capital Semilla» sin
                    decir de quién es el dinero no sirve para decidir. */}
                <span className={propio.meta}>
                  {c.instrumentName ?? 'Sin instrumento'}
                  {c.sourceName ? ` · ${c.sourceName}` : ''}
                  {c.sourceKind ? ` (${c.sourceKind})` : ''}
                </span>
                <span className={propio.meta}>
                  {c.opensOn ? `Abre el ${formatDay(c.opensOn)}` : 'Sin fecha de apertura'}
                  {' · '}
                  {c.closesOn ? `cierra el ${formatDay(c.closesOn)}` : 'sin fecha de cierre'}
                  {c.amountMax
                    ? ` · hasta ${c.amountMax.toLocaleString('es-CL')} ${c.currency}`
                    : ''}
                </span>
                {/* RF-003 */}
                <span className={propio.meta}>
                  <a
                    href={c.officialUrl}
                    target="_blank"
                    rel="noreferrer"
                    className={lista.titleLink}
                  >
                    Bases oficiales
                  </a>
                  {` · comprobadas el ${formatDay(c.verifiedOn)}`}
                </span>

                {mantieneElCatalogo && abierto === `editar:${c.id}` && (
                  <form
                    className={propio.formulario}
                    aria-label={`Corregir la convocatoria ${c.name}`}
                    onSubmit={(e) => {
                      e.preventDefault();
                      const cambia =
                        abre !== (c.opensOn ?? '') ||
                        cierra !== (c.closesOn ?? '') ||
                        url.trim() !== c.officialUrl;
                      if (cambia && !verificadaEl) {
                        return setError(AVISO_SELLO('las fechas o las bases de la convocatoria'));
                      }
                      void accion(
                        () =>
                          updateCall(c.id, {
                            opensOn: abre || null,
                            closesOn: cierra || null,
                            officialUrl: url.trim(),
                            ...(verificadaEl ? { verifiedOn: verificadaEl } : {}),
                          }),
                        'Convocatoria corregida. Ya la ve todo el ecosistema.',
                        `corregir-convocatoria-${c.id}`,
                      );
                    }}
                  >
                    <RequiredLegend />
                    <Input
                      id={`editar-abre-${c.id}`}
                      label="Abre el"
                      type="date"
                      value={abre}
                      onChange={(e) => setAbre(e.target.value)}
                    />
                    <Input
                      id={`editar-cierra-${c.id}`}
                      label="Cierra el"
                      type="date"
                      value={cierra}
                      onChange={(e) => setCierra(e.target.value)}
                    />
                    <Input
                      id={`editar-url-${c.id}`}
                      label="Bases oficiales"
                      type="url"
                      value={url}
                      onChange={(e) => setUrl(e.target.value)}
                      required
                    />
                    <Input
                      id={`editar-verificado-${c.id}`}
                      label="Comprobado el"
                      type="date"
                      value={verificadaEl}
                      onChange={(e) => setVerificadaEl(e.target.value)}
                      required={
                        abre !== (c.opensOn ?? '') ||
                        cierra !== (c.closesOn ?? '') ||
                        url.trim() !== c.officialUrl
                      }
                      aria-describedby={`editar-verificado-nota-${c.id}`}
                    />
                    <p id={`editar-verificado-nota-${c.id}`} className={propio.meta}>
                      {NOTA_SELLO}
                    </p>
                    <div className={propio.acciones}>
                      <Button type="submit" disabled={guardando}>
                        Guardar
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          setAbierto(null);
                          setEnfocar(`corregir-convocatoria-${c.id}`);
                        }}
                      >
                        Cancelar
                      </Button>
                    </div>
                  </form>
                )}
              </span>

              <span className={propio.acciones}>
                {mantieneElCatalogo && abierto !== `editar:${c.id}` && (
                  <Button
                    type="button"
                    variant="secondary"
                    id={`corregir-convocatoria-${c.id}`}
                    aria-label={`Corregir la convocatoria ${c.name}`}
                    onClick={() => {
                      setAbierto(`editar:${c.id}`);
                      setAbre(c.opensOn ?? '');
                      setCierra(c.closesOn ?? '');
                      setUrl(c.officialUrl);
                      // CONTRA O1: sin precargar. Una fecha puesta sola renovaba
                      // el sello sin que nadie hubiera vuelto a mirar la página.
                      setVerificadaEl('');
                      setEnfocar(`editar-abre-${c.id}`);
                    }}
                  >
                    Corregir
                  </Button>
                )}
              </span>
            </li>
          ))}
        </ul>
        </>
      )}

      {/* ------------------------------------------------------- RF-001 */}
      {/* Sin haber podido leer el catálogo no se ofrece mantenerlo: los
          desplegables de fuente e instrumento saldrían vacíos, como si no
          existiera ninguno. */}
      {fallo ? null : mantieneElCatalogo ? (
        <section className={mio.bloqueAccion} aria-label="Mantener el catálogo">
          <h2 className={styles.title}>Mantener el catálogo</h2>
          <p className={propio.aviso}>
            Lo que se dé de alta aquí lo verán todas las organizaciones. Toda fila
            necesita la dirección oficial y la fecha en que se comprobó; una fecha
            en el futuro se rechaza, porque nadie comprobó mañana.
          </p>

          {abierto === 'fuente' ? (
            <form
              className={propio.formulario}
              onSubmit={(e) => {
                e.preventDefault();
                if (nombreCorto) return avisarNombreCorto('La fuente');
                void accion(
                  () =>
                    createSource({
                      name: nombre.trim(),
                      kind: tipo,
                      officialUrl: url.trim(),
                      verifiedOn: verificadaEl,
                    }),
                  'Fuente dada de alta.',
                );
              }}
            >
              <RequiredLegend />
              <Input
                id="fuente-nombre"
                label="Nombre de la fuente"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="CORFO, ANID, SERCOTEC…"
                required
                aria-describedby={nombreCorto ? 'fuente-nombre-motivo' : undefined}
              />
              <Select
                id="fuente-tipo"
                label="Tipo"
                value={tipo}
                onChange={(e) => setTipo(e.target.value)}
                options={TIPOS}
              />
              <Input
                id="fuente-url"
                label="Página oficial"
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                required
              />
              <Input
                id="fuente-verificada"
                label="Comprobada el"
                type="date"
                value={verificadaEl}
                onChange={(e) => setVerificadaEl(e.target.value)}
                required
              />
              {notaNombre('fuente-nombre-motivo', 'la fuente')}
              <div className={propio.acciones}>
                <Button
                  type="submit"
                  disabled={guardando || nombreCorto}
                  aria-describedby={nombreCorto ? 'fuente-nombre-motivo' : undefined}
                >
                  Añadir fuente
                </Button>
                <Button type="button" variant="secondary" onClick={() => setAbierto(null)}>
                  Cancelar
                </Button>
              </div>
            </form>
          ) : abierto === 'instrumento' ? (
            <form
              className={propio.formulario}
              onSubmit={(e) => {
                e.preventDefault();
                if (nombreCorto) return avisarNombreCorto('El instrumento');
                void accion(
                  () =>
                    createInstrument(fuenteElegida, {
                      name: nombre.trim(),
                      officialUrl: url.trim(),
                      verifiedOn: verificadaEl,
                    }),
                  'Instrumento dado de alta.',
                );
              }}
            >
              {/* RF-002. Un instrumento cuelga de una fuente: «Capital Semilla»
                  a secas no dice de quién es el dinero. */}
              <RequiredLegend />
              <Select
                id="instrumento-fuente"
                label="Fuente"
                value={fuenteElegida}
                onChange={(e) => setFuenteElegida(e.target.value)}
                required
                options={[
                  { value: '', label: 'Elige la fuente' },
                  ...fuentes.map((f) => ({ value: f.id, label: f.name })),
                ]}
              />
              <Input
                id="instrumento-nombre"
                label="Nombre del instrumento"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Capital Semilla, Voucher de Innovación…"
                required
                aria-describedby={nombreCorto ? 'instrumento-nombre-motivo' : undefined}
              />
              <Input
                id="instrumento-url"
                label="Página oficial del instrumento"
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                required
              />
              <Input
                id="instrumento-verificada"
                label="Comprobada el"
                type="date"
                value={verificadaEl}
                onChange={(e) => setVerificadaEl(e.target.value)}
                required
              />
              {notaNombre('instrumento-nombre-motivo', 'el instrumento')}
              <div className={propio.acciones}>
                <Button
                  type="submit"
                  disabled={guardando || !fuenteElegida || nombreCorto}
                  aria-describedby={nombreCorto ? 'instrumento-nombre-motivo' : undefined}
                >
                  Añadir instrumento
                </Button>
                <Button type="button" variant="secondary" onClick={() => setAbierto(null)}>
                  Cancelar
                </Button>
              </div>
            </form>
          ) : abierto === 'convocatoria' ? (
            <form
              className={propio.formulario}
              onSubmit={(e) => {
                e.preventDefault();
                if (nombreCorto) return avisarNombreCorto('La convocatoria');
                void accion(
                  () =>
                    createCall(instrumentoElegido, {
                      name: nombre.trim(),
                      opensOn: abre || null,
                      closesOn: cierra || null,
                      amountMax: monto ? Number(monto) : null,
                      officialUrl: url.trim(),
                      verifiedOn: verificadaEl,
                    }),
                  'Convocatoria dada de alta. Ya se puede postular a ella.',
                );
              }}
            >
              {/* RF-002. La convocatoria es una APERTURA de un instrumento, no
                  el instrumento: por eso se elige uno y no se escribe a mano. */}
              <RequiredLegend />
              <Select
                id="convocatoria-instrumento"
                label="Instrumento"
                value={instrumentoElegido}
                onChange={(e) => setInstrumentoElegido(e.target.value)}
                required
                options={[
                  { value: '', label: 'Elige el instrumento' },
                  ...instrumentosDeLaFuente.map((i) => ({
                    value: i.id,
                    label: `${i.name}${i.sourceName ? ` · ${i.sourceName}` : ''}`,
                  })),
                ]}
              />
              <Input
                id="convocatoria-nombre"
                label="Nombre de la apertura"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Capital Semilla 2026, segunda apertura…"
                required
                aria-describedby={nombreCorto ? 'convocatoria-nombre-motivo' : undefined}
              />
              <Input
                id="convocatoria-abre"
                label="Abre el"
                type="date"
                value={abre}
                onChange={(e) => setAbre(e.target.value)}
              />
              <Input
                id="convocatoria-cierra"
                label="Cierra el"
                type="date"
                value={cierra}
                onChange={(e) => setCierra(e.target.value)}
              />
              <Input
                id="convocatoria-monto"
                label="Monto máximo (opcional)"
                type="number"
                value={monto}
                onChange={(e) => setMonto(e.target.value)}
              />
              <Input
                id="convocatoria-url"
                label="Bases oficiales"
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                required
              />
              <Input
                id="convocatoria-verificadas"
                label="Comprobadas el"
                type="date"
                value={verificadaEl}
                onChange={(e) => setVerificadaEl(e.target.value)}
                required
              />
              {notaNombre('convocatoria-nombre-motivo', 'la convocatoria')}
              <div className={propio.acciones}>
                <Button
                  type="submit"
                  disabled={guardando || !instrumentoElegido || nombreCorto}
                  aria-describedby={nombreCorto ? 'convocatoria-nombre-motivo' : undefined}
                >
                  Añadir convocatoria
                </Button>
                <Button type="button" variant="secondary" onClick={() => setAbierto(null)}>
                  Cancelar
                </Button>
              </div>
            </form>
          ) : (
            <div className={propio.acciones}>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  setAbierto('fuente');
                  setNombre('');
                  setUrl('');
                  setVerificadaEl(hoy());
                }}
              >
                Añadir fuente
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={fuentes.length === 0}
                onClick={() => {
                  setAbierto('instrumento');
                  setNombre('');
                  setUrl('');
                  setFuenteElegida('');
                  setVerificadaEl(hoy());
                }}
              >
                Añadir instrumento
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={instrumentos.length === 0}
                onClick={() => {
                  setAbierto('convocatoria');
                  setNombre('');
                  setUrl('');
                  setAbre('');
                  setCierra('');
                  setMonto('');
                  setInstrumentoElegido('');
                  setVerificadaEl(hoy());
                }}
              >
                Añadir convocatoria
              </Button>
            </div>
          )}

          {/*
            * #427 (S-018). Corregir una fuente que ya existe. El nombre que se
            * pinta es el que devolvió el PATCH, no una copia escrita antes de
            * la respuesta. Quien no mantiene el catálogo no llega a este bloque.
            */}
          {fuentes.length > 0 && (
            <>
              <h3 className={propio.titulo}>Fuentes</h3>
              <ul className={propio.lista}>
                {fuentes.map((f) => {
                  const editando = abierto === `fuente:${f.id}`;
                  const corto = nombre.trim().length < MIN_NOMBRE_FINANCIAMIENTO;
                  return (
                    <li key={f.id} className={propio.fila} data-testid={`fuente-${f.id}`}>
                      <span className={propio.texto}>
                        <span className={propio.titulo}>{f.name}</span>
                        <span className={propio.meta}>
                          {f.kind}
                          {` · comprobada el ${formatDay(f.verifiedOn)}`}
                        </span>
                        {editando && (
                          <form
                            className={propio.formulario}
                            aria-label={`Corregir la fuente ${f.name}`}
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (corto) return avisarNombreCorto('La fuente');
                              const cambia =
                                nombre.trim() !== f.name ||
                                tipo !== f.kind ||
                                url.trim() !== f.officialUrl;
                              if (cambia && !verificadaEl) {
                                return setError(AVISO_SELLO('el nombre, el tipo o la página oficial'));
                              }
                              void (async () => {
                                setError(null);
                                setAviso(null);
                                setGuardando(true);
                                try {
                                  const guardada = await updateSource(f.id, {
                                    name: nombre.trim(),
                                    kind: tipo,
                                    officialUrl: url.trim(),
                                    ...(verificadaEl ? { verifiedOn: verificadaEl } : {}),
                                  });
                                  setFuentes((prev) =>
                                    prev.map((fila) => (fila.id === guardada.id ? { ...fila, ...guardada } : fila)),
                                  );
                                  setAbierto(null);
                                  setAviso('Fuente corregida. Ya lo ve todo el ecosistema.');
                                  setEnfocar(`corregir-fuente-${f.id}`);
                                } catch (err) {
                                  setError(err instanceof Error ? err.message : 'No se pudo guardar.');
                                } finally {
                                  setGuardando(false);
                                }
                              })();
                            }}
                          >
                            <RequiredLegend />
                            <Input
                              id={`fuente-editar-nombre-${f.id}`}
                              label="Nombre de la fuente"
                              value={nombre}
                              onChange={(e) => setNombre(e.target.value)}
                              required
                            />
                            <Select
                              id={`fuente-editar-tipo-${f.id}`}
                              label="Tipo"
                              value={tipo}
                              onChange={(e) => setTipo(e.target.value)}
                              options={TIPOS}
                            />
                            <Input
                              id={`fuente-editar-url-${f.id}`}
                              label="Página oficial de la fuente"
                              type="url"
                              value={url}
                              onChange={(e) => setUrl(e.target.value)}
                              required
                            />
                            <Input
                              id={`fuente-editar-verificado-${f.id}`}
                              label="Comprobado el"
                              type="date"
                              value={verificadaEl}
                              onChange={(e) => setVerificadaEl(e.target.value)}
                              required={
                                nombre.trim() !== f.name || tipo !== f.kind || url.trim() !== f.officialUrl
                              }
                            />
                            <div className={propio.acciones}>
                              <Button type="submit" disabled={guardando || corto}>
                                Guardar fuente
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                onClick={() => {
                                  setAbierto(null);
                                  setEnfocar(`corregir-fuente-${f.id}`);
                                }}
                              >
                                Cancelar
                              </Button>
                            </div>
                          </form>
                        )}
                      </span>
                      <span className={propio.acciones}>
                        {!editando && (
                          <Button
                            type="button"
                            variant="secondary"
                            id={`corregir-fuente-${f.id}`}
                            aria-label={`Corregir la fuente ${f.name}`}
                            onClick={() => {
                              setAbierto(`fuente:${f.id}`);
                              setNombre(f.name);
                              setTipo(f.kind);
                              setUrl(f.officialUrl);
                              setVerificadaEl('');
                              setEnfocar(`fuente-editar-nombre-${f.id}`);
                            }}
                          >
                            Corregir
                          </Button>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {/*
            * #314 G4b (I-31). Corregir un instrumento, en la misma sección y sin
            * modal, igual que se corrige una convocatoria. Si cambian la
            * dirección o el nombre, el API exige la fecha en que se volvió a
            * mirar: la pantalla la trae puesta en hoy y la deja cambiar.
            */}
          {instrumentos.length > 0 && (
            <>
              <h3 className={propio.titulo}>Instrumentos</h3>
              <p className={propio.meta} id="instrumento-quien-lo-ve">
                Los cambios se ven en el catálogo de financiamiento de todo el ecosistema.
                Guardar no avisa a nadie.
              </p>
              <ul className={propio.lista}>
                {instrumentos.map((i) => {
                  const editando = abierto === `instrumento:${i.id}`;
                  const corto = nombre.trim().length < MIN_NOMBRE_FINANCIAMIENTO;
                  const cambiaLoPublicado =
                    editando && (nombre.trim() !== i.name || url.trim() !== i.officialUrl);
                  return (
                    <li key={i.id} className={propio.fila} data-testid={`instrumento-${i.id}`}>
                      <span className={propio.texto}>
                        <span className={propio.titulo}>{i.name}</span>
                        <span className={propio.meta}>
                          {i.sourceName ?? 'Sin fuente'}
                          {` · comprobado el ${formatDay(i.verifiedOn)}`}
                        </span>
                        {editando && (
                          <form
                            className={propio.formulario}
                            aria-label={`Corregir el instrumento ${i.name}`}
                            onSubmit={(e) => {
                              e.preventDefault();
                              if (corto) return avisarNombreCorto('El instrumento');
                              if (cambiaLoPublicado && !verificadaEl) {
                                return setError(AVISO_SELLO('la página oficial o el nombre del instrumento'));
                              }
                              void accion(
                                () =>
                                  updateInstrument(i.id, {
                                    name: nombre.trim(),
                                    description: descripcion.trim(),
                                    officialUrl: url.trim(),
                                    ...(verificadaEl ? { verifiedOn: verificadaEl } : {}),
                                  }),
                                'Instrumento corregido. Ya lo ve todo el ecosistema.',
                                `corregir-instrumento-${i.id}`,
                              );
                            }}
                          >
                            <RequiredLegend />
                            <Input
                              id={`instrumento-editar-nombre-${i.id}`}
                              label="Nombre del instrumento"
                              value={nombre}
                              onChange={(e) => setNombre(e.target.value)}
                              required
                              aria-describedby={corto ? `instrumento-editar-motivo-${i.id}` : undefined}
                            />
                            <Input
                              id={`instrumento-editar-descripcion-${i.id}`}
                              label="Descripción (opcional)"
                              value={descripcion}
                              onChange={(e) => setDescripcion(e.target.value)}
                            />
                            <Input
                              id={`instrumento-editar-url-${i.id}`}
                              label="Página oficial del instrumento"
                              type="url"
                              value={url}
                              onChange={(e) => setUrl(e.target.value)}
                              required
                            />
                            <Input
                              id={`instrumento-editar-verificado-${i.id}`}
                              label="Comprobado el"
                              type="date"
                              value={verificadaEl}
                              onChange={(e) => setVerificadaEl(e.target.value)}
                              required={cambiaLoPublicado}
                              aria-describedby={`instrumento-editar-verificado-nota-${i.id}`}
                            />
                            <p id={`instrumento-editar-verificado-nota-${i.id}`} className={propio.meta}>
                              {NOTA_SELLO}
                            </p>
                            {notaNombre(`instrumento-editar-motivo-${i.id}`, 'el instrumento')}
                            <div className={propio.acciones}>
                              <Button
                                type="submit"
                                disabled={guardando || corto}
                                aria-describedby={`instrumento-quien-lo-ve${corto ? ` instrumento-editar-motivo-${i.id}` : ''}`}
                              >
                                Guardar instrumento
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                onClick={() => {
                                  setAbierto(null);
                                  setEnfocar(`corregir-instrumento-${i.id}`);
                                }}
                              >
                                Cancelar
                              </Button>
                            </div>
                          </form>
                        )}
                      </span>
                      <span className={propio.acciones}>
                        {!editando && (
                          <Button
                            type="button"
                            variant="secondary"
                            id={`corregir-instrumento-${i.id}`}
                            aria-label={`Corregir el instrumento ${i.name}`}
                            onClick={() => {
                              setAbierto(`instrumento:${i.id}`);
                              setNombre(i.name);
                              setDescripcion(i.description ?? '');
                              setUrl(i.officialUrl);
                              // CONTRA O1: sin precargar la fecha (ver la convocatoria).
                              setVerificadaEl('');
                              setEnfocar(`instrumento-editar-nombre-${i.id}`);
                            }}
                          >
                            Corregir
                          </Button>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {/* Las fuentes sin instrumento son trabajo pendiente a la vista: sin
              instrumento no puede colgar ninguna convocatoria de ellas. */}
          {fuentes.some((f) => (f.instrumentCount ?? 0) === 0) && (
            <p className={propio.meta}>
              Sin ningún instrumento todavía:{' '}
              {fuentes
                .filter((f) => (f.instrumentCount ?? 0) === 0)
                .map((f) => f.name)
                .join(', ')}
              . Mientras no lo tengan, no se les puede colgar una convocatoria.
            </p>
          )}
        </section>
      ) : (
        <p className={propio.meta}>
          El catálogo lo mantiene la Secretaría Técnica regional. Si falta una
          convocatoria, pídesela: escribir aquí desde una organización cambiaría
          lo que ven todas las demás.
        </p>
      )}

      <p className={propio.meta}>
        Para postular a una de estas convocatorias, entra en el proyecto:{' '}
        <Link href="/projects" className={lista.titleLink}>
          Proyectos
        </Link>
        .
      </p>
    </div>
  );
}
