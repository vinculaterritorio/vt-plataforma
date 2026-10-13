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

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button, Input, RequiredLegend, Select, Textarea } from '@vt/ui';
import { createCapability, listTaxonomy, type TaxonomyNode } from '@/services/capabilities';
import { dejarAvisoAlVolver } from '@/lib/aviso-de-capacidad';
import {
  ID_DE_CAMPO,
  SIN_DETALLE,
  campoQueSenalaElServidor,
  type Campo,
  type FalloAlGuardar,
} from '@/lib/fallo-al-guardar-capacidad';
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
import { EnlaceAccion } from '@/components/EnlaceAccion';
// La hoja del formulario de capacidades, no la de otra pantalla: ver su cabecera.
import styles from '../formulario.module.css';
import { SinContexto } from '@/components/SinContexto';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga, detalleDelFallo } from '@/components/FalloDeCarga';
import { useAvisoConFoco } from '@/components/memberships/useAvisoConFoco';

/*
 * Qué se lee cuando registrar falla, y qué campo se marca: `FalloAlGuardar`,
 * en `lib/fallo-al-guardar-capacidad.ts`, que comparte con «Editar capacidad».
 */
const NO_SE_REGISTRO = 'No se registró la capacidad.';
/** Además de lo que diga el servidor: qué pasó con lo escrito. */
const QUE_HACER = 'Lo que escribiste sigue en los campos, así que puedes volver a intentarlo.';

export default function NewCapabilityPage() {
  const router = useRouter();
  const { session, loading } = useSession();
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
  const [fallo, setFallo] = useState<FalloAlGuardar | null>(null);
  /*
   * El aviso de un fallo que no es de ningún campo recibe el foco: está arriba
   * del formulario y el botón pulsado abajo (#289). Contador y no el texto:
   * dos fallos seguidos iguales tienen que volver a traer el foco los dos.
   */
  const { avisoRef: falloRef, enfocarAviso: enfocarFallo } = useAvisoConFoco<HTMLDivElement>();

  /**
   * Tocar un campo retira la marca de un campo rechazado: se está corrigiendo.
   * Un fallo que no era de un campo se queda hasta el siguiente intento:
   * escribir no lo arregla.
   */
  const alEditar =
    <T,>(poner: (valor: T) => void) =>
    (valor: T) => {
      setFallo((previo) => (previo?.campo ? null : previo));
      poner(valor);
    };

  /** Lleva el foco al campo rechazado; sin campo conocido o si no está en pantalla, al aviso. */
  const enfocarDondeSeLee = (campo: Campo | null) => {
    const destino = campo ? document.getElementById(ID_DE_CAMPO[campo]) : null;
    if (destino) destino.focus();
    else enfocarFallo();
  };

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
    // Un envío que no pase por el botón (Enter repetido) no registra dos veces.
    if (saving) return;
    // Lo que esta página sabe sin preguntar: aquí el campo se conoce seguro.
    // Son las mismas dos reglas, con el mismo texto, que aplica el servidor.
    if (!title.trim()) {
      setFallo({ que: 'La capacidad necesita un título.', campo: 'title' });
      enfocarDondeSeLee('title');
      return;
    }
    if (subjectType === 'unidad' && !subjectUnit.trim()) {
      setFallo({
        que: 'Una capacidad de unidad necesita el nombre de la unidad.',
        campo: 'subjectUnit',
      });
      enfocarDondeSeLee('subjectUnit');
      return;
    }

    setSaving(true);
    setFallo(null);
    try {
      const creada = await createCapability({
        subjectType,
        title,
        description: description || undefined,
        subjectUnit: subjectType === 'unidad' ? subjectUnit : undefined,
        taxonomyId: taxonomyId || undefined,
      });
      // Lo que el listado tiene que decir al llegar: se registró, cómo queda y
      // quién la ve. Antes se volvía sin decir nada.
      dejarAvisoAlVolver(
        {
          tipo: 'registrada',
          titulo: typeof creada?.title === 'string' ? creada.title : title.trim(),
          compartida: false,
        },
        // El aviso es de ESTE contexto: sólo lo recoge quien llegue con él.
        org!.membershipId,
      );
      router.push('/capabilities');
    } catch (err) {
      const campo = campoQueSenalaElServidor(err);
      // El mensaje del API se muestra tal cual: ya viene escrito para quien lo
      // lee, y reescribirlo aquí crearía dos versiones de la misma regla.
      const mensaje = detalleDelFallo(err);
      setFallo(
        campo
          ? { que: mensaje ?? NO_SE_REGISTRO, campo }
          : // No es de un campo (403, sin red) o no se sabe de cuál: qué pasó,
            // por qué y qué hacer, sin marcar ninguno.
            { que: NO_SE_REGISTRO, detalle: mensaje ?? SIN_DETALLE, campo: null },
      );
      setSaving(false);
      enfocarDondeSeLee(campo);
    }
  }

  /** `aria-invalid` sólo en el campo que se sabe rechazado; en los demás, nada. */
  const invalido = (campo: Campo) => (fallo?.campo === campo ? true : undefined);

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

      {/*
        * Enfocable por programa (`tabIndex={-1}`, fuera del orden de
        * tabulación): cuando el fallo no es de un campo, el foco viene aquí.
        */}
      {fallo && (
        <div ref={falloRef} tabIndex={-1} role="alert" className={styles.error}>
          <p className={styles.errorQue}>{fallo.que}</p>
          {fallo.detalle && <p className={styles.errorDetalle}>{fallo.detalle}</p>}
          {!fallo.campo && <p className={styles.errorDetalle}>{QUE_HACER}</p>}
        </div>
      )}

      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <RequiredLegend />
        <Select
          id="cap-tipo"
          label="¿De quién es la capacidad?"
          value={subjectType}
          aria-invalid={invalido('subjectType')}
          onChange={(e) => alEditar(setSubjectType)(e.target.value)}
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
            required
            label="Nombre de la unidad"
            value={subjectUnit}
            aria-invalid={invalido('subjectUnit')}
            onChange={(e) => alEditar(setSubjectUnit)(e.target.value)}
          />
        )}

        <Input
          id="cap-titulo"
          required
          label="Título"
          value={title}
          maxLength={300}
          aria-invalid={invalido('title')}
          onChange={(e) => alEditar(setTitle)(e.target.value)}
        />

        <Textarea
          id="cap-descripcion"
          label="Descripción"
          value={description}
          rows={4}
          aria-invalid={invalido('description')}
          onChange={(e) => alEditar(setDescription)(e.target.value)}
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
            aria-invalid={invalido('taxonomyId')}
            onChange={(e) => alEditar(setTaxonomyId)(e.target.value)}
            options={[
              { value: '', label: 'Sin clasificar' },
              ...taxonomia.map((t) => ({ value: t.id, label: t.label })),
            ]}
          />
        )}

        <div className={styles.actions}>
          {/* Cancelar NAVEGA: es un enlace, como en «Editar capacidad». Antes
              la única salida del formulario era el menú lateral. */}
          <EnlaceAccion href="/capabilities" variante="secundario">
            Cancelar
          </EnlaceAccion>
          {/* `loading` y no `disabled`: el botón que guarda no suelta el foco (#338). */}
          <Button type="submit" loading={saving}>
            {saving ? 'Registrando…' : 'Registrar capacidad'}
          </Button>
        </div>
      </form>
    </div>
  );
}
