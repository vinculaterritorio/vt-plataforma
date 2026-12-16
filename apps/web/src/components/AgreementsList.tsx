/**
 * Convenios — M06.
 *
 * **Se muestra `effectiveStatus`, no `status`.** Un convenio caducado tiene
 * `status: 'vigente'` en la base —«vencido» no se guarda, se calcula— así que
 * pintar el guardado diría que vale algo que no vale. Sería el fallo exacto que
 * el diseño del módulo evita, cometido en la última capa.
 *
 * Y los que vencen pronto van ARRIBA, antes de la lista. Un aviso que hay que ir
 * a buscar no es un aviso.
 *
 * ------------------------------------------------------------ EL DETALLE
 *
 * Las partes (RF-002), los proyectos amparados (RF-005) y los documentos
 * (RF-004) existían en el API y no había forma de alcanzarlos desde aquí: un
 * convenio «entre varias organizaciones» en el que no se podía ver cuáles.
 *
 * Cuelgan de un panel que se abre por convenio y **no se piden hasta abrirlo**:
 * con veinte convenios, cargarlos todos al entrar son sesenta peticiones para
 * ver ninguna.
 */

'use client';

import { useEffect, useState } from 'react';
import { ListaCortada } from './ListaCortada';
import { TOPE_DEL_LISTADO } from '@/services/listado';
import { Button, Input, RequiredLegend, Select, Textarea } from '@vt/ui';
import {
  listAgreements,
  listExpiring,
  createAgreement,
  activateAgreement,
  terminateAgreement,
  listParties,
  addParty,
  removeParty,
  listProjects as listAgreementProjects,
  linkProject,
  unlinkProject,
  listDocuments,
  attachDocument,
  downloadDocument,
  type Agreement,
  type AgreementParty,
  type AgreementProject,
  type AgreementDocument,
} from '@/services/agreements';
import { listOrganizationDirectory, type OrganizationOption } from '@/services/organizations';
import { listProjects as listAllProjects } from '@/services/projects';
import { agreementStatusLabel, agreementKindLabel } from '@/services/labels';
import { EmptyState } from '@vt/ui';
import { MIN_MOTIVO_TERMINO_CONVENIO } from '@vt/contracts';
import { NotaDelMinimo, avisoDelMinimo, esCorto } from './NotaDelMinimo';
import { Badge } from './Badge';
import { BloqueAlta, BLOQUE_ANCHO } from './BloqueAlta';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';
import styles from './NeedsList.module.css';
import propio from './ChallengeMatching.module.css';
import detalleStyles from './AgreementsList.module.css';
import { fechaDeCalendario } from '@/lib/fechaDeCalendario';
import { useAlertaALaVista } from '@/lib/useAlertaALaVista';

const fecha = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('es-CL') : '';

/** Sólo `vigente` y `por_comenzar` son estados en los que el convenio sirve. */
const EN_PIE = new Set(['vigente', 'por_comenzar']);

/**
 * Los papeles que admite `agreement_organization`. Viven aquí y no en
 * `services/labels.ts` porque ese archivo es compartido y añadirle un mapa hay
 * que pedirlo aparte; en cuanto haya un segundo consumidor, se mueve.
 */
const PAPEL_LABEL: Record<string, string> = {
  firmante: 'Firmante',
  adherente: 'Adherente',
  patrocinador: 'Patrocinador',
};
const PAPELES = Object.keys(PAPEL_LABEL);

/** Lo que se ve del detalle de UN convenio. */
interface Detalle {
  partes: AgreementParty[];
  proyectos: AgreementProject[];
  documentos: AgreementDocument[];
}

const DETALLE_VACIO: Detalle = { partes: [], proyectos: [], documentos: [] };

export function AgreementsList() {
  const [convenios, setConvenios] = useState<Agreement[]>([]);
  /** Cuantos hay en total. `null` es «no lo se», y no es cero. */
  const [totalConvenios, setTotalConvenios] = useState<number | null>(null);
  /**
   * Convenios que requieren atención. `null` NO es lo mismo que lista vacía:
   * vacía es «ninguno vence», `null` es «no se pudo comprobar». Confundirlos
   * hace que un fallo de red se lea como una buena noticia.
   */
  const [avisos, setAvisos] = useState<Agreement[] | null>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useAlertaALaVista(error);
  /** La carga de la lista falló: ni lista ni «no hay convenios registrados». */
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);
  const [titulo, setTitulo] = useState('');
  const [tipo, setTipo] = useState('marco');
  const [resumen, setResumen] = useState('');
  const [firmadoEl, setFirmadoEl] = useState('');
  /** Alta plegada: mismo patrón que Prácticas (no formulario fijo bajo la lista). */
  const [altaAbierta, setAltaAbierta] = useState(false);
  const [activando, setActivando] = useState<string | null>(null);
  const [terminando, setTerminando] = useState<string | null>(null);
  const [motivoTermino, setMotivoTermino] = useState('');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');

  // --- detalle -------------------------------------------------------------
  const [abierto, setAbierto] = useState<string | null>(null);
  const [detalle, setDetalle] = useState<Detalle>(DETALLE_VACIO);
  const [cargandoDetalle, setCargandoDetalle] = useState(false);
  /**
   * El detalle del convenio abierto no se pudo leer. Sin esto las tres listas
   * se quedaban vacías y decían «Sin otras partes», «Ningún proyecto se ampara»
   * y «Sin documentos adjuntos» sobre un convenio que quizá tenía de todo (#310).
   */
  const [falloDetalle, setFalloDetalle] = useState<{ detalle: string | null } | null>(null);
  /**
   * Los dos catálogos para elegir. `undefined` = todavía no se han pedido,
   * `null` = no se pudieron leer, lista = respuesta (aunque venga vacía).
   */
  const [organizaciones, setOrganizaciones] = useState<
    OrganizationOption[] | null | undefined
  >(undefined);
  const [proyectosDelSistema, setProyectosDelSistema] = useState<
    { id: string; title: string }[] | null | undefined
  >(undefined);
  const [orgElegida, setOrgElegida] = useState('');
  const [papelElegido, setPapelElegido] = useState('firmante');
  const [proyectoElegido, setProyectoElegido] = useState('');

  const recargar = async () => {
    const { convenios: filas, total } = await listAgreements();
    setConvenios(filas);
    setTotalConvenios(total);
    // El aviso puede fallar sin que la lista deje de servir, y eso sigue
    // siendo cierto. Lo que cambia es que el fallo se RECUERDA: antes se
    // guardaba una lista vacía y la pantalla decía, sin saberlo, que no había
    // ningún convenio por vencer.
    setAvisos(await listExpiring().catch(() => null));
  };

  const cargar = async () => {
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
  };

  useEffect(() => {
    void cargar();
    // Una vez al montar: `recargar` no depende de nada que cambie.
  }, []);

  const accion = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await recargar();
    } catch (err) {
      // El mensaje del API explica la regla —«necesita desde cuándo y hasta
      // cuándo»— mejor de lo que puede hacerlo esta pantalla.
      setError(err instanceof Error ? err.message : 'No se pudo completar la acción.');
    }
  };

  /** Relee las tres listas del convenio abierto. */
  const recargarDetalle = async (id: string) => {
    const [partes, proyectos, documentos] = await Promise.all([
      listParties(id),
      listAgreementProjects(id),
      listDocuments(id),
    ]);
    setDetalle({ partes, proyectos, documentos });
  };

  const abrirDetalle = async (id: string) => {
    if (abierto === id) {
      setAbierto(null);
      return;
    }
    setAbierto(id);
    setOrgElegida('');
    setProyectoElegido('');
    setError(null);
    await cargarDetalle(id);
  };

  /** Lee el detalle del convenio y, si hacen falta, los catálogos para elegir. */
  const cargarDetalle = async (id: string) => {
    setDetalle(DETALLE_VACIO);
    setFalloDetalle(null);
    setCargandoDetalle(true);
    try {
      await recargarDetalle(id);
    } catch (err) {
      setFalloDetalle({ detalle: detalleDelFallo(err) });
    } finally {
      setCargandoDetalle(false);
    }
    await cargarCatalogos();
  };

  /**
   * Los catálogos para elegir contraparte y proyecto se piden UNA vez y no por
   * convenio: son los mismos para todos. Si alguno falló se vuelve a pedir al
   * abrir otro detalle; el fallo se recuerda (`null`) y no se pinta como un
   * desplegable vacío.
   */
  const cargarCatalogos = async () => {
    if (organizaciones == null) {
      setOrganizaciones(await listOrganizationDirectory().catch(() => null));
    }
    if (proyectosDelSistema == null) {
      setProyectosDelSistema(
        await listAllProjects()
          .then((ps) => ps.proyectos.map((p) => ({ id: p.id, title: p.title })))
          .catch(() => null),
      );
    }
  };

  /** Una acción del detalle: si sale bien, se releen las tres listas. */
  const accionDetalle = async (id: string, fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await recargarDetalle(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la acción.');
    }
  };

  if (loading) return <Cargando>Cargando convenios…</Cargando>;

  return (
    <div>
      {/* #289: enfocable y traída a la vista; el formulario que la provoca
          vive en una fila, muy por debajo. */}
      {error && (
        <div ref={errorRef} tabIndex={-1} className={styles.error} role="alert">
          {error}
        </div>
      )}

      {!fallo && avisos === null && (
        // Ni alarma ni silencio: se dice que no se sabe. Un fallo al comprobar
        // los vencimientos no puede leerse igual que «no vence ninguno».
        <p className={styles.emptyHint} role="status" data-testid="avisos-sin-comprobar">
          No se pudieron comprobar los convenios por vencer. Vuelve a cargar la
          página para intentarlo de nuevo.
        </p>
      )}

      {avisos !== null && avisos.length > 0 && (
        // «Requieren atención» y no «vencen pronto»: la consulta incluye los que
        // YA vencieron, y esos son más urgentes, no menos. Llamarlos «vencen
        // pronto» sería inexacto justo en el aviso que existe para que nadie se
        // sorprenda. Cada uno dice si venció o si vence.
        <div className={styles.empty} data-testid="avisos">
          <p>
            {avisos.length === 1
              ? 'Un convenio requiere atención'
              : `${avisos.length} convenios requieren atención`}
          </p>
          <p className={styles.emptyHint}>
            {avisos
              .map(
                (a) =>
                  `${a.title} — ${
                    a.effectiveStatus === 'vencido' ? 'venció' : 'vence'
                  } el ${fechaDeCalendario(a.validUntil)}`,
              )
              .join(' · ')}
          </p>
        </div>
      )}

      {fallo ? (
        <FalloDeCarga
          que="No se pudieron cargar los convenios."
          detalle={fallo.detalle}
          onReintentar={() => void cargar()}
        />
      ) : convenios.length === 0 ? (
        <EmptyState
          headingLevel={2}
          title="No hay convenios registrados"
          description="Un convenio ampara lo que un proyecto puede hacer con otra institución. Se registra primero y se pone en vigencia después, con sus fechas."
        />
      ) : (
        <>
        <ListaCortada mostradas={convenios.length} total={totalConvenios} tope={TOPE_DEL_LISTADO} />
        <ul className={propio.lista}>
          {convenios.map((c) => (
            <li key={c.id} className={propio.fila} data-testid={`ag-${c.id}`}>
              <span className={propio.texto}>
                <span className={propio.titulo}>
                  {c.title} · {agreementKindLabel(c.kind)}
                </span>
                <span className={propio.meta}>
                  {/* Sólo se prometen fechas cuando las hay. Un borrador sin
                      vigencia no dice «hasta». */}
                  {c.validFrom && c.validUntil
                    ? `Del ${fechaDeCalendario(c.validFrom)} al ${fechaDeCalendario(c.validUntil)}`
                    : 'Sin vigencia definida'}
                  {c.signedOn ? ` · firmado el ${fechaDeCalendario(c.signedOn)}` : ''}
                </span>
                {c.summary && <span className={propio.fundamento}>{c.summary}</span>}
                {c.terminationNote && (
                  <span className={propio.fundamento}>{c.terminationNote}</span>
                )}
              </span>

              <span className={propio.acciones}>
                <Badge status={EN_PIE.has(c.effectiveStatus) ? 'converted' : 'draft'}>
                  {agreementStatusLabel(c.effectiveStatus)}
                </Badge>

                <Button
                  variant="tertiary"
                  aria-expanded={abierto === c.id}
                  onClick={() => void abrirDetalle(c.id)}
                >
                  {abierto === c.id ? 'Ocultar detalle' : 'Ver detalle'}
                </Button>

                {c.status === 'borrador' && (
                  <Button variant="secondary" onClick={() => setActivando(c.id)}>
                    Poner en vigencia
                  </Button>
                )}
                {c.status === 'vigente' && (
                  <Button
                    variant="tertiary"
                    onClick={() => {
                      setTerminando(c.id);
                      setMotivoTermino('');
                    }}
                  >
                    Terminar
                  </Button>
                )}
              </span>

              {activando === c.id && (
                <span className={propio.formulario}>
                  {/* #223 (reparo de QA): cada bloque con obligatorios lleva su
                      leyenda; la del alta queda lejos y no la ve quien llega aquí. */}
                  <RequiredLegend />
                  <Input
                    id={`desde-${c.id}`}
                    required
                    label="Vigente desde"
                    type="date"
                    size="compact"
                    value={desde}
                    onChange={(e) => setDesde(e.target.value)}
                  />
                  <Input
                    id={`hasta-${c.id}`}
                    required
                    label="Hasta"
                    type="date"
                    size="compact"
                    value={hasta}
                    onChange={(e) => setHasta(e.target.value)}
                  />
                  <Button
                    variant="secondary"
                    disabled={!desde || !hasta}
                    onClick={() =>
                      accion(async () => {
                        await activateAgreement(c.id, desde, hasta);
                        setActivando(null);
                        setDesde('');
                        setHasta('');
                      })
                    }
                  >
                    Confirmar vigencia
                  </Button>
                </span>
              )}

              {/*
                * El motivo del término se pedía por `window.prompt`. Ese cuadro
                * es del sistema operativo: no lleva los tokens del producto, no
                * se puede decir en él qué hace falta escribir, y aceptaba
                * cualquier cosa —incluido un espacio— para algo que queda en el
                * registro del convenio. Se pide aquí, con la misma forma que la
                * puesta en vigencia que tiene justo encima.
                */}
              {/* #280: el mínimo es el del API (`MIN_MOTIVO_TERMINO_CONVENIO`,
                  10). Hasta el 29-09-2026 el botón se encendía desde el tercer
                  carácter y un motivo de 3 a 9 volvía en 400. */}
              {terminando === c.id && (
                <form
                  className={propio.formulario}
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (esCorto(motivoTermino, MIN_MOTIVO_TERMINO_CONVENIO)) {
                      setError(avisoDelMinimo('El motivo del término', MIN_MOTIVO_TERMINO_CONVENIO));
                      return;
                    }
                    void accion(async () => {
                      await terminateAgreement(c.id, motivoTermino.trim());
                      setTerminando(null);
                      setMotivoTermino('');
                    });
                  }}
                >
                  <RequiredLegend />
                  <Input
                    id={`termino-${c.id}`}
                    required
                    label="Por qué se termina"
                    size="compact"
                    value={motivoTermino}
                    onChange={(e) => setMotivoTermino(e.target.value)}
                    aria-describedby={
                      esCorto(motivoTermino, MIN_MOTIVO_TERMINO_CONVENIO)
                        ? `termino-${c.id}-motivo`
                        : undefined
                    }
                  />
                  {esCorto(motivoTermino, MIN_MOTIVO_TERMINO_CONVENIO) && (
                    <NotaDelMinimo
                      id={`termino-${c.id}-motivo`}
                      minimo={MIN_MOTIVO_TERMINO_CONVENIO}
                      para="terminar el convenio"
                    />
                  )}
                  <Button
                    type="submit"
                    variant="secondary"
                    disabled={esCorto(motivoTermino, MIN_MOTIVO_TERMINO_CONVENIO)}
                    aria-describedby={
                      esCorto(motivoTermino, MIN_MOTIVO_TERMINO_CONVENIO)
                        ? `termino-${c.id}-motivo`
                        : undefined
                    }
                  >
                    Terminar este convenio
                  </Button>
                  <Button
                    variant="tertiary"
                    onClick={() => {
                      setTerminando(null);
                      setMotivoTermino('');
                    }}
                  >
                    Dejarlo vigente
                  </Button>
                </form>
              )}

              {abierto === c.id && (
                <section className={detalleStyles.detalle} data-testid={`detalle-${c.id}`}>
                  {falloDetalle ? (
                    <FalloDeCarga
                      que="No se pudo cargar el detalle de este convenio."
                      detalle={falloDetalle.detalle}
                      onReintentar={() => void cargarDetalle(c.id)}
                    />
                  ) : cargandoDetalle ? (
                    // #311: partes, proyectos y documentos llegan en UNA carga.
                    // Antes cada bloque decía su «Cargando…» —tres veces lo
                    // mismo, mudas— con sus altas ya ofrecidas sobre datos sin
                    // leer. Se dice una vez, qué se espera, y como estado.
                    <Cargando variante="linea">Cargando el detalle del convenio…</Cargando>
                  ) : (
                  <>
                  {/* ------------------------------------------------- RF-002 */}
                  <div className={detalleStyles.bloque}>
                    <p className={detalleStyles.rotulo}>Partes</p>
                    {detalle.partes.length === 0 ? (
                      <p className={detalleStyles.vacio}>
                        Sin otras partes. Sólo consta la organización que lo registró.
                      </p>
                    ) : (
                      <ul className={detalleStyles.sublista} data-testid={`partes-${c.id}`}>
                        {detalle.partes.map((p) => (
                          <li key={p.organizationId} className={detalleStyles.subfila}>
                            {/* El nombre, no el uuid: un identificador no lo lee nadie. */}
                            <span className={detalleStyles.nombre}>{p.organizationName}</span>
                            <span className={detalleStyles.apunte}>
                              {PAPEL_LABEL[p.role] ?? p.role}
                            </span>
                            {/* Sumar una parte por error no tenía vuelta atrás.
                                Se desliga igual que un proyecto, y por lo mismo:
                                el convenio no se borra, la relación sí. Quedarse
                                sin ninguna está permitido —el convenio ya nace y
                                se activa sin ninguna— y quien lo registró consta
                                aparte, no en esta lista. */}
                            <Button
                              variant="tertiary"
                              size="compact"
                              onClick={() =>
                                accionDetalle(c.id, () =>
                                  removeParty(c.id, p.organizationId),
                                )
                              }
                            >
                              Desligar
                            </Button>
                          </li>
                        ))}
                      </ul>
                    )}

                    {organizaciones === null ? (
                      <FalloDeCarga
                        tono="nota"
                        que="No se pudo cargar el directorio de organizaciones, así que ahora no se puede sumar una parte."
                        onReintentar={() => void cargarCatalogos()}
                      />
                    ) : (
                    <>
                    <RequiredLegend />
                    <div className={detalleStyles.alta}>
                      <Select
                        id={`parte-org-${c.id}`}
                        required
                        label="Organización"
                        size="compact"
                        placeholder="Elige una organización"
                        value={orgElegida}
                        onChange={(e) => setOrgElegida(e.target.value)}
                        options={(organizaciones ?? []).map((o) => ({
                          value: o.id,
                          label: o.legalName,
                        }))}
                      />
                      <Select
                        id={`parte-papel-${c.id}`}
                        label="Papel"
                        size="compact"
                        value={papelElegido}
                        onChange={(e) => setPapelElegido(e.target.value)}
                        options={PAPELES.map((p) => ({ value: p, label: PAPEL_LABEL[p]! }))}
                      />
                      <Button
                        variant="secondary"
                        disabled={!orgElegida}
                        onClick={() =>
                          accionDetalle(c.id, async () => {
                            await addParty(c.id, orgElegida, papelElegido);
                            setOrgElegida('');
                          })
                        }
                      >
                        Sumar parte
                      </Button>
                    </div>
                    </>
                    )}
                  </div>

                  {/* ------------------------------------------------- RF-005 */}
                  <div className={detalleStyles.bloque}>
                    <p className={detalleStyles.rotulo}>Proyectos amparados</p>
                    {detalle.proyectos.length === 0 ? (
                      <p className={detalleStyles.vacio}>Ningún proyecto se ampara todavía en él.</p>
                    ) : (
                      <ul className={detalleStyles.sublista} data-testid={`proyectos-${c.id}`}>
                        {detalle.proyectos.map((p) => (
                          <li key={p.projectId} className={detalleStyles.subfila}>
                            <span className={detalleStyles.nombre}>{p.title}</span>
                            <Button
                              variant="tertiary"
                              size="compact"
                              onClick={() =>
                                accionDetalle(c.id, () => unlinkProject(c.id, p.projectId))
                              }
                            >
                              Desligar
                            </Button>
                          </li>
                        ))}
                      </ul>
                    )}

                    {proyectosDelSistema === null ? (
                      <FalloDeCarga
                        tono="nota"
                        que="No se pudieron cargar los proyectos, así que ahora no se puede relacionar ninguno."
                        onReintentar={() => void cargarCatalogos()}
                      />
                    ) : (
                    <>
                    <RequiredLegend />
                    <div className={detalleStyles.alta}>
                      <Select
                        id={`proyecto-${c.id}`}
                        required
                        label="Proyecto"
                        size="compact"
                        placeholder="Elige un proyecto"
                        value={proyectoElegido}
                        onChange={(e) => setProyectoElegido(e.target.value)}
                        options={(proyectosDelSistema ?? []).map((p) => ({
                          value: p.id,
                          label: p.title,
                        }))}
                      />
                      <Button
                        variant="secondary"
                        disabled={!proyectoElegido}
                        onClick={() =>
                          accionDetalle(c.id, async () => {
                            await linkProject(c.id, proyectoElegido);
                            setProyectoElegido('');
                          })
                        }
                      >
                        Relacionar proyecto
                      </Button>
                    </div>
                    </>
                    )}
                  </div>

                  {/* ------------------------------------------------- RF-004 */}
                  <div className={detalleStyles.bloque}>
                    <p className={detalleStyles.rotulo}>Documentos</p>
                    {detalle.documentos.length === 0 ? (
                      <p className={detalleStyles.vacio}>Sin documentos adjuntos.</p>
                    ) : (
                      <ul className={detalleStyles.sublista}>
                        {detalle.documentos.map((d, i) => (
                          <li
                            key={d.id}
                            className={detalleStyles.subfila}
                            data-testid={`doc-${d.id}`}
                          >
                            <button
                              type="button"
                              className={detalleStyles.enlace}
                              onClick={() =>
                                accionDetalle(c.id, () => downloadDocument(c.id, d))
                              }
                            >
                              {d.fileName}
                            </button>
                            <span className={detalleStyles.apunte}>
                              {fecha(d.createdAt)}
                              {/* No hay columna de versión: `file_asset` es
                                  append-only y el orden de carga ES el historial
                                  (0017). La última es la que rige, y si no se
                                  dice, la lista queda en un montón de archivos
                                  con fechas. */}
                              {i === detalle.documentos.length - 1 && (
                                <>
                                  {' · '}
                                  <span className={detalleStyles.vigente}>versión vigente</span>
                                </>
                              )}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className={detalleStyles.alta}>
                      {/*
                        * El selector de archivo del navegador, que hasta aquí se
                        * veía tal cual: la caja gris con «Elegir archivo / Sin
                        * archivos seleccionados» dibujada por el sistema
                        * operativo, dentro de un panel que por lo demás usa los
                        * tokens del producto. Es el único control que no se
                        * puede sustituir —abrir el diálogo de archivos exige un
                        * `<input type="file">` de verdad— así que se hace lo
                        * único correcto: el input queda accesible pero fuera de
                        * la vista, y quien manda es su `<label>`, que sí se
                        * dibuja con los tokens.
                        *
                        * El input va ANTES del rótulo para que
                        * `:focus-visible + label` pueda pintar el anillo de foco:
                        * el foco sigue estando en el input, que es lo que abre el
                        * diálogo con la barra espaciadora.
                        */}
                      <input
                        id={`adjuntar-${c.id}`}
                        className={detalleStyles.entradaArchivo}
                        type="file"
                        accept="application/pdf,text/plain,text/markdown,image/png,image/jpeg"
                        onChange={(e) => {
                          const archivo = e.target.files?.[0];
                          if (!archivo) return;
                          // El valor se limpia para que subir DOS VECES el mismo
                          // archivo dispare el evento la segunda vez: es
                          // exactamente el caso de «cargué la versión mala».
                          e.target.value = '';
                          void accionDetalle(c.id, () => attachDocument(c.id, archivo));
                        }}
                      />
                      <label className={detalleStyles.archivo} htmlFor={`adjuntar-${c.id}`}>
                        Adjuntar documento
                      </label>
                      <p className={detalleStyles.vacio}>
                        Cada carga se conserva y no reemplaza a la anterior. La última
                        es la que rige.
                      </p>
                    </div>
                  </div>
                  </>
                  )}
                </section>
              )}
            </li>
          ))}
        </ul>
        </>
      )}

      {/*
        * El alta, que era una franja horizontal.
        *
        * `detalleStyles.nuevo` era una rejilla de `auto-fit` con el resumen
        * marcado a ancho completo... por `className` sobre el `Textarea`. En
        * `@vt/ui` ese `className` aterriza en el `<textarea>`, no en el `div`
        * que es hijo de la rejilla, así que `grid-column: 1 / -1` no se aplicaba
        * a nada: el resumen seguía compartiendo fila con dos campos de una línea
        * y el botón se estiraba a su altura. `BloqueAlta` lo coloca por
        * envoltorio, que es lo único que la rejilla mira.
        */}
      <div className={styles.toolbar}>
        <Button
          type="button"
          variant="primary"
          size="compact"
          aria-expanded={altaAbierta}
          onClick={() => setAltaAbierta((v) => !v)}
        >
          {altaAbierta ? 'Ocultar formulario' : '+ Nuevo convenio'}
        </Button>
      </div>
      {altaAbierta && (
      <BloqueAlta
        obligatorios
        titulo="Nuevo convenio"
        descripcion="Se registra en borrador: hasta que no lo pongas en vigencia, sólo lo ve tu organización. La fecha de firma y el resumen se piden aquí porque después no hay edición."
        onSubmit={(e) => {
          e.preventDefault();
          void accion(async () => {
            // Lo que se dejó en blanco NO se manda: `signedOn: ''` llega a una
            // columna `date` y revienta con un error de PostgreSQL.
            await createAgreement({
              title: titulo.trim(),
              kind: tipo,
              ...(resumen.trim() ? { summary: resumen.trim() } : {}),
              ...(firmadoEl ? { signedOn: firmadoEl } : {}),
            });
            setTitulo('');
            setResumen('');
            setFirmadoEl('');
            setAltaAbierta(false);
          });
        }}
        nota={
          !titulo.trim() && (
            <p id="conv-registrar-motivo">
              Escribe el nombre del convenio para poder registrarlo. Guardar no
              publica: queda en borrador y sólo lo ve tu organización hasta que lo
              pongas en vigencia.
            </p>
          )
        }
        acciones={
          <Button
            type="submit"
            variant="primary"
            disabled={!titulo.trim()}
            aria-describedby={!titulo.trim() ? 'conv-registrar-motivo' : undefined}
          >
            Registrar convenio
          </Button>
        }
      >
        <Input
          id="conv-titulo"
          required
          label="Nombre del convenio"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
        />
        <Select
          id="conv-tipo"
          label="Tipo"
          value={tipo}
          onChange={(e) => setTipo(e.target.value)}
          options={['marco', 'especifico', 'carta_intencion', 'memorandum'].map((k) => ({
            value: k,
            label: agreementKindLabel(k),
          }))}
        />
        {/* RF-001. La fecha de firma y el resumen se piden AQUÍ porque no hay
            edición: lo que no entre al registrar no se puede añadir después, y un
            convenio sin fecha de firma no se puede contrastar con el papel. */}
        <Input
          id="conv-firma"
          label="Fecha de firma"
          type="date"
          value={firmadoEl}
          onChange={(e) => setFirmadoEl(e.target.value)}
        />
        <div className={BLOQUE_ANCHO}>
          <Textarea
            id="conv-resumen"
            label="Resumen"
            rows={3}
            value={resumen}
            onChange={(e) => setResumen(e.target.value)}
          />
        </div>
      </BloqueAlta>
      )}
    </div>
  );
}
