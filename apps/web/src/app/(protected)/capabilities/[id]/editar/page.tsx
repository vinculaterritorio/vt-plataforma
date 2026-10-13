/**
 * Editar capacidad — #344 Punto 2, I-16 (página dedicada, no modal).
 *
 * M8: Informa en texto visible quién verá los cambios según la visibilidad.
 * I-13: Editar el contenido de una capacidad validada o rechazada la devuelve
 * a 'declarada' para una nueva revisión.
 * Reutiliza patrones accesibles de /capabilities/new (foco al primer error, aria-invalid, #345).
 */

'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, TriangleAlert } from 'lucide-react';
import { Button, Input, RequiredLegend, Select, Textarea } from '@vt/ui';
import { camposCambiados, hayCambios } from '@/lib/cambios-de-capacidad';
import { dejarAvisoAlVolver, tipoDeAviso } from '@/lib/aviso-de-capacidad';
import {
  ID_DE_CAMPO,
  SIN_DETALLE,
  campoQueSenalaElServidor,
  estadoHttp,
  type Campo,
  type FalloAlGuardar,
} from '@/lib/fallo-al-guardar-capacidad';
import {
  getCapability,
  updateCapability,
  listTaxonomy,
  type Capability,
  type TaxonomyNode,
} from '@/services/capabilities';
import { useSession } from '@/contexts/SessionContext';
import { workingOrganization, type ContextOption } from '@/services/session';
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
import styles from '../../formulario.module.css';
import { SinContexto } from '@/components/SinContexto';
import { Cargando } from '@/components/Cargando';
import { FalloDeCarga, detalleDelFallo } from '@/components/FalloDeCarga';
import { useAvisoConFoco } from '@/components/memberships/useAvisoConFoco';

/*
 * Qué se lee cuando guardar falla, y qué campo se marca: `FalloAlGuardar`, en
 * `lib/fallo-al-guardar-capacidad.ts`, que comparte con «Registrar capacidad».
 */
const NO_SE_GUARDO = 'No se guardaron los cambios.';
/** Además de lo que diga el servidor: qué pasó con lo escrito y por dónde seguir. */
const QUE_HACER =
  'Lo que escribiste sigue en los campos, así que puedes volver a intentarlo. ' +
  'Si la capacidad cambió o ya no está disponible, vuelve al listado para ver cómo quedó.';

/**
 * UN 404 AL GUARDAR NO SE EXPLICA CON LAS PALABRAS DEL SERVIDOR (H-2 del
 * CONTRA sobre `21d76c7`). Es el único error del que no se pinta el mensaje:
 * puede ser dos cosas, y el servidor sólo sabe redactar bien una.
 *
 *  · La capacidad ya no existe o dejó de ser de esta institución: «Esa
 *    capacidad no existe o no está disponible».
 *  · El API que responde no tiene la ruta de editar (la web puede ir
 *    desplegada por delante): «Esa dirección no existe en el API. Revisa la
 *    ruta y vuelve a intentarlo», que le habla a quien programa, no a quien
 *    edita, y le pide revisar algo que no puede ver.
 *
 * La página no distingue una de otra —el código es el mismo—, así que dice lo
 * que es cierto en las dos y qué hacer. Reintentar no sirve en ninguna.
 */
const YA_NO_SE_PUEDE_EDITAR =
  'Esta capacidad ya no se puede editar desde aquí: puede que ya no exista, o que la edición todavía no esté disponible.';
const QUE_HACER_SI_NO_ESTA =
  'Vuelve al listado para ver si sigue ahí y qué se puede hacer con ella. ' +
  'Lo que escribiste sigue en los campos, por si quieres copiarlo antes de salir.';

/**
 * EL API QUE RESPONDE NO SABE EDITAR (H-2). `puedeValidar` viene en cada
 * capacidad desde el mismo API que trae `PATCH /capabilities/{id}`; uno
 * anterior no lo manda. El listado ya no ofrece «Editar» en ese caso, pero a
 * esta página se llega también por la dirección: pintaba el formulario entero
 * y el guardado fallaba siempre. No se ofrece lo que no se puede confirmar.
 */
const EDICION_NO_DISPONIBLE =
  'La edición de capacidades todavía no está disponible: el servidor aún no la ofrece. ' +
  'No se ha cambiado nada. Vuelve al listado; cuando esté disponible, el enlace «Editar» aparecerá en la fila de la capacidad.';

/**
 * QUÉ SE PIERDE AL GUARDAR UN CAMBIO, dicho ANTES de guardarlo (I-13, tal como
 * la dejó el concilio del 09-10-2026: un cambio real devuelve la capacidad a
 * «declarada», venga de «validada», de «rechazada» o de «en revisión»).
 *
 * Era una línea de texto secundario bajo la cabecera, y sólo para validada y
 * rechazada (`ui-ux` en el acta: «el aviso del reinicio es texto secundario»).
 * Quien editaba una capacidad en revisión no se enteraba de que su petición se
 * anulaba, y quien editaba una validada podía no leerlo. Ahora es un aviso con
 * icono, borde y título, para los tres estados.
 *
 * Es texto de esta página porque el servidor no manda ninguno para esto. Dice
 * lo que hace `PATCH /capabilities/{id}` y nada más: quién podrá validarla
 * después lo dice el servidor en el listado, fila a fila.
 *
 * Por eso NO promete que «otra persona tendrá que validarla» (H-5 del CONTRA
 * sobre `21d76c7`): una capacidad sin autora no se valida desde la aplicación,
 * y en una universidad con una sola gestora no queda nadie que pueda. Lo que
 * es cierto siempre es que queda sin validar.
 */
const QUE_ANULA_GUARDAR: Record<string, { titulo: string; texto: string }> = {
  validada: {
    titulo: 'Guardar un cambio anula la validación',
    texto:
      'Esta capacidad está validada, y la validación es sobre el texto que tiene ahora. ' +
      'Si guardas un cambio en su contenido deja de valer: la capacidad vuelve a «Declarada» y queda sin validar. ' +
      'Quién puede validarla de nuevo lo dice su fila en el listado.',
  },
  rechazada: {
    titulo: 'Guardar un cambio anula el rechazo',
    texto:
      'Esta capacidad está rechazada, y el rechazo es sobre el texto que tiene ahora. ' +
      'Si guardas un cambio en su contenido deja de valer: la capacidad vuelve a «Declarada» y queda sin validar. ' +
      'Quién puede validarla lo dice su fila en el listado.',
  },
  en_revision: {
    titulo: 'Guardar un cambio anula la revisión pedida',
    texto:
      'Esta capacidad está en revisión, y la revisión se pidió sobre el texto que tiene ahora. ' +
      'Si guardas un cambio en su contenido deja de valer: la capacidad vuelve a «Declarada» y habrá que pedir revisión otra vez.',
  },
};

/** Lo que vale para los tres: guardar sin diferencias no escribe nada. */
const GUARDAR_SIN_CAMBIOS_NO_ANULA = 'Guardar sin cambiar nada no la toca.';

/**
 * POR QUÉ no se puede editar esta capacidad, y QUÉ HACER. Decía «No tienes
 * permisos para editar esta capacidad.», que no dice ni lo uno ni lo otro, y
 * que además era falso en la mitad de los casos: a quien abre la capacidad de
 * otra institución no le falta un permiso, esa capacidad no es de su casa.
 *
 * Son dos cosas distintas, y se dice cuál:
 *
 *  · QUIEN MIRA no mantiene capacidades desde este contexto (el rol, o el tipo
 *    de la organización). Mismos tres casos, con las mismas salidas, que
 *    «Registrar capacidad» (`new/page.tsx`): el tipo sin comprobar, el rol de
 *    universidad fuera de una, y cualquier otro rol.
 *  · LA CAPACIDAD es de otra institución: se ve y no se toca. El API responde
 *    404 a quien lo intente.
 *
 * El rol va primero: quien no mantiene capacidades tampoco editaría una suya.
 */
function porQueNoSeEdita(
  org: ContextOption,
  capacidad: Capability,
  puedeGestionar: boolean,
): string {
  if (!puedeGestionar) {
    if (org.role !== 'gestor_institucional') {
      return (
        'Las capacidades las registran y mantienen las universidades (gestor institucional). ' +
        'Desde este contexto puedes consultarlas en el listado, no cambiarlas. ' +
        'Si tienes ese rol en una universidad, cambia a ese contexto desde la barra superior.'
      );
    }
    if (!seConoceElTipo(org.organizationKind)) {
      return `${TIPO_SIN_COMPROBAR} Las capacidades las mantiene una universidad, y hasta saber si ${org.organizationName} lo es no se puede editar desde aquí.`;
    }
    return (
      `Las capacidades las registra y mantiene una universidad, y ${org.organizationName} no lo es. ` +
      'Si perteneces a una universidad, cambia a ese contexto desde la barra superior; ' +
      'si todavía no tienes acceso a ella, pídeselo a quien administra la plataforma.'
    );
  }
  const deQuien = capacidad.organizationName ? ` (${capacidad.organizationName})` : '';
  return (
    `Esta capacidad es de otra institución${deQuien}, y sólo se edita desde ella. ` +
    `Desde ${org.organizationName} puedes consultarla en el listado; ` +
    'si también trabajas en esa institución, cambia a ese contexto desde la barra superior.'
  );
}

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

  const [capacidad, setCapacidad] = useState<Capability | null>(null);
  // Sin identificador en la dirección no hay nada que pedir: no se queda
  // «cargando» para siempre, cae en «no existe o no está disponible».
  const [cargandoCapacidad, setCargandoCapacidad] = useState(id !== '');
  /** La lectura falló. `reintentable` es falso cuando el servidor dice que no existe. */
  const [falloDeCarga, setFalloDeCarga] = useState<{
    detalle: string | null;
    reintentable: boolean;
  } | null>(null);

  const [subjectType, setSubjectType] = useState('organizacion');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subjectUnit, setSubjectUnit] = useState('');
  const [taxonomyId, setTaxonomyId] = useState('');
  const [taxonomia, setTaxonomia] = useState<TaxonomyNode[] | null>([]);
  const [saving, setSaving] = useState(false);
  const [fallo, setFallo] = useState<FalloAlGuardar | null>(null);
  /** Se pulsó «Guardar cambios» sin haber cambiado nada: no se guardó nada. */
  const [sinCambios, setSinCambios] = useState(false);
  /*
   * El aviso de un fallo que no es de ningún campo recibe el foco: está arriba
   * del formulario y el botón pulsado abajo, así que sin esto quedaba fuera de
   * la vista (#289). Contador y no el texto: dos fallos seguidos iguales —dos
   * intentos sin red— tienen que volver a traer el foco los dos.
   */
  const { avisoRef: falloRef, enfocarAviso: enfocarFallo } = useAvisoConFoco<HTMLDivElement>();

  /**
   * Tocar un campo retira el «no cambiaste nada»: deja de ser cierto en cuanto
   * se escribe, y un aviso que sigue ahí después se lee como el resultado del
   * siguiente intento. Y retira la marca de un campo rechazado: se está
   * corrigiendo. Un fallo que no era de un campo se queda hasta el siguiente
   * intento: escribir no lo arregla.
   */
  const alEditar =
    <T,>(poner: (valor: T) => void) =>
    (valor: T) => {
      setSinCambios(false);
      setFallo((previo) => (previo?.campo ? null : previo));
      poner(valor);
    };

  /**
   * Lleva el foco al campo rechazado. Sin campo conocido —o si el servidor
   * señala uno que ahora mismo no está en pantalla, como la unidad de una
   * capacidad que no es de unidad— va al aviso, que siempre está.
   */
  const enfocarDondeSeLee = (campo: Campo | null) => {
    const destino = campo ? document.getElementById(ID_DE_CAMPO[campo]) : null;
    if (destino) destino.focus();
    else enfocarFallo();
  };

  const cargarTaxonomia = useCallback(() => {
    void listTaxonomy()
      .then(setTaxonomia)
      .catch(() => setTaxonomia(null));
  }, []);

  const cargarCapacidad = useCallback(() => {
    if (!id) return;
    setCargandoCapacidad(true);
    setFalloDeCarga(null);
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
        setFalloDeCarga({
          detalle: detalleDelFallo(err),
          // Si no existe o no es visible, volver a pedirla no cambia nada. El
          // estado HTTP sólo decide si se ofrece «Reintentar»; no se pinta.
          reintentable: (err as { status?: unknown } | null)?.status !== 404,
        });
        setCargandoCapacidad(false);
      });
  }, [id]);

  useEffect(() => {
    cargarTaxonomia();
    cargarCapacidad();
  }, [cargarTaxonomia, cargarCapacidad]);

  if ((sessionLoading && !session) || cargandoCapacidad) {
    return <Cargando>Cargando la capacidad…</Cargando>;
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

  if (falloDeCarga || !capacidad) {
    return (
      <div className={styles.page}>
        <PageHeader organizacion={org.organizationName} titulo="Editar capacidad" />
        {/* «No se pudo leer» no es «no existe»: cada uno dice lo suyo, y el
            primero deja volver a intentarlo. */}
        {falloDeCarga ? (
          <FalloDeCarga
            que="No se pudo cargar la capacidad."
            detalle={falloDeCarga.detalle}
            onReintentar={falloDeCarga.reintentable ? cargarCapacidad : undefined}
          />
        ) : (
          <p className={styles.hint}>La capacidad no existe o no está disponible.</p>
        )}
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
          bajada={porQueNoSeEdita(org, capacidad, puedeGestionar)}
        />
        <VolverAlListado />
      </div>
    );
  }

  if (typeof capacidad.puedeValidar !== 'boolean') {
    return (
      <div className={styles.page}>
        <PageHeader
          organizacion={org.organizationName}
          titulo="Editar capacidad"
          bajada={EDICION_NO_DISPONIBLE}
        />
        <VolverAlListado />
      </div>
    );
  }

  const esDePersona = capacidad.subjectType === 'persona';
  // Con comprobación de clave propia: `QUE_ANULA_GUARDAR['toString']` existe
  // por herencia y no es un aviso.
  const anula = Object.prototype.hasOwnProperty.call(QUE_ANULA_GUARDAR, capacidad.validationStatus)
    ? QUE_ANULA_GUARDAR[capacidad.validationStatus]
    : undefined;
  /** `aria-invalid` sólo en el campo que se sabe rechazado; en los demás, nada. */
  const invalido = (campo: Campo) => (fallo?.campo === campo ? true : undefined);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    // Un envío que no pase por el botón (Enter repetido) no escribe dos veces.
    if (saving) return;
    // Lo que esta página sabe sin preguntar: aquí el campo se conoce seguro.
    if (!title.trim()) {
      setSinCambios(false);
      setFallo({ que: 'La capacidad necesita un título.', campo: 'title' });
      enfocarDondeSeLee('title');
      return;
    }
    if (subjectType === 'unidad' && !subjectUnit.trim()) {
      setSinCambios(false);
      setFallo({
        que: 'Una capacidad de unidad necesita el nombre de la unidad.',
        campo: 'subjectUnit',
      });
      enfocarDondeSeLee('subjectUnit');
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
      setFallo(null);
      setSinCambios(true);
      return;
    }

    setSaving(true);
    setFallo(null);
    setSinCambios(false);
    try {
      const guardada = await updateCapability(id, cambios);
      /*
       * Lo que el listado tiene que decir al volver. QUÉ anuló esta edición
       * lo dice el servidor en `validacionAnulada`; no se deduce comparando el
       * estado con el que se abrió la página y el que vuelve. Los dos estados
       * se pasan sólo para el caso en que el servidor NO dice nada (campo
       * ausente): ahí no se anuncia «guardada» a secas si el estado cambió.
       */
      dejarAvisoAlVolver(
        {
          tipo: tipoDeAviso(guardada?.validacionAnulada, {
            antes: capacidad!.validationStatus,
            despues: guardada?.validationStatus,
          }),
          titulo: typeof guardada?.title === 'string' ? guardada.title : title.trim(),
          compartida: (guardada?.visibility ?? capacidad!.visibility) === 'ecosistema',
        },
        // El aviso es de ESTE contexto: sólo lo recoge quien llegue con él.
        org!.membershipId,
      );
      router.push('/capabilities');
    } catch (err) {
      // Un 404 no es de ningún campo, diga lo que diga `details`.
      const noEsta = estadoHttp(err) === 404;
      const campo = noEsta ? null : campoQueSenalaElServidor(err);
      const mensaje = detalleDelFallo(err);
      setFallo(
        noEsta
          ? // Sin el mensaje del servidor: ver `YA_NO_SE_PUEDE_EDITAR`.
            {
              que: NO_SE_GUARDO,
              detalle: YA_NO_SE_PUEDE_EDITAR,
              queHacer: QUE_HACER_SI_NO_ESTA,
              campo: null,
            }
          : campo
            ? // El servidor dice qué campo: su mensaje ya es el del campo.
              { que: mensaje ?? NO_SE_GUARDO, campo }
            : // No es de un campo (403, red) o no se sabe de cuál: qué pasó,
              // por qué y qué hacer, sin marcar ninguno.
              { que: NO_SE_GUARDO, detalle: mensaje ?? SIN_DETALLE, campo: null },
      );
      setSaving(false);
      enfocarDondeSeLee(campo);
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
      {/*
        * `role="note"`: es una advertencia que está desde que se abre la
        * página, no el resultado de nada; no interrumpe ni se anuncia sola.
        * El icono es decorativo: lo que avisa es el título.
        */}
      {anula && (
        <div className={styles.aviso} role="note">
          <TriangleAlert className={styles.avisoIcono} aria-hidden="true" focusable="false" />
          <div className={styles.avisoCuerpo}>
            <p className={styles.avisoTitulo}>{anula.titulo}</p>
            <p className={styles.avisoTexto}>
              {anula.texto} {GUARDAR_SIN_CAMBIOS_NO_ANULA}
            </p>
          </div>
        </div>
      )}

      {/*
        * Enfocable por programa (`tabIndex={-1}`, fuera del orden de
        * tabulación): cuando el fallo no es de un campo, el foco viene aquí.
        */}
      {fallo && (
        <div ref={falloRef} tabIndex={-1} role="alert" className={styles.error}>
          <p className={styles.errorQue}>{fallo.que}</p>
          {fallo.detalle && <p className={styles.errorDetalle}>{fallo.detalle}</p>}
          {!fallo.campo && <p className={styles.errorDetalle}>{fallo.queHacer ?? QUE_HACER}</p>}
        </div>
      )}

      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <RequiredLegend />

        {!esDePersona ? (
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
        ) : (
          <p className={styles.hint}>
            Esta capacidad corresponde a una persona. El sujeto no es modificable.
          </p>
        )}

        {subjectType === 'unidad' && !esDePersona && (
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
            que="No se pudieron cargar las categorías, así que el selector de categoría no está disponible ahora."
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
