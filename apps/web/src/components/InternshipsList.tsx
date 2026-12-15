/**
 * Prácticas y tesis — M07.
 *
 * La regla de esta pantalla es una: **no ofrecer lo que el API va a rechazar**.
 * Descubrir una regla a base de errores es una forma mala de aprenderla, y en
 * M07 las reglas son sobre quién decide sobre quién.
 *
 * Oleada A: alta completa, pestaña de asignaciones, seguimiento/cierre (cerrar
 * sólo quien publicó — D7 en UI), ancla a desafío/proyecto, postulaciones al
 * expandir (no N peticiones al montar).
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { ListaCortada } from './ListaCortada';
import { TOPE_DEL_LISTADO } from '@/services/listado';
import { Button, EmptyState, Input, Select, Textarea } from '@vt/ui';
import { Briefcase } from 'lucide-react';
import {
  listOpportunities,
  createOpportunity,
  publishOpportunity,
  listApplications,
  selectApplication,
  discardApplication,
  listAssignments,
  createAssignment,
  listCheckpoints,
  createCheckpoint,
  closeAssignment,
  listPrograms,
  createProgram,
  archiveProgram,
  listSupply,
  createSupply,
  publishSupply,
  setOpportunityPrograms,
  listStudents,
  createStudent,
  withdrawStudent,
  apply,
  type Opportunity,
  type Application,
  type Assignment,
  type Checkpoint,
  type AcademicProgram,
  type InternshipSupply,
  type StudentEnrollment,
} from '@/services/internships';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import { listChallenges, type Challenge } from '@/services/challenges';
import { listProjects, type Project } from '@/services/projects';
import { listMemberships, type AdminMembership } from '@/services/memberships';
import {
  internshipKindLabel,
  internshipStatusLabel,
  applicationStatusM07Label,
} from '@/services/labels';
import { Badge } from './Badge';
import { BloqueAlta } from './BloqueAlta';
import {
  MIN_MOTIVO_DESCARTE_POSTULACION,
  MIN_NOMBRE_CARRERA,
  MIN_NOMBRE_ESTUDIANTE,
  MIN_NOTA_CIERRE_PRACTICA,
  MIN_RESUMEN_SEGUIMIENTO,
} from '@vt/contracts';
import { NotaDelMinimo, avisoDelMinimo, esCorto } from './NotaDelMinimo';
import styles from './NeedsList.module.css';
import propio from './ChallengeMatching.module.css';
import { fechaDeCalendario } from '@/lib/fechaDeCalendario';
import { useAlertaALaVista } from '@/lib/useAlertaALaVista';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';

const plazoCerrado = (o: Opportunity): boolean =>
  o.applicationsCloseOn !== null &&
  o.applicationsCloseOn.slice(0, 10) < new Date().toISOString().slice(0, 10);

type Pestana = 'oportunidades' | 'asignaciones' | 'oferta' | 'estudiantes';

export function InternshipsList({
  organizationId,
  anclaInicial,
}: {
  organizationId: string;
  anclaInicial?: { subjectType: 'challenge' | 'project'; subjectId: string };
}) {
  const { session } = useSession();
  const orgActiva = session ? workingOrganization(session) : null;
  const esUniversidad = orgActiva?.organizationKind === 'universidad';
  const anclaTipoInicial = anclaInicial?.subjectType ?? '';
  const anclaIdInicial = anclaInicial?.subjectId ?? '';

  const [pestana, setPestana] = useState<Pestana>('oportunidades');
  const [carreras, setCarreras] = useState<AcademicProgram[]>([]);
  const [cupos, setCupos] = useState<InternshipSupply[]>([]);
  const [nombreCarrera, setNombreCarrera] = useState('');
  const [nivelCarrera, setNivelCarrera] = useState('profesional');
  const [periodoCupo, setPeriodoCupo] = useState('2027-1');
  const [cupoMin, setCupoMin] = useState('2');
  const [cupoMax, setCupoMax] = useState('5');
  const [carreraCupo, setCarreraCupo] = useState('');
  const [areaEmpresa, setAreaEmpresa] = useState('');
  const [carrerasDirigidas, setCarrerasDirigidas] = useState<string[]>([]);
  const [filtroCarrera, setFiltroCarrera] = useState('');
  const [estudiantes, setEstudiantes] = useState<StudentEnrollment[]>([]);
  const [nombreEstudiante, setNombreEstudiante] = useState('');
  const [carreraEstudiante, setCarreraEstudiante] = useState('');
  const [periodoEstudiante, setPeriodoEstudiante] = useState('2027-1');
  const [postulando, setPostulando] = useState<string | null>(null);
  const [inscripcionPostula, setInscripcionPostula] = useState('');
  const [motivacionPostula, setMotivacionPostula] = useState('');
  const [oportunidades, setOportunidades] = useState<Opportunity[]>([]);
  const [totalOportunidades, setTotalOportunidades] = useState<number | null>(null);
  const [postulaciones, setPostulaciones] = useState<Record<string, Application[] | null>>({});
  const [expandidas, setExpandidas] = useState<Record<string, boolean>>({});
  const [asignaciones, setAsignaciones] = useState<Assignment[]>([]);
  const [checkpoints, setCheckpoints] = useState<Record<string, Checkpoint[] | null>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const errorRef = useAlertaALaVista(error);
  const [titulo, setTitulo] = useState('');
  const [tipo, setTipo] = useState('practica');
  const [descripcion, setDescripcion] = useState('');
  const [vacantes, setVacantes] = useState('1');
  const [inicia, setInicia] = useState('');
  const [termina, setTermina] = useState('');
  const [anclaTipo, setAnclaTipo] = useState(anclaTipoInicial);
  const [anclaId, setAnclaId] = useState(anclaIdInicial);
  const [desafios, setDesafios] = useState<Challenge[]>([]);
  const [proyectos, setProyectos] = useState<Project[]>([]);
  const [tutores, setTutores] = useState<AdminMembership[]>([]);
  const [publicando, setPublicando] = useState<string | null>(null);
  const [descartando, setDescartando] = useState<string | null>(null);
  const [motivo, setMotivo] = useState('');
  const [plazo, setPlazo] = useState('');
  const [asignando, setAsignando] = useState<string | null>(null);
  const [inicioAsignacion, setInicioAsignacion] = useState('');
  const [finAsignacion, setFinAsignacion] = useState('');
  const [tutorId, setTutorId] = useState('');
  const [seguimientoDe, setSeguimientoDe] = useState<string | null>(null);
  const [resumenSeg, setResumenSeg] = useState('');
  const [fechaSeg, setFechaSeg] = useState('');
  const [tipoSeg, setTipoSeg] = useState('seguimiento');
  const [notaSeg, setNotaSeg] = useState('');
  const [cerrando, setCerrando] = useState<string | null>(null);
  const [notaCierre, setNotaCierre] = useState('');
  const [estadoCierre, setEstadoCierre] = useState('completada');
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);

  const recargarOportunidades = useCallback(async () => {
    const { oportunidades: lista, total } = await listOpportunities();
    setTotalOportunidades(total);
    setOportunidades(lista);
  }, []);

  const recargarAsignaciones = useCallback(async () => {
    setAsignaciones(await listAssignments());
  }, []);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      await recargarOportunidades();
      const [chs, prjs, mems, progs] = await Promise.all([
        listChallenges().catch(() => [] as Challenge[]),
        listProjects()
          .then((r) => r.proyectos)
          .catch(() => [] as Project[]),
        listMemberships().catch(() => [] as AdminMembership[]),
        listPrograms().catch(() => [] as AcademicProgram[]),
      ]);
      setDesafios(chs.filter((c) => c.ownedByActiveOrganization !== false));
      setProyectos(prjs);
      setTutores(mems.filter((m) => m.status === 'active'));
      setCarreras(progs);
      setError(null);
      setFallo(null);
    } catch (err) {
      setFallo({ detalle: detalleDelFallo(err) });
    } finally {
      setLoading(false);
    }
  }, [recargarOportunidades]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    if (pestana === 'asignaciones') {
      void recargarAsignaciones().catch((err) => {
        setError(err instanceof Error ? err.message : 'No se pudieron cargar las asignaciones.');
      });
    }
  }, [pestana, recargarAsignaciones]);

  const accion = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      await recargarOportunidades();
      if (pestana === 'asignaciones') await recargarAsignaciones();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la acción.');
    }
  };

  const expandir = async (oportunidadId: string) => {
    const abierta = !expandidas[oportunidadId];
    setExpandidas((prev) => ({ ...prev, [oportunidadId]: abierta }));
    if (!abierta || postulaciones[oportunidadId] !== undefined) return;
    try {
      const lista = await listApplications(oportunidadId);
      setPostulaciones((prev) => ({ ...prev, [oportunidadId]: lista }));
    } catch {
      setPostulaciones((prev) => ({ ...prev, [oportunidadId]: null }));
    }
  };

  const cargarCheckpoints = async (assignmentId: string) => {
    try {
      const lista = await listCheckpoints(assignmentId);
      setCheckpoints((prev) => ({ ...prev, [assignmentId]: lista }));
    } catch {
      setCheckpoints((prev) => ({ ...prev, [assignmentId]: null }));
    }
  };

  if (loading) return <Cargando>Cargando oportunidades…</Cargando>;

  const opcionesAncla =
    anclaTipo === 'challenge'
      ? desafios.map((c) => ({ value: c.id, label: c.title }))
      : anclaTipo === 'project'
        ? proyectos.map((p) => ({ value: p.id, label: p.title }))
        : [];

  return (
    <div>
      {error && (
        <div ref={errorRef} tabIndex={-1} className={styles.error} role="alert">
          {error}
        </div>
      )}

      <div role="tablist" aria-label="Secciones de prácticas" style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
        <Button
          role="tab"
          variant={pestana === 'oportunidades' ? 'secondary' : 'tertiary'}
          aria-selected={pestana === 'oportunidades'}
          onClick={() => setPestana('oportunidades')}
        >
          Oportunidades
        </Button>
        <Button
          role="tab"
          variant={pestana === 'oferta' ? 'secondary' : 'tertiary'}
          aria-selected={pestana === 'oferta'}
          onClick={() => {
            setPestana('oferta');
            void Promise.all([listPrograms(), listSupply()])
              .then(([p, s]) => {
                setCarreras(p);
                setCupos(s);
              })
              .catch((err) => {
                setError(err instanceof Error ? err.message : 'No se pudo cargar la oferta.');
              });
          }}
        >
          Oferta universitaria
        </Button>
        {esUniversidad && (
          <Button
            variant={pestana === 'estudiantes' ? 'secondary' : 'tertiary'}
            aria-selected={pestana === 'estudiantes'}
            onClick={() => {
              setPestana('estudiantes');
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
            }}
          >
            Estudiantes
          </Button>
        )}
        <Button
          role="tab"
          variant={pestana === 'asignaciones' ? 'secondary' : 'tertiary'}
          aria-selected={pestana === 'asignaciones'}
          onClick={() => setPestana('asignaciones')}
        >
          Prácticas en curso
        </Button>
      </div>

      {pestana === 'estudiantes' && esUniversidad && (
        <div>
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
                    });
                    setNombreEstudiante('');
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
          </BloqueAlta>
          <ul className={propio.lista} aria-label="Estudiantes inscritas">
            {estudiantes.map((e) => (
              <li key={e.id} className={propio.fila}>
                <span className={propio.texto}>
                  <span className={propio.titulo}>{e.fullName ?? 'Sin nombre'}</span>
                  <span className={propio.meta}>
                    {e.programName ?? 'Carrera'} · {e.period} · {e.status}
                  </span>
                </span>
                {e.status !== 'retirada' && (
                  <Button
                    variant="tertiary"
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
                )}
              </li>
            ))}
          </ul>
          {estudiantes.length === 0 && (
            <EmptyState
              headingLevel={2}
              icon={<Briefcase aria-hidden="true" focusable="false" />}
              title="Aún no hay estudiantes inscritas"
              description="Inscribe a quien tendrá práctica, con su consentimiento registrado."
            />
          )}
        </div>
      )}

      {pestana === 'oferta' && (
        <div>
          {esUniversidad ? (
            <BloqueAlta
              titulo="Declarar una carrera"
              acciones={
                <Button
                  type="button"
                  onClick={() =>
                    void accion(async () => {
                      await createProgram({
                        name: nombreCarrera.trim(),
                        level: nivelCarrera,
                      });
                      setNombreCarrera('');
                      setCarreras(await listPrograms());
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
          ) : (
            <p className={propio.fundamento}>
              Aquí ves las carreras activas y los cupos publicados del ecosistema. Sólo una
              universidad administra los suyos.
            </p>
          )}
          <ul className={propio.lista} aria-label="Carreras">
            {carreras.map((c) => (
              <li key={c.id} className={propio.fila}>
                <span className={propio.texto}>
                  <span className={propio.titulo}>{c.name}</span>
                  <span className={propio.meta}>
                    {c.level} · {c.status}
                    {c.organizationName ? ` · ${c.organizationName}` : ''}
                  </span>
                </span>
                {esUniversidad && c.organizationId === organizationId && c.status === 'activa' && (
                  <Button
                    variant="tertiary"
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
                )}
              </li>
            ))}
          </ul>
          {esUniversidad && (
            <BloqueAlta
              titulo="Publicar cupos del período"
              acciones={
                <Button
                  type="button"
                  disabled={!carreraCupo || Number(cupoMin) < 1 || Number(cupoMax) < Number(cupoMin)}
                  onClick={() =>
                    void accion(async () => {
                      const creado = await createSupply({
                        programId: carreraCupo,
                        period: periodoCupo,
                        kinds: ['practica'],
                        studentsMin: Number(cupoMin),
                        studentsMax: Number(cupoMax),
                      });
                      await publishSupply(creado.id);
                      setCupos(await listSupply());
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
            </BloqueAlta>
          )}
          <ul className={propio.lista} aria-label="Cupos">
            {cupos.map((s) => (
              <li key={s.id} className={propio.fila}>
                <span className={propio.texto}>
                  <span className={propio.titulo}>
                    {s.programName ?? 'Carrera'} · {s.period}
                  </span>
                  <span className={propio.meta}>
                    {s.studentsMin}–{s.studentsMax} estudiantes · {s.status}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {pestana === 'oportunidades' && esUniversidad && (
        <div style={{ marginBottom: '1rem' }}>
          <Select
            id="filtro-dirigidas"
            label="Dirigidas a una de mis carreras"
            value={filtroCarrera}
            onChange={(e) => {
              const v = e.target.value;
              setFiltroCarrera(v);
              void listOpportunities(v ? { programId: v } : undefined)
                .then(({ oportunidades: lista, total }) => {
                  setOportunidades(lista);
                  setTotalOportunidades(total);
                })
                .catch((err) => {
                  setError(err instanceof Error ? err.message : 'No se pudo filtrar.');
                });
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

      {pestana === 'oferta' || pestana === 'estudiantes' ? null : pestana === 'asignaciones' ? (
        asignaciones.length === 0 ? (
          <EmptyState
            headingLevel={2}
            icon={<Briefcase aria-hidden="true" focusable="false" />}
            title="No hay prácticas en curso ni cerradas"
            description="La postulación todavía no está disponible en la plataforma. Cuando haya postulaciones seleccionadas, aquí se registra el inicio, el seguimiento y el cierre."
          />
        ) : (
          <ul className={propio.lista}>
            {asignaciones.map((a) => {
              const soyPublicador = a.publisherOrganizationId === organizationId;
              const enCurso = a.status === 'en_curso';
              const segs = checkpoints[a.id];
              return (
                <li key={a.id} className={propio.fila} data-testid={`asig-${a.id}`}>
                  <span className={propio.texto}>
                    <span className={propio.titulo}>
                      {a.opportunityTitle ?? 'Práctica'} · {a.applicantName ?? 'Persona asignada'}
                    </span>
                    <span className={propio.meta}>
                      Desde {fechaDeCalendario(a.startsOn)}
                      {a.endsOn ? ` hasta ${fechaDeCalendario(a.endsOn)}` : ''}
                    </span>
                    {a.closingNote && (
                      <span className={propio.fundamento}>Cierre: {a.closingNote}</span>
                    )}
                    {segs === null && (
                      <span className={propio.fundamento} role="status">
                        No se pudo leer el seguimiento.
                      </span>
                    )}
                    {(segs ?? []).map((c) => (
                      <span key={c.id} className={propio.fundamento}>
                        {fechaDeCalendario(c.occurredOn)} · {c.kind}
                        {c.score != null ? ` · nota ${c.score}` : ''}: {c.summary}
                      </span>
                    ))}
                  </span>
                  <span className={propio.acciones}>
                    <Badge status={enCurso ? 'converted' : 'draft'}>{a.status}</Badge>
                    {enCurso && (
                      <Button
                        variant="tertiary"
                        onClick={() => {
                          setSeguimientoDe(a.id);
                          setFechaSeg(new Date().toISOString().slice(0, 10));
                          void cargarCheckpoints(a.id);
                        }}
                      >
                        Seguimiento
                      </Button>
                    )}
                    {enCurso && soyPublicador && (
                      <Button variant="tertiary" onClick={() => setCerrando(a.id)}>
                        Cerrar
                      </Button>
                    )}
                    {!segs && (
                      <Button variant="tertiary" onClick={() => void cargarCheckpoints(a.id)}>
                        Ver historial
                      </Button>
                    )}
                  </span>

                  {seguimientoDe === a.id && (
                    <form
                      className={propio.formulario}
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (esCorto(resumenSeg, MIN_RESUMEN_SEGUIMIENTO)) {
                          setError(avisoDelMinimo('El resumen del seguimiento', MIN_RESUMEN_SEGUIMIENTO));
                          return;
                        }
                        void accion(async () => {
                          await createCheckpoint(a.id, {
                            occurredOn: fechaSeg,
                            kind: tipoSeg,
                            summary: resumenSeg.trim(),
                            score: notaSeg ? Number(notaSeg) : undefined,
                          });
                          setSeguimientoDe(null);
                          setResumenSeg('');
                          setNotaSeg('');
                          await cargarCheckpoints(a.id);
                        });
                      }}
                    >
                      <Input
                        id={`seg-fecha-${a.id}`}
                        required
                        label="Fecha del seguimiento"
                        type="date"
                        size="compact"
                        value={fechaSeg}
                        onChange={(e) => setFechaSeg(e.target.value)}
                      />
                      <Select
                        id={`seg-tipo-${a.id}`}
                        label="Tipo"
                        value={tipoSeg}
                        onChange={(e) => setTipoSeg(e.target.value)}
                        options={[
                          { value: 'seguimiento', label: 'Seguimiento' },
                          { value: 'evaluacion_intermedia', label: 'Evaluación intermedia' },
                          { value: 'evaluacion_final', label: 'Evaluación final' },
                        ]}
                      />
                      <Textarea
                        id={`seg-resumen-${a.id}`}
                        required
                        label="Qué se observó"
                        value={resumenSeg}
                        onChange={(e) => setResumenSeg(e.target.value)}
                      />
                      {esCorto(resumenSeg, MIN_RESUMEN_SEGUIMIENTO) && (
                        <NotaDelMinimo
                          id={`seg-resumen-${a.id}-motivo`}
                          minimo={MIN_RESUMEN_SEGUIMIENTO}
                          para="registrar el seguimiento"
                        />
                      )}
                      <Input
                        id={`seg-nota-${a.id}`}
                        label="Nota 1–7 (opcional)"
                        type="number"
                        size="compact"
                        min={1}
                        max={7}
                        value={notaSeg}
                        onChange={(e) => setNotaSeg(e.target.value)}
                      />
                      <Button
                        type="submit"
                        variant="secondary"
                        disabled={esCorto(resumenSeg, MIN_RESUMEN_SEGUIMIENTO) || !fechaSeg}
                      >
                        Guardar seguimiento
                      </Button>
                      <Button variant="tertiary" onClick={() => setSeguimientoDe(null)}>
                        Cancelar
                      </Button>
                    </form>
                  )}

                  {cerrando === a.id && soyPublicador && (
                    <form
                      className={propio.formulario}
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (esCorto(notaCierre, MIN_NOTA_CIERRE_PRACTICA)) {
                          setError(avisoDelMinimo('La nota de cierre', MIN_NOTA_CIERRE_PRACTICA));
                          return;
                        }
                        void accion(async () => {
                          await closeAssignment(a.id, {
                            status: estadoCierre,
                            note: notaCierre.trim(),
                          });
                          setCerrando(null);
                          setNotaCierre('');
                        });
                      }}
                    >
                      <Select
                        id={`cierre-estado-${a.id}`}
                        label="Cómo terminó"
                        value={estadoCierre}
                        onChange={(e) => setEstadoCierre(e.target.value)}
                        options={[
                          { value: 'completada', label: 'Completada' },
                          { value: 'interrumpida', label: 'Interrumpida' },
                        ]}
                      />
                      <Textarea
                        id={`cierre-nota-${a.id}`}
                        required
                        label="Nota de cierre"
                        value={notaCierre}
                        onChange={(e) => setNotaCierre(e.target.value)}
                      />
                      {esCorto(notaCierre, MIN_NOTA_CIERRE_PRACTICA) && (
                        <NotaDelMinimo
                          id={`cierre-nota-${a.id}-motivo`}
                          minimo={MIN_NOTA_CIERRE_PRACTICA}
                          para="cerrar la práctica"
                        />
                      )}
                      <Button
                        type="submit"
                        variant="secondary"
                        disabled={esCorto(notaCierre, MIN_NOTA_CIERRE_PRACTICA)}
                      >
                        Cerrar práctica
                      </Button>
                      <Button variant="tertiary" onClick={() => setCerrando(null)}>
                        Dejarla abierta
                      </Button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )
      ) : fallo ? (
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
          <ul className={propio.lista}>
            {oportunidades.map((o) => {
              const esMia = o.organizationId === organizationId;
              const cerrada = plazoCerrado(o);
              const abierta = !!expandidas[o.id];
              const suyas = postulaciones[o.id];
              const noSePudieron = suyas === null;
              const leidas = suyas ?? [];

              return (
                <li key={o.id} className={propio.fila} data-testid={`op-${o.id}`}>
                  <span className={propio.texto}>
                    <span className={propio.titulo}>
                      {o.title} · {internshipKindLabel(o.kind)}
                    </span>
                    <span className={propio.meta}>
                      {o.organizationName}
                      {o.applicationsCloseOn
                        ? cerrada
                          ? ` · cerró el ${fechaDeCalendario(o.applicationsCloseOn)}`
                          : ` · postulaciones hasta el ${fechaDeCalendario(o.applicationsCloseOn)}`
                        : ' · sin plazo definido'}
                      {o.vacancies > 1 ? ` · ${o.vacancies} vacantes` : ''}
                      {o.subjectType && o.subjectId
                        ? ` · anclada a ${o.subjectType === 'challenge' ? 'desafío' : 'proyecto'}`
                        : ''}
                    </span>
                    {o.description && (
                      <span className={propio.fundamento}>{o.description}</span>
                    )}

                    <Button variant="tertiary" onClick={() => void expandir(o.id)}>
                      {abierta ? 'Ocultar postulaciones' : 'Ver postulaciones'}
                    </Button>

                    {esUniversidad &&
                      o.status === 'publicada' &&
                      !cerrada &&
                      !esMia && (
                        <Button
                          variant="secondary"
                          onClick={() => {
                            setPostulando(o.id);
                            setInscripcionPostula('');
                            setMotivacionPostula('');
                            void listStudents({ status: 'disponible' })
                              .then(setEstudiantes)
                              .catch(() => undefined);
                          }}
                        >
                          Postular estudiante
                        </Button>
                      )}

                    {postulando === o.id && esUniversidad && (
                      <form
                        className={propio.formulario}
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
                      <span className={propio.fundamento} role="status" data-testid={`post-fallo-${o.id}`}>
                        No se pudieron leer las postulaciones de esta oportunidad.
                      </span>
                    )}

                    {abierta &&
                      leidas.map((p) => (
                        <span key={p.id} className={propio.fundamento}>
                          {p.applicantName ?? 'El nombre se muestra al seleccionar'}
                          {p.applicantOrganizationName ? ` · ${p.applicantOrganizationName}` : ''}{' '}
                          <Badge status={p.status === 'seleccionada' ? 'converted' : 'draft'}>
                            {applicationStatusM07Label(p.status)}
                          </Badge>
                          {p.rejectedReason && ` — ${p.rejectedReason}`}
                          {esMia && p.status === 'postulada' && (
                            <>
                              <Button
                                variant="tertiary"
                                onClick={() => accion(() => selectApplication(p.id))}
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
                          {esMia && p.status === 'seleccionada' && (
                            <Button
                              variant="tertiary"
                              onClick={() => {
                                setAsignando(p.id);
                                setInicioAsignacion(new Date().toISOString().slice(0, 10));
                                setFinAsignacion('');
                                setTutorId('');
                              }}
                            >
                              Registrar inicio de práctica
                            </Button>
                          )}
                          {descartando === p.id && (
                            <form
                              className={propio.formulario}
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
                                  const lista = await listApplications(o.id);
                                  setPostulaciones((prev) => ({ ...prev, [o.id]: lista }));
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
                              className={propio.formulario}
                              onSubmit={(e) => {
                                e.preventDefault();
                                if (!inicioAsignacion) return;
                                void accion(async () => {
                                  await createAssignment(p.id, {
                                    startsOn: inicioAsignacion,
                                    endsOn: finAsignacion || undefined,
                                    tutorMembershipId: tutorId || undefined,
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
                                value={inicioAsignacion}
                                onChange={(e) => setInicioAsignacion(e.target.value)}
                              />
                              <Input
                                id={`asig-fin-${p.id}`}
                                label="Fecha de término (opcional)"
                                type="date"
                                size="compact"
                                value={finAsignacion}
                                onChange={(e) => setFinAsignacion(e.target.value)}
                              />
                              <Select
                                id={`asig-tutor-${p.id}`}
                                label="Tutor (opcional)"
                                value={tutorId}
                                onChange={(e) => setTutorId(e.target.value)}
                                options={[
                                  { value: '', label: 'Sin tutor asignado' },
                                  ...tutores.map((m) => ({
                                    value: m.membershipId,
                                    label: m.fullName,
                                  })),
                                ]}
                              />
                              <Button type="submit" variant="secondary" disabled={!inicioAsignacion}>
                                Registrar inicio
                              </Button>
                              <Button variant="tertiary" onClick={() => setAsignando(null)}>
                                Cancelar
                              </Button>
                            </form>
                          )}
                        </span>
                      ))}
                  </span>

                  <span className={propio.acciones}>
                    <Badge status={o.status === 'publicada' && !cerrada ? 'converted' : 'draft'}>
                      {cerrada ? 'Plazo cerrado' : internshipStatusLabel(o.status)}
                    </Badge>
                    {esMia && o.status === 'borrador' && (
                      <Button variant="secondary" onClick={() => setPublicando(o.id)}>
                        Publicar
                      </Button>
                    )}
                  </span>

                  {publicando === o.id && (
                    <span className={propio.formulario}>
                      <Input
                        id={`plazo-${o.id}`}
                        required
                        label="Hasta cuándo se puede postular"
                        type="date"
                        size="compact"
                        value={plazo}
                        onChange={(e) => setPlazo(e.target.value)}
                      />
                      <Button
                        variant="secondary"
                        disabled={!plazo}
                        onClick={() =>
                          accion(async () => {
                            await publishOpportunity(o.id, plazo);
                            setPublicando(null);
                            setPlazo('');
                          })
                        }
                      >
                        Publicar con ese plazo
                      </Button>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}

      {pestana === 'oportunidades' && (
        <BloqueAlta
          obligatorios
          titulo="Nueva oportunidad de práctica o tesis"
          descripcion="Nace en borrador y no la ve nadie fuera de tu institución. Publicarla pide una fecha límite para postular, y se hace desde su fila. Puedes anclarla a un desafío o proyecto propio."
          onSubmit={(e) => {
            e.preventDefault();
            void accion(async () => {
              const n = Number(vacantes);
              const creada = await createOpportunity({
                kind: tipo,
                title: titulo.trim(),
                description: descripcion.trim() || undefined,
                vacancies: Number.isFinite(n) && n >= 1 ? n : 1,
                startsOn: inicia || undefined,
                endsOn: termina || undefined,
                subjectType: anclaTipo || undefined,
                subjectId: anclaId || undefined,
                hostArea: areaEmpresa.trim() || undefined,
              });
              if (carrerasDirigidas.length > 0) {
                await setOpportunityPrograms(creada.id, carrerasDirigidas);
              }
              setTitulo('');
              setDescripcion('');
              setVacantes('1');
              setInicia('');
              setTermina('');
              setAreaEmpresa('');
              setCarrerasDirigidas([]);
              if (!anclaIdInicial) {
                setAnclaTipo('');
                setAnclaId('');
              }
            });
          }}
          nota={
            !titulo.trim() && (
              <p id="op-crear-motivo">Escribe cómo se llama la oportunidad para poder guardarla.</p>
            )
          }
          acciones={
            <Button
              type="submit"
              variant="primary"
              disabled={!titulo.trim() || (!!anclaTipo && !anclaId)}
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
          <Textarea
            id="op-desc"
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
            min={1}
            value={vacantes}
            onChange={(e) => setVacantes(e.target.value)}
          />
          <Input
            id="op-inicio"
            label="Inicio previsto (opcional)"
            type="date"
            value={inicia}
            onChange={(e) => setInicia(e.target.value)}
          />
          <Input
            id="op-fin"
            label="Término previsto (opcional)"
            type="date"
            value={termina}
            onChange={(e) => setTermina(e.target.value)}
          />
          <Select
            id="op-ancla-tipo"
            label="Anclar a (opcional)"
            value={anclaTipo}
            onChange={(e) => {
              setAnclaTipo(e.target.value);
              setAnclaId('');
            }}
            options={[
              { value: '', label: 'Sin ancla' },
              { value: 'challenge', label: 'Desafío propio' },
              { value: 'project', label: 'Proyecto propio' },
            ]}
          />
          {anclaTipo && (
            <Select
              id="op-ancla-id"
              label={anclaTipo === 'challenge' ? 'Desafío' : 'Proyecto'}
              value={anclaId}
              onChange={(e) => setAnclaId(e.target.value)}
              options={[
                { value: '', label: 'Elige uno…' },
                ...opcionesAncla,
              ]}
            />
          )}
        </BloqueAlta>
      )}
    </div>
  );
}
