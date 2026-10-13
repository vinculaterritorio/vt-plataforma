/**
 * Búsqueda de capacidades — M02 RF-003.
 *
 * Es la única pantalla del sistema que mezcla filas propias y de otras
 * organizaciones a propósito, y eso obliga a dos cosas que no son estéticas:
 *
 *  - La organización se nombra SIEMPRE, también la propia. En una lista
 *    mezclada, la ausencia de un dato no es una señal: si sólo se etiquetaran
 *    las ajenas, una fila sin etiqueta se leería como «se me olvidó ponerla».
 *  - Cuando `personName` llega en `null` en una fila ajena, NO se pinta un
 *    hueco. No es un dato que falte: es el recorte de RF-006 —el nombre de una
 *    persona es CL-2— y un «—» invitaría a alguien a «arreglarlo».
 *
 * Y las acciones (RF-005, RF-007) SÓLO aparecen en las filas propias. No es
 * cosmética: el API responde 404 sobre una capacidad ajena —se ve y no se
 * toca—, así que un botón puesto en todas las filas sería un botón que sobre la
 * mitad de ellas siempre falla, sin decir por qué.
 *
 * ──────────────────────────────── QUIÉN DECIDE QUÉ BOTÓN HAY: EL SERVIDOR
 *
 * Dentro de una fila propia tampoco se ofrece todo (#344 punto 2, concilio del
 * 09-10-2026, I-14 e I-15): validar es un dictamen y no lo da quien registró
 * la capacidad ni quien la editó por última vez; quitar una validación ajena
 * tampoco es de la autora. Esa decisión la toma el API y la manda en cada fila
 * (`puedeValidar`, `puedeRetirarDictamen`), con su motivo ya redactado.
 *
 * La pantalla NO la vuelve a calcular —quién registró y quién editó son
 * personas, y no viajan— y tampoco pinta un botón apagado: donde el servidor
 * dice que no, no hay control que vaya a dar 403, y en su sitio se lee el
 * motivo. Un botón deshabilitado no recibe el foco, así que quien navega con
 * teclado no llegaba nunca a saber por qué no podía.
 *
 * Lo que la web sí sabe por su cuenta es el permiso por rol (`canManage`:
 * gestor institucional en una universidad). Los dos se combinan: sin rol no
 * hay columna de acciones; con rol, manda lo que diga cada fila.
 */

'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import Link from 'next/link';
import { ListaCortada } from './ListaCortada';
import { TOPE_DEL_LISTADO } from '@/services/listado';
import { Button, Checkbox, EmptyState, Input, Select, buttonLinkProps } from '@vt/ui';
import { CircleCheck, Info, TriangleAlert, Wrench } from 'lucide-react';
import { recogerAvisoAlVolver, type AvisoAlVolver } from '@/lib/aviso-de-capacidad';
import {
  searchCapabilities,
  listTaxonomy,
  setValidationStatus,
  setVisibility,
  type Capability,
  type TaxonomyNode,
} from '@/services/capabilities';
import {
  CAPABILITY_SHARED_SCOPE,
  CAPABILITY_VALIDATION_STATUSES,
  CAPABILITY_SUBJECT_TYPES,
  capabilityValidationLabel,
  capabilitySubjectLabel,
  capabilityVisibilityLabel,
} from '@/services/labels';
import { InsigniaDeValidacion } from './InsigniaDeValidacion';
import { ListFilters, CAMPO_EN_BANDA } from './ListFilters';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';
import { useAvisoConFoco } from './memberships/useAvisoConFoco';
import styles from './NeedsList.module.css';
import propios from './CapabilitiesSearch.module.css';

/** Lo que se puede hacer con una capacidad propia desde su fila. */
type Accion =
  | 'pedir-revision'
  | 'validar'
  | 'quitar-validacion'
  | 'retirar-rechazo'
  | 'compartir'
  | 'reservar';

/**
 * PEDIR REVISIÓN NO ES VALIDAR (I-15, condición 3 del concilio del 09-10-2026).
 *
 * El API dejaba pasar una capacidad de «declarada» a «en revisión» desde el
 * 09-10 y ninguna pantalla lo ofrecía: la interina no tenía control. Es un
 * acto abierto a cualquier persona que gestione capacidades en la
 * organización, también a quien registró la capacidad, porque no es un
 * dictamen: no sella nada.
 *
 * Justo por eso hay que decirlo. El botón está al lado de «Validar» y quien lo
 * pulsa sobre lo suyo podría creer que ya está: la nota dice qué hace, y cada
 * botón la lleva como descripción accesible.
 *
 * QUIÉN la validará NO lo enuncia esta nota con palabras propias. La regla
 * —ni quien la registró ni quien la editó por última vez, y qué pasa si no
 * queda nadie más— es del servidor, que la manda redactada en cada fila
 * (`motivoNoPuedeValidar`) y la va a seguir cambiando. Hasta el 13-10-2026
 * esta frase la repetía, y decía «tu universidad»: dos versiones de la misma
 * regla, y una de ellas fijada al tipo de organización de hoy. Lo que queda
 * vale para cualquier organización que el servidor deje gestionar, y remite a
 * la fila, que es donde está la respuesta de verdad.
 *
 * TAMPOCO PROMETE QUE ALGUIEN LA VAYA A VALIDAR (H-5 del CONTRA sobre
 * `21d76c7`). Decía «a la espera de que la valide una persona de tu
 * organización que pueda hacerlo» y «su fila dice quién tiene que hacerlo».
 * El servidor niega ese paso en dos casos: una capacidad sin autora no se
 * valida desde la aplicación (I-14), y en una universidad con una sola
 * gestora no queda nadie que pueda (P3b). Ahí la frase prometía a alguien que
 * no existe. Lo cierto siempre es que queda SIN VALIDAR; el porqué y el paso
 * siguiente, si lo hay, los dice el motivo de su fila.
 */
const QUE_ES_PEDIR_REVISION =
  'Pedir revisión no es validar: deja la capacidad «En revisión», y sigue sin validar. ' +
  'Si no puedes validarla tú, su fila dice por qué.';

/**
 * El control de validación de una fila propia: un botón, o el motivo por el
 * que no lo hay. Nunca los dos, y nunca un botón apagado.
 */
type ControlDeValidacion =
  | { accion: Accion; rotulo: string; motivo?: undefined }
  | { accion?: undefined; rotulo?: undefined; motivo: string };

/*
 * Sólo se llega aquí si el servidor dice que no y no da motivo, que el
 * contrato no prevé para una capacidad propia. No se inventa una causa: se
 * dice lo que se sabe y qué hacer.
 */
const SIN_MOTIVO =
  'El servidor indica que no puedes hacer este cambio y no dijo por qué. ' +
  'Vuelve a cargar la página; si sigue igual, avisa a quien administra la plataforma.';

/**
 * Qué control de validación le toca a una fila propia, según su estado y lo
 * que el servidor dijo de quien mira.
 *
 *   declarada · en_revision → «Validar», si `puedeValidar`
 *   validada                → «Quitar validación», si `puedeRetirarDictamen`
 *   rechazada               → «Retirar rechazo», si `puedeRetirarDictamen`
 *
 * EL BOTÓN SÓLO SALE CON UN `true` EXPLÍCITO. Tres respuestas, tres cosas:
 *
 *   true       → el botón
 *   false      → sin botón, y el motivo del servidor en su sitio
 *   undefined  → nada: ni botón ni motivo
 *
 * `undefined` es un API que no manda el campo, o sea uno que no sabe quién
 * puede dictaminar. La web no ofrece lo que no puede confirmar: hasta el
 * 13-10-2026 lo trataba como «se puede», y eso es justo el hueco —la autora
 * validando lo suyo— que el campo vino a cerrar. La web puede ir desplegada
 * por delante del API (concilio del 09-10-2026, P5); mientras dure ese
 * desfase, validar desde la pantalla no se ofrece.
 *
 * «Rechazar» no tiene botón, a propósito: el API lo admite, pero rechazar sin
 * decir por qué no le sirve a quien registró la capacidad, y el contrato no
 * lleva motivo del rechazo. Ofrecerlo es una decisión que no está tomada.
 */
function controlDeValidacion(c: Capability): ControlDeValidacion | null {
  if (c.validationStatus === 'validada' || c.validationStatus === 'rechazada') {
    if (c.puedeRetirarDictamen === true) {
      return c.validationStatus === 'validada'
        ? { accion: 'quitar-validacion', rotulo: 'Quitar validación' }
        : { accion: 'retirar-rechazo', rotulo: 'Retirar rechazo' };
    }
    if (c.puedeRetirarDictamen === false) {
      return { motivo: c.motivoNoPuedeRetirarDictamen?.trim() || SIN_MOTIVO };
    }
    return null;
  }
  if (c.validationStatus === 'declarada' || c.validationStatus === 'en_revision') {
    if (c.puedeValidar === true) return { accion: 'validar', rotulo: 'Validar' };
    if (c.puedeValidar === false) {
      return { motivo: c.motivoNoPuedeValidar?.trim() || SIN_MOTIVO };
    }
    return null;
  }
  // Un estado que esta pantalla no conoce: no se ofrece nada sobre él.
  return null;
}

/** La llamada de cada acción. La respuesta es la capacidad tal como quedó. */
function ejecutar(c: Capability, accion: Accion): Promise<Capability> {
  switch (accion) {
    case 'pedir-revision':
      return setValidationStatus(c.id, 'en_revision');
    case 'validar':
      return setValidationStatus(c.id, 'validada');
    case 'quitar-validacion':
    case 'retirar-rechazo':
      return setValidationStatus(c.id, 'declarada');
    case 'compartir':
      return setVisibility(c.id, 'ecosistema');
    case 'reservar':
      return setVisibility(c.id, 'institucional');
  }
}

/**
 * Lo que se anuncia cuando la acción salió bien. Lleva el título: después de
 * una acción el foco va al aviso, lejos de la fila, y «Capacidad validada.» a
 * secas no decía cuál. Las de visibilidad dicen además quién la ve ahora
 * (guardar no es publicar: compartir sí lo es, y se enuncia).
 */
function mensajeDeExito(accion: Accion, c: Capability): string {
  const t = `«${c.title}»`;
  switch (accion) {
    case 'pedir-revision': {
      const hecho = `Se pidió la revisión de ${t}. Todavía no está validada: queda «En revisión».`;
      // QUIÉN la validará lo dice el servidor, que es quien sabe si queda otra
      // persona gestora: con una sola, su motivo nombra el paso real —que la
      // plataforma incorpore a otra (P3b)— y repetir aquí «otra persona de tu
      // universidad» sería prometer a alguien que no existe.
      if (c.puedeValidar === false && c.motivoNoPuedeValidar?.trim()) {
        return `${hecho} ${c.motivoNoPuedeValidar.trim()}`;
      }
      // Sin motivo del servidor no se enuncia la regla con palabras propias:
      // sólo lo que esta fila permite a quien mira.
      if (c.puedeValidar === true) {
        return `${hecho} Puedes validarla tú desde su fila.`;
      }
      // Sin motivo no se promete que alguien vaya a validarla: se dice lo que
      // es cierto, que no lo está (H-5).
      return hecho;
    }
    case 'validar':
      return `${t} quedó validada.`;
    case 'quitar-validacion':
      return `Se quitó la validación de ${t}: volvió a «Declarada».`;
    case 'retirar-rechazo':
      return `Se retiró el rechazo de ${t}: volvió a «Declarada».`;
    case 'compartir':
      return `${t} quedó compartida con ${CAPABILITY_SHARED_SCOPE}: ahora la ven también otras instituciones.`;
    case 'reservar':
      return `${t} quedó reservada a tu institución: las demás dejan de verla.`;
  }
}

/**
 * QUÉ PASÓ cuando la acción falla: qué se intentó, sobre cuál, y —en las de
 * visibilidad— cómo quedó, que es lo que la persona necesita saber antes que
 * nada: «¿la están viendo o no?».
 *
 * El PORQUÉ no se escribe aquí. Lo trae el servidor, ya redactado para quien
 * lo lee (el motivo de un 403 es el mismo texto de `motivoNoPuede…`), y
 * reescribirlo dejaría dos versiones de la misma regla. Lo que nunca se pinta
 * es lo demás que viaja con el error: ni el código (`VT_AUTH_FORBIDDEN`), ni
 * el estado HTTP, ni el identificador de correlación.
 */
function queNoSePudo(accion: Accion, c: Capability): string {
  const t = `«${c.title}»`;
  switch (accion) {
    case 'pedir-revision':
      return `No se pudo pedir la revisión de ${t}.`;
    case 'validar':
      return `No se pudo validar ${t}.`;
    case 'quitar-validacion':
      return `No se pudo quitar la validación de ${t}.`;
    case 'retirar-rechazo':
      return `No se pudo retirar el rechazo de ${t}.`;
    case 'compartir':
      return `No se pudo compartir ${t} con ${CAPABILITY_SHARED_SCOPE}: sigue visible sólo para tu institución.`;
    case 'reservar':
      return `No se pudo reservar ${t} a tu institución: sigue compartida con ${CAPABILITY_SHARED_SCOPE}.`;
  }
}

/** Cuando el fallo no trae nada que decir: al menos, qué hacer. */
const SIN_DETALLE = 'Inténtalo de nuevo en un momento.';

/**
 * QUÉ HACER, además de lo que diga el servidor. Casi todos los rechazos de
 * esta pantalla tienen la misma causa de fondo: el listado se cargó antes de
 * que otra persona tocara la capacidad, y los botones que se ven ya no son
 * los que tocan. Releerlo lo arregla, y por eso el aviso trae el botón.
 */
const QUE_HACER_SI_CAMBIO =
  'Si otra persona la cambió mientras tenías el listado abierto, actualízalo para ver cómo quedó y qué puedes hacer ahora.';

interface FalloDeAccion {
  que: string;
  detalle: string;
}

/**
 * Lo que se anuncia de una acción, y SI YA SE SABE CÓMO ACABÓ (H-12 del
 * CONTRA sobre `21d76c7`). «Actualizando el listado…» se pintaba con el verde
 * de «hecho» nada más pulsar, antes de que la consulta volviera: decía éxito
 * de algo que podía fallar un segundo después. Mientras está en vuelo va en
 * neutro; el verde es sólo para lo que ya salió bien.
 */
interface AvisoDeAccion {
  texto: string;
  hecho: boolean;
}

/**
 * LO QUE SE LEE AL VOLVER DE EDITAR (#344 punto 2, criterio 2; concilio del
 * 09-10-2026, P1). La página de edición deja dicho qué pasó al guardar
 * (`lib/aviso-de-capacidad.ts`) y aquí se le pone texto: qué pasó y qué hacer.
 *
 * Si la edición anuló algo, es un aviso de advertencia —icono, borde y
 * título, no una línea gris—: la capacidad que la persona acaba de dejar
 * «Validada» aparece «Declarada» en la tabla, y sin esto nada lo explicaba.
 *
 * `sello_anulado` no dice si lo anulado era una validación o un rechazo (el
 * código es el mismo para los dos), así que el texto nombra las dos cosas en
 * vez de adivinar con el estado que tenía al abrir la página.
 *
 * Quién podrá validarla NO se enuncia aquí. Decía «tiene que validarla otra
 * persona», y el servidor lo niega para una capacidad sin autora y para una
 * universidad con una sola gestora (H-5 del CONTRA): era prometer un paso que
 * puede no existir. Lo cierto siempre es que queda sin validar; el resto lo
 * dice su fila, con las palabras del servidor.
 */
function textoAlVolver(aviso: AvisoAlVolver): { anulo: boolean; titulo: string; texto: string } {
  const t = `«${aviso.titulo}»`;
  switch (aviso.tipo) {
    case 'sello_anulado':
      return {
        anulo: true,
        titulo: `Se anuló la validación o el rechazo de ${t}`,
        texto:
          'Guardaste un cambio en su contenido, y lo que se había validado o rechazado era el texto anterior. ' +
          'La capacidad volvió a «Declarada» y queda sin validar. ' +
          'Su fila dice si puedes validarla o por qué no, y desde ahí se puede pedir revisión.',
      };
    case 'revision_anulada':
      return {
        anulo: true,
        titulo: `Se anuló la revisión pedida para ${t}`,
        texto:
          'Guardaste un cambio en su contenido, y la revisión se había pedido sobre el texto anterior. ' +
          'La capacidad volvió a «Declarada»: vuelve a pedir revisión desde su fila cuando el texto esté listo.',
      };
    case 'anulacion':
      return {
        anulo: true,
        titulo: `${t} volvió a «Declarada»`,
        texto:
          'Guardaste un cambio en su contenido, y eso anuló el estado de validación que tenía. ' +
          'Mira su fila para ver qué puedes hacer ahora.',
      };
    case 'estado_cambio':
      // El servidor no dijo si la edición anuló algo, y el estado ya no es el
      // que era. No se afirma qué pasó: se dice lo que se ve y dónde mirar.
      return {
        anulo: true,
        titulo: `Se guardaron los cambios de ${t}, y su estado de validación cambió`,
        texto:
          'El servidor no dijo qué pasó con la validación que tenía. ' +
          'Mira su fila para ver cómo quedó y qué puedes hacer ahora.',
      };
    case 'registrada':
      return {
        anulo: false,
        titulo: `Se registró ${t}`,
        // Guardar no es publicar: nace sin validar y sin compartir, y se dice.
        texto:
          'Queda «Declarada» y visible sólo para tu institución. ' +
          `Validarla y compartirla con ${CAPABILITY_SHARED_SCOPE} son pasos aparte, desde su fila.`,
      };
    case 'guardada':
      return {
        anulo: false,
        titulo: `Se guardaron los cambios de ${t}`,
        // Guardar no es publicar: se dice quién la ve, que no cambió.
        texto: aviso.compartida
          ? `Sigue compartida con ${CAPABILITY_SHARED_SCOPE}: las demás instituciones ya ven el cambio.`
          : 'Sigue visible sólo para tu institución.',
      };
  }
}

/**
 * EL NOMBRE ACCESIBLE DE UN CONTROL DE FILA: su rótulo, y de qué capacidad.
 *
 * Con veinte capacidades en pantalla había veinte enlaces «Editar» y veinte
 * botones «Compartir con la región». Quien navega con la lista de enlaces o de
 * botones del lector de pantalla —que los saca de la tabla y los enumera
 * sueltos— no podía saber cuál era cuál; y con control por voz, «pulsar
 * Editar» era ambiguo.
 *
 * El rótulo visible va PRIMERO y entero, y el título detrás: así el nombre
 * accesible contiene lo que se ve (WCAG 2.5.3, «Label in Name») y quien dicta
 * lo que lee en el botón acierta. El texto visible no cambia.
 */
const nombreDeControl = (rotulo: string, c: Capability) => `${rotulo} «${c.title}»`;

/** Cómo se nombra el sujeto de una capacidad, con el recorte de RF-006 dentro. */
function sujeto(c: Capability): string {
  if (c.subjectType === 'persona') {
    // Fuera de la organización propia el nombre no viaja. Se dice de quién es
    // la capacidad por su institución, que es lo que la búsqueda necesita.
    return c.personName
      ? `Persona · ${c.personName}`
      : `Persona de ${c.organizationName ?? 'otra institución'}`;
  }
  if (c.subjectType === 'unidad') {
    return `Unidad · ${c.subjectUnit ?? 'sin nombre'}`;
  }
  return capabilitySubjectLabel(c.subjectType);
}

export interface CapabilitiesSearchProps {
  canManage?: boolean;
  /**
   * La membresía del contexto activo. Sólo sirve para recoger el aviso que
   * dejó la página de edición o la de alta: es de quien lo dejó, y con otra
   * membresía —o sin saber cuál— no se pinta (`lib/aviso-de-capacidad.ts`).
   * No es una autoridad: lo que se ve y se puede hacer lo decide el servidor.
   */
  membershipId?: string;
}

export function CapabilitiesSearch({
  canManage = false,
  membershipId,
}: CapabilitiesSearchProps = {}) {

  const [rows, setRows] = useState<Capability[]>([]);
  /** Cuantas hay en total. `null` es «no lo se», y no es cero. */
  const [totalCapacidades, setTotalCapacidades] = useState<number | null>(null);
  // `null` = no se pudieron leer las categorías (#310): el filtro no está
  // disponible y se dice, en vez de desaparecer como si no hubiera categorías.
  const [taxonomia, setTaxonomia] = useState<TaxonomyNode[] | null>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** Sube con «Reintentar»: vuelve a lanzar la misma búsqueda. */
  const [intento, setIntento] = useState(0);

  const [q, setQ] = useState('');
  const [taxonomyId, setTaxonomyId] = useState('');
  const [validationStatus, setValidationStatusFiltro] = useState('');
  const [subjectType, setSubjectType] = useState('');
  const [onlyMine, setOnlyMine] = useState(false);

  /**
   * Qué fila espera respuesta, y de qué botón. La fila, para no dejar pulsar
   * dos veces; el botón, para que sea ÉSE el que diga que sigue en curso sin
   * soltar el foco (`loading`, no `disabled`: #338).
   */
  const [ocupada, setOcupada] = useState<{ id: string; accion: Accion } | null>(null);
  const [errorAccion, setErrorAccion] = useState<FalloDeAccion | null>(null);
  const [avisoAccion, setAvisoAccion] = useState<AvisoDeAccion | null>(null);
  /*
   * Después de una acción el foco va al aviso (#255). El botón pulsado puede
   * haber desaparecido —tras «Validar» la fila ofrece «Quitar validación», que
   * es otro control, o ninguno— y el foco caería a `<body>`: el siguiente Tab
   * empezaría desde el principio de la página.
   */
  const { avisoRef, enfocarAviso } = useAvisoConFoco<HTMLDivElement>();
  /** La nota de «pedir revisión», que cada botón lleva como descripción. */
  const idNotaRevision = useId();
  /** La consulta en vuelo la pidió «Actualizar el listado», no un filtro. */
  const refrescoPedido = useRef(false);

  /** Lo que dejó dicho la página de edición al guardar, si se viene de ella. */
  const [avisoAlVolver, setAvisoAlVolver] = useState<AvisoAlVolver | null>(null);
  useEffect(() => {
    // De un solo uso: recogerlo lo borra, así que una recarga no lo repite.
    // Sólo se escribe el estado si HAY aviso: en desarrollo React ejecuta el
    // efecto dos veces, y la segunda —que ya no encuentra nada— no debe
    // borrar lo que puso la primera.
    // Con qué membresía se llega: un aviso dejado desde otro contexto no es
    // para esta pantalla, y se descarta.
    const aviso = recogerAvisoAlVolver(membershipId);
    if (!aviso) return;
    setAvisoAlVolver(aviso);
    // Se llega desde otra página: el foco va al aviso, que es lo primero que
    // hay que leer y lo que un lector de pantalla no anunciaría por sí solo.
    enfocarAviso();
  }, [enfocarAviso, membershipId]);

  /**
   * Se sustituye la fila con lo que devuelve el API, no con lo que se pidió: la
   * respuesta trae el estado real —el sello de validación, y qué puede hacer
   * ahora quien mira— y pintar lo pedido haría que un cambio a medias se viera
   * completo.
   */
  const aplicar = async (c: Capability, accion: Accion) => {
    // Un segundo clic mientras la fila espera no lanza otra petición.
    if (ocupada) return;
    setOcupada({ id: c.id, accion });
    setErrorAccion(null);
    setAvisoAccion(null);
    // El aviso de la edición deja paso al resultado de lo que se haga ahora:
    // «puedes pedir revisión desde su fila» no puede seguir ahí tras pedirla.
    setAvisoAlVolver(null);
    try {
      const actualizada = await ejecutar(c, accion);
      setRows((previas) => previas.map((fila) => (fila.id === c.id ? actualizada : fila)));
      setAvisoAccion({ texto: mensajeDeExito(accion, actualizada), hecho: true });
    } catch (err) {
      // Del error sólo se usa `message`. `code`, `status` y `details` viajan
      // en el mismo objeto y no son para la persona.
      setErrorAccion({ que: queNoSePudo(accion, c), detalle: detalleDelFallo(err) ?? SIN_DETALLE });
    } finally {
      setOcupada(null);
      enfocarAviso();
    }
  };

  /**
   * Vuelve a pedir el listado: las filas y lo que cada una permite.
   *
   * El botón que lo pide vive dentro del aviso de error, que se quita al
   * pulsarlo: sin llevar el foco a otro sitio caería a `<body>`. Va al mismo
   * contenedor, que pasa a decir que se está actualizando y, cuando la
   * consulta vuelve, que ya está (o deja paso al fallo de carga, que se
   * anuncia solo).
   */
  const actualizarListado = () => {
    refrescoPedido.current = true;
    setErrorAccion(null);
    setAvisoAlVolver(null);
    setAvisoAccion({ texto: 'Actualizando el listado…', hecho: false });
    setIntento((n) => n + 1);
    enfocarAviso();
  };

  const cargarTaxonomia = useCallback(() => {
    // Puede estar vacía —nace así— y puede fallar sin que la búsqueda deje de
    // servir: es un filtro, no el contenido.
    void listTaxonomy()
      .then(setTaxonomia)
      .catch(() => setTaxonomia(null));
  }, []);

  useEffect(() => {
    cargarTaxonomia();
  }, [cargarTaxonomia]);

  useEffect(() => {
    let vigente = true;
    (async () => {
      try {
        setLoading(true);
        const filas = await searchCapabilities({
          q,
          taxonomyId,
          validationStatus,
          subjectType,
          onlyMine,
        });
        // Una respuesta que llega tarde no pisa a una más nueva: entre dos
        // teclas se disparan dos consultas y no siempre vuelven en orden.
        if (!vigente) return;
        setRows(filas.capacidades);
        setTotalCapacidades(filas.total);
        setError(null);
        if (refrescoPedido.current) {
          refrescoPedido.current = false;
          setAvisoAccion({ texto: 'Listado actualizado: cada capacidad aparece como está ahora.', hecho: true });
        }
      } catch (err) {
        if (!vigente) return;
        if (refrescoPedido.current) {
          // No se actualizó: el aviso de «actualizando» no puede quedarse, y lo
          // que pasó lo dice el fallo de carga de abajo.
          refrescoPedido.current = false;
          setAvisoAccion(null);
        }
        setError(
          err instanceof Error
            ? err.message
            : 'No se pudieron buscar capacidades. Revisa tu conexión e intenta de nuevo.',
        );
        setRows([]);
      } finally {
        if (vigente) setLoading(false);
      }
    })();
    return () => {
      vigente = false;
    };
  }, [q, taxonomyId, validationStatus, subjectType, onlyMine, intento]);

  const filtrando =
    q !== '' || taxonomyId !== '' || validationStatus !== '' || subjectType !== '' || onlyMine;

  let cuerpo: React.ReactNode;

  if (loading) {
    cuerpo = <Cargando>Buscando capacidades…</Cargando>;
  } else if (error) {
    cuerpo = (
      <FalloDeCarga
        que="No se pudieron buscar las capacidades."
        detalle={error}
        onReintentar={() => setIntento((n) => n + 1)}
      />
    );
  } else if (rows.length === 0) {
    /*
     * El `EmptyState` del sistema, y SIN botón: «Registrar una capacidad» ya
     * está en la cabecera de la pantalla. Repetirlo aquí deja dos acciones
     * primarias para lo mismo, que es el defecto que el dueño señaló en
     * Proyectos.
     */
    cuerpo = filtrando ? (
      <EmptyState
        headingLevel={2}
        icon={<Wrench aria-hidden="true" focusable="false" />}
        title="Ninguna capacidad coincide con esa búsqueda"
        description={`Aquí se ven las de tu organización y las que otras han compartido con ${CAPABILITY_SHARED_SCOPE}. Prueba a quitar algún filtro.`}
      />
    ) : (
      <EmptyState
        headingLevel={2}
        icon={<Wrench aria-hidden="true" focusable="false" />}
        title="Todavía no hay capacidades registradas"
        description={
          canManage
            ? `Registra lo que tu institución sabe hacer con «Registrar una capacidad», arriba. Nace visible sólo para tu institución; compartirla con ${CAPABILITY_SHARED_SCOPE} es un paso aparte.`
            : `Las instituciones todavía no han registrado ni compartido capacidades con ${CAPABILITY_SHARED_SCOPE}.`
        }
      />
    );
  } else {
    // La nota sólo está mientras haya un botón que la necesite: una capacidad
    // propia y «declarada», vista por quien gestiona.
    const hayRevisionQuePedir =
      canManage &&
      rows.some(
        (c) =>
          c.ownedByMe && c.validationStatus === 'declarada' && typeof c.puedeValidar === 'boolean',
      );
    cuerpo = (
      <>
      <ListaCortada mostradas={rows.length} total={totalCapacidades} tope={TOPE_DEL_LISTADO} />
      {hayRevisionQuePedir && (
        <p id={idNotaRevision} className={propios.nota}>
          <Info className={propios.notaIcono} aria-hidden="true" focusable="false" />
          <span>{QUE_ES_PEDIR_REVISION}</span>
        </p>
      )}
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Capacidad</th>
            <th scope="col">De quién</th>
            <th scope="col">Institución</th>
            <th scope="col">Validación</th>
            {canManage && <th scope="col">Acciones</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => {
            /*
             * «Editar» y «Pedir revisión» sólo se ofrecen si el API que responde
             * los conoce. El API que trae `PATCH /capabilities/:id` y el control
             * de dos personas es el mismo que manda `puedeValidar` en cada fila;
             * uno anterior no manda el campo: el guardado fallaría siempre, y
             * una revisión pedida ahí no la podría validar nadie desde la
             * pantalla. Lo que se puede hacer llega del servidor (concilio del
             * 09-10-2026, P5): la web puede desplegarse antes que el API sin
             * ofrecer una acción rota.
             */
            const apiSabeEditar = typeof c.puedeValidar === 'boolean';
            const validacion = controlDeValidacion(c);
            const visibilidad: Accion = c.visibility === 'ecosistema' ? 'reservar' : 'compartir';
            const rotuloDeVisibilidad =
              visibilidad === 'reservar'
                ? 'Reservar a mi institución'
                : `Compartir con ${CAPABILITY_SHARED_SCOPE}`;
            /** Este botón es el que se pulsó y su respuesta no ha vuelto. */
            const enCurso = (accion: Accion) =>
              ocupada?.id === c.id && ocupada.accion === accion;
            return (
              <tr key={c.id} data-testid={`cap-${c.id}`}>
                <td data-label="Capacidad">
                  {/* Es el nombre de la fila, no un enlace: no lleva a ningún
                      sitio (la ficha de una capacidad no existe; lo que se
                      puede hacer con ella son los controles de su fila). */}
                  <span className={propios.tituloDeFila}>{c.title}</span>
                  {c.taxonomyLabel && (
                    <span className={propios.datoDeFila}> · {c.taxonomyLabel}</span>
                  )}
                </td>
                <td data-label="De quién">{sujeto(c)}</td>
                <td data-label="Institución">
                  {c.organizationName}
                  {/* Se marca la ajena, y la propia lleva su nombre igual: en una
                      lista mezclada la ausencia de etiqueta no comunica nada. */}
                  {!c.ownedByMe && (
                    <span className={propios.datoDeFila}> · De otra institución</span>
                  )}
                </td>
                <td data-label="Validación">
                  <InsigniaDeValidacion estado={c.validationStatus} />
                  {c.ownedByMe && (
                    <span className={propios.datoDeFila} data-quien-la-ve="">
                      {' '}
                      · {capabilityVisibilityLabel(c.visibility)}
                    </span>
                  )}
                </td>
                {canManage && (
                  <td data-label="Acciones">
                    {/* Nada sobre lo ajeno, ni siquiera deshabilitado: no es que
                        falte permiso hoy, es que esa fila no es de esta casa. */}
                    {c.ownedByMe && (
                      <div className={propios.acciones}>
                        {apiSabeEditar && (
                          /* Navega: es un enlace, con el aspecto y el área de
                             toque de los botones de al lado (44 px en móvil). */
                          <Link
                            href={`/capabilities/${c.id}/editar`}
                            aria-label={nombreDeControl('Editar', c)}
                            {...buttonLinkProps({ variant: 'tertiary', size: 'compact' })}
                          >
                            Editar
                          </Link>
                        )}
                        {/* Abierto a cualquier persona gestora, también a
                            quien la registró: no es un dictamen (I-15). */}
                        {apiSabeEditar && c.validationStatus === 'declarada' && (
                          <Button
                            variant="secondary"
                            size="compact"
                            loading={enCurso('pedir-revision')}
                            disabled={ocupada !== null}
                            aria-label={nombreDeControl('Pedir revisión', c)}
                            aria-describedby={idNotaRevision}
                            onClick={() => aplicar(c, 'pedir-revision')}
                          >
                            Pedir revisión
                          </Button>
                        )}
                        {validacion?.accion && (
                          <Button
                            variant="secondary"
                            size="compact"
                            loading={enCurso(validacion.accion)}
                            disabled={ocupada !== null}
                            aria-label={nombreDeControl(validacion.rotulo, c)}
                            onClick={() => aplicar(c, validacion.accion)}
                          >
                            {validacion.rotulo}
                          </Button>
                        )}
                        <Button
                          variant="tertiary"
                          size="compact"
                          loading={enCurso(visibilidad)}
                          disabled={ocupada !== null}
                          aria-label={nombreDeControl(rotuloDeVisibilidad, c)}
                          onClick={() => aplicar(c, visibilidad)}
                        >
                          {rotuloDeVisibilidad}
                        </Button>
                        {/* Donde el servidor dice que no, no hay botón: se lee
                            por qué, con sus palabras. */}
                        {validacion?.motivo && (
                          <p className={propios.motivo} data-motivo="validacion">
                            {validacion.motivo}
                          </p>
                        )}
                      </div>
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      </>
    );
  }

  const alVolver = avisoAlVolver ? textoAlVolver(avisoAlVolver) : null;

  return (
    <div className={styles.list}>
      <ListFilters etiqueta="Filtros de capacidades">
        <Input
          id="cap-q"
          label="Buscar"
          type="search"
          size="compact"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Select
          id="cap-sujeto"
          label="De quién"
          size="compact"
          value={subjectType}
          onChange={(e) => setSubjectType(e.target.value)}
          options={[
            { value: '', label: 'Cualquiera' },
            ...CAPABILITY_SUBJECT_TYPES.map((t) => ({
              value: t,
              label: capabilitySubjectLabel(t),
            })),
          ]}
        />
        <Select
          id="cap-validacion"
          label="Validación"
          size="compact"
          value={validationStatus}
          onChange={(e) => setValidationStatusFiltro(e.target.value)}
          options={[
            { value: '', label: 'Cualquiera' },
            ...CAPABILITY_VALIDATION_STATUSES.map((s) => ({
              value: s,
              label: capabilityValidationLabel(s),
            })),
          ]}
        />
        {taxonomia !== null && taxonomia.length > 0 && (
          <Select
            id="cap-taxonomia"
            label="Categoría"
            size="compact"
            value={taxonomyId}
            onChange={(e) => setTaxonomyId(e.target.value)}
            options={[
              { value: '', label: 'Cualquiera' },
              ...taxonomia.map((t) => ({ value: t.id, label: t.label })),
            ]}
          />
        )}
        {/* El checkbox no lleva etiqueta encima, así que su borde inferior no
            cae donde el de los campos: se sienta en la banda del control para
            quedar en la misma línea que los desplegables. */}
        <div className={CAMPO_EN_BANDA}>
          <Checkbox
            id="cap-solo-mias"
            label="Sólo las de mi organización"
            checked={onlyMine}
            onChange={(e) => setOnlyMine(e.target.checked)}
          />
        </div>
      </ListFilters>
      {taxonomia === null && (
        <FalloDeCarga
          tono="nota"
          que="No se pudieron cargar las categorías, así que el filtro por categoría no está disponible ahora."
          onReintentar={cargarTaxonomia}
        />
      )}
      {/*
        * Un solo sitio para el resultado de una acción, y enfocable por
        * programa (`tabIndex={-1}`: recibe el foco, no entra en el orden de
        * tabulación). No es una fila con `tabindex` para hacerla clicable: es
        * el patrón de gestión de foco de #255.
        */}
      <div ref={avisoRef} tabIndex={-1} className={propios.avisos}>
        {alVolver && (
          <div
            className={alVolver.anulo ? propios.alVolverAnulo : propios.alVolverGuardo}
            role="status"
            data-aviso-al-volver={avisoAlVolver?.tipo}
          >
            {/* El icono acompaña al color; lo que dice qué pasó es el título. */}
            {alVolver.anulo ? (
              <TriangleAlert className={propios.alVolverIcono} aria-hidden="true" focusable="false" />
            ) : (
              <CircleCheck className={propios.alVolverIcono} aria-hidden="true" focusable="false" />
            )}
            <div className={propios.alVolverCuerpo}>
              <p className={propios.alVolverTitulo}>{alVolver.titulo}</p>
              <p className={propios.alVolverTexto}>{alVolver.texto}</p>
            </div>
          </div>
        )}
        {errorAccion && (
          <div className={propios.fallo} role="alert">
            <p className={propios.falloQue}>{errorAccion.que}</p>
            <p className={propios.falloDetalle}>{errorAccion.detalle}</p>
            <p className={propios.falloDetalle}>{QUE_HACER_SI_CAMBIO}</p>
            <Button variant="secondary" size="compact" onClick={actualizarListado}>
              Actualizar el listado
            </Button>
          </div>
        )}
        {avisoAccion && (
          <p
            className={avisoAccion.hecho ? propios.hecho : propios.enCurso}
            role="status"
            data-aviso-de-accion={avisoAccion.hecho ? 'hecho' : 'en-curso'}
          >
            {avisoAccion.texto}
          </p>
        )}
      </div>
      {cuerpo}
    </div>
  );
}
