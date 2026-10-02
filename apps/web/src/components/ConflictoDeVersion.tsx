/**
 * ConflictoDeVersion — «otra persona guardó antes que tú» (B-06, #316).
 *
 * Hasta el 02-10-2026 el guardado de una necesidad o de un desafío era «el
 * último que escribe gana»: dos personas con la misma ficha abierta se pisaban
 * sin que ninguna lo supiera. Ahora el guardado lleva la versión leída y el
 * servidor rechaza el segundo. Este aviso es lo que ve quien llega segundo.
 *
 * Úsalo cuando: un guardado respondió con el conflicto de versión
 * (`esConflictoDeVersion`). No lo uses para: otro 409 («ya no está en
 * borrador»), un rechazo de validación o un fallo de red; ésos van en el aviso
 * de error de la pantalla.
 *
 * Tiene dos fases, y la segunda es la que evita perder trabajo:
 *
 *  1. `aviso`. Dice qué pasó y qué hacer. No se guardó nada y el formulario no
 *     se toca: lo que la persona escribió sigue ahí.
 *  2. `cargada`. La pantalla ya leyó la versión vigente —con eso el próximo
 *     guardado manda la versión nueva— y aquí se enseña lo que quedó guardado
 *     y difiere del formulario, para que la persona decida: guardar lo suyo
 *     encima, a sabiendas, o quedarse con lo guardado.
 *
 * No recarga la página ni vuelca la versión del servidor sobre el formulario
 * por su cuenta: eso era cambiar un pisotón por otro.
 *
 * Accesibilidad: el contenedor recibe el foco al aparecer y al cambiar de fase
 * (`tabIndex={-1}`: enfocable por programa, fuera del orden de tabulación), así
 * que quien usa teclado o lector queda en el aviso y el siguiente Tab cae en su
 * botón. La fase 1 interrumpe (`alert`): la acción que se pidió no ocurrió. La
 * fase 2 informa (`status`). El estado no lo porta sólo el color: lo dicen el
 * título y el icono.
 */

'use client';

import { useEffect, useRef } from 'react';
import { Alert, Button } from '@vt/ui';
import styles from './ConflictoDeVersion.module.css';

/** Un campo cuyo valor guardado difiere de lo que hay en el formulario. */
export interface DiferenciaGuardada {
  campo: string;
  rotulo: string;
  /** Lo que quedó guardado. Vacío se dice «(vacío)», no se deja en blanco. */
  guardado: string;
}

export type FaseDelConflicto = 'aviso' | 'cargada';

export interface ConflictoDeVersionProps {
  /** De qué se trata: decide el género de los textos. */
  que: 'necesidad' | 'desafío';
  fase: FaseDelConflicto;
  /** Se está leyendo la versión vigente. */
  cargando?: boolean;
  /** No se pudo leer la versión vigente: lo que explicó el cliente HTTP. */
  fallo?: string | null;
  /** Sólo en `cargada`: lo guardado que difiere del formulario. */
  diferencias?: DiferenciaGuardada[];
  /** Sólo en `cargada`: lo guardado ya no admite cambios (se convirtió, se envió…). */
  bloqueada?: boolean;
  onCargar: () => void;
  /** Reemplaza el formulario por lo guardado y cierra el aviso. */
  onUsarGuardada: () => void;
  headingLevel?: 2 | 3 | 4;
}

const TEXTOS = {
  necesidad: {
    titulo: 'Otra persona cambió esta necesidad mientras la editabas',
    bloqueada:
      'Esta necesidad ya no admite cambios, así que tu texto no se puede guardar. Sigue en el formulario para que puedas copiarlo.',
  },
  desafío: {
    titulo: 'Otra persona cambió este desafío mientras lo editabas',
    bloqueada:
      'Este desafío ya no admite cambios, así que tu texto no se puede guardar. Sigue en el formulario para que puedas copiarlo.',
  },
} as const;

export function ConflictoDeVersion({
  que,
  fase,
  cargando = false,
  fallo = null,
  diferencias = [],
  bloqueada = false,
  onCargar,
  onUsarGuardada,
  headingLevel = 2,
}: ConflictoDeVersionProps) {
  const contenedor = useRef<HTMLDivElement>(null);
  useEffect(() => {
    contenedor.current?.focus();
  }, [fase]);

  const textos = TEXTOS[que];

  return (
    <div ref={contenedor} tabIndex={-1} className={styles.contenedor} data-testid="conflicto-de-version">
      {fase === 'aviso' ? (
        <Alert
          variant="warning"
          role="alert"
          headingLevel={headingLevel}
          title={textos.titulo}
          description="No se guardó nada y tu texto sigue en el formulario. Carga la versión actual para ver qué cambió antes de volver a guardar."
        >
          {fallo && (
            <p className={styles.texto}>
              No se pudo cargar la versión actual. {fallo}
            </p>
          )}
          <div className={styles.acciones}>
            <Button type="button" variant="secondary" loading={cargando} onClick={onCargar}>
              Cargar la versión actual
            </Button>
          </div>
        </Alert>
      ) : (
        <Alert
          variant="warning"
          role="status"
          headingLevel={headingLevel}
          title="Esta es la versión que quedó guardada"
          description={
            bloqueada
              ? textos.bloqueada
              : 'Tu texto sigue en el formulario y todavía no se guardó.'
          }
        >
          {diferencias.length === 0 ? (
            <p className={styles.texto}>Lo guardado coincide con lo que tienes en el formulario.</p>
          ) : (
            <>
              <p className={styles.texto}>Lo que quedó guardado y es distinto de lo tuyo:</p>
              <dl className={styles.diferencias}>
                {diferencias.map((d) => (
                  <div key={d.campo} className={styles.diferencia}>
                    <dt className={styles.rotulo}>{d.rotulo}</dt>
                    <dd className={styles.valor}>{d.guardado.trim() === '' ? '(vacío)' : d.guardado}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
          {!bloqueada && (
            <p className={styles.texto}>
              Si guardas ahora, tu texto reemplaza a esta versión. Si prefieres la
              guardada, descarta el tuyo.
            </p>
          )}
          <div className={styles.acciones}>
            <Button type="button" variant="secondary" onClick={onUsarGuardada}>
              {bloqueada ? 'Ver la versión guardada' : 'Descartar mi texto y usar la versión guardada'}
            </Button>
          </div>
        </Alert>
      )}
    </div>
  );
}
