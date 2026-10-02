/**
 * Paso 2 de la ficha de necesidad: «Revisa con el asistente» (S-006, HITL).
 *
 * El botón de pedir asistencia y su resultado viven JUNTOS, en este paso. Antes
 * el botón estaba al pie del formulario y el resultado en una barra lateral:
 * medido el 01-10-2026 a 1440 px, el botón en y=784 y las sugerencias en y=338.
 *
 * Cada clase de sugerencia se pinta como lo que es, no las cuatro como tarjetas
 * iguales con su textarea:
 *   · redacción (va a un campo de la necesidad) → UNA comparación con lo actual;
 *   · antecedentes que faltan y capacidades (no van a ningún campo) → listas;
 *   · objetivo (va al desafío) → un textarea que viaja al paso 3.
 *
 * Reglas del producto que este componente sostiene:
 *   · original y sugerencia se distinguen por superficie, borde y subrayado
 *     punteado, no sólo por color;
 *   · nada se incorpora sin acción explícita;
 *   · «Aplicar» manda el texto tal como quedó tras la edición de la persona.
 *
 * Úsalo cuando: quien mira la necesidad tiene `need.update` y la necesidad
 * admite cambios. No lo uses para: necesidades convertidas o archivadas, ni
 * para roles sin ese permiso (el servidor responde 403).
 */

'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Textarea } from '@vt/ui';
import {
  applySuggestion,
  getNeedSuggestions,
  requestAiSuggestions,
  type AiSuggestion,
  type CampoDeNecesidad,
  type Need,
} from '@/services/needs';
import { esConflictoDeVersion } from '@/services/conflicto-de-version';
import styles from './NeedAssistant.module.css';

export const CLASE_ANTECEDENTE = 'Antecedente faltante';
export const CLASE_CAPACIDAD = 'Capacidad potencialmente necesaria';

const NOMBRE_DEL_CAMPO: Record<CampoDeNecesidad, string> = {
  title: 'título',
  description: 'descripción',
  territory: 'territorio',
};

const CAIDA_POR_DEFECTO =
  'La asistencia de IA no está disponible ahora. Puedes seguir trabajando y guardar con normalidad.';

export interface NeedAssistantProps {
  needId: string;
  /**
   * B-06 (#316). La `version` de la necesidad que la ficha tiene leída. Aplicar
   * una sugerencia reemplaza un campo entero, así que viaja como precondición:
   * si otra persona guardó entretanto, el servidor no la aplica.
   */
  version?: number;
  /**
   * El servidor rechazó aplicar porque la necesidad cambió. El aviso —y la
   * salida: leer la versión vigente sin perder lo escrito— es de la ficha.
   */
  onConflicto?: () => void;
  /** Cambia al conmutar de contexto: las sugerencias de otra membresía se olvidan. */
  claveDeContexto: string;
  /** Lo que hay AHORA en el formulario, para comparar con la propuesta. */
  valoresActuales: Record<CampoDeNecesidad, string>;
  /** Guarda lo pendiente antes de pedir. `false` cancela la petición. */
  antesDePedir: () => Promise<boolean>;
  /** La sugerencia ya se aplicó en el servidor: el formulario debe mostrarla. */
  onAplicada: (_campo: CampoDeNecesidad, _texto: string, _necesidad?: Need) => void;
  /** El objetivo viaja al paso 3. No se guarda en la necesidad. */
  onObjetivo: (_texto: string) => void;
  /** Algo quedó en el historial (pedir, aplicar, descartar). */
  onMovimiento?: () => void;
  /** Viene de «Guardar y revisar con el asistente»: pide al llegar. */
  pedirAlMontar?: boolean;
}

const pendiente = (s: AiSuggestion) => s.disposition === null || s.disposition === undefined;

const campoDeNecesidad = (s: AiSuggestion): CampoDeNecesidad | null =>
  s.destino?.entidad === 'need' ? s.destino.campo : s.destino ? null : s.field;

const esObjetivo = (s: AiSuggestion) =>
  s.destino?.entidad === 'challenge' && s.destino.campo === 'objective';

/** Para el nombre accesible de «Descartar»: de cuál se trata, sin leer el párrafo entero. */
const corto = (texto: string) => (texto.length > 60 ? `${texto.slice(0, 60)}…` : texto);

export function NeedAssistant({
  needId,
  version,
  onConflicto,
  claveDeContexto,
  valoresActuales,
  antesDePedir,
  onAplicada,
  onObjetivo,
  onMovimiento,
  pedirAlMontar = false,
}: NeedAssistantProps) {
  const [sugerencias, setSugerencias] = useState<AiSuggestion[]>([]);
  /** Hubo sugerencias alguna vez: distingue «aún no pides» de «ya dispusiste todas». */
  const [huboSugerencias, setHuboSugerencias] = useState(false);
  const [recuperadas, setRecuperadas] = useState(false);
  const [pidiendo, setPidiendo] = useState(false);
  const [ocupada, setOcupada] = useState<string | null>(null);
  const [caida, setCaida] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [editando, setEditando] = useState<Record<string, boolean>>({});
  const [ediciones, setEdiciones] = useState<Record<string, string>>({});
  const yaPidioAlMontar = useRef(false);

  /*
   * Al cargar la ficha se recuperan las sugerencias vigentes. Antes vivían sólo
   * en el estado de React y recargar la página las perdía.
   *
   * Si la ruta falla, la ficha sigue: sin sugerencias recuperadas se puede pedir
   * de nuevo, y un error aquí no debe tapar el formulario.
   */
  useEffect(() => {
    let vigente = true;
    setSugerencias([]);
    setHuboSugerencias(false);
    setRecuperadas(false);
    setEditando({});
    setEdiciones({});
    setCaida(null);
    setError(null);
    setAviso(null);
    getNeedSuggestions(needId)
      .then((res) => {
        if (!vigente) return;
        const todas = res?.suggestions ?? [];
        setSugerencias(todas.filter(pendiente));
        setHuboSugerencias(todas.length > 0);
      })
      .catch(() => {
        /* se puede pedir de nuevo; no se inventa un estado */
      })
      .finally(() => {
        if (vigente) setRecuperadas(true);
      });
    return () => {
      vigente = false;
    };
  }, [needId, claveDeContexto]);

  const pedir = useCallback(async () => {
    setPidiendo(true);
    setCaida(null);
    setError(null);
    setAviso(null);
    try {
      if (!(await antesDePedir())) return;
      const res = await requestAiSuggestions(needId);
      const nuevas = (res?.suggestions ?? []).filter(pendiente);
      setSugerencias(nuevas);
      setHuboSugerencias(true);
      setEditando({});
      setEdiciones({});
      setAviso(
        nuevas.length === 0
          ? 'El asistente no encontró nada que proponer para este texto.'
          : nuevas.length === 1
            ? 'El asistente dejó 1 sugerencia. Nada cambia hasta que tú la apliques.'
            : `El asistente dejó ${nuevas.length} sugerencias. Nada cambia hasta que tú las apliques.`,
      );
      onMovimiento?.();
    } catch (err) {
      const e = err as { code?: string; status?: number; message?: string };
      if (e.code === 'VT_AI_PROVIDER_UNAVAILABLE' || e.status === 503) {
        setCaida(e.message || CAIDA_POR_DEFECTO);
      } else {
        setError(
          e.message || 'No se pudo pedir la revisión. Puedes seguir guardando el borrador.',
        );
      }
    } finally {
      setPidiendo(false);
    }
  }, [antesDePedir, needId, onMovimiento]);

  useEffect(() => {
    if (!pedirAlMontar || !recuperadas || yaPidioAlMontar.current) return;
    yaPidioAlMontar.current = true;
    if (sugerencias.length === 0) void pedir();
  }, [pedirAlMontar, recuperadas, sugerencias.length, pedir]);

  const quitar = (id: string) =>
    setSugerencias((prev) => prev.filter((x) => x.suggestionId !== id));

  async function aplicar(s: AiSuggestion, campo: CampoDeNecesidad) {
    const finalText = editando[s.suggestionId] ? (ediciones[s.suggestionId] ?? s.text) : s.text;
    const disposition = finalText === s.text ? 'applied' : 'applied_edited';
    setOcupada(s.suggestionId);
    setError(null);
    try {
      const necesidad = await applySuggestion(
        needId,
        s.suggestionId,
        finalText,
        disposition,
        version,
      );
      quitar(s.suggestionId);
      onAplicada(campo, finalText, necesidad);
      setAviso(
        disposition === 'applied_edited'
          ? `Sugerencia aplicada con tu edición: cambió la ${NOMBRE_DEL_CAMPO[campo]} del paso 1. El texto original se conserva.`
          : `Sugerencia aplicada: cambió la ${NOMBRE_DEL_CAMPO[campo]} del paso 1. El texto original se conserva.`,
      );
      onMovimiento?.();
    } catch (err) {
      // La sugerencia NO se aplicó y sigue en la lista: se podrá aplicar tras
      // leer la versión vigente. El aviso lo pinta la ficha, con el foco.
      if (onConflicto && esConflictoDeVersion(err)) {
        onConflicto();
        return;
      }
      setError(err instanceof Error ? err.message : 'No se pudo aplicar la sugerencia.');
    } finally {
      setOcupada(null);
    }
  }

  async function descartar(s: AiSuggestion, dicho: string) {
    setOcupada(s.suggestionId);
    setError(null);
    try {
      await applySuggestion(needId, s.suggestionId, s.text, 'discarded');
      quitar(s.suggestionId);
      setAviso(dicho);
      onMovimiento?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo descartar la sugerencia.');
    } finally {
      setOcupada(null);
    }
  }

  const aplicables = sugerencias.flatMap((s) => {
    const campo = campoDeNecesidad(s);
    return campo ? [{ s, campo }] : [];
  });
  const objetivo = sugerencias.find(esObjetivo) ?? null;
  const orientativas = sugerencias.filter((s) => !campoDeNecesidad(s) && !esObjetivo(s));
  const faltantes = orientativas.filter((s) => s.kind === CLASE_ANTECEDENTE);
  const capacidades = orientativas.filter((s) => s.kind === CLASE_CAPACIDAD);
  const otras = orientativas.filter(
    (s) => s.kind !== CLASE_ANTECEDENTE && s.kind !== CLASE_CAPACIDAD,
  );

  const lista = (
    items: AiSuggestion[],
    rotuloDelBoton: string,
    dicho: string,
    conClase = false,
  ) => (
    <ul className={styles.lista}>
      {items.map((s) => (
        <li key={s.suggestionId} className={styles.item}>
          <span className={styles.itemTexto}>
            {conClase && <strong>{s.kind}: </strong>}
            {s.text}
          </span>
          <Button
            type="button"
            variant="tertiary"
            size="compact"
            disabled={ocupada === s.suggestionId}
            aria-label={`${rotuloDelBoton}: ${corto(s.text)}`}
            onClick={() => void descartar(s, dicho)}
          >
            {rotuloDelBoton}
          </Button>
        </li>
      ))}
    </ul>
  );

  return (
    <section className={styles.paso} aria-labelledby="paso-asistente" aria-busy={pidiendo}>
      <h2 id="paso-asistente" className={styles.titulo}>
        <span className={styles.numero}>Paso 2</span> Revisa con el asistente
      </h2>
      <p className={styles.intro}>
        El asistente lee el título, la descripción y los documentos adjuntos de esta
        necesidad —y nada más— y propone una redacción, lo que falta precisar y un
        objetivo. Nada cambia sin que tú lo apliques.
      </p>

      <div className={styles.pedir}>
        <Button type="button" onClick={() => void pedir()} loading={pidiendo}>
          {huboSugerencias ? 'Pedir una nueva revisión' : 'Pedir revisión al asistente'}
        </Button>
        <p className={styles.nota}>
          Si tienes cambios sin guardar, se guardan antes como borrador.
        </p>
      </div>

      {/*
        * Sólo existe cuando dice algo, igual que el aviso de la ficha: una región
        * `status` vacía y permanente sería una segunda región sin contenido en `main`.
        */}
      {(pidiendo || aviso) && (
        <p className={styles.estado} role="status">
          {pidiendo
            ? 'El asistente está leyendo el texto y los adjuntos de esta necesidad…'
            : aviso}
        </p>
      )}

      {caida && (
        <Alert
          variant="warning"
          role="status"
          headingLevel={3}
          title="El asistente no está disponible ahora"
          description={caida}
        />
      )}
      {error && (
        <Alert variant="danger" headingLevel={3} title="No se pudo completar" description={error} />
      )}

      {aplicables.map(({ s, campo }) => {
        const enEdicion = Boolean(editando[s.suggestionId]);
        const actual = valoresActuales[campo];
        const esDescripcion = campo === 'description';
        return (
          <article
            key={s.suggestionId}
            className={styles.bloque}
            aria-labelledby={`titulo-${s.suggestionId}`}
          >
            <h3 id={`titulo-${s.suggestionId}`} className={styles.subtitulo}>
              {esDescripcion ? 'Redacción propuesta' : `Propuesta para el ${NOMBRE_DEL_CAMPO[campo]}`}
            </h3>
            <div className={styles.comparacion}>
              <div className={styles.actual}>
                <p className={styles.rotulo}>
                  {esDescripcion ? 'Tu descripción actual' : `Tu ${NOMBRE_DEL_CAMPO[campo]} actual`}
                </p>
                <p className={styles.texto}>
                  {actual.trim() ? actual : 'Aún no has escrito nada aquí.'}
                </p>
              </div>
              <div className={styles.sugerida}>
                <p className={styles.rotuloIa}>Propuesta del asistente</p>
                <p id={`propuesta-${s.suggestionId}`} className={styles.textoSugerido}>
                  {s.text}
                </p>
              </div>
            </div>
            {enEdicion && (
              <Textarea
                id={`edit-${s.suggestionId}`}
                label="Tu edición de la propuesta"
                helpText="Se aplica este texto, tal como lo dejes."
                rows={6}
                value={ediciones[s.suggestionId] ?? s.text}
                className={styles.edicion}
                onChange={(e) =>
                  setEdiciones((prev) => ({ ...prev, [s.suggestionId]: e.target.value }))
                }
              />
            )}
            <div className={styles.acciones}>
              <Button
                type="button"
                disabled={ocupada === s.suggestionId}
                onClick={() => void aplicar(s, campo)}
              >
                {enEdicion ? 'Aplicar con mi edición' : 'Aplicar'}
              </Button>
              {enEdicion ? (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    setEditando((prev) => ({ ...prev, [s.suggestionId]: false }))
                  }
                >
                  Cancelar la edición
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setEditando((prev) => ({ ...prev, [s.suggestionId]: true }))}
                >
                  Editar antes de aplicar
                </Button>
              )}
              <Button
                type="button"
                variant="tertiary"
                disabled={ocupada === s.suggestionId}
                aria-label="Descartar la propuesta del asistente"
                onClick={() => void descartar(s, 'Propuesta descartada. Tu texto no cambió.')}
              >
                Descartar
              </Button>
            </div>
          </article>
        );
      })}

      {faltantes.length > 0 && (
        <div className={styles.bloque} role="group" aria-labelledby="asistente-faltantes">
          <h3 id="asistente-faltantes" className={styles.subtitulo}>
            Te falta precisar
          </h3>
          <p className={styles.nota}>
            No se escriben en ningún campo: úsalos para completar tu descripción.
          </p>
          {lista(faltantes, 'Ya lo tengo', 'Antecedente marcado como resuelto.')}
        </div>
      )}

      {capacidades.length > 0 && (
        <div className={styles.bloque} role="group" aria-labelledby="asistente-capacidades">
          <h3 id="asistente-capacidades" className={styles.subtitulo}>
            Capacidades que podrían hacer falta
          </h3>
          <p className={styles.nota}>
            Es orientación para cuando busques con quién trabajar. No se guarda en la necesidad.
          </p>
          {lista(capacidades, 'Descartar', 'Capacidad descartada.')}
        </div>
      )}

      {otras.length > 0 && (
        <div className={styles.bloque} role="group" aria-labelledby="asistente-otras">
          <h3 id="asistente-otras" className={styles.subtitulo}>
            Otras observaciones
          </h3>
          {lista(otras, 'Descartar', 'Observación descartada.', true)}
        </div>
      )}

      {objetivo && (
        <div className={styles.bloque} role="group" aria-labelledby="asistente-objetivo">
          <h3 id="asistente-objetivo" className={styles.subtitulo}>
            Objetivo para el desafío
          </h3>
          <Textarea
            id={`objetivo-${objetivo.suggestionId}`}
            label="Objetivo propuesto (puedes editarlo)"
            helpText="No se guarda en la necesidad: viaja al paso 3 y se guarda cuando conviertas."
            rows={3}
            value={ediciones[objetivo.suggestionId] ?? objetivo.text}
            className={styles.edicion}
            onChange={(e) =>
              setEdiciones((prev) => ({ ...prev, [objetivo.suggestionId]: e.target.value }))
            }
          />
          <div className={styles.acciones}>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                /*
                 * NO llama al API: no hay nada que guardar todavía. El desafío no
                 * existe hasta que la persona convierta, y escribir esto en la
                 * necesidad sería meterlo en el campo equivocado.
                 */
                onObjetivo(ediciones[objetivo.suggestionId] ?? objetivo.text);
                setAviso(
                  'Objetivo llevado al paso 3, «Convierte en desafío». Todavía no se guarda nada.',
                );
              }}
            >
              Usar en el desafío
            </Button>
            <Button
              type="button"
              variant="tertiary"
              disabled={ocupada === objetivo.suggestionId}
              aria-label="Descartar el objetivo propuesto"
              onClick={() => void descartar(objetivo, 'Objetivo descartado.')}
            >
              Descartar
            </Button>
          </div>
        </div>
      )}

      {recuperadas && !pidiendo && huboSugerencias && sugerencias.length === 0 && (
        <p className={styles.nota}>
          No quedan sugerencias por revisar. Si cambias la descripción o adjuntas un
          documento, puedes pedir una nueva revisión.
        </p>
      )}
    </section>
  );
}
