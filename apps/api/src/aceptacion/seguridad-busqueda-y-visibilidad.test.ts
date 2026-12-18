/**
 * ACEPTACIÓN — Seguridad: búsqueda acotada por autorización y visibilidad
 * explícita y auditada (VT-SEC-SEARCH-001, VT-SEC-VIS-001 · P0).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 (tests/aceptacion/
 * requisitos.json). Las aserciones se escriben contra el criterio, no contra
 * el código:
 *
 *   VT-SEC-SEARCH-001 · «aplicar autorización también a resultados y metadatos
 *   de búsqueda»: quien busca no ve, ni en los resultados ni en los metadatos,
 *   un objeto que la RLS/política le negaría entrando a su pantalla. Positivo
 *   (el dueño sí se encuentra) y negativo (el de afuera no, y la respuesta no
 *   delata la existencia del objeto).
 *
 *   VT-SEC-VIS-001 · «todo cambio relevante de visibilidad explícito,
 *   autorizado y auditable»: el cambio lo hace quien puede (gestor
 *   institucional de la universidad dueña), queda un evento de auditoría con
 *   el nuevo valor, y quien no puede recibe 403 con mensaje accionable — no
 *   un silencio que se lea como éxito.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import { arrancar, type AplicacionDePrueba } from "./arnes";
import {
  MARIA_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  ORG_UBB,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  CARLA_VT_IDENTITY,
  MEMBERSHIP_CARLA_UBB,
} from "../mocks/mock-corpus";

const MARCA = `segacep-${Date.now().toString(36)}`;

interface ResultadoBusqueda {
  tipo: string;
  id: string;
  titulo: string;
  contexto: string | null;
  enlace: string | null;
  rango: number;
}
interface RespuestaBusqueda {
  items: ResultadoBusqueda[];
  hayMas: boolean;
  consulta: string | null;
  minimo: number;
}

describe("Aceptación Seguridad — VT-SEC-SEARCH-001 · VT-SEC-VIS-001", () => {
  let api: AplicacionDePrueba;
  const SID_MARIA = randomUUID();
  const SID_RODRIGO = randomUUID();
  const SID_CARLA = randomUUID();
  let necesidadAjena: string;
  let capacidad: string;

  beforeAll(async () => {
    api = await arrancar(MARCA);
    await api.acuñarSesion(SID_MARIA, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    await api.acuñarSesion(SID_RODRIGO, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
    await api.acuñarSesion(SID_CARLA, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
      organizationId: ORG_UBB,
      membershipId: MEMBERSHIP_CARLA_UBB,
      role: "gestor_institucional",
    });
  });

  afterAll(async () => {
    // Sólo las filas propias: la necesidad, la capacidad y (append-only) los
    // audit_event quedan, como manda VT-SEC-AUD-001.
    await api.migrador.comoOrg(
      ORG_AGRICOLA_LAS_VEGAS,
      `DELETE FROM need WHERE title LIKE '${MARCA}%'`,
    );
    await api.migrador.comoOrg(
      ORG_UNACH,
      `DELETE FROM capability WHERE title LIKE '${MARCA}%'`,
    );
    await api.cerrar();
  });

  it("VT-SEC-SEARCH-001 · el dueño encuentra su necesidad (positivo)", async () => {
    const creada = await api.ok<{ id: string; visibility: string }>(
      await api.enviar("/needs", SID_RODRIGO, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `${MARCA} trazabilidad de fruta en packing`,
        description: "Se pierde fruta por falta de trazabilidad entre packing y despacho.",
      }),
      201,
    );
    necesidadAjena = creada.id;
    expect(creada.visibility, "la necesidad nueva nace private (regla de producto)").toBe("private");

    const buscado = await api.ok<RespuestaBusqueda>(
      await api.pedir(`/search?q=${encodeURIComponent(MARCA)}`, SID_RODRIGO),
    );
    expect(
      buscado.items.some((r) => r.id === necesidadAjena && r.tipo === "need"),
      "el dueño se encuentra a sí mismo en su búsqueda",
    ).toBe(true);
  });

  it("VT-SEC-SEARCH-001 · la ajena no aparece en resultados ni en metadatos (negativo)", async () => {
    for (const [quien, sid] of [["María (UnACh)", SID_MARIA], ["Carla (UBB)", SID_CARLA]] as const) {
      const buscado = await api.ok<RespuestaBusqueda>(
        await api.pedir(`/search?q=${encodeURIComponent(MARCA)}`, sid),
      );
      expect(
        buscado.items.filter((r) => r.id === necesidadAjena),
        `${quien} no debe ver la necesidad privada ajena en los resultados`,
      ).toEqual([]);
      // Los metadatos tampoco delatan: la respuesta entera se reduce a cero
      // resultados y la consulta normalizada no menciona el objeto.
      expect(buscado.items.length, `${quien}: cero resultados para un término que sólo casa la ajena`).toBe(0);
      // Patrón escrito en esta prueba sobre ficheros del repositorio, no entrada de usuario.
      // eslint-disable-next-line security/detect-non-literal-regexp
      expect(buscado.consulta).toMatch(new RegExp(MARCA.replace(/-/g, ".*"), "i"));
      expect(JSON.stringify(buscado)).not.toContain(necesidadAjena);
    }
  });

  it("VT-SEC-VIS-001 · el cambio de visibilidad lo hace quien puede y queda auditado (positivo)", async () => {
    capacidad = (
      await api.migrador.comoOrg<{ id: string }>(
        ORG_UNACH,
        `INSERT INTO capability (organization_id, subject_type, title, visibility)
         VALUES ($1, 'organizacion', $2, 'institucional') RETURNING id`,
        [ORG_UNACH, `${MARCA} Laboratorio de poscosecha`],
      )
    ).rows[0]!.id;

    const cambiada = await api.ok<{ id: string; visibility: string }>(
      await api.enviar(`/capabilities/${capacidad}/visibility`, SID_MARIA, { visibility: "ecosistema" }, "PATCH"),
    );
    expect(cambiada.visibility).toBe("ecosistema");

    const auditoria = await api.migrador.comoOrg<{ event_type: string; detail: { disposition?: string } }>(
      ORG_UNACH,
      `SELECT event_type, detail FROM audit_event
        WHERE subject_type = 'capability' AND subject_id = $1
        ORDER BY id DESC LIMIT 1`,
      [capacidad],
    );
    expect(auditoria.rows.length, "hay un evento de auditoría del cambio de visibilidad").toBe(1);
    expect(auditoria.rows[0]!.event_type).toBe("CapabilityVisibilityChanged");
    expect(auditoria.rows[0]!.detail.disposition).toBe("ecosistema");
  });

  it("VT-SEC-VIS-001 · quien no puede cambiar visibilidad recibe 403 con mensaje (negativo)", async () => {
    const res = await api.enviar(`/capabilities/${capacidad}/visibility`, SID_RODRIGO, { visibility: "ecosistema" }, "PATCH");
    expect(res.status, "un representante empresarial no toca la visibilidad de una capacidad ajena").toBe(403);
    const cuerpo = await res.json();
    expect(JSON.stringify(cuerpo)).toMatch(/error.*code/s);
    expect(cuerpo.error.code).toBe("VT_AUTH_FORBIDDEN");
    expect(cuerpo.error.message.length, "el 403 dice qué pasó, no un silencio").toBeGreaterThan(10);
  });
});
