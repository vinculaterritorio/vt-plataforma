/**
 * Arnés compartido de la suite de aceptación 1:1 (tests/aceptacion).
 *
 * Todo test de `apps/api/src/aceptacion/` arranca la aplicación de Nest de la
 * misma forma, acuña personas del corpus o propias con marca de corrida y las
 * autentica por sesión de arnés. Este módulo concentra ese boletín para que
 * cada fichero de aceptación repita lo mecánico y se ocupe de su obligación.
 *
 * Reglas de la casa (de las suites vigentes, no nuestras):
 *  - PostgreSQL real; fixtures propios con MARCA única y borrado por marca.
 *  - Cero dato sintético fuera del corpus C1 Ñuble/Biobío (data/roles.md §3).
 *  - Cero roles admin/member; cero expect(true); cero it.fails.
 *  - Las aserciones van contra definicion/ (obligación + criterio del RTM), no
 *    contra la implementación.
 *
 * IMPORTANTE: sólo para tests. `registerFixture` es el arnés de acuñación que
 * `POST /test/session` expone en proceso; en producción no existe.
 */
import "reflect-metadata";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { SessionService, closePool, type Tx } from "@vt/auth";
import type { RequestContext } from "@vt/contracts";
import { AppModule } from "../app.module";
import { migradorConTenant, type MigradorConTenant } from "../pruebas/migrador-con-tenant";
import { escucharEnLoopback } from "../pruebas/escuchar";

export interface AplicacionDePrueba {
  app: INestApplication;
  baseUrl: string;
  migrador: MigradorConTenant;
  sesiones: SessionService;
  /** Crea una organización propia con su persona, identidad y membresía activa. */
  crearOrganizacionPropia(opciones: {
    marca: string;
    nombre: string;
    kind: "empresa" | "universidad" | "operador" | "gobierno" | "organismo_estado";
    rol: "representante_empresarial" | "gestor_institucional" | "gestor_regional";
    region?: string | null;
  }): Promise<PersonaPropia>;
  /** Registra una sesión de arnés para una identidad/membresía existentes (corpus u otra). */
  acuñarSesion(
    sid: string,
    datos: { identityId: string; displayName: string; organizationId: string; membershipId: string; role: string },
  ): Promise<void>;
  pedir(ruta: string, sid: string, init?: RequestInit): Promise<Response>;
  enviar(ruta: string, sid: string, cuerpo?: unknown, method?: "POST" | "PATCH" | "PUT" | "DELETE"): Promise<Response>;
  json<T>(res: Response): Promise<T>;
  /** Exige el status esperado y devuelve el cuerpo parseado (mensaje accionable si no). */
  ok<T>(res: Response, esperado?: number): Promise<T>;
  cerrar(): Promise<void>;
}

export interface PersonaPropia {
  org: string;
  persona: string;
  identidad: string;
  membresia: string;
  sid: string;
  nombre: string;
  kind: string;
  rol: string;
}

export async function arrancar(marca: string): Promise<AplicacionDePrueba> {
  const migrador = await migradorConTenant(process.env.DATABASE_MIGRATION_URL!);

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix("api/v1");
  await app.init();
  const baseUrl = await escucharEnLoopback(app);
  const sesiones = app.get(SessionService);

  let cerrado = false;
  const api: AplicacionDePrueba = {
    app,
    baseUrl,
    migrador,
    sesiones,
    async crearOrganizacionPropia({ nombre, kind, rol, region = null }) {
      const org = randomUUID();
      const persona = randomUUID();
      const identidad = randomUUID();
      const membresia = randomUUID();
      const sid = randomUUID();
      await migrador.sinTenant(
        `INSERT INTO organization (id, legal_name, kind, region) VALUES ($1, $2, $3, $4)`,
        [org, `${marca} ${nombre}`, kind, region],
      );
      await migrador.sinTenant(`INSERT INTO person (id, full_name) VALUES ($1, $2)`, [persona, `${marca} ${nombre}`]);
      await migrador.sinTenant(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [identidad, persona]);
      await migrador.comoOrg(
        org,
        `INSERT INTO membership (id, vt_identity_id, organization_id, role, status) VALUES ($1, $2, $3, $4, 'active')`,
        [membresia, identidad, org, rol],
      );
      await sesiones.registerFixture(sid, {
        identityId: identidad,
        displayName: `${marca} ${nombre}`,
        organizationId: org,
        membershipId: membresia,
        role: rol,
      });
      return { org, persona, identidad, membresia, sid, nombre, kind, rol };
    },
    async acuñarSesion(sid, datos) {
      await sesiones.registerFixture(sid, datos);
    },
    pedir(ruta, sid, init = {}) {
      return fetch(`${baseUrl}/api/v1${ruta}`, {
        ...init,
        headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...(init.headers ?? {}) },
      });
    },
    enviar(ruta, sid, cuerpo = {}, method = "POST") {
      return api.pedir(ruta, sid, { method, body: JSON.stringify(cuerpo) });
    },
    async json<T>(res: Response) {
      return (await res.json()) as T;
    },
    async ok<T>(res: Response, esperado = 200) {
      if (res.status !== esperado) {
        const cuerpo = await res.clone().text();
        throw new Error(`Se esperaba ${esperado} y vino ${res.status}: ${cuerpo.slice(0, 500)}`);
      }
      return (await res.json()) as T;
    },
    async cerrar() {
      if (cerrado) return;
      cerrado = true;
      await app.close();
      await closePool();
    },
  };
  return api;
}

/** Tipo reexportado para fixtures SQL de los tests que escriben a pelo. */
export type { Tx };
