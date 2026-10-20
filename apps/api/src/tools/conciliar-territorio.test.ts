/**
 * Conciliar el territorio de las necesidades anteriores a #296.
 *
 * Dos capas, porque miden cosas distintas:
 *
 *  · El CASAMIENTO es una función pura y se prueba con listas escritas aquí,
 *    incluida la AMBIGUA: en el catálogo real ninguna pareja de comunas coincide
 *    tras normalizar (medido el 01-10-2026 sobre las 346), así que con la base
 *    no hay forma de provocar una, y la regla tiene que estar probada antes de
 *    que el catálogo cambie.
 *
 *  · La CONCILIACIÓN va contra PostgreSQL real, con el mismo pool del API
 *    (`vt_app_runtime`, NOBYPASSRLS): que escriba bajo el inquilino de cada
 *    organización no se puede comprobar con un `tx` simulado. Los CUT salen del
 *    catálogo de la base.
 *
 * Se limita a dos organizaciones propias (`organizaciones`): sin eso recorrería
 * el corpus entero y le cambiaría el territorio a las necesidades de otras
 * pruebas.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { closePool } from "@vt/auth";
import { migradorConTenant, type MigradorConTenant } from "../pruebas/migrador-con-tenant";
import { afirmarSinResiduos, borrarOrganizacionesSembradas } from "../pruebas/sin-residuos";
import { RODRIGO_VT_IDENTITY } from "../mocks/mock-corpus";
import {
  casarTerritorio,
  conciliarTerritorios,
  indiceDeComunas,
  normalizarTerritorio,
  redactarInforme,
  type InformeDeConciliacion,
} from "./conciliar-territorio";

describe("el informe en texto: las que no se conciliaron no se pierden en un «ejemplos»", () => {
  const sinCasar = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      needId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      organizationId: "c2960000-0000-4000-8000-000000000001",
    }));
  const informe = (listadas: number, total: number): InformeDeConciliacion => ({
    aplicado: false,
    organizaciones: 1,
    candidatas: total + 1,
    casan: 1,
    ambiguas: 0,
    sinCoincidencia: total,
    escritas: 0,
    porComuna: [{ cut: "16301", nombre: "San Carlos", necesidades: 1, grafias: ["san carlos"] }],
    ejemplos: { ambiguas: [], sinCoincidencia: sinCasar(listadas) },
  });

  it("con las 12 listadas salen las 12, con su identificador, y no dice que falte ninguna", () => {
    const texto = redactarInforme(informe(12, 12));
    expect(texto).toContain("sin coincidencia (12 de 12):");
    for (const e of sinCasar(12)) expect(texto).toContain(e.needId);
    expect(texto).not.toContain("más que NO están");
  });

  it("si la lista viene cortada lo DICE, con cuántas faltan y cómo pedirlas", () => {
    const texto = redactarInforme(informe(10, 12));
    expect(texto).toContain("sin coincidencia (10 de 12):");
    expect(texto).toContain("… y 2 más que NO están en esta lista: repite con --ejemplos=12");
  });

  it("dice qué hacer con las que no casan, y no lo dice cuando casaron todas", () => {
    expect(redactarInforme(informe(12, 12))).toContain("elegir la comuna de la lista");
    expect(redactarInforme(informe(0, 0))).not.toContain("elegir la comuna de la lista");
  });

  it("un ensayo no dice que escribió, y una aplicación dice cuántas", () => {
    expect(redactarInforme(informe(0, 0))).toContain("escritas: 0 (ensayo)");
    expect(redactarInforme({ ...informe(0, 0), aplicado: true, escritas: 1 })).toContain("escritas: 1");
  });
});

describe("casar un texto con el catálogo: exactamente una comuna, o nada", () => {
  const indice = indiceDeComunas([
    { cut: "00001", nombre: "Chillán" },
    { cut: "00002", nombre: "Chillán Viejo" },
    { cut: "00003", nombre: "Ñiquén" },
    // Dos comunas que quedan iguales al quitar tildes: la ambigüedad.
    { cut: "00004", nombre: "Marón" },
    { cut: "00005", nombre: "Maron" },
  ]);

  it("normaliza mayúsculas, tildes y espacios, y nada más", () => {
    expect(normalizarTerritorio("  CHILLÁN   viejo ")).toBe("chillan viejo");
    expect(normalizarTerritorio("Ñiquén")).toBe("niquen");
  });

  for (const texto of ["Chillán", "chillan", " CHILLAN ", "Chillán"]) {
    it(`«${texto}» casa con Chillán y sólo con ella`, () => {
      expect(casarTerritorio(texto, indice)).toEqual({
        tipo: "casa",
        comuna: { cut: "00001", nombre: "Chillán" },
      });
    });
  }

  it("no casa por prefijo ni por parecido: «Chillán Viejo» no es «Chillán»", () => {
    expect(casarTerritorio("chillan  viejo", indice)).toMatchObject({ tipo: "casa", comuna: { cut: "00002" } });
    for (const texto of ["Chillán, Ñuble", "Chilan", "Chillán V", "Gran Chillán", "16101"]) {
      expect(casarTerritorio(texto, indice), texto).toEqual({ tipo: "sin_coincidencia" });
    }
  });

  it("si dos comunas quedan iguales tras normalizar es AMBIGUO: no elige", () => {
    expect(casarTerritorio("maron", indice)).toEqual({ tipo: "ambigua", cuts: ["00004", "00005"] });
    // Ni siquiera cuando el texto coincide letra por letra con una de las dos:
    // la regla es una sola, y un caso especial aquí sería adivinar.
    expect(casarTerritorio("Marón", indice)).toEqual({ tipo: "ambigua", cuts: ["00004", "00005"] });
  });
});

describe("conciliar contra PostgreSQL: escribe sólo lo que casa, bajo el inquilino de cada organización", () => {
  // Las mismas dos organizaciones de `territorio-de-necesidad-http.test.ts`: la
  // bitácora no admite DELETE, así que una organización de prueba no se puede
  // retirar, y dos residuos son mejores que cuatro. Los ficheros no corren en
  // paralelo y cada uno borra sus necesidades al empezar y al acabar.
  const ORG_A = "c2960000-0000-4000-8000-000000000001";
  const ORG_B = "c2960000-0000-4000-8000-000000000002";
  const SOLO = [ORG_A, ORG_B];
  const RUN = `t296c-${Date.now().toString(36)}`;

  let migrador: MigradorConTenant;
  let chillan: { cut: string; nombre: string };
  let sanCarlos: { cut: string; nombre: string };
  let niquen: { cut: string; nombre: string };
  const ids: Record<string, string> = {};

  const sembrar = async (clave: string, org: string, territory: string | null, cut: string | null = null) => {
    const r = await migrador.comoOrg<{ id: string }>(
      org,
      `INSERT INTO need (organization_id, created_by, title, territory, commune_cut)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [org, RODRIGO_VT_IDENTITY, `${RUN} ${clave}`, territory, cut],
    );
    ids[clave] = r.rows[0]!.id;
  };

  /** territory, commune_cut, version y updated_at de todas las sembradas, por clave. */
  const estado = async () => {
    const salida: Record<string, { territory: string | null; commune_cut: string | null; version: number; updated_at: string }> = {};
    for (const org of SOLO) {
      const r = await migrador.comoOrg<{ id: string; territory: string | null; commune_cut: string | null; version: number; updated_at: Date }>(
        org,
        `SELECT id, territory, commune_cut, version, updated_at FROM need WHERE organization_id = $1`,
        [org],
      );
      for (const f of r.rows) {
        const clave = Object.keys(ids).find((k) => ids[k] === f.id);
        if (clave) salida[clave] = { territory: f.territory, commune_cut: f.commune_cut, version: f.version, updated_at: f.updated_at.toISOString() };
      }
    }
    return salida;
  };

  const eventos = async (org: string, needId: string) =>
    (
      await migrador.comoOrg<{ event_type: string; actor_identity: string | null; organization_id: string; detail: Record<string, unknown> }>(
        org,
        `SELECT event_type, actor_identity, organization_id, detail FROM audit_event
          WHERE subject_type = 'need' AND subject_id = $1 ORDER BY id`,
        [needId],
      )
    ).rows;

  beforeAll(async () => {
    migrador = migradorConTenant(ORG_A, process.env.DATABASE_MIGRATION_URL!);
    for (const [org, nombre] of [
      [ORG_A, "Prueba #296 territorio"],
      [ORG_B, "Prueba #296 snapshot"],
    ] as const) {
      await migrador.comoOrg(
        org,
        `INSERT INTO organization (id, legal_name, kind) VALUES ($1, $2, 'empresa') ON CONFLICT (id) DO NOTHING`,
        [org, nombre],
      );
      // Una corrida anterior interrumpida no puede contaminar los conteos.
      await migrador.comoOrg(org, `DELETE FROM need WHERE organization_id = $1`, [org]);
    }

    const comuna = async (nombre: string) => {
      const r = await migrador.sinTenant<{ cut: string; nombre: string }>(
        `SELECT cut, nombre FROM comuna WHERE nombre = $1`,
        [nombre],
      );
      expect(r.rows, `el catálogo debe traer una comuna «${nombre}»`).toHaveLength(1);
      return r.rows[0]!;
    };
    chillan = await comuna("Chillán");
    sanCarlos = await comuna("San Carlos");
    niquen = await comuna("Ñiquén");

    await sembrar("casa", ORG_A, "  CHILLAN ");
    await sembrar("casaOtra", ORG_A, "san   carlos");
    await sembrar("noCasa", ORG_A, "Valle del Itata");
    await sembrar("casiCasa", ORG_A, "Chillán, Ñuble");
    await sembrar("yaTenia", ORG_A, "texto que no es el oficial", sanCarlos.cut);
    await sembrar("sinTerritorio", ORG_A, null);
    await sembrar("enBlanco", ORG_A, "   ");
    await sembrar("otraOrg", ORG_B, "ñiquen");
  });

  afterAll(async () => {
    // Las necesidades y las dos organizaciones de prueba, con su bitácora
    // (#404): se quedaban, con nombre sin marca de corrida, y tumbaban
    // VT-SEC-SDLC-001. `audit_event` no lo borra la aplicación; el migrador sí,
    // con el inquilino. Sin `.catch`: lo que falle se ve.
    for (const org of SOLO) {
      await migrador.comoOrg(org, `DELETE FROM field_origin WHERE organization_id = $1`, [org]);
      await migrador.comoOrg(org, `DELETE FROM need WHERE organization_id = $1`, [org]);
    }
    await borrarOrganizacionesSembradas(migrador, SOLO);
    await afirmarSinResiduos(migrador, "conciliar-territorio", { organizaciones: SOLO });
    await migrador.end();
    await closePool();
  });

  it("el ENSAYO informa y no escribe nada: ni filas ni bitácora", async () => {
    const antes = await estado();

    const informe = await conciliarTerritorios({ organizaciones: SOLO });

    expect(informe).toMatchObject({
      aplicado: false,
      organizaciones: 2,
      candidatas: 5,
      casan: 3,
      ambiguas: 0,
      sinCoincidencia: 2,
      escritas: 0,
    });
    expect(await estado(), "el ensayo cambió alguna fila").toEqual(antes);
    for (const clave of Object.keys(ids)) {
      const org = clave === "otraOrg" ? ORG_B : ORG_A;
      expect(await eventos(org, ids[clave]!), `el ensayo dejó bitácora en «${clave}»`).toEqual([]);
    }
  });

  it("el informe no trae el texto de las que no casan salvo que se pida", async () => {
    const callado = await conciliarTerritorios({ organizaciones: SOLO });
    // De las que casan sí: por construcción es el nombre de una comuna.
    expect(callado.porComuna).toEqual([
      { cut: chillan.cut, nombre: chillan.nombre, necesidades: 1, grafias: ["CHILLAN"] },
      { cut: sanCarlos.cut, nombre: sanCarlos.nombre, necesidades: 1, grafias: ["san   carlos"] },
      { cut: niquen.cut, nombre: niquen.nombre, necesidades: 1, grafias: ["ñiquen"] },
    ].sort((a, b) => a.cut.localeCompare(b.cut)));
    expect(callado.ejemplos.sinCoincidencia.map((e) => e.needId).sort()).toEqual(
      [ids.noCasa, ids.casiCasa].sort(),
    );
    expect(JSON.stringify(callado.ejemplos)).not.toContain("Valle del Itata");
    expect(callado.ejemplos.sinCoincidencia.every((e) => e.texto === undefined)).toBe(true);

    const conTexto = await conciliarTerritorios({ organizaciones: SOLO, mostrarTexto: true });
    expect(conTexto.ejemplos.sinCoincidencia.map((e) => e.texto).sort()).toEqual(
      ["Chillán, Ñuble", "Valle del Itata"],
    );
  });

  it("APLICAR escribe el CUT y el nombre oficial en las que casan, y deja las demás como estaban", async () => {
    const antes = await estado();

    const informe = await conciliarTerritorios({ aplicar: true, organizaciones: SOLO });

    expect(informe).toMatchObject({ aplicado: true, candidatas: 5, casan: 3, sinCoincidencia: 2, escritas: 3 });
    const despues = await estado();

    expect(despues.casa).toMatchObject({ territory: chillan.nombre, commune_cut: chillan.cut });
    expect(despues.casaOtra).toMatchObject({ territory: sanCarlos.nombre, commune_cut: sanCarlos.cut });
    // La de la OTRA organización también: cada una se escribió bajo su inquilino.
    expect(despues.otraOrg).toMatchObject({ territory: niquen.nombre, commune_cut: niquen.cut });

    for (const clave of ["noCasa", "casiCasa", "yaTenia", "sinTerritorio", "enBlanco"]) {
      expect(despues[clave], `«${clave}» no debía tocarse`).toEqual(antes[clave]);
    }
    // Nadie editó la necesidad: ni la versión ni la fecha se mueven.
    for (const clave of ["casa", "casaOtra", "otraOrg"]) {
      expect(despues[clave]!.version).toBe(antes[clave]!.version);
      expect(despues[clave]!.updated_at).toBe(antes[clave]!.updated_at);
    }
  });

  it("cada necesidad cambiada deja NeedUpdated en la bitácora de SU organización, sin actor y sin texto", async () => {
    const deA = await eventos(ORG_A, ids.casa!);
    expect(deA).toHaveLength(1);
    expect(deA[0]).toMatchObject({
      event_type: "NeedUpdated",
      actor_identity: null,
      organization_id: ORG_A,
      detail: { subjectId: ids.casa, origin: "conciliacion-territorio", code: chillan.cut },
    });
    expect(Object.keys(deA[0]!.detail).sort()).toEqual(["code", "origin", "subjectId"]);

    const deB = await eventos(ORG_B, ids.otraOrg!);
    expect(deB).toHaveLength(1);
    expect(deB[0]).toMatchObject({ organization_id: ORG_B, detail: { code: niquen.cut } });

    expect(await eventos(ORG_A, ids.noCasa!), "la que no casa no deja evento").toEqual([]);
  });

  it("volver a aplicar no hace nada: lo conciliado ya no es candidato", async () => {
    const antes = await estado();
    const informe = await conciliarTerritorios({ aplicar: true, organizaciones: SOLO });

    expect(informe).toMatchObject({ candidatas: 2, casan: 0, sinCoincidencia: 2, escritas: 0 });
    expect(await estado()).toEqual(antes);
    expect(await eventos(ORG_A, ids.casa!)).toHaveLength(1);
  });

  it("una organización mal escrita se rechaza antes de tocar la base", async () => {
    await expect(conciliarTerritorios({ aplicar: true, organizaciones: ["no-es-un-uuid"] })).rejects.toThrow(
      /uuid/,
    );
  });
});
