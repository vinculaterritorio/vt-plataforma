/**
 * El predicado de actor (#327; lo reutiliza #332): rol y tipo ATADOS (I-4).
 *
 * No toca la base. Lo que mide es que cada actor se reconoce por los DOS datos,
 * que ninguna combinación suelta lo activa, y —lo que más importa para quien lo
 * reutilice— que el gobierno regional y la Secretaría Técnica, que llevan el
 * MISMO rol, sólo se separan por el tipo de organización.
 *
 * Este fichero NO depende de la decisión de compartir necesidades (I-5, I-6):
 * vale pase lo que pase.
 */
import { describe, it, expect } from "vitest";
import {
  ROL_POR_TIPO_DE_ORGANIZACION,
  TIPOS_DE_ORGANIZACION,
  type RequestContext,
} from "@vt/contracts";
import { esEmpresa, esGobiernoRegional, esOrganismoDelEstado, esSecretariaTecnica, esUniversidad } from "./actor";
import { leeNecesidadesConvertidasDeSuRegion } from "../modules/needs/lectura-de-la-region";

const ROLES = ["representante_empresarial", "gestor_institucional", "gestor_regional"] as const;

const ctx = (over: Partial<RequestContext>): RequestContext => ({
  requestId: "r",
  correlationId: "c",
  identityId: "00000000-0000-4000-8000-0000000000aa",
  membershipId: "00000000-0000-4000-8000-0000000000bb",
  organizationId: "00000000-0000-4000-8000-0000000000cc",
  role: "",
  scope: [],
  ...over,
});

const PREDICADOS = {
  empresa: esEmpresa,
  universidad: esUniversidad,
  operador: esSecretariaTecnica,
  estado: esOrganismoDelEstado,
} as const;

describe("common/actor — el predicado de actor, en un solo sitio", () => {
  it("cada actor se reconoce con el rol de SU tipo, y sólo uno de los cuatro predicados responde", () => {
    // Los cuatro predicados existen porque un COMPORTAMIENTO los pidió (ST
    // revisa, el Estado observa…). `territorial` (#005, 0118) todavía no:
    // hasta que una conducta lo nombre, no es ninguno de los cuatro — igual
    // que esGobiernoRegional llegó cuando la observación lo pidió (#355).
    for (const tipo of ["empresa", "universidad", "operador", "estado"] as const) {
      const c = ctx({ organizationKind: tipo, role: ROL_POR_TIPO_DE_ORGANIZACION[tipo] });
      const verdaderos = Object.entries(PREDICADOS)
        .filter(([, es]) => es(c))
        .map(([nombre]) => nombre);
      expect(verdaderos, `${tipo} con ${c.role}`).toEqual([tipo]);
    }
    const territorial = ctx({ organizationKind: "territorial", role: "gestor_regional" });
    expect(
      Object.values(PREDICADOS).filter((es) => es(territorial)),
      "territorial con su rol no es ninguno de los cuatro predicados todavía",
    ).toEqual([]);
  });

  it("un rol que NO es el de su tipo no es ningún actor: las 8 combinaciones cruzadas responden falso", () => {
    let cruzadas = 0;
    for (const tipo of TIPOS_DE_ORGANIZACION) {
      for (const rol of ROLES) {
        if (rol === ROL_POR_TIPO_DE_ORGANIZACION[tipo]) continue;
        cruzadas += 1;
        const c = ctx({ organizationKind: tipo, role: rol });
        for (const [nombre, es] of Object.entries(PREDICADOS)) {
          expect(es(c), `${nombre} con ${tipo} + ${rol}`).toBe(false);
        }
      }
    }
    // (tipos del catálogo) × 3 roles − las que encajan: eran 8 con cuatro
    // tipos (#333) y 10 con cinco, desde que la 0118 (#005) abrió `territorial`.
    expect(cruzadas).toBe(10);
  });

  it("gobierno regional y Secretaría Técnica llevan el MISMO rol: sólo el tipo los separa", () => {
    const enEstado = ctx({ organizationKind: "estado", role: "gestor_regional" });
    const enOperador = ctx({ organizationKind: "operador", role: "gestor_regional" });
    expect(enEstado.role).toBe(enOperador.role);
    expect(esOrganismoDelEstado(enEstado)).toBe(true);
    expect(esSecretariaTecnica(enEstado)).toBe(false);
    expect(esOrganismoDelEstado(enOperador)).toBe(false);
    expect(esSecretariaTecnica(enOperador)).toBe(true);
  });

  it("sin tipo, sin organización o sin membresía no es nadie (la ausencia no autoriza)", () => {
    const base = { organizationKind: "estado", role: "gestor_regional" } as const;
    expect(esOrganismoDelEstado(ctx(base))).toBe(true);
    const sinTipo = ctx({ role: "gestor_regional" });
    expect(sinTipo.organizationKind).toBeUndefined();
    expect(esOrganismoDelEstado(sinTipo)).toBe(false);
    expect(esOrganismoDelEstado(ctx({ ...base, organizationId: "" }))).toBe(false);
    expect(esOrganismoDelEstado(ctx({ ...base, membershipId: "" }))).toBe(false);
    expect(esOrganismoDelEstado(ctx({ ...base, organizationKind: "ESTADO" }))).toBe(false);
    expect(esUniversidad(ctx({ organizationKind: "universidad", role: "gestor_institucional", membershipId: "" }))).toBe(false);
  });

  it("administrar la plataforma no convierte a nadie en actor: es otro eje que el rol", () => {
    const c = ctx({ platformAdmin: true, organizationId: "", membershipId: "", role: "" });
    for (const es of Object.values(PREDICADOS)) expect(es(c)).toBe(false);
  });
});

describe("modules/needs/lectura-de-la-region — quién declara el alcance de región", () => {
  /*
   * C-3 del CONTRA (13-10-2026). El dueño ratificó que lee la universidad; QUIÉN
   * es «gobierno regional» lo dejó sin decidir (D-13.4 y la nota de
   * `gobernanza/DECISIONES_DUENO_2026-10-13.md`). Declarar el alcance para una
   * organización `estado` con `gestor_regional` era poner la mitad del API de
   * una decisión que no se ha tomado, con un predicado que llama gobierno
   * regional a CORFO, a SERCOTEC y a la Secretaría Técnica dada de alta como
   * `estado`. Hasta que se decida, el API no lo declara para nadie más.
   */
  it("lo declara SÓLO la universidad con el rol de su tipo; un organismo del Estado con gestor regional, NO", () => {
    const declara = (tipo: string, rol: string) =>
      leeNecesidadesConvertidasDeSuRegion(ctx({ organizationKind: tipo, role: rol }));
    expect(declara("universidad", "gestor_institucional")).toBe(true);
    expect(declara("estado", "gestor_regional"), "gobierno regional: decisión que falta").toBe(false);
    expect(declara("empresa", "representante_empresarial")).toBe(false);
    expect(declara("operador", "gestor_regional")).toBe(false);
  });

  it("y nadie con un rol que no es el de su tipo: de las 12 combinaciones, sólo 1 lo declara", () => {
    const queDeclaran: string[] = [];
    for (const tipo of TIPOS_DE_ORGANIZACION) {
      for (const rol of ROLES) {
        if (leeNecesidadesConvertidasDeSuRegion(ctx({ organizationKind: tipo, role: rol }))) {
          queDeclaran.push(`${tipo}+${rol}`);
        }
      }
    }
    expect(queDeclaran).toEqual(["universidad+gestor_institucional"]);
  });

  it("`esOrganismoDelEstado` responde, pero no abre nada: no es la respuesta de quien lee", () => {
    const enEstado = ctx({ organizationKind: "estado", role: "gestor_regional" });
    expect(esOrganismoDelEstado(enEstado)).toBe(true);
    expect(leeNecesidadesConvertidasDeSuRegion(enEstado)).toBe(false);
  });
});

/*
 * #355 (0112, interina I-29): el gobierno regional es un organismo del Estado
 * con el rol de su tipo Y con una relación de observación VIGENTE. Sin base
 * (una transacción falsa que responde lo que se le diga); con la base de verdad
 * lo mide `gobierno-regional-observa-http.test.ts`.
 */
describe("common/actor — esGobiernoRegional exige la relación de observación", () => {
  const txQueResponde = (filas: unknown[]) => {
    const llamadas: string[] = [];
    return {
      llamadas,
      query: async (sql: string) => {
        llamadas.push(sql);
        // La tabla de la 0112 existe (la ausencia se mide abajo, O-4 de #331).
        if (sql.includes("to_regclass('public.regional_observation')")) return { rows: [{ existe: true }] };
        return sql.includes("FROM regional_observation") ? { rows: filas } : { rows: [] };
      },
    };
  };
  const enEstado = ctx({ organizationKind: "estado", role: "gestor_regional" });

  it("estado + gestor_regional CON relación vigente: sí", async () => {
    expect(await esGobiernoRegional(txQueResponde([{ vigente: 1 }]), enEstado)).toBe(true);
  });

  it("estado + gestor_regional SIN relación vigente (CORFO, SERCOTEC, o revocada): no", async () => {
    expect(await esGobiernoRegional(txQueResponde([]), enEstado)).toBe(false);
  });

  it("la relación se lee con el inquilino de la sesión y sólo la vigente", async () => {
    const tx = txQueResponde([{ vigente: 1 }]);
    await esGobiernoRegional(tx, enEstado);
    expect(tx.llamadas[0]).toContain("set_config('vt.organization_id'");
    const consulta = tx.llamadas.find((q) => q.includes("FROM regional_observation")) ?? "";
    expect(consulta).toContain("observer_organization_id = vt_current_org()");
    expect(consulta).toContain("revoked_at IS NULL");
  });

  it("con otro tipo o rol ni siquiera pregunta a la base, aunque hubiera una relación", async () => {
    for (const tipo of TIPOS_DE_ORGANIZACION) {
      for (const rol of ROLES) {
        if (tipo === "estado" && rol === "gestor_regional") continue;
        const tx = txQueResponde([{ vigente: 1 }]);
        expect(await esGobiernoRegional(tx, ctx({ organizationKind: tipo, role: rol })), `${tipo} + ${rol}`).toBe(false);
        expect(tx.llamadas, `${tipo} + ${rol}`).toEqual([]);
      }
    }
  });
});

/**
 * O-4 del CONTRA de #331: la 0112 va RETENIDA, así que el API puede correr
 * sobre una base SIN `regional_observation`. El falso `Tx` se porta como
 * PostgreSQL: consultar la tabla ausente lanza 42P01 y deja la transacción
 * abortada (toda consulta posterior falla). Con la tabla ausente, la relación
 * es «ninguna» y la transacción sigue sana.
 */
describe("common/actor — sin la tabla de la 0112, «sin relación» y nunca 500", () => {
  const txSinLaTabla = () => {
    let abortada = false;
    const consultas: string[] = [];
    return {
      consultas,
      get abortada() {
        return abortada;
      },
      async query(sql: string) {
        consultas.push(sql);
        if (abortada) throw Object.assign(new Error("current transaction is aborted"), { code: "25P02" });
        if (/to_regclass\('public\.regional_observation'\)/.test(sql)) return [{ existe: false }];
        if (/\bFROM regional_observation\b/.test(sql)) {
          abortada = true;
          throw Object.assign(new Error('relation "regional_observation" does not exist'), { code: "42P01" });
        }
        return [];
      },
    };
  };
  const gore = ctx({ organizationKind: "estado", role: "gestor_regional" });

  it("el gobierno regional sin la tabla: no observa, sin lanzar y sin abortar la transacción", async () => {
    const tx = txSinLaTabla();
    await expect(esGobiernoRegional(tx, gore)).resolves.toBe(false);
    expect(tx.abortada, "la transacción quedó abortada").toBe(false);
    expect(tx.consultas.some((q) => /\bFROM regional_observation\b/.test(q)), "consultó la tabla ausente").toBe(false);
  });

  it("control: si se consultara la tabla ausente, el falso Tx lanza 42P01 como la base", async () => {
    const tx = txSinLaTabla();
    await expect(tx.query("SELECT 1 FROM regional_observation")).rejects.toMatchObject({ code: "42P01" });
    expect(tx.abortada).toBe(true);
  });
});
