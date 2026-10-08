'use client';

/**
 * VT-SEC-IR-001, ámbito de auditoría S-008; #314 grupo 1.
 * Úsalo para registrar y resolver incidentes de plataforma con platform.admin.
 * No lo uses para configurar la seguridad ni para enviar avisos externos.
 * El servidor conserva la autoridad y la inmutabilidad del cierre.
 */
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, Checkbox, Input, Select, Textarea } from '@vt/ui';
import { listOrganizations, type PlatformOrganization } from '@/services/platform';
import { registrarIncidente, decidirNotificacion, cambiarEstadoIncidente, type Incidente } from '@/services/security';
import styles from './IncidentsPanel.module.css';

const SEVERIDADES = [{ value: 'baja', label: 'Baja' }, { value: 'media', label: 'Media' }, { value: 'alta', label: 'Alta' }, { value: 'critica', label: 'Crítica' }];
const DECISIONES = [{ value: 'pendiente', label: 'Pendiente de decidir' }, { value: 'no_corresponde', label: 'No corresponde notificar' }, { value: 'notificada', label: 'Notificación ya realizada a la Agencia' }];
const ESTADOS = [{ value: 'abierto', label: 'Abierto' }, { value: 'contenido', label: 'Contenido' }, { value: 'cerrado', label: 'Cerrado' }];
const fecha = (value: string | null | undefined) => value ? new Date(value).toLocaleString('es-CL') : 'No registrada';
function fechaISO(value: string): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function errorDeAccion(error: unknown, fallback: string): string {
  const status = (error as { status?: number } | null)?.status;
  if (status === 401) return 'La sesión ya no permite guardar. Vuelve a ingresar antes de intentarlo; copia los datos que siguen en pantalla.';
  if (status === 403) return 'No tienes permiso para guardar incidentes. Consulta con la administración de plataforma; los datos siguen en pantalla.';
  if (status === 404 || status === 409) return 'El registro ya no está disponible para este cambio. Copia tus datos y vuelve a cargar la página para comprobar su estado.';
  if (status === 0) return 'No se pudo conectar con el servidor. Revisa tu conexión y comprueba el registro antes de reintentar; los datos siguen en pantalla.';
  return fallback;
}

function useFeedback() {
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (error || success) ref.current?.focus(); }, [error, success]);
  function clear() { setError(''); setSuccess(''); }
  return { error, setError, setSuccess, clear, element: (error || success) ? <p ref={ref} tabIndex={-1} className={styles.feedback} role={error ? 'alert' : 'status'}>{error || success}</p> : null };
}

function DateField({ id, label, value, onChange, disabled, help }: { id: string; label: string; value: string; onChange: (value: string) => void; disabled: boolean; help?: string }) {
  return <div className={styles.field}><label htmlFor={id}>{label}</label><input className={styles.date} id={id} type="datetime-local" value={value} onChange={e => onChange(e.target.value)} disabled={disabled} aria-describedby={help ? `${id}-help` : undefined} />{help ? <p id={`${id}-help`}>{help}</p> : null}</div>;
}

function IncidentActions({ incidente: i, onChange }: { incidente: Incidente; onChange: (i: Incidente) => void }) {
  const [decision, setDecision] = useState(i.notificationDecision);
  const [reason, setReason] = useState(i.decisionReason ?? '');
  const [notifiedAt, setNotifiedAt] = useState('');
  const [status, setStatus] = useState(i.status);
  const [note, setNote] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const feedback = useFeedback();
  const prefix = `incident-${i.id}`;
  useEffect(() => { setDecision(i.notificationDecision); setReason(i.decisionReason ?? ''); setStatus(i.status); setConfirmed(false); }, [i.notificationDecision, i.decisionReason, i.status]);
  async function notification(e: FormEvent) {
    e.preventDefault(); feedback.clear();
    if (busy) return;
    if (decision === 'no_corresponde' && reason.trim().length < 20) { feedback.setError('Explica el motivo con al menos 20 caracteres antes de registrar la decisión.'); return; }
    const iso = fechaISO(notifiedAt);
    if (decision === 'notificada' && !iso) { feedback.setError('Indica la fecha y hora en que se notificó a la Agencia.'); return; }
    setBusy(true);
    try { const updated = await decidirNotificacion(i.id, { decision, reason: reason.trim(), ...(decision === 'notificada' ? { notifiedAgencyAt: iso } : {}) }); onChange(updated); feedback.setSuccess('Decisión registrada. No se ha enviado ningún aviso externo.'); }
    catch (error) { feedback.setError(errorDeAccion(error, 'No se pudo registrar la decisión. Los datos se conservaron: comprueba el registro y vuelve a intentarlo.')); }
    finally { setBusy(false); }
  }
  async function state(e: FormEvent) {
    e.preventDefault(); feedback.clear();
    if (busy) return;
    if (status === 'cerrado') {
      if (i.notificationDecision === 'pendiente') { feedback.setError('Antes de cerrar debes decidir si corresponde notificar a la Agencia.'); return; }
      if (note.trim().length < 20) { feedback.setError('La nota de cierre debe explicar cómo terminó con al menos 20 caracteres.'); return; }
      if (!confirmed) { feedback.setError('Confirma el cierre: el incidente quedará inmutable.'); return; }
    }
    setBusy(true);
    try { const updated = await cambiarEstadoIncidente(i.id, { status, ...(status === 'cerrado' ? { closureNote: note.trim() } : {}) }); onChange(updated); feedback.setSuccess(status === 'cerrado' ? 'Incidente cerrado. El registro ya no admite cambios.' : 'Estado actualizado.'); }
    catch (error) { feedback.setError(errorDeAccion(error, 'No se pudo cambiar el estado. Los datos se conservaron: comprueba si el incidente sigue abierto y vuelve a intentarlo.')); }
    finally { setBusy(false); }
  }
  return <>
    {feedback.element}
    {i.status === 'cerrado' ? <p>Registro cerrado: sólo lectura, no admite cambios.</p> : <>
      <form className={styles.form} aria-label={`Decidir notificación de ${i.title}`} onSubmit={notification}>
        <h4>Decidir la notificación</h4>
        <p>Registra una decisión o una notificación ya realizada. Esta acción no envía avisos a la Agencia, titulares ni organizaciones.</p>
        <Select id={`${prefix}-decision`} label="Decisión de notificación" options={DECISIONES} value={decision} onChange={e => setDecision(e.target.value as Incidente['notificationDecision'])} disabled={busy} />
        <Textarea id={`${prefix}-reason`} label="Motivo de la decisión" value={reason} onChange={e => setReason(e.target.value)} disabled={busy} required={decision === 'no_corresponde'} />
        {decision === 'no_corresponde' ? <p>El motivo debe tener al menos 20 caracteres.</p> : null}
        {decision === 'notificada' ? <DateField id={`${prefix}-notified`} label="Fecha y hora de notificación a la Agencia" value={notifiedAt} onChange={setNotifiedAt} disabled={busy} help="Escribe cuándo se realizó el aviso, en tu hora local; no es una fecha límite." /> : null}
        <Button type="submit" disabled={busy} loading={busy}>Registrar decisión</Button>
      </form>
      <form className={styles.form} aria-label={`Cambiar estado de ${i.title}`} onSubmit={state}>
        <h4>Cambiar el estado</h4>
        <Select id={`${prefix}-status`} label="Nuevo estado" options={ESTADOS} value={status} onChange={e => { setStatus(e.target.value as Incidente['status']); setConfirmed(false); }} disabled={busy} />
        {status === 'cerrado' ? <><p>El cierre exige una decisión de notificación y una nota de al menos 20 caracteres. Una vez cerrado, no se puede modificar.</p><Textarea id={`${prefix}-note`} label="Nota de cierre" value={note} onChange={e => setNote(e.target.value)} disabled={busy} required /><Checkbox id={`${prefix}-confirm`} label="Confirmo que el incidente debe cerrarse y quedará inmutable" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} disabled={busy} /></> : null}
        <Button type="submit" disabled={busy || status === i.status} loading={busy}>{status === 'cerrado' ? 'Cerrar incidente' : 'Actualizar estado'}</Button>
      </form>
    </>}
  </>;
}

export function IncidentsPanel({ incidentes, onChange }: { incidentes: Incidente[] | null; onChange: (incidente: Incidente) => void }) {
  const [organizations, setOrganizations] = useState<PlatformOrganization[] | null>(null);
  const [orgLoading, setOrgLoading] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [scope, setScope] = useState('');
  const [impact, setImpact] = useState('');
  const [actions, setActions] = useState('');
  const [severity, setSeverity] = useState<Incidente['severity']>('media');
  const [detectedAt, setDetectedAt] = useState('');
  const [busy, setBusy] = useState(false);
  const feedback = useFeedback();
  useEffect(() => { let active = true; void listOrganizations().then(rows => { if (active) setOrganizations(rows); }).catch(() => { if (active) setOrganizations(null); }).finally(() => { if (active) setOrgLoading(false); }); return () => { active = false; }; }, []);
  async function register(e: FormEvent) {
    e.preventDefault(); feedback.clear();
    if (busy) return;
    if ([title, scope, impact, actions].some(text => text.trim().length < 8)) { feedback.setError('Título, alcance, impacto y acciones deben tener al menos 8 caracteres cada uno.'); return; }
    const detected = fechaISO(detectedAt);
    if (detectedAt && (!detected || new Date(detected).getTime() > Date.now())) { feedback.setError('La fecha de detección debe ser válida y no puede estar en el futuro.'); return; }
    setBusy(true);
    try {
      const saved = await registrarIncidente({ title: title.trim(), scope: scope.trim(), impact: impact.trim(), actions: actions.trim(), severity, affectedOrganizations: selected, ...(detected ? { detectedAt: detected } : {}) });
      onChange(saved); setTitle(''); setScope(''); setImpact(''); setActions(''); setSelected([]); setDetectedAt(''); feedback.setSuccess('Incidente registrado. Sólo la administración de plataforma puede verlo.');
    } catch (error) { feedback.setError(errorDeAccion(error, 'No se pudo registrar el incidente. Los datos se conservaron: comprueba el registro antes de volver a intentarlo.')); }
    finally { setBusy(false); }
  }
  const organizationName = (id: string) => organizations?.find(o => o.organizationId === id)?.organizationName ?? 'Organización no disponible en el directorio';
  return <section className={styles.panel} aria-labelledby="seg-incidentes">
    <h2 id="seg-incidentes">Incidentes de seguridad</h2>
    <p>Guardar no publica: estos registros sólo los ve la administración de plataforma. Describe sistemas, datos y medidas; evita nombres de personas, credenciales y datos personales innecesarios.</p>
    <p>El plazo para notificar a la Agencia no está fijado en este producto. Su validación es legal; aquí no se calcula una fecha límite.</p>
    <form className={styles.form} aria-label="Registrar incidente" onSubmit={register}>
      <h3>Registrar incidente</h3>
      {feedback.element}
      <Input id="incident-title" label="Título" value={title} onChange={e => setTitle(e.target.value)} disabled={busy} required />
      <Select id="incident-severity" label="Severidad" options={SEVERIDADES} value={severity} onChange={e => setSeverity(e.target.value as Incidente['severity'])} disabled={busy} required />
      <DateField id="incident-detected" label="Fecha y hora de detección (opcional)" value={detectedAt} onChange={setDetectedAt} disabled={busy} help="Hora local. Si no se indica, el registro usa el momento de guardado." />
      <Textarea id="incident-scope" label="Alcance: sistemas y datos afectados" value={scope} onChange={e => setScope(e.target.value)} disabled={busy} required />
      <Textarea id="incident-impact" label="Impacto: qué pudo verse o cambiarse" value={impact} onChange={e => setImpact(e.target.value)} disabled={busy} required />
      <Textarea id="incident-actions" label="Acciones tomadas" value={actions} onChange={e => setActions(e.target.value)} disabled={busy} required />
      <p>Título, alcance, impacto y acciones: al menos 8 caracteres cada uno.</p>
      <fieldset className={styles.organizations} disabled={busy}><legend>Organizaciones afectadas (opcional)</legend>
        {orgLoading ? <p role="status">Cargando organizaciones…</p> : organizations === null ? <p role="alert">No se pudo cargar el directorio. Puedes registrar el incidente sin organizaciones; esta versión no permite añadirlas después.</p> : organizations.length === 0 ? <p>No hay organizaciones disponibles en el directorio.</p> : organizations.map(o => <Checkbox id={`incident-org-${o.organizationId}`} key={o.organizationId} label={o.organizationName} checked={selected.includes(o.organizationId)} onChange={e => setSelected(old => e.target.checked ? [...old, o.organizationId] : old.filter(id => id !== o.organizationId))} />)}
      </fieldset>
      <Button type="submit" disabled={busy} loading={busy}>Registrar incidente</Button>
    </form>
    {incidentes === null ? <p>No se pudo consultar el registro de incidentes. Que no se vea no significa que no haya: vuelve a cargar antes de darlo por vacío.</p> : incidentes.length === 0 ? <p>Ninguno registrado.</p> : <ul className={styles.list}>{incidentes.map(i => <li className={styles.item} key={i.id}>
      <h3>{i.title}</h3>
      <p>{SEVERIDADES.find(s => s.value === i.severity)?.label ?? i.severity} · {ESTADOS.find(s => s.value === i.status)?.label ?? i.status} · {DECISIONES.find(d => d.value === i.notificationDecision)?.label ?? 'Pendiente de decidir'}</p>
      <dl className={styles.facts}><dt>Detectado</dt><dd>{fecha(i.detectedAt)}</dd><dt>Alcance</dt><dd>{i.scope}</dd><dt>Impacto</dt><dd>{i.impact}</dd><dt>Acciones tomadas</dt><dd>{i.actions}</dd><dt>Organizaciones afectadas</dt><dd>{i.affectedOrganizations?.length ? i.affectedOrganizations.map(organizationName).join(', ') : 'No se registraron organizaciones afectadas'}</dd>{i.decisionReason ? <><dt>Motivo de la decisión</dt><dd>{i.decisionReason}</dd></> : null}{i.notifiedAgencyAt ? <><dt>Notificación a la Agencia</dt><dd>{fecha(i.notifiedAgencyAt)}</dd></> : null}{i.closureNote ? <><dt>Nota de cierre</dt><dd>{i.closureNote}</dd><dt>Cerrado</dt><dd>{fecha(i.closedAt)}</dd></> : null}</dl>
      <IncidentActions incidente={i} onChange={onChange} />
    </li>)}</ul>}
  </section>;
}
