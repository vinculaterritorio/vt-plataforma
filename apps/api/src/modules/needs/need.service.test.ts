/**
 * Tests unitarios de need.service — VS-01.
 * Verifican las reglas inviolables con un Tx falso que captura cada query:
 *  T1 contexto de tenant fijado ANTES de toda query de dominio (ADR-042)
 *  T2 organization_id sale de ctx aunque el input intente contrabandearlo (VT-TST-VS01-013)
 *  T3 la creación audita NeedCreated y el detail no lleva texto libre (S-008, D5 §2.2)
 *  T4 convertir dos veces → VT_NEED_ALREADY_CONVERTED (S-007)
 *  T5 el guardado ordinario jamás toca original_text ni visibility (S-005)
 */
import { TOPE_DEL_LISTADO } from "../../listado/tope";
import { describe, it, expect } from "vitest";
import type { RequestContext } from "@vt/contracts";
import { DomainError } from "@vt/contracts";
import {
  crearNecesidad,
  guardarBorrador,
  convertirEnDesafio,
  listarNecesidades,
  contarNecesidades,
  obtenerNecesidad,
  obtenerNecesidadParaLeer,
  auditar,
} from "./need.service";
import { conLecturaDeLaRegion } from "./lectura-de-la-region";

const ctx: RequestContext = {
  requestId: "req-1",
  correlationId: "corr-1",
  identityId: "id-maria",
  membershipId: "m-1",
  organizationId: "org-A",
  role: "gestor_institucional",
  scope: [],
};

/**
 * Los ids son UUID de verdad, y no «need-1», desde que el servicio comprueba la
 * forma antes de tocar PostgreSQL. No es cosmética: `need.id` es de tipo `uuid`
 * y un id inventado no llega nunca a la base real, así que un test que usaba
 * «need-1» estaba midiendo un caso que en producción no existe.
 */
const NEED_ID = "11111111-1111-4111-8111-111111111111";
const NEED_AJENA = "22222222-2222-4222-8222-222222222222";

interface Call { sql: string; params: unknown[] }

function fakeTx(responder: (sql: string, n: number) => unknown[]) {
  const calls: Call[] = [];
  return {
    calls,
    query(sql: string, params: unknown[] = []) {
      calls.push({ sql, params });
      return Promise.resolve(responder(sql, calls.length));
    },
  };
}

const needRow = (over: Record<string, unknown> = {}) => ({
  id: NEED_ID, organization_id: "org-A", created_by: "id-maria", title: "t",
  description: "d", original_text: "d", territory: null, status: "draft",
  visibility: "private", ...over,
});

describe("crearNecesidad", () => {
  it("T1: fija vt.organization_id local a la transacción antes de tocar need", async () => {
    const tx = fakeTx((sql) => (sql.includes("INSERT INTO need") ? [needRow()] : []));
    await crearNecesidad(tx, ctx, { title: "t", description: "d" });
    expect(tx.calls[0]!.sql).toContain("set_config('vt.organization_id'");
    expect(tx.calls[0]!.params[0]).toBe("org-A");
    const idx = tx.calls.findIndex((c) => c.sql.includes("INSERT INTO need"));
    expect(idx).toBeGreaterThan(0);
  });

  it("T2: organization_id viene de ctx aunque el input lo contrabandee", async () => {
    const tx = fakeTx((sql) => (sql.includes("INSERT INTO need") ? [needRow()] : []));
    const malicioso = { title: "t", organizationId: "org-B", organization_id: "org-B" } as never;
    await crearNecesidad(tx, ctx, malicioso);
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO need"))!;
    expect(ins.params[0]).toBe("org-A");
    expect(ins.params).not.toContain("org-B");
  });

  it("T3: audita NeedCreated con detail de solo IDs (sin texto libre)", async () => {
    const tx = fakeTx((sql) => (sql.includes("INSERT INTO need") ? [needRow()] : []));
    await crearNecesidad(tx, ctx, { title: "t", description: "texto sensible de la persona" });
    const aud = tx.calls.find((c) => c.sql.includes("INSERT INTO audit_event"))!;
    expect(aud.params).toContain("NeedCreated");
    const detail = JSON.parse(aud.params[6] as string);
    expect(Object.keys(detail)).toEqual(["subjectId"]);
    expect(JSON.stringify(detail)).not.toContain("texto sensible");
  });
});

describe("convertirEnDesafio", () => {
  // Desde la 0124 (#005) la conversión lee primero SIN candado (la existencia
  // y, para el canal, si la ajena está admitida) y candadéa después con el
  // estado en el WHERE; los dos SELECT de need devuelven la misma fila aquí.
  it("T4: una need ya convertida lanza VT_NEED_ALREADY_CONVERTED", async () => {
    const tx = fakeTx((sql) => (sql.includes("FROM need") ? [needRow({ status: "converted" })] : []));
    await expect(convertirEnDesafio(tx, ctx, NEED_ID, {})).rejects.toMatchObject({
      code: "VT_NEED_ALREADY_CONVERTED",
    });
  });

  it("T4b: la conversión crea challenge vinculado, marca converted y audita dos eventos", async () => {
    const tx = fakeTx((sql) => {
      if (sql.includes("FROM need")) return [needRow()];
      if (sql.includes("INSERT INTO challenge")) return [{ id: "ch-1", need_id: NEED_ID, status: "draft" }];
      return [];
    });
    const ch = await convertirEnDesafio(tx, ctx, NEED_ID, { objective: "o" });
    expect(ch.need_id).toBe(NEED_ID);
    expect(tx.calls.some((c) => c.sql.includes("SET status = 'converted'"))).toBe(true);
    const auds = tx.calls.filter((c) => c.sql.includes("INSERT INTO audit_event"));
    expect(auds).toHaveLength(2);
  });
});

describe("guardarBorrador", () => {
  it("T5: el UPDATE no menciona original_text ni visibility ni organization_id", async () => {
    const tx = fakeTx((sql) => (sql.includes("SELECT * FROM need") || sql.includes("UPDATE need") ? [needRow()] : []));
    await guardarBorrador(tx, ctx, NEED_ID, { title: "nuevo" });
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE need"))!;
    expect(upd.sql).not.toContain("original_text");
    expect(upd.sql).not.toContain("visibility");
    expect(upd.sql).not.toContain("organization_id");
  });

  it("inexistente/no autorizado → VT_NOT_FOUND indistinguible (B3 §33)", async () => {
    const tx = fakeTx(() => []);
    await expect(guardarBorrador(tx, ctx, NEED_AJENA, {})).rejects.toBeInstanceOf(DomainError);
    await expect(guardarBorrador(tx, ctx, NEED_AJENA, {})).rejects.toMatchObject({ code: "VT_NOT_FOUND" });
  });
});

/**
 * T8 — Un id que no es UUID no llega a PostgreSQL.
 *
 * `need.id` es de tipo `uuid`: `WHERE id = 'no-es-un-uuid'` no devuelve cero
 * filas, revienta con 22P02 y el filtro global lo sirve como **500
 * VT_INTERNAL_ERROR**. Medido por HTTP el 05-09-2026 en las siete rutas del
 * módulo (m03-necesidades-http.test.ts). Dos daños: un error de servidor por un
 * dato del cliente, y —peor— que malformado y ajeno dejaban de ser
 * indistinguibles, que es lo que B3 §33 exige.
 *
 * Se comprueban los DOS lados: el malformado se corta ANTES de consultar, y el
 * bien formado sigue pasando (si no, la comprobación estaría rechazando todo y
 * el test saldría verde igual).
 */
describe("T8: forma del id", () => {
  const malos = ["no-es-un-uuid", "", "1", "'; DROP TABLE need; --", `${NEED_ID}x`];

  it("T8a: un id malformado es VT_NOT_FOUND y no llega ninguna consulta a need", async () => {
    for (const malo of malos) {
      const tx = fakeTx(() => []);
      await expect(obtenerNecesidad(tx, ctx, malo), malo).rejects.toMatchObject({
        code: "VT_NOT_FOUND",
      });
      expect(
        tx.calls.some((c) => c.sql.includes("FROM need")),
        `«${malo}» llegó hasta la consulta`,
      ).toBe(false);
    }
  });

  it("T8b: el mensaje es el MISMO que el de una necesidad ajena (B3 §33)", async () => {
    const txMalo = fakeTx(() => []);
    const txAjena = fakeTx(() => []);
    const malo = await obtenerNecesidad(txMalo, ctx, "no-es-un-uuid").catch((e) => e as DomainError);
    const ajena = await obtenerNecesidad(txAjena, ctx, NEED_AJENA).catch((e) => e as DomainError);
    expect(malo.code).toBe(ajena.code);
    expect(malo.message).toBe(ajena.message);
  });

  it("T8c: el otro lado — un UUID bien formado sí consulta", async () => {
    const tx = fakeTx((sql) => (sql.includes("FROM need") ? [needRow()] : []));
    await expect(obtenerNecesidad(tx, ctx, NEED_ID)).resolves.toMatchObject({ id: NEED_ID });
    expect(tx.calls.some((c) => c.sql.includes("FROM need"))).toBe(true);
  });

  it("T8d: convertir y guardar también cortan antes de consultar", async () => {
    const txConv = fakeTx(() => []);
    await expect(convertirEnDesafio(txConv, ctx, "no-es-un-uuid", {})).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
    });
    expect(txConv.calls.some((c) => c.sql.includes("FOR UPDATE"))).toBe(false);

    const txSave = fakeTx(() => []);
    await expect(guardarBorrador(txSave, ctx, "no-es-un-uuid", { title: "x" })).rejects.toMatchObject(
      { code: "VT_NOT_FOUND" },
    );
    expect(txSave.calls.some((c) => c.sql.includes("UPDATE need"))).toBe(false);
  });
});

/**
 * T9 — Vaciar un campo lo vacía; no mandarlo lo deja quieto.
 *
 * El UPDATE usaba `COALESCE($n, columna)`. `NeedDetailPage` manda
 * `territory: territory || null` justo cuando la persona BORRA el campo, así
 * que borrar y guardar no borraba: la recarga repintaba el valor viejo bajo un
 * «Borrador guardado». Los dos lados en el mismo bloque, porque la corrección
 * fácil —quitar el COALESCE— rompe el guardado progresivo, que depende de que
 * lo ausente no se toque.
 */
describe("T9: null borra, ausente no toca", () => {
  it("T9a: territory: null se escribe como NULL", async () => {
    const tx = fakeTx((sql) =>
      sql.includes("FROM need") || sql.includes("UPDATE need") ? [needRow()] : [],
    );
    await guardarBorrador(tx, ctx, NEED_ID, { territory: null });
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE need"))!;
    expect(upd.sql).not.toContain("COALESCE");
    expect(upd.sql).toContain("territory =");
    expect(upd.params).toContain(null);
  });

  it("T9b: lo que no se manda no aparece en el UPDATE (guardado progresivo)", async () => {
    const tx = fakeTx((sql) =>
      sql.includes("FROM need") || sql.includes("UPDATE need") ? [needRow()] : [],
    );
    await guardarBorrador(tx, ctx, NEED_ID, { title: "solo el título" });
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE need"))!;
    expect(upd.sql).toContain("title =");
    expect(upd.sql).not.toContain("territory =");
    expect(upd.sql).not.toContain("description =");
  });

  it("T9c: un PATCH vacío no borra nada y sigue tocando updated_at", async () => {
    const tx = fakeTx((sql) =>
      sql.includes("FROM need") || sql.includes("UPDATE need") ? [needRow()] : [],
    );
    await guardarBorrador(tx, ctx, NEED_ID, {});
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE need"))!;
    expect(upd.sql).toContain("updated_at = now()");
    expect(upd.sql).not.toContain("title =");
    expect(upd.params).toEqual([NEED_ID]);
  });
});

/**
 * T10 — Una necesidad convertida ya no es un borrador.
 *
 * La pantalla lo sabía (`locked`) y el API no: el PATCH devolvía 200 y el texto
 * que el desafío cita se podía reescribir por detrás. El servicio de desafíos
 * ya imponía la misma regla; ésta faltaba.
 */
describe("T10: el borrador convertido no se edita", () => {
  for (const estado of ["converted", "archived"]) {
    it(`T10a: status=${estado} → VT_CONFLICT y ningún UPDATE`, async () => {
      const tx = fakeTx((sql) =>
        sql.includes("FROM need") ? [needRow({ status: estado })] : [],
      );
      await expect(guardarBorrador(tx, ctx, NEED_ID, { title: "x" })).rejects.toMatchObject({
        code: "VT_CONFLICT",
      });
      expect(tx.calls.some((c) => c.sql.includes("UPDATE need"))).toBe(false);
    });
  }

  for (const estado of ["draft", "structured"]) {
    it(`T10b: el otro lado — status=${estado} sí se guarda`, async () => {
      const tx = fakeTx((sql) =>
        sql.includes("FROM need") || sql.includes("UPDATE need")
          ? [needRow({ status: estado })]
          : [],
      );
      await expect(guardarBorrador(tx, ctx, NEED_ID, { title: "x" })).resolves.toBeDefined();
    });
  }
});

/**
 * T6 — Filtros del listado (VT-M03-RF-008, S-004, S-009/CF3-3).
 *
 * El endpoint aceptaba `?status=` y `?q=` en el contrato y en el frontend, y
 * la API los ignoraba: devolvía el tenant entero y respondía 200 a un status
 * inexistente. Un filtro que no filtra es peor que uno ausente — quien lo usa
 * cree estar viendo un subconjunto.
 *
 * Las dos reglas que importan y que no son obvias:
 *   - Un status fuera del CHECK de la tabla es 400, no una lista vacía. Una
 *     lista vacía es indistinguible de "no hay ninguna" y esconde la errata.
 *   - `q` viaja SIEMPRE como parámetro. Interpolarlo daría a cualquiera con
 *     sesión un SELECT arbitrario dentro de su propio tenant, y las políticas
 *     RLS no protegen de un OR en el WHERE.
 */
describe("listarNecesidades — filtros", () => {
  const filas = () => [needRow()];

  it("T6a: sin filtros no añade condiciones al WHERE, pero SÍ tope", async () => {
    const tx = fakeTx((sql) => (sql.includes("FROM need") ? filas() : []));
    await listarNecesidades(tx, ctx);
    const sel = tx.calls.find((c) => c.sql.includes("FROM need"))!;
    expect(sel.sql).not.toContain("status =");
    expect(sel.sql).not.toContain("ILIKE");

    /*
     * Los dos parámetros que quedan son el tope y el desplazamiento, y están
     * desde el 07-09-2026: sin ellos este listado devolvía el catálogo entero y
     * anulaba el permiso separado de exportación masiva. Que estén SIEMPRE, aun
     * sin filtros, es la mitad que importa: un listado sin LIMIT no depende de si
     * alguien filtró.
     */
    expect(sel.sql).toContain("LIMIT");
    expect(sel.params).toEqual([TOPE_DEL_LISTADO, 0]);
  });

  it("T6b: status válido filtra y viaja como parámetro", async () => {
    const tx = fakeTx((sql) => (sql.includes("FROM need") ? filas() : []));
    await listarNecesidades(tx, ctx, { status: "converted" });
    const sel = tx.calls.find((c) => c.sql.includes("FROM need"))!;
    expect(sel.sql).toContain("status =");
    expect(sel.params).toContain("converted");
    expect(sel.sql).not.toContain("converted");
  });

  it("T6c: status inválido es 400, no una lista vacía silenciosa", async () => {
    const tx = fakeTx(() => []);
    await expect(listarNecesidades(tx, ctx, { status: "colombiana" })).rejects.toBeInstanceOf(
      DomainError,
    );
    await expect(
      listarNecesidades(tx, ctx, { status: "colombiana" }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
  });

  it("T6d: los cuatro estados del CHECK de la tabla se aceptan", async () => {
    for (const estado of ["draft", "structured", "converted", "archived"]) {
      const tx = fakeTx((sql) => (sql.includes("FROM need") ? filas() : []));
      await expect(listarNecesidades(tx, ctx, { status: estado })).resolves.toBeDefined();
    }
  });

  it("T6e: q busca por el índice GIN (busqueda = título+descripción), como parámetro", async () => {
    const tx = fakeTx((sql) => (sql.includes("FROM need") ? filas() : []));
    await listarNecesidades(tx, ctx, { q: "frambuesa" });
    const sel = tx.calls.find((c) => c.sql.includes("FROM need"))!;
    // La columna `busqueda` (0047) indexa title+description; el filtro va por su
    // índice GIN con to_tsquery, no por ILIKE (scan secuencial a escala nacional).
    expect(sel.sql).toContain("busqueda @@ to_tsquery");
    expect(sel.params).toContain("frambuesa:*");
  });

  it("T6f: un q con comillas no sale del parámetro (inyección)", async () => {
    const tx = fakeTx((sql) => (sql.includes("FROM need") ? filas() : []));
    const ataque = "' OR 1=1 --";
    await listarNecesidades(tx, ctx, { q: ataque });
    const sel = tx.calls.find((c) => c.sql.includes("FROM need"))!;
    expect(sel.sql).not.toContain("OR 1=1");
    // `aConsulta` sólo deja tokens de letras/dígitos: el ataque no viaja ni como
    // parámetro literal ni como SQL, sino convertido a un tsquery inofensivo.
    expect(sel.params.some((p) => typeof p === "string" && p.includes("OR 1=1"))).toBe(false);
  });

  it("T6g: q y status juntos se combinan con AND", async () => {
    const tx = fakeTx((sql) => (sql.includes("FROM need") ? filas() : []));
    await listarNecesidades(tx, ctx, { status: "draft", q: "miel" });
    const sel = tx.calls.find((c) => c.sql.includes("FROM need"))!;
    expect(sel.sql).toContain("AND");
    expect(sel.params).toEqual(expect.arrayContaining(["draft", "miel:*"]));
  });

  it("T6h: el contexto de tenant se fija antes de listar, con filtros o sin ellos", async () => {
    const tx = fakeTx((sql) => (sql.includes("FROM need") ? filas() : []));
    await listarNecesidades(tx, ctx, { status: "draft" });
    expect(tx.calls[0]!.sql).toContain("set_config('vt.organization_id'");
    const idx = tx.calls.findIndex((c) => c.sql.includes("FROM need"));
    expect(idx).toBeGreaterThan(0);
  });
});

/**
 * T7 — `auditar` fija el contexto de tenant antes de escribir (ADR-042).
 *
 * `audit_event` está bajo RLS con FORCE y su política exige
 * `organization_id = vt_current_org()`. Cuando `auditar` se llama desde una
 * transacción propia —como hace el controlador al registrar
 * AiAssistanceRequested y AiAssistanceUnavailable— nadie había fijado
 * `vt.organization_id`, la política rechazaba el INSERT y el endpoint devolvía
 * 500 en vez de 200 o de 503.
 *
 * Comprobado contra Postgres el 04-09-2026:
 *   sin set_config → ERROR: new row violates row-level security policy
 *   con set_config → INSERT 0 1
 *
 * Dentro de las funciones que ya abren contexto, volver a fijarlo es inocuo:
 * `withTenantContext` sólo ejecuta un `set_config` LOCAL con el mismo valor.
 */
describe("auditar", () => {
  it("T7: fija vt.organization_id antes del INSERT en audit_event", async () => {
    const tx = fakeTx(() => []);
    await auditar(tx, ctx, "AiAssistanceRequested", "need", "need-1", true, { provider: "mock" });

    expect(tx.calls[0]!.sql).toContain("set_config('vt.organization_id'");
    expect(tx.calls[0]!.params[0]).toBe("org-A");

    const ins = tx.calls.findIndex((c) => c.sql.includes("INSERT INTO audit_event"));
    expect(ins, "no hubo INSERT en audit_event").toBeGreaterThan(0);
  });

  it("T7b: la organización auditada sale de ctx, no del argumento", async () => {
    const tx = fakeTx(() => []);
    await auditar(tx, ctx, "AiAssistanceUnavailable", "need", "need-1", true, {
      outcomeCode: "VT_AI_PROVIDER_UNAVAILABLE",
    });
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO audit_event"))!;
    expect(ins.params[0]).toBe("org-A");
  });
});

/**
 * T8 — qué ALCANCE declara cada lectura de necesidades (#327).
 *
 * `vt.alcance` es lo que abre, en la base, las lecturas de lo ajeno: declararlo
 * de más es pedir una lectura más ancha de la que la ruta necesita. Aquí se
 * mira, con el Tx falso, qué valores de `vt.alcance` fija cada función y para
 * quién. Qué DEVUELVE la base con cada uno lo miden las suites de `db/tests` y
 * las pruebas HTTP.
 *
 *   · La FICHA declara `admisibilidad` (0081, 0083) para cualquiera, también
 *     para un organismo del Estado, y NUNCA `region`: la lectura por región de
 *     un organismo del Estado no está decidida (C-3 del CONTRA, 13-10-2026).
 *   · El LISTADO declara `region` sólo si la ruta lo pide Y quien pregunta es
 *     una universidad con el rol de su tipo.
 */
describe("#327 — qué alcance declara cada lectura", () => {
  const de = (organizationKind: string, role: string): RequestContext => ({
    ...ctx,
    organizationId: "00000000-0000-4000-8000-0000000000c1",
    membershipId: "00000000-0000-4000-8000-0000000000c2",
    organizationKind,
    role,
  });
  /** Los valores NO vacíos de `vt.alcance` que la función fijó, en orden. */
  const alcancesDeclarados = (tx: ReturnType<typeof fakeTx>): string[] =>
    tx.calls
      .filter((c) => c.sql.includes("set_config('vt.alcance'"))
      .map((c) => (c.sql.includes("'admisibilidad'") ? "admisibilidad" : String(c.params[0] ?? "")))
      .filter((valor) => valor !== "");

  const ACTORES: ReadonlyArray<[string, string]> = [
    ["empresa", "representante_empresarial"],
    ["universidad", "gestor_institucional"],
    ["operador", "gestor_regional"],
    ["estado", "gestor_regional"],
  ];

  it("T8a: la ficha declara `admisibilidad` para los cuatro actores y nunca `region`", async () => {
    for (const [tipo, rol] of ACTORES) {
      const tx = fakeTx((sql) => (sql.includes("FROM need n") ? [needRow()] : []));
      await obtenerNecesidadParaLeer(tx, de(tipo, rol), NEED_ID);
      expect(alcancesDeclarados(tx), `${tipo} + ${rol}`).toEqual(["admisibilidad"]);
    }
  });

  it("T8b: el listado, con la opción, declara `region` sólo para la universidad con el rol de su tipo", async () => {
    const declarados: Record<string, string[]> = {};
    for (const [tipo, rol] of [...ACTORES, ["universidad", "representante_empresarial"] as [string, string]]) {
      const txPagina = fakeTx((sql) => (sql.includes("FROM need") ? [needRow()] : []));
      await listarNecesidades(txPagina, de(tipo, rol), {}, { conLasDeLaRegion: true });
      const txTotal = fakeTx((sql) => (sql.includes("FROM need") ? [{ n: "1" }] : []));
      await contarNecesidades(txTotal, de(tipo, rol), {}, { conLasDeLaRegion: true });
      // La página y el total declaran lo mismo: si no, contarían filas distintas.
      expect(alcancesDeclarados(txTotal), `${tipo} + ${rol}: el total`).toEqual(alcancesDeclarados(txPagina));
      declarados[`${tipo}+${rol}`] = alcancesDeclarados(txPagina);
    }
    expect(declarados).toEqual({
      "empresa+representante_empresarial": [],
      "universidad+gestor_institucional": ["region"],
      "operador+gestor_regional": [],
      "estado+gestor_regional": [],
      "universidad+representante_empresarial": [],
    });
  });

  it("T8c: sin la opción —la exportación— nadie declara nada, tampoco la universidad", async () => {
    const tx = fakeTx((sql) => (sql.includes("FROM need") ? [needRow()] : []));
    await listarNecesidades(tx, de("universidad", "gestor_institucional"));
    expect(alcancesDeclarados(tx)).toEqual([]);
    const txTotal = fakeTx((sql) => (sql.includes("FROM need") ? [{ n: "1" }] : []));
    await contarNecesidades(txTotal, de("universidad", "gestor_institucional"));
    expect(alcancesDeclarados(txTotal)).toEqual([]);
  });

  /*
   * C-6 del CONTRA (13-10-2026): la llave del API vive DENTRO de
   * `conLecturaDeLaRegion`. Es exportada; si sólo la comprobara quien la llama,
   * un llamador nuevo y descuidado declararía el alcance para una membresía de
   * universidad con un rol que no es el suyo, y a ésa la base SÍ le abre (conoce
   * el tipo, no el rol). Con la base de verdad lo mide
   * `necesidad-convertida-en-su-region-http.test.ts`, bloque L.
   */
  it("T8d: `conLecturaDeLaRegion`, llamada directamente, no toca el alcance si la sesión no es la de quien lee", async () => {
    const SIN_LLAVE: ReadonlyArray<[string, string]> = [
      ["universidad", "representante_empresarial"],
      ["universidad", "gestor_regional"],
      ["estado", "gestor_regional"],
      ["empresa", "representante_empresarial"],
      ["operador", "gestor_regional"],
    ];
    for (const [tipo, rol] of SIN_LLAVE) {
      const tx = fakeTx(() => []);
      expect(await conLecturaDeLaRegion(tx, de(tipo, rol), async () => "leído")).toBe("leído");
      expect(
        tx.calls.filter((c) => c.sql.includes("vt.alcance")).map((c) => c.sql),
        `${tipo} + ${rol}`,
      ).toEqual([]);
      // El inquilino sí se fija: sigue siendo una lectura de lo propio.
      expect(tx.calls[0]!.sql, `${tipo} + ${rol}`).toContain("set_config('vt.organization_id'");
    }
  });

  /*
   * #355 (0112, interina I-29): el gobierno regional —organismo del Estado con
   * el rol de su tipo Y una relación de observación VIGENTE— declara SU alcance,
   * `observacion`, en el listado y en la ficha. Sin la relación (CORFO), lo de
   * siempre. Aquí la base es falsa y responde si hay relación; con la de verdad
   * lo mide `gobierno-regional-observa-http.test.ts`.
   */
  it("T8f: el gobierno regional CON relación vigente declara `observacion` en el listado y en la ficha; sin ella, no", async () => {
    const conRelacion = (hay: boolean, fila: Record<string, unknown>) =>
      fakeTx((sql) =>
        // La tabla de la 0112 existe (sin ella es «sin relación»: actor.test.ts, O-4 de #331).
        sql.includes("to_regclass('public.regional_observation')")
          ? [{ existe: true }]
          : sql.includes("FROM regional_observation")
            ? (hay ? [{ vigente: 1 }] : [])
            : sql.includes("FROM need")
              ? [fila]
              : [],
      );
    const estado = de("estado", "gestor_regional");

    const ficha = conRelacion(true, needRow());
    await obtenerNecesidadParaLeer(ficha, estado, NEED_ID);
    expect(alcancesDeclarados(ficha), "ficha con relación").toEqual(["observacion"]);
    const lista = conRelacion(true, needRow());
    await listarNecesidades(lista, estado, {}, { conLasDeLaRegion: true });
    expect(alcancesDeclarados(lista), "listado con relación").toEqual(["observacion"]);
    const total = conRelacion(true, { n: "1" });
    await contarNecesidades(total, estado, {}, { conLasDeLaRegion: true });
    expect(alcancesDeclarados(total), "total con relación").toEqual(["observacion"]);

    const fichaSin = conRelacion(false, needRow());
    await obtenerNecesidadParaLeer(fichaSin, estado, NEED_ID);
    expect(alcancesDeclarados(fichaSin), "ficha sin relación (CORFO)").toEqual(["admisibilidad"]);
    const listaSin = conRelacion(false, needRow());
    await listarNecesidades(listaSin, estado, {}, { conLasDeLaRegion: true });
    expect(alcancesDeclarados(listaSin), "listado sin relación (CORFO)").toEqual([]);

    // La exportación (sin la opción) no declara nada, ni con relación.
    const exportacion = conRelacion(true, needRow());
    await listarNecesidades(exportacion, estado);
    expect(alcancesDeclarados(exportacion), "exportación").toEqual([]);

    // Y ningún otro actor pregunta por la relación: ni la universidad, ni el operador, ni una membresía de rol ajeno.
    for (const [tipo, rol] of [["universidad", "gestor_institucional"], ["operador", "gestor_regional"], ["empresa", "representante_empresarial"], ["estado", "representante_empresarial"]] as const) {
      const tx = conRelacion(true, needRow());
      await listarNecesidades(tx, de(tipo, rol), {}, { conLasDeLaRegion: true });
      expect(tx.calls.some((c) => c.sql.includes("regional_observation")), `${tipo} + ${rol}`).toBe(false);
      expect(alcancesDeclarados(tx), `${tipo} + ${rol}`).not.toContain("observacion");
    }
  });

  it("T8g: quien observa no filtra por comuna ni por territorio (400), y busca sólo en el título", async () => {
    const estado = de("estado", "gestor_regional");
    for (const filtro of [{ communeCut: "16101" }, { territorio: "comuna" }]) {
      await expect(listarNecesidades(fakeTx(() => []), estado, filtro), JSON.stringify(filtro)).rejects.toMatchObject({
        code: "VT_VALIDATION_FAILED",
      });
    }
    const tx = fakeTx((sql) => (sql.includes("FROM need") ? [needRow()] : []));
    await listarNecesidades(tx, estado, { q: "riego" });
    const consulta = tx.calls.find((c) => c.sql.includes("FROM need"))!.sql;
    expect(consulta).toContain("to_tsvector('spanish', coalesce(title, ''))");
    expect(consulta).not.toContain("busqueda @@");
    // La empresa sigue buscando en título y descripción (el índice de la 0047).
    const suya = fakeTx((sql) => (sql.includes("FROM need") ? [needRow()] : []));
    await listarNecesidades(suya, de("empresa", "representante_empresarial"), { q: "riego" });
    expect(suya.calls.find((c) => c.sql.includes("FROM need"))!.sql).toContain("busqueda @@");
  });

  it("T8e: y para quien lee, al terminar RESTAURA el alcance que había — también si `fn` lanza", async () => {
    const universidad = de("universidad", "gestor_institucional");
    const dentroDe = (previo: string | null) =>
      fakeTx((sql) => (sql.includes("current_setting('vt.alcance'") ? [{ alcance: previo }] : []));
    const fijados = (tx: ReturnType<typeof fakeTx>) =>
      tx.calls.filter((c) => c.sql.includes("set_config('vt.alcance'")).map((c) => c.params[0]);

    const enAdmisibilidad = dentroDe("admisibilidad");
    await conLecturaDeLaRegion(enAdmisibilidad, universidad, async () => "leído");
    expect(fijados(enAdmisibilidad)).toEqual(["region", "admisibilidad"]);

    // Sin alcance previo (la base responde NULL) vuelve a vacío.
    const sinPrevio = dentroDe(null);
    await conLecturaDeLaRegion(sinPrevio, universidad, async () => "leído");
    expect(fijados(sinPrevio)).toEqual(["region", ""]);

    const queLanza = dentroDe("admisibilidad");
    await expect(
      conLecturaDeLaRegion(queLanza, universidad, async () => {
        throw new Error("un 400 de validación");
      }),
    ).rejects.toThrow("un 400 de validación");
    expect(fijados(queLanza)).toEqual(["region", "admisibilidad"]);
  });
});
