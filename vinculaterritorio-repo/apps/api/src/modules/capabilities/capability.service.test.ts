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
  validarCapacidad,
  cambiarVisibilidad,
  ESTADOS_DE_VALIDACION,
  VISIBILIDADES,
  TIPOS_DE_SUJETO,
} from "./capability.service";

const ctx: RequestContext = {
  requestId: "req-1",
  correlationId: "corr-1",
  identityId: "id-maria",
  membershipId: "m-1",
  organizationId: "org-A",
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
  return [{ id: "cap-1", organization_id: "org-A" }];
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
    expect(ins.params[0]).toBe("org-A");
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
    id: "cap-2",
    organization_id: "org-B",
    subject_type: "persona",
    subject_person_id: "p-9",
    full_name: "Rodrigo Pérez",
    title: "Manejo de cadena de frío",
  };
  const propia = {
    id: "cap-1",
    organization_id: "org-A",
    subject_type: "persona",
    subject_person_id: "p-1",
    full_name: "María Fuentes",
    title: "Diseño de procesos",
  };

  it("de otra organización devuelve la capacidad SIN nombre ni identificador de persona", async () => {
    // `person.full_name` es CL-2 y `membership.*` revela afiliación laboral.
    // Dejar pasar el nombre convierte una búsqueda de capacidades en un
    // directorio de personas identificadas de otras instituciones.
    const tx = fakeTx(() => [ajena]);
    const filas = await buscarCapacidades(tx, ctx, {});
    const cruzada = filas.find((f) => f.id === "cap-2")!;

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
      { id: "c", organization_id: "org-B", subject_type: "organizacion", title: "T" },
    ]);
    const filas = await buscarCapacidades(tx, ctx, {});
    expect(filas[0]!.personName).toBeNull();
  });

  it("marca qué filas son de fuera, para que la pantalla no las confunda", async () => {
    const tx = fakeTx(() => [propia, ajena]);
    const filas = await buscarCapacidades(tx, ctx, {});
    expect(filas.find((f) => f.id === "cap-1")!.ownedByMe).toBe(true);
    expect(filas.find((f) => f.id === "cap-2")!.ownedByMe).toBe(false);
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
    expect(sel.params).toContain("org-A");
  });
});

describe("validación (RF-005)", () => {
  it("validar deja constancia de quién y cuándo", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM capability\b/.test(sql)
        ? [{ id: "cap-1", organization_id: "org-A", validation_status: "declarada" }]
        : null,
    ));
    await validarCapacidad(tx, ctx, "cap-1", "validada");
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE capability"))!;
    expect(upd.sql).toContain("validated_at");
    expect(upd.params).toContain("id-maria");
  });

  it("no se valida la capacidad de otra organización, aunque se vea", async () => {
    // Se ve por la política de lectura del ecosistema; escribirla no afectaría
    // ninguna fila y el servicio devolvería «éxito» sobre nada.
    const tx = fakeTx(base((sql) =>
      /FROM capability\b/.test(sql)
        ? [{ id: "cap-2", organization_id: "org-B", validation_status: "declarada" }]
        : null,
    ));
    await expect(validarCapacidad(tx, ctx, "cap-2", "validada")).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
    });
  });

  it("un estado inventado es 400", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM capability\b/.test(sql) ? [{ id: "cap-1", organization_id: "org-A" }] : null,
    ));
    await expect(validarCapacidad(tx, ctx, "cap-1", "casi")).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
    expect(ESTADOS_DE_VALIDACION).toContain("rechazada");
  });
});

describe("visibilidad (RF-007)", () => {
  it("compartir con el ecosistema es un cambio explícito", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM capability\b/.test(sql) ? [{ id: "cap-1", organization_id: "org-A" }] : null,
    ));
    await cambiarVisibilidad(tx, ctx, "cap-1", "ecosistema");
    const upd = tx.calls.find((c) => c.sql.includes("UPDATE capability"))!;
    expect(upd.params).toContain("ecosistema");
  });

  it("«regional» se rechaza con un mensaje que dice por qué", async () => {
    // No es un valor olvidado: RF-007 lo pide y no se puede imponer, porque
    // `organization.ecosystem_id` es una columna sin tabla y nula en todas las
    // filas. Un 400 mudo haría pensar en una errata.
    const tx = fakeTx(base((sql) =>
      /FROM capability\b/.test(sql) ? [{ id: "cap-1", organization_id: "org-A" }] : null,
    ));
    await expect(cambiarVisibilidad(tx, ctx, "cap-1", "regional")).rejects.toMatchObject({
      code: "VT_VALIDATION_FAILED",
    });
    await expect(cambiarVisibilidad(tx, ctx, "cap-1", "regional")).rejects.toThrow(/región/i);
    expect(VISIBILIDADES).toEqual(["institucional", "ecosistema"]);
  });

  it("no se cambia la visibilidad de una capacidad ajena", async () => {
    const tx = fakeTx(base((sql) =>
      /FROM capability\b/.test(sql) ? [{ id: "cap-2", organization_id: "org-B" }] : null,
    ));
    await expect(cambiarVisibilidad(tx, ctx, "cap-2", "institucional")).rejects.toMatchObject({
      code: "VT_NOT_FOUND",
    });
  });
});
