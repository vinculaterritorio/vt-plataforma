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
 * ─── La mitad de DOCUMENTOS que NO está, dicho aquí para que no se suponga ──
 *
 * El requisito se llama «checklist y documentos».
 * `funding_application_item.file_id uuid REFERENCES file_asset(id)` existe desde
 * la migración 0018 y **no lo escribe ni lo lee nadie**: ni el servicio, ni el
 * controlador, ni `services/funding.ts`. Por eso esta pantalla NO ofrece
 * adjuntar: un botón «Adjuntar» que no guarda en ninguna parte es peor que no
 * tenerlo —el archivo se daría por custodiado y no se descubriría hasta que
 * alguien fuese a pedirlo—. En su lugar lo dice en voz alta: aquí se registra
 * qué falta, no se guarda el archivo.
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button, Checkbox, Input } from '@vt/ui';
import {
  listApplicationItems,
  addApplicationItem,
  setApplicationItemDone,
  type FundingChecklistItem,
} from '@/services/funding';
import styles from './NeedsList.module.css';
import propio from './ChallengeMatching.module.css';
import mio from './ProjectFunding.module.css';

/**
 * El CHECK de 0018 exige `length(btrim(label)) >= 3`. Se repite aquí para poder
 * decirlo antes de enviar; el control sigue siendo el de la base, y por eso el
 * botón deshabilitado no sustituye a nada: sólo evita un viaje que volvería 400.
 */
const MIN_ETIQUETA = 3;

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

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        await recargar();
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudo cargar la checklist.');
      } finally {
        setLoading(false);
      }
    })();
  }, [recargar]);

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

  if (loading) return <p className={propio.meta}>Cargando checklist…</p>;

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
              <li key={i.id} className={mio.item} data-testid={`item-${i.id}`}>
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
          <Input
            id={`checklist-nuevo-${applicationId}`}
            label="Qué hace falta"
            value={etiqueta}
            onChange={(e) => setEtiqueta(e.target.value)}
            placeholder="Carta de compromiso, cotización, inicio de actividades…"
            required
          />
          <Checkbox
            id={`checklist-obligatorio-${applicationId}`}
            label="Obligatorio para presentar"
            checked={obligatorio}
            onChange={(e) => setObligatorio(e.target.checked)}
          />
          <div className={propio.acciones}>
            <Button
              type="submit"
              disabled={guardando || etiqueta.trim().length < MIN_ETIQUETA}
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

      {/* La mitad que no está, dicha donde se toma la decisión de fiarse. */}
      <p className={propio.meta}>
        Esta lista registra qué falta reunir: el archivo en sí no se guarda aquí
        todavía. Guárdalo donde lo tengáis y marca el ítem cuando lo tengas.
      </p>
    </div>
  );
}
