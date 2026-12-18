/**
 * #005, US4 — la observación queda intacta (FR-011, FR-012, SC-005; #456, T027).
 *
 * El canal territorial no ensancha lo que el organismo del Estado ve: la regla
 * de observación sigue siendo la de la 0112 (relación de observación + sólo lo
 * convertido de las empresas de su región, ficha mínima) y `condicionesDeListado`
 * sigue sin darle filtro por comuna. Nada de esto se construye aquí: se MIDE,
 * con una sesión de observación REAL (relación otorgada por la administración,
 * como manda la 0112) y con necesidades del canal creadas por la vía real del
 * formulario y admitidas por la vía real del acto de validar.
 *
 * QUÉ SE MIDE
 *
 *  A · EL FILTRO VIGENTE, INTACTO: `?communeCut=` y `?territorio=` siguen siendo
 *      un 400 con el texto de la 0112 («no se filtra por comuna ni por
 *      territorio») para el `estado`; el filtro por estado sigue entrando y la
 *      búsqueda sigue yendo sólo por el título —la descripción no es un
 *      oráculo—.
 *  B · FICHA MÍNIMA, INTACTA: la convertida de la empresa de la región llega
 *      con exactamente {id, title, status, region, observada,
 *      ownedByActiveOrganization}; ni texto, ni descripción, ni comuna.
 *  C · EL BORRADOR DEL CANAL ES INVISIBLE: un `draft` del canal no aparece en el
 *      listado ni se abre (el MISMO 404 que una inexistente, byte a byte), y no
 *      lo encuentra la búsqueda por su título. HASTA LA ADMISIÓN: quien valida
 *      lo admite con `ecosystem` (defecto) y otro con `public`, y el observador
 *      sigue sin verlo por ninguna vía —el canal no abre la observación—.
 *  D · NADA DEL GESTOR: el `contact_email` y el texto que el validador dejó
 *      cerrado no aparecen en NINGÚN cuerpo que el observador recibe; y con
 *      `estimated_beneficiaries` ausente ninguna superficie muestra un 0
 *      inventado (FR-012).
 *  E · NINGÚN ENDPOINT DEL CANAL ACEPTA LA SESIÓN `estado`: el formulario
 *      (POST /needs) es 403; la cola responde 200 vacía (no filtra lo que la
 *      identidad no puede ver); la ficha, el acto de validar, la carga, el
 *      informe y las candidatas son el MISMO 404 indistinguible. Control: con
 *      el mandato, la cola sí trae los borradores —la negación es de la sesión,
 *      no de los datos—.
 *
 * El corpus del canal es el del seed (`db/seed-dev.sql`): Carla (…033) es
 * gestora regional de la Corporación Territorial de Chillán (…006, CUT 16101)
 * y María (…031) gestora institucional de UNACH (…001), la organización con el
 * mandato del piloto (`canal_validador`, 0122). La partida de regiones trae la
 * empresa que convierte (control positivo) y el organismo del Estado que
 * observa; la relación de observación la otorga la administración por su ruta,
 * como en `gobierno-regional-observa-http.test.ts` (#355, 0112).
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";
import { sembrarPartidaDeRegion, restosDeLaPartida, type PartidaDeRegion } from "./pruebas/partida-de-region";
import {
  CARLA_VT_IDENTITY,
  MARIA_VT_IDENTITY,
  MEMBERSHIP_CARLA_CHILLAN,
  MEMBERSHIP_MARIA_UNACH,
  ORG_TERRITORIAL_CHILLAN,
  ORG_UNACH,
} from "./mocks/mock-corpus";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

const RUN = `o005-${Date.now().toString(36)}`;
const CUT_CHILLAN = "16101";
const CORREO_DEL_CANAL = "gestion@corporacionchillan.cl";
const UUID_INEXISTENTE = "00500000-0000-4000-8000-00000000d00d";

const SID_TERRITORIAL = "00500000-0000-4000-8000-00000000e101";
const SID_VALIDADOR = "00500000-0000-4000-8000-00000000e102";

/** Palabras únicas de la corrida: buscables en el índice de texto. */
const PALABRA_DEL_TITULO_CONVERTIDA = "conservera";
const PALABRA_DE_LA_DESCRIPCION_CONVERTIDA = "escarcha";
const PALABRA_DEL_TITULO_DEL_CANAL = "posta";
const PALABRA_DE_LA_DESCRIPCION_DEL_CANAL = "escuela";

const CSV_MINIMO = "communeCut;sectorCode;title;description;contactEmail;consent";

interface Sobre {
  error?: { code?: string; message?: string; details?: Array<Record<string, string>> };
}

describe("#005 · la observación queda intacta (US4, FR-011, FR-012, SC-005)", () => {
  let app: INestApplication;
  let baseUrl: string;
  let migrador: MigradorConTenant;
  let candado: Pool;
  let restaurarPlataforma: (() => Promise<void>) | undefined;
  let p: PartidaDeRegion;

  let admin: { persona: string; identidad: string };
  const SID_ADMIN = randomUUID();

  /** La convertida de la empresa de la región: el ÚNICO need que el observador ve. */
  let convertida: string;
  /** El borrador del canal que queda en `draft`: invisible mientras no lo admiten. */
  let canalBorrador: string;
  /** El borrador del canal que se admite con `ecosystem` (defecto). */
  let canalEcosystem: string;
  /** El borrador del canal que se admite con `public`. */
  let canalPublico: string;
  const creadas: string[] = [];

  const pedir = (ruta: string, sid: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      ...init,
      headers: { cookie: `vt_sid=${sid}`, "content-type": "application/json", ...(init.headers ?? {}) },
    });
  const enviar = (ruta: string, sid: string, cuerpo: unknown = {}, method = "POST") =>
    pedir(ruta, sid, { method, body: JSON.stringify(cuerpo) });
  const json = async <T>(res: Response) => (await res.json()) as T;
  /** La misma comparación que `validacion-del-canal`: sin correlación. */
  const sinCorrelacion = (cuerpo: unknown) =>
    JSON.stringify(cuerpo).replace(/"correlationId":"[^"]*"/, '"correlationId":"<id>"');

  const altaEnElCanal = async (titulo: string, descripcion: string) => {
    const res = await enviar("/needs", SID_TERRITORIAL, {
      title: titulo,
      description: descripcion,
      communeCut: CUT_CHILLAN,
      sectorCode: "salud",
      contactEmail: CORREO_DEL_CANAL,
      beneficiaryKind: "personas",
      urgency: "media",
      consent: true,
    });
    expect(res.status, await res.clone().text()).toBe(201);
    const { id } = await json<{ id: string }>(res);
    creadas.push(id);
    return id;
  };

  const admitir = async (id: string, visibility?: string) => {
    const res = await enviar(
      `/needs/${id}/validacion`,
      SID_VALIDADOR,
      visibility ? { accion: "admitir", visibility } : { accion: "admitir" },
    );
    expect(res.status, await res.clone().text()).toBe(200);
    return json<{ status: string; visibility: string }>(res);
  };

  /** La página del observador, con el total anunciado consistente con ella. */
  const listadoDelObservador = async (consulta = "limit=200") => {
    const res = await pedir(`/needs?${consulta}`, p.sid.organismoDelEstado);
    expect(res.status, await res.clone().text()).toBe(200);
    const filas = await json<Array<Record<string, unknown>>>(res);
    expect(Number(res.headers.get("x-total-count")), "el total cuenta filas que la página no entrega").toBe(filas.length);
    return filas;
  };

  /** El cuerpo del 404 de referencia para ESTA sesión: lo que responde una inexistente. */
  const cuerpo404DeReferencia = async () =>
    sinCorrelacion(await json(await pedir(`/needs/${UUID_INEXISTENTE}`, p.sid.organismoDelEstado)));

  const expect404Indistinguible = async (res: Response, quien: string) => {
    expect(res.status, quien).toBe(404);
    expect(sinCorrelacion(await json(res)), quien).toBe(await cuerpo404DeReferencia());
  };

  beforeAll(async () => {
    migrador = migradorConTenant("00000000-0000-4000-8000-000000000000", URL_MIGRADOR);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    baseUrl = await escucharEnLoopback(app);

    const sesiones = app.get(SessionService);
    p = await sembrarPartidaDeRegion(migrador, sesiones, RUN);

    // La administración que otorga la relación de observación: identidad propia,
    // aislada con el candado de siempre (#355).
    const persona = (
      await migrador.sinTenant<{ id: string }>(`INSERT INTO person (full_name) VALUES ($1) RETURNING id`, [
        `${RUN} Administración Apellido`,
      ])
    ).rows[0]!.id;
    const identidad = (
      await migrador.sinTenant<{ id: string }>(`INSERT INTO vt_identity (person_id) VALUES ($1) RETURNING id`, [persona])
    ).rows[0]!.id;
    admin = { persona, identidad };
    candado = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    restaurarPlataforma = await aislarPlatformAdmin(candado, [identidad]);
    await sesiones.registerFixture(SID_ADMIN, { identityId: identidad, displayName: `${RUN} Administración` });

    // La relación de observación la otorga la administración por su ruta (#355):
    // el organismo del Estado de la partida observa la región de la partida.
    const otorgada = await enviar(
      `/admin/organizations/${p.org.organismoDelEstado}/regional-observation`,
      SID_ADMIN,
    );
    expect(otorgada.status, await otorgada.clone().text()).toBe(201);

    // Las sesiones del canal, sobre el corpus del seed (mandato de UNACH en 0122).
    await migrador.sinTenant(`DELETE FROM vt_session WHERE id = ANY($1::uuid[])`, [
      [SID_TERRITORIAL, SID_VALIDADOR],
    ]);
    await sesiones.registerFixture(SID_TERRITORIAL, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
      organizationId: ORG_TERRITORIAL_CHILLAN,
      membershipId: MEMBERSHIP_CARLA_CHILLAN,
      role: "gestor_regional",
    });
    await sesiones.registerFixture(SID_VALIDADOR, {
      identityId: MARIA_VT_IDENTITY,
      displayName: "María Fuentes",
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      role: "gestor_institucional",
    });

    // Control positivo: la empresa de la región deja una necesidad y la
    // convierte. Es la ÚNICA fila que la política de la 0112 abre al observador.
    const creada = await enviar(`/needs`, p.sid.empresa, {
      communeCut: "16301",
      sectorCode: "salud",
      title: `${RUN} ${PALABRA_DEL_TITULO_CONVERTIDA} de la comuna`,
      description: `Pérdida por ${PALABRA_DE_LA_DESCRIPCION_CONVERTIDA} en las cámaras.`,
    });
    expect(creada.status, await creada.clone().text()).toBe(201);
    convertida = (await json<{ id: string }>(creada)).id;
    expect(
      (
        await enviar(`/needs/${convertida}/actions/convert`, p.sid.empresa, {
          title: `${RUN} desafío conservero`,
          objective: "reducir la pérdida",
          scope: "temporada 2027",
        })
      ).status,
      "convertir la necesidad de control",
    ).toBe(201);

    // Los borradores del canal, sin `estimatedBeneficiaries` (ausente): uno
    // queda en `draft`, otro se admite con el defecto `ecosystem` y otro con
    // `public` (FR-007).
    canalBorrador = await altaEnElCanal(
      `${RUN} ${PALABRA_DEL_TITULO_DEL_CANAL} de urgencias`,
      `Espera en la ${PALABRA_DE_LA_DESCRIPCION_DEL_CANAL} sin retén nocturno.`,
    );
    canalEcosystem = await altaEnElCanal(
      `${RUN} ${PALABRA_DEL_TITULO_DEL_CANAL} sanitaria`,
      `Falta de personal en la ${PALABRA_DE_LA_DESCRIPCION_DEL_CANAL} rural.`,
    );
    canalPublico = await altaEnElCanal(
      `${RUN} ${PALABRA_DEL_TITULO_DEL_CANAL} de vacunación`,
      `Traslado nocturno desde la ${PALABRA_DE_LA_DESCRIPCION_DEL_CANAL}.`,
    );
    const admitido = await admitir(canalEcosystem);
    expect(admitido).toMatchObject({ status: "structured", visibility: "ecosystem" });
    const publicado = await admitir(canalPublico, "public");
    expect(publicado).toMatchObject({ status: "structured", visibility: "public" });
  });

  afterAll(async () => {
    try {
      // Los borradores/admitidos del canal cuelgan de la org territorial del
      // seed: se retiran como ella, con su bitácora y sus origenes (#404).
      for (const id of creadas) {
        await migrador.comoOrg(ORG_TERRITORIAL_CHILLAN, `DELETE FROM audit_event WHERE subject_id = $1`, [id]);
        await migrador.comoOrg(ORG_UNACH, `DELETE FROM audit_event WHERE subject_id = $1`, [id]);
        await migrador.comoOrg(ORG_TERRITORIAL_CHILLAN, `DELETE FROM field_origin WHERE subject_id = $1`, [id]);
        await migrador.comoOrg(ORG_TERRITORIAL_CHILLAN, `DELETE FROM need_idempotencia WHERE need_id = $1`, [id]);
        await migrador.comoOrg(ORG_TERRITORIAL_CHILLAN, `DELETE FROM need WHERE id = $1`, [id]);
      }
      // La relación de observación no se borra por la aplicación: se retira
      // como en #355, bajo bloqueo y reponiendo el forzado en la misma unidad.
      const nuestras = [p?.org?.organismoDelEstado].filter((id): id is string => typeof id === "string");
      if (nuestras.length > 0) {
        const lista = nuestras.map((id) => `'${id}'`).join(", ");
        await migrador.sinTenant(
          `LOCK TABLE regional_observation IN ACCESS EXCLUSIVE MODE;
           ALTER TABLE regional_observation NO FORCE ROW LEVEL SECURITY;
           DELETE FROM regional_observation WHERE observer_organization_id IN (${lista});
           ALTER TABLE regional_observation FORCE ROW LEVEL SECURITY;`,
        );
      }
      await p?.limpiar();
      await migrador.sinTenant(`DELETE FROM vt_session WHERE id = ANY($1::uuid[])`, [
        [SID_TERRITORIAL, SID_VALIDADOR],
      ]);
      if (admin) {
        await migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = $1`, [admin.identidad]);
      }
    } finally {
      try {
        await restaurarPlataforma?.();
      } finally {
        if (admin) {
          await migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [admin.identidad]);
          await migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [admin.persona]);
        }
        expect(await restosDeLaPartida(migrador, RUN), "la limpieza dejó organizaciones o personas").toBe(0);
        const forzada = await migrador.sinTenant<{ f: boolean }>(
          `SELECT relforcerowsecurity AS f FROM pg_class WHERE oid = 'public.regional_observation'::regclass`,
        );
        expect(forzada.rows[0]?.f, "regional_observation tiene que quedar FORZADA").toBe(true);
        await candado?.end();
        await migrador.end();
        await app.close();
        await closePool();
      }
    }
  });

  it("la migración 0112 está aplicada en esta base", async () => {
    const r = await migrador.sinTenant<{ n: string }>(
      `SELECT count(*)::text AS n FROM pg_policy
        WHERE polrelid = 'public.need'::regclass AND polname = 'need_convertida_la_lee_quien_observa_su_region'`,
    );
    expect(r.rows[0]?.n, "la 0112 NO está aplicada: este fichero mide esa política").toBe("1");
  });

  // ─────────────────────────────────────────── A · el filtro vigente, intacto
  describe("A · condicionesDeListado: el observador sigue sin filtro por comuna", () => {
    it("A1 · `?communeCut=` es el 400 vigente de la 0112, con el campo", async () => {
      const res = await pedir(`/needs?communeCut=${CUT_CHILLAN}`, p.sid.organismoDelEstado);
      expect(res.status).toBe(400);
      const cuerpo = await json<Sobre>(res);
      expect(cuerpo.error?.code).toBe("VT_VALIDATION_FAILED");
      expect(cuerpo.error?.message).toMatch(/no se filtra por comuna ni por territorio/);
      expect(cuerpo.error?.details?.[0]?.field).toBe("communeCut");
    });

    it("A2 · `?territorio=` es el mismo 400, con el campo", async () => {
      const res = await pedir(`/needs?territorio=comuna`, p.sid.organismoDelEstado);
      expect(res.status).toBe(400);
      const cuerpo = await json<Sobre>(res);
      expect(cuerpo.error?.code).toBe("VT_VALIDATION_FAILED");
      expect(cuerpo.error?.message).toMatch(/no se filtra por comuna ni por territorio/);
      expect(cuerpo.error?.details?.[0]?.field).toBe("territorio");
    });

    it("A3 · el filtro por estado sigue entrando: `converted` muestra el control, `structured` y `draft` no abren el canal", async () => {
      const convertidas = await listadoDelObservador("status=converted&limit=200");
      expect(convertidas.find((f) => f.id === convertida), "el control positivo sigue visible").toBeDefined();
      for (const estado of ["structured", "draft"]) {
        const filas = await listadoDelObservador(`status=${estado}&limit=200`);
        expect(filas.find((f) => f.id === canalEcosystem), `admitido ${estado}`).toBeUndefined();
        expect(filas.find((f) => f.id === canalPublico), `borrador ${estado}`).toBeUndefined();
      }
    });

    it("A4 · la búsqueda sigue yendo sólo por el título: la descripción no es un oráculo", async () => {
      const porTitulo = await listadoDelObservador(`q=${PALABRA_DEL_TITULO_CONVERTIDA}&limit=200`);
      expect(porTitulo.find((f) => f.id === convertida), "por el título SÍ la encuentra").toBeDefined();
      const porDescripcion = await listadoDelObservador(`q=${PALABRA_DE_LA_DESCRIPCION_CONVERTIDA}&limit=200`);
      expect(porDescripcion.find((f) => f.id === convertida), "por la descripción NO, aunque sea visible").toBeUndefined();
    });
  });

  // ─────────────────────────────────────────── B · ficha mínima, intacta
  describe("B · la ficha mínima de quien observa no cambió", () => {
    it("B1 · el listado trae exactamente las seis claves, sin texto ni comuna", async () => {
      const filas = await listadoDelObservador("limit=200");
      const fila = filas.find((f) => f.id === convertida)!;
      expect(fila, "el control positivo está").toBeDefined();
      expect(Object.keys(fila).sort()).toEqual([
        "id",
        "observada",
        "ownedByActiveOrganization",
        "region",
        "status",
        "title",
      ]);
      expect(fila).toMatchObject({ status: "converted", region: p.region, observada: true, ownedByActiveOrganization: false });
    });

    it("B2 · la ficha individual es la misma ficha mínima, sin descripción", async () => {
      const res = await pedir(`/needs/${convertida}`, p.sid.organismoDelEstado);
      expect(res.status, await res.clone().text()).toBe(200);
      const ficha = await json<Record<string, unknown>>(res);
      expect(Object.keys(ficha).sort()).toEqual([
        "id",
        "observada",
        "ownedByActiveOrganization",
        "region",
        "status",
        "title",
      ]);
      expect(JSON.stringify(ficha)).not.toContain(PALABRA_DE_LA_DESCRIPCION_CONVERTIDA);
    });
  });

  // ─────────────────────────────────────────── C · el canal es invisible
  describe("C · el borrador del canal es invisible para quien observa", () => {
    it("C1 · el `draft` no está en el listado ni se abre: el MISMO 404 que una inexistente", async () => {
      const filas = await listadoDelObservador("limit=200");
      expect(filas.find((f) => f.id === canalBorrador)).toBeUndefined();
      await expect404Indistinguible(await pedir(`/needs/${canalBorrador}`, p.sid.organismoDelEstado), "borrador draft");
    });

    it("C2 · la admisión no abre la observación: `structured` con ecosystem y con public siguen invisibles", async () => {
      const filas = await listadoDelObservador("limit=200");
      expect(filas.find((f) => f.id === canalEcosystem), "ecosystem no abre el canal al observador").toBeUndefined();
      expect(filas.find((f) => f.id === canalPublico), "public tampoco").toBeUndefined();
      const buscadas = await listadoDelObservador(`q=${PALABRA_DEL_TITULO_DEL_CANAL}&limit=200`);
      expect(buscadas.find((f) => f.id === canalBorrador), "ni el draft por su título").toBeUndefined();
      expect(buscadas.find((f) => f.id === canalEcosystem), "ni el de ecosystem por su título").toBeUndefined();
      expect(buscadas.find((f) => f.id === canalPublico), "ni el public por su título").toBeUndefined();
      await expect404Indistinguible(await pedir(`/needs/${canalEcosystem}`, p.sid.organismoDelEstado), "admitido ecosystem");
      await expect404Indistinguible(await pedir(`/needs/${canalPublico}`, p.sid.organismoDelEstado), "admitido public");
    });

    it("C3 · el contacto y el texto cerrado no llegan por ninguna vía (FR-011, SC-005)", async () => {
      const cuerpos = [
        sinCorrelacion(await (await pedir("/needs?limit=200", p.sid.organismoDelEstado)).json()),
        sinCorrelacion(await (await pedir(`/needs/${convertida}`, p.sid.organismoDelEstado)).json()),
        sinCorrelacion(await (await pedir(`/needs/${canalBorrador}`, p.sid.organismoDelEstado)).json()),
        sinCorrelacion(await (await pedir(`/needs/${canalEcosystem}`, p.sid.organismoDelEstado)).json()),
        sinCorrelacion(await (await pedir(`/needs/${canalPublico}`, p.sid.organismoDelEstado)).json()),
        sinCorrelacion(
          await (await pedir(`/needs?q=${PALABRA_DEL_TITULO_DEL_CANAL}&limit=200`, p.sid.organismoDelEstado)).json(),
        ),
      ].join("\n");
      expect(cuerpos).not.toContain(CORREO_DEL_CANAL);
      expect(cuerpos).not.toContain(PALABRA_DE_LA_DESCRIPCION_DEL_CANAL);
    });

    it("C4 · con `estimated_beneficiaries` ausente ninguna superficie del observador muestra un 0 (FR-012)", async () => {
      // Los borradores del canal se crearon SIN el campo: el cable del API no
      // lleva `estimatedBeneficiaries` en la ficha ni en el listado, y un
      // ausente jamás se materializa como cero.
      const cuerpos = [
        await (await pedir("/needs?limit=200", p.sid.organismoDelEstado)).text(),
        await (await pedir(`/needs/${convertida}`, p.sid.organismoDelEstado)).text(),
      ].join("\n");
      expect(cuerpos).not.toContain("estimatedBeneficiaries");
      expect(cuerpos).not.toMatch(/"estimated[A-Za-z]*"\s*:\s*0/);
    });
  });

  // ─────────────────────────────────────────── D · el canal no lo acepta
  describe("D · ningún endpoint del canal acepta la sesión `estado`", () => {
    it("D1 · el formulario (POST /needs) se niega con 403, sin crear nada", async () => {
      // Quien intenta ingresar es el organismo del Estado: si el 403 no
      // existiera, la fila quedaría a SU nombre, no al de la territorial.
      const antes = (
        await migrador.comoOrg(p.org.organismoDelEstado, `SELECT count(*)::text AS n FROM need`)
      ).rows[0];
      const res = await enviar("/needs", p.sid.organismoDelEstado, {
        title: `${RUN} intento del observador`,
        description: "Quien sólo observa no ingresa (FR-011).",
        communeCut: CUT_CHILLAN,
        sectorCode: "salud",
        contactEmail: CORREO_DEL_CANAL,
      });
      expect(res.status).toBe(403);
      const cuerpo = await json<Sobre>(res);
      expect(cuerpo.error?.code).toBe("VT_AUTH_FORBIDDEN");
      expect(cuerpo.error?.message).toMatch(/empresa o una organización territorial/);
      const despues = (
        await migrador.comoOrg(p.org.organismoDelEstado, `SELECT count(*)::text AS n FROM need`)
      ).rows[0];
      expect(Number(despues?.n), "un 403 no deja fila").toBe(Number(antes?.n));
    });

    it("D2 · la cola responde 200 vacía: no filtra lo que la identidad no puede ver", async () => {
      const res = await pedir("/canal-territorial/borradores", p.sid.organismoDelEstado);
      expect(res.status, await res.clone().text()).toBe(200);
      expect(await json<{ items: unknown[]; total: number }>(res)).toEqual({ items: [], total: 0 });
    });

    it("D3 · la ficha de la cola es el MISMO 404 que una inexistente", async () => {
      await expect404Indistinguible(
        await pedir(`/canal-territorial/borradores/${canalEcosystem}`, p.sid.organismoDelEstado),
        "ficha del borrador del canal",
      );
    });

    it("D4 · el acto de validar es el MISMO 404, con cualquier acción", async () => {
      await expect404Indistinguible(
        await enviar(`/needs/${canalEcosystem}/validacion`, p.sid.organismoDelEstado, { accion: "admitir" }),
        "validar",
      );
      await expect404Indistinguible(
        await enviar(`/needs/${canalEcosystem}/validacion`, p.sid.organismoDelEstado, { accion: "archivar" }),
        "archivar",
      );
    });

    it("D5 · la carga, el informe y las candidatas: el MISMO 404 en los cuatro", async () => {
      await expect404Indistinguible(
        await enviar("/canal-territorial/imports", p.sid.organismoDelEstado, { csv: CSV_MINIMO }),
        "cargar",
      );
      await expect404Indistinguible(
        await pedir(`/canal-territorial/imports/${UUID_INEXISTENTE}`, p.sid.organismoDelEstado),
        "informe del lote",
      );
      await expect404Indistinguible(await pedir("/canal-territorial/candidatas", p.sid.organismoDelEstado), "cola de candidatas");
      await expect404Indistinguible(
        await enviar(`/canal-territorial/candidatas/${UUID_INEXISTENTE}`, p.sid.organismoDelEstado, { resolucion: "fusionar" }),
        "resolver candidata",
      );
    });

    it("D6 · control: con el mandato la cola SÍ trae el borrador —la negación es de la sesión, no de los datos—", async () => {
      const res = await pedir("/canal-territorial/borradores", SID_VALIDADOR);
      expect(res.status, await res.clone().text()).toBe(200);
      const cola = await json<{ items: Array<{ id: string }>; total: number }>(res);
      expect(cola.items.find((i) => i.id === canalBorrador), "el que quedó en draft está en la cola").toBeDefined();
    });
  });
});
