/**
 * RF-009 «Gestionar checklist y documentos» — la checklist de UNA postulación.
 *
 * ─── Por qué existe ─────────────────────────────────────────────────────────
 *
 * El API estaba entero y probado —`POST/GET /funding/applications/:id/items`,
 * `PATCH .../items/:itemId`— y no lo llamaba ninguna pantalla. Un requisito que
 * sólo se puede ejercer con curl no está entregado: quien prepara la
 * postulación no tenía dónde ver qué le faltaba.
 *
 * Esto es lo que convierte la postulación de RF-008 en un espacio de trabajo:
 * se ve qué falta y se va marcando.
 *
 * ─── Las dos decisiones que no son evidentes ────────────────────────────────
 *
 * 1. EL RECUENTO CUENTA OBLIGATORIOS, no ítems. Tres opcionales sin marcar
 *    taparían el único obligatorio que falta, que es el que impide presentar.
 *
 * 2. UNA CHECKLIST VACÍA NO DICE «TODO LISTO». Cero pendientes de cero
 *    obligatorios es aritméticamente cierto y operativamente una mentira: nadie
 *    ha escrito todavía qué hace falta, y un visto bueno ahí se leería como que
 *    la postulación está lista para presentar. Lo mismo con una lista de sólo
 *    opcionales: no hay nada que dar por comprobado.
 *
 * 3. ADJUNTAR NO ES CUMPLIR. Un ítem con documento y sin marcar sigue contando
 *    como pendiente, y la casilla no se marca sola al subir el archivo. El
 *    archivo puede ser el borrador, o el del año pasado; quien da el requisito
 *    por reunido es la persona que lo miró. Si el recuento se fiara del archivo,
 *    la checklist diría «listo» con el borrador subido.
 *
 * ─── La mitad de DOCUMENTOS, que ya está ────────────────────────────────────
 *
 * El requisito se llama «checklist y documentos».
 * `funding_application_item.file_id uuid REFERENCES file_asset(id)` existía
 * desde 0018 y no lo escribía ni lo leía nadie; hasta que esta pantalla lo dijo
 * en voz alta, la mitad de documentos era una columna vacía. Desde 0033 —que
 * amplió el CHECK de `file_asset`— cada ítem adjunta y descarga el papel que
 * pide, y se ve cuál lo tiene.
 *
 * Un ítem tiene UN documento, el vigente: `file_id` es una columna, no una tabla
 * puente. Volver a adjuntar lo sustituye y NO borra el anterior —`file_asset` es
 * append-only—; lo que se pierde es el camino de vuelta desde aquí, no los
 * bytes. Por eso el control se rotula «Sustituir» y no «Cambiar».
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, Checkbox, Input, RequiredLegend } from '@vt/ui';
import { MIN_ETIQUETA_ITEM_POSTULACION } from '@vt/contracts';
import {
  listApplicationItems,
  addApplicationItem,
  setApplicationItemDone,
  attachItemDocument,
  downloadItemDocument,
  type FundingChecklistItem,
} from '@/services/funding';
import styles from './NeedsList.module.css';
import propio from './ChallengeMatching.module.css';
import mio from './ProjectFunding.module.css';
import doc from './FundingChecklist.module.css';
import { Cargando } from './Cargando';
import { FalloDeCarga, detalleDelFallo } from './FalloDeCarga';

/**
 * El CHECK de 0018 exige `length(btrim(label)) >= 3`, y el API lo mide antes con
 * la misma constante. Hasta #277 aquí había un `3` propio; ahora sale del
 * contrato compartido. El control sigue siendo del servidor y de la base: el
 * botón deshabilitado no sustituye a nada, sólo evita un viaje que volvería 400.
 */
const MIN_ETIQUETA = MIN_ETIQUETA_ITEM_POSTULACION;

/**
 * Lo que el API admite (`MIMES_ADMITIDOS` en funding-document.service.ts). Va en
 * el `accept` para que el diálogo del sistema filtre ANTES, no para sustituir el
 * control: `accept` es una sugerencia que cualquiera esquiva eligiendo «todos
 * los archivos», y quien decide sigue siendo el servidor con su 400.
 */
const TIPOS_ADMITIDOS = 'application/pdf,text/plain,text/markdown,image/png,image/jpeg';

/**
 * El tamaño en unidades que se leen de un vistazo. «2048 bytes» obliga a dividir
 * mentalmente para saber si el archivo que se subió es el bueno o uno truncado.
 */
function tamano(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function resumir(items: FundingChecklistItem[]): string {
  const obligatorios = items.filter((i) => i.required);
  if (obligatorios.length === 0) {
    // Ni «listo» ni «completa»: sin obligatorios no hay nada que dar por bueno.
    return 'Ningún ítem está marcado como obligatorio para presentar.';
  }
  const pendientes = obligatorios.filter((i) => !i.done).length;
  if (pendientes === 0) {
    return obligatorios.length === 1
      ? 'El obligatorio está listo.'
      : `Los ${obligatorios.length} obligatorios están listos.`;
  }
  const verbo = pendientes === 1 ? 'Falta' : 'Faltan';
  const nombre = obligatorios.length === 1 ? 'obligatorio' : 'obligatorios';
  return `${verbo} ${pendientes} de ${obligatorios.length} ${nombre}.`;
}

export function FundingChecklist({ applicationId }: { applicationId: string }) {
  const [items, setItems] = useState<FundingChecklistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [etiqueta, setEtiqueta] = useState('');
  const [obligatorio, setObligatorio] = useState(true);

  const recargar = useCallback(async () => {
    setItems(await listApplicationItems(applicationId));
  }, [applicationId]);

  /**
   * La carga falló. Es una RAMA, no un aviso encima de la lista (#310): antes
   * se pintaban a la vez el error y el texto de vacío, y el segundo afirmaba
   * «no hay» sobre algo que no se había podido leer.
   */
  const [fallo, setFallo] = useState<{ detalle: string | null } | null>(null);

  const cargar = useCallback(async () => {
    try {
      setLoading(true);
      await recargar();
      setError(null);
      setFallo(null);
    } catch (err) {
      setFallo({ detalle: detalleDelFallo(err) });
    } finally {
      setLoading(false);
    }
  }, [recargar]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  /**
   * No hay actualización optimista, y es deliberado: si el servidor rechaza el
   * cambio, la casilla tiene que quedarse como estaba. Pintarla marcada y
   * revertirla después deja un parpadeo que se lee como «se guardó», y en una
   * checklist eso es dar por reunido un documento que no está.
   */
  const accion = async (fn: () => Promise<unknown>) => {
    setError(null);
    setGuardando(true);
    try {
      await fn();
      // Se vuelve a LISTAR en vez de fusionar la respuesta: el PATCH devuelve
      // `{id, label, done}` sin `required`, y fusionarlo dejaría el recuento de
      // obligatorios contando de menos.
      await recargar();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el cambio.');
    } finally {
      setGuardando(false);
    }
  };

  if (loading) return <Cargando variante="linea">Cargando checklist…</Cargando>;

  // Sin haber leído la checklist no se ofrece añadir requisitos encima: no se
  // puede ver si el que se va a escribir ya está.
  if (fallo) {
    return (
      <div className={mio.checklist}>
        <p className={mio.subtitulo}>Checklist</p>
        <FalloDeCarga
          que="No se pudo cargar la checklist de esta postulación."
          detalle={fallo.detalle}
          onReintentar={() => void cargar()}
        />
      </div>
    );
  }

  // Sobre el texto recortado, como el API y el CHECK de la base.
  const etiquetaCorta = etiqueta.trim().length < MIN_ETIQUETA;
  const motivoId = `checklist-nuevo-${applicationId}-motivo`;

  return (
    <div className={mio.checklist}>
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}

      {/* El bloque lleva título. Medido en el navegador: sin él, la checklist y
          «con quién se postula» se leían como dos párrafos sueltos colgando de
          la postulación y no se sabía dónde empezaba cada cosa. Es un <p> y no
          un <h4> a propósito: la ficha del proyecto es compartida y otros specs
          cuentan encabezados en ella. */}
      <p className={mio.subtitulo}>Checklist</p>

      {items.length === 0 ? (
        <p className={propio.meta}>
          Esta postulación todavía no tiene checklist. Escribe qué requisitos hay
          que reunir; cada uno se marca cuando se consigue.
        </p>
      ) : (
        <>
          <p className={propio.meta} data-testid="checklist-resumen">
            {resumir(items)}
          </p>
          <ul className={mio.itemLista}>
            {items.map((i) => (
              <li key={i.id} className={doc.fila} data-testid={`item-${i.id}`}>
                <div className={mio.item}>
                  <Checkbox
                    id={`item-${i.id}`}
                    label={i.label}
                    checked={i.done}
                    disabled={guardando}
                    onChange={(e) =>
                      void accion(() =>
                        setApplicationItemDone(applicationId, i.id, e.target.checked),
                      )
                    }
                  />
                  {/* Obligatorio y opcional se rotulan los DOS. Marcar sólo uno de
                      los dos casos deja al otro pareciendo que no se sabe. */}
                  <span className={propio.meta}>{i.required ? 'Obligatorio' : 'Opcional'}</span>
                </div>

                {/* RF-009, los documentos. La línea existe SIEMPRE, con o sin
                    archivo: si sólo apareciera cuando hay documento, un ítem sin
                    él se leería como uno que no admite ninguno. */}
                <div className={doc.documento}>
                  {i.document ? (
                    <>
                      <span className={doc.nombre}>{i.document.fileName}</span>
                      <span className={propio.meta}>{tamano(i.document.sizeBytes)}</span>
                      {/* Descargar pasa por fetch con la cookie; ver
                          `downloadItemDocument`. Un <a href> se abriría sin
                          credenciales en algunos navegadores. */}
                      <Button
                        type="button"
                        variant="tertiary"
                        size="compact"
                        disabled={guardando}
                        onClick={() =>
                          void accion(() =>
                            downloadItemDocument(applicationId, i.id, i.document!),
                          )
                        }
                      >
                        Descargar
                      </Button>
                    </>
                  ) : (
                    <span className={propio.meta}>Sin documento</span>
                  )}

                  {/* El input nativo está oculto y la etiqueta ES el control:
                      ocho «Sin archivos seleccionados» en una checklist de ocho
                      ítems son ocho veces la misma frase. Oculto con `clip` y no
                      con `display:none`, que lo sacaría del orden de tabulación. */}
                  <label
                    className={`${doc.adjuntar} ${guardando ? doc.adjuntarInerte : ''}`}
                    htmlFor={`adjuntar-${i.id}`}
                  >
                    {i.document ? 'Sustituir' : 'Adjuntar'}
                  </label>
                  <input
                    id={`adjuntar-${i.id}`}
                    data-testid={`adjuntar-${i.id}`}
                    className={doc.entradaArchivo}
                    type="file"
                    accept={TIPOS_ADMITIDOS}
                    disabled={guardando}
                    aria-label={`Adjuntar el documento de «${i.label}»`}
                    onChange={(e) => {
                      const archivo = e.target.files?.[0];
                      // Se vacía el input SIEMPRE, también cuando se cancela:
                      // sin esto, volver a elegir el MISMO archivo no dispara
                      // `change` y el reintento tras un error no hace nada.
                      e.target.value = '';
                      if (!archivo) return;
                      void accion(() => attachItemDocument(applicationId, i.id, archivo));
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      {abierto ? (
        <form
          className={propio.formulario}
          onSubmit={(e) => {
            e.preventDefault();
            // El botón está apagado por debajo del mínimo, pero un envío puede
            // llegar por otro camino (Intro con el botón aún no repintado): se
            // dice qué hacer y no se viaja (#277, como #274).
            if (etiquetaCorta) {
              setError(
                `El ítem necesita un nombre de al menos ${MIN_ETIQUETA} caracteres. Escríbelo más largo y vuelve a añadirlo.`,
              );
              return;
            }
            void accion(async () => {
              await addApplicationItem(applicationId, {
                label: etiqueta.trim(),
                required: obligatorio,
              });
              setAbierto(false);
              setEtiqueta('');
              setObligatorio(true);
            });
          }}
        >
          <RequiredLegend />
          <Input
            id={`checklist-nuevo-${applicationId}`}
            label="Qué hace falta"
            value={etiqueta}
            onChange={(e) => setEtiqueta(e.target.value)}
            placeholder="Carta de compromiso, cotización, inicio de actividades…"
            required
            aria-describedby={etiquetaCorta ? motivoId : undefined}
          />
          <Checkbox
            id={`checklist-obligatorio-${applicationId}`}
            label="Obligatorio para presentar"
            checked={obligatorio}
            onChange={(e) => setObligatorio(e.target.checked)}
          />
          {etiquetaCorta && (
            <p id={motivoId} className={propio.meta}>
              Escribe un nombre de al menos {MIN_ETIQUETA} caracteres para poder añadir
              el ítem.
            </p>
          )}
          <div className={propio.acciones}>
            <Button
              type="submit"
              disabled={guardando || etiquetaCorta}
              aria-describedby={etiquetaCorta ? motivoId : undefined}
            >
              Añadir a la checklist
            </Button>
            <Button type="button" variant="secondary" onClick={() => setAbierto(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      ) : (
        <div className={propio.acciones}>
          <Button
            type="button"
            variant="tertiary"
            onClick={() => {
              setAbierto(true);
              setEtiqueta('');
              setObligatorio(true);
            }}
          >
            Añadir ítem
          </Button>
        </div>
      )}

      {/* Lo que la pantalla NO hace, dicho donde se toma la decisión de fiarse:
          adjuntar deja el archivo guardado, pero no da el requisito por
          cumplido. Quien marca es quien lo miró. */}
      <p className={propio.meta}>
        Adjuntar guarda el documento, pero no marca el ítem: revísalo y márcalo
        tú cuando lo des por bueno.
      </p>
    </div>
  );
}
