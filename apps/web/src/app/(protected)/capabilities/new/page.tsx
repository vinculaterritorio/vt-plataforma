/**
 * Registrar capacidad — M02 RF-001.
 *
 * Nace `declarada` y visible sólo para su institución: los dos son DEFAULT del
 * DDL y no se ofrecen aquí. Que una capacidad se estrene validada, o compartida
 * con la región (I-6), tienen que ser actos aparte y de alguien.
 *
 * Las capacidades de PERSONA no se registran desde este formulario, y no es un
 * olvido: el nombre de una persona es CL-2 y su afiliación laboral se deduce de
 * la fila. Registrar «Fulano sabe de X» desde un formulario general convierte a
 * cualquiera con contexto en editor del perfil profesional de otra persona.
 */

'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Input, RequiredLegend, Select, Textarea } from '@vt/ui';
import { createCapability, listTaxonomy, type TaxonomyNode } from '@/services/capabilities';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization } from '@/services/session';
import {
  CAPABILITY_SHARED_SCOPE,
  CAPABILITY_SUBJECT_TYPES,
  capabilitySubjectLabel,
  conPunto,
} from '@/services/labels';
import { canManageCapabilities, seConoceElTipo, TIPO_SIN_COMPROBAR } from '@/services/roles';
import { PageHeader } from '@/components/PageHeader';
// La hoja del formulario de capacidades, no la de otra pantalla: ver su cabecera.
import styles from '../formulario.module.css';
import { SinContexto } from '@/components/SinContexto';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga } from '@/components/FalloDeCarga';

export default function NewCapabilityPage() {
  const router = useRouter();
  const { session, loading } = useSession();
  const titleRef = useRef<HTMLInputElement>(null);
  const unitRef = useRef<HTMLInputElement>(null);
  const [subjectType, setSubjectType] = useState('organizacion');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subjectUnit, setSubjectUnit] = useState('');
  const [taxonomyId, setTaxonomyId] = useState('');
  // `null` = no se pudieron leer las categorías (#310). No es lo mismo que una
  // taxonomía vacía —que nace así—: con `[]` el selector desaparecía en silencio
  // y la capacidad quedaba sin clasificar sin que nadie lo hubiera decidido.
  const [taxonomia, setTaxonomia] = useState<TaxonomyNode[] | null>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargarTaxonomia = useCallback(() => {
    // Nace vacía y puede fallar sin que el formulario deje de servir: la
    // categoría es opcional. Pero si falla se dice, no se esconde el selector.
    void listTaxonomy()
      .then(setTaxonomia)
      .catch(() => setTaxonomia(null));
  }, []);

  useEffect(() => {
    cargarTaxonomia();
  }, [cargarTaxonomia]);

  // Sólo la PRIMERA carga: con la sesión ya presente, cambiar de contexto pone
  // `loading` en true y tapar aquí desmontaría el formulario a medio escribir.
  if (loading && !session) {
    return <Cargando />;
  }

  const org = workingOrganization(session);
  if (!org) {
    return (
      <SinContexto
        titulo="Registrar capacidad"
        descripcion="Una capacidad se registra a nombre de la organización que la tiene. Elige el contexto en el que trabajas antes de darla de alta."
      />
    );
  }

  // #330 (I-4): registra una universidad con gestor institucional. El tipo
  // de la organización lo manda el servidor en el contexto activo; si no viene
  // (o la organización no es universidad) no se ofrece el formulario.
  const puedeRegistrar = canManageCapabilities(org.role, org.organizationKind);
  const rolDeQuienRegistra = !puedeRegistrar && org.role === 'gestor_institucional';
  const rolDeUniversidadFueraDeUna = rolDeQuienRegistra && seConoceElTipo(org.organizationKind);
  const tipoSinComprobar = rolDeQuienRegistra && !seConoceElTipo(org.organizationKind);

  if (!puedeRegistrar) {
    return (
      <div className={styles.page}>
        <PageHeader
          organizacion={org.organizationName}
          titulo="Registrar capacidad"
          bajada={
            tipoSinComprobar
              ? `${TIPO_SIN_COMPROBAR} Las capacidades las registra una universidad, y hasta saber si ${org.organizationName} lo es no se puede registrar desde aquí.`
              : rolDeUniversidadFueraDeUna
              ? `Las capacidades las registra y mantiene una universidad, y ${org.organizationName} no lo es. Si perteneces a una universidad, cambia a ese contexto desde la barra superior; si todavía no tienes acceso a ella, pídeselo a quien administra la plataforma.`
              : 'El registro de capacidades corresponde a las universidades (gestor institucional). Desde este contexto puedes consultar lo ya ingresado, no originar el registro.'
          }
        />
      </div>
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await createCapability({
        subjectType,
        title,
        description: description || undefined,
        subjectUnit: subjectType === 'unidad' ? subjectUnit : undefined,
        taxonomyId: taxonomyId || undefined,
      });
      router.push('/capabilities');
    } catch (err) {
      // El mensaje del API se muestra tal cual: ya viene escrito para quien lo
      // lee, y reescribirlo aquí crearía dos versiones de la misma regla.
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo registrar la capacidad. Intenta nuevamente.',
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
      {/*
        * La cabecera del sistema, la misma de la rama sin permiso de más
        * arriba. La línea de sitio decía «Universidad · Registrar capacidad»,
        * que repite el `<h1>`.
        *
        * La bajada dice quién la verá: guardar no es publicar.
        */}
      <PageHeader
        organizacion={org.organizationName}
        titulo="Registrar capacidad"
        bajada={
          <>
            Queda como <strong>declarada</strong> y visible sólo para{' '}
            {conPunto(org.organizationName)} Validarla y compartirla con{' '}
            {CAPABILITY_SHARED_SCOPE} son pasos aparte.
          </>
        }
      />

      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <RequiredLegend />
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
        <p className={styles.hint}>
          Las capacidades de una persona no se registran aquí: el nombre de una
          persona es un dato personal y su afiliación se deduce de la ficha, así
          que no debe entrar por un formulario general.
        </p>

        {subjectType === 'unidad' && (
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
            que="No se pudieron cargar las categorías, así que el selector de categoría no está disponible ahora. Puedes registrar la capacidad sin clasificar."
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

        <div className={styles.actions}>
          <Button type="submit" disabled={saving}>
            {saving ? 'Registrando…' : 'Registrar capacidad'}
          </Button>
        </div>
      </form>
    </div>
  );
}
