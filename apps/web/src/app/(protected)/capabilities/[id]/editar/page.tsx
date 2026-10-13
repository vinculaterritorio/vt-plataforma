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
import { ArrowLeft } from 'lucide-react';
import { Button, Input, RequiredLegend, Select, Textarea } from '@vt/ui';
import { camposCambiados, hayCambios } from '@/lib/cambios-de-capacidad';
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
import { EnlaceAccion } from '@/components/EnlaceAccion';
// La hoja del formulario de capacidades, no la de otra pantalla: ver su cabecera.
import styles from '../../formulario.module.css';
import { SinContexto } from '@/components/SinContexto';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga } from '@/components/FalloDeCarga';

/**
 * La salida de vuelta al listado, donde no hay formulario que pintar. Es un
 * enlace de verdad —navega— y su flecha es un icono, no el carácter «←»: un
 * glifo lo dibuja la fuente del sistema, y un lector de pantalla lo lee
 * («flecha hacia la izquierda») delante del texto.
 */
function VolverAlListado() {
  return (
    <p className={styles.volver}>
      <EnlaceAccion href="/capabilities" variante="secundario">
        <ArrowLeft className={styles.iconoDeEnlace} aria-hidden="true" focusable="false" />
        Volver a capacidades
      </EnlaceAccion>
    </p>
  );
}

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
  /** Se pulsó «Guardar cambios» sin haber cambiado nada: no se guardó nada. */
  const [sinCambios, setSinCambios] = useState(false);

  /**
   * Tocar un campo retira el «no cambiaste nada»: deja de ser cierto en cuanto
   * se escribe, y un aviso que sigue ahí después se lee como el resultado del
   * siguiente intento.
   */
  const alEditar =
    <T,>(poner: (valor: T) => void) =>
    (valor: T) => {
      setSinCambios(false);
      poner(valor);
    };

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
        <VolverAlListado />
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
        <VolverAlListado />
      </div>
    );
  }

  const esDePersona = capacidad.subjectType === 'persona';

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    // Un envío que no pase por el botón (Enter repetido) no escribe dos veces.
    if (saving) return;
    const tituloLimpio = title.trim();
    if (!tituloLimpio) {
      setSinCambios(false);
      setError('La capacidad necesita un título.');
      titleRef.current?.focus();
      return;
    }
    if (subjectType === 'unidad' && !subjectUnit.trim()) {
      setSinCambios(false);
      setError('Una capacidad de unidad necesita el nombre de la unidad.');
      unitRef.current?.focus();
      return;
    }

    /*
     * Sólo viaja lo que cambió (#344 punto 2, criterio 6). Y si no cambió
     * nada, no viaja nada: ni se llama al API ni se vuelve al listado como si
     * se hubiera guardado algo. Se dice aquí mismo, junto al botón.
     */
    const cambios = camposCambiados(capacidad!, {
      title,
      description,
      subjectType,
      subjectUnit,
      taxonomyId,
    });
    if (!hayCambios(cambios)) {
      setError(null);
      setSinCambios(true);
      return;
    }

    setSaving(true);
    setError(null);
    setSinCambios(false);
    try {
      await updateCapability(id, cambios);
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
      {/*
        * La cabecera del sistema, como el listado. La línea de sitio decía
        * «Universidad · Editar capacidad», que repite el `<h1>` de debajo.
        *
        * La bajada dice QUIÉN VE la capacidad: guardar no es publicar, y lo que
        * se guarde aquí lo verá quien ya la veía, ni más ni menos.
        */}
      <PageHeader
        organizacion={org.organizationName}
        titulo="Editar capacidad"
        bajada={
          capacidad.visibility === 'ecosistema'
            ? `Esta capacidad está compartida con ${CAPABILITY_SHARED_SCOPE}: cualquier cambio que guardes se reflejará de inmediato para las demás instituciones.`
            : `Esta capacidad es visible sólo para ${conPunto(org.organizationName)} Compartirla con ${CAPABILITY_SHARED_SCOPE} es un paso aparte desde el listado.`
        }
      />
      {(capacidad.validationStatus === 'validada' ||
        capacidad.validationStatus === 'rechazada') && (
        <p className={styles.hint}>
          Nota: Al modificar una capacidad {capacidad.validationStatus}, volverá al
          estado «declarada» para ser validada nuevamente.
        </p>
      )}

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
            onChange={(e) => alEditar(setSubjectType)(e.target.value)}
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
            onChange={(e) => alEditar(setSubjectUnit)(e.target.value)}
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
          onChange={(e) => alEditar(setTitle)(e.target.value)}
        />

        <Textarea
          id="cap-descripcion"
          label="Descripción"
          value={description}
          rows={4}
          onChange={(e) => alEditar(setDescription)(e.target.value)}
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
            onChange={(e) => alEditar(setTaxonomyId)(e.target.value)}
            options={[
              { value: '', label: 'Sin clasificar' },
              ...taxonomia.map((t) => ({ value: t.id, label: t.label })),
            ]}
          />
        )}

        {/*
          * «No se guardó nada» es un resultado, y se anuncia como estado, no
          * como error: nada falló. Va junto al botón que se acaba de pulsar,
          * que conserva el foco.
          */}
        {sinCambios && (
          <p className={styles.estado} role="status">
            No cambiaste ningún dato, así que no se guardó nada: la capacidad sigue como estaba.
          </p>
        )}

        <div className={styles.actions}>
          {/* Cancelar NAVEGA: es un enlace, no un botón con `router.push`. Se
              abre en otra pestaña y el lector de pantalla lo anuncia como lo
              que es. */}
          <EnlaceAccion href="/capabilities" variante="secundario">
            Cancelar
          </EnlaceAccion>
          {/* `loading` y no `disabled`: el botón que guarda no suelta el foco (#338). */}
          <Button type="submit" loading={saving}>
            {saving ? 'Guardando…' : 'Guardar cambios'}
          </Button>
        </div>
      </form>
    </div>
  );
}
