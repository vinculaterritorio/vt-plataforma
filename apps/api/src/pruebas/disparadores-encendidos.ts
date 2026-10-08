/**
 * Ningún fichero de prueba deja apagada una barrera de la base.
 *
 * Dos ayudantes de fixture apagan disparadores dentro de una transacción y los
 * vuelven a encender antes de confirmar:
 *
 *   · `plantarAnteriorALaRegla` — dos de la migración 0085 (#333, «rol y tipo
 *     van atados»);
 *   · `plantarReclamoAnterior` — el de la 0087 (#342, «la plataforma no se
 *     reclama»).
 *
 * Si alguna vez alguien lo hiciera FUERA de una transacción —o copiara el
 * `DISABLE TRIGGER` a mano en un fixture— y la prueba muriera a medias, la base
 * quedaría sin la barrera y todas las pruebas que vinieran después medirían un
 * producto que no es el que se despliega: en verde.
 *
 * Esto corre como `setupFile` de vitest: su `afterAll` se registra antes que
 * los del fichero, así que se ejecuta el ÚLTIMO, cuando el fichero ya limpió lo
 * suyo. Si encuentra un disparador apagado, el fichero que lo dejó así se pone
 * en rojo con su nombre, que es donde hay que mirar.
 *
 * No juzga una base que no puede leer ni una que todavía no tiene la migración:
 * eso lo mide `pnpm preflight` (paso `esquema`). Sólo falla cuando PUEDE mirar
 * y lo que ve es un disparador que existe y está apagado.
 */
import { afterAll } from "vitest";
import { Pool } from "pg";
import { disparadoresDeLaReglaApagados } from "./anterior-a-la-regla";
import { DISPARADOR_SIN_RECLAMO, TABLA_DE_PLATAFORMA, disparadorSinReclamoApagado } from "./reclamo-anterior";

afterAll(async () => {
  const url = process.env.DATABASE_MIGRATION_URL ?? process.env.DATABASE_URL;
  if (!url) return;
  const pool = new Pool({ connectionString: url, max: 1 });
  let apagados: string[];
  let reclamoApagado: boolean;
  try {
    apagados = await disparadoresDeLaReglaApagados(pool);
    reclamoApagado = await disparadorSinReclamoApagado(pool);
  } catch {
    // Base inalcanzable: las pruebas que la usan ya lo dicen por su cuenta.
    return;
  } finally {
    await pool.end().catch(() => undefined);
  }
  if (apagados.length > 0) {
    throw new Error(
      `Este fichero dejó APAGADO ${apagados.join(", ")} (migración 0085, #333). ` +
        "La base ya no impone «rol y tipo van atados»: enciéndelo " +
        "(ALTER TABLE … ENABLE TRIGGER …) y planta las filas anteriores a la regla con " +
        "`plantarAnteriorALaRegla`, que lo apaga y lo enciende en la misma transacción.",
    );
  }
  if (reclamoApagado) {
    throw new Error(
      `Este fichero dejó APAGADO ${TABLA_DE_PLATAFORMA}.${DISPARADOR_SIN_RECLAMO} (migración 0087, #342). ` +
        "La base vuelve a admitir un otorgamiento de plataforma por reclamo: enciéndelo " +
        "(ALTER TABLE … ENABLE TRIGGER …) y planta las filas reclamadas antes de #346 con " +
        "`plantarReclamoAnterior`, que lo apaga y lo enciende en la misma sentencia.",
    );
  }
});
