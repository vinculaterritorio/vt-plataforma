/**
 * VT-M12-RF-005 «Registrar proveedor, modelo y consumo cuando corresponda» — lo
 * que se REGISTRA, visto por quien paga.
 *
 * ─── Por qué existe ─────────────────────────────────────────────────────────
 *
 * El endpoint `GET /needs/ai/usage` devolvía el agregado desde el ciclo pasado y
 * no lo llamaba ninguna pantalla: el gasto en IA sólo se veía entrando a psql,
 * que para quien decide es no verlo. La mitad de escritura del requisito estaba
 * entera y la de lectura era un `curl`.
 *
 * ─── La decisión que gobierna esta tabla: NULL no es cero ───────────────────
 *
 * El registro guarda `total_tokens` en NULL cuando el proveedor no declara
 * consumo, y con `AI_PROVIDER=mock` eso es SIEMPRE. La suma de NULLs en
 * PostgreSQL es NULL, no 0, y el API la devuelve tal cual a propósito. Si esta
 * tabla pintara «0» en esa celda le estaría diciendo a quien paga que la IA no
 * cuesta nada —y la decisión que tomaría con ese dato es la contraria a la que
 * tomaría con el real—. Por eso:
 *
 *   · sin ningún dato declarado  →  «No informado», nunca un cero;
 *   · con parte declarada        →  la suma conocida MÁS cuántas llamadas
 *                                   quedaron fuera de ella;
 *   · con un cero de verdad      →  «0», que es un hecho distinto.
 *
 * ─── Por qué también se enseñan las caídas ──────────────────────────────────
 *
 * `outcome='no_disponible'` son llamadas que el proveedor no atendió, y también
 * son consumo: son la mitad de la respuesta a «¿conviene seguir pagando esto?».
 * Una tabla que sólo contara los aciertos haría parecer perfecto a un proveedor
 * que falla uno de cada tres.
 *
 * ─── Lo que NO hace ─────────────────────────────────────────────────────────
 *
 * No convierte tokens a dinero. El precio de un modelo cambia sin avisar y un
 * número calculado con el precio de hoy miente mañana; el servicio del API tomó
 * esa misma decisión y esta pantalla no la deshace por su cuenta.
 */

'use client';

import { useEffect, useState } from 'react';
import {
  listAiUsage,
  agruparPorAgente,
  latenciaMedia,
  type AiUsageByAgent,
} from '@/services/ai';
import styles from './NeedsList.module.css';
import propio from './ChallengeMatching.module.css';
import { Cargando } from './Cargando';

const numero = (n: number) => n.toLocaleString('es-CL');

/** Fecha y hora: el consumo se mira «desde cuándo», no sólo «qué día». */
const cuando = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString('es-CL', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
};

/**
 * La celda de tokens, que es donde se juega todo lo de la cabecera. Devuelve
 * texto, no número, porque «no informado» y «900 de 5 llamadas» no son números.
 */
function textoDeTokens(a: AiUsageByAgent): string {
  if (a.tokens === null) {
    return `No informado (${numero(a.calls)} ${a.calls === 1 ? 'llamada' : 'llamadas'})`;
  }
  if (a.callsWithoutTokens > 0) {
    return `${numero(a.tokens)} · parcial: ${numero(a.callsWithoutTokens)} sin informar`;
  }
  return numero(a.tokens);
}

function textoDeLatencia(a: AiUsageByAgent): string {
  const media = latenciaMedia(a);
  if (media === null) return 'No medida';
  const sinMedir =
    a.callsWithoutLatency > 0 ? ` · ${numero(a.callsWithoutLatency)} sin medir` : '';
  return `${numero(media)} ms${sinMedir}`;
}

export function AiUsagePanel() {
  const [filas, setFilas] = useState<AiUsageByAgent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        setFilas(agruparPorAgente(await listAiUsage()));
        setError(null);
      } catch (err) {
        // El mensaje del API explica la regla —quién puede mirar el registro—
        // mejor de lo que puede hacerlo esta pantalla, así que se muestra tal
        // cual y no se resume a «error».
        setError(
          err instanceof Error ? err.message : 'No se pudo leer el consumo de IA.',
        );
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) return <Cargando>Cargando consumo…</Cargando>;

  if (error) {
    return (
      <div className={styles.error} role="alert">
        {error}
      </div>
    );
  }

  if (filas.length === 0) {
    return (
      <p className={propio.aviso}>
        Todavía no se ha pedido ayuda a ningún agente desde esta organización. En
        cuanto se pida, cada llamada queda registrada aquí con su proveedor, su
        modelo y su desenlace.
      </p>
    );
  }

  return (
    <div className={styles.list}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Agente</th>
            <th scope="col">Llamadas</th>
            <th scope="col">Sin atender</th>
            <th scope="col">Tokens</th>
            <th scope="col">Latencia media</th>
            <th scope="col">Última vez</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((a) => (
            <tr
              key={a.agentCode ?? 'sin-agente'}
              data-testid={`consumo-${a.agentCode ?? 'sin-agente'}`}
            >
              <td data-label="Agente">
                {a.agentCode === null ? (
                  <>
                    <span className={propio.titulo}>Sin agente</span>
                    <span className={propio.meta}>
                      {/* Anteriores a la migración 0024. Atribuirlas a un agente
                          sería inventar de dónde salió el gasto. */}
                      Llamadas registradas antes de que existiera el catálogo de
                      agentes.
                    </span>
                  </>
                ) : (
                  <>
                    <span className={propio.titulo}>{a.agentName ?? a.agentCode}</span>
                    <span className={propio.meta}>
                      {/* El código sólo se repite abajo cuando arriba hay
                          NOMBRE. Sin esta condición, un API que todavía no
                          manda `agentName` —el servidor compartido sin
                          reiniciar, por ejemplo— pinta «AI-01AI-01», que se
                          lee como un dato corrupto y no como un nombre que
                          falta. Visto en el navegador, no leyendo. */}
                      {a.agentName !== null && a.agentName !== undefined
                        ? `${a.agentCode} · `
                        : ''}
                      {a.providers.join(', ')} · {a.models.join(', ')}
                    </span>
                  </>
                )}
              </td>
              <td data-label="Llamadas">
                <span data-testid="llamadas">{numero(a.calls)}</span>
              </td>
              <td data-label="Sin atender">
                <span data-testid="fallidas">{numero(a.failedCalls)}</span>
              </td>
              <td data-label="Tokens">
                <span data-testid="tokens">{textoDeTokens(a)}</span>
              </td>
              <td data-label="Latencia media">
                <span data-testid="latencia">{textoDeLatencia(a)}</span>
              </td>
              <td data-label="Última vez">{cuando(a.lastAt)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
