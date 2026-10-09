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

const ctx: RequestContext = {
  requestId: "req-1",
  correlationId: "corr-1",
  identityId: "31313131-0000-4000-8000-000000000031",
  membershipId: "m-1",
  organizationId: "aaaaaaaa-0000-4000-8000-00000000000a",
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
    expect(upd.sql).toContain("validation_status = CASE WHEN $9 THEN 'declarada'");
    expect(upd.sql).toContain("validated_by = CASE WHEN $9 THEN NULL");
    expect(upd.params[8], "reinicia el estado").toBe(true);
    expect(upd.sql).toContain("updated_by = $10");
    expect(upd.params[9], "y deja quién editó").toBe(ctx.identityId);
  });

  const filaEn = (estado: string, extra: Record<string, unknown> = {}) => ({
    id: "11111111-1111-4111-8111-111111111111",
    organization_id: "aaaaaaaa-0000-4000-8000-00000000000a",
    subject_type: "organizacion",
    subject_person_id: null,
    subject_unit: null,
    title: "Título original",
    description: "Descripción original",
    taxonomy_id: null,
    availability: null,
    validation_status: estado,
    validated_at: estado === "validada" || estado === "rechazada" ? "2026-10-09T00:00:00Z" : null,
    validated_by:
      estado === "validada" || estado === "rechazada" ? "99999999-0000-4000-8000-000000000099" : null,
    created_by: ctx.identityId,
    updated_by: null,
    ...extra,
  });
  const txCon = (fila: Record<string, unknown>) =>
    fakeTx(base((sql) => (/FROM capability\b/.test(sql) ? [fila] : null)));
  const ID = "11111111-1111-4111-8111-111111111111";

  it.each(["validada", "rechazada", "en_revision", "declarada"])(
    "reenviar los mismos valores sobre una «%s» no escribe ni audita (I-13 modificada)",
    async (estado) => {
      const tx = txCon(filaEn(estado));
      // Lo que manda la página, sin tocar nada; con un espacio de más, que el
      // servicio recorta al guardar y por tanto tampoco es un cambio.
      const r = await actualizarCapacidad(tx, ctx, ID, {
        title: "  Título original ",
        description: "Descripción original",
        subjectType: "organizacion",
        taxonomyId: null,
        availability: "",
      });
      expect(r.validation_status).toBe(estado);
      expect(tx.calls.find((c) => c.sql.includes("UPDATE capability"))).toBeUndefined();
      expect(tx.calls.find((c) => c.sql.includes("INSERT INTO audit_event"))).toBeUndefined();
    },
  );

  it("un texto guardado sin recortar y reenviado tal cual no es un cambio", async () => {
    // `crearCapacidad` guarda la descripción como llega; el PATCH la recorta.
    const tx = txCon(filaEn("validada", { description: "  con espacios  " }));
    await actualizarCapacidad(tx, ctx, ID, { description: "  con espacios  " });
    expect(tx.calls.find((c) => c.sql.includes("UPDATE capability"))).toBeUndefined();
  });

  it.each([
    ["validada", "sello_anulado"],
    ["rechazada", "rechazo_anulado"],
    ["en_revision", "revision_reiniciada"],
  ])(
    "un cambio real sobre una «%s» la reinicia y deja el código %s en la bitácora",
    async (estado, codigo) => {
      const tx = txCon(filaEn(estado));
      await actualizarCapacidad(tx, ctx, ID, { description: "Otra descripción" });
      const upd = tx.calls.find((c) => c.sql.includes("UPDATE capability"))!;
      expect(upd.params[8]).toBe(true);
      const ev = tx.calls.find((c) => c.sql.includes("INSERT INTO audit_event"))!;
      expect(ev.params[2]).toBe("CapabilityUpdated");
      const detalle = JSON.parse(String(ev.params[6])) as Record<string, unknown>;
      // Códigos y un id: ni el texto editado ni nada de una persona.
      expect(detalle).toEqual({ subjectId: ID, code: codigo, previous: estado });
      expect(JSON.stringify(detalle)).not.toContain("Otra descripción");
    },
  );

  it("un cambio real sobre una «declarada» no anula nada: evento sin código, estado intacto", async () => {
    const tx = txCon(filaEn("declarada"));
    await actualizarCapacidad(tx, ctx, ID, { title: "Otro título" });
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE capability"))!;
    expect(upd.params[8], "no reinicia").toBe(false);
    expect(upd.params[9], "pero sí deja quién editó").toBe(ctx.identityId);
    const ev = tx.calls.find((c) => c.sql.includes("INSERT INTO audit_event"))!;
    expect(JSON.parse(String(ev.params[6]))).toEqual({ subjectId: ID });
  });
});

describe("la regla de dos personas (I-14, I-15; concilio del 09-10-2026)", () => {
  const ID = "11111111-1111-4111-8111-111111111111";
  const OTRA = "99999999-0000-4000-8000-000000000099";
  const TERCERA = "88888888-0000-4000-8000-000000000088";
  const fila = (extra: Record<string, unknown>) => ({
    id: ID,
    organization_id: "aaaaaaaa-0000-4000-8000-00000000000a",
    subject_type: "organizacion",
    title: "T",
    validation_status: "declarada",
    validated_by: null,
    created_by: OTRA,
    updated_by: null,
    ...extra,
  });
  const txCon = (f: Record<string, unknown>) =>
    fakeTx(base((sql) => (/FROM capability\b/.test(sql) ? [f] : null)));
  const escribe = (tx: ReturnType<typeof fakeTx>) =>
    tx.calls.some((c) => c.sql.includes("UPDATE capability"));

  it("validar lee la fila con bloqueo, como la edición", async () => {
    const tx = txCon(fila({}));
    await validarCapacidad(tx, ctx, ID, "validada");
    expect(tx.calls.find((c) => /FROM capability\b/.test(c.sql))!.sql).toContain("FOR UPDATE");
  });

  it.each(["validada", "rechazada"])(
    "quien editó por última vez no pone «%s», aunque no la registrara",
    async (estado) => {
      const tx = txCon(fila({ updated_by: ctx.identityId }));
      await expect(validarCapacidad(tx, ctx, ID, estado)).rejects.toMatchObject({
        code: "VT_AUTH_FORBIDDEN",
        message: expect.stringMatching(/última persona que editó/i),
      });
      expect(escribe(tx)).toBe(false);
    },
  );

  it("si la última edición es de otra persona, un tercero sí dictamina", async () => {
    // El lado que debe pasar, y la fila anterior a la 0091: `updated_by` NULL
    // deja la regla apoyada sólo en la autora.
    for (const editor of [null, TERCERA]) {
      const tx = txCon(fila({ updated_by: editor }));
      await expect(validarCapacidad(tx, ctx, ID, "validada")).resolves.toBeDefined();
      expect(escribe(tx)).toBe(true);
    }
  });

  it.each([
    ["validada", "declarada", /quitar la validación/i],
    ["validada", "en_revision", /quitar la validación/i],
    ["rechazada", "declarada", /revertir el rechazo/i],
    ["rechazada", "en_revision", /revertir el rechazo/i],
  ])(
    "la autora no saca su capacidad de «%s» a «%s» si el dictamen es de otra persona",
    async (desde, hacia, mensaje) => {
      const tx = txCon(
        fila({ created_by: ctx.identityId, validation_status: desde, validated_by: OTRA }),
      );
      await expect(validarCapacidad(tx, ctx, ID, hacia)).rejects.toMatchObject({
        code: "VT_AUTH_FORBIDDEN",
        message: expect.stringMatching(mensaje),
      });
      expect(escribe(tx)).toBe(false);
    },
  );

  it("quien editó por última vez tampoco deshace el dictamen de otra persona", async () => {
    const tx = txCon(
      fila({ updated_by: ctx.identityId, validation_status: "rechazada", validated_by: TERCERA }),
    );
    await expect(validarCapacidad(tx, ctx, ID, "declarada")).rejects.toMatchObject({
      code: "VT_AUTH_FORBIDDEN",
    });
  });

  it("quien puso el dictamen, o un tercero, sí lo retira", async () => {
    for (const selladaPor of [ctx.identityId, TERCERA]) {
      const tx = txCon(fila({ validation_status: "validada", validated_by: selladaPor }));
      await expect(validarCapacidad(tx, ctx, ID, "declarada")).resolves.toBeDefined();
      expect(escribe(tx)).toBe(true);
    }
  });

  it("los mensajes dicen qué hacer y no prometen una vía que no existe", async () => {
    const sinAutora = txCon(fila({ created_by: null }));
    const err = await validarCapacidad(sinAutora, ctx, ID, "validada").catch((e) => e);
    // I-14: hoy ninguna ruta de plataforma valida capacidades.
    expect(err.message).not.toMatch(/debe resolverlo|lo resuelve/i);
    expect(err.message).toMatch(/no tiene una vía/i);

    const autora = txCon(fila({ created_by: ctx.identityId }));
    const err2 = await validarCapacidad(autora, ctx, ID, "validada").catch((e) => e);
    // P3b: con un solo gestor, hace falta otro y lo da la plataforma.
    expect(err2.message).toMatch(/otra persona con el rol de gestor institucional/i);
    expect(err2.message).toMatch(/administración de la plataforma/i);
    for (const m of [err.message, err2.message]) {
      expect(m, "sin identificadores internos").not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}|created_by|updated_by/i);
    }
  });

  describe("la proyección dice lo mismo que las escrituras, sin nombrar a nadie", () => {
    const leer = async (f: Record<string, unknown>) =>
      (await buscarCapacidades(txCon(f), ctx, {}))[0]!;

    it("tercero sobre una declarada: valida y puede pedir revisión", async () => {
      const c = await leer(fila({}));
      expect(c).toMatchObject({
        puedeValidar: true,
        motivoNoPuedeValidar: null,
        puedePedirRevision: true,
        puedeQuitarValidacion: false,
        motivoNoPuedeQuitarValidacion: null,
      });
    });

    it("autora: no valida, sí pide revisión", async () => {
      const c = await leer(fila({ created_by: ctx.identityId }));
      expect(c.puedeValidar).toBe(false);
      expect(c.motivoNoPuedeValidar).toMatch(/registraste tú/i);
      expect(c.puedePedirRevision).toBe(true);
    });

    it("última editora: no valida", async () => {
      const c = await leer(fila({ updated_by: ctx.identityId }));
      expect(c.puedeValidar).toBe(false);
      expect(c.motivoNoPuedeValidar).toMatch(/última persona que editó/i);
    });

    it("autora sobre un sello ajeno: no lo quita, y se le dice por qué", async () => {
      const c = await leer(
        fila({ created_by: ctx.identityId, validation_status: "validada", validated_by: OTRA }),
      );
      expect(c.puedeQuitarValidacion).toBe(false);
      expect(c.motivoNoPuedeQuitarValidacion).toMatch(/quitar la validación/i);
      expect(c.puedePedirRevision, "no hay atajo por «en revisión»").toBe(false);
    });

    it("quien selló: sí puede quitar su sello", async () => {
      const c = await leer(fila({ validation_status: "validada", validated_by: ctx.identityId }));
      expect(c.puedeQuitarValidacion).toBe(true);
      expect(c.motivoNoPuedeQuitarValidacion).toBeNull();
    });

    it("sin autora: no se valida", async () => {
      const c = await leer(fila({ created_by: null }));
      expect(c.puedeValidar).toBe(false);
      expect(c.motivoNoPuedeValidar).toMatch(/no consta quién registró la capacidad/i);
    });

    it("ajena: nada, y sin motivo que hable de su gente", async () => {
      const c = await leer(fila({ organization_id: "bbbbbbbb-0000-4000-8000-00000000000b" }));
      expect(c).toMatchObject({
        puedeValidar: false,
        motivoNoPuedeValidar: null,
        puedePedirRevision: false,
        puedeQuitarValidacion: false,
        motivoNoPuedeQuitarValidacion: null,
      });
    });

    it("ningún identificador de persona sale en la proyección", async () => {
      const c = await leer(
        fila({ updated_by: TERCERA, validation_status: "validada", validated_by: TERCERA }),
      );
      const json = JSON.stringify(c);
      expect(json).not.toContain(OTRA);
      expect(json).not.toContain(TERCERA);
      expect(json).not.toMatch(/createdBy|updatedBy|validatedBy|created_by|updated_by|validated_by/);
    });
  });
});

describe("edición: forma y vacío (M2, B5)", () => {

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
    expect(r.title).toBe("Capacidad intacta");
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE capability"));
    expect(upd).toBeUndefined();
  });
});
