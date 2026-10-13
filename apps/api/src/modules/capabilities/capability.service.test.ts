/**
 * Capacidades — M02. RF-001, RF-002, RF-003, RF-005, RF-006, RF-007.
 *
 * El control que importa es RF-006: «distinguir perfil profesional visible de
 * datos personales privados». La base guarda `subject_person_id` y no el nombre,
 * pero `person` NO está bajo RLS —es el plano de identidad global—, así que un
 * JOIN alegre lo expone. Quién puede resolver ese identificador a un nombre se
 * decide aquí, y se prueba por los dos lados.
 */
import { describe, it, expect } from "vitest";
import type { RequestContext } from "@vt/contracts";
import {
  crearCapacidad,
  buscarCapacidades,
  actualizarCapacidad,
  validarCapacidad,
  cambiarVisibilidad,
  ESTADOS_DE_VALIDACION,
  VISIBILIDADES,
  TIPOS_DE_SUJETO,
} from "./capability.service";
import {
  impedimentoParaMantenerCapacidades,
  mensajeDeNoMantenerCapacidades,
} from "../../common/quien-mantiene-capacidades";

const ctx: RequestContext = {
  requestId: "req-1",
  correlationId: "corr-1",
  identityId: "31313131-0000-4000-8000-000000000031",
  membershipId: "m-1",
  organizationId: "aaaaaaaa-0000-4000-8000-00000000000a",
  // Una universidad, que es donde se mantienen capacidades: sin el tipo, la
  // proyección —igual que el guard— no concede nada (H-1 de #344).
  organizationKind: "universidad",
  role: "gestor_institucional",
  scope: [],
};

interface Call {
  sql: string;
  params: unknown[];
}
function fakeTx(responder: (sql: string) => unknown[]) {
  const calls: Call[] = [];
  return {
    calls,
    query(sql: string, params: unknown[] = []) {
      calls.push({ sql, params });
      return Promise.resolve(responder(sql));
    },
  };
}

const base = (over: (sql: string) => unknown[] | null = () => null) => (sql: string) => {
  const propio = over(sql);
  if (propio !== null) return propio;
  return [{ id: "11111111-1111-4111-8111-111111111111", organization_id: "aaaaaaaa-0000-4000-8000-00000000000a" }];
};

describe("crear capacidad (RF-001)", () => {
  it("la organización sale del contexto, nunca del input", async () => {
    const tx = fakeTx(base());
    await crearCapacidad(tx, ctx, {
      subjectType: "organizacion",
      title: "Laboratorio de agroindustria",
      organizationId: "org-INTRUSA",
    } as never);

    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO capability"))!;
    expect(ins.params[0]).toBe("aaaaaaaa-0000-4000-8000-00000000000a");
    expect(ins.params).not.toContain("org-INTRUSA");
  });

  it("nace declarada y sólo visible en su institución", async () => {
    // Las dos cosas son decisiones de seguridad, no valores por defecto sueltos:
    // una capacidad no se estrena validada, ni compartida con el ecosistema sin
    // que alguien lo decida.
    const tx = fakeTx(base());
    const fila = await crearCapacidad(tx, ctx, {
      subjectType: "organizacion",
      title: "Algo",
    });
    expect(fila).toBeDefined();
    const ins = tx.calls.find((c) => c.sql.includes("INSERT INTO capability"))!;
    expect(ins.sql).not.toContain("validation_status");
    expect(ins.sql).not.toContain("visibility");
  });

  it("un tipo de sujeto inventado es 400", async () => {
    const tx = fakeTx(base());
    await expect(
      crearCapacidad(tx, ctx, { subjectType: "departamento", title: "X" }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
  });

  it("«persona» sin persona es 400 antes de que reviente el CHECK", async () => {
    const tx = fakeTx(base());
    await expect(
      crearCapacidad(tx, ctx, { subjectType: "persona", title: "X" }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
  });

  it("«unidad» sin unidad es 400", async () => {
    const tx = fakeTx(base());
    await expect(
      crearCapacidad(tx, ctx, { subjectType: "unidad", title: "X" }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
  });

  it("sin título no hay capacidad", async () => {
    const tx = fakeTx(base());
    await expect(
      crearCapacidad(tx, ctx, { subjectType: "organizacion", title: "  " }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
  });

  it("los tres tipos de sujeto del CHECK son aceptados", async () => {
    expect(TIPOS_DE_SUJETO).toEqual(["organizacion", "unidad", "persona"]);
  });
});

describe("RF-006: el nombre de la persona no cruza la organización", () => {
  const ajena = {
    id: "22222222-2222-4222-8222-222222222222",
    organization_id: "bbbbbbbb-0000-4000-8000-00000000000b",
    subject_type: "persona",
    subject_person_id: "49494949-0000-4000-8000-000000000049",
    full_name: "Rodrigo Pérez",
    title: "Manejo de cadena de frío",
  };
  const propia = {
    id: "11111111-1111-4111-8111-111111111111",
    organization_id: "aaaaaaaa-0000-4000-8000-00000000000a",
    subject_type: "persona",
    subject_person_id: "41414141-0000-4000-8000-000000000041",
    full_name: "María Fuentes",
    title: "Diseño de procesos",
  };

  it("de otra organización devuelve la capacidad SIN nombre ni identificador de persona", async () => {
    // `person.full_name` es CL-2 y `membership.*` revela afiliación laboral.
    // Dejar pasar el nombre convierte una búsqueda de capacidades en un
    // directorio de personas identificadas de otras instituciones.
    const tx = fakeTx(() => [ajena]);
    const filas = await buscarCapacidades(tx, ctx, {});
    const cruzada = filas.find((f) => f.id === "22222222-2222-4222-8222-222222222222")!;

    expect(cruzada.title).toBe("Manejo de cadena de frío");
    expect(cruzada.personName, "el nombre no cruza").toBeNull();
    expect(cruzada.personId, "ni el identificador, que es reidentificable").toBeUndefined();
    expect(JSON.stringify(cruzada)).not.toContain("Rodrigo");
  });

  it("de la propia organización SÍ trae el nombre", async () => {
    // El lado que debe pasar. Sin él, lo anterior se cumpliría con un servicio
    // que no devuelve nombres nunca, y eso no es el requisito.
    const tx = fakeTx(() => [propia]);
    const filas = await buscarCapacidades(tx, ctx, {});
    expect(filas[0]!.personName).toBe("María Fuentes");
  });

  it("una capacidad de organización ajena no inventa persona", async () => {
    const tx = fakeTx(() => [
      { id: "c", organization_id: "bbbbbbbb-0000-4000-8000-00000000000b", subject_type: "organizacion", title: "T" },
    ]);
    const filas = await buscarCapacidades(tx, ctx, {});
    expect(filas[0]!.personName).toBeNull();
  });

  it("marca qué filas son de fuera, para que la pantalla no las confunda", async () => {
    const tx = fakeTx(() => [propia, ajena]);
    const filas = await buscarCapacidades(tx, ctx, {});
    expect(filas.find((f) => f.id === "11111111-1111-4111-8111-111111111111")!.ownedByMe).toBe(true);
    expect(filas.find((f) => f.id === "22222222-2222-4222-8222-222222222222")!.ownedByMe).toBe(false);
  });
});

describe("búsqueda estructurada (RF-003)", () => {
  it("el texto viaja como parámetro, jamás interpolado", async () => {
    // Aquí hay lectura CRUZADA autorizada: RLS ya no acota al tenant propio, así
    // que una interpolación no la repara nadie.
    const tx = fakeTx(base(() => []));
    await buscarCapacidades(tx, ctx, { q: "'; DROP TABLE capability; --" });

    const sel = tx.calls.find((c) => c.sql.includes("FROM capability"))!;
    expect(sel.sql).not.toContain("DROP TABLE");
    expect(sel.params.some((p) => String(p).includes("DROP TABLE"))).toBe(true);
  });

  it("un estado de validación inventado es 400, no una lista vacía", async () => {
    const tx = fakeTx(base(() => []));
    await expect(
      buscarCapacidades(tx, ctx, { validationStatus: "casi" }),
    ).rejects.toMatchObject({ code: "VT_VALIDATION_FAILED" });
  });

  it("«sólo las mías» acota a la organización activa", async () => {
    const tx = fakeTx(base(() => []));
    await buscarCapacidades(tx, ctx, { onlyMine: true });
    const sel = tx.calls.find((c) => c.sql.includes("FROM capability"))!;
    expect(sel.sql).toContain("organization_id = ");
    expect(sel.params).toContain("aaaaaaaa-0000-4000-8000-00000000000a");
  });
});

describe("validación (RF-005)", () => {
  it("validar deja constancia de quién y cuándo", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM capability\b/.test(sql)
        ? [{
            id: "11111111-1111-4111-8111-111111111111",
            organization_id: "aaaaaaaa-0000-4000-8000-00000000000a",
            validation_status: "declarada",
            created_by: "99999999-0000-4000-8000-000000000099",
          }]
        : null,
    ));
    await validarCapacidad(tx, ctx, "11111111-1111-4111-8111-111111111111", "validada");
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE capability"))!;
    expect(upd.sql).toContain("validated_at");
    expect(upd.params).toContain("31313131-0000-4000-8000-000000000031");
  });

  it("sin autor (created_by IS NULL), validar responde 403 VT_AUTH_FORBIDDEN (I-14, A3)", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM capability\b/.test(sql)
        ? [{
            id: "11111111-1111-4111-8111-111111111111",
            organization_id: "aaaaaaaa-0000-4000-8000-00000000000a",
            validation_status: "declarada",
            created_by: null,
          }]
        : null,
    ));
    await expect(validarCapacidad(tx, ctx, "11111111-1111-4111-8111-111111111111", "validada")).rejects.toMatchObject({
      code: "VT_AUTH_FORBIDDEN",
      message: expect.stringMatching(/no consta quién registró la capacidad/i),
    });
    // Concilio del 09-10 (P2): el mensaje no promete una vía que no existe.
    // Ninguna ruta de plataforma valida capacidades.
    const error = await validarCapacidad(tx, ctx, "11111111-1111-4111-8111-111111111111", "validada").catch(
      (e: Error) => e,
    );
    expect((error as Error).message).not.toMatch(/plataforma|resolver/i);
    expect((error as Error).message).toMatch(/no se puede validar ni rechazar desde la aplicación/i);
  });

  it("la autora no puede validar ni rechazar su propia capacidad (segregación maker-checker, 403, M4)", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM capability\b/.test(sql)
        ? [{
            id: "11111111-1111-4111-8111-111111111111",
            organization_id: "aaaaaaaa-0000-4000-8000-00000000000a",
            validation_status: "declarada",
            created_by: ctx.identityId,
          }]
        : null,
    ));
    await expect(validarCapacidad(tx, ctx, "11111111-1111-4111-8111-111111111111", "validada")).rejects.toMatchObject({
      code: "VT_AUTH_FORBIDDEN",
      message: expect.stringMatching(/registraste tú/i),
    });
    await expect(validarCapacidad(tx, ctx, "11111111-1111-4111-8111-111111111111", "rechazada")).rejects.toMatchObject({
      code: "VT_AUTH_FORBIDDEN",
      message: expect.stringMatching(/registraste tú/i),
    });
  });

  it("la autora sí puede pasar su propia capacidad a en_revision (I-15, M3)", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM capability\b/.test(sql)
        ? [{
            id: "11111111-1111-4111-8111-111111111111",
            organization_id: "aaaaaaaa-0000-4000-8000-00000000000a",
            validation_status: "declarada",
            created_by: ctx.identityId,
          }]
        : null,
    ));
    await expect(validarCapacidad(tx, ctx, "11111111-1111-4111-8111-111111111111", "en_revision")).resolves.toBeDefined();
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE capability"))!;
    expect(upd.params).toContain("en_revision");
  });

  it("no se valida la capacidad de otra organización, aunque se vea", async () => {
    // Se ve por la política de lectura del ecosistema; escribirla no afectaría
    // ninguna fila y el servicio devolvería «éxito» sobre nada.
    const tx = fakeTx(base((sql) =>
      /FROM capability\b/.test(sql)
        ? [{ id: "22222222-2222-4222-8222-222222222222", organization_id: "bbbbbbbb-0000-4000-8000-00000000000b", validation_status: "declarada" }]
        : null,
    ));
    await expect(validarCapacidad(tx, ctx, "22222222-2222-4222-8222-222222222222", "validada")).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
    });
  });

  it("un estado inventado es 400", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM capability\b/.test(sql) ? [{ id: "11111111-1111-4111-8111-111111111111", organization_id: "aaaaaaaa-0000-4000-8000-00000000000a" }] : null,
    ));
    await expect(validarCapacidad(tx, ctx, "11111111-1111-4111-8111-111111111111", "casi")).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
    expect(ESTADOS_DE_VALIDACION).toContain("rechazada");
  });
});

describe("visibilidad (RF-007)", () => {
  it("compartir con el ecosistema es un cambio explícito", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM capability\b/.test(sql) ? [{ id: "11111111-1111-4111-8111-111111111111", organization_id: "aaaaaaaa-0000-4000-8000-00000000000a" }] : null,
    ));
    await cambiarVisibilidad(tx, ctx, "11111111-1111-4111-8111-111111111111", "ecosistema");
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE capability"))!;
    expect(upd.params).toContain("ecosistema");
  });

  it("«regional» se rechaza con un mensaje que dice por qué", async () => {
    // No es un valor olvidado: RF-007 lo pide y no se puede imponer, porque
    // `organization.ecosystem_id` es una columna sin tabla y nula en todas las
    // filas. Un 400 mudo haría pensar en una errata.
    const tx = fakeTx(base((sql) =>
      /FROM capability\b/.test(sql) ? [{ id: "11111111-1111-4111-8111-111111111111", organization_id: "aaaaaaaa-0000-4000-8000-00000000000a" }] : null,
    ));
    await expect(cambiarVisibilidad(tx, ctx, "11111111-1111-4111-8111-111111111111", "regional")).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
    await expect(cambiarVisibilidad(tx, ctx, "11111111-1111-4111-8111-111111111111", "regional")).rejects.toThrow(/región/i);
    expect(VISIBILIDADES).toEqual(["institucional", "ecosistema"]);
  });

  it("no se cambia la visibilidad de una capacidad ajena", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM capability\b/.test(sql) ? [{ id: "22222222-2222-4222-8222-222222222222", organization_id: "bbbbbbbb-0000-4000-8000-00000000000b" }] : null,
    ));
    await expect(cambiarVisibilidad(tx, ctx, "22222222-2222-4222-8222-222222222222", "institucional")).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
    });
  });
});

describe("edición (RF-001/Punto 2, I-13, M2, B5)", () => {
  it("editar el contenido de una capacidad validada la devuelve a declarada y limpia el sello (I-13)", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM capability\b/.test(sql)
        ? [{
            id: "11111111-1111-4111-8111-111111111111",
            organization_id: "aaaaaaaa-0000-4000-8000-00000000000a",
            title: "Título original",
            validation_status: "validada",
            validated_at: new Date().toISOString(),
            validated_by: "99999999-0000-4000-8000-000000000099",
          }]
        : null,
    ));
    await actualizarCapacidad(tx, ctx, "11111111-1111-4111-8111-111111111111", {
      title: "Título modificado",
    });
    const sel = tx.calls.find((c) => c.sql.includes("FOR UPDATE"))!;
    expect(sel).toBeDefined();
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE capability"))!;
    expect(upd.sql).toContain("validation_status = 'declarada'");
    expect(upd.sql).toContain("validated_at = NULL");
    expect(upd.sql).toContain("validated_by = NULL");
  });

  it.each([
    { previo: "validada", codigo: "sello_anulado" },
    { previo: "rechazada", codigo: "sello_anulado" },
    { previo: "en_revision", codigo: "revision_anulada" },
  ])(
    "un cambio real sobre una $previo deja en la bitácora el código $codigo, y sólo códigos (I-13)",
    async ({ previo, codigo }) => {
      const tx = fakeTx(base((sql) =>
        /FROM capability\b/.test(sql)
          ? [{
              id: "11111111-1111-4111-8111-111111111111",
              organization_id: "aaaaaaaa-0000-4000-8000-00000000000a",
              title: "Título original",
              subject_type: "organizacion",
              validation_status: previo,
            }]
          : null,
      ));
      await actualizarCapacidad(tx, ctx, "11111111-1111-4111-8111-111111111111", {
        title: "Título modificado",
      });
      const ev = tx.calls.find((c) => c.sql.includes("INSERT INTO audit_event"))!;
      expect(ev.params[2]).toBe("CapabilityUpdated");
      expect(JSON.parse(String(ev.params[6]))).toEqual({
        subjectId: "11111111-1111-4111-8111-111111111111",
        code: codigo,
        from: previo,
        to: "declarada",
      });
    },
  );

  it("editar una declarada no anula nada: el evento no lleva código (I-13)", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM capability\b/.test(sql)
        ? [{
            id: "11111111-1111-4111-8111-111111111111",
            organization_id: "aaaaaaaa-0000-4000-8000-00000000000a",
            title: "Título original",
            subject_type: "organizacion",
            validation_status: "declarada",
          }]
        : null,
    ));
    await actualizarCapacidad(tx, ctx, "11111111-1111-4111-8111-111111111111", {
      title: "Título modificado",
    });
    const ev = tx.calls.find((c) => c.sql.includes("INSERT INTO audit_event"))!;
    expect(JSON.parse(String(ev.params[6]))).toEqual({
      subjectId: "11111111-1111-4111-8111-111111111111",
    });
  });

  it("PATCH subjectType: 'persona' sobre capacidad no-persona da 400 VT_VALIDATION_FAILED (M2)", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM capability\b/.test(sql)
        ? [{
            id: "11111111-1111-4111-8111-111111111111",
            organization_id: "aaaaaaaa-0000-4000-8000-00000000000a",
            title: "Capacidad de organización",
            subject_type: "organizacion",
            subject_person_id: null,
          }]
        : null,
    ));
    await expect(
      actualizarCapacidad(tx, ctx, "11111111-1111-4111-8111-111111111111", {
        subjectType: "persona",
      }),
    ).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
      message: expect.stringMatching(/no se puede cambiar el tipo a persona/i),
    });
  });

  it("PATCH {} vacío no escribe ni audita (B5)", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM capability\b/.test(sql)
        ? [{
            id: "11111111-1111-4111-8111-111111111111",
            organization_id: "aaaaaaaa-0000-4000-8000-00000000000a",
            title: "Capacidad intacta",
          }]
        : null,
    ));
    const r = await actualizarCapacidad(tx, ctx, "11111111-1111-4111-8111-111111111111", {});
    expect(r.fila.title).toBe("Capacidad intacta");
    expect(r.validacionAnulada, "no escribió nada: no anuló nada").toBeNull();
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE capability"));
    expect(upd).toBeUndefined();
  });

  it.each([
    { previo: "validada", cambia: true, esperado: "sello_anulado" },
    { previo: "rechazada", cambia: true, esperado: "sello_anulado" },
    { previo: "en_revision", cambia: true, esperado: "revision_anulada" },
    { previo: "declarada", cambia: true, esperado: null },
    { previo: "validada", cambia: false, esperado: null },
    { previo: "en_revision", cambia: false, esperado: null },
  ])(
    "editar devuelve qué anuló: sobre una $previo, cambia=$cambia → $esperado, igual que el código de la bitácora",
    async ({ previo, cambia, esperado }) => {
      const tx = fakeTx(base((sql) =>
        /FROM capability\b/.test(sql)
          ? [{
              id: "11111111-1111-4111-8111-111111111111",
              organization_id: "aaaaaaaa-0000-4000-8000-00000000000a",
              title: "Título original",
              subject_type: "organizacion",
              validation_status: previo,
            }]
          : null,
      ));
      const r = await actualizarCapacidad(tx, ctx, "11111111-1111-4111-8111-111111111111", {
        title: cambia ? "Título modificado" : "Título original",
      });
      expect(r.validacionAnulada).toBe(esperado);
      const ev = tx.calls.find((c) => c.sql.includes("INSERT INTO audit_event"));
      const enBitacora = ev ? (JSON.parse(String(ev.params[6])) as { code?: string }).code ?? null : null;
      expect(enBitacora, "lo que se le dice a la pantalla es lo que queda escrito").toBe(esperado);
    },
  );
});

/**
 * Concilio del 09-10-2026, objeción de CONTRA. Los cuatro casos de
 * `capacidades-http.test.ts`, aquí sin base: lo que se mide es la DECISIÓN del
 * servicio, que con PostgreSQL delante tarda segundos en señalar a su causa.
 */
describe("#344 punto 2, concilio del 09-10: el control de dos personas", () => {
  const CAP = "11111111-1111-4111-8111-111111111111";
  const ORG = "aaaaaaaa-0000-4000-8000-00000000000a";
  const YO = ctx.identityId;
  const OTRA = "99999999-0000-4000-8000-000000000099";
  const TERCERA = "88888888-0000-4000-8000-000000000088";

  /** Una capacidad propia con lo que diga `fila`, y las gestoras activas de la universidad. */
  const conFila = (fila: Record<string, unknown>, gestoras: string[] = [YO, OTRA, TERCERA]) =>
    fakeTx(
      base((sql) => {
        if (/FROM capability\b/.test(sql)) return [{ id: CAP, organization_id: ORG, ...fila }];
        if (/FROM active_membership\b/.test(sql)) return gestoras.map((g) => ({ vt_identity_id: g }));
        return null;
      }),
    );
  const escrituras = (tx: ReturnType<typeof fakeTx>) =>
    tx.calls.filter((c) => /UPDATE capability|INSERT INTO audit_event/.test(c.sql));

  it("1 · quien editó por última vez no valida ni rechaza, aunque no sea la autora", async () => {
    for (const estado of ["validada", "rechazada"]) {
      const tx = conFila({ validation_status: "declarada", created_by: OTRA, last_edited_by: YO });
      await expect(validarCapacidad(tx, ctx, CAP, estado)).rejects.toMatchObject({
        code: "VT_AUTH_FORBIDDEN",
        message: expect.stringMatching(/editaste/i),
      });
      expect(escrituras(tx), "denegar no escribe").toEqual([]);
    }
  });

  describe("P3b: cuando nadie más puede validar, el mensaje dice el paso real", () => {
    const mensajeAlValidar = async (fila: Record<string, unknown>, gestoras: string[]) =>
      (
        (await validarCapacidad(
          conFila({ validation_status: "declarada", ...fila }, gestoras),
          ctx,
          CAP,
          "validada",
        ).catch((e: Error) => e)) as Error
      ).message;
    const motivoEnPantalla = async (fila: Record<string, unknown>, gestoras: string[]) =>
      (
        await buscarCapacidades(
          conFila({ validation_status: "declarada", subject_type: "organizacion", title: "T", ...fila }, gestoras),
          ctx,
          {},
        )
      )[0]!.motivoNoPuedeValidar;

    const casos = [
      { caso: "una sola gestora, que es la autora", fila: { created_by: YO, last_edited_by: YO }, gestoras: [YO], nadieMas: true },
      { caso: "dos gestoras: una la registró y la otra la editó", fila: { created_by: OTRA, last_edited_by: YO }, gestoras: [YO, OTRA], nadieMas: true },
      { caso: "dos gestoras y la otra no la tocó", fila: { created_by: YO, last_edited_by: YO }, gestoras: [YO, OTRA], nadieMas: false },
      { caso: "tres gestoras: una la registró y otra la editó", fila: { created_by: OTRA, last_edited_by: YO }, gestoras: [YO, OTRA, TERCERA], nadieMas: false },
    ];

    it.each(casos)("$caso", async ({ fila, gestoras, nadieMas }) => {
      const delError = await mensajeAlValidar(fila, gestoras);
      // El 403 y la pantalla dicen lo MISMO: con el botón deshabilitado, el
      // motivo de la proyección es el único que la persona llega a leer.
      expect(await motivoEnPantalla(fila, gestoras)).toBe(delError);
      if (nadieMas) {
        expect(delError).toMatch(/no tiene otra persona gestora que pueda/i);
        expect(delError).toMatch(/administración de la plataforma/i);
        expect(delError).toMatch(/queda sin validar/i);
      } else {
        expect(delError).toMatch(/tiene que hacerlo otra persona gestora de tu universidad/i);
        expect(delError).not.toMatch(/plataforma/i);
      }
      expect(delError).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/i);
    });

    it("la lista de gestoras se consulta una vez por petición, y sólo si hay un motivo que redactar", async () => {
      const filas = (over: Record<string, unknown>[]) =>
        fakeTx((sql) =>
          /FROM active_membership\b/.test(sql)
            ? [{ vt_identity_id: YO }]
            : over.map((o, i) => ({
                id: `1111111${i}-1111-4111-8111-111111111111`,
                organization_id: ORG,
                subject_type: "organizacion",
                title: "T",
                validation_status: "declarada",
                ...o,
              })),
        );
      const consultas = (tx: ReturnType<typeof fakeTx>) =>
        tx.calls.filter((c) => /FROM active_membership\b/.test(c.sql));

      const tresMias = filas([{ created_by: YO }, { created_by: YO }, { created_by: YO }]);
      await buscarCapacidades(tresMias, ctx, {});
      expect(consultas(tresMias)).toHaveLength(1);
      // Los roles salen de la lista que comparte con el guard, no de un literal propio.
      expect(consultas(tresMias)[0]!.params).toEqual([ORG, ["gestor_institucional"]]);

      const ningunaMia = filas([{ created_by: OTRA }, { created_by: null }]);
      await buscarCapacidades(ningunaMia, ctx, {});
      expect(consultas(ningunaMia)).toHaveLength(0);
    });
  });

  it("validar bloquea la fila antes de decidir: la primera consulta es un SELECT … FOR UPDATE", async () => {
    const tx = conFila({ validation_status: "declarada", created_by: OTRA, last_edited_by: OTRA });
    await validarCapacidad(tx, ctx, CAP, "validada");
    const sobreLaTabla = tx.calls.filter((c) => /\bcapability\b/.test(c.sql));
    expect(sobreLaTabla[0]!.sql).toMatch(/SELECT \* FROM capability WHERE id = \$1 FOR UPDATE/);
    expect(sobreLaTabla.at(-1)!.sql).toContain("UPDATE capability");
  });

  it("quien registró sigue impedida aunque después editara otra persona", async () => {
    const tx = conFila({ validation_status: "declarada", created_by: YO, last_edited_by: OTRA });
    await expect(validarCapacidad(tx, ctx, CAP, "validada")).rejects.toMatchObject({
      code: "VT_AUTH_FORBIDDEN",
      message: expect.stringMatching(/registraste tú/i),
    });
  });

  it("una tercera persona, que ni registró ni editó, sí valida", async () => {
    const tx = conFila({ validation_status: "declarada", created_by: OTRA, last_edited_by: TERCERA });
    await expect(validarCapacidad(tx, ctx, CAP, "validada")).resolves.toBeDefined();
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE capability"))!;
    expect(upd.params).toContain(YO);
  });

  it("sin last_edited_by (fila anterior a la 0091) se segrega contra quien registró", async () => {
    const ajena = conFila({ validation_status: "declarada", created_by: OTRA, last_edited_by: null });
    await expect(validarCapacidad(ajena, ctx, CAP, "validada")).resolves.toBeDefined();
    const mia = conFila({ validation_status: "declarada", created_by: YO, last_edited_by: null });
    await expect(validarCapacidad(mia, ctx, CAP, "validada")).rejects.toMatchObject({
      code: "VT_AUTH_FORBIDDEN",
    });
  });

  it("registrar y editar de verdad escriben last_edited_by; validar y cambiar la visibilidad, no", async () => {
    const alta = fakeTx(base());
    await crearCapacidad(alta, ctx, { subjectType: "organizacion", title: "Algo" });
    const ins = alta.calls.find((c) => c.sql.includes("INSERT INTO capability"))!;
    expect(ins.sql).toMatch(/created_by, last_edited_by/);
    expect(ins.sql).toMatch(/VALUES \(\$1, \$2, \$2,/);
    expect(ins.params[1]).toBe(YO);

    const edicion = conFila({ title: "Antes", subject_type: "organizacion", created_by: OTRA, last_edited_by: OTRA });
    await actualizarCapacidad(edicion, ctx, CAP, { title: "Después" });
    const upd = edicion.calls.find((c) => c.sql.includes("UPDATE capability"))!;
    expect(upd.sql).toContain("last_edited_by = $9");
    expect(upd.params[8]).toBe(YO);

    // Las dos escrituras que NO son de contenido. Si una de ellas tocara la
    // columna, borraría quién escribió el texto y esa persona podría validarlo.
    const dictamen = conFila({ validation_status: "declarada", created_by: OTRA, last_edited_by: TERCERA });
    await validarCapacidad(dictamen, ctx, CAP, "validada");
    const visibilidad = conFila({ created_by: OTRA, last_edited_by: TERCERA });
    await cambiarVisibilidad(visibilidad, ctx, CAP, "ecosistema");
    for (const tx of [dictamen, visibilidad]) {
      const sql = tx.calls.find((c) => c.sql.includes("UPDATE capability"))!.sql;
      expect(sql).not.toContain("last_edited_by");
    }
  });

  it("2 · la autora no revierte un rechazo ajeno, ni con «declarada» ni pidiendo revisión", async () => {
    for (const estado of ["declarada", "en_revision"]) {
      const tx = conFila({
        validation_status: "rechazada",
        created_by: YO,
        last_edited_by: YO,
        validated_by: OTRA,
        validated_at: new Date().toISOString(),
      });
      await expect(validarCapacidad(tx, ctx, CAP, estado)).rejects.toMatchObject({
        code: "VT_AUTH_FORBIDDEN",
        message: expect.stringMatching(/rechazo/i),
      });
      expect(escrituras(tx)).toEqual([]);
    }
  });

  it("3 · la autora no quita el sello de validación que puso otra persona", async () => {
    for (const estado of ["declarada", "en_revision"]) {
      const tx = conFila({
        validation_status: "validada",
        created_by: YO,
        last_edited_by: YO,
        validated_by: OTRA,
        validated_at: new Date().toISOString(),
      });
      await expect(validarCapacidad(tx, ctx, CAP, estado)).rejects.toMatchObject({
        code: "VT_AUTH_FORBIDDEN",
        message: expect.stringMatching(/validaci[oó]n/i),
      });
      expect(escrituras(tx)).toEqual([]);
    }
  });

  it("la última editora tampoco quita el sello ajeno; una tercera persona, sí", async () => {
    const sellada = {
      validation_status: "validada",
      created_by: OTRA,
      validated_by: TERCERA,
      validated_at: new Date().toISOString(),
    };
    const editora = conFila({ ...sellada, last_edited_by: YO });
    await expect(validarCapacidad(editora, ctx, CAP, "declarada")).rejects.toMatchObject({
      code: "VT_AUTH_FORBIDDEN",
      message: expect.stringMatching(/editaste tú/i),
    });
    const tercera = conFila({ ...sellada, last_edited_by: OTRA });
    await expect(validarCapacidad(tercera, ctx, CAP, "declarada")).resolves.toBeDefined();
  });

  it("quien puso el dictamen lo retira aunque sea la autora (fila anterior al control), y no se lo vuelve a dar", async () => {
    const autosellada = {
      validation_status: "validada",
      created_by: YO,
      last_edited_by: YO,
      validated_by: YO,
      validated_at: new Date().toISOString(),
    };
    for (const estado of ["declarada", "en_revision"]) {
      const tx = conFila(autosellada);
      await expect(validarCapacidad(tx, ctx, CAP, estado)).resolves.toBeDefined();
    }
    // Cambiar su validada por una rechazada sería un dictamen nuevo: negado.
    await expect(validarCapacidad(conFila(autosellada), ctx, CAP, "rechazada")).rejects.toMatchObject({
      code: "VT_AUTH_FORBIDDEN",
    });
  });

  /**
   * H-10 del CONTRA de la segunda vuelta: dos mensajes mandaban a alguien que
   * tampoco puede. Aquí se mide el texto de `motivoDeNoRetirarDictamen` con las
   * filas del hallazgo, por las dos puertas por las que sale: el 403 de
   * `validarCapacidad` y el motivo de la proyección, que tienen que coincidir.
   */
  describe("H-10: quién puede quitar el dictamen, dicho sin mandar a quien tampoco puede", () => {
    const AUTORA = OTRA;
    const VALIDADORA = TERCERA;
    const CUARTA = "77777777-0000-4000-8000-000000000077";

    /** El mismo mensaje por el 403 y por la pantalla; si difieren, falla aquí. */
    const mensajeAlQuitar = async (fila: Record<string, unknown>, gestoras: string[]) => {
      const completa = { subject_type: "organizacion", title: "T", validated_at: new Date().toISOString(), ...fila };
      const delError = (
        (await validarCapacidad(conFila(completa, gestoras), ctx, CAP, "declarada").catch(
          (e: Error) => e,
        )) as Error
      ).message;
      const dto = (await buscarCapacidades(conFila(completa, gestoras), ctx, {}))[0]!;
      expect(dto.puedeRetirarDictamen).toBe(false);
      expect(dto.motivoNoPuedeRetirarDictamen, "la pantalla y el 403 dicen lo mismo").toBe(delError);
      expect(delError).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/i);
      return delError;
    };

    // (a) A registró, YO edité por última vez, C validó.
    const editadaPorMi = { validation_status: "validada", created_by: AUTORA, last_edited_by: YO, validated_by: VALIDADORA };

    it("(a) autora A, editora yo, validadora C y nadie más: sólo se nombra a quien la validó", async () => {
      const mensaje = await mensajeAlQuitar(editadaPorMi, [AUTORA, YO, VALIDADORA]);
      expect(mensaje).toMatch(/editaste tú por última vez/i);
      expect(mensaje).toMatch(/puede quitarla quien la validó\./i);
      // La única «otra persona gestora» es la autora, que tampoco puede.
      expect(mensaje).not.toMatch(/otra persona gestora/i);
      expect(mensaje).not.toMatch(/persona gestora que no/i);
      // Y el paso que siempre existe.
      expect(mensaje).toMatch(/edítala/i);
    });

    it("(a) con una cuarta gestora que ni registró ni editó: también se la nombra, y se dice cuál", async () => {
      const mensaje = await mensajeAlQuitar(editadaPorMi, [AUTORA, YO, VALIDADORA, CUARTA]);
      expect(mensaje).toMatch(/quien la validó, o una persona gestora que no la haya registrado ni editado/i);
    });

    it("(a) si quien la validó ya no es gestora y no queda nadie más: se dice, y queda el paso de editar", async () => {
      const mensaje = await mensajeAlQuitar(editadaPorMi, [AUTORA, YO]);
      expect(mensaje).toMatch(/no queda en tu universidad nadie que pueda quitarla/i);
      expect(mensaje).not.toMatch(/quien la validó/i);
      expect(mensaje).toMatch(/edítala/i);
    });

    it("(a) lo mismo con un rechazo: quién puede retirarlo, y que corregir el contenido la devuelve a declarada", async () => {
      const rechazada = { ...editadaPorMi, validation_status: "rechazada" };
      const mensaje = await mensajeAlQuitar(rechazada, [AUTORA, YO, VALIDADORA]);
      expect(mensaje).toMatch(/rechazo/i);
      expect(mensaje).toMatch(/puede retirarlo quien la rechazó\./i);
      expect(mensaje).not.toMatch(/otra persona gestora/i);
      // No se promete que «otra persona gestora podrá validarla»: con dos
      // gestoras, después de que edite la segunda no queda quien valide.
      expect(mensaje).not.toMatch(/podrá validarla/i);
      expect(mensaje).toMatch(/vuelve a «declarada»/i);
    });

    // (b) No consta quién la registró; C la validó; pregunta otra gestora.
    const sinAutora = { validation_status: "validada", created_by: null, last_edited_by: null, validated_by: VALIDADORA };

    it("(b) sin autora: no se dice «sólo puede quitarla quien la puso», porque editarla también la anula", async () => {
      const mensaje = await mensajeAlQuitar(sinAutora, [YO, VALIDADORA]);
      expect(mensaje).toMatch(/no consta quién registró/i);
      expect(mensaje).not.toMatch(/sólo puede/i);
      expect(mensaje).toMatch(/puede quitarla quien la validó/i);
      expect(mensaje).toMatch(/edítala/i);
      expect(mensaje).toMatch(/vuelve a «declarada»/i);
    });

    it("(b) sin autora y sin que quien la validó siga de gestora: queda sólo el paso de editar", async () => {
      const mensaje = await mensajeAlQuitar(sinAutora, [YO]);
      expect(mensaje).not.toMatch(/quien la validó/i);
      expect(mensaje).not.toMatch(/sólo puede/i);
      expect(mensaje).toMatch(/edítala/i);
    });

    it("(b) sin autora, sobre un rechazo: tampoco promete que después se pueda validar (I-14)", async () => {
      const mensaje = await mensajeAlQuitar({ ...sinAutora, validation_status: "rechazada" }, [YO, VALIDADORA]);
      expect(mensaje).toMatch(/rechazo/i);
      expect(mensaje).not.toMatch(/sólo puede/i);
      expect(mensaje).not.toMatch(/podrá validarla|validarla de nuevo/i);
    });

    it("el paso de editar existe de verdad: un cambio real sobre una validada sin autora la deja declarada", async () => {
      const tx = conFila({ ...sinAutora, title: "Antes", subject_type: "organizacion" });
      await actualizarCapacidad(tx, ctx, CAP, { title: "Después" });
      const upd = tx.calls.find((c) => c.sql.includes("UPDATE capability"))!;
      expect(upd.sql).toContain("validation_status = 'declarada'");
    });
  });

  it("entre declarada y en_revision no hay dictamen: la autora pide revisión y la retira", async () => {
    const mia = { created_by: YO, last_edited_by: YO };
    await expect(
      validarCapacidad(conFila({ ...mia, validation_status: "declarada" }), ctx, CAP, "en_revision"),
    ).resolves.toBeDefined();
    await expect(
      validarCapacidad(conFila({ ...mia, validation_status: "en_revision" }), ctx, CAP, "declarada"),
    ).resolves.toBeDefined();
  });

  it("la proyección dice a quien mira si puede retirar el dictamen, y sólo cuando lo hay", async () => {
    const fila = (over: Record<string, unknown>) =>
      fakeTx(() => [{ id: CAP, organization_id: ORG, subject_type: "organizacion", title: "T", ...over }]);
    const ver = async (over: Record<string, unknown>) => (await buscarCapacidades(fila(over), ctx, {}))[0]!;

    const sinDictamen = await ver({ validation_status: "declarada", created_by: OTRA });
    expect(sinDictamen.puedeRetirarDictamen).toBe(false);
    expect(sinDictamen.motivoNoPuedeRetirarDictamen).toBeNull();

    const ajenoSobreLaMia = await ver({ validation_status: "rechazada", created_by: YO, validated_by: OTRA });
    expect(ajenoSobreLaMia.puedeRetirarDictamen).toBe(false);
    expect(ajenoSobreLaMia.motivoNoPuedeRetirarDictamen).toMatch(/rechazo/i);

    const elMio = await ver({ validation_status: "validada", created_by: OTRA, validated_by: YO });
    expect(elMio.puedeRetirarDictamen).toBe(true);
    expect(elMio.motivoNoPuedeRetirarDictamen).toBeNull();

    // De otra organización no hay nada que decir.
    const ajena = await ver({
      organization_id: "bbbbbbbb-0000-4000-8000-00000000000b",
      validation_status: "validada",
      created_by: OTRA,
      validated_by: TERCERA,
    });
    expect(ajena.puedeValidar).toBe(false);
    expect(ajena.motivoNoPuedeValidar).toBeNull();
    expect(ajena.puedeRetirarDictamen).toBe(false);
    expect(ajena.motivoNoPuedeRetirarDictamen).toBeNull();
  });

  /**
   * H-1 del CONTRA de la segunda vuelta. La proyección decidía sólo por quién
   * registró, editó y selló; el guard decide además por rol y tipo. Con una
   * capacidad sellada por su propia autora —el caso real de la empresa— la
   * pantalla decía «puede quitar» y el servidor respondía 403.
   */
  describe("H-1: la proyección no concede lo que el guard niega", () => {
    const autosellada = {
      subject_type: "organizacion",
      title: "Sellada por su autora",
      validation_status: "validada",
      created_by: YO,
      validated_by: YO,
      validated_at: new Date().toISOString(),
    };
    const ver = async (quien: Partial<RequestContext>, fila: Record<string, unknown>) => {
      const tx = conFila(fila);
      const dto = (await buscarCapacidades(tx, { ...ctx, ...quien } as RequestContext, {}))[0]!;
      return { dto, tx };
    };

    const sinDerecho: { caso: string; quien: Partial<RequestContext> }[] = [
      { caso: "representante empresarial en una empresa", quien: { role: "representante_empresarial", organizationKind: "empresa" } },
      { caso: "gestor institucional en una empresa (membresía anterior a la 0085)", quien: { role: "gestor_institucional", organizationKind: "empresa" } },
      { caso: "gestor regional en un organismo del Estado", quien: { role: "gestor_regional", organizationKind: "estado" } },
      { caso: "representante empresarial en una universidad", quien: { role: "representante_empresarial", organizationKind: "universidad" } },
      { caso: "gestor institucional sin tipo resuelto en el contexto", quien: { role: "gestor_institucional", organizationKind: undefined } },
    ];

    it.each(sinDerecho)("$caso: ni valida ni retira, y el motivo es el 403 del guard", async ({ quien }) => {
      const impedimento = impedimentoParaMantenerCapacidades({ ...ctx, ...quien } as RequestContext);
      expect(impedimento, "el caso tiene que ser uno que el guard niega").not.toBeNull();
      const delGuard = mensajeDeNoMantenerCapacidades(impedimento!);

      const { dto, tx } = await ver(quien, autosellada);
      expect(dto.ownedByMe).toBe(true);
      expect(dto.puedeValidar).toBe(false);
      expect(dto.puedeRetirarDictamen, "aunque el sello sea suyo: el guard no le deja escribir").toBe(false);
      expect(dto.motivoNoPuedeValidar).toBe(delGuard);
      expect(dto.motivoNoPuedeRetirarDictamen).toBe(delGuard);
      // No se le habla de gestoras ni de su universidad, ni se cuenta cuántas hay.
      expect(dto.motivoNoPuedeValidar).not.toMatch(/tu universidad|gestora|incorpore/i);
      expect(tx.calls.filter((c) => /FROM active_membership\b/.test(c.sql))).toEqual([]);

      // Sin dictamen que retirar no hay motivo que dar, tampoco aquí.
      const { dto: declarada } = await ver(quien, { ...autosellada, validation_status: "declarada", validated_by: null, validated_at: null });
      expect(declarada.puedeRetirarDictamen).toBe(false);
      expect(declarada.motivoNoPuedeRetirarDictamen).toBeNull();
      expect(declarada.motivoNoPuedeValidar).toBe(delGuard);

      // Una capacidad que ni registró ni editó ni selló tampoco la valida.
      const { dto: deOtra } = await ver(quien, { ...autosellada, created_by: OTRA, validated_by: TERCERA });
      expect(deOtra.puedeValidar).toBe(false);
      expect(deOtra.puedeRetirarDictamen).toBe(false);
    });

    it("el lado que debe pasar: gestora institucional en una universidad decide por quién registró, editó y selló", async () => {
      const { dto: suya } = await ver({}, autosellada);
      expect(suya.puedeValidar).toBe(false);
      expect(suya.puedeRetirarDictamen, "su propio sello, en su universidad: sí lo retira").toBe(true);

      const { dto: deOtra } = await ver({}, { ...autosellada, created_by: OTRA, validated_by: TERCERA });
      expect(deOtra.puedeValidar).toBe(true);
      expect(deOtra.puedeRetirarDictamen).toBe(true);
    });
  });

  it("4 · un PATCH con los mismos valores no escribe ni audita, y la validada sigue sellada", async () => {
    const tx = conFila({
      title: "Planta piloto de secado",
      description: "Secado de fruta a baja temperatura",
      subject_type: "unidad",
      subject_person_id: null,
      subject_unit: "Facultad de Ingeniería",
      taxonomy_id: null,
      availability: null,
      validation_status: "validada",
      created_by: YO,
      last_edited_by: YO,
      validated_by: OTRA,
      validated_at: new Date().toISOString(),
    });
    // Lo que manda la página: los cinco campos, siempre; aquí con espacios de más.
    await actualizarCapacidad(tx, ctx, CAP, {
      title: "  Planta piloto de secado ",
      description: "Secado de fruta a baja temperatura",
      subjectType: "unidad",
      subjectUnit: "Facultad de Ingeniería",
      taxonomyId: null,
    });
    expect(escrituras(tx), "ningún valor difiere: no hay nada que escribir").toEqual([]);
  });
});
