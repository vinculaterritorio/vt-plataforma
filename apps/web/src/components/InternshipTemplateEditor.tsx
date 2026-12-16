/**
 * Crear o editar una plantilla de informe (sólo universidad, borrador).
 * Una plantilla vigente no se reescribe: se pide una versión nueva.
 */

'use client';

import { useEffect, useState } from 'react';
import { Button, Input, Select } from '@vt/ui';
import {
  createTemplate,
  updateTemplate,
  publishTemplate,
  newTemplateVersion,
  listTemplateCriteria,
  type ReportTemplate,
} from '@/services/internships';
import styles from './InternshipsList.module.css';

type Seccion = { code: string; title: string };
type CriterioForm = {
  code: string;
  label: string;
  weight: string;
  descriptor: string;
};

export interface InternshipTemplateEditorProps {
  /** null = alta; plantilla = edición o acciones según status. */
  plantilla: ReportTemplate | null;
  organizationId: string;
  onSaved: (plantilla: ReportTemplate) => void;
  onCancel?: () => void;
  onError: (mensaje: string) => void;
}

const seccionVacia = (): Seccion => ({ code: '', title: '' });
const criterioVacio = (): CriterioForm => ({
  code: '',
  label: '',
  weight: '100',
  descriptor: '',
});

export function InternshipTemplateEditor({
  plantilla,
  organizationId,
  onSaved,
  onCancel,
  onError,
}: InternshipTemplateEditorProps) {
  const esBorradorPropio =
    plantilla !== null &&
    plantilla.status === 'borrador' &&
    plantilla.organizationId === organizationId;
  const esVigentePropia =
    plantilla !== null &&
    plantilla.status === 'vigente' &&
    plantilla.organizationId === organizationId;
  const editable = plantilla === null || esBorradorPropio;

  const [codigo, setCodigo] = useState(plantilla?.code ?? 'inf-final');
  const [titulo, setTitulo] = useState(plantilla?.title ?? '');
  const [audiencia, setAudiencia] = useState<'universidad' | 'empresa'>(
    plantilla?.audience ?? 'universidad',
  );
  const [tipoInforme, setTipoInforme] = useState<'parcial' | 'final'>(
    plantilla?.reportKind ?? 'final',
  );
  const [secciones, setSecciones] = useState<Seccion[]>(
    plantilla?.sections?.length
      ? plantilla.sections.map((s) => ({ code: s.code, title: s.title }))
      : [
          { code: 'resumen', title: 'Resumen' },
          { code: 'asistencia', title: 'Asistencia' },
        ],
  );
  const [criterios, setCriterios] = useState<CriterioForm[]>([
    {
      code: 'desempeno',
      label: 'Desempeño general',
      weight: '100',
      descriptor: 'Cumplimiento de objetivos de la práctica',
    },
  ]);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (!plantilla) return;
    let vivo = true;
    void listTemplateCriteria(plantilla.id)
      .then((lista) => {
        if (!vivo || lista.length === 0) return;
        setCriterios(
          lista.map((c) => ({
            code: c.code,
            label: c.label,
            weight: String(c.weight),
            descriptor: c.descriptor ?? '',
          })),
        );
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [plantilla]);

  const criteriosPayload = () =>
    criterios
      .filter((c) => c.code.trim() && c.label.trim())
      .map((c) => ({
        code: c.code.trim(),
        label: c.label.trim(),
        weight: Number(c.weight) || 0,
        descriptor: c.descriptor.trim() || undefined,
      }));

  const seccionesPayload = () =>
    secciones
      .filter((s) => s.code.trim() && s.title.trim())
      .map((s) => ({ code: s.code.trim(), title: s.title.trim() }));

  const guardar = async () => {
    const secs = seccionesPayload();
    if (secs.length < 1) {
      onError('Agrega al menos una sección con código y título.');
      return;
    }
    if (!titulo.trim() || titulo.trim().length < 3) {
      onError('El título necesita al menos 3 caracteres.');
      return;
    }
    setGuardando(true);
    try {
      if (plantilla === null) {
        if (codigo.trim().length < 2) {
          onError('El código necesita al menos 2 caracteres.');
          return;
        }
        const creada = await createTemplate({
          code: codigo.trim(),
          title: titulo.trim(),
          audience: audiencia,
          reportKind: tipoInforme,
          sections: secs,
          includesAttendance: secs.some((s) => s.code === 'asistencia'),
          criteria: criteriosPayload(),
        });
        onSaved(creada);
      } else if (esBorradorPropio) {
        const actualizada = await updateTemplate(plantilla.id, {
          title: titulo.trim(),
          sections: secs,
          includesAttendance: secs.some((s) => s.code === 'asistencia'),
          criteria: criteriosPayload(),
        });
        onSaved(actualizada);
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'No se pudo guardar la plantilla.');
    } finally {
      setGuardando(false);
    }
  };

  const publicar = async () => {
    if (!plantilla) return;
    setGuardando(true);
    try {
      onSaved(await publishTemplate(plantilla.id));
    } catch (err) {
      onError(err instanceof Error ? err.message : 'No se pudo publicar la plantilla.');
    } finally {
      setGuardando(false);
    }
  };

  const nuevaVersion = async () => {
    if (!plantilla) return;
    setGuardando(true);
    try {
      onSaved(await newTemplateVersion(plantilla.id));
    } catch (err) {
      onError(
        err instanceof Error ? err.message : 'No se pudo crear la nueva versión.',
      );
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className={styles.plantillaEditor} data-testid="plantilla-editor">
      {editable ? (
        <>
          <p className={styles.bajada}>
            {plantilla
              ? 'Edita el borrador. Al publicarla queda fija: los cambios posteriores van en una versión nueva.'
              : 'Crea un borrador de plantilla. Publícala cuando las secciones y la rúbrica estén listas.'}
          </p>
          {plantilla === null && (
            <Input
              id="plantilla-codigo"
              label="Código"
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              size="compact"
            />
          )}
          <Input
            id="plantilla-titulo"
            label="Título"
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            size="compact"
          />
          {plantilla === null && (
            <>
              <Select
                id="plantilla-audiencia"
                label="Quién la completa"
                value={audiencia}
                onChange={(e) =>
                  setAudiencia(e.target.value as 'universidad' | 'empresa')
                }
                options={[
                  { value: 'universidad', label: 'Universidad (nota oficial)' },
                  { value: 'empresa', label: 'Empresa (insumo)' },
                ]}
              />
              <Select
                id="plantilla-tipo"
                label="Tipo de informe"
                value={tipoInforme}
                onChange={(e) => setTipoInforme(e.target.value as 'parcial' | 'final')}
                options={[
                  { value: 'final', label: 'Final' },
                  { value: 'parcial', label: 'Parcial' },
                ]}
              />
            </>
          )}

          <fieldset className={styles.listaDinamica}>
            <legend className={styles.seccionTitulo}>Secciones</legend>
            {secciones.map((s, i) => (
              <div
                key={`sec-${i}`}
                className={styles.filaDinamica}
                data-testid="plantilla-seccion"
              >
                <Input
                  id={`plantilla-sec-code-${i}`}
                  label="Código"
                  value={s.code}
                  onChange={(e) => {
                    const next = [...secciones];
                    next[i] = { ...s, code: e.target.value };
                    setSecciones(next);
                  }}
                  size="compact"
                />
                <Input
                  id={`plantilla-sec-title-${i}`}
                  label="Título"
                  value={s.title}
                  onChange={(e) => {
                    const next = [...secciones];
                    next[i] = { ...s, title: e.target.value };
                    setSecciones(next);
                  }}
                  size="compact"
                />
                <Button
                  type="button"
                  variant="tertiary"
                  size="compact"
                  disabled={secciones.length <= 1}
                  onClick={() => setSecciones(secciones.filter((_, j) => j !== i))}
                >
                  Quitar
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="tertiary"
              size="compact"
              onClick={() => setSecciones([...secciones, seccionVacia()])}
            >
              Agregar sección
            </Button>
          </fieldset>

          <fieldset className={styles.listaDinamica}>
            <legend className={styles.seccionTitulo}>Rúbrica (1,0 a 7,0)</legend>
            {criterios.map((c, i) => (
              <div
                key={`crit-${i}`}
                className={styles.filaDinamica}
                data-testid="plantilla-criterio"
              >
                <Input
                  id={`plantilla-crit-code-${i}`}
                  label="Código"
                  value={c.code}
                  onChange={(e) => {
                    const next = [...criterios];
                    next[i] = { ...c, code: e.target.value };
                    setCriterios(next);
                  }}
                  size="compact"
                />
                <Input
                  id={`plantilla-crit-label-${i}`}
                  label="Etiqueta"
                  value={c.label}
                  onChange={(e) => {
                    const next = [...criterios];
                    next[i] = { ...c, label: e.target.value };
                    setCriterios(next);
                  }}
                  size="compact"
                />
                <Input
                  id={`plantilla-crit-weight-${i}`}
                  label="Peso"
                  type="number"
                  value={c.weight}
                  onChange={(e) => {
                    const next = [...criterios];
                    next[i] = { ...c, weight: e.target.value };
                    setCriterios(next);
                  }}
                  size="compact"
                />
                <Input
                  id={`plantilla-crit-desc-${i}`}
                  label="Descriptor"
                  value={c.descriptor}
                  onChange={(e) => {
                    const next = [...criterios];
                    next[i] = { ...c, descriptor: e.target.value };
                    setCriterios(next);
                  }}
                  size="compact"
                />
                <Button
                  type="button"
                  variant="tertiary"
                  size="compact"
                  disabled={criterios.length <= 1}
                  onClick={() => setCriterios(criterios.filter((_, j) => j !== i))}
                >
                  Quitar
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="tertiary"
              size="compact"
              onClick={() => setCriterios([...criterios, criterioVacio()])}
            >
              Agregar criterio
            </Button>
          </fieldset>

          <div className={styles.editorAcciones}>
            <Button
              type="button"
              variant="primary"
              disabled={guardando}
              onClick={() => void guardar()}
            >
              {plantilla ? 'Guardar borrador' : 'Crear plantilla'}
            </Button>
            {esBorradorPropio && (
              <Button
                type="button"
                variant="secondary"
                disabled={guardando}
                onClick={() => void publicar()}
              >
                Publicar
              </Button>
            )}
            {onCancel && (
              <Button type="button" variant="tertiary" onClick={onCancel}>
                Cancelar
              </Button>
            )}
          </div>
        </>
      ) : (
        <>
          <p className={styles.bajada}>
            {plantilla?.title} · versión {plantilla?.version} · {plantilla?.status}.
            {esVigentePropia
              ? ' La versión publicada no se edita: crea una versión nueva para cambiar secciones o rúbrica.'
              : ' Solo lectura.'}
          </p>
          <div className={styles.editorAcciones}>
            {esVigentePropia && (
              <Button
                type="button"
                variant="secondary"
                disabled={guardando}
                onClick={() => void nuevaVersion()}
              >
                Nueva versión
              </Button>
            )}
            {onCancel && (
              <Button type="button" variant="tertiary" onClick={onCancel}>
                Cerrar
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
