/**
 * El formulario de una necesidad — el MISMO al registrar y al editar (S-005).
 *
 * Hasta el 01-10-2026 eran dos formularios: al crear, Región y Comuna con
 * `Combobox` y «Descripción»; al editar, «Territorio» de texto libre,
 * «Descripción (estructura)», un campo «Organización» de sólo lectura y un
 * cuadro «Texto original» con el mismo contenido que la descripción. Quien
 * guardaba un borrador llegaba a una pantalla que parecía de otro producto.
 *
 * Úsalo cuando: se registra o se edita una necesidad.
 * No lo uses para: el desafío (tiene su propio stepper) ni para mostrar una
 * necesidad a quien no la edita sin pasar `soloLectura`.
 *
 * Lo que se GUARDA como territorio es el CÓDIGO de la comuna (CUT, #296): el
 * formulario lo entrega en `communeCut` y el servidor deriva el nombre oficial.
 * Al editar, la comuna se precarga por ese código, no buscando el nombre. Una
 * necesidad anterior al catálogo trae sólo texto: si ese texto es exactamente
 * una comuna se propone su código (y se dice), y si no, se conserva tal cual
 * hasta que la persona elija una comuna. Aquí no se adivina ninguna.
 */

'use client';

import { FormEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { Button, Combobox, Input, Textarea } from '@vt/ui';
import { getComunas, getComunasParaCombobox, getRegiones } from '@/services/territorio';
import { FalloDeCarga } from './FalloDeCarga';
import { FORMATOS_ADMITIDOS, TIPOS_DE_ARCHIVO, pesoLegible, revisarAdjunto } from '@/lib/adjuntos';
import styles from './NeedForm.module.css';

export interface ValoresDeNecesidad {
  title: string;
  description: string;
  /** Nombre de la comuna, o `null` si no se indicó. */
  territory: string | null;
  /**
   * Código de la comuna elegida (#296). `undefined` = no se sabe (territorio
   * antiguo en texto libre, aún sin casar con el catálogo): no se manda.
   */
  communeCut?: string | null;
}

export interface DocumentoDelFormulario {
  clave: string;
  nombre: string;
  bytes: number;
  onDescargar?: () => void;
  onQuitar?: () => void;
}

export interface NeedFormProps {
  valores: ValoresDeNecesidad;
  onCambio: (_parcial: Partial<ValoresDeNecesidad>) => void;
  onGuardar: () => void;
  /** Nombre de la organización dueña: se usa para decir quién puede verlo. */
  orgName: string;
  soloLectura?: boolean;
  guardando?: boolean;
  /** Si la necesidad ya se convirtió en desafío (#345). */
  convertida?: boolean;
  /** Campo que el servidor rechazó (`error.details[0].field`), si lo hubo (#219). */
  campoRechazado?: string | null;
  /** Texto con que se creó la necesidad. Sólo se ofrece si difiere de la descripción. */
  textoOriginal?: string | null;
  /**
   * `null` = no se pudieron leer (#310). No es lo mismo que `[]`: con una lista
   * vacía el formulario dice «No hay documentos adjuntos todavía», y eso sólo
   * se puede afirmar cuando la consulta respondió.
   */
  documentos: DocumentoDelFormulario[] | null;
  /** Vuelve a pedir los documentos. Sólo se usa cuando `documentos` es `null`. */
  onReintentarDocumentos?: () => void;
  /** Sin esto no se ofrece adjuntar. */
  onAdjuntar?: (_archivo: File) => void;
  adjuntando?: boolean;
  /** Nota bajo la lista de documentos (p. ej. cuándo se suben). */
  notaDeDocumentos?: string;
  /** Acción que va ANTES de «Guardar borrador» y pasa a ser la principal. */
  accionPrincipal?: ReactNode;
}

type Opcion = { value: string; label: string };

/** Lo que dice el campo que el servidor rechazó; el detalle va en el aviso de arriba (#219). */
const AVISO_DEL_CAMPO = 'Este campo no se guardó. Revisa el aviso de arriba.';

const igual = (a: string, b: string) =>
  a.trim().localeCompare(b.trim(), 'es', { sensitivity: 'base' }) === 0;

export function NeedForm({
  valores,
  onCambio,
  onGuardar,
  orgName,
  soloLectura = false,
  guardando = false,
  convertida = false,
  campoRechazado = null,
  textoOriginal = null,
  documentos,
  onReintentarDocumentos,
  onAdjuntar,
  adjuntando = false,
  notaDeDocumentos,
  accionPrincipal,
}: NeedFormProps) {
  const [regiones, setRegiones] = useState<Opcion[]>([]);
  const [comunas, setComunas] = useState<Opcion[]>([]);
  const [region, setRegion] = useState('');
  /** La comuna elegida: CUT para el combobox, nombre para lo que se guarda. */
  const [elegida, setElegida] = useState<{ cut: string; nombre: string } | null>(null);
  const [cargandoRegiones, setCargandoRegiones] = useState(true);
  const [cargandoComunas, setCargandoComunas] = useState(false);
  const [sinCatalogo, setSinCatalogo] = useState(false);
  /**
   * Las comunas de la región elegida no se pudieron leer. Antes el fallo
   * dejaba `[]` y el desplegable se apagaba sin decir nada: quien había elegido
   * región no sabía por qué no podía elegir comuna.
   */
  const [sinComunas, setSinComunas] = useState(false);
  /** El territorio guardado no es el nombre de una comuna (texto libre antiguo). */
  const [fueraDeCatalogo, setFueraDeCatalogo] = useState(false);
  /**
   * Por qué el último archivo elegido NO se adjuntó, dicho al elegirlo. Antes un
   * Word entraba a la lista de pendientes y el rechazo llegaba después de
   * guardar, sin nombre ni motivo.
   */
  const [archivoRechazado, setArchivoRechazado] = useState<string | null>(null);
  /**
   * El territorio guardado era texto sin código y resultó ser exactamente una
   * comuna: se propone su código y se DICE, porque guardar lo va a registrar.
   */
  const [conciliada, setConciliada] = useState(false);
  /**
   * No se pudo leer el catálogo para situar lo guardado. No es lo mismo que
   * «no coincide con ninguna comuna»: eso sólo se afirma si el catálogo respondió.
   */
  const [sinPrecarga, setSinPrecarga] = useState(false);
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);

  useEffect(() => {
    if (soloLectura) return;
    getRegiones()
      .then((data) => {
        if (!vivo.current) return;
        setRegiones(data.map((r) => ({ value: r.codigo, label: r.nombreCorto || r.nombre })));
      })
      .catch(() => {
        if (vivo.current) setSinCatalogo(true);
      })
      .finally(() => {
        if (vivo.current) setCargandoRegiones(false);
      });
  }, [soloLectura]);

  useEffect(() => {
    setSinComunas(false);
    if (!region) {
      setComunas([]);
      return;
    }
    let vigente = true;
    setCargandoComunas(true);
    getComunasParaCombobox(region)
      .then((data) => {
        if (vigente) setComunas(data.map((c) => ({ value: c.cut, label: c.nombre })));
      })
      .catch(() => {
        if (!vigente) return;
        setComunas([]);
        setSinComunas(true);
      })
      .finally(() => {
        if (vigente) setCargandoComunas(false);
      });
    return () => {
      vigente = false;
    };
  }, [region]);

  /*
   * Al editar, Región y Comuna se PRECARGAN desde lo guardado. Dos casos:
   *
   * 1. La necesidad TIENE código (`communeCut`, #296): se busca ESE código en el
   *    catálogo. No se busca el nombre: el código es el dato, y es lo único que
   *    sigue identificando a la comuna si dos se llamaran igual.
   *
   * 2. La necesidad sólo tiene texto (anterior al catálogo): se busca el nombre.
   *    Si es exactamente una comuna, se propone su código —`onCambio` lo sube
   *    para que «lo que se ve es lo que se guarda»— y se dice. Si no está, o
   *    está más de una vez, no se adivina: se dice cuál es el territorio
   *    guardado y se conserva mientras no se elija otra comuna.
   */
  const territorio = valores.territory ?? '';
  const cutGuardado = valores.communeCut || '';
  const cutElegido = elegida?.cut ?? '';
  const nombreElegido = elegida?.nombre ?? '';
  // `onCambio` suele ser una función nueva en cada render de la página: en una
  // referencia no vuelve a disparar la precarga.
  const subir = useRef(onCambio);
  useEffect(() => {
    subir.current = onCambio;
  });
  useEffect(() => {
    setSinPrecarga(false);
    if (soloLectura || (!territorio && !cutGuardado)) {
      setFueraDeCatalogo(false);
      return;
    }
    if (cutGuardado ? cutElegido === cutGuardado : nombreElegido && igual(nombreElegido, territorio)) {
      return;
    }
    let vigente = true;
    getComunas()
      .then((todas) => {
        if (!vigente) return;
        const candidatas = cutGuardado
          ? todas.filter((c) => c.cut === cutGuardado)
          : todas.filter((c) => igual(c.nombre, territorio));
        if (candidatas.length === 1) {
          setRegion(candidatas[0].region);
          setElegida({ cut: candidatas[0].cut, nombre: candidatas[0].nombre });
          setFueraDeCatalogo(false);
          if (!cutGuardado) {
            setConciliada(true);
            // Sólo el código: el texto no se toca aquí (el nombre oficial lo
            // pone el servidor al guardar), así que esto no cuenta como edición.
            subir.current({ communeCut: candidatas[0].cut });
          }
        } else {
          setFueraDeCatalogo(true);
        }
      })
      .catch(() => {
        if (vigente) setSinPrecarga(true);
      });
    return () => {
      vigente = false;
    };
  }, [territorio, cutGuardado, cutElegido, nombreElegido, soloLectura]);

  function alCambiarRegion(codigo: string) {
    if (codigo === region) return;
    setRegion(codigo);
    // Una comuna de la región anterior ya no vale: lo que se ve es lo que se guarda.
    if (elegida) {
      setElegida(null);
      setConciliada(false);
      onCambio({ territory: null, communeCut: null });
    }
  }

  function alCambiarComuna(cut: string) {
    const opcion = comunas.find((c) => c.value === cut);
    if (!opcion) return;
    setElegida({ cut, nombre: opcion.label });
    setFueraDeCatalogo(false);
    setConciliada(false);
    onCambio({ territory: opcion.label, communeCut: cut });
  }

  function quitarTerritorio() {
    setElegida(null);
    setRegion('');
    setFueraDeCatalogo(false);
    setConciliada(false);
    onCambio({ territory: null, communeCut: null });
  }

  function alEnviar(e: FormEvent) {
    e.preventDefault();
    // Un guardado a la vez: el envío puede llegar sin pasar por el botón (#338).
    if (!soloLectura && !guardando) onGuardar();
  }

  const original = textoOriginal ?? '';
  const mostrarOriginal = original.trim() !== '' && original.trim() !== valores.description.trim();

  return (
    <form className={styles.form} onSubmit={alEnviar} noValidate>
      <Input
        id="need-title"
        label="Título"
        value={valores.title}
        maxLength={300}
        readOnly={soloLectura}
        error={campoRechazado === 'title' ? AVISO_DEL_CAMPO : undefined}
        onChange={(e) => onCambio({ title: e.target.value })}
      />

      <div className={styles.campo}>
        <Textarea
          id="need-description"
          label="Descripción"
          value={valores.description}
          rows={7}
          readOnly={soloLectura}
          error={campoRechazado === 'description' ? AVISO_DEL_CAMPO : undefined}
          helpText={
            soloLectura
              ? undefined
              : 'Cuenta el problema con tus palabras: qué pasa, a quién afecta y desde cuándo. Puedes guardarlo incompleto y seguir después.'
          }
          onChange={(e) => onCambio({ description: e.target.value })}
        />
        {mostrarOriginal && (
          <details className={styles.original}>
            <summary className={styles.originalResumen}>Ver el texto original</summary>
            <p className={styles.originalNota}>
              Es lo que se escribió al registrar la necesidad. Se conserva tal cual:
              ni tú ni el asistente lo cambian al editar la descripción.
            </p>
            <p id="need-original" className={styles.originalTexto}>
              {original}
            </p>
          </details>
        )}
      </div>

      {soloLectura ? (
        <Input
          id="need-territory"
          label="Territorio"
          value={territorio || 'No indicado'}
          readOnly
        />
      ) : (
        <div className={styles.territorio}>
          <div className={styles.campo}>
            <Combobox
              id="need-region"
              label="Región (opcional)"
              placeholder="Selecciona una región"
              value={region}
              onValueChange={alCambiarRegion}
              options={regiones}
              disabled={cargandoRegiones || sinCatalogo}
              aria-describedby="need-region-ayuda"
            />
            <p id="need-region-ayuda" className={styles.ayuda}>
              {sinCatalogo
                ? 'No se pudo cargar el listado de regiones. Puedes guardar igual y elegir el territorio más tarde.'
                : 'Elige la región para poder elegir la comuna.'}
            </p>
          </div>
          <div className={styles.campo}>
            <Combobox
              id="need-commune"
              label="Comuna (opcional)"
              placeholder={region ? 'Selecciona una comuna' : 'Elige antes la región'}
              value={elegida?.cut ?? ''}
              onValueChange={alCambiarComuna}
              options={comunas}
              disabled={!region || cargandoComunas || comunas.length === 0}
              // El servidor rechaza la comuna como `communeCut` (código que no
              // está en el catálogo) o como `territory` (texto con marcas).
              error={
                campoRechazado === 'territory' || campoRechazado === 'communeCut'
                  ? AVISO_DEL_CAMPO
                  : undefined
              }
              aria-describedby="need-commune-ayuda"
            />
            <p id="need-commune-ayuda" className={styles.ayuda}>
              {sinComunas
                ? 'No se pudo cargar el listado de comunas de esa región. Puedes guardar igual y elegir la comuna más tarde, o volver a elegir la región para intentarlo de nuevo.'
                : sinPrecarga && territorio
                  ? `Territorio guardado: «${territorio}». No se pudo cargar el listado de comunas para mostrarlo aquí; se conserva tal cual si guardas.`
                  : fueraDeCatalogo && territorio
                    ? `Territorio guardado: «${territorio}». No coincide con una comuna del listado; se conserva hasta que elijas otra.`
                    : conciliada && territorio
                      ? `«${territorio}» estaba escrito como texto libre y coincide con una comuna del listado: se guarda con su código oficial.`
                      : 'La comuna se guarda con su código oficial: así la necesidad aparece en el territorio correcto.'}
            </p>
          </div>
          {territorio && (
            <div className={styles.quitar}>
              <Button type="button" variant="tertiary" size="compact" onClick={quitarTerritorio}>
                Quitar el territorio
              </Button>
            </div>
          )}
        </div>
      )}

      <div className={styles.documentos} role="group" aria-labelledby="need-docs-titulo">
        <h3 id="need-docs-titulo" className={styles.subtitulo}>
          Documentos adjuntos
        </h3>
        <p className={styles.ayuda}>
          {convertida ? (
            <>
              Al estar convertida, si {orgName} es una empresa, las universidades pueden leer
              estos documentos (sólo lectura).
            </>
          ) : (
            <>
              Sólo {orgName} los ve; adjuntar no publica. El asistente los lee junto con
              el texto cuando le pides revisar. Se adjuntan {FORMATOS_ADMITIDOS}, de hasta
              10 MB cada uno. Un Word o un Excel se exporta antes a PDF.
            </>
          )}
        </p>
        {documentos === null ? (
          <FalloDeCarga
            tono="nota"
            que="No se pudieron cargar los documentos adjuntos."
            onReintentar={onReintentarDocumentos}
          />
        ) : documentos.length === 0 ? (
          <p className={styles.vacio}>No hay documentos adjuntos todavía.</p>
        ) : (
          <ul className={styles.lista}>
            {documentos.map((doc) => (
              <li key={doc.clave} className={styles.documento}>
                <span className={styles.documentoNombre}>{doc.nombre}</span>
                <span className={styles.documentoPeso}>{pesoLegible(doc.bytes)}</span>
                {doc.onDescargar && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="compact"
                    aria-label={`Descargar ${doc.nombre}`}
                    onClick={doc.onDescargar}
                  >
                    Descargar
                  </Button>
                )}
                {doc.onQuitar && (
                  <Button
                    type="button"
                    variant="tertiary"
                    size="compact"
                    aria-label={`Quitar ${doc.nombre}`}
                    onClick={doc.onQuitar}
                  >
                    Quitar
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {notaDeDocumentos && <p className={styles.ayuda}>{notaDeDocumentos}</p>}
        {archivoRechazado && (
          <p className={styles.rechazo} role="alert">
            {archivoRechazado}
          </p>
        )}
        {!soloLectura && onAdjuntar && (
          /*
           * El `<input type="file">` nativo se veía tal cual: «Choose File / No
           * file chosen», dibujado por el navegador Y EN SU IDIOMA, dentro de
           * un formulario en español (#311). No se puede sustituir —abrir el
           * diálogo de archivos exige uno de verdad— así que el input queda en
           * el árbol y recibe el foco, pero recortado fuera de la vista (nunca
           * `display:none`, que lo sacaría del teclado), y lo que se ve es su
           * `<label>` con aspecto de botón secundario. El anillo de foco se
           * traslada al rótulo con `:focus-within`.
           */
          <label
            htmlFor="need-doc"
            className={styles.archivo}
            data-ocupado={adjuntando ? '' : undefined}
          >
            {adjuntando ? 'Subiendo…' : 'Adjuntar archivo'}
            <input
              id="need-doc"
              type="file"
              accept={TIPOS_DE_ARCHIVO}
              disabled={adjuntando}
              onChange={(e) => {
                const archivo = e.target.files?.[0];
                e.target.value = '';
                if (!archivo) return;
                const motivo = revisarAdjunto(archivo);
                setArchivoRechazado(motivo);
                if (!motivo) onAdjuntar(archivo);
              }}
            />
          </label>
        )}
      </div>

      {!soloLectura && (
        <div className={styles.pie}>
          <p className={styles.privacidad}>
            Se guarda como borrador privado: sólo {orgName} lo ve.{' '}
            <strong>Guardar no publica.</strong>
          </p>
          <div className={styles.acciones}>
            {accionPrincipal}
            <Button
              type="submit"
              variant={accionPrincipal ? 'secondary' : 'primary'}
              loading={guardando}
            >
              Guardar borrador
            </Button>
          </div>
        </div>
      )}
    </form>
  );
}
