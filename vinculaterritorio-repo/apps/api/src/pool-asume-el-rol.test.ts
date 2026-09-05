/**
 * Los DOS pools asumen el rol de ejecución. ADR-043, defensa en profundidad.
 *
 * En este repositorio hay dos pools de PostgreSQL. `apps/api/src/db/pool.ts`
 * hace `SET ROLE vt_app_runtime` al abrir cada conexión; el de `@vt/auth` no lo
 * hacía, y **siete controladores lo usan** —contexto, auditoría, documentos,
 * indicadores, organizaciones, membresías de administración y administración de
 * plataforma—.
 *
 * Lo que se pierde sin ese `SET ROLE` no es RLS: las tablas son de `vt_migrator`
 * y llevan `FORCE ROW LEVEL SECURITY`, y `vt_app` no es superusuario ni tiene
 * `BYPASSRLS`, así que las políticas se evalúan igual. Lo que se pierde es la
 * SEGUNDA barrera: el día que alguien conceda a `vt_app` un privilegio de más
 * —un `GRANT` apresurado, una migración con prisa—, esas siete rutas quedan sin
 * la red que las otras nueve sí tienen. El documento de estado lo llevaba
 * abierto como punto 8 desde el 31-08.
 *
 * Se comprueba lo que de verdad importa, que es el rol EFECTIVO de la conexión,
 * no que exista una línea de código: `current_user` es lo que PostgreSQL usa
 * para decidir permisos y políticas, y `session_user` sigue siendo el de login.
 * Un test que buscara la cadena "SET ROLE" en el archivo pasaría con la llamada
 * comentada.
 */
import { describe, it, expect, afterAll } from "vitest";
import { getPool, closePool } from "@vt/auth";
import { obtenerPool } from "./db/pool";

interface Identidad {
  current_user: string;
  session_user: string;
}

const ROL_ESPERADO = process.env.DATABASE_RUNTIME_ROLE?.trim() || "vt_app_runtime";

afterAll(async () => {
  await closePool();
});

async function identidad(consulta: (sql: string) => Promise<{ rows: Identidad[] }>) {
  const { rows } = await consulta("SELECT current_user, session_user");
  return rows[0]!;
}

describe("ADR-043 · toda conexión de la aplicación asume el rol de ejecución", () => {
  it("el pool de apps/api lo asume", async () => {
    const pool = obtenerPool();
    expect(pool, "sin DATABASE_URL no hay nada que medir").not.toBeNull();

    const quien = await identidad((sql) => pool!.query(sql) as never);

    expect(quien.current_user, "el rol efectivo no es el de ejecución").toBe(ROL_ESPERADO);
    expect(quien.session_user, "el rol de login cambió, y no debía").not.toBe(ROL_ESPERADO);
  });

  it("el pool de @vt/auth lo asume también, y lo usan siete controladores", async () => {
    const quien = await identidad((sql) => getPool().query(sql) as never);

    expect(quien.current_user, "el rol efectivo no es el de ejecución").toBe(ROL_ESPERADO);
    expect(quien.session_user, "el rol de login cambió, y no debía").not.toBe(ROL_ESPERADO);
  });

  it("una conexión con el rol asumido no puede hacer DDL", async () => {
    // El lado que debe fallar. No distingue este pool del otro —`vt_app` tampoco
    // puede hacer DDL—, pero sí comprueba lo que el rol asumido tiene prohibido:
    // sin esto, «current_user es vt_app_runtime» sería un nombre sin poderes
    // verificados, y un rol homónimo con privilegios de más se vería igual.
    await expect(
      getPool().query("CREATE TABLE si_esto_existe_el_rol_no_servia (x int)"),
    ).rejects.toThrow(/permission denied|permiso denegado/i);
  });
});
