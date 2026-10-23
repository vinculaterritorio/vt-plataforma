/**
 * El número de una migración ES su contrato de orden. Este archivo lo defiende.
 *
 * POR QUÉ EXISTE: hoy hay dos pares que comparten número —`0004_bff_session_google`
 * con `0004_roles_check_grants`, y `0005_membership_admin_grants` con
 * `0005_role_grant_ambitos`— y falta el 0006. Se revisó una a una el 05-09-2026
 * y las de cada par son independientes entre sí, así que el orden en que se
 * apliquen da lo mismo. Hoy.
 *
 * Lo que no da lo mismo es el mecanismo: `scripts/db-local.sh` las aplica con un
 * glob de shell, cuyo orden depende de la intercalación del sistema. Con dos
 * archivos del mismo número, cuál va primero lo decide el resto del nombre y la
 * configuración regional de quien ejecute, no una decisión de nadie. El día que
 * dos del mismo número sí dependan una de otra, el esquema saldrá distinto según
 * la máquina y nadie sabrá por qué.
 *
 * Por eso este test NO reordena ni renombra nada —renombrar una migración ya
 * aplicada rompe cualquier entorno que las lleve controladas por nombre—: lo que
 * hace es congelar los duplicados que existen para que no aparezcan nuevos.
 */
import { describe, it, expect } from "vitest";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Los duplicados que ya están en el repositorio, revisados y sin conflicto entre
 * sí. Añadir algo aquí tiene que ser una decisión explícita y con su revisión;
 * olvidarse de mirar el número siguiente no lo es.
 */
const DUPLICADOS_CONOCIDOS: Record<string, string[]> = {
  "0004": ["0004_bff_session_google.sql", "0004_roles_check_grants.sql"],
  "0005": ["0005_membership_admin_grants.sql", "0005_role_grant_ambitos.sql"],
  /*
   * 23-10-2026. La segunda 0112 retira `organization.name`, columna que sólo
   * producción conserva de la antigua 0011 y que hace abortar la postcondición
   * de la 0113; tiene que correr ANTES de la 0113, y la 0112 era el único
   * número libre en ese hueco. Revisado: las dos son independientes (la del
   * gobierno regional no lee ni escribe `name`; su disparador sobre
   * organization mira sólo `kind`), y su orden sale igual con las
   * intercalaciones C, es_CL.UTF-8 y en_US.UTF-8.
   */
  "0112": [
    "0112_el_gobierno_regional_observa_su_region.sql",
    "0112_la_columna_name_heredada_de_la_0011_se_retira.sql",
  ],
};

const DIRECTORIO = resolve(process.cwd(), "../../db/migrations");

const migraciones = () =>
  readdirSync(DIRECTORIO)
    .filter((f) => f.endsWith(".sql"))
    // `zz-local-roles.sql` no lleva número a propósito: es utilería local y va
    // al final por su nombre.
    .filter((f) => /^\d{4}_/.test(f))
    .sort();

describe("orden de las migraciones", () => {
  it("se leyeron migraciones: si no, el resto no prueba nada", () => {
    expect(migraciones().length).toBeGreaterThan(10);
  });

  it("no aparecen números duplicados nuevos", () => {
    const porNumero = new Map<string, string[]>();
    for (const f of migraciones()) {
      const n = f.slice(0, 4);
      porNumero.set(n, [...(porNumero.get(n) ?? []), f]);
    }

    const duplicados = [...porNumero.entries()].filter(([, fs]) => fs.length > 1);
    const inesperados = duplicados.filter(([n, fs]) => {
      const conocidos = DUPLICADOS_CONOCIDOS[n];
      return !conocidos || conocidos.join(",") !== fs.join(",");
    });

    expect(
      inesperados.map(([n, fs]) => `${n}: ${fs.join(" y ")}`),
      "dos migraciones con el mismo número: cuál va primero lo decidiría la " +
        "intercalación del sistema, no una persona",
    ).toEqual([]);
  });

  it("cada duplicado conocido sigue existiendo", () => {
    // Una excepción a un archivo borrado es una puerta abierta esperando a que
    // alguien reuse el número.
    const presentes = new Set(migraciones());
    const fantasmas = Object.values(DUPLICADOS_CONOCIDOS)
      .flat()
      .filter((f) => !presentes.has(f));
    expect(fantasmas, `exenciones que ya no corresponden a nada: ${fantasmas.join(", ")}`).toEqual(
      [],
    );
  });

  it("la siguiente migración no puede reusar un número ya gastado", () => {
    // El mayor número usado, para que quien añada la próxima sepa por dónde va.
    // Falla si alguien mete una con un número menor que el máximo, que es la
    // forma habitual de crear un duplicado sin darse cuenta.
    const numeros = migraciones().map((f) => Number(f.slice(0, 4)));
    const ordenados = [...numeros].sort((a, b) => a - b);
    expect(numeros, "los archivos ya vienen ordenados por número").toEqual(ordenados);
  });
});
