/**
 * Ficha de proyecto — M05 RF-003 a RF-010.
 *
 * Reúne en una pantalla lo que el flujo pide para un proyecto: en qué estado
 * está, qué se comprometió (hitos), qué se debe (entregables), qué puede salir
 * mal (riesgos) y qué ha pasado (historial). Cada bloque habla con su propia
 * ruta del API y recarga sólo lo suyo.
 *
 * Dos cosas que la pantalla no inventa, porque no le tocan:
 *  - El cierre exige nota; el mínimo lo impone el API. La pantalla lo anuncia
 *    y no ofrece el envío por debajo, leyendo `MIN_NOTA_CIERRE_PROYECTO` de
 *    `@vt/contracts` (#280), el mismo que compara el servicio: el «10» escrito
 *    a mano era justo las dos versiones de la regla que esto quería evitar.
 *  - Un proyecto cerrado sólo admite «En evaluación». Se refleja recortando la
 *    lista de destinos, pero quien decide sigue siendo el servidor.
 */

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Button, Input, Select, Textarea } from '@vt/ui';
import { AltaDesplegable, enfocarTrasError } from '@/components/AltaDesplegable';
import { ConfirmarCierreDeProyecto } from '@/components/ConfirmarCierreDeProyecto';
import { SubjectInternships } from '@/components/SubjectInternships';
import { MIN_NOTA_CIERRE_PROYECTO } from '@vt/contracts';
import {
  getProject,
  changeProjectStatus,
  closeProject,
  listMilestones,
  createMilestone,
  meetMilestone,
  listDeliverables,
  createDeliverable,
  deliverDeliverable,
  listRisks,
  registerRisk,
  changeRiskStatus,
  listMembers,
  addMember,
  listOrganizations,
  addOrganization,
  listCandidateMembers,
  type Project,
  type Milestone,
  type Deliverable,
  type Risk,
  type ProjectMember,
  type ProjectOrganization,
  type MemberCandidate,
} from '@/services/projects';
import { getAuditLog, actorDelEvento, type AuditEvent } from '@/services/audit';
import { getRoleLabel } from '@/services/roles';
import { listOrganizationDirectory, type OrganizationOption } from '@/services/organizations';
import { getChallenge, type Challenge } from '@/services/challenges';
import { useClaveDeContexto } from '@/contexts/clave-de-contexto';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import { ProjectMeetings } from '@/components/ProjectMeetings';
import { ProjectFunding } from '@/components/ProjectFunding';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga } from '@/components/FalloDeCarga';
import { PageHeader } from '@/components/PageHeader';
import { avisoDelMinimo, esCorto } from '@/components/NotaDelMinimo';
import {
  PROJECT_STATUSES,
  projectStatusLabel,
  deliverableStatusLabel,
  riskLevelLabel,
  riskStatusLabel,
  auditEventLabel,
  projectMemberRoleLabel,
  projectOrgRoleLabel,
  PROJECT_MEMBER_ROLES,
  PROJECT_ORG_ROLES,
} from '@/services/labels';
import styles from '../../needs/[id]/page.module.css';
import propio from './page.module.css';

/**
 * A dónde puede ir un riesgo desde donde está.
 *
 * Antes sólo un riesgo `abierto` tenía botones, y con eso DOS de los cuatro
 * estados que el API acepta no se alcanzaban desde ninguna pantalla:
 * «cerrado», nunca; «materializado», sólo si el riesgo seguía abierto. Medido
 * el 05-09-2026: registrar un riesgo, pulsar «Mitigado» y la fila se quedaba
 * sin ningún control — un riesgo mitigado no se podía cerrar jamás, así que el
 * registro de riesgos crecía y no se vaciaba nunca.
 *
 * El spec congelado no trae grafo de transiciones y el servicio tampoco lo
 * impone; aquí se recorta a lo que no retrocede —un riesgo que ya ocurrió no
 * vuelve a ser una posibilidad— para que los cuatro estados sean alcanzables
 * sin inventar una regla que el servidor no tiene.
 */
const DESTINOS_DE_RIESGO: Record<string, string[]> = {
  abierto: ['mitigado', 'materializado', 'cerrado'],
  mitigado: ['materializado', 'cerrado'],
  materializado: ['cerrado'],
  cerrado: [],
};

/** El botón dice lo que se hace; la fila, en qué estado queda. */
const ACCION_DE_RIESGO: Record<string, string> = {
  mitigado: 'Mitigado',
  materializado: 'Se materializó',
  cerrado: 'Cerrar riesgo',
};

/**
 * El día de HOY según el reloj de quien pulsa, en `YYYY-MM-DD`.
 *
 * Sin esto, «Marcar cumplido» no mandaba fecha y el API caía en el
 * `CURRENT_DATE` de PostgreSQL, que es la fecha del servidor. Medido el
 * 05-09-2026 a las 22:57 de Chile contra una base en UTC: el hito quedó
 * «cumplido el 06-09-2026» —mañana— mientras el historial de ese mismo clic
 * decía 05-09-2026. Cada noche, entre las 20:00/21:00 y medianoche, la ficha
 * fechaba en el futuro lo que se acababa de hacer.
 *
 * No se usa `toISOString()`: eso vuelve a dar la fecha UTC, que es justo el
 * error. Se compone a partir de los componentes locales.
 */
const hoyDeQuienMira = (): string => {
  const ahora = new Date();
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${ahora.getFullYear()}-${dos(ahora.getMonth() + 1)}-${dos(ahora.getDate())}`;
};

/** Un INSTANTE (timestamptz) leído en el reloj de quien mira. */
const fecha = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString('es-CL', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      })
    : '—';

/**
 * Una FECHA DE CALENDARIO (`YYYY-MM-DD`), que no tiene hora ni huso.
 *
 * Deliberadamente NO pasa por `new Date`: `new Date('2026-10-15')` se
 * interpreta como medianoche UTC, y en Chile eso se pinta como 14-10-2026. Un
 * hito comprometido para el 15 no puede leerse «14» por estar al oeste de
 * Greenwich. Se parte la cadena y se reordena, que es todo lo que hace falta.
 */
const fechaSola = (ymd: string | null) => {
  if (!ymd) return '—';
  const [anio, mes, dia] = ymd.slice(0, 10).split('-');
  return anio && mes && dia ? `${dia}-${mes}-${anio}` : ymd;
};

export default function ProjectDetailPage() {
  const params = useParams() as { id: string };
  const id = params.id;
  const { session } = useSession();
  const org = workingOrganization(session);

  const [row, setRow] = useState<Project | null>(null);
  const [hitos, setHitos] = useState<Milestone[]>([]);
  const [entregables, setEntregables] = useState<Deliverable[]>([]);
  const [riesgos, setRiesgos] = useState<Risk[]>([]);
  const [equipo, setEquipo] = useState<ProjectMember[]>([]);
  const [organizaciones, setOrganizaciones] = useState<ProjectOrganization[]>([]);
  // `null` = no se pudo leer. No es lo mismo que una lista vacía, que dice «no
  // ha pasado nada»: afirmar eso sobre la bitácora sin haberla leído es falso
  // (#310, el mismo criterio que `ChallengeLifecycle`).
  const [historial, setHistorial] = useState<AuditEvent[] | null>([]);
  // Candidatos para los dos selectores. Se cargan una vez y pueden fallar sin
  // tumbar la ficha: quien no administre membresías no puede listarlas, y esa
  // sección se limita a decirlo en vez de reventar.
  const [candidatos, setCandidatos] = useState<MemberCandidate[]>([]);
  // `undefined` = todavía no sé; `null` = no se pudo cargar; lista = respuesta.
  const [directorio, setDirectorio] = useState<OrganizationOption[] | null | undefined>(
    undefined,
  );
  // El desafío de origen se pide aparte y por su nombre: la fila del proyecto
  // sólo trae el identificador, y «nace del desafío 8f3a-...» no lo lee nadie.
  const [desafio, setDesafio] = useState<Challenge | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const [nota, setNota] = useState('');
  const [hitoTitulo, setHitoTitulo] = useState('');
  const [hitoFecha, setHitoFecha] = useState('');
  const [entTitulo, setEntTitulo] = useState('');
  const [riesgoTexto, setRiesgoTexto] = useState('');
  const [riesgoProb, setRiesgoProb] = useState('media');
  const [riesgoImpacto, setRiesgoImpacto] = useState('medio');
  const [miembroId, setMiembroId] = useState('');
  const [miembroPapel, setMiembroPapel] = useState('participante');
  const [orgId, setOrgId] = useState('');
  const [orgPapel, setOrgPapel] = useState('coejecutora');

  // Vuelve a pedir los datos al cambiar de contexto. El porqué, medido, en
  // `clave-de-contexto.ts`.
  const claveDeContexto = useClaveDeContexto();

  const recargar = useCallback(async () => {
    // En paralelo: son cuatro rutas independientes y encadenarlas sólo suma
    // latencia. El historial va aparte porque puede fallar sin que la ficha
    // deje de servir.
    const [p, h, e, r, eq, orgs, cand] = await Promise.all([
      getProject(id),
      listMilestones(id),
      listDeliverables(id),
      listRisks(id),
      listMembers(id),
      listOrganizations(id),
      // Se recarga con lo demás a propósito: sumar una co-ejecutora AMPLÍA esta
      // lista, y un selector que no lo refleja hace que el permiso parezca no
      // existir.
      listCandidateMembers(id),
    ]);
    setRow(p);
    setHitos(h);
    setEntregables(e);
    setRiesgos(r);
    setEquipo(eq);
    setOrganizaciones(orgs);
    setCandidatos(cand);
    try {
      setHistorial(await getAuditLog('project', id));
    } catch {
      setHistorial(null);
    }
    if (p.challengeId) {
      // Puede haber dejado de ser visible; el proyecto sigue existiendo igual.
      try {
        setDesafio(await getChallenge(p.challengeId));
      } catch {
        setDesafio(null);
      }
    }
  }, [id, claveDeContexto]);

  // El directorio no depende del proyecto y se carga una vez, aparte: que falle
  // no debe impedir ver la ficha.
  const cargarDirectorio = useCallback(() => {
    setDirectorio(undefined);
    void listOrganizationDirectory()
      .then(setDirectorio)
      .catch(() => setDirectorio(null));
  }, []);

  useEffect(() => {
    cargarDirectorio();
  }, [cargarDirectorio]);

  /** Sólo el historial: reintentarlo no tiene por qué releer la ficha entera. */
  const releerHistorial = useCallback(() => {
    void getAuditLog('project', id)
      .then(setHistorial)
      .catch(() => setHistorial(null));
  }, [id]);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        await recargar();
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudo cargar el proyecto.');
        setRow(null);
      } finally {
        setLoading(false);
      }
    })();
  }, [recargar]);

  /**
   * Tras un alta que YA se guardó: recarga la ficha. Si la recarga falla, el
   * alta no se da por fallida —el formulario se cerraría con un error sobre
   * algo que sí ocurrió—; se dice arriba qué pasó y qué hacer.
   */
  const recargarTrasGuardar = async (avisoDePagina?: string) => {
    setError(null);
    setAviso(avisoDePagina ?? null);
    try {
      await recargar();
    } catch {
      setError('Se guardó, pero no se pudo volver a cargar la ficha. Recarga la página para verlo.');
    }
  };

  // Cerrar el proyecto retira el alta de cierre con su disparador, así que el
  // foco no tiene adónde volver. Se lleva a la única salida que queda,
  // «En evaluación», que está en la misma sección y es un botón de verdad.
  const primeraSalida = useRef<HTMLButtonElement>(null);
  const [trasCierre, setTrasCierre] = useState(false);
  const cerradoAhora = row?.closedAt != null;
  useEffect(() => {
    if (trasCierre && cerradoAhora) {
      primeraSalida.current?.focus();
      setTrasCierre(false);
    }
  }, [trasCierre, cerradoAhora]);

  /*
   * Cierre en dos pasos (#229): la nota en el alta desplegable y la
   * confirmación en un modal, que es lo único para lo que el sistema lo admite.
   *
   * El foco tras el modal se mueve en un efecto y no en el manejador: mientras
   * el `<dialog>` sigue abierto el resto de la página es inerte y `focus()`
   * fuera de él no hace nada. El efecto del `Dialog` (hijo) lo cierra antes de
   * que corra éste.
   *  - Cancelar → al botón que abrió la confirmación («Continuar al cierre»).
   *  - Fallo → el modal se cierra, el mensaje del API queda en el formulario de
   *    la nota y el foco va a la nota, que es lo que hay que corregir.
   *  - Éxito → a «En evaluación» (ver `trasCierre`).
   */
  const [confirmandoCierre, setConfirmandoCierre] = useState(false);
  const [cerrando, setCerrando] = useState(false);
  const [errorCierre, setErrorCierre] = useState<string | null>(null);
  const [focoTrasDialogo, setFocoTrasDialogo] = useState<null | 'origen' | 'nota'>(null);
  const origenDelCierre = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (confirmandoCierre || focoTrasDialogo === null) return;
    if (focoTrasDialogo === 'nota') {
      // Mismo trato que cualquier error de un alta: foco a la nota sin
      // desplazar y el mensaje a la vista (ver `enfocarTrasError`).
      enfocarTrasError(document.getElementById('project-closure')?.closest('form'));
    } else {
      const destino = origenDelCierre.current?.isConnected
        ? origenDelCierre.current
        : document.getElementById('project-closure');
      destino?.focus();
    }
    setFocoTrasDialogo(null);
  }, [confirmandoCierre, focoTrasDialogo]);

  const confirmarCierre = async () => {
    setCerrando(true);
    try {
      await closeProject(id, nota);
      setConfirmandoCierre(false);
      setTrasCierre(true);
      await recargarTrasGuardar('Proyecto cerrado. Sólo puede pasar a evaluación.');
    } catch (err) {
      setConfirmandoCierre(false);
      setErrorCierre(
        err instanceof Error && err.message
          ? err.message
          : 'No se pudo cerrar el proyecto. Revisa la nota y vuelve a intentarlo.',
      );
      setFocoTrasDialogo('nota');
    } finally {
      setCerrando(false);
    }
  };

  /** Ejecuta una acción, refresca y deja el error del API a la vista. */
  const accion = async (fn: () => Promise<unknown>, exito: string) => {
    setError(null);
    setAviso(null);
    try {
      await fn();
      await recargar();
      setAviso(exito);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la acción.');
    }
  };

  if (loading) return <Cargando>Cargando proyecto…</Cargando>;

  if (!row) {
    return (
      <div className={styles.page}>
        <p className={styles.breadcrumb}>
          <Link href="/projects">Proyectos</Link>
        </p>
        <PageHeader
          organizacion={org?.organizationName}
          titulo="Proyecto no encontrado"
        />
        <div className={styles.error} role="alert">
          {error ?? 'No encontramos ese proyecto en tu organización activa.'}
        </div>
      </div>
    );
  }

  const cerrado = row.closedAt !== null;
  // Medida RECORTADA, igual que el API.
  const notaCorta = esCorto(nota, MIN_NOTA_CIERRE_PROYECTO);
  // Cerrado sólo admite evaluación (RF-008). Se recorta la lista, no se oculta
  // el control: quien mira tiene que ver que el proyecto ya no se reabre.
  const destinos = cerrado
    ? ['evaluacion']
    : PROJECT_STATUSES.filter((s) => s !== row.status && s !== 'cierre');

  return (
    <div className={styles.page}>
      <p className={styles.breadcrumb}>
        <Link href="/projects">Proyectos</Link>
      </p>
      <PageHeader
        organizacion={org?.organizationName}
        titulo={row.title || 'Sin título'}
        bajada={
          <>
            {projectStatusLabel(row.status)}
            {row.summary ? <> · {row.summary}</> : null}
            {row.challengeId ? (
              <>
                {' '}
                · Nace del desafío{' '}
                <Link href={`/challenges/${row.challengeId}`}>
                  {desafio?.title ?? 'de origen'}
                </Link>
              </>
            ) : null}
          </>
        }
      />

      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}
      {/* Región siempre montada: si naciera con el aviso, el lector de
          pantalla podría no anunciarlo. */}
      <div role="status">{aviso && <p className={styles.notice}>{aviso}</p>}</div>

      <div className={styles.content}>
        {/* Guardar ≠ publicar. Medido en `0012_proyectos.sql`: proyecto,
            hitos, entregables y riesgos sólo se leen con
            `organization_id = vt_current_org()`; equipo y organizaciones,
            a través del proyecto. Nadie fuera de la dueña los ve. */}
        <p className={styles.caption}>
          Lo que registres en esta ficha se guarda, no se publica: la ve sólo tu
          organización, que es la dueña del proyecto.
        </p>
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Estado</h2>
          <p className={styles.meta}>
            {projectStatusLabel(row.status)}
            {cerrado ? ` · cerrado el ${fecha(row.closedAt)}` : ''}
          </p>
          {row.closureNote && <p className={styles.text}>{row.closureNote}</p>}

          <div className={propio.estados}>
            {destinos.map((destino, i) => (
              <Button
                key={destino}
                // Tras cerrar, el alta de cierre desaparece con su disparador;
                // el foco cae en la única salida que queda (ver `trasCierre`).
                ref={cerrado && i === 0 ? primeraSalida : undefined}
                variant="secondary"
                onClick={() =>
                  accion(
                    () => changeProjectStatus(id, destino),
                    `Ahora está en «${projectStatusLabel(destino)}».`,
                  )
                }
              >
                {projectStatusLabel(destino)}
              </Button>
            ))}
          </div>

          {!cerrado && (
            <AltaDesplegable
              id="alta-cierre"
              abrir="Cerrar proyecto"
              icono={null}
              enviar="Continuar al cierre"
              exito="Proyecto cerrado."
              error={errorCierre}
              onCancelar={() => setErrorCierre(null)}
              // #280: por debajo del mínimo no se ofrece el envío, y la nota
              // de abajo —la misma que describe el campo— dice por qué.
              enviarDeshabilitado={notaCorta}
              enviarDescritoPor={notaCorta ? 'project-closure-minimo' : undefined}
              onEnviar={async () => {
                // No se abre una confirmación que el API rechazaría: el modal
                // es para confirmar lo irreversible, no para descubrir después
                // que faltaban caracteres. Hasta #280 sólo se frenaba la nota
                // vacía y el mínimo «lo decía el API»: con 1..MIN-1 caracteres
                // la persona confirmaba un cierre y recibía un 400. El número
                // es el de `@vt/contracts`, el mismo que compara el servicio;
                // cualquier otro rechazo del API sigue volviendo a este
                // formulario (ver `confirmarCierre`).
                setErrorCierre(null);
                if (!nota.trim()) {
                  throw new Error('Escribe la nota de cierre: cómo terminó el proyecto.');
                }
                if (notaCorta) {
                  throw new Error(avisoDelMinimo('La nota de cierre', MIN_NOTA_CIERRE_PROYECTO));
                }
                origenDelCierre.current = document.activeElement as HTMLElement | null;
                setConfirmandoCierre(true);
                return false;
              }}
            >
              <span className={propio.altaAncho}>
                <Textarea
                  id="project-closure"
                  required
                  label="Nota de cierre"
                  value={nota}
                  rows={3}
                  onChange={(e) => setNota(e.target.value)}
                  aria-describedby="project-closure-minimo"
                />
                <p id="project-closure-minimo" className={styles.caption}>
                  Cómo terminó el proyecto, en al menos {MIN_NOTA_CIERRE_PROYECTO} caracteres. Antes de
                  cerrar se pide confirmación: un proyecto cerrado no se reabre.
                </p>
              </span>
            </AltaDesplegable>
          )}
          {/* Fuera del formulario a propósito: un <dialog> dentro de un
              <form> enviaría el formulario con sus botones, y su Escape
              cerraría también el alta. */}
          <ConfirmarCierreDeProyecto
            open={confirmandoCierre}
            tituloDelProyecto={row.title || 'Sin título'}
            cerrando={cerrando}
            onCancelar={() => {
              setConfirmandoCierre(false);
              setFocoTrasDialogo('origen');
            }}
            onConfirmar={() => void confirmarCierre()}
          />
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Hitos</h2>
          {hitos.length === 0 ? (
            <p className={styles.empty}>Todavía no hay hitos comprometidos.</p>
          ) : (
            <ul>
              {hitos.map((h) => (
                <li key={h.id} className={propio.fila}>
                  <span className={propio.filaTexto}>
                    <span className={propio.filaTitulo}>{h.title}</span>
                    <span className={propio.filaMeta}>
                      {`Comprometido para el ${fechaSola(h.plannedOn)}`}
                      {h.metOn ? ` · cumplido el ${fechaSola(h.metOn)}` : ' · pendiente'}
                    </span>
                  </span>
                  {!h.metOn && (
                    <span className={propio.filaAcciones}>
                      <Button
                        variant="secondary"
                        onClick={() =>
                          accion(
                            () => meetMilestone(h.id, hoyDeQuienMira()),
                            'Hito marcado como cumplido.',
                          )
                        }
                      >
                        Marcar cumplido
                      </Button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}

          <AltaDesplegable
            id="alta-hito"
            abrir="Añadir hito"
            enviar="Guardar hito"
            exito="Hito añadido."
            onEnviar={async () => {
              await createMilestone(id, { title: hitoTitulo, plannedOn: hitoFecha });
              setHitoTitulo('');
              setHitoFecha('');
              await recargarTrasGuardar();
            }}
          >
            <span className={propio.altaCampo}>
              <Input
                id="hito-titulo"
                required
                label="Nuevo hito"
                value={hitoTitulo}
                onChange={(e) => setHitoTitulo(e.target.value)}
              />
            </span>
            <span className={propio.altaCampo}>
              <Input
                id="hito-fecha"
                required
                label="Fecha comprometida"
                type="date"
                value={hitoFecha}
                onChange={(e) => setHitoFecha(e.target.value)}
              />
            </span>
          </AltaDesplegable>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Entregables</h2>
          {entregables.length === 0 ? (
            <p className={styles.empty}>Todavía no hay entregables definidos.</p>
          ) : (
            <ul>
              {entregables.map((d) => (
                <li key={d.id} className={propio.fila}>
                  <span className={propio.filaTexto}>
                    <span className={propio.filaTitulo}>{d.title}</span>
                    <span className={propio.filaMeta}>
                      {deliverableStatusLabel(d.status)}
                      {d.deliveredAt ? ` · entregado el ${fecha(d.deliveredAt)}` : ''}
                    </span>
                  </span>
                  {d.status !== 'entregado' && (
                    <span className={propio.filaAcciones}>
                      <Button
                        variant="secondary"
                        onClick={() =>
                          accion(
                            () => deliverDeliverable(d.id),
                            'Entregable marcado como entregado.',
                          )
                        }
                      >
                        Marcar entregado
                      </Button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}

          <AltaDesplegable
            id="alta-entregable"
            abrir="Añadir entregable"
            enviar="Guardar entregable"
            exito="Entregable añadido."
            onEnviar={async () => {
              await createDeliverable(id, { title: entTitulo });
              setEntTitulo('');
              await recargarTrasGuardar();
            }}
          >
            <span className={propio.altaCampo}>
              <Input
                id="ent-titulo"
                required
                label="Nuevo entregable"
                value={entTitulo}
                onChange={(e) => setEntTitulo(e.target.value)}
              />
            </span>
          </AltaDesplegable>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Riesgos</h2>
          {riesgos.length === 0 ? (
            <p className={styles.empty}>No hay riesgos registrados.</p>
          ) : (
            <ul>
              {riesgos.map((r) => (
                <li key={r.id} className={propio.fila}>
                  <span className={propio.filaTexto}>
                    <span className={propio.filaTitulo}>{r.description}</span>
                    <span className={propio.filaMeta}>
                    {`Probabilidad ${riskLevelLabel(r.likelihood)} · impacto ${riskLevelLabel(
                      r.impact,
                    )} · ${riskStatusLabel(r.status)}`}
                    </span>
                  </span>
                  {DESTINOS_DE_RIESGO[r.status]?.length ? (
                    <span className={propio.filaAcciones}>
                      {DESTINOS_DE_RIESGO[r.status]!.map((destino) => (
                        <Button
                          key={destino}
                          variant="secondary"
                          onClick={() =>
                            accion(
                              () => changeRiskStatus(r.id, destino),
                              `Riesgo ${riskStatusLabel(destino).toLowerCase()}.`,
                            )
                          }
                        >
                          {ACCION_DE_RIESGO[destino]}
                        </Button>
                      ))}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}

          <AltaDesplegable
            id="alta-riesgo"
            abrir="Registrar riesgo"
            enviar="Guardar riesgo"
            exito="Riesgo registrado."
            onEnviar={async () => {
              await registerRisk(id, {
                description: riesgoTexto,
                likelihood: riesgoProb,
                impact: riesgoImpacto,
              });
              setRiesgoTexto('');
              await recargarTrasGuardar();
            }}
          >
            <span className={propio.altaAncho}>
              <Textarea
                id="riesgo-texto"
                required
                label="Nuevo riesgo"
                value={riesgoTexto}
                rows={2}
                onChange={(e) => setRiesgoTexto(e.target.value)}
              />
            </span>
            <span className={propio.altaCampo}>
              <Select
                id="riesgo-prob"
                label="Probabilidad"
                value={riesgoProb}
                onChange={(e) => setRiesgoProb(e.target.value)}
                options={['baja', 'media', 'alta'].map((v) => ({
                  value: v,
                  label: riskLevelLabel(v),
                }))}
              />
            </span>
            <span className={propio.altaCampo}>
              <Select
                id="riesgo-impacto"
                label="Impacto"
                value={riesgoImpacto}
                onChange={(e) => setRiesgoImpacto(e.target.value)}
                options={['bajo', 'medio', 'alto'].map((v) => ({
                  value: v,
                  label: riskLevelLabel(v),
                }))}
              />
            </span>
          </AltaDesplegable>
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Organizaciones</h2>
          <p className={styles.caption}>
            Además de la organización dueña. Sumar una co-ejecutora es lo que
            permite incorporar a su gente al equipo.
          </p>
          {organizaciones.length === 0 ? (
            <p className={styles.empty}>Sólo participa la organización dueña.</p>
          ) : (
            <ul>
              {organizaciones.map((o) => (
                <li key={o.organizationId} className={propio.fila}>
                  <span className={propio.filaTexto}>
                    <span className={propio.filaTitulo}>{o.organizationName}</span>
                    <span className={propio.filaMeta}>{projectOrgRoleLabel(o.role)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}

          {directorio === undefined ? (
            <Cargando variante="linea">Cargando el directorio de organizaciones…</Cargando>
          ) : directorio === null ? (
            <FalloDeCarga
              tono="nota"
              que="No se pudo cargar el directorio de organizaciones, así que ahora no se puede sumar ninguna."
              onReintentar={cargarDirectorio}
            />
          ) : directorio.length === 0 ? (
            <p className={styles.caption}>
              El directorio no tiene ninguna organización que sumar.
            </p>
          ) : (
            <AltaDesplegable
              id="alta-organizacion"
              abrir="Añadir organización"
              enviar="Guardar organización"
              exito="Organización sumada al proyecto."
              enviarDeshabilitado={!orgId}
              onEnviar={async () => {
                await addOrganization(id, orgId, orgPapel);
                setOrgId('');
                await recargarTrasGuardar();
              }}
            >
              <span className={propio.altaCampo}>
                <Select
                  id="org-id"
                  required
                  label="Sumar organización"
                  value={orgId}
                  onChange={(e) => setOrgId(e.target.value)}
                  placeholder="Elige una"
                  options={directorio.map((o) => ({ value: o.id, label: o.legalName }))}
                />
              </span>
              <span className={propio.altaCampo}>
                <Select
                  id="org-papel"
                  label="En calidad de"
                  value={orgPapel}
                  onChange={(e) => setOrgPapel(e.target.value)}
                  options={PROJECT_ORG_ROLES.map((v) => ({
                    value: v,
                    label: projectOrgRoleLabel(v),
                  }))}
                />
              </span>
            </AltaDesplegable>
          )}
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Equipo</h2>
          {equipo.length === 0 ? (
            <p className={styles.empty}>Todavía no hay nadie asignado.</p>
          ) : (
            <ul>
              {equipo.map((m) => (
                <li key={m.membershipId} className={propio.fila}>
                  <span className={propio.filaTexto}>
                    <span className={propio.filaTitulo}>{m.fullName}</span>
                    {/* Igual que en el selector: con dos membresías de la misma
                        persona en la misma organización, sin el rol de
                        membresía las dos filas del equipo se leen idénticas. */}
                    <span className={propio.filaMeta}>
                      {`${projectMemberRoleLabel(m.role)} · ${getRoleLabel(
                        m.membershipRole,
                      )} · ${m.organizationName}`}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}

          {candidatos.length === 0 ? (
            <p className={styles.caption}>
              No hay nadie disponible para asignar. Sólo puede entrar al equipo
              gente de la organización dueña o de una que ya participe: súmala
              primero arriba.
            </p>
          ) : (
            <AltaDesplegable
              id="alta-persona"
              abrir="Añadir persona al equipo"
              enviar="Guardar asignación"
              exito="Persona sumada al equipo."
              enviarDeshabilitado={!miembroId}
              onEnviar={async () => {
                await addMember(id, miembroId, miembroPapel);
                setMiembroId('');
                await recargarTrasGuardar();
              }}
            >
              <span className={propio.altaCampo}>
                <Select
                  id="miembro-id"
                  required
                  label="Asignar persona"
                  value={miembroId}
                  onChange={(e) => setMiembroId(e.target.value)}
                  placeholder="Elige una"
                  /*
                   * El rol de la membresía va en la etiqueta porque una persona
                   * puede tener VARIAS en la misma organización, y entonces dos
                   * opciones quedaban con el mismo texto: medido el 05-09-2026,
                   * María Fuentes salía dos veces como «María Fuentes ·
                   * Universidad Adventista de Chile» —una por
                   * `gestor_institucional` y otra por
                   * `representante_empresarial`—. El API ya distingue las dos
                   * (`membershipRole`); era la etiqueta la que las juntaba, y
                   * elegir a ciegas entre dos opciones idénticas no es elegir.
                   */
                  options={candidatos
                    .filter((c) => !equipo.some((m) => m.membershipId === c.membershipId))
                    .map((c) => ({
                      value: c.membershipId,
                      label: `${c.fullName} · ${getRoleLabel(c.membershipRole)} · ${c.organizationName}`,
                    }))}
                />
              </span>
              <span className={propio.altaCampo}>
                <Select
                  id="miembro-papel"
                  label="Como"
                  value={miembroPapel}
                  onChange={(e) => setMiembroPapel(e.target.value)}
                  options={PROJECT_MEMBER_ROLES.map((v) => ({
                    value: v,
                    label: projectMemberRoleLabel(v),
                  }))}
                />
              </span>
            </AltaDesplegable>
          )}
        </section>

        {/* Oleada A / D13: prácticas ancladas a este proyecto. */}
        <section className={styles.section} aria-labelledby="practicas-titulo">
          <h2 id="practicas-titulo" className={styles.sectionTitle}>
            Prácticas y tesis asociadas
          </h2>
          <p className={styles.empty}>
            Oportunidades ancladas a este proyecto. Crear desde aquí deja el
            ancla prellenada.
          </p>
          <SubjectInternships subjectType="project" subjectId={id} puedeCrear />
        </section>

        {/* M13 dentro de M05 (RF-011). */}
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Financiamiento</h2>
          <ProjectFunding projectId={id} />
        </section>

        {/* M09. Va antes del historial porque una reunion con su acta y sus
            acuerdos es lo que permite a un proyecto DEMOSTRAR lo que dice que
            hizo; el historial de eventos es la traza de quien toco que. */}
        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Reuniones y acuerdos</h2>
          <ProjectMeetings projectId={id} />
        </section>

        <section className={styles.section}>
          <h2 className={styles.sectionTitle}>Historial</h2>
          {historial === null ? (
            <FalloDeCarga
              tono="nota"
              que="No se pudo leer el historial."
              onReintentar={releerHistorial}
            />
          ) : historial.length === 0 ? (
            <p className={styles.empty}>Sin eventos registrados todavía.</p>
          ) : (
            <ul className={styles.timeline}>
              {historial.map((ev, i) => (
                <li key={`${ev.occurredAt}-${i}`} className={styles.timelineItem}>
                  <span className={styles.timelineDate}>{fecha(ev.occurredAt)}</span>
                  <span className={styles.timelineEvent}>
                    {auditEventLabel(ev.eventType)}
                    {/* #287 (interina del 02-10-2026): el nombre sólo llega a
                        quien administra; para el resto, el rol de quien actuó. */}
                    {actorDelEvento(ev) ? ` · ${actorDelEvento(ev)}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
