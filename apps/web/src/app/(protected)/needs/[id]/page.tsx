/**
 * Detalle de necesidad — S-005 (edición) + S-006 (IA HITL) + S-008 (historial).
 * Original y sugerencia se distinguen por superficie, borde y subrayado punteado.
 * Aplicar usa el texto editado. Guardar no publica. P-05: no se ofrece ST.
 */

/*
 * VT-UX-NAV-002, «proveer URLs estables y deep-links para objetos principales»:
 * esta ruta ES el enlace profundo de una necesidad, y el identificador de la URL
 * es el de la base. Un enlace pegado en un correo abre la ficha, y sigue
 * abriéndola mañana; nada del estado vive sólo en memoria del navegador.
 */

'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Button, Input, Textarea } from '@vt/ui';
import {
  applySuggestion,
  convertNeedToChallenge,
  getNeed,
  requestAiSuggestions,
  updateNeed,
  type AiSuggestion,
  type Need,
} from '@/services/needs';
import { getAuditLog } from '@/services/audit';
import type { AuditEvent } from '@/services/audit';
import {
  attachNeedDocument,
  downloadNeedDocument,
  listNeedDocuments,
  type NeedDocument,
} from '@/services/documents';
import { auditEventLabel, needStatusLabel, visibilityLabel } from '@/services/labels';
import { Badge } from '@/components/Badge';
import { PageHeader } from '@/components/PageHeader';
import { ConvertStepper } from '@/components/ConvertStepper';
import { useSession } from '@/contexts/SessionContext';
import { useClaveDeContexto } from '@/contexts/clave-de-contexto';
import { canEditNeedDraft, canStructureNeed } from '@/services/roles';
import { workingOrganization } from '@/services/session';
import { useParams } from 'next/navigation';
import styles from './page.module.css';

/**
 * Cómo se llama en pantalla cada campo destino.
 *
 * Los rótulos son los MISMOS que llevan los campos del formulario de la
 * izquierda —«Título», «Descripción (estructura)», «Territorio»— para que
 * «Aplicar a Descripción» señale sin ambigüedad al recuadro que va a cambiar.
 */
const NOMBRE_DEL_CAMPO: Record<string, string> = {
  title: 'Título',
  description: 'Descripción (estructura)',
  territory: 'Territorio',
};

/**
 * Cuántos movimientos se ven sin desplegar.
 *
 * Cinco porque es lo que cabe sin empujar lo siguiente fuera de la pantalla y
 * porque cubre lo que alguien acaba de hacer: pedir asistencia, aplicar, guardar.
 * Más allá de eso ya no es «qué pasó recién», es consulta, y para eso está el
 * historial completo.
 */
const ULTIMOS_DEL_HISTORIAL = 5;

/** Lo que dice el campo que el servidor rechazó; el detalle va en el aviso de arriba (#219). */
const AVISO_DEL_CAMPO = 'Este campo no se guardó. Revisa el aviso de arriba.';

/** Los del desafío, que se rellenan al convertir (S-007). */
const NOMBRE_DEL_CAMPO_DESAFIO: Record<string, string> = {
  objective: 'Objetivo',
  scope: 'Alcance',
};

export default function NeedDetailPage() {
  const params = useParams() as { id: string };
  const { session } = useSession();
  // Vuelve a pedir los datos al cambiar de contexto. El porqué, medido, en
  // `clave-de-contexto.ts`.
  const claveDeContexto = useClaveDeContexto();
  const [need, setNeed] = useState<Need | null>(null);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [territory, setTerritory] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [asking, setAsking] = useState(false);
  const [converting, setConverting] = useState(false);
  /*
   * Objetivo que la persona decidio llevarse al desafio.
   *
   * No se guarda en la necesidad —no hay donde, y meterlo en `description` es
   * exactamente el defecto que costo una descripcion el 13-09-2026—. Viaja al
   * paso de conversion, sigue siendo editable alli y se persiste cuando la
   * persona convierte, que es el acto que crea el desafio (S-007).
   */
  const [objetivoParaDesafio, setObjetivoParaDesafio] = useState<string | null>(null);
  /*
   * El historial arranca RECOGIDO, y no es una preferencia estetica.
   *
   * Medido el 13-09-2026 sobre esta misma pantalla con una necesidad de trabajo
   * normal: el contenedor que desplaza medía 7.432 px —7,9 pantallas— y el
   * historial se llevaba 6.035 de ellos, el 81 %, con 75 filas. Cada vez que
   * alguien pide asistencia o aplica una sugerencia se añaden filas, asi que la
   * pantalla de EDITAR una necesidad crecia sin tope por usarla.
   *
   * S-008 exige trazabilidad, no una pagina interminable: el historial completo
   * sigue estando entero a un clic, y los ultimos movimientos —que son los que
   * alguien mira mientras trabaja— siguen a la vista sin desplegar nada.
   */
  const [historialCompleto, setHistorialCompleto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /*
   * #219. El campo que el servidor rechazó (`error.details[0].field`) y el
   * aviso que lo explica. Medido por QA en 390 px: el aviso quedaba a y=-387,
   * fuera de la pantalla, y el foco caía en BODY; quien usa lector o sólo
   * teclado no se enteraba de que no se había guardado nada. Ahora el aviso
   * recibe el foco y el campo culpable queda marcado (`aria-invalid`).
   */
  const [campoRechazado, setCampoRechazado] = useState<string | null>(null);
  const avisoRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) avisoRef.current?.focus();
  }, [error]);
  const [aiDown, setAiDown] = useState(false);
  const [suggestions, setSuggestions] = useState<AiSuggestion[]>([]);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [documents, setDocuments] = useState<NeedDocument[]>([]);
  const [uploading, setUploading] = useState(false);
  /**
   * El desafío que acaba de nacer de esta necesidad.
   *
   * `convertNeedToChallenge` devuelve el desafío entero —con su id— y la
   * pantalla lo tiraba: decía «Desafío creado en borrador» y, como la necesidad
   * pasaba a `converted`, el stepper desaparecía y no quedaba ni un enlace.
   * Para seguir la cadena había que irse a «Desafíos» y adivinar cuál de ellos
   * era. El desafío sí enlaza de vuelta a su necesidad de origen; faltaba el
   * camino de ida, que es justo el que recorre la demo.
   */
  const [desafioCreado, setDesafioCreado] = useState<{ id: string; title: string } | null>(null);

  const org = workingOrganization(session);
  const orgName = org?.organizationName ?? 'tu organización';
  const role = org?.role;
  const canEdit = canEditNeedDraft(role);
  const canStructure = canStructureNeed(role);
  const locked = need?.status === 'converted' || need?.status === 'archived';
  const fieldsReadOnly = locked || !canEdit;

  const reload = useCallback(async () => {
    const needData = await getNeed(params.id);
    setNeed(needData);
    setTitle(needData.title ?? '');
    setDescription(needData.description ?? '');
    setTerritory(needData.territory ?? '');
    const auditEvents = await getAuditLog('need', params.id);
    setEvents(auditEvents);
    try {
      setDocuments(await listNeedDocuments(params.id));
    } catch {
      setDocuments([]);
    }
  }, [params.id, claveDeContexto]);

  /*
   * Conmutar de contexto TIRA las sugerencias que había en pantalla.
   *
   * `reload` ya se rehace cuando cambia `claveDeContexto`, pero sólo volvía a
   * pedir la necesidad y los documentos: las sugerencias y las ediciones a medias
   * seguían vivas en el estado de React. Quedaban a la vista, con su botón
   * «Aplicar», sugerencias generadas bajo OTRA membresía.
   *
   * El servidor no las habría aplicado —la RLS de `ai_suggestion` (0055) las
   * busca en la organización del contexto activo y no las encuentra—, así que no
   * era una fuga de datos: era peor de lo que parece y mejor de lo que asusta.
   * La persona ve texto que ya no le corresponde y, si pulsa, recibe un error
   * que no explica nada. Cambiar de contexto recalcula permisos; la pantalla
   * tiene que comportarse como si acabara de entrar.
   *
   * Va en un efecto propio y no dentro de `reload` porque esto NO es recargar:
   * es olvidar. Si mañana `reload` se llama por otro motivo —guardar, por
   * ejemplo— no debe llevarse por delante lo que la persona estaba editando.
   */
  useEffect(() => {
    setSuggestions([]);
    setEdits({});
    setObjetivoParaDesafio(null);
    setHistorialCompleto(false);
  }, [claveDeContexto]);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        await reload();
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'No se pudo cargar la necesidad.',
        );
        setNeed(null);
      } finally {
        setLoading(false);
      }
    })();
  }, [reload]);

  async function onSave(e: FormEvent) {
    e.preventDefault();
    if (!need || locked || !canEdit) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    setCampoRechazado(null);
    try {
      await updateNeed(need.id, {
        title,
        description,
        territory: territory || null,
      });
      await reload();
      setNotice(`Borrador guardado. Sigue siendo privado. Nadie fuera de ${orgName} lo ve.`);
    } catch (err) {
      const detalles = (err as { details?: Array<{ field?: unknown }> }).details;
      const campo = detalles?.[0]?.field;
      setCampoRechazado(typeof campo === 'string' ? campo : null);
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar. Revisa tu conexión e intenta de nuevo.',
      );
    } finally {
      setSaving(false);
    }
  }

  async function onAskAi() {
    if (!need || locked || !canStructure) return;
    setAsking(true);
    setAiDown(false);
    setError(null);
    try {
      const res = await requestAiSuggestions(need.id);
      setSuggestions(res.suggestions);
      const next: Record<string, string> = {};
      for (const s of res.suggestions) next[s.suggestionId] = s.text;
      setEdits(next);
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === 'VT_AI_PROVIDER_UNAVAILABLE' || (err as { status?: number }).status === 503) {
        setAiDown(true);
        setSuggestions([]);
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudo pedir asistencia. Puedes seguir guardando el borrador.',
        );
      }
    } finally {
      setAsking(false);
    }
  }

  async function onApply(s: AiSuggestion) {
    if (!need || !canStructure) return;
    const finalText = edits[s.suggestionId] ?? s.text;
    const disposition = finalText === s.text ? 'applied' : 'applied_edited';
    setError(null);
    try {
      await applySuggestion(need.id, s.suggestionId, finalText, disposition);
      await reload();
      setNotice(
        disposition === 'applied_edited'
          ? 'Sugerencia aplicada con tu edición. El texto original no se modificó.'
          : 'Sugerencia aplicada. El texto original no se modificó.',
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo aplicar la sugerencia.',
      );
    }
  }

  async function onDiscard(s: AiSuggestion) {
    if (!need || !canStructure) return;
    try {
      await applySuggestion(need.id, s.suggestionId, s.text, 'discarded');
      setSuggestions((prev) => prev.filter((x) => x.suggestionId !== s.suggestionId));
      await reload();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'No se pudo descartar la sugerencia.',
      );
    }
  }

  if (loading) {
    return <div className={styles.loading}>Cargando detalle…</div>;
  }

  if (error && !need) {
    return (
      <div className={styles.error} role="alert">
        {error}
      </div>
    );
  }

  if (!need) {
    return (
      <div className={styles.error} role="alert">
        La necesidad no existe o no está disponible.
      </div>
    );
  }

  const original = need.originalText ?? '';

  return (
    <div className={styles.page}>
      {aiDown && (
        <div className={styles.banner} role="status">
          La asistencia de IA no está disponible ahora. Puedes seguir trabajando y
          guardar con normalidad; el texto original no se pierde.
        </div>
      )}

      {/*
        * La cabecera del flujo, también aquí. Tenía su propio `<h1>` de 28px y
        * su propia miga: al recorrer login → shell → necesidades → detalle, el
        * titular cambiaba de tamaño en el último paso.
        *
        * El estado va en la ACCIÓN de la cabecera y no suelto debajo: el mockup
        * lo pone a la derecha del título porque es lo que califica a la
        * necesidad, no un dato más del cuerpo.
        */}
      <PageHeader
        organizacion={orgName}
        titulo={need.title || 'Sin título'}
        bajada={
          <>
            Visibilidad: <strong>{visibilityLabel(need.visibility)}</strong>.{' '}
            <strong>Guardar no publica.</strong>
          </>
        }
        accion={
          <Badge status={(need.status as 'draft' | 'structured' | 'converted') || 'draft'}>
            {needStatusLabel(need.status)}
          </Badge>
        }
      />

      {error && (
        <div className={styles.error} role="alert" tabIndex={-1} ref={avisoRef}>
          {error}
        </div>
      )}
      {notice && (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      )}
      {desafioCreado && (
        <p className={styles.notice}>
          Sigue aquí:{' '}
          <Link href={`/challenges/${desafioCreado.id}`}>
            {desafioCreado.title || 'el desafío recién creado'}
          </Link>
        </p>
      )}

      <div className={styles.grid}>
        <form className={styles.form} onSubmit={onSave} noValidate>
          <Input
            id="need-org"
            label="Organización"
            value={`${orgName} — deriva del contexto, no es editable`}
            readOnly
          />
          <Input
            id="need-title"
            label="Título"
            value={title}
            maxLength={300}
            readOnly={fieldsReadOnly}
            error={campoRechazado === 'title' ? AVISO_DEL_CAMPO : undefined}
            onChange={(e) => setTitle(e.target.value)}
          />
          <Textarea
            id="need-original"
            label="Texto original"
            value={original}
            readOnly
            rows={4}
            helpText="Inmutable. La IA no lo sobrescribe."
            className={styles.original}
          />
          <Textarea
            id="need-description"
            label="Descripción (estructura)"
            value={description}
            rows={6}
            readOnly={fieldsReadOnly}
            error={campoRechazado === 'description' ? AVISO_DEL_CAMPO : undefined}
            onChange={(e) => setDescription(e.target.value)}
          />
          <Input
            id="need-territory"
            label="Territorio"
            value={territory}
            readOnly={fieldsReadOnly}
            error={campoRechazado === 'territory' ? AVISO_DEL_CAMPO : undefined}
            onChange={(e) => setTerritory(e.target.value)}
          />

          {canEdit && !locked && (
            <div className={styles.actions}>
              <Button type="submit" variant="secondary" loading={saving}>
                Guardar borrador
              </Button>
              {canStructure && (
                <Button type="button" onClick={onAskAi} loading={asking}>
                  Ayúdame a estructurar
                </Button>
              )}
            </div>
          )}
        </form>

        <aside className={styles.sidebar}>
          {canStructure && !locked && (
            <section className={styles.section} aria-labelledby="ai-title">
            <h2 id="ai-title" className={styles.sectionTitle}>
              Asistencia de estructuración
            </h2>
            <p className={styles.aiHelp}>
              Original y sugerencia se distinguen por superficie, borde y subrayado
              punteado — no solo por color. Nada se incorpora sin tu acción. Aplicar
              usa el texto que hayas editado. Los documentos adjuntos de esta
              necesidad se envían a la asistencia (no se publican).
            </p>
            {suggestions.length === 0 && !asking && (
              <p className={styles.empty}>
                Pide asistencia cuando el borrador tenga título, descripción o un
                documento adjunto.
              </p>
            )}
            {suggestions.map((s) => {
              /*
               * Una sugerencia sin campo destino es ORIENTATIVA: sirve para
               * decidir qué escribir, no se escribe sola en ninguna parte.
               *
               * Hasta el 13-09-2026 las cuatro traían «Aplicar» y las cuatro
               * escribían en la descripción, así que pulsar el de «Objetivo
               * esperado» borraba lo que había escrito la persona. Ahora el
               * servidor lo rechaza con 400; esta pantalla, además, no ofrece el
               * botón — un control que existe para ser rechazado es una trampa.
               */
              const destino = s.field ? NOMBRE_DEL_CAMPO[s.field] : null;
              // Tres situaciones, no dos: va a la necesidad (se aplica aquí),
              // va al desafío (se usa al convertir), o no va a ninguna parte.
              const paraDesafio = s.destino?.entidad === 'challenge';
              return (
                <article key={s.suggestionId} className={styles.suggestion}>
                  <p className={styles.sugKind}>
                    {s.kind}
                    {/*
                      * El destino va escrito, no insinuado: quien lee tiene que
                      * saber ANTES de pulsar en qué campo va a caer esto.
                      */}
                    {destino ? (
                      <span className={styles.sugDestino}>→ {destino}</span>
                    ) : paraDesafio ? (
                      <span className={styles.sugDestino}>
                        → Desafío · {NOMBRE_DEL_CAMPO_DESAFIO[s.destino!.campo]}
                      </span>
                    ) : (
                      <span className={styles.sugOrientativa}>Orientativa</span>
                    )}
                  </p>
                  {original && (
                    <p className={styles.sugOrig}>
                      Original (extracto): «{original.slice(0, 140)}
                      {original.length > 140 ? '…' : ''}»
                    </p>
                  )}
                  {destino || paraDesafio ? (
                    <Textarea
                      id={`edit-${s.suggestionId}`}
                      label={
                        destino
                          ? `Sugerencia para «${destino}» (editable)`
                          : `Sugerencia para el desafío (editable)`
                      }
                      value={edits[s.suggestionId] ?? s.text}
                      rows={4}
                      className={styles.sugEdit}
                      onChange={(e) =>
                        setEdits((prev) => ({ ...prev, [s.suggestionId]: e.target.value }))
                      }
                    />
                  ) : (
                    <p className={styles.sugTextoOrientativo}>{s.text}</p>
                  )}
                  <div className={styles.sugActions}>
                    {destino ? (
                      <Button type="button" onClick={() => onApply(s)}>
                        Aplicar a «{destino}»
                      </Button>
                    ) : paraDesafio ? (
                      <Button
                        type="button"
                        onClick={() => {
                          /*
                           * NO llama al API: no hay nada que guardar todavia. El
                           * desafio no existe hasta que la persona convierta, y
                           * escribir esto en la necesidad seria meterlo en el
                           * campo equivocado, que es el defecto que se arreglo.
                           */
                          setObjetivoParaDesafio(edits[s.suggestionId] ?? s.text);
                          setNotice(
                            'Objetivo llevado al paso «Convertir en desafío». Todavía no se guarda nada.',
                          );
                        }}
                      >
                        Usar en el desafío
                      </Button>
                    ) : (
                      <p className={styles.sugAviso}>
                        No se escribe en ningún campo: úsala para decidir qué escribir tú.
                      </p>
                    )}
                    <Button type="button" variant="secondary" onClick={() => onDiscard(s)}>
                      Descartar
                    </Button>
                  </div>
                </article>
              );
            })}
          </section>
          )}

          <section className={styles.section}>
            <h2 className={styles.sectionTitle}>Información</h2>
            <dl className={styles.details}>
              <dt>Creado</dt>
              <dd>{new Date(need.createdAt).toLocaleString('es-CL')}</dd>
              <dt>Actualizado</dt>
              <dd>{new Date(need.updatedAt).toLocaleString('es-CL')}</dd>
            </dl>
          </section>

          <section className={styles.section} aria-labelledby="docs-title">
            <h2 id="docs-title" className={styles.sectionTitle}>
              Documentos
            </h2>
            <p className={styles.aiHelp}>
              El adjunto queda en esta necesidad, visible solo para tu
              organización. Guardar no publica. PDF, texto, Markdown, PNG o JPEG
              hasta 10 MB.
            </p>
            {documents.length === 0 ? (
              <p className={styles.empty}>No hay documentos adjuntos todavía.</p>
            ) : (
              <ul className={styles.timeline}>
                {documents.map((doc) => (
                  <li key={doc.id} className={styles.timelineItem}>
                    <span className={styles.timelineEvent}>{doc.fileName}</span>
                    <span className={styles.timelineDate}>
                      {(doc.sizeBytes / 1024).toFixed(1)} KB
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      size="compact"
                      onClick={async () => {
                        try {
                          await downloadNeedDocument(need.id, doc);
                        } catch (err) {
                          setError(
                            err instanceof Error
                              ? err.message
                              : 'No se pudo descargar el documento.',
                          );
                        }
                      }}
                    >
                      Descargar
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {canEdit && !locked && (
              <div className={styles.actions}>
                <label htmlFor="need-doc" className={styles.fileLabel}>
                  Adjuntar archivo
                  <input
                    id="need-doc"
                    type="file"
                    accept="application/pdf,text/plain,text/markdown,image/png,image/jpeg,.pdf,.txt,.md,.png,.jpg,.jpeg"
                    disabled={uploading}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = '';
                      if (!file) return;
                      setUploading(true);
                      setError(null);
                      try {
                        await attachNeedDocument(need.id, file);
                        await reload();
                        setNotice(
                          'Documento adjunto. Solo tu organización lo ve. Guardar no publica.',
                        );
                      } catch (err) {
                        setError(
                          err instanceof Error
                            ? err.message
                            : 'No se pudo adjuntar el documento.',
                        );
                      } finally {
                        setUploading(false);
                      }
                    }}
                  />
                </label>
              </div>
            )}
          </section>

          <section className={styles.section} aria-labelledby="hist-title">
            <h2 id="hist-title" className={styles.sectionTitle}>
              Historial
            </h2>
            {events.length === 0 ? (
              <p className={styles.empty}>
                Aún no hay eventos de negocio en esta necesidad.
              </p>
            ) : (
              <>
                <ul className={styles.timeline}>
                  {/*
                    * Los MÁS RECIENTES primero y sólo los últimos cinco. Quien
                    * está editando quiere saber qué acaba de pasar, no leer la
                    * biografía de la necesidad; y el orden inverso evita que
                    * abrir el historial completo mueva de sitio lo que ya estaba
                    * leyendo.
                    */}
                  {[...events]
                    .reverse()
                    .slice(0, historialCompleto ? undefined : ULTIMOS_DEL_HISTORIAL)
                    .map((event, idx) => (
                      <li key={`${event.occurredAt}-${idx}`} className={styles.timelineItem}>
                        <span className={styles.timelineEvent}>
                          {auditEventLabel(event.eventType)}
                        </span>
                        <span className={styles.timelineDate}>
                          {new Date(event.occurredAt).toLocaleString('es-CL')}
                        </span>
                        {event.performedByAi && (
                          <span className={styles.aiMarker}>Aplicada con IA</span>
                        )}
                      </li>
                    ))}
                </ul>
                {events.length > ULTIMOS_DEL_HISTORIAL && (
                  <Button
                    type="button"
                    variant="tertiary"
                    size="compact"
                    aria-expanded={historialCompleto}
                    aria-controls="hist-title"
                    onClick={() => setHistorialCompleto((v) => !v)}
                  >
                    {historialCompleto
                      ? `Ver sólo los ${ULTIMOS_DEL_HISTORIAL} últimos`
                      : `Ver historial completo (${events.length} movimientos)`}
                  </Button>
                )}
              </>
            )}
          </section>

          {canEdit && !locked && (
            <ConvertStepper
              need={need}
              orgName={orgName}
              converting={converting}
              objetivoPropuesto={objetivoParaDesafio}
              onConvert={async (input) => {
                setConverting(true);
                setError(null);
                try {
                  const creado = await convertNeedToChallenge(need.id, input);
                  setDesafioCreado({ id: creado.id, title: creado.title });
                  await reload();
                  setNotice(
                    'Desafío creado en borrador. No está publicado. La necesidad quedó convertida.',
                  );
                } catch (err) {
                  setError(
                    err instanceof Error
                      ? err.message
                      : 'No se pudo convertir. Si ya estaba convertida, recarga la página.',
                  );
                } finally {
                  setConverting(false);
                }
              }}
            />
          )}
        </aside>
      </div>
    </div>
  );
}
