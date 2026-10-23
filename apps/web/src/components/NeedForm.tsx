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
import { Button, Input, Textarea } from '@vt/ui';
import { SelectorRegionComuna } from './SelectorRegionComuna';
import { FalloDeCarga } from './FalloDeCarga';
import { FORMATOS_ADMITIDOS, TIPOS_DE_ARCHIVO, pesoLegible, revisarAdjunto } from '@/lib/adjuntos';
import {
  PREGUNTAS_DEL_DIAGNOSTICO,
  type RespuestasDelDiagnostico,
} from '@/components/diagnostico-pyme/preguntas';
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
  /**
   * Respuestas del cuestionario de empresa (#006), por clave de pregunta. No se
   * persisten aparte: al guardar se funden en la descripción. El bloque se
   * ofrece sólo mientras la descripción está vacía (Q3).
   */
  respuestasDelDiagnostico?: RespuestasDelDiagnostico;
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
  /**
   * Tipo de la organización del contexto, como lo manda el servidor (#333).
   * Sólo se usa para ofrecer el cuestionario de empresa a una `empresa` (#006);
   * ausente u otro tipo = no se ofrece.
   */
  organizationKind?: string | null;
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

/** Lo que dice el campo que el servidor rechazó; el detalle va en el aviso de arriba (#219). */
const AVISO_DEL_CAMPO = 'Este campo no se guardó. Revisa el aviso de arriba.';


export function NeedForm({
  valores,
  onCambio,
  onGuardar,
  orgName,
  organizationKind = null,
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
  /**
   * Por qué el último archivo elegido NO se adjuntó, dicho al elegirlo. Antes un
   * Word entraba a la lista de pendientes y el rechazo llegaba después de
   * guardar, sin nombre ni motivo.
   */
  const [archivoRechazado, setArchivoRechazado] = useState<string | null>(null);
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);

  function alEnviar(e: FormEvent) {
    e.preventDefault();
    // Un guardado a la vez: el envío puede llegar sin pasar por el botón (#338).
    if (!soloLectura && !guardando) onGuardar();
  }

  const original = textoOriginal ?? '';
  const mostrarOriginal = original.trim() !== '' && original.trim() !== valores.description.trim();

  /*
   * El cuestionario de empresa (#006): antes del párrafo, sólo mientras éste
   * está vacío (Q3) y sólo para `kind='empresa'`. Las respuestas se funden en
   * la descripción al guardar (la página compone con `comoDescripcion`), así
   * que aquí no se toca el párrafo: seguirá vacío hasta el guardado y el bloque
   * no desaparece a mitad de respuesta. Quien lee (soloLectura) jamás lo ve.
   */
  const mostrarDiagnostico =
    !soloLectura && organizationKind === 'empresa' && valores.description === '';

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

      {mostrarDiagnostico && (
        <div className={styles.campo} role="group" aria-labelledby="diag-titulo">
          <h3 id="diag-titulo" className={styles.subtitulo}>
            Antes de escribir el párrafo, respóndete esto
          </h3>
          <p className={styles.ayuda}>
            Con tus palabras, como se lo contarías a alguien de tu comuna. Lo que
            respondas forma tu borrador; puedes dejar en blanco lo que no aplique
            y corregirlo todo después.
          </p>
          {PREGUNTAS_DEL_DIAGNOSTICO.map((p) => (
            <Textarea
              key={p.id}
              id={`diag-${p.id}`}
              label={p.label}
              value={valores.respuestasDelDiagnostico?.[p.id] ?? ''}
              rows={2}
              onChange={(e) =>
                onCambio({
                  respuestasDelDiagnostico: {
                    ...(valores.respuestasDelDiagnostico ?? {}),
                    [p.id]: e.target.value,
                  },
                })
              }
            />
          ))}
        </div>
      )}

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
          value={valores.territory || 'No indicado'}
          readOnly
        />
      ) : (
        <SelectorRegionComuna
          id="need"
          value={{ territory: valores.territory, communeCut: valores.communeCut }}
          onCambio={onCambio}
          modo="edicion"
          campoRechazado={campoRechazado}
        />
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
