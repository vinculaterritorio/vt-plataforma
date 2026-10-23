/**
 * WF-08 — conversión de la necesidad en desafío (S-007).
 *
 * Los pasos son los que tienen campo: problema, objetivo, alcance y revisión.
 * Actores, territorio y confidencialidad no son pasos: no hay columna de
 * actores (P-05), el territorio se queda en la necesidad y la visibilidad nace
 * privada. Esos tres hechos se leen en la revisión, dentro de esta tarjeta.
 * El desafío nace privado y no publicado.
 */

'use client';

import { useEffect, useRef, useState } from 'react';
import { Button, Input, Textarea } from '@vt/ui';
import type { Need } from '@/services/needs';
import { AVISO_LECTURA_AL_CONVERTIR } from '@/services/labels';
import styles from './ConvertStepper.module.css';

const STEPS = ['Problema', 'Objetivo', 'Alcance', 'Revisión'] as const;

export function ConvertStepper({
  need,
  orgName,
  converting,
  onConvert,
  objetivoPropuesto,
  objetivoSemilla,
  tituloExterno,
}: {
  need: Need;
  orgName: string;
  converting: boolean;
  onConvert: (_data: { title: string; objective: string; scope: string }) => Promise<void>;
  /**
   * Objetivo que la asistencia propuso, si la persona pulsó «Usar en el desafío».
   *
   * Este paso arrancaba con el objetivo VACÍO y le pedía a la persona que lo
   * escribiera desde cero, mientras el modelo ya lo había propuesto dos paneles
   * más allá y la interfaz lo tiraba. La sugerencia «Objetivo esperado» no era
   * inaplicable: estaba mirando a la entidad equivocada — `challenge.objective`
   * existe desde la migración 0002.
   *
   * Llega como propuesta y NO como valor fijo: sigue siendo editable, y no se
   * guarda nada hasta que la persona convierte. HITL, igual que en el panel.
   */
  objetivoPropuesto?: string | null;
  /**
   * Semilla del cuestionario de empresa (#006): el «resultado que busca» que la
   * persona escribió al registrar. Sólo rellena el objetivo si éste sigue
   * vacío tras recuperar lo escrito: nunca pisa lo que la persona ya escribió.
   * La propuesta de la asistencia (`objetivoPropuesto`) sigue su regla: se
   * adopta al pulsarse «Usar en el desafío», acto explícito.
   */
  objetivoSemilla?: string | null;
  /**
   * `id` del encabezado que YA nombra este bloque en la pantalla que lo aloja.
   *
   * En la ficha de necesidad la conversión es el «Paso 3» de un flujo numerado y
   * su `h2` lo pone la ficha. Con esto el stepper no pinta un segundo `h2` con
   * otro nombre para lo mismo, y se etiqueta con el de fuera.
   */
  tituloExterno?: string;
}) {
  const [step, setStep] = useState(0);
  const [title, setTitle] = useState(need.title || '');
  const [objective, setObjective] = useState('');
  const [scope, setScope] = useState(need.description || '');
  const [confirming, setConfirming] = useState(false);

  /*
   * Lo escrito aquí se MANTIENE al recargar o al ir y volver de la ficha.
   *
   * El objetivo y el alcance no existen en ninguna tabla hasta que se crea el
   * desafío: vivían sólo en la memoria de esta pantalla, y recargar a mitad de
   * la conversión los perdía sin aviso. Se guardan en `sessionStorage` por
   * necesidad —no salen del navegador ni sobreviven a cerrar la pestaña— y se
   * borran al convertir.
   */
  const clave = `vt:conversion:${need.id}`;
  const [recuperado, setRecuperado] = useState(false);
  useEffect(() => {
    try {
      const guardado = JSON.parse(window.sessionStorage.getItem(clave) ?? 'null') as {
        title?: unknown;
        objective?: unknown;
        scope?: unknown;
      } | null;
      if (guardado) {
        if (typeof guardado.title === 'string') setTitle(guardado.title);
        if (typeof guardado.objective === 'string') setObjective(guardado.objective);
        if (typeof guardado.scope === 'string') setScope(guardado.scope);
      }
    } catch {
      // Sin almacenamiento, o con algo ilegible: se parte de la necesidad.
    }
    setRecuperado(true);
  }, [clave]);
  useEffect(() => {
    // Hasta haber leído lo guardado no se escribe: se pisaría con los valores iniciales.
    if (!recuperado) return;
    try {
      window.sessionStorage.setItem(clave, JSON.stringify({ title, objective, scope }));
    } catch {
      // Sin almacenamiento la conversión funciona igual; sólo no se recuerda.
    }
  }, [clave, recuperado, title, objective, scope]);

  /*
   * Cuando llega una propuesta nueva se adopta, pero NUNCA pisa lo que la
   * persona haya escrito ya: `objective` sólo se rellena si está vacío. Quien
   * escribió su objetivo a mano y luego pulsa «Usar en el desafío» esperaría un
   * reemplazo; quien escribió y no pulsó nada no esperaría perderlo. Sólo el
   * segundo caso ocurre sin una acción explícita, y es el que se protege.
   */
  useEffect(() => {
    if (objetivoPropuesto) setObjective(objetivoPropuesto);
  }, [objetivoPropuesto]);

  /*
   * La semilla del cuestionario se aplica UNA vez, después de recuperar lo que
   * hubiera escrito la persona, y sólo si el objetivo sigue vacío: con
   * `setObjective((prev) => …)` la decisión se toma sobre el valor vigente
   * (recuperado incluido), no sobre el del primer render. Si no hay semilla o
   * la persona ya escribió, este efecto no toca nada.
   */
  const semillaAplicada = useRef(false);
  useEffect(() => {
    if (!recuperado || !objetivoSemilla || semillaAplicada.current) return;
    semillaAplicada.current = true;
    setObjective((prev) => (prev === '' ? objetivoSemilla : prev));
  }, [recuperado, objetivoSemilla]);

  const last = step === STEPS.length - 1;

  async function submit() {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    await onConvert({ title: title || need.title, objective, scope });
    setConfirming(false);
    try {
      window.sessionStorage.removeItem(clave);
    } catch {
      // Nada que limpiar.
    }
  }

  return (
    <section className={styles.wrap} aria-labelledby={tituloExterno ?? 'convert-title'}>
      {!tituloExterno && (
        <h2 id="convert-title" className={styles.heading}>
          Convertir en desafío
        </h2>
      )}
      <p className={styles.help}>
        Cuatro pasos, dentro de este recuadro. Reutiliza lo ya ingresado. La
        necesidad no se elimina. El desafío nace en borrador y privado: el
        territorio sigue en la necesidad y quienes participan se describen en
        el alcance.
      </p>

      <ol className={styles.steps} role="list">
        {STEPS.map((label, i) => (
          <li key={label}>
            <button
              type="button"
              className={i === step ? styles.current : i < step ? styles.done : styles.todo}
              aria-current={i === step ? 'step' : undefined}
              aria-label={`Paso ${i + 1} de ${STEPS.length}: ${label}`}
              onClick={() => {
                setConfirming(false);
                setStep(i);
              }}
            >
              <span className={styles.num}>{i + 1}</span>
              {label}
            </button>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <div className={styles.pane}>
          <Input
            id="conv-title"
            label="Problema (título del desafío)"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <p className={styles.reuse}>Texto de la necesidad (no se borra):</p>
          <p className={styles.quoted}>{need.description || 'Sin descripción.'}</p>
        </div>
      )}

      {step === 1 && (
        <Textarea
          id="conv-objective"
          label="Objetivo"
          value={objective}
          onChange={(e) => setObjective(e.target.value)}
          rows={5}
        />
      )}

      {step === 2 && (
        <Textarea
          id="conv-scope"
          label="Alcance"
          value={scope}
          onChange={(e) => setScope(e.target.value)}
          rows={5}
        />
      )}

      {step === 3 && (
        <div className={styles.pane}>
          <dl className={styles.review}>
            <div>
              <dt>Problema</dt>
              <dd>{title || need.title || 'Sin título'}</dd>
            </div>
            <div>
              <dt>Objetivo</dt>
              <dd>{objective || 'Sin objetivo aún'}</dd>
            </div>
            <div>
              <dt>Alcance</dt>
              <dd>{scope || 'Sin alcance aún'}</dd>
            </div>
            <div>
              <dt>Organización</dt>
              <dd>{orgName}</dd>
            </div>
            <div>
              <dt>Territorio</dt>
              <dd>{need.territory || 'no indicado'}</dd>
            </div>
            <div>
              <dt>Visibilidad</dt>
              <dd>Privado · no publicado</dd>
            </div>
            {/* El desafío nace privado; la necesidad convertida no queda igual. */}
            <div>
              <dt>Necesidad de origen</dt>
              <dd>{AVISO_LECTURA_AL_CONVERTIR}</dd>
            </div>
          </dl>
          {confirming && (
            <p className={styles.notice} role="status">
              Se crea un desafío en borrador vinculado a esta necesidad. La
              necesidad se conserva y deja de ser editable como borrador. Nada
              se publica: el desafío se envía a revisión después, desde su ficha.
            </p>
          )}
        </div>
      )}

      <div className={styles.nav}>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            setConfirming(false);
            setStep((s) => Math.max(0, s - 1));
          }}
          disabled={step === 0 || converting}
        >
          Atrás
        </Button>
        {!last ? (
          <Button type="button" onClick={() => setStep((s) => s + 1)}>
            Continuar
          </Button>
        ) : (
          <Button type="button" loading={converting} onClick={() => void submit()}>
            {confirming ? 'Crear desafío en borrador' : 'Revisar y confirmar'}
          </Button>
        )}
      </div>
    </section>
  );
}
