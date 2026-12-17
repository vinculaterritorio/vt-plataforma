/**
 * Editor de informe de práctica (M07).
 * Crear/editar borrador por secciones + rúbrica 1,0–7,0.
 * Firmar nunca reescribe el content: sólo signReport.
 * IA: primero propuesta sin persistir; Aceptar llama con aceptar: true.
 */

'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button, Checkbox, Input, Textarea } from '@vt/ui';
import {
  createReport,
  updateReport,
  signReport,
  draftReportWithAi,
  listReportScores,
  listTemplateCriteria,
  type Assignment,
  type InternshipReport,
  type ReportTemplate,
  type RubricCriterion,
} from '@/services/internships';
import styles from './InternshipsList.module.css';

export interface InternshipReportEditorProps {
  assignment: Assignment;
  report: InternshipReport | null;
  template: ReportTemplate;
  criteria: RubricCriterion[];
  esUniversidad: boolean;
  organizationId: string;
  onSaved: (report: InternshipReport) => void;
  onSigned: (report: InternshipReport) => void;
  onCancel: () => void;
  onError: (mensaje: string) => void;
}

type ScoreMap = Record<string, string>;

function contentComoTexto(content: Record<string, unknown>, code: string): string {
  const v = content[code];
  if (typeof v === 'string') return v;
  if (v == null) return '';
  return String(v);
}

export function InternshipReportEditor({
  assignment,
  report,
  template,
  criteria: criteriaProp,
  esUniversidad,
  organizationId,
  onSaved,
  onSigned,
  onCancel,
  onError,
}: InternshipReportEditorProps) {
  const [criteria, setCriteria] = useState<RubricCriterion[]>(criteriaProp);
  const [content, setContent] = useState<Record<string, string>>(() => {
    const base: Record<string, string> = {};
    for (const s of template.sections) {
      base[s.code] = report ? contentComoTexto(report.content ?? {}, s.code) : '';
    }
    return base;
  });
  const [horas, setHoras] = useState(
    report?.attendedHours != null ? String(report.attendedHours) : '',
  );
  const [nota, setNota] = useState(
    report?.finalGrade != null ? String(report.finalGrade) : '',
  );
  const [scores, setScores] = useState<ScoreMap>({});
  const [revisado, setRevisado] = useState(false);
  const [propuesta, setPropuesta] = useState<
    { code: string; title: string; draft: string }[] | null
  >(null);
  const [contentAntesIa, setContentAntesIa] = useState<Record<string, string> | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [informe, setInforme] = useState<InternshipReport | null>(report);

  const esLectura =
    informe !== null &&
    (informe.status === 'firmado' || informe.status === 'recibido');
  const esBorradorPropio =
    informe !== null &&
    informe.status === 'borrador' &&
    informe.authorOrganizationId === organizationId;
  const aiAssisted = informe?.aiAssisted === true || propuesta !== null;
  const puedeFirmar =
    (informe === null || esBorradorPropio) &&
    (!aiAssisted || revisado || informe?.humanReviewed === true);

  useEffect(() => {
    if (criteriaProp.length > 0) {
      setCriteria(criteriaProp);
      return;
    }
    let vivo = true;
    void listTemplateCriteria(template.id)
      .then((lista) => {
        if (vivo) setCriteria(lista);
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [criteriaProp, template.id]);

  useEffect(() => {
    if (!informe) {
      const vacios: ScoreMap = {};
      for (const c of criteria) vacios[c.id] = '';
      setScores(vacios);
      return;
    }
    let vivo = true;
    void listReportScores(informe.id)
      .then((lista) => {
        if (!vivo) return;
        const map: ScoreMap = {};
        for (const c of criteria) {
          const hallado = lista.find((s) => s.criterionId === c.id);
          map[c.id] = hallado ? String(hallado.score) : '';
        }
        setScores(map);
      })
      .catch(() => {
        if (!vivo) return;
        const vacios: ScoreMap = {};
        for (const c of criteria) vacios[c.id] = '';
        setScores(vacios);
      });
    return () => {
      vivo = false;
    };
  }, [informe, criteria]);

  const scoresPayload = useMemo(() => {
    return criteria
      .map((c) => {
        const raw = scores[c.id]?.trim();
        if (!raw) return null;
        const score = Number(raw.replace(',', '.'));
        if (!(score >= 1 && score <= 7)) return null;
        return { criterionId: c.id, score };
      })
      .filter((s): s is { criterionId: string; score: number } => s !== null);
  }, [criteria, scores]);

  const contentPayload = (): Record<string, unknown> => {
    const out: Record<string, unknown> = {};
    for (const s of template.sections) {
      out[s.code] = content[s.code] ?? '';
    }
    return out;
  };

  const guardar = async () => {
    setBusy(true);
    try {
      const hours =
        horas.trim() === '' ? null : Number(horas.replace(',', '.'));
      if (hours != null && !(hours >= 0 && hours <= 3000)) {
        onError('Las horas de asistencia van entre 0 y 3000.');
        return;
      }
      let grade: number | null | undefined = undefined;
      if (esUniversidad) {
        if (nota.trim() === '') {
          grade = null;
        } else {
          grade = Number(nota.replace(',', '.'));
          if (!(grade >= 1 && grade <= 7)) {
            onError('La nota oficial va de 1,0 a 7,0.');
            return;
          }
        }
      }

      let guardado: InternshipReport;
      if (!informe) {
        guardado = await createReport(assignment.id, {
          templateId: template.id,
          periodLabel: 'final',
          content: contentPayload(),
          attendedHours: hours,
          finalGrade: esUniversidad ? grade ?? null : undefined,
          scores: scoresPayload.length ? scoresPayload : undefined,
        });
      } else {
        guardado = await updateReport(informe.id, {
          content: contentPayload(),
          attendedHours: hours,
          finalGrade: esUniversidad ? grade : undefined,
          scores: scoresPayload.length ? scoresPayload : undefined,
        });
      }
      setInforme(guardado);
      setPropuesta(null);
      setContentAntesIa(null);
      if (guardado.aiAssisted) setRevisado(true);
      onSaved(guardado);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'No se pudo guardar el informe.');
    } finally {
      setBusy(false);
    }
  };

  const firmar = async () => {
    if (!informe) {
      onError('Guarda el informe antes de firmarlo.');
      return;
    }
    if (aiAssisted && !revisado && !informe.humanReviewed) {
      onError('Marca que revisaste el contenido antes de firmar.');
      return;
    }
    setBusy(true);
    try {
      const firmado = await signReport(informe.id);
      setInforme(firmado);
      onSigned(firmado);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'No se pudo firmar el informe.');
    } finally {
      setBusy(false);
    }
  };

  const pedirPropuestaIa = async () => {
    setBusy(true);
    try {
      setContentAntesIa({ ...content });
      const out = await draftReportWithAi(assignment.id, {
        templateId: template.id,
        // Sin aceptar: sólo propuesta, no persiste.
      });
      const ilegible = out.sections.some(
        (s) =>
          /Secciones pedidas/i.test(s.draft) ||
          s.draft.includes('[') ||
          s.draft.includes(']') ||
          /sin datos personales/i.test(s.draft) ||
          /\d{4}-\d{2}-\d{2}/.test(s.draft),
      );
      if (ilegible || out.sections.length === 0) {
        setContentAntesIa(null);
        setPropuesta(null);
        onError(
          'No se pudo generar una propuesta usable. Puedes redactar el informe a mano.',
        );
        return;
      }
      setPropuesta(out.sections);
    } catch (err) {
      setContentAntesIa(null);
      setPropuesta(null);
      onError(
        err instanceof Error
          ? err.message
          : 'No se pudo generar una propuesta usable. Puedes redactar el informe a mano.',
      );
    } finally {
      setBusy(false);
    }
  };

  const aceptarPropuesta = async () => {
    if (!propuesta) return;
    setBusy(true);
    try {
      const out = await draftReportWithAi(assignment.id, {
        templateId: template.id,
        aceptar: true,
      });
      if (!out.report) {
        // Respaldo: mezclar en local y guardar a mano.
        const mezclado: Record<string, string> = { ...content };
        for (const s of propuesta) {
          mezclado[s.code] = s.draft;
        }
        setContent(mezclado);
        setPropuesta(null);
        onError(
          'La propuesta se incorporó al formulario; guárdala para dejarla registrada.',
        );
        return;
      }
      const actualizado = out.report;
      const mezclado: Record<string, string> = {};
      for (const s of template.sections) {
        mezclado[s.code] = contentComoTexto(actualizado.content ?? {}, s.code);
      }
      // Si el API no escribió las secciones, usa la propuesta mostrada.
      for (const s of propuesta) {
        if (!mezclado[s.code]) mezclado[s.code] = s.draft;
      }
      setContent(mezclado);
      setInforme(actualizado);
      setPropuesta(null);
      setContentAntesIa(null);
      setRevisado(false);
      onSaved(actualizado);
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'No se pudo aceptar la propuesta.',
      );
    } finally {
      setBusy(false);
    }
  };

  const descartarPropuesta = () => {
    if (contentAntesIa) setContent(contentAntesIa);
    setPropuesta(null);
    setContentAntesIa(null);
  };

  if (esLectura && informe) {
    return (
      <div
        className={`${styles.editor} ${styles.editorLectura}`}
        data-testid="informe-editor"
      >
        <p className={styles.meta}>
          {informe.status === 'firmado' ? 'Firmado' : 'Recibido'}
          {informe.periodLabel ? ` · ${informe.periodLabel}` : ''}
        </p>
        {template.sections.map((s) => {
          const textoSeccion = contentComoTexto(informe.content ?? {}, s.code);
          const esAsistencia =
            /asist/i.test(s.code) || /asist/i.test(s.title) || s.code === 'asistencia';
          const texto =
            textoSeccion ||
            (esAsistencia && informe.attendedHours != null
              ? `${informe.attendedHours} horas de asistencia`
              : '');
          return (
            <div
              key={s.code}
              className={styles.seccion}
              data-testid={`informe-seccion-${s.code}`}
            >
              <h3 className={styles.seccionTitulo}>{s.title?.trim() || 'Sección'}</h3>
              <p className={styles.contenidoLeido}>{texto || '—'}</p>
            </div>
          );
        })}
        {/* Nota oficial una sola vez: las horas viven en la sección de asistencia si existe. */}
        {informe.finalGrade != null && (
          <p className={styles.meta}>Nota oficial {informe.finalGrade}</p>
        )}
        {informe.attendedHours != null &&
          !template.sections.some(
            (s) =>
              /asist/i.test(s.code) || /asist/i.test(s.title) || s.code === 'asistencia',
          ) && (
            <p className={styles.meta}>{informe.attendedHours} h de asistencia</p>
          )}
        <div className={styles.editorAcciones}>
          <Button type="button" variant="tertiary" onClick={onCancel}>
            Cerrar
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.editor} data-testid="informe-editor">
      <p className={styles.bajada}>
        Completa cada sección según la plantilla «{template.title}». La rúbrica
        usa notas de 1,0 a 7,0. Guardar deja el borrador; firmar no cambia el
        texto ya guardado.
      </p>

      {template.sections.map((s) => (
        <div
          key={s.code}
          className={styles.seccion}
          data-testid={`informe-seccion-${s.code}`}
        >
          {/* Un solo rótulo visible: el del Textarea (asociado al campo). */}
          <Textarea
            id={`informe-sec-${assignment.id}-${s.code}`}
            label={s.title?.trim() || 'Sección'}
            value={content[s.code] ?? ''}
            onChange={(e) =>
              setContent((prev) => ({ ...prev, [s.code]: e.target.value }))
            }
          />
        </div>
      ))}

      {criteria.length > 0 && (
        <fieldset className={styles.criterios}>
          <legend className={styles.seccionTitulo}>Rúbrica</legend>
          {criteria.map((c) => (
            <div
              key={c.id}
              className={styles.seccion}
              data-testid={`informe-criterio-${c.code}`}
            >
              <Input
                id={`informe-crit-${assignment.id}-${c.code}`}
                label={`${c.label}${c.weight ? ` (peso ${c.weight})` : ''}${
                  c.descriptor ? ` — ${c.descriptor}` : ''
                }`}
                type="number"
                step="0.1"
                min={1}
                max={7}
                value={scores[c.id] ?? ''}
                onChange={(e) =>
                  setScores((prev) => ({ ...prev, [c.id]: e.target.value }))
                }
              />
            </div>
          ))}
        </fieldset>
      )}

      <div className={styles.seccion}>
        <Input
          id={`informe-horas-${assignment.id}`}
          label="Horas de asistencia"
          type="number"
          value={horas}
          onChange={(e) => setHoras(e.target.value)}
        />
      </div>

      {esUniversidad && (
        <div className={styles.seccion}>
          <Input
            id={`informe-nota-${assignment.id}`}
            label="Nota oficial (1,0–7,0)"
            type="number"
            step="0.1"
            min={1}
            max={7}
            value={nota}
            onChange={(e) => setNota(e.target.value)}
          />
        </div>
      )}

      {(aiAssisted || informe?.aiAssisted) && !esLectura && (
        <div className={styles.revisado}>
          <Checkbox
            id={`informe-revisado-${assignment.id}`}
            data-testid="informe-revisado"
            label="Revisé y hago mío este contenido"
            checked={revisado || informe?.humanReviewed === true}
            onChange={(e) => setRevisado(e.target.checked)}
          />
        </div>
      )}

      {/* Acciones del formulario primero; la propuesta va junto a «Proponer». */}
      <div className={styles.editorAcciones}>
        <Button
          type="button"
          variant="primary"
          data-testid="informe-guardar"
          disabled={busy}
          onClick={() => void guardar()}
        >
          Guardar
        </Button>
        <Button
          type="button"
          variant="secondary"
          data-testid="informe-firmar"
          disabled={busy || !puedeFirmar || !informe}
          onClick={() => void firmar()}
        >
          Firmar
        </Button>
        <Button
          type="button"
          variant="tertiary"
          disabled={busy || propuesta !== null}
          onClick={() => void pedirPropuestaIa()}
        >
          Proponer borrador con IA
        </Button>
        <Button type="button" variant="tertiary" onClick={onCancel}>
          Cancelar
        </Button>
      </div>

      {propuesta && (
        <div className={styles.propuestaIa} data-testid="informe-ia-propuesta">
          <p className={styles.propuestaIaRotulo}>Propuesta del asistente</p>
          <p className={styles.meta}>
            Revisa el texto. Aceptar lo incorpora al informe; descartar lo deja
            como estaba.
          </p>
          {propuesta.map((s) => (
            <div
              key={s.code}
              className={styles.propuestaIaSeccion}
              data-testid={`informe-ia-seccion-${s.code}`}
              data-seccion={s.code}
            >
              <strong>{s.title}</strong>
              <p className={styles.propuestaIaTexto}>{s.draft}</p>
            </div>
          ))}
          <div className={styles.editorAcciones}>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => void aceptarPropuesta()}
            >
              Aceptar
            </Button>
            <Button
              type="button"
              variant="tertiary"
              disabled={busy}
              onClick={descartarPropuesta}
            >
              Descartar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
