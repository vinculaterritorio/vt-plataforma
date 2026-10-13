/**
 * Editar capacidad — #344 Punto 2, I-16 (página dedicada, no modal).
 *
 * M8: Informa en texto visible quién verá los cambios según la visibilidad.
 * I-13: Editar el contenido de una capacidad validada o rechazada la devuelve
 * a 'declarada' para una nueva revisión.
 * Reutiliza patrones accesibles de /capabilities/new (foco al primer error, aria-invalid, #345).
 */

'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Button, Input, RequiredLegend, Select, Textarea } from '@vt/ui';
import {
  getCapability,
  updateCapability,
  listTaxonomy,
  type Capability,
  type TaxonomyNode,
} from '@/services/capabilities';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import {
  CAPABILITY_SHARED_SCOPE,
  CAPABILITY_SUBJECT_TYPES,
  capabilitySubjectLabel,
  conPunto,
} from '@/services/labels';
import { canManageCapabilities } from '@/services/roles';
import { PageHeader } from '@/components/PageHeader';
import styles from '../../../../needs/new/page.module.css';
import { SinContexto } from '@/components/SinContexto';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga } from '@/components/FalloDeCarga';

export default function EditCapabilityPage() {
  const params = useParams();
  const router = useRouter();
  const id = typeof params?.id === 'string' ? params.id : '';

  const { session, loading: sessionLoading } = useSession();
  const titleRef = useRef<HTMLInputElement>(null);
  const unitRef = useRef<HTMLInputElement>(null);

  const [capacidad, setCapacidad] = useState<Capability | null>(null);
  const [cargandoCapacidad, setCargandoCapacidad] = useState(true);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);

  const [subjectType, setSubjectType] = useState('organizacion');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subjectUnit, setSubjectUnit] = useState('');
  const [taxonomyId, setTaxonomyId] = useState('');
  const [taxonomia, setTaxonomia] = useState<TaxonomyNode[] | null>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargarTaxonomia = useCallback(() => {
    void listTaxonomy()
      .then(setTaxonomia)
      .catch(() => setTaxonomia(null));
  }, []);

  const cargarCapacidad = useCallback(() => {
    if (!id) return;
    setCargandoCapacidad(true);
    setErrorCarga(null);
    void getCapability(id)
      .then((c) => {
        setCapacidad(c);
        setTitle(c.title || '');
        setDescription(c.description || '');
        setSubjectType(c.subjectType || 'organizacion');
        setSubjectUnit(c.subjectUnit || '');
        setTaxonomyId(c.taxonomyId || '');
        setCargandoCapacidad(false);
      })
      .catch((err) => {
        setErrorCarga(
          err instanceof Error
            ? err.message
            : 'No se pudo cargar la capacidad. Intenta nuevamente.',
        );
        setCargandoCapacidad(false);
      });
  }, [id]);

  useEffect(() => {
    cargarTaxonomia();
    cargarCapacidad();
  }, [cargarTaxonomia, cargarCapacidad]);

  if ((sessionLoading && !session) || cargandoCapacidad) {
    return <Cargando />;
  }

  const org = workingOrganization(session);
  if (!org) {
    return (
      <SinContexto
        titulo="Editar capacidad"
        descripcion="Para editar una capacidad debes tener seleccionada la institución a la que pertenece."
      />
    );
  }

  if (errorCarga || !capacidad) {
    return (
      <div className={styles.page}>
        <PageHeader
          organizacion={org.organizationName}
          titulo="Editar capacidad"
          bajada={errorCarga || 'La capacidad no existe o no está disponible.'}
        />
        <p className={styles.header}>
          <Link href="/capabilities" className={styles.subtitle}>
            ← Volver a capacidades
          </Link>
        </p>
      </div>
    );
  }

  const puedeGestionar = canManageCapabilities(org.role, org.organizationKind);
  if (!puedeGestionar || !capacidad.ownedByMe) {
    return (
      <div className={styles.page}>
        <PageHeader
          organizacion={org.organizationName}
          titulo="Editar capacidad"
          bajada="No tienes permisos para editar esta capacidad."
        />
        <p className={styles.header}>
          <Link href="/capabilities" className={styles.subtitle}>
            ← Volver a capacidades
          </Link>
        </p>
      </div>
    );
  }

  const esDePersona = capacidad.subjectType === 'persona';

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const tituloLimpio = title.trim();
    if (!tituloLimpio) {
      setError('La capacidad necesita un título.');
      titleRef.current?.focus();
      return;
    }
    if (subjectType === 'unidad' && !subjectUnit.trim()) {
      setError('Una capacidad de unidad necesita el nombre de la unidad.');
      unitRef.current?.focus();
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await updateCapability(id, {
        title: tituloLimpio,
        description: description.trim() ? description.trim() : null,
        subjectType: esDePersona ? undefined : subjectType,
        subjectUnit: subjectType === 'unidad' ? subjectUnit.trim() : null,
        taxonomyId: taxonomyId || null,
      });
      router.push('/capabilities');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo guardar la capacidad. Intenta nuevamente.',
      );
      setSaving(false);
      if (subjectType === 'unidad' && !subjectUnit.trim()) {
        unitRef.current?.focus();
      } else {
        titleRef.current?.focus();
      }
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <p className={styles.breadcrumb}>{`${org.organizationName} · Editar capacidad`}</p>
        <h1 className={styles.title}>Editar capacidad</h1>
        <p className={styles.subtitle}>
          {capacidad.visibility === 'ecosistema'
            ? `Esta capacidad está compartida con ${CAPABILITY_SHARED_SCOPE}: cualquier cambio que guardes se reflejará de inmediato para las demás instituciones.`
            : `Esta capacidad es visible sólo para ${conPunto(org.organizationName)} Compartirla con ${CAPABILITY_SHARED_SCOPE} es un paso aparte desde el listado.`}
        </p>
        {(capacidad.validationStatus === 'validada' ||
          capacidad.validationStatus === 'rechazada') && (
          <p className={styles.subtitle} style={{ marginTop: 'var(--vt-space-xs)' }}>
            Nota: Al modificar una capacidad {capacidad.validationStatus}, volverá al
            estado «declarada» para ser validada nuevamente.
          </p>
        )}
      </div>

      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <RequiredLegend />

        {!esDePersona ? (
          <Select
            id="cap-tipo"
            label="¿De quién es la capacidad?"
            value={subjectType}
            onChange={(e) => setSubjectType(e.target.value)}
            options={CAPABILITY_SUBJECT_TYPES.filter((t) => t !== 'persona').map((t) => ({
              value: t,
              label: capabilitySubjectLabel(t),
            }))}
          />
        ) : (
          <p className={styles.hint}>
            Esta capacidad corresponde a una persona. El sujeto no es modificable.
          </p>
        )}

        {subjectType === 'unidad' && !esDePersona && (
          <Input
            id="cap-unidad"
            ref={unitRef}
            required
            label="Nombre de la unidad"
            value={subjectUnit}
            aria-invalid={error && !subjectUnit.trim() ? true : undefined}
            onChange={(e) => setSubjectUnit(e.target.value)}
          />
        )}

        <Input
          id="cap-titulo"
          ref={titleRef}
          required
          label="Título"
          value={title}
          maxLength={300}
          aria-invalid={
            error && (subjectType !== 'unidad' || Boolean(subjectUnit.trim()) || !title.trim())
              ? true
              : undefined
          }
          onChange={(e) => setTitle(e.target.value)}
        />

        <Textarea
          id="cap-descripcion"
          label="Descripción"
          value={description}
          rows={4}
          onChange={(e) => setDescription(e.target.value)}
        />

        {taxonomia === null && (
          <FalloDeCarga
            tono="nota"
            que="No se pudieron cargar las categorías, así que el selector de categoría no está disponible ahora."
            onReintentar={cargarTaxonomia}
          />
        )}

        {taxonomia !== null && taxonomia.length > 0 && (
          <Select
            id="cap-categoria"
            label="Categoría"
            value={taxonomyId}
            onChange={(e) => setTaxonomyId(e.target.value)}
            options={[
              { value: '', label: 'Sin clasificar' },
              ...taxonomia.map((t) => ({ value: t.id, label: t.label })),
            ]}
          />
        )}

        <div className={styles.actions} style={{ display: 'flex', gap: 'var(--vt-space-md)' }}>
          <Button type="button" variant="tertiary" onClick={() => router.push('/capabilities')}>
            Cancelar
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar cambios'}
          </Button>
        </div>
      </form>
    </div>
  );
}
