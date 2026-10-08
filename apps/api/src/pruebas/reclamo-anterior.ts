/**
 * Plantar, en un fixture, una fila de `platform_admin` RECLAMADA antes de #346.
 *
 * ─────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * Desde la migración 0087 la base no deja NACER una fila con
 * `origen = 'reclamo'`: el reclamo de la plataforma se retiró del producto en
 * #346 y el disparador `platform_admin_sin_reclamo_nuevo` lo rechaza venga de
 * quien venga, también del dueño de la tabla.
 *
 * Pero no corrige ni borra las que ya existieran, y en producción puede
 * haberlas: quien reclamó la plataforma antes de #346 sigue administrándola.
 * El producto tiene que seguir funcionando con ellas —se leen, se actualizan en
 * lo demás, se retiran— y eso sólo se puede probar con una fila así. Aquí está
 * la única forma legítima de conseguirla, y sirve para dos cosas:
 *
 *   · la prueba que mide que una fila reclamada anterior sigue valiendo;
 *   · `aislarPlatformAdmin`, que vacía la tabla y la REPONE al terminar: sin
 *     esto, reponer una fila reclamada de una base de desarrollo fallaría y la
 *     suite le quitaría la plataforma a quien la tenía (#149).
 *
 * ─────────────────────────────────────────────────────────────── QUÉ HACE
 *
 * UNA sentencia —un bloque `DO`—, y por tanto una transacción: apaga el
 * disparador, inserta la fila y lo vuelve a encender. Nadie más ve el
 * disparador apagado: el cambio de catálogo no es visible fuera hasta que la
 * sentencia termina, y para entonces ya está encendido. Si el INSERT lanza,
 * todo se deshace, apagado incluido. Va en una sola sentencia y no en
 * `BEGIN … COMMIT` para que valga con cualquier ejecutor —un `Pool` puede dar
 * una conexión distinta en cada `query`—.
 *
 * Un bloque `DO` no admite parámetros, así que los tres valores se escriben en
 * el texto. Sólo se aceptan con forma estricta —dos uuid y un instante ISO— y
 * no vienen de ninguna petición: salen de la base o de constantes de prueba.
 *
 * ──────────────────────────────────────────────────── LO QUE NO ES, Y NO SERÁ
 *
 * No es una forma de dar la plataforma por reclamo desde la aplicación:
 * `DISABLE TRIGGER` exige ser dueño de la tabla, y el rol con el que corre el
 * API no lo es ni puede insertar en ella (0087). Tampoco es para sentar a
 * alguien en una prueba: para eso basta `INSERT INTO platform_admin
 * (vt_identity_id)` con el rol migrador, que no lleva origen.
 */

/** Lo mínimo que se le pide a un cliente de pg. */
interface EjecutorSql {
  query(texto: string, valores?: unknown[]): Promise<{ rows: unknown[] }>;
}

export const TABLA_DE_PLATAFORMA = "platform_admin";
export const DISPARADOR_SIN_RECLAMO = "platform_admin_sin_reclamo_nuevo";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INSTANTE_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/**
 * Inserta una fila `origen = 'reclamo'` a nombre de `vtIdentityId` —un reclamo
 * es siempre propio: `granted_by` es la misma identidad (CHECK de la 0076)—.
 * `migrador` tiene que conectarse como dueño de la tabla (`DATABASE_MIGRATION_URL`).
 * Si la identidad ya tiene fila, no hace nada.
 */
export async function plantarReclamoAnterior(
  migrador: EjecutorSql,
  vtIdentityId: string,
  grantedAt: Date = new Date(),
): Promise<void> {
  const instante = grantedAt.toISOString();
  if (!UUID.test(vtIdentityId) || !INSTANTE_ISO.test(instante)) {
    throw new Error("plantarReclamoAnterior: la identidad no es un uuid o la fecha no es un instante");
  }
  await migrador.query(
    `DO $reclamo_anterior$
     BEGIN
       ALTER TABLE ${TABLA_DE_PLATAFORMA} DISABLE TRIGGER ${DISPARADOR_SIN_RECLAMO};
       INSERT INTO ${TABLA_DE_PLATAFORMA} (vt_identity_id, granted_at, granted_by, origen)
       VALUES ('${vtIdentityId}'::uuid, '${instante}'::timestamptz, '${vtIdentityId}'::uuid, 'reclamo')
       ON CONFLICT (vt_identity_id) DO NOTHING;
       ALTER TABLE ${TABLA_DE_PLATAFORMA} ENABLE TRIGGER ${DISPARADOR_SIN_RECLAMO};
     END
     $reclamo_anterior$`,
  );
}

/**
 * ¿Existe el disparador de la 0087 y está APAGADO? Lo llama, al terminar cada
 * fichero de prueba del API, `pruebas/disparadores-encendidos.ts`.
 *
 * No cuenta como apagado uno que no existe: una base sin la 0087 no es una base
 * con la barrera apagada, es una base sin migrar, y eso lo mide el preflight.
 */
export async function disparadorSinReclamoApagado(migrador: EjecutorSql): Promise<boolean> {
  const res = await migrador.query(
    `SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
      WHERE c.relname = $1 AND t.tgname = $2 AND NOT t.tgisinternal AND t.tgenabled <> 'O'`,
    [TABLA_DE_PLATAFORMA, DISPARADOR_SIN_RECLAMO],
  );
  return res.rows.length > 0;
}

/** ¿Está instalado y encendido? Para la prueba que quiera afirmarlo después de plantar. */
export async function disparadorSinReclamoEncendido(migrador: EjecutorSql): Promise<boolean> {
  const res = await migrador.query(
    `SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
      WHERE c.relname = $1 AND t.tgname = $2 AND NOT t.tgisinternal AND t.tgenabled = 'O'`,
    [TABLA_DE_PLATAFORMA, DISPARADOR_SIN_RECLAMO],
  );
  return res.rows.length === 1;
}
