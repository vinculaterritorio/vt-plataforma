/**
 * Aislar `platform_admin` sin llevarse por delante la base de desarrollo.
 *
 * ───────────────────────────────────────────────────────── POR QUÉ EXISTE ESTO
 *
 * Varias pruebas necesitan decidir QUIÉN administra la plataforma mientras
 * corren: no basta con insertar a quien les interesa, porque el caso que prueban
 * suele ser «a este OTRO se le deniega», y eso exige que ese otro no sea
 * administrador. De ahí el `DELETE FROM platform_admin` sin `WHERE`.
 *
 * El problema es lo que pasaba después. `incidentes-http.test.ts` y
 * `platform-admin-degrada.test.ts` borraban la tabla entera y NO reponían nada,
 * contra la base de desarrollo compartida y con el rol migrador. Correr la suite
 * revocaba la administración de plataforma de quien la tuviera — medido el
 * 16-09-2026: `select count(*) from platform_admin` devolvía **0** después de una
 * corrida, con la migración 0052 habiéndola sembrado. Quien la tenía se entera
 * cuando una pantalla deja de responderle, no cuando corre la suite (#149).
 *
 * Y hay un daño peor que el rojo: otra prueba puede ponerse VERDE por el desorden
 * que deja ésta, y quien la lea concluirá que el permiso se comprueba cuando no.
 *
 * ────────────────────────────────────────────────────────────── EL CANDADO
 *
 * El mismo `pg_advisory_lock(909001)` que ya usaban `openapi-contract-smoke` y
 * `platform-admin-pendiente`, de donde sale este patrón. Es lo que impide que dos
 * ficheros que corren a la vez capturen el estado del otro y lo repongan como si
 * fuera el original. El candado se toma al aislar y se suelta al restaurar: entre
 * medias, nadie más toca la tabla.
 */

import { disparadorSinReclamoEncendido, plantarReclamoAnterior } from "./reclamo-anterior";

/** Lo mínimo que se le pide a un cliente de pg: no obliga a `Pool` ni a un envoltorio. */
interface EjecutorSql {
  query(texto: string, valores?: unknown[]): Promise<{ rows: unknown[] }>;
}

interface FilaAdmin {
  vt_identity_id: string;
  granted_at: Date;
  /** 0076: quién otorgó y por qué vía. Se reponen: borrarlos sería perder el rastro. */
  granted_by: string | null;
  origen: string | null;
}

/** El mismo número que ya usaban las dos suites que lo hacían bien. */
const CANDADO = 909001;

/**
 * Deja `platform_admin` con exactamente `administradores` dentro y devuelve la
 * función que la repone como estaba. Llámala SIEMPRE en `afterAll`, dentro de un
 * `finally` si la limpieza puede lanzar: si no se llama, el candado queda tomado
 * y la siguiente suite se bloquea esperándolo.
 */
export async function aislarPlatformAdmin(
  migrador: EjecutorSql,
  administradores: readonly string[],
): Promise<() => Promise<void>> {
  await migrador.query(`SELECT pg_advisory_lock($1)`, [CANDADO]);

  let previas: FilaAdmin[];
  try {
    previas = (
      await migrador.query(`SELECT vt_identity_id, granted_at, granted_by, origen FROM platform_admin`)
    ).rows as FilaAdmin[];
    await migrador.query(`DELETE FROM platform_admin`);
    for (const identidad of administradores) {
      await migrador.query(
        `INSERT INTO platform_admin (vt_identity_id) VALUES ($1)
         ON CONFLICT (vt_identity_id) DO NOTHING`,
        [identidad],
      );
    }
  } catch (error) {
    // Si el aislamiento falla a medias, soltar el candado o nadie más avanza.
    await migrador.query(`SELECT pg_advisory_unlock($1)`, [CANDADO]);
    throw error;
  }

  return async () => {
    try {
      await migrador.query(`DELETE FROM platform_admin`);
      /*
       * 0087 (#342): la base ya no deja NACER una fila `origen = 'reclamo'`, y
       * reponer es insertar. Una fila reclamada antes de #346 —puede haberlas en
       * una base de desarrollo o en una copia de producción— se repone por el
       * único camino que lo permite, con el disparador apagado dentro de la
       * misma sentencia (`pruebas/reclamo-anterior.ts`). Sin esto la suite le
       * quitaría la plataforma a quien la reclamó, que es el daño de #149 por
       * otra puerta. En una base sin la 0087 no hay disparador y entra tal cual.
       */
      const conLaBarrera = await disparadorSinReclamoEncendido(migrador);
      for (const fila of previas) {
        if (conLaBarrera && fila.origen === "reclamo") {
          await plantarReclamoAnterior(migrador, String(fila.vt_identity_id), new Date(fila.granted_at));
          continue;
        }
        await migrador.query(
          `INSERT INTO platform_admin (vt_identity_id, granted_at, granted_by, origen)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (vt_identity_id) DO NOTHING`,
          [fila.vt_identity_id, fila.granted_at, fila.granted_by, fila.origen],
        );
      }
    } finally {
      await migrador.query(`SELECT pg_advisory_unlock($1)`, [CANDADO]);
    }
  };
}
