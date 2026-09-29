/**
 * RF-005 «Realizar matching con empresas, proyectos o desafíos» — la ENTRADA de
 * una pre-evaluación.
 *
 * ─── Por qué existe ─────────────────────────────────────────────────────────
 *
 * `POST /funding/calls/:id/prescreens` acepta hasta los criterios y no había
 * formulario en ninguna parte: estimar si un proyecto encaja con una
 * convocatoria sólo se podía hacer hablándole al API a mano. La lista de
 * estimaciones existía —ProjectFunding las pinta— pero nadie podía crear una,
 * así que RF-005 y RF-007 se cumplían de lectura y no de escritura.
 *
 * ─── Aquí es donde se juegan los dos P0 ─────────────────────────────────────
 *
 * La base impone RF-006 y RF-012 con dos vocabularios disjuntos y el API
 * devuelve 400 al cruzarlos. Pero **el formulario es donde se decide qué
 * palabra se escribe**: ofrecer «Aprobar» junto a «Probable», o titular el
 * botón «Evaluar», ya le habría comunicado a quien lo usa que esto decide algo.
 * El 400 llegaría después y se leería como una errata del sistema, no como la
 * regla que es. Por eso aquí no se mide sólo qué se manda: se mide qué se
 * OFRECE, y el aviso de que no vincula está ANTES de rellenar nada, no en el
 * acuse de recibo.
 *
 * ─── Lo que sale de no decidir nada es lo CAUTO ─────────────────────────────
 *
 * Dos valores por omisión, y los dos apuntan al mismo sitio:
 *
 *   · la conclusión arranca en «requiere revisión», no en «probable»;
 *   · un criterio recién escrito vale «dudoso», no «cumplido».
 *
 * Quien abre el formulario, escribe tres criterios y no toca los desplegables
 * no puede acabar afirmando que se cumplen. «Dudoso» es el que hace honesta la
 * lista —lo dice el propio servicio— y un valor por omisión optimista es la
 * forma más barata de romperlo sin tocar una línea del servidor.
 *
 * ─── Comparado con ChallengeMatching (M04), que resolvió algo parecido ──────
 *
 * Allí el fundamento se escribe al PROPONER y proponer no invita a nadie: son
 * tres actos con tres clics. Aquí el acto es uno solo —registrar una
 * estimación— y lo que hay que separar no son dos pasos sino dos VOCABULARIOS.
 * De M04 se conserva lo que sí aplica: el fundamento es obligatorio y se
 * escribe en el mismo gesto, porque una estimación que no se puede discutir no
 * se puede corregir.
 */

/*
 * VT-UX-AI-001 (P0), «diferenciar visualmente sugerencia IA de decisión
 * validada», y VT-UX-FUND-001 (P0), «mostrar fuente, vigencia y carácter no
 * vinculante en recomendaciones de fomento». Las dos se ven en esta pantalla:
 * el origen viaja como `ia` o `manual` y se pinta distinto, la conclusión sólo
 * ofrece estimaciones —ninguna palabra de decisión— y el resultado OFICIAL sí
 * lleva fuente comprobable mientras que la estimación no la ofrece, que es
 * precisamente la diferencia entre las dos.
 */

'use client';

import { useState } from 'react';
import { Button, Input, RequiredLegend, Select, Textarea } from '@vt/ui';
import {
  createPrescreen,
  PRESCREEN_OUTCOMES,
  PRESCREEN_ORIGINS,
  CRITERION_STATUSES,
  type FundingCall,
  type PrescreenCriterionInput,
} from '@/services/funding';
import { prescreenOutcomeLabel, prescreenOriginLabel } from '@/services/labels';
import { MIN_FUNDAMENTO_PREEVALUACION } from '@vt/contracts';
import { avisoDelMinimo, esCorto } from './NotaDelMinimo';
import styles from './NeedsList.module.css';
import propio from './ChallengeMatching.module.css';
import mio from './ProjectFunding.module.css';

const OPCIONES_DE_CONCLUSION = PRESCREEN_OUTCOMES.map((o) => ({
  value: o,
  label: prescreenOutcomeLabel(o),
}));

const OPCIONES_DE_ORIGEN = PRESCREEN_ORIGINS.map((o) => ({
  value: o,
  label: prescreenOriginLabel(o),
}));

/**
 * En mayúscula inicial y NO reutilizando `criterionStatusLabel`, que devuelve
 * minúsculas a propósito porque allí el texto va dentro de una enumeración
 * («Inicio de actividades: cumplido · …»). Aquí cada uno es una opción suelta de
 * un desplegable. Los VALORES son los mismos tres del CHECK de 0018; lo único
 * que cambia es cómo se leen.
 */
const ETIQUETA_DE_ESTADO: Record<string, string> = {
  cumplido: 'Cumplido',
  faltante: 'Faltante',
  dudoso: 'Dudoso',
};

const OPCIONES_DE_ESTADO = CRITERION_STATUSES.map((e) => ({
  value: e,
  label: ETIQUETA_DE_ESTADO[e] ?? e,
}));

/** Lo cauto por omisión: ver la cabecera. */
const CONCLUSION_POR_OMISION = 'requiere_revision';
const ESTADO_POR_OMISION = 'dudoso';

interface FilaDeCriterio {
  label: string;
  status: string;
  note: string;
}

const filaVacia = (): FilaDeCriterio => ({ label: '', status: ESTADO_POR_OMISION, note: '' });

export function FundingPrescreenForm({
  subjectType,
  subjectId,
  calls,
  onRegistered,
}: {
  subjectType: string;
  subjectId: string;
  calls: FundingCall[];
  onRegistered: () => void | Promise<void>;
}) {
  const [abierto, setAbierto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const [callId, setCallId] = useState('');
  const [origen, setOrigen] = useState<string>(PRESCREEN_ORIGINS[0]);
  const [conclusion, setConclusion] = useState<string>(CONCLUSION_POR_OMISION);
  const [fundamento, setFundamento] = useState('');
  const [criterios, setCriterios] = useState<FilaDeCriterio[]>([filaVacia()]);

  const reiniciar = () => {
    setCallId('');
    setOrigen(PRESCREEN_ORIGINS[0]);
    setConclusion(CONCLUSION_POR_OMISION);
    setFundamento('');
    setCriterios([filaVacia()]);
  };

  const fundamentoCorto = esCorto(fundamento, MIN_FUNDAMENTO_PREEVALUACION);

  const registrar = async () => {
    setError(null);
    setGuardando(true);
    try {
      // Una fila en blanco es una fila que nadie rellenó, no un criterio sin
      // nombre: mandarla haría aparecer en la lista un criterio vacío en estado
      // «dudoso» que nadie escribió.
      const criteria: PrescreenCriterionInput[] = criterios
        .filter((c) => c.label.trim().length > 0)
        .map((c) => ({
          label: c.label.trim(),
          status: c.status,
          ...(c.note.trim() ? { note: c.note.trim() } : {}),
        }));

      await createPrescreen(callId, {
        subjectType,
        subjectId,
        origin: origen,
        outcome: conclusion,
        rationale: fundamento.trim(),
        criteria,
      });
      setAbierto(false);
      reiniciar();
      // Sólo después de que el API haya aceptado: avisar antes haría que el
      // padre volviera a listar y no encontrara nada nuevo, y quien mira
      // pensaría que se perdió.
      await onRegistered();
    } catch (err) {
      // El mensaje del API explica la REGLA —«una pre-evaluación no es una
      // decisión y no vincula a nadie»— mejor de lo que puede hacerlo esta
      // pantalla, así que se muestra tal cual.
      setError(err instanceof Error ? err.message : 'No se pudo registrar la estimación.');
    } finally {
      setGuardando(false);
    }
  };

  if (!abierto) {
    return (
      <div className={mio.bloqueAccion}>
        {error && (
          <div className={styles.error} role="alert">
            {error}
          </div>
        )}
        <div className={propio.acciones}>
          <Button
            type="button"
            variant="secondary"
            disabled={calls.length === 0}
            onClick={() => {
              reiniciar();
              setAbierto(true);
            }}
          >
            Registrar pre-evaluación
          </Button>
        </div>
        {calls.length === 0 && (
          <p className={propio.meta}>
            No hay convocatorias en el catálogo contra las que estimar. Lo mantiene
            la Secretaría Técnica regional.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className={mio.bloqueAccion}>
      {error && (
        <div className={styles.error} role="alert">
          {error}
        </div>
      )}
      <form
        className={propio.formulario}
        data-testid="preevaluacion-formulario"
        onSubmit={(e) => {
          e.preventDefault();
          if (fundamentoCorto) {
            setError(avisoDelMinimo('El fundamento', MIN_FUNDAMENTO_PREEVALUACION));
            return;
          }
          void registrar();
        }}
      >
        {/* RF-006, dicho ANTES de rellenar nada: quien está a punto de escribir
            tiene que saber qué es lo que va a quedar registrado. */}
        <p className={propio.aviso}>
          Esto es una <strong>estimación</strong>: no vincula a nadie y no
          sustituye la evaluación de quien financia. Queda registrada con su
          fundamento para poder discutirla.
        </p>

        <RequiredLegend />
        <Select
          id="preeval-convocatoria"
          label="Convocatoria"
          value={callId}
          onChange={(e) => setCallId(e.target.value)}
          required
          options={[
            { value: '', label: 'Elige la convocatoria' },
            ...calls.map((c) => ({
              value: c.id,
              label: `${c.name}${c.sourceName ? ` · ${c.sourceName}` : ''}`,
            })),
          ]}
        />

        {/* RF-012. La IA sugiere; no decide. Y se dice cuál de las dos cosas es
            en el momento de escribirlo, porque después no hay forma de saberlo. */}
        <Select
          id="preeval-origen"
          label="De dónde sale la estimación"
          value={origen}
          onChange={(e) => setOrigen(e.target.value)}
          options={OPCIONES_DE_ORIGEN}
        />

        <Select
          id="preeval-conclusion"
          label="Qué se concluye"
          value={conclusion}
          onChange={(e) => setConclusion(e.target.value)}
          options={OPCIONES_DE_CONCLUSION}
        />

        <Textarea
          id="preeval-fundamento"
          label="Por qué se estima eso"
          rows={3}
          value={fundamento}
          onChange={(e) => setFundamento(e.target.value)}
          required
          // #280: la nota ya estaba, pero suelta; ahora se ata al campo (#276).
          aria-describedby="preeval-fundamento-minimo"
        />
        <p id="preeval-fundamento-minimo" className={propio.meta}>
          Al menos {MIN_FUNDAMENTO_PREEVALUACION} caracteres. Una estimación sin fundamento no se
          puede discutir, y lo que no se puede discutir no se puede corregir.
        </p>

        {/* RF-007. Los tres estados se escriben aquí; la lista los pinta. */}
        <fieldset className={mio.criterios}>
          <legend className={propio.meta}>
            Criterios, si los hay. Lo que no se haya comprobado se queda en
            «dudoso»: es lo que hace honesta la lista.
          </legend>
          {criterios.map((c, i) => (
            <div key={i} className={mio.criterio}>
              <Input
                id={`preeval-criterio-${i}`}
                label={`Criterio ${i + 1}`}
                value={c.label}
                onChange={(e) =>
                  setCriterios((prev) =>
                    prev.map((f, j) => (j === i ? { ...f, label: e.target.value } : f)),
                  )
                }
                placeholder="Inicio de actividades, tamaño de empresa…"
              />
              <Select
                id={`preeval-estado-${i}`}
                label={`Estado del criterio ${i + 1}`}
                value={c.status}
                onChange={(e) =>
                  setCriterios((prev) =>
                    prev.map((f, j) => (j === i ? { ...f, status: e.target.value } : f)),
                  )
                }
                options={OPCIONES_DE_ESTADO}
              />
              <Input
                id={`preeval-nota-${i}`}
                label={`Nota del criterio ${i + 1}`}
                value={c.note}
                onChange={(e) =>
                  setCriterios((prev) =>
                    prev.map((f, j) => (j === i ? { ...f, note: e.target.value } : f)),
                  )
                }
                placeholder="Opcional"
              />
            </div>
          ))}
          <div className={propio.acciones}>
            <Button
              type="button"
              variant="tertiary"
              onClick={() => setCriterios((prev) => [...prev, filaVacia()])}
            >
              Añadir criterio
            </Button>
          </div>
        </fieldset>

        <div className={propio.acciones}>
          <Button
            type="submit"
            disabled={guardando || !callId || fundamentoCorto}
            aria-describedby={fundamentoCorto ? 'preeval-fundamento-minimo' : undefined}
          >
            Registrar pre-evaluación (no vinculante)
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setAbierto(false);
              reiniciar();
            }}
          >
            Cancelar
          </Button>
        </div>
      </form>
    </div>
  );
}
