/**
 * M05 de punta a punta: rutas, políticas y aislamiento, por HTTP real y PG real.
 *
 * Las pruebas unitarias del servicio comprueban las reglas; estas comprueban que
 * el cableado existe y que el guard decide. Son cosas distintas: un servicio
 * impecable colgado de una ruta sin política no protege nada, y eso ya pasó en
 * este repositorio con `GET /audit`.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
  NEED_MIEL_AGRICOLA,
} from "./mocks/mock-corpus";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_UNACH = "5f000000-0000-4000-8000-00000000e001";
const SID_AGRICOLA = "5f000000-0000-4000-8000-00000000e002";
const SID_SIN_CONTEXTO = "5f000000-0000-4000-8000-00000000e003";
const NOTA = "Cerrado tras la evaluación final con la contraparte.";

describe("M05: proyectos por HTTP", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: Pool;
  const creados: string[] = [];
  const evidencias: string[] = [];

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: {
        cookie: `vt_sid=${sid}`,
        "content-type": "application/json",
        ...(init.headers ?? {}),
      },
    });

  const crear = async (sid: string, cuerpo: Record<string, unknown>) => {
    const res = await pedir("/projects", sid, { method: "POST", body: JSON.stringify(cuerpo) });
    if (res.status === 201) creados.push(((await res.clone().json()) as { id: string }).id);
    return res;
  };

  /** Sube un archivo como Agricola y devuelve su id. Sirve de evidencia ajena. */
  const subirEvidenciaAgricola = async (): Promise<string> => {
    const form = new FormData();
    form.append(
      "file",
      new Blob([new Uint8Array(Buffer.from("evidencia de otra organizacion", "utf8"))], {
        type: "text/plain",
      }),
      "evidencia-ajena.txt",
    );
    const res = await fetch(`${baseUrl}/api/v1/needs/${NEED_MIEL_AGRICOLA}/documents`, {
      method: "POST",
      headers: { cookie: `vt_sid=${SID_AGRICOLA}` },
      body: form,
    });
    const id = ((await res.json()) as { id: string }).id;
    evidencias.push(id);
    return id;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await app.listen(0);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    const svc = app.get(SessionService);
    await svc.registerFixture(SID_UNACH, {
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
    });
    await svc.registerFixture(SID_AGRICOLA, {
      identityId: RODRIGO_VT_IDENTITY,
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
    });
    await svc.registerFixture(SID_SIN_CONTEXTO, { identityId: MARIA_VT_IDENTITY });

    migrador = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
  });

  afterAll(async () => {
    if (creados.length > 0) {
      // CASCADE se lleva hitos, entregables y riesgos.
      await migrador.query(`DELETE FROM project WHERE id = ANY($1::uuid[])`, [creados]);
    }
    // Despues de los proyectos: un entregable referencia su evidencia.
    if (evidencias.length > 0) {
      await migrador.query(`DELETE FROM file_asset WHERE id = ANY($1::uuid[])`, [evidencias]);
    }
    await migrador.end();
    await app.close();
    await closePool();
  });

  it("crea un proyecto sin desafío y lo devuelve en la lista (RF-002)", async () => {
    const res = await crear(SID_UNACH, { title: "Cadena de frío en Ñuble" });
    expect(res.status).toBe(201);
    const creado = (await res.json()) as { id: string; status: string };
    expect(creado.status, "un proyecto nace en revisión").toBe("revision");

    const lista = (await (await pedir("/projects", SID_UNACH)).json()) as { id: string }[];
    expect(lista.some((p) => p.id === creado.id)).toBe(true);
  });

  it("un estado inventado en el filtro es 400, no una lista vacía", async () => {
    const res = await pedir("/projects?status=en_veremos", SID_UNACH);
    expect(res.status).toBe(400);
    expect(((await res.json()) as any).error.code).toBe("VT_VALIDATION_FAILED");
  });

  it("el proyecto de otra organización no se ve ni por id (RLS)", async () => {
    const res = await crear(SID_AGRICOLA, { title: "De Agrícola" });
    expect(res.status).toBe(201);
    const ajeno = (await res.json()) as { id: string };

    expect((await pedir(`/projects/${ajeno.id}`, SID_UNACH)).status).toBe(404);
    // Y desde su propia organización sí: si no, lo anterior pasaría por accidente.
    expect((await pedir(`/projects/${ajeno.id}`, SID_AGRICOLA)).status).toBe(200);
  });

  it("sin contexto activo, el guard deniega antes de tocar dominio", async () => {
    const res = await pedir("/projects", SID_SIN_CONTEXTO);
    expect(res.status).toBe(403);
    expect(((await res.json()) as any).error.code).toBe("VT_CONTEXT_INVALID");
  });

  it("suspender y reactivar son cambios de estado (RF-009)", async () => {
    const creado = (await (await crear(SID_UNACH, { title: "Con estados" })).json()) as {
      id: string;
    };

    for (const estado of ["ejecucion", "suspendido", "ejecucion"]) {
      const res = await pedir(`/projects/${creado.id}/status`, SID_UNACH, {
        method: "PATCH",
        body: JSON.stringify({ status: estado }),
      });
      expect(res.status).toBe(200);
      expect(((await res.json()) as { status: string }).status).toBe(estado);
    }
  });

  it("cerrar exige nota, y cerrado sólo admite evaluación (RF-010, RF-008)", async () => {
    const creado = (await (await crear(SID_UNACH, { title: "Para cerrar" })).json()) as {
      id: string;
    };

    const corta = await pedir(`/projects/${creado.id}/actions/close`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ closureNote: "ya" }),
    });
    expect(corta.status).toBe(400);

    const bien = await pedir(`/projects/${creado.id}/actions/close`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ closureNote: NOTA }),
    });
    expect(bien.status).toBe(200);
    expect(((await bien.json()) as { status: string }).status).toBe("cierre");

    const reabrir = await pedir(`/projects/${creado.id}/status`, SID_UNACH, {
      method: "PATCH",
      body: JSON.stringify({ status: "ejecucion" }),
    });
    expect(reabrir.status, "un proyecto cerrado no se reabre en silencio").toBe(409);

    const evaluar = await pedir(`/projects/${creado.id}/status`, SID_UNACH, {
      method: "PATCH",
      body: JSON.stringify({ status: "evaluacion" }),
    });
    expect(evaluar.status).toBe(200);
  });

  it("un miembro de otra organización se rechaza; uno propio entra (RF-004)", async () => {
    const creado = (await (await crear(SID_UNACH, { title: "Con equipo" })).json()) as {
      id: string;
    };

    const ajeno = await pedir(`/projects/${creado.id}/members`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ membershipId: MEMBERSHIP_RODRIGO_AGRICOLA, role: "responsable" }),
    });
    expect(ajeno.status, "la FK lo aceptaría; la regla vive en el servicio").toBe(400);

    const propio = await pedir(`/projects/${creado.id}/members`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ membershipId: MEMBERSHIP_MARIA_UNACH, role: "responsable" }),
    });
    expect(propio.status).toBe(201);
  });

  it("el historial del proyecto se puede leer y trae lo que paso (RF-003)", async () => {
    // Los eventos se escribian desde el primer commit de M05, pero /audit solo
    // admitia 'need' y 'challenge': quedaban en la tabla sin puerta por donde
    // salir. Un rastro que nadie puede leer no es trazabilidad, es almacenamiento.
    const p = (await (await crear(SID_UNACH, { title: "Con auditoria" })).json()) as {
      id: string;
    };
    await pedir(`/projects/${p.id}/status`, SID_UNACH, {
      method: "PATCH",
      body: JSON.stringify({ status: "ejecucion" }),
    });
    await pedir(`/projects/${p.id}/milestones`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ title: "Primer hito", plannedOn: "2026-12-01" }),
    });

    const hist = await pedir(`/audit/project/${p.id}`, SID_UNACH);
    expect(hist.status).toBe(200);
    const eventos = (await hist.json()) as { eventType: string; occurredAt: string }[];
    expect(eventos.map((e) => e.eventType)).toEqual(
      expect.arrayContaining(["ProjectCreated", "ProjectStatusChanged", "MilestoneCreated"]),
    );
  });

  it("el historial de un proyecto ajeno es 404, no una lista vacia", async () => {
    // Una lista vacia diria «no paso nada aqui»; el 404 dice «esto no es tuyo».
    // Sin el segundo lado, un fallo del mapa de tablas se veria identico.
    const ajeno = (await (await crear(SID_AGRICOLA, { title: "Historial ajeno" })).json()) as {
      id: string;
    };
    expect((await pedir(`/audit/project/${ajeno.id}`, SID_UNACH)).status).toBe(404);
    expect((await pedir(`/audit/project/${ajeno.id}`, SID_AGRICOLA)).status).toBe(200);
  });

  it("un tipo de sujeto inventado sigue siendo 400", async () => {
    // Abrir 'project' no puede abrir la puerta a un nombre de tabla arbitrario.
    const res = await pedir(`/audit/pg_shadow/${MEMBERSHIP_MARIA_UNACH}`, SID_UNACH);
    expect(res.status).toBe(400);
  });

  it("un hito se cumple una vez: la segunda es 409 (RF-005)", async () => {
    const p = (await (await crear(SID_UNACH, { title: "Con hitos" })).json()) as { id: string };

    const creado = await pedir(`/projects/${p.id}/milestones`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ title: "Diagnostico entregado", plannedOn: "2026-10-15" }),
    });
    expect(creado.status).toBe(201);
    const hito = (await creado.json()) as { id: string; plannedOn: string; metOn: string | null };
    expect(hito.metOn, "un hito nace sin cumplir").toBeNull();

    const cumplido = await pedir(`/milestones/${hito.id}/actions/meet`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ metOn: "2026-10-20" }),
    });
    expect(cumplido.status).toBe(200);
    const tras = (await cumplido.json()) as { plannedOn: string; metOn: string };
    expect(tras.metOn).toContain("2026-10-20");
    expect(
      tras.plannedOn,
      "cumplir tarde no reescribe lo comprometido, o el indicador mentiria",
    ).toContain("2026-10-15");

    const otra = await pedir(`/milestones/${hito.id}/actions/meet`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(otra.status).toBe(409);
  });

  it("el hito de otra organizacion no se cumple desde aqui (RLS)", async () => {
    const p = (await (await crear(SID_AGRICOLA, { title: "Hitos ajenos" })).json()) as {
      id: string;
    };
    const hito = (await (
      await pedir(`/projects/${p.id}/milestones`, SID_AGRICOLA, {
        method: "POST",
        body: JSON.stringify({ title: "Suyo", plannedOn: "2026-11-01" }),
      })
    ).json()) as { id: string };

    const intruso = await pedir(`/milestones/${hito.id}/actions/meet`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(intruso.status).toBe(404);
    // Y desde su propia organizacion si: si no, lo anterior pasaria por accidente.
    const propio = await pedir(`/milestones/${hito.id}/actions/meet`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(propio.status).toBe(200);
  });

  it("un entregable no se entrega con evidencia de otro tenant (RF-006)", async () => {
    // La comprobacion NO la hace la base: medido el 05-09-2026, el INSERT con un
    // file_asset ajeno pasa porque las claves foraneas de PostgreSQL no atraviesan
    // RLS. Por eso el archivo es real y de Agricola, no un uuid inventado: un uuid
    // inventado daria 404 por no existir y el test pasaria sin probar nada.
    const ajena = await subirEvidenciaAgricola();

    const p = (await (await crear(SID_UNACH, { title: "Con entregables" })).json()) as {
      id: string;
    };
    const ent = (await (
      await pedir(`/projects/${p.id}/deliverables`, SID_UNACH, {
        method: "POST",
        body: JSON.stringify({ title: "Informe final" }),
      })
    ).json()) as { id: string; status: string; deliveredAt: string | null };
    expect(ent.status).toBe("pendiente");
    expect(ent.deliveredAt).toBeNull();

    const conAjena = await pedir(`/deliverables/${ent.id}/actions/deliver`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ evidenceFileId: ajena }),
    });
    expect(conAjena.status, "la FK lo aceptaria; la regla vive en el servicio").toBe(404);

    // Sin evidencia si se entrega: la evidencia es opcional, lo prohibido es la ajena.
    const sinEvidencia = await pedir(`/deliverables/${ent.id}/actions/deliver`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({}),
    });
    expect(sinEvidencia.status).toBe(200);
    const entregado = (await sinEvidencia.json()) as { status: string; deliveredAt: string };
    expect(entregado.status).toBe("entregado");
    expect(entregado.deliveredAt).toBeTruthy();

    expect(
      (
        await pedir(`/deliverables/${ent.id}/actions/deliver`, SID_UNACH, {
          method: "POST",
          body: JSON.stringify({}),
        })
      ).status,
    ).toBe(409);
  });

  it("y con evidencia propia si queda enlazada (RF-006)", async () => {
    const p = (await (await crear(SID_AGRICOLA, { title: "Con evidencia propia" })).json()) as {
      id: string;
    };
    const propia = await subirEvidenciaAgricola();
    const ent = (await (
      await pedir(`/projects/${p.id}/deliverables`, SID_AGRICOLA, {
        method: "POST",
        body: JSON.stringify({ title: "Con respaldo" }),
      })
    ).json()) as { id: string };

    const res = await pedir(`/deliverables/${ent.id}/actions/deliver`, SID_AGRICOLA, {
      method: "POST",
      body: JSON.stringify({ evidenceFileId: propia }),
    });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { evidenceFileId: string }).evidenceFileId).toBe(propia);
  });

  it("un riesgo se registra, se materializa y se lista (RF-007)", async () => {
    const p = (await (await crear(SID_UNACH, { title: "Con riesgos" })).json()) as { id: string };

    const malo = await pedir(`/projects/${p.id}/risks`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ description: "d", likelihood: "altisima", impact: "alto" }),
    });
    expect(malo.status, "una probabilidad inventada es 400, no una fila con basura").toBe(400);

    const bueno = await pedir(`/projects/${p.id}/risks`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        description: "La contraparte municipal cambia tras la eleccion.",
        likelihood: "media",
        impact: "alto",
        mitigation: "Convenio firmado a nivel de institucion, no de persona.",
      }),
    });
    expect(bueno.status).toBe(201);
    const riesgo = (await bueno.json()) as { id: string; status: string };
    expect(riesgo.status).toBe("abierto");

    const cambio = await pedir(`/risks/${riesgo.id}/status`, SID_UNACH, {
      method: "PATCH",
      body: JSON.stringify({ status: "materializado" }),
    });
    expect(cambio.status).toBe(200);
    expect(((await cambio.json()) as { status: string }).status).toBe("materializado");

    const lista = (await (await pedir(`/projects/${p.id}/risks`, SID_UNACH)).json()) as {
      id: string;
    }[];
    expect(lista.map((r) => r.id)).toContain(riesgo.id);
  });

  it("los hijos de un proyecto ajeno no se listan (RLS)", async () => {
    const ajeno = (await (await crear(SID_AGRICOLA, { title: "Ajeno con hijos" })).json()) as {
      id: string;
    };
    for (const coleccion of ["milestones", "deliverables", "risks"]) {
      expect(
        (await pedir(`/projects/${ajeno.id}/${coleccion}`, SID_UNACH)).status,
        `${coleccion} de otra organizacion`,
      ).toBe(404);
      expect((await pedir(`/projects/${ajeno.id}/${coleccion}`, SID_AGRICOLA)).status).toBe(200);
    }
  });

  it("las rutas de hijos tambien exigen contexto activo", async () => {
    for (const ruta of ["/milestones/x/actions/meet", "/deliverables/x/actions/deliver"]) {
      const res = await pedir(ruta, SID_SIN_CONTEXTO, { method: "POST", body: "{}" });
      expect(res.status, ruta).toBe(403);
    }
  });

  it("la co-ejecutora abre la puerta a su gente, y sin ella sigue cerrada (RF-003 + RF-004)", async () => {
    // Este es el test que faltaba desde el primer commit de M05. La regla de
    // `agregarMiembro` —«de la organizacion duena o de una co-ejecutora»— existia,
    // tenia prueba unitaria con un tx falso, y era INALCANZABLE: ninguna ruta
    // escribia en project_organization, asi que el conjunto permitido nunca crecia.
    // Aqui se recorre por HTTP contra PG real, y por los dos lados.
    const p = (await (await crear(SID_UNACH, { title: "Con dos instituciones" })).json()) as {
      id: string;
    };

    // 1. Antes de sumar a Agricola, su gente NO entra.
    const antes = await pedir(`/projects/${p.id}/members`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ membershipId: MEMBERSHIP_RODRIGO_AGRICOLA, role: "participante" }),
    });
    expect(antes.status, "sin convenio no hay equipo compartido").toBe(400);

    // 2. Se suma Agricola como co-ejecutora.
    const suma = await pedir(`/projects/${p.id}/organizations`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        organizationId: ORG_AGRICOLA_LAS_VEGAS,
        role: "coejecutora",
      }),
    });
    expect(suma.status).toBe(201);

    // 3. Ahora si entra: la MISMA llamada que fallaba.
    const despues = await pedir(`/projects/${p.id}/members`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ membershipId: MEMBERSHIP_RODRIGO_AGRICOLA, role: "participante" }),
    });
    expect(despues.status, "con la co-ejecutora sumada, su gente entra").toBe(201);

    // 4. El equipo se lee con nombres, no con identificadores.
    const equipo = (await (await pedir(`/projects/${p.id}/members`, SID_UNACH)).json()) as {
      fullName: string;
      organizationName: string;
      role: string;
    }[];
    expect(equipo.length).toBe(1);
    expect(equipo[0]!.fullName, "un uuid no lo reconoce nadie").toBeTruthy();
    expect(equipo[0]!.organizationName).toBeTruthy();
    expect(equipo[0]!.role).toBe("participante");

    // 5. Y las organizaciones del proyecto tambien.
    const orgs = (await (await pedir(`/projects/${p.id}/organizations`, SID_UNACH)).json()) as {
      organizationId: string;
      organizationName: string;
      role: string;
    }[];
    expect(orgs.map((o) => o.organizationId)).toContain(ORG_AGRICOLA_LAS_VEGAS);
    expect(orgs[0]!.organizationName).toBeTruthy();
  });

  it("la duena no se suma a si misma, y una organizacion inexistente es 404", async () => {
    const p = (await (await crear(SID_UNACH, { title: "Duena y fantasmas" })).json()) as {
      id: string;
    };

    const duena = await pedir(`/projects/${p.id}/organizations`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ organizationId: ORG_UNACH, role: "coejecutora" }),
    });
    expect(duena.status).toBe(409);

    const fantasma = await pedir(`/projects/${p.id}/organizations`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({
        organizationId: "00000000-0000-4000-8000-0000000000ff",
        role: "coejecutora",
      }),
    });
    expect(fantasma.status, "la clave foranea daria 500 con el nombre de la tabla").toBe(404);

    const papel = await pedir(`/projects/${p.id}/organizations`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ organizationId: ORG_AGRICOLA_LAS_VEGAS, role: "patrocinadora" }),
    });
    expect(papel.status).toBe(400);
  });

  it("el equipo y las organizaciones de un proyecto ajeno no se ven (RLS)", async () => {
    const ajeno = (await (await crear(SID_AGRICOLA, { title: "Ajeno con equipo" })).json()) as {
      id: string;
    };
    for (const coleccion of ["members", "organizations"]) {
      expect((await pedir(`/projects/${ajeno.id}/${coleccion}`, SID_UNACH)).status).toBe(404);
      expect((await pedir(`/projects/${ajeno.id}/${coleccion}`, SID_AGRICOLA)).status).toBe(200);
    }
  });

  it("los candidatos al equipo crecen al sumar una co-ejecutora (RF-004)", async () => {
    // Cierra el hueco entre lo que el API acepta y lo que una persona puede
    // hacer: el selector usaba /admin/memberships, que solo trae la organizacion
    // ACTIVA, asi que la rama de co-ejecutoras solo era alcanzable por curl.
    const p = (await (await crear(SID_UNACH, { title: "Candidatos" })).json()) as { id: string };

    const antes = (await (
      await pedir(`/projects/${p.id}/candidate-members`, SID_UNACH)
    ).json()) as { organizationName: string; membershipId: string }[];
    const orgsAntes = new Set(antes.map((c) => c.organizationName));
    expect(orgsAntes.size, "solo la duena").toBe(1);
    expect(antes.map((c) => c.membershipId)).not.toContain(MEMBERSHIP_RODRIGO_AGRICOLA);

    await pedir(`/projects/${p.id}/organizations`, SID_UNACH, {
      method: "POST",
      body: JSON.stringify({ organizationId: ORG_AGRICOLA_LAS_VEGAS, role: "coejecutora" }),
    });

    const despues = (await (
      await pedir(`/projects/${p.id}/candidate-members`, SID_UNACH)
    ).json()) as { organizationName: string; membershipId: string; fullName: string }[];
    expect(new Set(despues.map((c) => c.organizationName)).size).toBe(2);
    expect(despues.map((c) => c.membershipId)).toContain(MEMBERSHIP_RODRIGO_AGRICOLA);
    expect(despues.every((c) => c.fullName), "con nombre, no uuid").toBe(true);
  });

  it("los candidatos de un proyecto ajeno no se ven", async () => {
    const ajeno = (await (await crear(SID_AGRICOLA, { title: "Candidatos ajenos" })).json()) as {
      id: string;
    };
    expect((await pedir(`/projects/${ajeno.id}/candidate-members`, SID_UNACH)).status).toBe(404);
    expect((await pedir(`/projects/${ajeno.id}/candidate-members`, SID_AGRICOLA)).status).toBe(200);
  });
});
