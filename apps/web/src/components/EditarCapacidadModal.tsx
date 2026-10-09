/**
 * EditarCapacidadModal — #344 (Punto 2).
 *
 * Permite editar una capacidad propia desde su fila en la tabla de capacidades.
 * Utiliza Dialog de @vt/ui para accesibilidad (focus trap, Esc, aria-labelledby).
 */

'use client';

import { FormEvent, useEffect, useId, useRef, useState } from 'react';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  RequiredLegend,
  Select,
  Textarea,
} from '@vt/ui';
import type { Capability, TaxonomyNode } from '@/services/capabilities';
import { CAPABILITY_SUBJECT_TYPES, capabilitySubjectLabel } from '@/services/labels';
import css from './EditarCapacidadModal.module.css';

export interface EditarCapacidadModalProps {
  open: boolean;
  capacidad: Capability | null;
  taxonomia: TaxonomyNode[] | null;
  guardando?: boolean;
  error?: string | null;
  onGuardar: (datos: {
    title: string;
    description: string;
    subjectType: string;
    subjectUnit: string;
    taxonomyId: string;
  }) => Promise<void>;
  onCerrar: () => void;
}

export function EditarCapacidadModal({
  open,
  capacidad,
  taxonomia,
  guardando = false,
  error: errorExterno,
  onGuardar,
  onCerrar,
}: EditarCapacidadModalProps) {
  const base = useId();
  const titleId = `${base}-titulo`;
  const descId = `${base}-desc`;
  const inputTituloRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subjectType, setSubjectType] = useState('organizacion');
  const [subjectUnit, setSubjectUnit] = useState('');
  const [taxonomyId, setTaxonomyId] = useState('');
  const [errorLocal, setErrorLocal] = useState<string | null>(null);

  useEffect(() => {
    if (capacidad && open) {
      setTitle(capacidad.title || '');
      setDescription(capacidad.description || '');
      setSubjectType(capacidad.subjectType || 'organizacion');
      setSubjectUnit(capacidad.subjectUnit || '');
      setTaxonomyId(capacidad.taxonomyId || '');
      setErrorLocal(null);
    }
  }, [capacidad, open]);

  useEffect(() => {
    if (open) {
      inputTituloRef.current?.focus();
    }
  }, [open]);

  const errorVisible = errorExterno || errorLocal;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const tituloLimpio = title.trim();
    if (!tituloLimpio) {
      setErrorLocal('La capacidad necesita un título.');
      inputTituloRef.current?.focus();
      return;
    }
    if (subjectType === 'unidad' && !subjectUnit.trim()) {
      setErrorLocal('Una capacidad de unidad necesita el nombre de la unidad.');
      return;
    }

    setErrorLocal(null);
    await onGuardar({
      title: tituloLimpio,
      description: description.trim(),
      subjectType,
      subjectUnit: subjectType === 'unidad' ? subjectUnit.trim() : '',
      taxonomyId,
    });
  };

  if (!open || !capacidad) {
    return null;
  }

  const esDePersona = capacidad.subjectType === 'persona';

  return (
    <Dialog
      open={open}
      onClose={onCerrar}
      titleId={titleId}
      descriptionId={descId}
      size="default"
    >
      <form onSubmit={handleSubmit} noValidate>
        <DialogHeader className={css.cabecera}>
          <DialogTitle id={titleId} className={css.titulo}>
            Editar capacidad
          </DialogTitle>
          <DialogClose onClick={onCerrar} />
        </DialogHeader>

        <DialogContent id={descId} className={css.form}>
          <RequiredLegend />

          {errorVisible && (
            <div className={css.error} role="alert">
              {errorVisible}
            </div>
          )}

          {!esDePersona ? (
            <Select
              id={`${base}-tipo`}
              label="¿De quién es la capacidad?"
              value={subjectType}
              onChange={(e) => setSubjectType(e.target.value)}
              options={CAPABILITY_SUBJECT_TYPES.filter((t) => t !== 'persona').map((t) => ({
                value: t,
                label: capabilitySubjectLabel(t),
              }))}
            />
          ) : (
            <p className={css.hint}>
              Esta capacidad corresponde a una persona. El sujeto no es modificable.
            </p>
          )}

          {subjectType === 'unidad' && !esDePersona && (
            <Input
              id={`${base}-unidad`}
              required
              label="Nombre de la unidad"
              value={subjectUnit}
              onChange={(e) => setSubjectUnit(e.target.value)}
            />
          )}

          <Input
            id={`${base}-titulo-input`}
            ref={inputTituloRef}
            required
            label="Título"
            value={title}
            maxLength={300}
            onChange={(e) => setTitle(e.target.value)}
          />

          <Textarea
            id={`${base}-descripcion`}
            label="Descripción"
            value={description}
            rows={4}
            onChange={(e) => setDescription(e.target.value)}
          />

          {taxonomia !== null && taxonomia.length > 0 && (
            <Select
              id={`${base}-taxonomia`}
              label="Categoría"
              value={taxonomyId}
              onChange={(e) => setTaxonomyId(e.target.value)}
              options={[
                { value: '', label: 'Sin clasificar' },
                ...taxonomia.map((t) => ({ value: t.id, label: t.label })),
              ]}
            />
          )}
        </DialogContent>

        <DialogFooter className={css.acciones}>
          <Button
            type="button"
            variant="tertiary"
            disabled={guardando}
            onClick={onCerrar}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            variant="primary"
            disabled={guardando}
          >
            {guardando ? 'Guardando…' : 'Guardar cambios'}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
