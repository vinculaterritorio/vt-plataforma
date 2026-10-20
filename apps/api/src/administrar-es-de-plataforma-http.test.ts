/**
 * #342 — administrar una organización es de la plataforma. HTTP real, PG real.
 *
 * Decisión del dueño del 07-10-2026 (L-196): «nadie puede administrar o auto
 * administrar su organización; ese rol y acción sólo queda disponible para la
 * administración». Hasta #342 `gestor_institucional` y `gestor_regional`
 * daban, cambiaban, revocaban y reactivaban membresías, invitaban y editaban la
 * ficha de su organización; con eso una gestora institucional dio «Gestor
 * regional» a una persona ajena (medido en navegador el 07-10-2026).
 *
 * Lo que este fichero afirma, recorriendo las operaciones una a una:
 *
 *   1. El universo: toda ruta del router REAL con `membership.manage` u
 *      `organization.manage` está en la tabla de abajo. Una ruta nueva con esas
 *      policies y sin fila lo pone en rojo: no se administra por una puerta que
 *      esta prueba no recorre.
 *   2. Con sesión de CADA rol de organización —gestor institucional, gestor
 *      regional y representante empresarial— todas responden 403 diciendo quién
 *      lo hace, y en la base no cambia nada.
 *   3. Quien administra la plataforma, con esa organización como contexto, las
 *      hace todas, y cada una deja su efecto y su constancia con su identidad.
 *   4. La capacidad se resuelve en cada petición: la MISMA sesión, sin la fila
 *      en `platform_admin`, vuelve a recibir 403. Y sin contexto no hay sobre
 *      qué organización trabajar: 403 de contexto.
 *   5. Leer quiénes integran la organización sigue permitido a quien la leía
 *      (interina): los dos gestores y la plataforma. El representante no.
 *   6. El caso de la issue: dar o cambiar a un rol que no corresponde al tipo
 *      de la organización lo rechazan el API (también a la plataforma) y la
 *      base (el disparador de la 0085, con el rol de la aplicación).
 *   7. La búsqueda de personas es sólo de la plataforma: a un rol de
 *      organización no le devuelve ni un nombre.
 *
 * LO QUE NO MIDE: el modo soporte (act-as). Una sesión con organización y sin
 * membresía no se puede fabricar (`vt_session_contexto_coherente`); la rama
 * del guard se mide en `guards/policy.guard.administrar.test.ts`. Tampoco mide
 * que la plataforma coloque a alguien en una organización que no es su
 * contexto: eso es `POST /admin/persons/:id/actions/assign-organization`, en
 * `personas-asignacion-http.test.ts`.
 *
 * MUERDE: con `gestor_institucional` o `gestor_regional` repuestos en
 * `ROLES_DE_ORGANIZACION_QUE_ADMINISTRAN` (policy.guard.ts) el punto 2 se pone
 * en rojo; sin `ctx.platformAdmin` en `administraLaOrganizacion`, el 3.
 *
 * Todo lo que siembra es propio y con ids fijos; al terminar cuenta lo que
 * quedó y devuelve `platform_admin`, la ficha y la cobertura a como estaban.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Pool } from "pg";
import { SessionService, closePool, withTenantContext, withTx } from "@vt/auth";
import type { RequestContext } from "@vt/contracts";
import { AppModule } from "./app.module";
import { REQUIRE_POLICY } from "./guards/policy.guard";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { coberturaComoPlataforma } from "./pruebas/cobertura-como-plataforma";
import { escucharEnLoopback } from "./pruebas/escuchar";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  ORG_UNACH,
  ORG_ST_NUBLE,
  ORG_AGRICOLA_LAS_VEGAS,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_MARIA_ST_NUBLE,
  MEMBERSHIP_RODRIGO_AGRICOLA,
} from "./mocks/mock-corpus";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

/** Todo propio y con ids fijos: se limpia por ellos y no se toca el corpus. */
const P = (n: string) => `00000000-0000-4000-8000-0000003420${n}`;
/** Quien administra la plataforma, con una membresía real en la UnACh. */
const PERSONA_ADMIN = P("01");
const IDENT_ADMIN = P("02");
const MEMB_ADMIN = P("03");
/** El miembro sobre el que cada rol INTENTA los cambios, uno por organización. */
const PERSONA_MIEMBRO = P("04");
const IDENT_MIEMBRO = P("05");
const MEMB_MIEMBRO_UNACH = P("06");
const MEMB_MIEMBRO_ST = P("07");
const MEMB_MIEMBRO_AGRICOLA = P("08");
/** A quien se le da una membresía nueva. */
const PERSONA_NUEVA = P("09");
const IDENT_NUEVA = P("0a");
/** Quien recibe el puesto en la sustitución. */
const PERSONA_SUCESORA = P("0b");
const IDENT_SUCESORA = P("0c");
/** Una membresía anterior a #333: el cambio de rol necesita un rol al que cambiar. */
const PERSONA_ANTERIOR = P("0d");
const IDENT_ANTERIOR = P("0e");
const MEMB_ANTERIOR = P("0f");
/** Invitaciones sin usar ya sembradas, una por organización: lo que se intenta retirar. */
const INVITACION_UNACH = P("10");
const INVITACION_ST = P("11");
const INVITACION_AGRICOLA = P("12");

const PERSONAS = [PERSONA_ADMIN, PERSONA_MIEMBRO, PERSONA_NUEVA, PERSONA_SUCESORA, PERSONA_ANTERIOR];
const IDENTIDADES = [IDENT_ADMIN, IDENT_MIEMBRO, IDENT_NUEVA, IDENT_SUCESORA, IDENT_ANTERIOR];
const ORGANIZACIONES = [ORG_UNACH, ORG_ST_NUBLE, ORG_AGRICOLA_LAS_VEGAS];

/**
 * Lo que una operación de administrar deja en la bitácora. En una corrida en
 * verde ningún rol de organización deja ninguno; si el permiso volviera, los
 * dejarían María y Rodrigo, y la limpieza los retira para no ensuciar la base
 * de las pruebas que vienen detrás.
 */
const EVENTOS_DE_ADMINISTRAR = [
  "MembershipCreated",
  "MembershipRevoked",
  "MembershipReactivated",
  "MembershipRoleChanged",
  "MembershipSubstituted",
  "MembershipInvited",
  "MembershipInvitationWithdrawn",
  "OrganizationUpdated",
  "OrganizationCoverageSet",
];

const MARCA = "@administrar-342.invalid";
const MOTIVO = "Prueba HTTP 342: relevo del puesto.";
const DESCRIPCION = "Prueba HTTP 342: descripción puesta por la administración de la plataforma.";

const SID = (n: string) => `34200000-0000-4000-8000-0000000000${n}`;
const SID_GESTOR_INSTITUCIONAL = SID("01");
const SID_GESTOR_REGIONAL = SID("02");
const SID_REPRESENTANTE = SID("03");
const SID_PLATAFORMA = SID("04");
const SID_PLATAFORMA_SIN_CONTEXTO = SID("05");

/** Lo que cambia de una organización a otra en una petición. */
interface Donde {
  organizacion: string;
  /** El único rol que se da en ese tipo de organización (#333). */
  rol: string;
  /** La membresía del miembro de prueba en esa organización. */
  miembro: string;
  /** Una invitación sin usar de esa organización. */
  invitacion: string;
}

const EN_UNACH: Donde = {
  organizacion: ORG_UNACH,
  rol: "gestor_institucional",
  miembro: MEMB_MIEMBRO_UNACH,
  invitacion: INVITACION_UNACH,
};
const EN_ST_NUBLE: Donde = {
  organizacion: ORG_ST_NUBLE,
  rol: "gestor_regional",
  miembro: MEMB_MIEMBRO_ST,
  invitacion: INVITACION_ST,
};
const EN_AGRICOLA: Donde = {
  organizacion: ORG_AGRICOLA_LAS_VEGAS,
  rol: "representante_empresarial",
  miembro: MEMB_MIEMBRO_AGRICOLA,
  invitacion: INVITACION_AGRICOLA,
};

/** Cada rol de organización, con su sesión y la organización donde lo tiene. */
const ROLES_DE_ORGANIZACION = [
  ["gestor institucional (universidad)", SID_GESTOR_INSTITUCIONAL, EN_UNACH],
  ["gestor regional (secretaría técnica)", SID_GESTOR_REGIONAL, EN_ST_NUBLE],
  ["representante empresarial (empresa)", SID_REPRESENTANTE, EN_AGRICOLA],
] as const;

const MENSAJE_MEMBRESIAS =
  "Las membresías de una organización las administra la administración de la plataforma, " +
  "no la propia organización. Si hay que dar, cambiar o retirar un acceso, " +
  "pídeselo a quien administra la plataforma.";
const MENSAJE_FICHA =
  "La ficha de una organización y su cobertura las mantiene la administración de la plataforma, " +
  "no la propia organización. Si hay un dato que corregir, " +
  "pídeselo a quien administra la plataforma.";

interface Operacion {
  que: string;
  metodo: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  /** La ruta tal como la declara el router, para casarla con el universo. */
  plantilla: string;
  ruta: (d: Donde) => string;
  cuerpo?: (d: Donde) => unknown;
  mensaje: string;
}

/**
 * Lo que L-196 retira de todo rol de organización. Cada petición es VÁLIDA: con
 * permiso, haría lo que dice. Por eso un 403 aquí es del permiso y no de la
 * forma, y por eso reponer un rol en la lista del guard las pone en rojo.
 */
const OPERACIONES: readonly Operacion[] = [
  {
    que: "dar una membresía",
    metodo: "POST",
    plantilla: "/api/v1/admin/memberships",
    ruta: () => "/admin/memberships",
    cuerpo: (d) => ({ vtIdentityId: IDENT_NUEVA, role: d.rol }),
    mensaje: MENSAJE_MEMBRESIAS,
  },
  {
    que: "cambiar el rol de una membresía",
    metodo: "PATCH",
    plantilla: "/api/v1/admin/memberships/:id/role",
    ruta: (d) => `/admin/memberships/${d.miembro}/role`,
    cuerpo: (d) => ({ role: d.rol }),
    mensaje: MENSAJE_MEMBRESIAS,
  },
  {
    que: "revocar una membresía",
    metodo: "POST",
    plantilla: "/api/v1/admin/memberships/:id/actions/revoke",
    ruta: (d) => `/admin/memberships/${d.miembro}/actions/revoke`,
    mensaje: MENSAJE_MEMBRESIAS,
  },
  {
    que: "reactivar una membresía",
    metodo: "POST",
    plantilla: "/api/v1/admin/memberships/:id/actions/reactivate",
    ruta: (d) => `/admin/memberships/${d.miembro}/actions/reactivate`,
    mensaje: MENSAJE_MEMBRESIAS,
  },
  {
    que: "sustituir a quien ocupa un puesto",
    metodo: "POST",
    plantilla: "/api/v1/admin/memberships/:id/actions/replace",
    ruta: (d) => `/admin/memberships/${d.miembro}/actions/replace`,
    cuerpo: () => ({ successorIdentityId: IDENT_SUCESORA, reason: MOTIVO }),
    mensaje: MENSAJE_MEMBRESIAS,
  },
  {
    que: "invitar por correo",
    metodo: "POST",
    plantilla: "/api/v1/admin/memberships/invitations",
    ruta: () => "/admin/memberships/invitations",
    cuerpo: (d) => ({ email: `nueva${MARCA}`, role: d.rol }),
    mensaje: MENSAJE_MEMBRESIAS,
  },
  {
    que: "retirar una invitación",
    metodo: "DELETE",
    plantilla: "/api/v1/admin/memberships/invitations/:id",
    ruta: (d) => `/admin/memberships/invitations/${d.invitacion}`,
    mensaje: MENSAJE_MEMBRESIAS,
  },
  {
    que: "ver las invitaciones pendientes",
    metodo: "GET",
    plantilla: "/api/v1/admin/memberships/invitations",
    ruta: () => "/admin/memberships/invitations",
    mensaje: MENSAJE_MEMBRESIAS,
  },
  {
    que: "ver el historial de sustituciones",
    metodo: "GET",
    plantilla: "/api/v1/admin/memberships/substitutions",
    ruta: () => "/admin/memberships/substitutions",
    mensaje: MENSAJE_MEMBRESIAS,
  },
  {
    que: "buscar personas para darles una membresía",
    metodo: "GET",
    plantilla: "/api/v1/admin/persons",
    ruta: () => "/admin/persons?q=Prueba%20342",
    mensaje: MENSAJE_MEMBRESIAS,
  },
  {
    que: "editar la ficha de la organización",
    metodo: "PATCH",
    plantilla: "/api/v1/organizations/mine",
    ruta: () => "/organizations/mine",
    cuerpo: () => ({ description: DESCRIPCION }),
    mensaje: MENSAJE_FICHA,
  },
  {
    que: "fijar la cobertura de la organización",
    metodo: "PUT",
    plantilla: "/api/v1/organizations/mine/cobertura",
    ruta: () => "/organizations/mine/cobertura",
    cuerpo: () => ({ cobertura: [{ regionCodigo: "16" }] }),
    mensaje: MENSAJE_FICHA,
  },
];

interface Cobertura {
  region_codigo: string;
  comuna_cut: string | null;
}

interface ErrorDelApi {
  error: { code: string; message: string; details?: { field?: string }[] };
}

describe("#342: administrar una organización es de la plataforma (HTTP real, PG real)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  /** Una sola conexión: el candado de `platform_admin` es de sesión. */
  let candado: Pool;
  let restaurarPlataforma: (() => Promise<void>) | undefined;
  let rutasQueAdministran: string[] = [];
  /** La ficha y la cobertura de cada organización antes de este fichero. */
  const originales = new Map<string, { descripcion: string | null; cobertura: Cobertura[] }>();
  /** El reloj de la base al empezar: acota lo que la limpieza retira de la bitácora. */
  let inicio = new Date();

  const pedir = (sid: string, metodo: string, ruta: string, cuerpo?: unknown) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      method: metodo,
      headers: {
        cookie: `vt_sid=${sid}`,
        ...(cuerpo === undefined ? {} : { "content-type": "application/json" }),
      },
      body: cuerpo === undefined ? null : JSON.stringify(cuerpo),
    });

  const lanzar = (sid: string, op: Operacion, d: Donde) =>
    pedir(sid, op.metodo, op.ruta(d), op.cuerpo?.(d));

  /**
   * Lo que una operación de administrar podría haber cambiado en una
   * organización, en una sola cadena: membresías, invitaciones, sustituciones,
   * ficha, cobertura y bitácora. Dos fotos iguales = no cambió nada.
   */
  const foto = async (organizacion: string): Promise<string> => {
    const r = await migrador.comoOrg<{ foto: string }>(
      organizacion,
      `SELECT jsonb_build_object(
         'membresias', (SELECT coalesce(jsonb_agg(jsonb_build_array(m.id, m.vt_identity_id, m.role, m.status,
                                                                   m.valid_from, m.valid_until) ORDER BY m.id), '[]')
                          FROM membership m WHERE m.organization_id = $1),
         'invitaciones', (SELECT coalesce(jsonb_agg(jsonb_build_array(p.id, p.email, p.role, p.concedida_a)
                                                    ORDER BY p.id), '[]')
                            FROM membership_pendiente p WHERE p.organization_id = $1),
         'sustituciones', (SELECT count(*) FROM membership_substitution s WHERE s.organization_id = $1),
         'ficha', (SELECT jsonb_build_array(o.legal_name, o.kind, o.abbreviation, o.email, o.website,
                                            o.description, o.comuna_cut, o.updated_at)
                     FROM organization o WHERE o.id = $1),
         'cobertura', (SELECT coalesce(jsonb_agg(jsonb_build_array(c.region_codigo, c.comuna_cut)
                                                 ORDER BY c.region_codigo, c.comuna_cut), '[]')
                         FROM organization_cobertura c WHERE c.organization_id = $1),
         'bitacora', (SELECT count(*) FROM audit_event a WHERE a.organization_id = $1)
       )::text AS foto`,
      [organizacion],
    );
    return r.rows[0]!.foto;
  };

  const membresia = async (organizacion: string, id: string) =>
    (
      await migrador.comoOrg<{ role: string; status: string; vt_identity_id: string }>(
        organizacion,
        `SELECT role, status, vt_identity_id FROM membership WHERE id = $1`,
        [id],
      )
    ).rows[0];

  /** Los eventos de la bitácora de la UnACh que dejó una identidad sobre un sujeto. */
  const eventosDe = async (sujeto: string) =>
    (
      await migrador.comoOrg<{ event_type: string; actor_identity: string }>(
        ORG_UNACH,
        `SELECT event_type, actor_identity FROM audit_event WHERE subject_id = $1 ORDER BY id`,
        [sujeto],
      )
    ).rows;

  /** Cuántas filas de esta suite hay en la base, sumando todas las organizaciones. */
  const residuo = async (): Promise<number> => {
    const conInquilino = await migrador.leerEnCadaOrganizacion<{ n: number }>(
      `SELECT (SELECT count(*) FROM membership
                WHERE vt_identity_id = ANY($1::uuid[]) AND organization_id = vt_current_org())::int
            + (SELECT count(*) FROM membership_substitution WHERE reason = $2)::int
            + (SELECT count(*) FROM audit_event WHERE actor_identity = ANY($1::uuid[]))::int AS n`,
      [IDENTIDADES, MOTIVO],
    );
    const sinInquilino = await migrador.sinTenant<{ n: number }>(
      `SELECT (SELECT count(*) FROM vt_identity WHERE id = ANY($1::uuid[]))::int
            + (SELECT count(*) FROM person WHERE id = ANY($2::uuid[]))::int
            + (SELECT count(*) FROM membership_pendiente WHERE email LIKE $3)::int
            + (SELECT count(*) FROM vt_session WHERE vt_identity_id = ANY($1::uuid[]))::int AS n`,
      [IDENTIDADES, PERSONAS, `%${MARCA}`],
    );
    return conInquilino.reduce((suma, fila) => suma + fila.n, 0) + sinInquilino.rows[0]!.n;
  };

  /*
   * Con el inquilino de cada organización: `membership`, `membership_substitution`
   * y `audit_event` llevan RLS forzada, y un DELETE sin él borra CERO filas sin
   * dar error. Por eso `afterAll` cuenta lo que quedó con `residuo()`.
   */
  const limpiar = async () => {
    await migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = ANY($1::uuid[])`, [IDENTIDADES]);
    await migrador.sinTenant(`DELETE FROM membership_pendiente WHERE email LIKE $1`, [`%${MARCA}`]);
    for (const organizacion of ORGANIZACIONES) {
      await migrador.comoOrg(
        organizacion,
        `DELETE FROM audit_event
          WHERE organization_id = $2
            AND (actor_identity = ANY($1::uuid[])
                 OR (actor_identity = ANY($3::uuid[]) AND occurred_at >= $4 AND event_type = ANY($5::text[])))`,
        [IDENTIDADES, organizacion, [MARIA_VT_IDENTITY, RODRIGO_VT_IDENTITY], inicio, EVENTOS_DE_ADMINISTRAR],
      );
      await migrador.comoOrg(organizacion, `DELETE FROM membership_substitution WHERE reason = $1`, [MOTIVO]);
    }
    await migrador.sinTenant(`DELETE FROM role_grant WHERE vt_identity_id = ANY($1::uuid[])`, [IDENTIDADES]);
    await migrador.enCadaOrganizacionDe(
      "vt_identity_id = ANY($1::uuid[])",
      [IDENTIDADES],
      `DELETE FROM membership
        WHERE vt_identity_id = ANY($1::uuid[]) AND organization_id = vt_current_org()`,
    );
    await migrador.sinTenant(`DELETE FROM platform_admin WHERE vt_identity_id = ANY($1::uuid[])`, [IDENTIDADES]);
    await migrador.sinTenant(`DELETE FROM auth_event WHERE vt_identity_id = ANY($1::uuid[])`, [IDENTIDADES]);
    await migrador.sinTenant(`DELETE FROM rate_limit_counter WHERE subject = ANY($1::text[])`, [IDENTIDADES]);
    await migrador.sinTenant(`DELETE FROM vt_identity WHERE id = ANY($1::uuid[])`, [IDENTIDADES]);
    await migrador.sinTenant(`DELETE FROM person WHERE id = ANY($1::uuid[])`, [PERSONAS]);
  };

  const leerCobertura = async (organizacion: string): Promise<Cobertura[]> =>
    (
      await migrador.comoOrg<Cobertura>(
        organizacion,
        `SELECT region_codigo, comuna_cut FROM organization_cobertura
          WHERE organization_id = $1 ORDER BY region_codigo, comuna_cut NULLS FIRST`,
        [organizacion],
      )
    ).rows;

  /**
   * La ficha y la cobertura de las TRES organizaciones, de vuelta a como
   * estaban. En verde sólo cambia la UnACh (lo hace la plataforma); se reponen
   * las tres porque, si el permiso volviera a un rol, este fichero habría
   * editado también las otras dos y dejaría la base distinta para el siguiente.
   */
  const reponerLasFichas = async () => {
    for (const [organizacion, original] of originales) {
      await migrador.sinTenant(`UPDATE organization SET description = $2 WHERE id = $1`, [
        organizacion,
        original.descripcion,
      ]);
      // Desde la 0115 (#391) la cobertura la escribe sólo el alcance de plataforma.
      await coberturaComoPlataforma(candado, async (cx) => {
        await cx.query(`DELETE FROM organization_cobertura WHERE organization_id = $1`, [organizacion]);
        for (const c of original.cobertura) {
          await cx.query(
            `INSERT INTO organization_cobertura (organization_id, region_codigo, comuna_cut) VALUES ($1, $2, $3)`,
            [organizacion, c.region_codigo, c.comuna_cut],
          );
        }
      });
    }
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;

    // El router REAL: qué rutas piden administrar, no una lista a mano.
    const reflector = app.get(Reflector);
    const servidor = app.getHttpAdapter().getInstance();
    const pila = (servidor._router?.stack ?? servidor.router?.stack ?? []) as Array<{
      route?: { path: string; stack: Array<{ method: string; handle: unknown }> };
    }>;
    rutasQueAdministran = pila
      .filter((c) => c.route)
      .flatMap((c) =>
        c.route!.stack.map((s) => {
          const fn = s.handle as { __handler?: unknown };
          const politica = reflector.get<string | undefined>(REQUIRE_POLICY, (fn.__handler ?? fn) as never);
          return { firma: `${(s.method ?? "").toUpperCase()} ${c.route!.path}`, politica };
        }),
      )
      .filter((c) => c.politica === "membership.manage" || c.politica === "organization.manage")
      .map((c) => c.firma)
      .sort();

    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);
    inicio = (await migrador.sinTenant<{ ahora: Date }>(`SELECT now() AS ahora`)).rows[0]!.ahora;
    // Lo que una corrida cortada a la mitad haya dejado.
    await limpiar();

    for (const organizacion of ORGANIZACIONES) {
      const ficha = await migrador.sinTenant<{ description: string | null }>(
        `SELECT description FROM organization WHERE id = $1`,
        [organizacion],
      );
      originales.set(organizacion, {
        descripcion: ficha.rows[0]?.description ?? null,
        cobertura: await leerCobertura(organizacion),
      });
    }

    for (const [persona, identidad, nombre] of [
      [PERSONA_ADMIN, IDENT_ADMIN, "Prueba 342 Plataforma"],
      [PERSONA_MIEMBRO, IDENT_MIEMBRO, "Prueba 342 Miembro"],
      [PERSONA_NUEVA, IDENT_NUEVA, "Prueba 342 Nueva"],
      [PERSONA_SUCESORA, IDENT_SUCESORA, "Prueba 342 Sucesora"],
      [PERSONA_ANTERIOR, IDENT_ANTERIOR, "Prueba 342 Anterior"],
    ] as const) {
      await migrador.sinTenant(`INSERT INTO person (id, full_name) VALUES ($1, $2)`, [persona, nombre]);
      await migrador.sinTenant(`INSERT INTO vt_identity (id, person_id) VALUES ($1, $2)`, [identidad, persona]);
    }
    for (const [id, identidad, donde] of [
      [MEMB_ADMIN, IDENT_ADMIN, EN_UNACH],
      [MEMB_MIEMBRO_UNACH, IDENT_MIEMBRO, EN_UNACH],
      [MEMB_MIEMBRO_ST, IDENT_MIEMBRO, EN_ST_NUBLE],
      [MEMB_MIEMBRO_AGRICOLA, IDENT_MIEMBRO, EN_AGRICOLA],
    ] as const) {
      await migrador.comoOrg(
        donde.organizacion,
        `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
         VALUES ($1, $2, $3, $4, 'active')`,
        [id, identidad, donde.organizacion, donde.rol],
      );
    }
    // Anterior a #333: representante empresarial en una universidad. La base ya
    // no deja crearla; existe en producción y es la que se «pone en regla».
    await migrador.anteriorALaRegla(
      ORG_UNACH,
      `INSERT INTO membership (id, vt_identity_id, organization_id, role, status)
       VALUES ($1, $2, $3, 'representante_empresarial', 'active')`,
      [MEMB_ANTERIOR, IDENT_ANTERIOR, ORG_UNACH],
    );
    for (const [id, donde, correo] of [
      [INVITACION_UNACH, EN_UNACH, `sembrada-unach${MARCA}`],
      [INVITACION_ST, EN_ST_NUBLE, `sembrada-st${MARCA}`],
      [INVITACION_AGRICOLA, EN_AGRICOLA, `sembrada-agricola${MARCA}`],
    ] as const) {
      await migrador.sinTenant(
        `INSERT INTO membership_pendiente (id, organization_id, email, role, invitada_por)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, donde.organizacion, correo, donde.rol, IDENT_ADMIN],
      );
    }

    // Administra la plataforma SÓLO la identidad de esta prueba: María y Rodrigo,
    // que traen los roles de organización, no. El candado queda tomado hasta
    // `afterAll` (#149).
    candado = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    restaurarPlataforma = await aislarPlatformAdmin(candado, [IDENT_ADMIN]);

    const sesiones = app.get(SessionService);
    await sesiones.registerFixture(SID_GESTOR_INSTITUCIONAL, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });
    await sesiones.registerFixture(SID_GESTOR_REGIONAL, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_ST_NUBLE,
      membershipId: MEMBERSHIP_MARIA_ST_NUBLE,
      role: "gestor_regional",
    });
    await sesiones.registerFixture(SID_REPRESENTANTE, {
      identityId: RODRIGO_VT_IDENTITY,
      displayName: "Rodrigo Pérez",
      organizationId: ORG_AGRICOLA_LAS_VEGAS,
      membershipId: MEMBERSHIP_RODRIGO_AGRICOLA,
      role: "representante_empresarial",
    });
    await sesiones.registerFixture(SID_PLATAFORMA, {
      identityId: IDENT_ADMIN,
      displayName: "Prueba 342 Plataforma",
      organizationId: ORG_UNACH,
      membershipId: MEMB_ADMIN,
      role: "gestor_institucional",
    });
    await sesiones.registerFixture(SID_PLATAFORMA_SIN_CONTEXTO, {
      identityId: IDENT_ADMIN,
      displayName: "Prueba 342 Plataforma",
    });
  });

  afterAll(async () => {
    try {
      await reponerLasFichas();
      await limpiar();
      expect(await residuo(), "la limpieza dejó filas de esta suite").toBe(0);
      for (const [organizacion, original] of originales) {
        expect(await leerCobertura(organizacion), "la cobertura no quedó como estaba").toEqual(original.cobertura);
      }
    } finally {
      try {
        await restaurarPlataforma?.();
      } finally {
        await candado?.end();
        await migrador?.end();
        await app?.close();
        await closePool();
      }
    }
  });

  // ─────────────────────────────────────────────────────────── 0. La premisa
  it("la premisa: cada sesión vale, tiene el rol que dice y sólo la de plataforma administra la plataforma", async () => {
    for (const [sid, rol, plataforma] of [
      [SID_GESTOR_INSTITUCIONAL, "gestor_institucional", false],
      [SID_GESTOR_REGIONAL, "gestor_regional", false],
      [SID_REPRESENTANTE, "representante_empresarial", false],
      [SID_PLATAFORMA, "gestor_institucional", true],
    ] as const) {
      const res = await pedir(sid, "GET", "/session");
      // Si la sesión no valiera, los 403 de abajo serían 401 y no dirían nada del permiso.
      expect(res.status).toBe(200);
      const sesion = (await res.json()) as { platformAdmin: boolean; activeContext: { role: string } | null };
      expect(sesion.activeContext?.role).toBe(rol);
      expect(sesion.platformAdmin).toBe(plataforma);
    }
    const sinContexto = (await (await pedir(SID_PLATAFORMA_SIN_CONTEXTO, "GET", "/session")).json()) as {
      platformAdmin: boolean;
      activeContext: unknown;
    };
    expect(sinContexto).toMatchObject({ platformAdmin: true, activeContext: null });
  });

  // ─────────────────────────────────────────────────────────── 1. El universo
  it("toda ruta del router con membership.manage u organization.manage está en la tabla de esta prueba", () => {
    // Si el metadato dejara de leerse, la lista saldría vacía y lo de abajo no mediría nada.
    expect(rutasQueAdministran.length, "no se leyeron las policies del router").toBeGreaterThan(5);
    expect(rutasQueAdministran).toEqual(OPERACIONES.map((o) => `${o.metodo} ${o.plantilla}`).sort());
  });

  // ─────────────────────────────────── 2. Ningún rol de organización administra
  describe.each(ROLES_DE_ORGANIZACION)("con sesión de %s", (_rol, sid, donde) => {
    let antes = "";

    beforeAll(async () => {
      antes = await foto(donde.organizacion);
    });

    it.each(OPERACIONES)("$que → 403, y dice que lo hace la administración de la plataforma", async (op) => {
      const res = await lanzar(sid, op, donde);
      expect(res.status, `${op.metodo} ${op.ruta(donde)}`).toBe(403);
      const cuerpo = (await res.json()) as ErrorDelApi;
      expect(cuerpo.error.code).toBe("VT_AUTH_FORBIDDEN");
      expect(cuerpo.error.message).toBe(op.mensaje);
      // Ni identificadores internos, ni nombres de personas, ni SQL.
      expect(JSON.stringify(cuerpo)).not.toMatch(/Prueba 342|membership\.|organization\.|[a-z]+_[a-z]+_id|SELECT/);
    });

    it("y en su organización no cambió nada: ni membresías, ni invitaciones, ni ficha, ni bitácora", async () => {
      expect(await foto(donde.organizacion)).toBe(antes);
    });
  });

  // ──────────────────────────────── 5. Leer quiénes integran la organización
  describe("leer quiénes integran la organización (interina: sigue como estaba)", () => {
    it.each([
      ["gestor institucional", SID_GESTOR_INSTITUCIONAL, MEMB_MIEMBRO_UNACH],
      ["gestor regional", SID_GESTOR_REGIONAL, MEMB_MIEMBRO_ST],
      ["quien administra la plataforma", SID_PLATAFORMA, MEMB_MIEMBRO_UNACH],
    ] as const)("%s la lee: 200, con los de su organización y ninguno de otra", async (_quien, sid, suMiembro) => {
      const res = await pedir(sid, "GET", "/admin/memberships");
      expect(res.status).toBe(200);
      const lista = (await res.json()) as { membershipId: string; fullName: string }[];
      const ids = lista.map((m) => m.membershipId);
      expect(ids).toContain(suMiembro);
      expect(lista.find((m) => m.membershipId === suMiembro)?.fullName).toBe("Prueba 342 Miembro");
      // Aislamiento: la membresía del mismo miembro en las OTRAS organizaciones no sale.
      for (const ajena of [MEMB_MIEMBRO_UNACH, MEMB_MIEMBRO_ST, MEMB_MIEMBRO_AGRICOLA]) {
        if (ajena !== suMiembro) expect(ids).not.toContain(ajena);
      }
    });

    it("representante empresarial no la lee, igual que antes: 403 con qué hacer, y sin un solo nombre", async () => {
      const res = await pedir(SID_REPRESENTANTE, "GET", "/admin/memberships");
      expect(res.status).toBe(403);
      const cuerpo = (await res.json()) as ErrorDelApi;
      expect(cuerpo.error.code).toBe("VT_AUTH_FORBIDDEN");
      expect(cuerpo.error.message).toBe(
        "Tu rol no permite consultar quiénes integran la organización: pídeselo a quien administra la plataforma.",
      );
      expect(JSON.stringify(cuerpo)).not.toMatch(/Prueba 342|Rodrigo|Pérez/);
    });

    it("y a qué organizaciones pertenece cada quien lo sigue viendo cualquiera: GET /contexts", async () => {
      for (const sid of [SID_GESTOR_INSTITUCIONAL, SID_GESTOR_REGIONAL, SID_REPRESENTANTE]) {
        const res = await pedir(sid, "GET", "/contexts");
        expect(res.status).toBe(200);
        expect(((await res.json()) as unknown[]).length).toBeGreaterThan(0);
      }
    });
  });

  // ──────────────────────────────── 3. La plataforma, con la UnACh de contexto
  describe("quien administra la plataforma, con la organización como contexto", () => {
    let dada = "";
    let invitada = "";

    it("da una membresía: 201, activa, y la constancia lleva su identidad", async () => {
      const res = await pedir(SID_PLATAFORMA, "POST", "/admin/memberships", {
        vtIdentityId: IDENT_NUEVA,
        role: "gestor_institucional",
      });
      expect(res.status, await res.clone().text()).toBe(201);
      dada = ((await res.json()) as { membershipId: string }).membershipId;
      expect(await membresia(ORG_UNACH, dada)).toMatchObject({
        role: "gestor_institucional",
        status: "active",
        vt_identity_id: IDENT_NUEVA,
      });
      expect(await eventosDe(dada)).toEqual([{ event_type: "MembershipCreated", actor_identity: IDENT_ADMIN }]);
    });

    it("la revoca: 200, revocada", async () => {
      const res = await pedir(SID_PLATAFORMA, "POST", `/admin/memberships/${dada}/actions/revoke`);
      expect(res.status, await res.clone().text()).toBe(200);
      expect((await membresia(ORG_UNACH, dada))?.status).toBe("revoked");
    });

    it("la reactiva: 200, activa otra vez, y los tres actos quedan con su identidad", async () => {
      const res = await pedir(SID_PLATAFORMA, "POST", `/admin/memberships/${dada}/actions/reactivate`);
      expect(res.status, await res.clone().text()).toBe(200);
      expect((await membresia(ORG_UNACH, dada))?.status).toBe("active");
      expect(await eventosDe(dada)).toEqual([
        { event_type: "MembershipCreated", actor_identity: IDENT_ADMIN },
        { event_type: "MembershipRevoked", actor_identity: IDENT_ADMIN },
        { event_type: "MembershipReactivated", actor_identity: IDENT_ADMIN },
      ]);
    });

    it("cambia el rol de una membresía anterior a la regla al que corresponde: 200", async () => {
      const res = await pedir(SID_PLATAFORMA, "PATCH", `/admin/memberships/${MEMB_ANTERIOR}/role`, {
        role: "gestor_institucional",
      });
      expect(res.status, await res.clone().text()).toBe(200);
      expect((await membresia(ORG_UNACH, MEMB_ANTERIOR))?.role).toBe("gestor_institucional");
    });

    it("sustituye a quien ocupa un puesto: 200, sale uno y entra la sucesora", async () => {
      const res = await pedir(SID_PLATAFORMA, "POST", `/admin/memberships/${MEMB_MIEMBRO_UNACH}/actions/replace`, {
        successorIdentityId: IDENT_SUCESORA,
        reason: MOTIVO,
      });
      expect(res.status, await res.clone().text()).toBe(200);
      const hecha = (await res.json()) as { successorMembershipId: string };
      expect((await membresia(ORG_UNACH, MEMB_MIEMBRO_UNACH))?.status).toBe("revoked");
      expect(await membresia(ORG_UNACH, hecha.successorMembershipId)).toMatchObject({
        status: "active",
        vt_identity_id: IDENT_SUCESORA,
      });

      const historial = await pedir(SID_PLATAFORMA, "GET", "/admin/memberships/substitutions");
      expect(historial.status).toBe(200);
      const filas = (await historial.json()) as { outgoingMembershipId: string; performedBy: string }[];
      expect(filas.find((f) => f.outgoingMembershipId === MEMB_MIEMBRO_UNACH)?.performedBy).toBe(IDENT_ADMIN);
    });

    it("invita por correo, ve la invitación pendiente y la retira", async () => {
      const alta = await pedir(SID_PLATAFORMA, "POST", "/admin/memberships/invitations", {
        email: `nueva${MARCA}`,
        role: "gestor_institucional",
      });
      expect(alta.status, await alta.clone().text()).toBe(201);
      invitada = ((await alta.json()) as { id: string }).id;

      const lista = await pedir(SID_PLATAFORMA, "GET", "/admin/memberships/invitations");
      expect(lista.status).toBe(200);
      const pendientes = ((await lista.json()) as { id: string }[]).map((p) => p.id);
      expect(pendientes).toContain(invitada);
      expect(pendientes).toContain(INVITACION_UNACH);
      // Las de otra organización no salen, tampoco para la plataforma: la ruta es la del contexto.
      expect(pendientes).not.toContain(INVITACION_ST);

      const baja = await pedir(SID_PLATAFORMA, "DELETE", `/admin/memberships/invitations/${invitada}`);
      expect(baja.status, await baja.clone().text()).toBe(200);
      const queda = await migrador.sinTenant(`SELECT 1 FROM membership_pendiente WHERE id = $1`, [invitada]);
      expect(queda.rowCount).toBe(0);
    });

    it("edita la ficha de la organización: 200, y el cambio está en la base", async () => {
      const res = await pedir(SID_PLATAFORMA, "PATCH", "/organizations/mine", { description: DESCRIPCION });
      expect(res.status, await res.clone().text()).toBe(200);
      const ficha = await migrador.sinTenant<{ description: string }>(
        `SELECT description FROM organization WHERE id = $1`,
        [ORG_UNACH],
      );
      expect(ficha.rows[0]!.description).toBe(DESCRIPCION);
    });

    it("fija la cobertura de la organización: 200, y es la que mandó", async () => {
      const res = await pedir(SID_PLATAFORMA, "PUT", "/organizations/mine/cobertura", {
        cobertura: [{ regionCodigo: "16" }],
      });
      expect(res.status, await res.clone().text()).toBe(200);
      expect(await leerCobertura(ORG_UNACH)).toEqual([{ region_codigo: "16", comuna_cut: null }]);
    });

    // ─────────────────────────────────────────────────── 7. Buscar personas
    it("busca personas, y el directorio es global: encuentra a alguien de OTRA organización", async () => {
      const propias = await pedir(SID_PLATAFORMA, "GET", "/admin/persons?q=Prueba%20342");
      expect(propias.status).toBe(200);
      expect(((await propias.json()) as { vtIdentityId: string }[]).map((p) => p.vtIdentityId)).toContain(
        IDENT_NUEVA,
      );
      // Rodrigo sólo tiene membresía en la Agrícola; el contexto de esta sesión es la UnACh.
      const ajenas = await pedir(SID_PLATAFORMA, "GET", "/admin/persons?q=Rodrigo");
      expect(ajenas.status).toBe(200);
      expect(((await ajenas.json()) as { vtIdentityId: string }[]).map((p) => p.vtIdentityId)).toContain(
        RODRIGO_VT_IDENTITY,
      );
    });

    it.each(ROLES_DE_ORGANIZACION)(
      "y a %s esa misma búsqueda no le devuelve ni un nombre, ni de los suyos ni de otra organización",
      async (_rol, sid) => {
        for (const q of ["Rodrigo", "Prueba%20342", "ar"]) {
          const res = await pedir(sid, "GET", `/admin/persons?q=${q}`);
          expect(res.status).toBe(403);
          const texto = await res.text();
          expect(texto).not.toMatch(/Rodrigo|Pérez|Carla|Muñoz|María|Fuentes|Prueba 342|vtIdentityId|fullName/);
        }
      },
    );
  });

  // ───────────────────────── 6. El caso de la issue: un rol que no corresponde
  describe("dar o cambiar a un rol que no corresponde al tipo de la organización (el caso de #342)", () => {
    it("la gestora institucional que dio «Gestor regional» a una persona ajena ya no llega: 403", async () => {
      const res = await pedir(SID_GESTOR_INSTITUCIONAL, "POST", "/admin/memberships", {
        vtIdentityId: IDENT_SUCESORA,
        role: "gestor_regional",
      });
      expect(res.status).toBe(403);
      expect(((await res.json()) as ErrorDelApi).error.message).toBe(MENSAJE_MEMBRESIAS);
    });

    it("y a la plataforma el API tampoco se lo acepta: 400 que nombra el rol", async () => {
      const dar = await pedir(SID_PLATAFORMA, "POST", "/admin/memberships", {
        vtIdentityId: IDENT_MIEMBRO,
        role: "gestor_regional",
      });
      expect(dar.status, await dar.clone().text()).toBe(400);
      const cuerpoDar = (await dar.json()) as ErrorDelApi;
      expect(cuerpoDar.error.code).toBe("VT_VALIDATION_FAILED");
      expect(cuerpoDar.error.details?.[0]?.field).toBe("role");

      const cambiar = await pedir(SID_PLATAFORMA, "PATCH", `/admin/memberships/${MEMB_ANTERIOR}/role`, {
        role: "gestor_regional",
      });
      expect(cambiar.status, await cambiar.clone().text()).toBe(400);
      expect(((await cambiar.json()) as ErrorDelApi).error.details?.[0]?.field).toBe("role");

      const invitar = await pedir(SID_PLATAFORMA, "POST", "/admin/memberships/invitations", {
        email: `fuera-de-tipo${MARCA}`,
        role: "gestor_regional",
      });
      expect(invitar.status, await invitar.clone().text()).toBe(400);

      // Ninguna de las tres dejó nada.
      const filas = await migrador.comoOrg(
        ORG_UNACH,
        `SELECT 1 FROM membership WHERE organization_id = $1 AND role = 'gestor_regional'
         UNION ALL
         SELECT 1 FROM membership_pendiente WHERE organization_id = $1 AND role = 'gestor_regional'`,
        [ORG_UNACH],
      );
      expect(filas.rowCount).toBe(0);
    });

    it("la BASE lo rechaza igual, con el rol de la aplicación y el inquilino puesto (0085)", async () => {
      const enUnach = { organizationId: ORG_UNACH } as RequestContext;
      const intento = (sql: string, valores: unknown[]) =>
        withTx((tx) => withTenantContext(tx, enUnach, (t) => t.query(sql, valores))).then(
          () => null,
          (e: unknown) => e as { code?: string; constraint?: string },
        );

      const alta = await intento(
        `INSERT INTO membership (vt_identity_id, organization_id, role, status, valid_from)
         VALUES ($1, $2, 'gestor_regional', 'active', now())`,
        [IDENT_MIEMBRO, ORG_UNACH],
      );
      expect(alta, "la base aceptó un gestor regional en una universidad").not.toBeNull();
      expect(alta).toMatchObject({ code: "23514", constraint: "membership_rol_corresponde_al_tipo" });

      const cambio = await intento(`UPDATE membership SET role = 'gestor_regional' WHERE id = $1`, [MEMB_ADMIN]);
      expect(cambio, "la base aceptó cambiar a gestor regional en una universidad").not.toBeNull();
      expect(cambio).toMatchObject({ code: "23514", constraint: "membership_rol_corresponde_al_tipo" });

      // Control: el rol que SÍ corresponde entra por la misma vía. Sin esto, un
      // rechazo por cualquier otro motivo (permisos, RLS) pasaría por la regla.
      const control = await withTx((tx) =>
        withTenantContext(tx, enUnach, async (t) => {
          const r = (await t.query(
            `UPDATE membership SET role = 'gestor_institucional' WHERE id = $1 RETURNING id`,
            [MEMB_ADMIN],
          )) as unknown[];
          return r.length;
        }),
      );
      expect(control).toBe(1);
    });
  });

  // ───────────────────── 4. La capacidad se resuelve en cada petición, y pide contexto
  describe("lo que decide es la capacidad de plataforma, no la sesión ni el rol", () => {
    it("la misma sesión, sin su fila en platform_admin, recibe 403; al reponerla, vuelve a poder", async () => {
      await migrador.sinTenant(`DELETE FROM platform_admin WHERE vt_identity_id = $1`, [IDENT_ADMIN]);
      try {
        // Mismo rol, misma organización y misma cookie que en los 200 de arriba.
        const sin = await pedir(SID_PLATAFORMA, "PATCH", "/organizations/mine", { description: DESCRIPCION });
        expect(sin.status).toBe(403);
        expect(((await sin.json()) as ErrorDelApi).error.message).toBe(MENSAJE_FICHA);
        const sinMembresias = await pedir(SID_PLATAFORMA, "GET", "/admin/memberships/invitations");
        expect(sinMembresias.status).toBe(403);
        expect(((await sinMembresias.json()) as ErrorDelApi).error.message).toBe(MENSAJE_MEMBRESIAS);
      } finally {
        await migrador.sinTenant(`INSERT INTO platform_admin (vt_identity_id) VALUES ($1)`, [IDENT_ADMIN]);
      }
      const con = await pedir(SID_PLATAFORMA, "GET", "/admin/memberships/invitations");
      expect(con.status).toBe(200);
    });

    it.each(OPERACIONES)(
      "sin contexto de organización, $que → 403 de contexto: estas rutas trabajan sobre la organización del contexto",
      async (op) => {
        const res = await lanzar(SID_PLATAFORMA_SIN_CONTEXTO, op, EN_UNACH);
        expect(res.status).toBe(403);
        expect(((await res.json()) as ErrorDelApi).error.code).toBe("VT_CONTEXT_INVALID");
      },
    );
  });
});
