/**
 * Ningún fichero de prueba deja apagada la segunda barrera de #333.
 *
 * `plantarAnteriorALaRegla` apaga dos disparadores de la migración 0085 dentro
 * de una transacción y los vuelve a encender antes de confirmar. Si alguna vez
 * alguien lo hiciera FUERA de una transacción —o copiara el `DISABLE TRIGGER`
 * a mano en un fixture— y la prueba muriera a medias, la base quedaría sin la
 * barrera y todas las pruebas que vinieran después medirían un producto que no
 * es el que se despliega: en verde.
 *
 * Esto corre como `setupFile` de vitest: su `afterAll` se registra antes que
 * los del fichero, así que se ejecuta el ÚLTIMO, cuando el fichero ya limpió lo
 * suyo. Si encuentra un disparador apagado, el fichero que lo dejó así se pone
 * en rojo con su nombre, que es donde hay que mirar.
 *
 * No juzga una base que no puede leer ni una que todavía no tiene la 0085: eso
 * lo mide `pnpm preflight` (paso `esquema`). Sólo falla cuando PUEDE mirar y lo
 * que ve es un disparador que existe y está apagado.
 */
import { afterAll } from "vitest";
import { Pool } from "pg";
import { disparadoresDeLaReglaApagados } from "./anterior-a-la-regla";

afterAll(async () => {
  const url = process.env.DATABASE_MIGRATION_URL ?? process.env.DATABASE_URL;
  if (!url) return;
  const pool = new Pool({ connectionString: url, max: 1 });
  let apagados: string[];
  try {
    apagados = await disparadoresDeLaReglaApagados(pool);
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
});
