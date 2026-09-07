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
    <section className={styles.aviso} role="status" aria-live="polite">
      <h1 className={styles.titulo}>Necesitas volver a entrar</h1>
      <p className={styles.texto}>{motivo ?? 'Tu sesion ya no esta activa.'}</p>
      <p className={styles.meta}>
        Te llevaremos a la puerta unica de acceso para continuar con seguridad.
      </p>
      <div className={styles.acciones}>
        <Link href="/login" className={styles.accion}>
          Ir a iniciar sesion
        </Link>
      </div>
    </section>
  );
}

/**
 * Sesión abierta pero sin contexto elegido: entrar no otorga contexto (WF-02).
 * Siempre ofrece la salida; un aviso sin acción es un callejón.
 */
export function ContextoRequerido({ onElegir }: { onElegir?: () => void }) {
  return (
    <section className={styles.aviso} role="status" aria-live="polite">
      <h1 className={styles.titulo}>Aun no tienes un contexto activo</h1>
      <p className={styles.texto}>
        Elegir contexto define con que organizacion trabajas ahora. Desde ahi se recalculan
        permisos ya autorizados y veras solo informacion de esa organizacion.
      </p>
      <p className={styles.meta}>Guardar no publica. Primero elige contexto.</p>
      {onElegir ? (
        <div className={styles.acciones}>
          <button type="button" className={styles.accion} onClick={onElegir}>
            Elegir contexto
          </button>
        </div>
      ) : (
        <div className={styles.acciones}>
          <Link href="/contexto" className={styles.accion}>
            Elegir contexto
          </Link>
        </div>
      )}
    </section>
  );
}
