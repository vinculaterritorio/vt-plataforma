/**
 * Prácticas y tesis — M07.
 *
 * La regla de esta pantalla es una: **no ofrecer lo que el API va a rechazar**.
 * Descubrir una regla a base de errores es una forma mala de aprenderla, y en
 * M07 las reglas son sobre quién decide sobre quién.
 *
 *  - Publicar y seleccionar sólo se ofrecen a quien publicó la oportunidad. La
 *    institución que acompaña a la postulante la VE —eso es RF-009— y no elige
 *    por la empresa; ofrecerle el botón enseñaría lo contrario.
 *  - Una oportunidad con el plazo vencido se muestra cerrada y no ofrece
 *    postular. Aceptar tarde crea una expectativa que nadie va a cumplir, y
 *    ofrecerlo para luego rechazarlo es la peor de las dos opciones.
 *  - D7 / #481: «Cerrar» sólo a la organización que publicó (UI + API).
 *  - D1/I-30: postulación cerrada; el vacío de Asignaciones lo dice con el
 *    mismo mensaje del API.
 *  - Oleada A: postulaciones se cargan al expandir (no N peticiones al montar).
 *  - B1: pestaña Oferta universitaria (carreras/cupos), hostArea y carreras
 *    dirigidas al crear, filtro por programId para universidad.
 */

'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { ListaCortada } from './ListaCortada';
import { TOPE_DEL_LISTADO } from '@/services/listado';
import { Button, EmptyState, Input, Select, Textarea, SegmentedFilter } from '@vt/ui';
import {
  CabeceraOrdenable,
  puestoEnCiclo,
  useOrden,
  type ColumnaOrdenable,
} from './TablaOrdenable';
import { Briefcase } from 'lucide-react';
import {
  listOpportunities,
  createOpportunity,
  publishOpportunity,
  listApplications,
  apply,
  selectApplication,
  discardApplication,
  createAssignment,
  listAssignments,
  listCheckpoints,
  addCheckpoint,
  closeAssignment,
  listPrograms,
  createProgram,
  archiveProgram,
  listSupply,
  createSupply,
  publishSupply,
  listFrameworks,
  createFramework,
  terminateFramework,
  registerTakenStudent,
  applyAsStudent,
  setOpportunityPrograms,
  listStudents,
  createStudent,
  withdrawStudent,
  listTemplates,
  listReports,
  receiveReport,
  proposeCollaborativeProject,
  listTemplateCriteria,
  type Opportunity,
  type Application,
  type Assignment,
  type Checkpoint,
  type AcademicProgram,
  type InternshipSupply,
  type InternshipFramework,
  type StudentEnrollment,
  type ReportTemplate,
  type InternshipReport,
  type RubricCriterion,
} from '@/services/internships';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import { listChallenges, listInvitedChallenges } from '@/services/challenges';
import { listProjects } from '@/services/projects';
import { listMemberships, type AdminMembership } from '@/services/memberships';
import {
  internshipKindLabel,
  internshipStatusLabel,
  applicationStatusM07Label,
} from '@/services/labels';
import { Badge } from './Badge';
import { BloqueAlta } from './BloqueAlta';
import { InternshipsDashboard } from './InternshipsDashboard';
import { InternshipReportEditor } from './InternshipReportEditor';
import { InternshipTemplateEditor } from './InternshipTemplateEditor';
import {
  MIN_MOTIVO_DESCARTE_POSTULACION,
  MIN_NOMBRE_CARRERA,
  MIN_NOMBRE_ESTUDIANTE,
  MIN_NOTA_CIERRE_PRACTICA,
  MIN_RESUMEN_SEGUIMIENTO,
} from '@vt/contracts';
import { NotaDelMinimo, avisoDelMinimo, esCorto } from './NotaDelMinimo';
import styles from './InternshipsList.module.css';
/** Misma hoja que Necesidades/Proyectos/Desafíos — un solo estándar de tabla. */
import listStyles from './NeedsList.module.css';
import { fechaDeCalendario } from '@/lib/fechaDeCalendario';
import { useAlertaALaVista } from '@/lib/useAlertaALaVista';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';

/** Mismo texto que `MENSAJE_POSTULACION_CERRADA` del API (I-30). */
export const MENSAJE_POSTULACION_CERRADA =
  'La postulación todavía no está disponible en la plataforma. Si te interesa esta ' +
  'práctica, contacta directamente a la organización que la publica.';

/**
 * Fecha en forma chilena. El corte «31-01-» / «2027» lo evita el CSS
 * (`.date { white-space: nowrap }`), sin cambiar el texto ni el guion.
 */
const fechaAtomica = (valor: string | null | undefined): string =>
  fechaDeCalendario(valor);

/** Evita que «Ltda.» / «SpA» queden solos en la línea siguiente. */
const nombreOrganizacionSinPartir = (nombre: string | null | undefined): string =>
  String(nombre ?? '').replace(
    /\s+(Ltda\.?|SpA|S\.A\.?|Ltd\.?)\s*$/i,
    '\u00A0$1',
  );

const plazoCerrado = (o: Opportunity): boolean =>
  o.applicationsCloseOn !== null &&
  o.applicationsCloseOn.slice(0, 10) < new Date().toISOString().slice(0, 10);

type Pestana = 'oportunidades' | 'asignaciones' | 'oferta' | 'estudiantes' | 'plantillas';
type AnclaOpcion = { value: string; label: string; subjectType: 'challenge' | 'project'; subjectId: string };

/** Mismo patrón que NeedsList / ProjectsList: orden client-side de lo mostrado. */
type ColumnaDeOportunidad = 'title' | 'organization' | 'kind' | 'plazo' | 'status';
const CICLO_OPORTUNIDAD = ['borrador', 'publicada', 'cerrada'] as const;
const COLUMNAS_DE_OPORTUNIDADES: Record<
  ColumnaDeOportunidad,
  ColumnaOrdenable<Opportunity>
> = {
  title: { valor: (o) => o.title },
  organization: { valor: (o) => o.organizationName },
  kind: { valor: (o) => internshipKindLabel(o.kind) },
  plazo: {
    valor: (o) =>
      o.applicationsCloseOn ? o.applicationsCloseOn.slice(0, 10) : null,
    primera: 'asc',
  },
  status: {
    valor: (o) =>
      puestoEnCiclo(
        CICLO_OPORTUNIDAD,
        plazoCerrado(o) ? 'cerrada' : o.status,
      ),
  },
};

export function InternshipsList({
  organizationId,
  anclaInicial,
  oportunidadDestacada,
}: {
  organizationId: string;
  /** Prefill desde ficha de desafío/proyecto (`?subjectType=&subjectId=`). */
  anclaInicial?: { subjectType: 'challenge' | 'project'; subjectId: string } | null;
  /** Expande y desplaza a la fila (`?oportunidad=`). */
  oportunidadDestacada?: string | null;
}) {
  const { session } = useSession();
  const orgActiva = session ? workingOrganization(session) : null;
  const esUniversidad = orgActiva?.organizationKind === 'universidad';
  /** Operador / estado (gestor regional): sólo lectura; sin formularios de alta. */
  const soloLectura =
    orgActiva?.organizationKind === 'operador' || orgActiva?.organizationKind === 'estado';
  /** D25 / policy.guard: oferta, inscripciones y plantillas = gestor institucional. */
  const esGestorUniv =
    esUniversidad && orgActiva?.role === 'gestor_institucional';
  const MENSAJE_SOLO_GESTOR_UNIV =
    'Administrar la oferta universitaria, las inscripciones o las plantillas de informe ' +
    'corresponde a quien gestiona la universidad. Cambia de contexto o pídeselo a un gestor institucional.';

  const [pestana, setPestana] = useState<Pestana>('oportunidades');
  const [carreras, setCarreras] = useState<AcademicProgram[]>([]);
  const [cupos, setCupos] = useState<InternshipSupply[]>([]);
  const [nombreCarrera, setNombreCarrera] = useState('');
  const [nivelCarrera, setNivelCarrera] = useState('profesional');
  /** Oferta: el formulario de alta no tapa la lista. */
  const [altaCarreraAbierta, setAltaCarreraAbierta] = useState(false);
  const [altaCupoAbierta, setAltaCupoAbierta] = useState(false);
  const [altaEstudianteAbierta, setAltaEstudianteAbierta] = useState(false);
  const [altaOportunidadAbierta, setAltaOportunidadAbierta] = useState(false);
  const [altaRegistroAlumnoAbierta, setAltaRegistroAlumnoAbierta] = useState(false);
  const [altaSolicitudAbierta, setAltaSolicitudAbierta] = useState(false);
  const [altaProyectoAbierta, setAltaProyectoAbierta] = useState(false);
  const [altaMarcoAbierta, setAltaMarcoAbierta] = useState(false);
  const [detalleAsignacion, setDetalleAsignacion] = useState<string | null>(null);
  const [periodoCupo, setPeriodoCupo] = useState('2027-1');
  const [cupoMin, setCupoMin] = useState('2');
  const [cupoMax, setCupoMax] = useState('5');
  const [carreraCupo, setCarreraCupo] = useState('');
  const [horasCupo, setHorasCupo] = useState('180');
  const [semanasCupo, setSemanasCupo] = useState('5');
  const [marcos, setMarcos] = useState<InternshipFramework[]>([]);
  const [empresaMarco, setEmpresaMarco] = useState('');
  const [areaEmpresa, setAreaEmpresa] = useState('');
  const [carrerasDirigidas, setCarrerasDirigidas] = useState<string[]>([]);
  const [filtroCarrera, setFiltroCarrera] = useState('');
  const [estudiantes, setEstudiantes] = useState<StudentEnrollment[]>([]);
  const [nombreEstudiante, setNombreEstudiante] = useState('');
  const [carreraEstudiante, setCarreraEstudiante] = useState('');
  const [periodoEstudiante, setPeriodoEstudiante] = useState('2027-1');
  const [cohorteEstudiante, setCohorteEstudiante] = useState('');
  const [anioCarreraEstudiante, setAnioCarreraEstudiante] = useState('');
  const [titulacionEstudiante, setTitulacionEstudiante] = useState('');
  /** Filtro de la lista de estudiantes: período visible (p. ej. 2027-1), no cohorte numérica. */
  const [filtroPeriodo, setFiltroPeriodo] = useState('');
  const [horasOportunidad, setHorasOportunidad] = useState('180');
  const [semanasOportunidad, setSemanasOportunidad] = useState('5');
  const [registroNombre, setRegistroNombre] = useState('');
  const [registroInicio, setRegistroInicio] = useState('');
  const [registroOpp, setRegistroOpp] = useState('');
  const esEmpresa = orgActiva?.organizationKind === 'empresa';
  const [plantillas, setPlantillas] = useState<ReportTemplate[]>([]);
  const [editorPlantilla, setEditorPlantilla] = useState<ReportTemplate | null | 'nueva'>(null);
  const [informes, setInformes] = useState<Record<string, InternshipReport[] | null | undefined>>(
    {},
  );
  const [criteriosInforme, setCriteriosInforme] = useState<RubricCriterion[]>([]);
  const [plantillaDelInforme, setPlantillaDelInforme] = useState<ReportTemplate | null>(null);
  /** Id de asignación cuyo editor de informe está abierto. */
  const [editandoInformeDe, setEditandoInformeDe] = useState<string | null>(null);
  const [informeEnEdicion, setInformeEnEdicion] = useState<InternshipReport | null>(null);
  const [postulando, setPostulando] = useState<string | null>(null);
  const filaDestacadaRef = useRef<HTMLTableRowElement | null>(null);
  const [inscripcionPostula, setInscripcionPostula] = useState('');
  const [motivacionPostula, setMotivacionPostula] = useState('');
  const [oportunidades, setOportunidades] = useState<Opportunity[]>([]);
  const [totalOportunidades, setTotalOportunidades] = useState<number | null>(null);
  /**
   * Postulaciones por oportunidad. Sólo se cargan al expandir.
   * `undefined` = no pedidas; `null` = fallo; array = leídas.
   */
  const [postulaciones, setPostulaciones] = useState<
    Record<string, Application[] | null | undefined>
  >({});
  const [expandidas, setExpandidas] = useState<Record<string, boolean>>({});
  const [asignaciones, setAsignaciones] = useState<Assignment[]>([]);
  const [checkpoints, setCheckpoints] = useState<Record<string, Checkpoint[] | null | undefined>>(
    {},
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useAlertaALaVista(error);
  const [titulo, setTitulo] = useState('');
  const [tipo, setTipo] = useState('practica');
  const [descripcion, setDescripcion] = useState('');
  const [vacantes, setVacantes] = useState('1');
  const [inicio, setInicio] = useState('');
  const [fin, setFin] = useState('');
  const [ancla, setAncla] = useState(
    anclaInicial ? `${anclaInicial.subjectType}:${anclaInicial.subjectId}` : '',
  );
  const [anclas, setAnclas] = useState<AnclaOpcion[]>([]);
  const [tituloProyecto, setTituloProyecto] = useState('');
  const [desafioProyecto, setDesafioProyecto] = useState('');
  const [contraParte, setContraParte] = useState('');
  const [tutores, setTutores] = useState<AdminMembership[]>([]);
  const [publicando, setPublicando] = useState<string | null>(null);
  const [descartando, setDescartando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState('');
  const [plazo, setPlazo] = useState('');
  const [asignando, setAsignando] = useState<string | null>(null);
  const [inicioAsig, setInicioAsig] = useState('');
  const [finAsig, setFinAsig] = useState('');
  const [tutorAsig, setTutorAsig] = useState('');
  const [seguimientoDe, setSeguimientoDe] = useState<string | null>(null);
  const [segFecha, setSegFecha] = useState('');
  const [segTipo, setSegTipo] = useState('seguimiento');
  const [segResumen, setSegResumen] = useState('');
  const [segNota, setSegNota] = useState('');
  const [cerrando, setCerrando] = useState<string | null>(null);
  const [cierreEstado, setCierreEstado] = useState<'completada' | 'interrumpida'>('completada');
  const [cierreNota, setCierreNota] = useState('');
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);

  const recargarOportunidades = useCallback(async () => {
    const { oportunidades: lista, total } = await listOpportunities(
      filtroCarrera ? { programId: filtroCarrera } : undefined,
    );
    setTotalOportunidades(total);
    setOportunidades(lista);
  }, [filtroCarrera]);

  const recargarAsignaciones = useCallback(async () => {
    const lista = await listAssignments();
    setAsignaciones(lista);
    // El resumen «Informes» cuenta borradores y firmados: hay que cargarlos
    // al montar, no sólo al expandir cada fila (si no, el contador queda en 0).
    const entradas = await Promise.all(
      lista.map(async (a) => {
        try {
          return [a.id, await listReports(a.id)] as const;
        } catch {
          return [a.id, null] as const;
        }
      }),
    );
    setInformes((prev) => {
      const next: Record<string, InternshipReport[] | null | undefined> = { ...prev };
      for (const [id, listaInformes] of entradas) {
        next[id] = listaInformes;
      }
      return next;
    });
  }, []);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      const [, , progs] = await Promise.all([
        recargarOportunidades(),
        recargarAsignaciones(),
        listPrograms().catch(() => [] as AcademicProgram[]),
      ]);
      setCarreras(progs);
      setError(null);
      setFallo(null);
    } catch (err) {
      setFallo({ detalle: detalleDelFallo(err) });
    } finally {
      setLoading(false);
    }
  }, [recargarOportunidades, recargarAsignaciones]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // Anclas elegibles (D13). Van aparte de los tutores: `listMemberships` es
  // `membership.view` y el representante empresarial recibe 403 (#342). Si
  // iban en el mismo Promise.all, un 403 de tutores dejaba el selector de
  // ancla vacío aunque desafíos y proyectos sí respondieran (medido e2e
  // 2026-12-15).
  useEffect(() => {
    void (async () => {
      try {
        const [desafios, invitados, { proyectos }] = await Promise.all([
          listChallenges(),
          listInvitedChallenges().catch(() => [] as Awaited<ReturnType<typeof listInvitedChallenges>>),
          listProjects(),
        ]);
        const opciones: AnclaOpcion[] = [];
        const vistos = new Set<string>();
        for (const d of desafios) {
          if (d.ownedByActiveOrganization === false) continue;
          vistos.add(d.id);
          opciones.push({
            value: `challenge:${d.id}`,
            label: `Desafío: ${d.title}`,
            subjectType: 'challenge',
            subjectId: d.id,
          });
        }
        // D24-a: desafíos con invitación vigente (tesis/memorias).
        for (const d of invitados) {
          if (vistos.has(d.id)) continue;
          vistos.add(d.id);
          opciones.push({
            value: `challenge:${d.id}`,
            label: `Desafío (invitada): ${d.title}`,
            subjectType: 'challenge',
            subjectId: d.id,
          });
        }
        for (const p of proyectos) {
          opciones.push({
            value: `project:${p.id}`,
            label: `Proyecto: ${p.title}`,
            subjectType: 'project',
            subjectId: p.id,
          });
        }
        setAnclas(opciones);
      } catch {
        setAnclas([]);
      }
    })();
  }, [organizationId]);

  // Tutores opcionales al registrar inicio. Quién publica (empresa) no lee
  // `/admin/memberships`; sin lista el campo queda en «Sin tutor» y el API
  // valida si alguien manda un id a mano.
  useEffect(() => {
    void (async () => {
      try {
        const membresias = await listMemberships();
        setTutores(membresias.filter((m) => m.status === 'active'));
      } catch {
        setTutores([]);
      }
    })();
  }, [organizationId]);

  useEffect(() => {
    if (anclaInicial) {
      setAncla(`${anclaInicial.subjectType}:${anclaInicial.subjectId}`);
      setAltaOportunidadAbierta(true);
    }
  }, [anclaInicial]);

  useEffect(() => {
    if (!oportunidadDestacada || loading) return;
    if (!oportunidades.some((o) => o.id === oportunidadDestacada)) return;
    setPestana('oportunidades');
    setExpandidas((prev) => ({ ...prev, [oportunidadDestacada]: true }));
    void cargarPostulaciones(oportunidadDestacada);
    const t = window.setTimeout(() => {
      filaDestacadaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
    return () => window.clearTimeout(t);
    // Intencional: no reacciona a cada cambio de cargarPostulaciones.
  }, [oportunidadDestacada, loading, oportunidades]);

  const resumenDashboard = useMemo(() => {
    const publicados = oportunidades.filter((o) => o.status === 'publicada').length;
    let postulacionesPendientes = 0;
    for (const lista of Object.values(postulaciones)) {
      if (!Array.isArray(lista)) continue;
      postulacionesPendientes += lista.filter((p) => p.status === 'postulada').length;
    }
    const enCurso = asignaciones.filter((a) => a.status === 'en_curso').length;
    let informesPendientes = 0;
    for (const lista of Object.values(informes)) {
      if (!Array.isArray(lista)) continue;
      informesPendientes += lista.filter(
        (r) => r.status === 'borrador' || r.status === 'firmado',
      ).length;
    }
    const ancladas = oportunidades.filter((o) => o.subjectType && o.subjectId).length;
    return {
      oportunidadesPublicadas: publicados,
      postulacionesPendientes,
      practicasEnCurso: enCurso,
      informesPendientes,
      ancladasADesafioOProyecto: ancladas,
      totalTenant: oportunidades.length + asignaciones.length,
    };
  }, [oportunidades, postulaciones, asignaciones, informes]);

  const { filas: oportunidadesOrdenadas, orden, alternar } = useOrden(
    oportunidades,
    COLUMNAS_DE_OPORTUNIDADES,
    { clave: 'plazo', direccion: 'asc' },
  );

  const abrirEditorInforme = async (a: Assignment, existente: InternshipReport | null) => {
    setError(null);
    try {
      const vigentes =
        plantillas.length > 0 ? plantillas : await listTemplates({ status: 'vigente' });
      if (plantillas.length === 0) setPlantillas(vigentes);
      const audiencia = esUniversidad ? 'universidad' : 'empresa';
      const tpl = existente
        ? vigentes.find((t) => t.id === existente.templateId) ??
          (await listTemplates().then((todas) => todas.find((t) => t.id === existente.templateId)))
        : (vigentes.find((t) => t.status === 'vigente' && t.audience === audiencia) ??
          vigentes.find((t) => t.status === 'vigente'));
      if (!tpl) {
        setError(
          esUniversidad
            ? 'No hay una plantilla publicada. Crea y publica una en la pestaña Plantillas.'
            : 'La universidad aún no ha publicado una plantilla para este tipo de informe.',
        );
        return;
      }
      const crits = await listTemplateCriteria(tpl.id);
      setPlantillaDelInforme(tpl);
      setCriteriosInforme(crits);
      setInformeEnEdicion(existente);
      setEditandoInformeDe(a.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo abrir el editor de informe.');
    }
  };

  const accion = async (fn: () => Promise<unknown>, oportunidadARefrescar?: string) => {
    setError(null);
    try {
      await fn();
      await Promise.all([recargarOportunidades(), recargarAsignaciones()]);
      // Tras seleccionar/descartar, la lista expandida tiene que releerse: si
      // no, el botón «Registrar inicio» no aparece hasta colapsar y volver.
      if (oportunidadARefrescar) {
        await cargarPostulaciones(oportunidadARefrescar, true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la acción.');
    }
  };

  const cargarPostulaciones = async (oportunidadId: string, forzar = false) => {
    if (!forzar && postulaciones[oportunidadId] !== undefined) return;
    try {
      const lista = await listApplications(oportunidadId);
      setPostulaciones((prev) => ({ ...prev, [oportunidadId]: lista }));
    } catch {
      setPostulaciones((prev) => ({ ...prev, [oportunidadId]: null }));
    }
  };

  const expandir = async (oportunidadId: string) => {
    const abierta = !expandidas[oportunidadId];
    setExpandidas((prev) => ({ ...prev, [oportunidadId]: abierta }));
    if (abierta) await cargarPostulaciones(oportunidadId);
  };

  const cargarSeguimiento = async (assignmentId: string, forzar = false) => {
    // Sin `forzar`, no repite si ya hay lista o error. Tras guardar un
    // checkpoint hay que forzar: setState es asíncrono y el early-return
    // miraba el valor viejo y dejaba la UI sin el resumen recién guardado.
    if (!forzar && checkpoints[assignmentId] !== undefined) return;
    try {
      const lista = await listCheckpoints(assignmentId);
      setCheckpoints((prev) => ({ ...prev, [assignmentId]: lista }));
    } catch {
      setCheckpoints((prev) => ({ ...prev, [assignmentId]: null }));
    }
  };

  if (loading) return <Cargando>Cargando oportunidades…</Cargando>;

  // Prefill desde ficha: aunque el select aún no cargó, no se pierde el ancla.
  const anclaElegida =
    anclas.find((a) => a.value === ancla) ??
    (anclaInicial && ancla === `${anclaInicial.subjectType}:${anclaInicial.subjectId}`
      ? {
          value: ancla,
          label: '',
          subjectType: anclaInicial.subjectType,
          subjectId: anclaInicial.subjectId,
        }
      : undefined);

  const etiquetaAncla = (tipo: string | null | undefined) =>
    tipo === 'challenge' ? 'desafío' : tipo === 'project' ? 'proyecto' : tipo ?? '';

  const etiquetaSeguimiento = (kind: string) =>
    kind === 'seguimiento'
      ? 'Seguimiento'
      : kind === 'evaluacion_intermedia'
        ? 'Evaluación intermedia'
        : kind === 'evaluacion_final'
          ? 'Evaluación final'
          : kind;

  return (
    <div className={styles.root}>
      {error && (
        <div ref={errorRef} tabIndex={-1} className={listStyles.error} role="alert">
          {error}
        </div>
      )}

      {/*
        Orden de lectura (mismo patrón que Necesidades):
        1) resumen breve → 2) SegmentedFilter de sección → 3) lista/tabla.
        Flujo por rol: univ = Oferta → Estudiantes → Oportunidades → Asignaciones → Plantillas;
        empresa = Oportunidades → Asignaciones → Oferta (lectura).
      */}
      <InternshipsDashboard {...resumenDashboard} />

      <div className={`${listStyles.filtros} ${listStyles.filtrosUnaFila}`}>
        <SegmentedFilter<Pestana>
          label="Secciones de prácticas y tesis"
          options={
            esUniversidad
              ? ([
                  { value: 'oferta', label: 'Oferta' },
                  { value: 'estudiantes', label: 'Estudiantes' },
                  { value: 'oportunidades', label: 'Oportunidades' },
                  { value: 'asignaciones', label: 'Asignaciones' },
                  { value: 'plantillas', label: 'Plantillas' },
                ] as const)
              : ([
                  { value: 'oportunidades', label: 'Oportunidades' },
                  { value: 'asignaciones', label: 'Asignaciones' },
                  { value: 'oferta', label: 'Oferta' },
                ] as const)
          }
          value={pestana}
          onChange={(v) => {
            if (!v) return;
            setPestana(v);
            if (v === 'oferta') {
              void Promise.all([listPrograms(), listSupply(), listFrameworks()])
                .then(([p, s, m]) => {
                  setCarreras(p);
                  setCupos(s);
                  setMarcos(m);
                })
                .catch((err) => {
                  setError(err instanceof Error ? err.message : 'No se pudo cargar la oferta.');
                });
            } else if (v === 'estudiantes') {
              void Promise.all([listStudents(), listPrograms()])
                .then(([e, p]) => {
                  setEstudiantes(e);
                  setCarreras(p);
                })
                .catch((err) => {
                  setError(
                    err instanceof Error ? err.message : 'No se pudieron cargar las estudiantes.',
                  );
                });
            } else if (v === 'plantillas') {
              setEditorPlantilla(null);
              void listTemplates()
                .then(setPlantillas)
                .catch((err) => {
                  setError(
                    err instanceof Error ? err.message : 'No se pudieron cargar las plantillas.',
                  );
                });
            }
          }}
        />
      </div>

      {pestana === 'plantillas' && esUniversidad && (
        <section aria-labelledby="plantillas-titulo">
          <h2 id="plantillas-titulo">Plantillas y rúbricas de informe</h2>
          {!esGestorUniv ? (
            <EmptyState
              headingLevel={2}
              icon={<Briefcase aria-hidden="true" focusable="false" />}
              title="Sólo quien gestiona la universidad"
              description={MENSAJE_SOLO_GESTOR_UNIV}
            />
          ) : (
            <>
          <p className={styles.bajada}>
            Una plantilla publicada no se modifica: para cambiar secciones o rúbrica crea una
            versión nueva. La universidad registra la nota oficial (1,0–7,0) y las horas de
            asistencia en el informe.
          </p>
          {plantillas.length === 0 && editorPlantilla === null ? (
            <EmptyState
              headingLevel={2}
              icon={<Briefcase aria-hidden="true" focusable="false" />}
              title="No hay plantillas todavía"
              description="Crea la primera plantilla de informe final o parcial."
            />
          ) : (
            <table className={listStyles.table} aria-label="Plantillas de informe">
              <thead>
                <tr>
                  <th scope="col">Título</th>
                  <th scope="col">Audiencia</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {plantillas.map((t) => (
                  <tr key={t.id} data-testid={`tpl-${t.id}`}>
                    <td data-label="Título">
                      <span className={styles.celdaTitulo}>
                        <span className={styles.tituloFila}>{t.title}</span>
                        {t.version > 1 ? (
                          <span className={styles.fundamento}>Versión {t.version}</span>
                        ) : null}
                      </span>
                    </td>
                    <td data-label="Audiencia">
                      {t.audience === 'universidad' ? 'Universidad' : 'Empresa'}
                    </td>
                    <td data-label="Tipo">{t.reportKind === 'final' ? 'Final' : 'Parcial'}</td>
                    <td data-label="Estado">
                      <Badge status={t.status === 'vigente' ? 'converted' : 'draft'}>
                        {t.status === 'vigente'
                          ? 'Publicada'
                          : t.status === 'borrador'
                            ? 'Borrador'
                            : 'Retirada'}
                      </Badge>
                    </td>
                    <td data-label="Acciones">
                      {!soloLectura &&
                      t.organizationId === organizationId &&
                      (t.status === 'borrador' || t.status === 'vigente') ? (
                        <Button
                          type="button"
                          size="compact"
                          variant="secondary"
                          onClick={() => setEditorPlantilla(t)}
                        >
                          {t.status === 'borrador' ? 'Editar' : 'Nueva versión'}
                        </Button>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {!soloLectura && editorPlantilla === null && (
            <div className={styles.toolbar}>
              <Button
                type="button"
                variant="primary"
                onClick={() => setEditorPlantilla('nueva')}
              >
                + Nueva plantilla
              </Button>
            </div>
          )}
          {!soloLectura && editorPlantilla !== null && (
            <InternshipTemplateEditor
              plantilla={editorPlantilla === 'nueva' ? null : editorPlantilla}
              organizationId={organizationId}
              onSaved={(t) => {
                void listTemplates().then(setPlantillas);
                setEditorPlantilla(t.status === 'borrador' ? t : null);
              }}
              onCancel={() => setEditorPlantilla(null)}
              onError={setError}
            />
          )}
            </>
          )}
        </section>
      )}

      {pestana === 'estudiantes' && esUniversidad && !esGestorUniv && (
        <EmptyState
          headingLevel={2}
          icon={<Briefcase aria-hidden="true" focusable="false" />}
          title="Sólo quien gestiona la universidad"
          description={MENSAJE_SOLO_GESTOR_UNIV}
        />
      )}

      {pestana === 'estudiantes' && esGestorUniv && (
        <div>
          {(() => {
            const periodos = Array.from(
              new Set(
                estudiantes
                  .map((e) => e.period?.trim())
                  .filter((p): p is string => Boolean(p)),
              ),
            ).sort();
            const estudiantesVisibles = filtroPeriodo
              ? estudiantes.filter((e) => e.period === filtroPeriodo)
              : estudiantes;
            return (
              <>
          {periodos.length > 0 && (
            <div className={listStyles.filtros}>
              <Select
                id="filtro-periodo"
                label="Período"
                value={filtroPeriodo}
                onChange={(e) => setFiltroPeriodo(e.target.value)}
                options={[
                  { value: '', label: 'Todos los períodos' },
                  ...periodos.map((p) => ({ value: p, label: p })),
                ]}
              />
            </div>
          )}
          {estudiantesVisibles.length === 0 ? (
            <EmptyState
              headingLevel={2}
              icon={<Briefcase aria-hidden="true" focusable="false" />}
              title="Aún no hay estudiantes inscritas"
              description="Inscribe a quien tendrá práctica, con su consentimiento registrado."
            />
          ) : (
            <table className={listStyles.table} aria-label="Estudiantes inscritas">
              <thead>
                <tr>
                  <th scope="col">Nombre</th>
                  <th scope="col">Carrera</th>
                  <th scope="col">Período</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
              {estudiantesVisibles.map((e) => (
                  <tr key={e.id}>
                    <td data-label="Nombre">
                      <span className={styles.tituloFila}>{e.fullName ?? 'Sin nombre'}</span>
                    </td>
                    <td data-label="Carrera">
                      {e.programName ?? 'Carrera'}
                      {e.cohortYear ? ` · cohorte ${e.cohortYear}` : ''}
                      {e.programYear ? ` · ${e.programYear}º` : ''}
                      {e.expectedGraduationYear ? ` · tit. ${e.expectedGraduationYear}` : ''}
                    </td>
                    <td data-label="Período" className={listStyles.date}>
                      {e.period}
                    </td>
                    <td data-label="Estado">
                      <Badge status={e.status === 'disponible' ? 'converted' : 'draft'}>
                        {e.status === 'disponible'
                          ? 'Disponible'
                          : e.status === 'en_practica'
                            ? 'En práctica'
                            : e.status === 'retirada'
                              ? 'Retirada'
                              : e.status}
                      </Badge>
                    </td>
                    <td data-label="Acciones">
                      {e.status !== 'retirada' ? (
                        <Button
                          variant="tertiary"
                          size="compact"
                          type="button"
                          onClick={() =>
                            void accion(async () => {
                              await withdrawStudent(e.id);
                              setEstudiantes(await listStudents());
                            })
                          }
                        >
                          Retirar
                        </Button>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <div className={styles.toolbar}>
            <Button
              type="button"
              variant="primary"
              size="compact"
              aria-expanded={altaEstudianteAbierta}
              onClick={() => setAltaEstudianteAbierta((v) => !v)}
            >
              {altaEstudianteAbierta ? 'Ocultar formulario' : '+ Inscribir estudiante'}
            </Button>
          </div>
          {altaEstudianteAbierta && (
            <BloqueAlta
              titulo="Inscribir estudiante con consentimiento"
              descripcion="La universidad registra el nombre, la carrera y el período, y declara el consentimiento de la estudiante. Sin menores en esta oleada."
              acciones={
                <Button
                  type="button"
                  disabled={
                    nombreEstudiante.trim().length < MIN_NOMBRE_ESTUDIANTE ||
                    !carreraEstudiante ||
                    !periodoEstudiante
                  }
                  onClick={() =>
                    void accion(async () => {
                      await createStudent({
                        fullName: nombreEstudiante.trim(),
                        programId: carreraEstudiante,
                        period: periodoEstudiante,
                        consentConfirmed: true,
                        cohortYear: cohorteEstudiante ? Number(cohorteEstudiante) : undefined,
                        programYear: anioCarreraEstudiante
                          ? Number(anioCarreraEstudiante)
                          : undefined,
                        expectedGraduationYear: titulacionEstudiante
                          ? Number(titulacionEstudiante)
                          : undefined,
                      });
                      setNombreEstudiante('');
                      setAltaEstudianteAbierta(false);
                      setEstudiantes(await listStudents());
                    })
                  }
                >
                  Inscribir con consentimiento
                </Button>
              }
            >
              <Input
                id="est-nombre"
                label="Nombre de la estudiante"
                value={nombreEstudiante}
                onChange={(e) => setNombreEstudiante(e.target.value)}
                required
              />
              <Select
                id="est-carrera"
                label="Carrera"
                value={carreraEstudiante}
                onChange={(e) => setCarreraEstudiante(e.target.value)}
                options={[
                  { value: '', label: 'Elige una carrera' },
                  ...carreras
                    .filter((c) => c.organizationId === organizationId && c.status === 'activa')
                    .map((c) => ({ value: c.id, label: c.name })),
                ]}
              />
              <Input
                id="est-periodo"
                label="Período"
                value={periodoEstudiante}
                onChange={(e) => setPeriodoEstudiante(e.target.value)}
              />
              <Input
                id="est-cohorte"
                label="Año de ingreso (cohorte)"
                type="number"
                value={cohorteEstudiante}
                onChange={(e) => setCohorteEstudiante(e.target.value)}
              />
              <Input
                id="est-anio-carrera"
                label="Año de carrera (1–15)"
                type="number"
                value={anioCarreraEstudiante}
                onChange={(e) => setAnioCarreraEstudiante(e.target.value)}
              />
              <Input
                id="est-titulacion"
                label="Año esperado de titulación"
                type="number"
                value={titulacionEstudiante}
                onChange={(e) => setTitulacionEstudiante(e.target.value)}
              />
            </BloqueAlta>
          )}
              </>
            );
          })()}
        </div>
      )}

      {pestana === 'oferta' && esUniversidad && !esGestorUniv && (
        <EmptyState
          headingLevel={2}
          icon={<Briefcase aria-hidden="true" focusable="false" />}
          title="Sólo quien gestiona la universidad"
          description={MENSAJE_SOLO_GESTOR_UNIV}
        />
      )}

      {pestana === 'oferta' && (esGestorUniv || !esUniversidad) && (
        <section aria-labelledby="oferta-titulo">
          <h2 id="oferta-titulo">Oferta universitaria</h2>
          {!esGestorUniv && (
            <p className={styles.fundamento}>
              Aquí ves las carreras activas y los cupos publicados del ecosistema. Sólo una
              universidad administra los suyos.
            </p>
          )}
          {carreras.length === 0 ? (
            <p className={styles.meta}>Todavía no hay carreras declaradas.</p>
          ) : (
            <table className={listStyles.table} aria-label="Carreras">
              <thead>
                <tr>
                  <th scope="col">Carrera</th>
                  <th scope="col">Nivel</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Organización</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {carreras.map((c) => (
                  <tr key={c.id}>
                    <td data-label="Carrera">
                      <span className={styles.tituloFila}>{c.name}</span>
                    </td>
                    <td data-label="Nivel">
                      {c.level === 'tecnico'
                        ? 'Técnico'
                        : c.level === 'profesional'
                          ? 'Profesional'
                          : c.level === 'postgrado'
                            ? 'Postgrado'
                            : c.level}
                    </td>
                    <td data-label="Estado">
                      <Badge status={c.status === 'activa' ? 'converted' : 'draft'}>
                        {c.status === 'activa'
                          ? 'Activa'
                          : c.status === 'archivada'
                            ? 'Archivada'
                            : c.status}
                      </Badge>
                    </td>
                    <td data-label="Organización" className={listStyles.organizacion}>
                      {nombreOrganizacionSinPartir(c.organizationName) || '—'}
                    </td>
                    <td data-label="Acciones">
                      {esUniversidad &&
                      c.organizationId === organizationId &&
                      c.status === 'activa' ? (
                        <Button
                          variant="tertiary"
                          size="compact"
                          type="button"
                          onClick={() =>
                            void accion(async () => {
                              await archiveProgram(c.id);
                              setCarreras(await listPrograms());
                            })
                          }
                        >
                          Archivar
                        </Button>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {esGestorUniv && (
            <div className={styles.toolbar}>
              <Button
                type="button"
                variant="primary"
                size="compact"
                aria-expanded={altaCarreraAbierta}
                onClick={() => setAltaCarreraAbierta((v) => !v)}
              >
                {altaCarreraAbierta ? 'Ocultar formulario' : '+ Declarar una carrera'}
              </Button>
            </div>
          )}
          {esGestorUniv && altaCarreraAbierta && (
            <BloqueAlta
              titulo="Declarar una carrera"
              acciones={
                <Button
                  type="button"
                  variant="primary"
                  onClick={() =>
                    void accion(async () => {
                      await createProgram({
                        name: nombreCarrera.trim(),
                        level: nivelCarrera,
                      });
                      setNombreCarrera('');
                      setCarreras(await listPrograms());
                      setAltaCarreraAbierta(false);
                    })
                  }
                  disabled={nombreCarrera.trim().length < MIN_NOMBRE_CARRERA}
                >
                  Guardar carrera
                </Button>
              }
            >
              <Input
                id="carrera-nombre"
                label="Nombre de la carrera"
                value={nombreCarrera}
                onChange={(e) => setNombreCarrera(e.target.value)}
                required
              />
              <Select
                id="carrera-nivel"
                label="Nivel"
                value={nivelCarrera}
                onChange={(e) => setNivelCarrera(e.target.value)}
                options={[
                  { value: 'tecnico', label: 'Técnico' },
                  { value: 'profesional', label: 'Profesional' },
                  { value: 'postgrado', label: 'Postgrado' },
                ]}
              />
            </BloqueAlta>
          )}
          {cupos.length === 0 ? (
            <p className={styles.meta}>Todavía no hay cupos publicados.</p>
          ) : (
            <table className={listStyles.table} aria-label="Cupos del período">
              <thead>
                <tr>
                  <th scope="col">Carrera</th>
                  <th scope="col">Período</th>
                  <th scope="col">Cupos</th>
                  <th scope="col">Horas</th>
                  <th scope="col">Estado</th>
                </tr>
              </thead>
              <tbody>
                {cupos.map((s) => (
                  <tr key={s.id}>
                    <td data-label="Carrera">
                      <span className={styles.tituloFila}>{s.programName ?? 'Carrera'}</span>
                    </td>
                    <td data-label="Período" className={listStyles.date}>
                      {s.period}
                    </td>
                    <td data-label="Cupos">
                      {s.studentsMin}–{s.studentsMax}
                    </td>
                    <td data-label="Horas" className={listStyles.date}>
                      {s.hoursRequired
                        ? `${s.hoursRequired} h${s.durationWeeks ? ` · ${s.durationWeeks} sem.` : ''}`
                        : '—'}
                    </td>
                    <td data-label="Estado">
                      <Badge status={s.status === 'publicada' ? 'converted' : 'draft'}>
                        {s.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {esUniversidad && esGestorUniv && (
            <div className={styles.toolbar}>
              <Button
                type="button"
                variant="secondary"
                size="compact"
                aria-expanded={altaCupoAbierta}
                onClick={() => setAltaCupoAbierta((v) => !v)}
              >
                {altaCupoAbierta ? 'Ocultar formulario' : '+ Publicar cupos del período'}
              </Button>
            </div>
          )}
          {esUniversidad && esGestorUniv && altaCupoAbierta && (
            <BloqueAlta
              titulo="Publicar cupos del período"
              acciones={
                <Button
                  type="button"
                  variant="primary"
                  disabled={!carreraCupo || Number(cupoMin) < 1 || Number(cupoMax) < Number(cupoMin)}
                  onClick={() =>
                    void accion(async () => {
                      const horas = Number(horasCupo);
                      const semanas = Number(semanasCupo);
                      const creado = await createSupply({
                        programId: carreraCupo,
                        period: periodoCupo,
                        kinds: ['practica'],
                        studentsMin: Number(cupoMin),
                        studentsMax: Number(cupoMax),
                        hoursRequired: Number.isFinite(horas) && horas > 0 ? horas : undefined,
                        durationWeeks:
                          Number.isFinite(semanas) && semanas > 0 ? semanas : undefined,
                      });
                      await publishSupply(creado.id);
                      setCupos(await listSupply());
                      setAltaCupoAbierta(false);
                    })
                  }
                >
                  Guardar y publicar cupo
                </Button>
              }
            >
              <Select
                id="cupo-carrera"
                label="Carrera"
                value={carreraCupo}
                onChange={(e) => setCarreraCupo(e.target.value)}
                options={[
                  { value: '', label: 'Elige una carrera' },
                  ...carreras
                    .filter((c) => c.organizationId === organizationId && c.status === 'activa')
                    .map((c) => ({ value: c.id, label: c.name })),
                ]}
              />
              <Input
                id="cupo-periodo"
                label="Período (año o semestre)"
                value={periodoCupo}
                onChange={(e) => setPeriodoCupo(e.target.value)}
              />
              <Input
                id="cupo-min"
                label="Cupos mínimos"
                type="number"
                value={cupoMin}
                onChange={(e) => setCupoMin(e.target.value)}
              />
              <Input
                id="cupo-max"
                label="Cupos máximos"
                type="number"
                value={cupoMax}
                onChange={(e) => setCupoMax(e.target.value)}
              />
              <Input
                id="cupo-horas"
                label="Horas requeridas"
                type="number"
                value={horasCupo}
                onChange={(e) => {
                  const v = e.target.value;
                  setHorasCupo(v);
                  const h = Number(v);
                  if (Number.isFinite(h) && h > 0) {
                    setSemanasCupo(String(Math.ceil(h / 40)));
                  }
                }}
              />
              <p className={styles.meta}>
                {Number(horasCupo) > 0
                  ? `${(Number(horasCupo) / 8).toLocaleString('es-CL', { maximumFractionDigits: 1 })} jornadas (8 h) · semanas sugeridas editables abajo`
                  : 'Indica horas para ver jornadas (8 h) y semanas sugeridas.'}
              </p>
              <Input
                id="cupo-semanas"
                label="Semanas de duración"
                type="number"
                value={semanasCupo}
                onChange={(e) => setSemanasCupo(e.target.value)}
              />
            </BloqueAlta>
          )}
          {marcos.length === 0 ? (
            <p className={styles.meta}>Todavía no hay marcos registrados.</p>
          ) : (
            <table className={listStyles.table} aria-label="Marcos de prácticas">
              <thead>
                <tr>
                  <th scope="col">Empresa</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {marcos.map((m) => (
                  <tr key={m.id}>
                    <td data-label="Empresa">
                      <span className={styles.tituloFila}>
                        {m.companyName ?? m.companyOrganizationId}
                      </span>
                    </td>
                    <td data-label="Estado">
                      <Badge status={m.status === 'vigente' ? 'converted' : 'draft'}>
                        {m.status === 'vigente' ? 'Vigente' : m.status}
                      </Badge>
                    </td>
                    <td data-label="Acciones">
                      {m.status === 'vigente' ? (
                        <Button
                          type="button"
                          size="compact"
                          variant="tertiary"
                          onClick={() =>
                            void accion(async () => {
                              await terminateFramework(m.id);
                              setMarcos(await listFrameworks());
                            })
                          }
                        >
                          Terminar
                        </Button>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {esGestorUniv && (
            <div className={styles.toolbar}>
              <Button
                type="button"
                variant="secondary"
                size="compact"
                aria-expanded={altaMarcoAbierta}
                onClick={() => setAltaMarcoAbierta((v) => !v)}
              >
                {altaMarcoAbierta ? 'Ocultar formulario' : '+ Registrar marco con una empresa'}
              </Button>
            </div>
          )}
          {esGestorUniv && altaMarcoAbierta && (
            <BloqueAlta
              titulo="Marco de prácticas con una empresa"
              descripcion="Vincula a una empresa para dirigir cupos a ella. Sin marco, las oportunidades siguen el alcance que tenga la plataforma."
              acciones={
                <Button
                  type="button"
                  disabled={!empresaMarco.trim()}
                  onClick={() =>
                    void accion(async () => {
                      await createFramework({ companyOrganizationId: empresaMarco.trim() });
                      setEmpresaMarco('');
                      setAltaMarcoAbierta(false);
                      setMarcos(await listFrameworks());
                    })
                  }
                >
                  Registrar marco
                </Button>
              }
            >
              <Input
                id="marco-empresa"
                label="Organización de la empresa"
                value={empresaMarco}
                onChange={(e) => setEmpresaMarco(e.target.value)}
                aria-describedby="marco-empresa-ayuda"
              />
              <p id="marco-empresa-ayuda" className={styles.meta}>
                Indica la organización empresa con la que tu universidad acuerda prácticas.
              </p>
            </BloqueAlta>
          )}
        </section>
      )}

      {pestana === 'oferta' || pestana === 'estudiantes' || pestana === 'plantillas'
        ? null
        : pestana === 'asignaciones' ? (
        <section aria-labelledby="asignaciones-titulo">
          <h2 id="asignaciones-titulo">Asignaciones</h2>
          {asignaciones.length === 0 ? (
            <EmptyState
              headingLevel={2}
              icon={<Briefcase aria-hidden="true" focusable="false" />}
              title="Todavía no hay prácticas en curso"
              description={MENSAJE_POSTULACION_CERRADA}
            />
          ) : (
            <table className={listStyles.table} aria-label="Asignaciones de prácticas">
              <thead>
                <tr>
                  <th scope="col">Práctica</th>
                  <th scope="col">Participante</th>
                  <th scope="col">Inicio</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              {asignaciones.map((a) => {
                const esPublicadora = a.publisherOrganizationId === organizationId;
                const enCurso = a.status === 'en_curso';
                const segs = checkpoints[a.id];
                const detalleAbierto = detalleAsignacion === a.id;
                return (
                  <tbody key={a.id} data-testid={`asig-${a.id}`}>
                  <tr>
                    <td data-label="Práctica">
                      <span className={styles.tituloFila}>
                        {a.opportunityTitle?.trim() || 'Práctica sin título'}
                      </span>
                    </td>
                    <td data-label="Participante">
                      {a.applicantName?.trim() || 'Participante'}
                    </td>
                    <td data-label="Inicio" className={listStyles.date}>
                      {fechaDeCalendario(a.startsOn) || '—'}
                      {a.endsOn && fechaDeCalendario(a.endsOn)
                        ? ` · ${fechaDeCalendario(a.endsOn)}`
                        : ''}
                    </td>
                    <td data-label="Estado">
                      <Badge status={enCurso ? 'converted' : 'draft'}>
                        {a.status === 'en_curso'
                          ? 'En curso'
                          : a.status === 'completada'
                            ? 'Completada'
                            : 'Interrumpida'}
                      </Badge>
                    </td>
                    <td data-label="Acciones">
                      <span className={styles.accionesCelda}>
                        {enCurso ? (
                          <Button
                            variant="primary"
                            size="compact"
                            onClick={() => {
                              setDetalleAsignacion(a.id);
                              setSeguimientoDe(a.id);
                              void cargarSeguimiento(a.id);
                            }}
                          >
                            Registrar seguimiento
                          </Button>
                        ) : null}
                        <button
                          type="button"
                          className={styles.enlaceAccion}
                          aria-expanded={detalleAbierto}
                          onClick={() => {
                            const abrir = !detalleAbierto;
                            setDetalleAsignacion(abrir ? a.id : null);
                            if (abrir) {
                              void cargarSeguimiento(a.id);
                              void listReports(a.id)
                                .then((r) => setInformes((prev) => ({ ...prev, [a.id]: r })))
                                .catch(() =>
                                  setInformes((prev) => ({ ...prev, [a.id]: null })),
                                );
                            }
                          }}
                        >
                          {detalleAbierto ? 'Ocultar detalle' : 'Ver detalle'}
                        </button>
                      </span>
                    </td>
                  </tr>
                  {detalleAbierto && (
                  <tr>
                    <td colSpan={5}>
                    <div className={styles.detalleExpandido}>
                      {a.closingNote?.trim() ? (
                        <span className={styles.meta}>
                          Nota de cierre: {a.closingNote.trim()}
                        </span>
                      ) : null}
                      {segs === null && (
                        <span className={styles.fundamento} role="status">
                          No se pudo leer el seguimiento.
                        </span>
                      )}
                      {Array.isArray(segs) &&
                        segs.map((c) => (
                          <span key={c.id} className={styles.fundamento}>
                            {fechaDeCalendario(c.occurredOn)} · {etiquetaSeguimiento(c.kind)}
                            {c.score != null ? ` · nota ${c.score}` : ''}: {c.summary}
                          </span>
                        ))}
                      {Array.isArray(informes[a.id]) &&
                        (informes[a.id] as InternshipReport[]).map((r) =>
                          // Si el editor está abierto para este informe, no
                          // repetir la línea de meta encima del contenido.
                          editandoInformeDe === a.id &&
                          (informeEnEdicion?.id === r.id ||
                            (informeEnEdicion === null && r.status === 'borrador')) ? null : (
                          <span key={r.id} className={styles.fundamento} data-testid={`inf-${r.id}`}>
                            Informe {r.periodLabel}
                            {' · '}
                            {r.authorOrganizationId === organizationId
                              ? esUniversidad
                                ? 'de la universidad'
                                : 'de la empresa'
                              : esUniversidad
                                ? 'de la empresa'
                                : 'de la universidad'}
                            {' · '}
                            {r.status === 'borrador'
                              ? 'Borrador'
                              : r.status === 'firmado'
                                ? 'Firmado'
                                : 'Recibido'}
                            {r.finalGrade != null ? ` · nota oficial ${r.finalGrade}` : ''}
                            {r.attendedHours != null ? ` · ${r.attendedHours} h` : ''}
                            {r.status === 'firmado' &&
                              r.authorOrganizationId !== organizationId && (
                                <>
                                  {' '}
                                  <Button
                                    type="button"
                                    size="compact"
                                    onClick={() =>
                                      void accion(async () => {
                                        await receiveReport(r.id);
                                        const recibidos = await listReports(a.id);
                                        setInformes((prev) => ({
                                          ...prev,
                                          [a.id]: recibidos,
                                        }));
                                      })
                                    }
                                  >
                                    Acusar recibo
                                  </Button>
                                </>
                              )}
                          </span>
                          ),
                        )}
                      {editandoInformeDe === a.id && plantillaDelInforme && (
                        <>
                      {/* Nuevo borrador: menciona firmados de arriba sólo si existen. */}
                      {informeEnEdicion === null && (
                        <p className={styles.meta} data-testid="informe-nuevo-aviso">
                          Nuevo borrador de{' '}
                          {esUniversidad ? 'la universidad' : 'la empresa'}.
                          {(informes[a.id] ?? []).some(
                            (r) => r.status === 'firmado' || r.status === 'recibido',
                          )
                            ? ' Los informes firmados de arriba son otros documentos de esta práctica.'
                            : ''}
                        </p>
                      )}
                        <InternshipReportEditor
                          assignment={a}
                          report={informeEnEdicion}
                          template={plantillaDelInforme}
                          criteria={criteriosInforme}
                          esUniversidad={esUniversidad}
                          organizationId={organizationId}
                          onSaved={(guardado) => {
                            setInformeEnEdicion(guardado);
                            void listReports(a.id).then((lista) =>
                              setInformes((prev) => ({ ...prev, [a.id]: lista })),
                            );
                          }}
                          onSigned={(firmado) => {
                            // Queda abierto en modo lectura: firmar no debe
                            // hacer desaparecer el contenido que se firmó.
                            setInformeEnEdicion(firmado);
                            void listReports(a.id).then((lista) =>
                              setInformes((prev) => ({ ...prev, [a.id]: lista })),
                            );
                          }}
                          onCancel={() => {
                            setEditandoInformeDe(null);
                            setInformeEnEdicion(null);
                            setPlantillaDelInforme(null);
                          }}
                          onError={setError}
                        />
                        </>
                      )}
                      {enCurso && seguimientoDe === a.id && (
                        <form
                          className={styles.formulario}
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (esCorto(segResumen, MIN_RESUMEN_SEGUIMIENTO)) {
                              setError(
                                avisoDelMinimo('El resumen del seguimiento', MIN_RESUMEN_SEGUIMIENTO),
                              );
                              return;
                            }
                            void accion(async () => {
                              await addCheckpoint(a.id, {
                                occurredOn: segFecha,
                                kind: segTipo,
                                summary: segResumen.trim(),
                                score: segNota ? Number(segNota) : undefined,
                              });
                              setSeguimientoDe(null);
                              setSegFecha('');
                              setSegResumen('');
                              setSegNota('');
                              await cargarSeguimiento(a.id, true);
                            });
                          }}
                        >
                          <Input
                            id={`seg-fecha-${a.id}`}
                            required
                            label="Fecha del seguimiento"
                            type="date"
                            size="compact"
                            value={segFecha}
                            onChange={(e) => setSegFecha(e.target.value)}
                          />
                          <Select
                            id={`seg-tipo-${a.id}`}
                            label="Tipo"
                            value={segTipo}
                            onChange={(e) => setSegTipo(e.target.value)}
                            options={[
                              { value: 'seguimiento', label: 'Seguimiento' },
                              { value: 'evaluacion_intermedia', label: 'Evaluación intermedia' },
                              { value: 'evaluacion_final', label: 'Evaluación final' },
                            ]}
                          />
                          <Input
                            id={`seg-resumen-${a.id}`}
                            required
                            label="Qué se observó"
                            size="compact"
                            value={segResumen}
                            onChange={(e) => setSegResumen(e.target.value)}
                            aria-describedby={
                              esCorto(segResumen, MIN_RESUMEN_SEGUIMIENTO)
                                ? `seg-resumen-${a.id}-min`
                                : undefined
                            }
                          />
                          {esCorto(segResumen, MIN_RESUMEN_SEGUIMIENTO) && (
                            <NotaDelMinimo
                              id={`seg-resumen-${a.id}-min`}
                              minimo={MIN_RESUMEN_SEGUIMIENTO}
                              para="registrar el seguimiento"
                            />
                          )}
                          <Input
                            id={`seg-nota-${a.id}`}
                            label="Nota (1 a 7, opcional)"
                            type="number"
                            size="compact"
                            value={segNota}
                            onChange={(e) => setSegNota(e.target.value)}
                          />
                          <Button
                            type="submit"
                            variant="secondary"
                            disabled={!segFecha || esCorto(segResumen, MIN_RESUMEN_SEGUIMIENTO)}
                            aria-describedby={
                              esCorto(segResumen, MIN_RESUMEN_SEGUIMIENTO)
                                ? `seg-resumen-${a.id}-min`
                                : undefined
                            }
                          >
                            Guardar seguimiento
                          </Button>
                          <Button variant="tertiary" onClick={() => setSeguimientoDe(null)}>
                            Cancelar
                          </Button>
                        </form>
                      )}
                      {enCurso && cerrando === a.id && esPublicadora && (
                        <form
                          className={styles.formulario}
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (esCorto(cierreNota, MIN_NOTA_CIERRE_PRACTICA)) {
                              setError(
                                avisoDelMinimo('La nota de cierre', MIN_NOTA_CIERRE_PRACTICA),
                              );
                              return;
                            }
                            void accion(async () => {
                              await closeAssignment(a.id, {
                                status: cierreEstado,
                                note: cierreNota.trim(),
                              });
                              setCerrando(null);
                              setCierreNota('');
                            });
                          }}
                        >
                          <Select
                            id={`cierre-estado-${a.id}`}
                            label="Cómo terminó"
                            value={cierreEstado}
                            onChange={(e) =>
                              setCierreEstado(e.target.value as 'completada' | 'interrumpida')
                            }
                            options={[
                              { value: 'completada', label: 'Completada' },
                              { value: 'interrumpida', label: 'Interrumpida' },
                            ]}
                          />
                          <Input
                            id={`cierre-nota-${a.id}`}
                            required
                            label="Nota de cierre"
                            size="compact"
                            value={cierreNota}
                            onChange={(e) => setCierreNota(e.target.value)}
                            aria-describedby={
                              esCorto(cierreNota, MIN_NOTA_CIERRE_PRACTICA)
                                ? `cierre-nota-${a.id}-min`
                                : undefined
                            }
                          />
                          {esCorto(cierreNota, MIN_NOTA_CIERRE_PRACTICA) && (
                            <NotaDelMinimo
                              id={`cierre-nota-${a.id}-min`}
                              minimo={MIN_NOTA_CIERRE_PRACTICA}
                              para="cerrar la práctica"
                            />
                          )}
                          <Button
                            type="submit"
                            variant="secondary"
                            disabled={esCorto(cierreNota, MIN_NOTA_CIERRE_PRACTICA)}
                            aria-describedby={
                              esCorto(cierreNota, MIN_NOTA_CIERRE_PRACTICA)
                                ? `cierre-nota-${a.id}-min`
                                : undefined
                            }
                          >
                            Cerrar práctica
                          </Button>
                          <Button variant="tertiary" onClick={() => setCerrando(null)}>
                            Dejarla en curso
                          </Button>
                        </form>
                      )}
                      <span className={styles.accionesCelda}>
                        {enCurso &&
                          editandoInformeDe !== a.id &&
                          (() => {
                            const lista = Array.isArray(informes[a.id])
                              ? (informes[a.id] as InternshipReport[])
                              : [];
                            const borradorPropio =
                              lista.find(
                                (r) =>
                                  r.status === 'borrador' &&
                                  r.authorOrganizationId === organizationId,
                              ) ?? null;
                            // Si ya hay informe final firmado propio del período y no
                            // hay borrador, no se abre uno nuevo: se muestra el firmado.
                            const firmadoPropioFinal =
                              lista.find(
                                (r) =>
                                  r.status === 'firmado' &&
                                  r.authorOrganizationId === organizationId &&
                                  (r.periodLabel === 'final' || !r.periodLabel),
                              ) ?? null;
                            const soloLecturaFirmado =
                              !borradorPropio && firmadoPropioFinal != null;
                            const etiqueta = borradorPropio
                              ? 'Editar informe'
                              : soloLecturaFirmado
                                ? 'Ver informe firmado'
                                : 'Redactar informe';
                            return (
                              <Button
                                variant="secondary"
                                size="compact"
                                onClick={() =>
                                  void (async () => {
                                    const abrirCon = async (
                                      listaActual: InternshipReport[],
                                    ) => {
                                      const borrador =
                                        listaActual.find(
                                          (r) =>
                                            r.status === 'borrador' &&
                                            r.authorOrganizationId === organizationId,
                                        ) ?? null;
                                      if (borrador) {
                                        await abrirEditorInforme(a, borrador);
                                        return;
                                      }
                                      const firmado =
                                        listaActual.find(
                                          (r) =>
                                            r.status === 'firmado' &&
                                            r.authorOrganizationId === organizationId &&
                                            (r.periodLabel === 'final' || !r.periodLabel),
                                        ) ?? null;
                                      if (firmado) {
                                        await abrirEditorInforme(a, firmado);
                                        return;
                                      }
                                      await abrirEditorInforme(a, null);
                                    };
                                    if (informes[a.id] === undefined) {
                                      try {
                                        const cargados = await listReports(a.id);
                                        setInformes((prev) => ({
                                          ...prev,
                                          [a.id]: cargados,
                                        }));
                                        await abrirCon(cargados);
                                        return;
                                      } catch {
                                        setInformes((prev) => ({ ...prev, [a.id]: null }));
                                      }
                                    }
                                    await abrirCon(lista);
                                  })()
                                }
                              >
                                {etiqueta}
                              </Button>
                            );
                          })()}
                        {enCurso && esPublicadora && cerrando !== a.id && (
                          <Button
                            variant="secondary"
                            size="compact"
                            onClick={() => setCerrando(a.id)}
                          >
                            Cerrar práctica
                          </Button>
                        )}
                      </span>
                    </div>
                    </td>
                  </tr>
                  )}
                  </tbody>
                );
              })}
            </table>
          )}
        </section>
      ) : (
        <>
          {esUniversidad && (
            <div className={styles.filtro}>
              <Select
                id="filtro-dirigidas"
                label="Dirigidas a una de mis carreras"
                value={filtroCarrera}
                onChange={(e) => {
                  setFiltroCarrera(e.target.value);
                }}
                options={[
                  { value: '', label: 'Todas las oportunidades visibles' },
                  ...carreras
                    .filter((c) => c.organizationId === organizationId)
                    .map((c) => ({ value: c.id, label: c.name })),
                ]}
              />
            </div>
          )}
      {fallo ? (
        <FalloDeCarga
          que="No se pudieron cargar las oportunidades de práctica y tesis."
          detalle={fallo.detalle}
          onReintentar={() => void cargar()}
        />
      ) : oportunidades.length === 0 ? (
        <EmptyState
          headingLevel={2}
          icon={<Briefcase aria-hidden="true" focusable="false" />}
          title="No hay oportunidades de práctica ni tesis"
          description="Aquí se ven las tuyas y las que otras instituciones han publicado. La primera se crea en el bloque de abajo. La postulación todavía no está disponible en la plataforma."
        />
      ) : (
        <>
          <ListaCortada
            mostradas={oportunidades.length}
            total={totalOportunidades}
            tope={TOPE_DEL_LISTADO}
          />
          <table className={listStyles.table} aria-label="Oportunidades de práctica y tesis">
            <thead>
              <tr>
                <CabeceraOrdenable clave="title" orden={orden} alternar={alternar}>
                  Título
                </CabeceraOrdenable>
                <CabeceraOrdenable clave="organization" orden={orden} alternar={alternar}>
                  Organización
                </CabeceraOrdenable>
                <CabeceraOrdenable clave="kind" orden={orden} alternar={alternar}>
                  Tipo
                </CabeceraOrdenable>
                <CabeceraOrdenable clave="plazo" orden={orden} alternar={alternar}>
                  Plazo
                </CabeceraOrdenable>
                <CabeceraOrdenable clave="status" orden={orden} alternar={alternar}>
                  Estado
                </CabeceraOrdenable>
                <th scope="col">Vínculo</th>
                <th scope="col">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {oportunidadesOrdenadas.map((o) => {
              const esMia = o.organizationId === organizationId;
              const cerrada = plazoCerrado(o);
              const abierta = !!expandidas[o.id];
              const suyas = postulaciones[o.id];
              const noSePudieron = suyas === null;
              const leidas = Array.isArray(suyas) ? suyas : [];
              const anclaHref =
                o.subjectType === 'challenge' && o.subjectId
                  ? `/challenges/${o.subjectId}`
                  : o.subjectType === 'project' && o.subjectId
                    ? `/projects/${o.subjectId}`
                    : null;
              const anclaTexto =
                o.subjectType && o.subjectId
                  ? anclas.find(
                      (a) => a.subjectType === o.subjectType && a.subjectId === o.subjectId,
                    )?.label ?? `Vinculada a ${etiquetaAncla(o.subjectType)}`
                  : null;
              const destacada = oportunidadDestacada === o.id;

              return (
                <Fragment key={o.id}>
                <tr
                  ref={destacada ? filaDestacadaRef : undefined}
                  className={destacada ? styles.filaDestacada : undefined}
                  data-testid={`op-${o.id}`}
                >
                  <td data-label="Título">
                    {/* Título + descripción en columna (mismo patrón que Necesidades:
                        línea primaria y secundaria, nunca pegadas en línea). */}
                    <span className={styles.celdaTitulo}>
                      <span className={styles.tituloFila}>{o.title}</span>
                      {o.description?.trim() ? (
                        <span className={styles.fundamento}>{o.description.trim()}</span>
                      ) : null}
                    </span>
                  </td>
                  <td data-label="Organización" className={listStyles.organizacion}>
                    {nombreOrganizacionSinPartir(o.organizationName)}
                  </td>
                  <td data-label="Tipo">{internshipKindLabel(o.kind)}</td>
                  <td data-label="Plazo" className={listStyles.date}>
                    {o.applicationsCloseOn
                      ? cerrada
                        ? `Cerró ${fechaAtomica(o.applicationsCloseOn)}`
                        : fechaAtomica(o.applicationsCloseOn)
                      : '—'}
                  </td>
                  <td data-label="Estado">
                    <Badge status={o.status === 'publicada' && !cerrada ? 'converted' : 'draft'}>
                      {cerrada ? 'Plazo cerrado' : internshipStatusLabel(o.status)}
                      {o.vacancies > 1 ? ` · ${o.vacancies}` : ''}
                    </Badge>
                  </td>
                  <td data-label="Vínculo">
                    {anclaHref && anclaTexto ? (
                      <Link href={anclaHref} className={listStyles.titleLink}>
                        {anclaTexto}
                      </Link>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td data-label="Acciones">
                    <span className={styles.accionesCelda}>
                      {esUniversidad &&
                      o.status === 'publicada' &&
                      !cerrada &&
                      !esMia &&
                      !soloLectura ? (
                        <Button
                          variant="primary"
                          size="compact"
                          onClick={() => {
                            setPostulando(o.id);
                            setExpandidas((prev) => ({ ...prev, [o.id]: true }));
                            setInscripcionPostula('');
                            setMotivacionPostula('');
                            void listStudents({ status: 'disponible' })
                              .then(setEstudiantes)
                              .catch(() => undefined);
                          }}
                        >
                          Postular
                        </Button>
                      ) : esMia && o.status === 'borrador' && !soloLectura ? (
                        <Button
                          variant="secondary"
                          size="compact"
                          onClick={() => setPublicando(o.id)}
                        >
                          Publicar
                        </Button>
                      ) : null}
                      <button
                        type="button"
                        className={styles.enlaceAccion}
                        aria-expanded={abierta}
                        onClick={() => void expandir(o.id)}
                      >
                        {abierta ? 'Ocultar detalle' : 'Ver detalle'}
                      </button>
                    </span>
                    {(abierta || postulando === o.id || publicando === o.id) && (
                      <div className={styles.detalleExpandido}>
                    {postulando === o.id && esUniversidad && (
                      <form
                        className={styles.formulario}
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!inscripcionPostula) return;
                          void accion(async () => {
                            await apply(o.id, {
                              enrollmentId: inscripcionPostula,
                              motivation: motivacionPostula.trim() || undefined,
                            });
                            setPostulando(null);
                            setInscripcionPostula('');
                            setMotivacionPostula('');
                            const lista = await listApplications(o.id);
                            setPostulaciones((prev) => ({ ...prev, [o.id]: lista }));
                            setExpandidas((prev) => ({ ...prev, [o.id]: true }));
                          });
                        }}
                      >
                        <Select
                          id={`postula-est-${o.id}`}
                          label="Estudiante inscrita (con consentimiento)"
                          value={inscripcionPostula}
                          onChange={(e) => setInscripcionPostula(e.target.value)}
                          options={[
                            { value: '', label: 'Elige una inscripción' },
                            ...estudiantes
                              .filter((s) => s.status === 'disponible')
                              .map((s) => ({
                                value: s.id,
                                label: `${s.fullName ?? 'Estudiante'} · ${s.programName ?? ''} · ${s.period}`,
                              })),
                          ]}
                        />
                        <Textarea
                          id={`postula-mot-${o.id}`}
                          label="Motivación (opcional)"
                          value={motivacionPostula}
                          onChange={(e) => setMotivacionPostula(e.target.value)}
                        />
                        <Button type="submit" variant="secondary" disabled={!inscripcionPostula}>
                          Enviar postulación
                        </Button>
                        <Button variant="tertiary" type="button" onClick={() => setPostulando(null)}>
                          Cancelar
                        </Button>
                      </form>
                    )}

                    {abierta && noSePudieron && (
                      <span className={styles.fundamento} role="status" data-testid={`post-fallo-${o.id}`}>
                        No se pudieron leer las postulaciones de esta oportunidad.
                      </span>
                    )}

                    {abierta &&
                      leidas.map((p) => (
                        <span key={p.id} className={styles.fundamento}>
                          {p.applicantName ?? 'El nombre se muestra al seleccionar'}
                          {p.applicantOrganizationName ? ` · ${p.applicantOrganizationName}` : ''}{' '}
                          <Badge status={p.status === 'seleccionada' ? 'converted' : 'draft'}>
                            {applicationStatusM07Label(p.status)}
                          </Badge>
                          {p.rejectedReason && ` — ${p.rejectedReason}`}
                          {esMia && p.status === 'postulada' && !soloLectura && (
                            <>
                              <Button
                                variant="tertiary"
                                onClick={() =>
                                  void accion(() => selectApplication(p.id), o.id)
                                }
                              >
                                Seleccionar
                              </Button>
                              <Button
                                variant="tertiary"
                                onClick={() => {
                                  setDescartando(p.id);
                                  setMotivo('');
                                }}
                              >
                                Descartar
                              </Button>
                            </>
                          )}
                          {esMia && p.status === 'seleccionada' && !soloLectura && (
                            <Button
                              variant="secondary"
                              onClick={() => {
                                setAsignando(p.id);
                                setInicioAsig('');
                                setFinAsig('');
                                setTutorAsig('');
                              }}
                            >
                              Registrar inicio de práctica
                            </Button>
                          )}
                          {descartando === p.id && (
                            <form
                              className={styles.formulario}
                              onSubmit={(e) => {
                                e.preventDefault();
                                if (esCorto(motivo, MIN_MOTIVO_DESCARTE_POSTULACION)) {
                                  setError(
                                    avisoDelMinimo(
                                      'El motivo del descarte',
                                      MIN_MOTIVO_DESCARTE_POSTULACION,
                                    ),
                                  );
                                  return;
                                }
                                void accion(async () => {
                                  await discardApplication(p.id, motivo.trim());
                                  setDescartando(null);
                                  setMotivo('');
                                  await cargarPostulaciones(o.id, true);
                                });
                              }}
                            >
                              <Input
                                id={`descarte-${p.id}`}
                                required
                                label="Por qué se descarta"
                                size="compact"
                                value={motivo}
                                onChange={(e) => setMotivo(e.target.value)}
                                aria-describedby={
                                  esCorto(motivo, MIN_MOTIVO_DESCARTE_POSTULACION)
                                    ? `descarte-${p.id}-motivo`
                                    : undefined
                                }
                              />
                              {esCorto(motivo, MIN_MOTIVO_DESCARTE_POSTULACION) && (
                                <NotaDelMinimo
                                  id={`descarte-${p.id}-motivo`}
                                  minimo={MIN_MOTIVO_DESCARTE_POSTULACION}
                                  para="descartar la postulación"
                                />
                              )}
                              <Button
                                type="submit"
                                variant="secondary"
                                disabled={esCorto(motivo, MIN_MOTIVO_DESCARTE_POSTULACION)}
                                aria-describedby={
                                  esCorto(motivo, MIN_MOTIVO_DESCARTE_POSTULACION)
                                    ? `descarte-${p.id}-motivo`
                                    : undefined
                                }
                              >
                                Descartar esta postulación
                              </Button>
                              <Button
                                variant="tertiary"
                                onClick={() => {
                                  setDescartando(null);
                                  setMotivo('');
                                }}
                              >
                                Dejarla como está
                              </Button>
                            </form>
                          )}
                          {asignando === p.id && (
                            <form
                              className={styles.formulario}
                              onSubmit={(e) => {
                                e.preventDefault();
                                if (!inicioAsig) return;
                                void accion(async () => {
                                  await createAssignment(p.id, {
                                    startsOn: inicioAsig,
                                    endsOn: finAsig || undefined,
                                    tutorMembershipId: tutorAsig || undefined,
                                  });
                                  setAsignando(null);
                                  setPestana('asignaciones');
                                });
                              }}
                            >
                              <Input
                                id={`asig-inicio-${p.id}`}
                                required
                                label="Fecha de inicio"
                                type="date"
                                size="compact"
                                value={inicioAsig}
                                onChange={(e) => setInicioAsig(e.target.value)}
                              />
                              <Input
                                id={`asig-fin-${p.id}`}
                                label="Fecha de término (opcional)"
                                type="date"
                                size="compact"
                                value={finAsig}
                                onChange={(e) => setFinAsig(e.target.value)}
                              />
                              <Select
                                id={`asig-tutor-${p.id}`}
                                label="Tutor o tutora (opcional)"
                                value={tutorAsig}
                                onChange={(e) => setTutorAsig(e.target.value)}
                                options={[
                                  { value: '', label: 'Sin tutor asignado' },
                                  ...tutores.map((m) => ({
                                    value: m.membershipId,
                                    label: m.fullName,
                                  })),
                                ]}
                              />
                              <Button type="submit" variant="secondary" disabled={!inicioAsig}>
                                Registrar inicio
                              </Button>
                              <Button variant="tertiary" onClick={() => setAsignando(null)}>
                                Cancelar
                              </Button>
                            </form>
                          )}
                        </span>
                      ))}

                  {publicando === o.id && (
                    <form
                      className={styles.formulario}
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!plazo) return;
                        void accion(async () => {
                          await publishOpportunity(o.id, plazo);
                          setPublicando(null);
                          setPlazo('');
                        });
                      }}
                    >
                      <Input
                        id={`plazo-${o.id}`}
                        required
                        label="Hasta cuándo se puede postular"
                        type="date"
                        size="compact"
                        value={plazo}
                        onChange={(e) => setPlazo(e.target.value)}
                      />
                      <Button type="submit" variant="secondary" disabled={!plazo}>
                        Publicar con ese plazo
                      </Button>
                      <Button type="button" variant="tertiary" onClick={() => setPublicando(null)}>
                        Cancelar
                      </Button>
                    </form>
                  )}
                      </div>
                    )}
                  </td>
                </tr>
                </Fragment>
              );
            })}
            </tbody>
          </table>
        </>
      )}
        </>
      )}

      {pestana === 'oportunidades' && esEmpresa && (
        <>
          <div className={styles.toolbar}>
            <Button
              type="button"
              variant="secondary"
              size="compact"
              aria-expanded={altaRegistroAlumnoAbierta}
              onClick={() => setAltaRegistroAlumnoAbierta((v) => !v)}
            >
              {altaRegistroAlumnoAbierta
                ? 'Ocultar formulario'
                : '+ Registrar a un estudiante que ya realiza su práctica aquí'}
            </Button>
          </div>
          {altaRegistroAlumnoAbierta && (
            <BloqueAlta
              titulo="Registrar a un estudiante que ya realiza su práctica aquí"
              descripcion="Queda asignado a una oportunidad tuya y pasa a seguimiento, sin pasar por la publicación abierta."
              acciones={
                <Button
                  type="button"
                  disabled={
                    !registroOpp ||
                    registroNombre.trim().length < MIN_NOMBRE_ESTUDIANTE ||
                    !registroInicio
                  }
                  onClick={() =>
                    void accion(async () => {
                      await registerTakenStudent(registroOpp, {
                        fullName: registroNombre.trim(),
                        startsOn: registroInicio,
                      });
                      setRegistroNombre('');
                      setRegistroInicio('');
                      setAltaRegistroAlumnoAbierta(false);
                      setPestana('asignaciones');
                    })
                  }
                >
                  Registrar y asignar
                </Button>
              }
            >
              <Select
                id="reg-opp"
                label="Oportunidad propia"
                value={registroOpp}
                onChange={(e) => setRegistroOpp(e.target.value)}
                options={[
                  { value: '', label: 'Elige una oportunidad' },
                  ...oportunidades
                    .filter((o) => o.organizationId === organizationId)
                    .map((o) => ({ value: o.id, label: o.title })),
                ]}
              />
              <Input
                id="reg-nombre"
                label="Nombre de la persona"
                value={registroNombre}
                onChange={(e) => setRegistroNombre(e.target.value)}
              />
              <Input
                id="reg-inicio"
                label="Fecha de inicio"
                type="date"
                value={registroInicio}
                onChange={(e) => setRegistroInicio(e.target.value)}
              />
            </BloqueAlta>
          )}
        </>
      )}

      {/* Canal A (persona postula): no aplica a operador/estado, cuya vista es de lectura. */}
      {pestana === 'oportunidades' && !esUniversidad && !esEmpresa && !soloLectura && (
        <>
          <div className={styles.toolbar}>
            <Button
              type="button"
              variant="secondary"
              size="compact"
              aria-expanded={altaSolicitudAbierta}
              onClick={() => setAltaSolicitudAbierta((v) => !v)}
            >
              {altaSolicitudAbierta ? 'Ocultar formulario' : '+ Solicitar una práctica'}
            </Button>
          </div>
          {altaSolicitudAbierta && (
            <BloqueAlta
              titulo="Solicitar una práctica"
              descripcion="Envía tu solicitud a una oportunidad publicada. Sólo está disponible si la plataforma lo habilita."
              acciones={
                <Button
                  type="button"
                  disabled={!registroOpp}
                  onClick={() =>
                    void accion(async () => {
                      await applyAsStudent(registroOpp, {
                        motivation: 'Solicitud directa de la persona interesada.',
                      });
                      setRegistroOpp('');
                      setAltaSolicitudAbierta(false);
                    })
                  }
                >
                  Solicitar
                </Button>
              }
            >
              <Select
                id="sol-opp"
                label="Oportunidad publicada"
                value={registroOpp}
                onChange={(e) => setRegistroOpp(e.target.value)}
                options={[
                  { value: '', label: 'Elige una oportunidad' },
                  ...oportunidades
                    .filter((o) => o.status === 'publicada')
                    .map((o) => ({ value: o.id, label: o.title })),
                ]}
              />
            </BloqueAlta>
          )}
        </>
      )}

      {pestana === 'oportunidades' && !soloLectura && (
        <>
          <div className={styles.toolbar}>
            <Button
              type="button"
              variant="primary"
              size="compact"
              aria-expanded={altaOportunidadAbierta}
              onClick={() => setAltaOportunidadAbierta((v) => !v)}
            >
              {altaOportunidadAbierta
                ? 'Ocultar formulario'
                : '+ Nueva oportunidad de práctica o tesis'}
            </Button>
          </div>
          {altaOportunidadAbierta && (
        <BloqueAlta
          obligatorios
          titulo="Nueva oportunidad de práctica o tesis"
          descripcion="Nace en borrador y no la ve nadie fuera de tu institución. Publicarla pide una fecha límite para postular, y se hace desde su fila. Puedes vincularla a un desafío propio, a uno donde eres invitada (sólo tesis o memorias) o a un proyecto propio o donde participas."
          onSubmit={(e) => {
            e.preventDefault();
            void accion(async () => {
              if (ancla && !anclaElegida) {
                throw new Error(
                  'El vínculo aún no está listo. Espera a que cargue la lista o elige otra opción.',
                );
              }
              const vac = Number(vacantes);
              const horas = Number(horasOportunidad);
              const semanas = Number(semanasOportunidad);
              const creada = await createOpportunity({
                kind: tipo,
                title: titulo.trim(),
                description: descripcion.trim() || undefined,
                vacancies: Number.isFinite(vac) && vac >= 1 ? vac : 1,
                startsOn: inicio || undefined,
                endsOn: fin || undefined,
                subjectType: anclaElegida?.subjectType,
                subjectId: anclaElegida?.subjectId,
                hostArea: areaEmpresa.trim() || undefined,
                hoursRequired: Number.isFinite(horas) && horas > 0 ? horas : undefined,
                durationWeeks: Number.isFinite(semanas) && semanas > 0 ? semanas : undefined,
              });
              if (carrerasDirigidas.length > 0) {
                await setOpportunityPrograms(creada.id, carrerasDirigidas);
              }
              setTitulo('');
              setDescripcion('');
              setVacantes('1');
              setInicio('');
              setFin('');
              setAreaEmpresa('');
              setCarrerasDirigidas([]);
              setAltaOportunidadAbierta(false);
              if (!anclaInicial) setAncla('');
            });
          }}
          nota={
            !titulo.trim() && (
              <p id="op-crear-motivo">
                Escribe cómo se llama la oportunidad para poder guardarla.
              </p>
            )
          }
          acciones={
            <Button
              type="submit"
              variant="primary"
              disabled={!titulo.trim()}
              aria-describedby={!titulo.trim() ? 'op-crear-motivo' : undefined}
            >
              Guardar oportunidad
            </Button>
          }
        >
          <Input
            id="op-titulo"
            required
            label="Nombre de la oportunidad"
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
          />
          <Select
            id="op-tipo"
            label="Tipo"
            value={tipo}
            onChange={(e) => setTipo(e.target.value)}
            options={['practica', 'tesis', 'memoria', 'pasantia'].map((k) => ({
              value: k,
              label: internshipKindLabel(k),
            }))}
          />
          <Input
            id="op-descripcion"
            label="Descripción"
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
          />
          <Input
            id="op-area"
            label="Área de la empresa (dónde se hace la práctica)"
            value={areaEmpresa}
            onChange={(e) => setAreaEmpresa(e.target.value)}
          />
          <Input
            id="op-horas"
            label="Horas requeridas"
            type="number"
            value={horasOportunidad}
            onChange={(e) => {
              const v = e.target.value;
              setHorasOportunidad(v);
              const h = Number(v);
              if (Number.isFinite(h) && h > 0) {
                setSemanasOportunidad(String(Math.ceil(h / 40)));
              }
            }}
          />
          <p className={styles.meta}>
            {Number(horasOportunidad) > 0
              ? `${(Number(horasOportunidad) / 8).toLocaleString('es-CL', { maximumFractionDigits: 1 })} jornadas (8 h) · semanas sugeridas editables`
              : 'Indica horas para ver jornadas (8 h = 1 jornada).'}
          </p>
          <Input
            id="op-semanas"
            label="Semanas de duración"
            type="number"
            value={semanasOportunidad}
            onChange={(e) => setSemanasOportunidad(e.target.value)}
          />
          <Select
            id="op-carrera-dirigida"
            label="Dirigir a una carrera (opcional)"
            value={carrerasDirigidas[0] ?? ''}
            onChange={(e) => {
              const v = e.target.value;
              setCarrerasDirigidas(v ? [v] : []);
            }}
            options={[
              { value: '', label: 'Sin carrera dirigida' },
              ...carreras
                .filter((c) => c.status === 'activa')
                .map((c) => ({
                  value: c.id,
                  label: c.organizationName ? `${c.name} · ${c.organizationName}` : c.name,
                })),
            ]}
          />
          <Input
            id="op-vacantes"
            label="Vacantes"
            type="number"
            value={vacantes}
            onChange={(e) => setVacantes(e.target.value)}
          />
          <Input
            id="op-inicio"
            label="Inicio previsto (opcional)"
            type="date"
            value={inicio}
            onChange={(e) => setInicio(e.target.value)}
          />
          <Input
            id="op-fin"
            label="Término previsto (opcional)"
            type="date"
            value={fin}
            onChange={(e) => setFin(e.target.value)}
          />
          <Select
            id="op-ancla"
            label="Vincular a un desafío o proyecto (opcional)"
            value={ancla}
            onChange={(e) => setAncla(e.target.value)}
            options={[
              { value: '', label: 'Sin vínculo' },
              ...anclas.map((a) => ({ value: a.value, label: a.label })),
            ]}
          />
        </BloqueAlta>
          )}
        </>
      )}

      {pestana === 'oportunidades' && !soloLectura && (
        <>
          <div className={styles.toolbar}>
            <Button
              type="button"
              variant="secondary"
              size="compact"
              aria-expanded={altaProyectoAbierta}
              onClick={() => setAltaProyectoAbierta((v) => !v)}
            >
              {altaProyectoAbierta
                ? 'Ocultar formulario'
                : '+ Proponer proyecto colaborativo'}
            </Button>
          </div>
          {altaProyectoAbierta && (
        <BloqueAlta
          titulo="Proponer proyecto colaborativo"
          descripcion="Crea un proyecto y suma a otra organización como colaboradora. Reutiliza desafíos, invitaciones y proyectos existentes."
          acciones={
            <Button
              type="submit"
              disabled={esCorto(tituloProyecto, MIN_NOMBRE_CARRERA) || !contraParte}
            >
              Proponer proyecto
            </Button>
          }
          onSubmit={(e) => {
            e.preventDefault();
            void accion(async () => {
              if (!contraParte) {
                throw new Error('Elige la organización con la que vas a colaborar.');
              }
              const out = await proposeCollaborativeProject({
                title: tituloProyecto.trim(),
                challengeId: desafioProyecto || undefined,
                partnerOrganizationId: contraParte,
              });
              setTituloProyecto('');
              setDesafioProyecto('');
              setContraParte('');
              setAltaProyectoAbierta(false);
              setError(out.aviso);
              // Refresca anclas para poder colgar una tesis del proyecto nuevo.
              const { proyectos } = await listProjects();
              setAnclas((prev) => {
                const sinProyectos = prev.filter((a) => a.subjectType !== 'project');
                return [
                  ...sinProyectos,
                  ...proyectos.map((p) => ({
                    value: `project:${p.id}`,
                    label: `Proyecto: ${p.title}`,
                    subjectType: 'project' as const,
                    subjectId: p.id,
                  })),
                ];
              });
            });
          }}
        >
          <Input
            id="proj-colab-titulo"
            label="Título del proyecto"
            value={tituloProyecto}
            onChange={(e) => setTituloProyecto(e.target.value)}
            required
          />
          <Select
            id="proj-colab-desafio"
            label="Desafío de referencia (opcional)"
            value={desafioProyecto}
            onChange={(e) => setDesafioProyecto(e.target.value)}
            options={[
              { value: '', label: 'Sin desafío' },
              ...anclas
                .filter((a) => a.subjectType === 'challenge')
                .map((a) => ({ value: a.subjectId, label: a.label })),
            ]}
          />
          <Select
            id="proj-colab-contra"
            label="Organización contraparte"
            value={contraParte}
            onChange={(e) => setContraParte(e.target.value)}
            options={[
              { value: '', label: 'Elige una organización' },
              ...Array.from(
                new Map(
                  oportunidades
                    .filter((o) => o.organizationId && o.organizationId !== organizationId)
                    .map((o) => [
                      o.organizationId,
                      {
                        value: o.organizationId,
                        label: o.organizationName ?? o.organizationId,
                      },
                    ]),
                ).values(),
              ),
            ]}
          />
        </BloqueAlta>
          )}
        </>
      )}
    </div>
  );
}
