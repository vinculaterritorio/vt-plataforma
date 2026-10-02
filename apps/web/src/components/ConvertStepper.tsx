/**
 * WF-08 — stepper de 7 pasos (S-007, VT-M03-RF-002).
 * Reutiliza lo ingresado en la necesidad. No inventa columnas (actores /
 * confidencialidad ST = P-05). El desafío nace privado y no publicado.
 */

'use client';

import { useEffect, useState } from 'react';
import { Button, Input, Textarea } from '@vt/ui';
import type { Need } from '@/services/needs';
import styles from './ConvertStepper.module.css';

const STEPS = [
  'Problema',
  'Objetivo',
  'Alcance',
  'Actores',
  'Territorio',
  'Confidencialidad',
  'Revisión',
] as const;

export function ConvertStepper({
  need,
  orgName,
  converting,
  onConvert,
  objetivoPropuesto,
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
   * Cuando llega una propuesta nueva se adopta, pero NUNCA pisa lo que la
   * persona haya escrito ya: `objective` sólo se rellena si está vacío. Quien
   * escribió su objetivo a mano y luego pulsa «Usar en el desafío» esperaría un
   * reemplazo; quien escribió y no pulsó nada no esperaría perderlo. Sólo el
   * segundo caso ocurre sin una acción explícita, y es el que se protege.
   */
  useEffect(() => {
    if (objetivoPropuesto) setObjective(objetivoPropuesto);
  }, [objetivoPropuesto]);

  const last = step === STEPS.length - 1;

  async function submit() {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    await onConvert({ title: title || need.title, objective, scope });
    setConfirming(false);
  }

  return (
    <section className={styles.wrap} aria-labelledby={tituloExterno ?? 'convert-title'}>
      {!tituloExterno && (
        <h2 id="convert-title" className={styles.heading}>
          Convertir en desafío
        </h2>
      )}
      <p className={styles.help}>
        Siete pasos. Reutiliza lo ya ingresado. La necesidad no se elimina. El
        desafío nace en borrador, privado, no publicado.
      </p>

      <ol className={styles.steps} role="list">
        {STEPS.map((label, i) => (
          <li key={label}>
            <button
              type="button"
              className={i === step ? styles.current : i < step ? styles.done : styles.todo}
              aria-current={i === step ? 'step' : undefined}
              aria-label={`Paso ${i + 1} de 7: ${label}`}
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
        <p className={styles.help}>
          Organización responsable: <strong>{orgName}</strong>. El modelo VS-01
          no tiene una columna de actores; no se inventa. Quienes participan se
          describen en el alcance si hace falta.
        </p>
      )}

      {step === 4 && (
        <p className={styles.help}>
          Territorio de la necesidad:{' '}
          <strong>{need.territory || 'no indicado'}</strong>. Queda en la
          necesidad de origen; el desafío no duplica esa columna.
        </p>
      )}

      {step === 5 && (
        <p className={styles.help}>
          El desafío nace <strong>privado</strong>. Solo {orgName} lo ve.
          Guardar no publica. En VS-01 no hay compartir con Secretaría Técnica.
        </p>
      )}

      {step === 6 && (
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
          </dl>
          {confirming && (
            <p className={styles.notice} role="status">
              Se crea un desafío en borrador vinculado a esta necesidad. La
              necesidad se conserva y deja de ser editable como borrador. Nada
              se publica. El envío a revisión no está en VS-01.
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
