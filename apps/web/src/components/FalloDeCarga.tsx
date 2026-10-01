/**
 * FalloDeCarga — el estado «no se pudo leer» (#310).
 *
 * «Todavía no sé» y «falló» no son «no hay». Diecinueve puntos del producto
 * convertían un fallo de consulta en una lista vacía (`.catch(() => [])`) y la
 * pantalla afirmaba «todavía no hay reuniones», que es una declaración FALSA
 * sobre los datos, no una ausencia. Este componente es la tercera rama que
 * faltaba, y es una sola para que el fallo se lea igual en todas partes.
 *
 * Úsalo cuando una consulta de LECTURA falló y por eso no hay nada que pintar
 * en ese bloque. No lo uses para:
 *  · el fallo de una acción (guardar, cerrar, otorgar) → el aviso de la propia
 *    pantalla, junto a lo que se pulsó;
 *  · una lista que respondió bien y vino vacía → `EmptyState` o el texto de
 *    vacío. Ése sólo se pinta cuando NO hubo fallo;
 *  · un fallo que ocupa la pantalla entera y pide decidir → `ErrorPanel`.
 *
 * No es `Alert` de `@vt/ui` a propósito: `Alert` pinta su título como
 * encabezado, y esto vive también dentro de una fila de lista o de un
 * formulario, donde un `h3` suelto rompe el orden de encabezados.
 *
 * `que` dice QUÉ no se pudo cargar («No se pudieron cargar las reuniones.») y
 * `detalle` lo que el cliente HTTP ya redactó para la persona (`err.message`:
 * sin conexión, el servidor no responde…). Sin detalle se dice qué hacer.
 *
 * El estado no lo porta sólo el color: lo dice el texto, y el bloque lleva
 * borde. `tono="nota"` es para un dato de APOYO (un selector opcional, el
 * detalle de una fila): no interrumpe —`role="status"`— y no se pinta en rojo,
 * porque lo principal de la pantalla sí se pudo leer.
 */

'use client';

import { useId } from 'react';
import { Button } from '@vt/ui';
import styles from './FalloDeCarga.module.css';

interface FalloDeCargaProps {
  /** Frase completa: «No se pudo cargar el historial.» */
  que: string;
  /** Lo que el cliente HTTP explicó (`err.message`). Nunca un código. */
  detalle?: string | null;
  /** Si se pasa, pinta «Reintentar». Sólo donde reintentar es una llamada. */
  onReintentar?: () => void;
  tono?: 'alerta' | 'nota';
}

/** Qué hacer cuando no hay nada mejor que decir. */
const QUE_HACER = 'Inténtalo de nuevo.';
const QUE_HACER_SIN_BOTON = 'Vuelve a cargar la página para intentarlo de nuevo.';

/** El `err.message` del cliente HTTP, o `null` si lo lanzado no es un Error. */
export function detalleDelFallo(err: unknown): string | null {
  return err instanceof Error && err.message.trim() !== '' ? err.message : null;
}

export function FalloDeCarga({ que, detalle, onReintentar, tono = 'alerta' }: FalloDeCargaProps) {
  const id = useId();
  // Un detalle que repite la frase no añade nada: se dice qué hacer.
  const explicacion =
    detalle && detalle.trim() !== que.trim()
      ? detalle
      : onReintentar
        ? QUE_HACER
        : QUE_HACER_SIN_BOTON;

  return (
    <div className={tono === 'nota' ? styles.nota : styles.alerta} data-fallo-de-carga="">
      <p id={id} className={styles.texto} role={tono === 'nota' ? 'status' : 'alert'}>
        <span className={styles.que}>{que}</span> {explicacion}
      </p>
      {onReintentar && (
        <Button
          type="button"
          variant="secondary"
          size="compact"
          aria-describedby={id}
          onClick={onReintentar}
        >
          Reintentar
        </Button>
      )}
    </div>
  );
}
