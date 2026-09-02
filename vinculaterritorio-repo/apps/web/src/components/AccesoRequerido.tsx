/**
 * Aviso de sesión ausente — S-001.
 *
 * Dice qué pasó y qué hacer, y ofrece la acción, en vez de dejar a la persona
 * mirando «no se pudo iniciar sesión» sin salida.
 */

'use client';

import Link from 'next/link';
import styles from './AccesoRequerido.module.css';

export function AccesoRequerido({ motivo }: { motivo?: string }) {
  return (
    <div className={styles.aviso} role="status">
      <p className={styles.texto}>
        {motivo ?? 'Tu sesión no está activa.'}
      </p>
      <Link href="/login" className={styles.accion}>
        Ir a la pantalla de acceso
      </Link>
    </div>
  );
}

/**
 * Sesión abierta pero sin contexto elegido: entrar no otorga contexto (WF-02).
 * Siempre ofrece la salida; un aviso sin acción es un callejón.
 */
export function ContextoRequerido({ onElegir }: { onElegir?: () => void }) {
  return (
    <div className={styles.aviso} role="status">
      <p className={styles.texto}>
        Todavía no has elegido con qué organización trabajar. Elige un contexto para ver
        y crear necesidades; sólo verás lo de la organización que elijas.
      </p>
      {onElegir ? (
        <button type="button" className={styles.accion} onClick={onElegir}>
          Elegir contexto
        </button>
      ) : (
        <Link href="/contexto" className={styles.accion}>
          Elegir contexto
        </Link>
      )}
    </div>
  );
}
