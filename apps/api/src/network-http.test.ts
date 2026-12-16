/**
 * La red de vínculos del contexto — grafo y coropleta, por HTTP y con RLS real.
 *
 * `GET /network` devuelve la red que el contexto activo PUEDE ver: sus
 * organizaciones y las vinculadas a ellas por convenios (`agreement_organization`,
 * FORCE RLS) y proyectos (`project_organization`). Lo que aquí se mide y un `tx`
 * falso no puede: que RLS acota la red al tenant —otra organización no ve la mía—,
 * porque son las políticas del motor las que lo imponen, no el servicio.
 *
 * El conteo territorial —`byRegion`, la coropleta— se mide en `GET
 * /network/by-region`: desde #332 (I-11) es la analítica agregada del territorio
 * y sólo la ve el gobierno regional con relación vigente (#355, 0112) o quien
 * administra la plataforma. Los casos de aquí entran con una sesión de gobierno
 * regional sembrada para la corrida (organismo `estado`, relación otorgada por
 * la API). Quién recibe 403 está en este mismo fichero
 * («by-region: la universidad y la empresa reciben 403»).
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Pool } from "pg";
import { SessionService, closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import {
  MARIA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  MEMBERSHIP_MARIA_UNACH,
  MEMBERSHIP_RODRIGO_AGRICOLA,
  ORG_UNACH,
  ORG_ANDES_SPA,
  ORG_UBB,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";
import { aislarPlatformAdmin } from "./pruebas/platform-admin-aislado";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;
const SID_UNACH = "5f000000-0000-4000-8000-00000000e001";
const SID_AGRICOLA = "5f000000-0000-4000-8000-00000000e002";
const SID_GORE = "5f000000-0000-4000-8000-00000000e003";
const SID_ADMIN = "5f000000-0000-4000-8000-00000000e004";
/** La frase del 403, única fuente `common/quien-observa.ts`. */
const FRASE_DEL_TERRITORIO =
  "Esta vista es del gobierno regional que observa su región.";

interface Nodo {
  id: string;
  nombre: string;
  kind: string;
  region: string | null;
}
interface Arista {
  desde: string;
  hasta: string;
  tipo: "convenio" | "proyecto";
}
interface Red {
  nodes: Nodo[];
  edges: Arista[];
  totalVinculos: number;
  truncado: boolean;
}
interface Territorio {
  byRegion: { region: string | null; total: number | null }[];
  umbralSmallN: number;
}

describe("GET /network: la red de vínculos del contexto", () => {
  let app: INestApplication;
  let baseUrl: string;
  /** Lo que el seed tenía, para devolverlo tal cual y no dejar el corpus movido. */
  let comunasOriginales: { id: string; cut: string | null }[] = [];
  let migrador: MigradorConTenant;
  const limpiar: { tabla: string; org: string; ids: string[] }[] = [];
  /** El gobierno regional sembrado para medir `/network/by-region` (#332). */
  let gore: { org: string; persona: string; identidad: string; region: string };
  let admin: { persona: string; identidad: string };
  let candado: Pool;
  let restaurarPlataforma: (() => Promise<void>) | undefined;

  const pedir = (ruta: string, sid: string) =>
    fetch(`${baseUrl}/api/v1${ruta}`, { headers: { cookie: `vt_sid=${sid}` } });
  const territorio = async (sid = SID_GORE) => {
    const res = await pedir("/network/by-region", sid);
    expect(res.status, await res.clone().text()).toBe(200);
    return (await res.json()) as Territorio;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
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

    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);

    // La administración de la plataforma otorga la relación de observación —
    // es la única que puede, y usar la API real (no un INSERT por detrás) es
    // lo que ejercita el camino de producción.
    gore = {
      org: "",
      persona: "",
      identidad: "",
      region: `Región GORE network-http ${Date.now().toString(36)}`,
    };
    gore.persona = (
      await migrador.sinTenant<{ id: string }>(
        `INSERT INTO person (full_name) VALUES ($1) RETURNING id`,
        [`GORE network-http`],
      )
    ).rows[0]!.id;
    gore.identidad = (
      await migrador.sinTenant<{ id: string }>(
        `INSERT INTO vt_identity (person_id) VALUES ($1) RETURNING id`,
        [gore.persona],
      )
    ).rows[0]!.id;
    gore.org = (
      await migrador.sinTenant<{ id: string }>(
        `INSERT INTO organization (legal_name, kind, region) VALUES ($1, 'estado', $2) RETURNING id`,
        [`GORE network-http`, gore.region],
      )
    ).rows[0]!.id;
    const membresiaGore = (
      await migrador.comoOrg<{ id: string }>(
        gore.org,
        `INSERT INTO membership (vt_identity_id, organization_id, role) VALUES ($1, $2, 'gestor_regional') RETURNING id`,
        [gore.identidad, gore.org],
      )
    ).rows[0]!.id;
    await svc.registerFixture(SID_GORE, {
      identityId: gore.identidad,
      organizationId: gore.org,
      membershipId: membresiaGore,
      role: "gestor_regional",
    });

    const personaAdmin = (
      await migrador.sinTenant<{ id: string }>(
        `INSERT INTO person (full_name) VALUES ($1) RETURNING id`,
        [`Administración network-http`],
      )
    ).rows[0]!.id;
    const identidadAdmin = (
      await migrador.sinTenant<{ id: string }>(
        `INSERT INTO vt_identity (person_id) VALUES ($1) RETURNING id`,
        [personaAdmin],
      )
    ).rows[0]!.id;
    admin = { persona: personaAdmin, identidad: identidadAdmin };
    candado = new Pool({ connectionString: URL_MIGRADOR, max: 1 });
    restaurarPlataforma = await aislarPlatformAdmin(candado, [identidadAdmin]);
    await svc.registerFixture(SID_ADMIN, { identityId: identidadAdmin });

    const otorgar = await fetch(`${baseUrl}/api/v1/admin/organizations/${gore.org}/regional-observation`, {
      method: "POST",
      headers: { cookie: `vt_sid=${SID_ADMIN}`, "content-type": "application/json" },
    });
    expect(otorgar.status, await otorgar.clone().text()).toBe(201);

    // Región a las tres organizaciones que entran en la red (organization NO
    // lleva RLS: se leen sus nombres y regiones aunque sean de otro tenant, que
    // es legítimo —son las partes de MI convenio, sé con quién lo firmé—).
    /*
     * EL FIXTURE VA POR COMUNA, NO POR TEXTO LIBRE — corregido el 19-09-2026.
     *
     * Ponía `region = 'Ñuble'` a mano, y desde que el corpus tiene comunas eso
     * DEJÓ DE HACER NADA: `network.service.ts` resuelve con
     * `COALESCE(r.nombre_corto, o.region)`, así que el catálogo gana al texto y el
     * fixture quedaba ignorado en silencio. Se vio al dar comunas al seed: este
     * caso pasó a esperar 2 en Ñuble y recibir 1.
     *
     * Y el cambio hace el test MÁS fuerte, no sólo verde: UnACh y Andes quedan en
     * comunas DISTINTAS de la MISMA región —Chillán y Chillán Viejo—, así que
     * comprobar que Ñuble suma 2 prueba que agrupa por REGIÓN. Con el texto libre
     * idéntico en las dos, «agrupa por región» y «agrupa por la cadena» eran
     * indistinguibles.
     *
     * Que el catálogo mande sobre el texto lo prueba `organizacion-con-comuna.test.ts`;
     * aquí se mide la AGRUPACIÓN, que es otra cosa.
     */
    // `comoOrg` devuelve el QueryResult de `pg`, no las filas: van en `.rows`.
    const antes = await migrador.comoOrg<{ id: string; comuna_cut: string | null }>(
      ORG_UNACH,
      `SELECT id, comuna_cut FROM organization WHERE id = ANY($1)`,
      [[ORG_UNACH, ORG_UBB, ORG_ANDES_SPA]],
    );
    comunasOriginales = antes.rows.map((r) => ({ id: String(r.id), cut: r.comuna_cut }));

    await migrador.comoOrg(ORG_UNACH, `UPDATE organization SET comuna_cut = '16101' WHERE id = $1`, [ORG_UNACH]);
    await migrador.comoOrg(ORG_UNACH, `UPDATE organization SET comuna_cut = '08101' WHERE id = $1`, [ORG_UBB]);
    await migrador.comoOrg(ORG_UNACH, `UPDATE organization SET comuna_cut = '16103' WHERE id = $1`, [ORG_ANDES_SPA]);

    // Convenio de UnACh con Andes como adherente → arista UNACH↔ANDES.
    const conv = (
      await migrador.query(
        `INSERT INTO agreement (organization_id, title, created_by)
         VALUES ($1, 'Convenio marco UnACh–Andes', $2) RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    await migrador.query(
      `INSERT INTO agreement_organization (agreement_id, organization_id, role)
       VALUES ($1, $2, 'adherente')`,
      [conv.id, ORG_ANDES_SPA],
    );
    limpiar.push({ tabla: "agreement", org: ORG_UNACH, ids: [conv.id] });

    // Proyecto de UnACh con UBB co-ejecutora → arista UNACH↔UBB.
    const proy = (
      await migrador.query(
        `INSERT INTO project (organization_id, created_by, title)
         VALUES ($1, $2, 'Riego tecnificado en el secano') RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    await migrador.query(
      `INSERT INTO project_organization (project_id, organization_id, role)
       VALUES ($1, $2, 'coejecutora')`,
      [proy.id, ORG_UBB],
    );
    limpiar.push({ tabla: "project", org: ORG_UNACH, ids: [proy.id] });
  });

  afterAll(async () => {
    try {
      for (const { tabla, org, ids } of limpiar.reverse()) {
        for (const id of ids) {
          await migrador.comoOrg(org, `DELETE FROM ${tabla} WHERE id = $1`, [id]);
        }
      }
      /*
       * Se devuelve lo que HABÍA, no un NULL: el corpus trae comunas desde el
       * 19-09-2026 y dejarlas vacías movería el mapa para toda suite que corra
       * después. Un `afterAll` que 'limpia' poniendo NULL no restaura: rompe.
       */
      for (const o of comunasOriginales) {
        await migrador.comoOrg(
          ORG_UNACH,
          `UPDATE organization SET comuna_cut = $2 WHERE id = $1`,
          [o.id, o.cut],
        );
      }
      if (gore?.org) {
        // La relación no se borra por la aplicación: se revoca. Para RETIRARLA
        // (lo que toca a un fixture), el dueño de la tabla quita el forzado,
        // borra las de SU organización y lo repone en la MISMA transacción,
        // bajo bloqueo exclusivo — igual que la limpieza de
        // gobierno-regional-observa-http.test.ts (#355). El UUID se interpola
        // (es de esta corrida) porque el protocolo simple no admite parámetros
        // en consultas multi-sentencia.
        await migrador.sinTenant(
          `LOCK TABLE regional_observation IN ACCESS EXCLUSIVE MODE;
           ALTER TABLE regional_observation NO FORCE ROW LEVEL SECURITY;
           DELETE FROM regional_observation WHERE observer_organization_id = '${gore.org}';
           ALTER TABLE regional_observation FORCE ROW LEVEL SECURITY;`,
        );
        await migrador.comoOrg(gore.org, `DELETE FROM audit_event WHERE organization_id = $1`, [gore.org]);
        // platform_admin apunta a la identidad del fixture. Se repone la tabla
        // ANTES de borrar esa identidad; si no, la clave foránea aborta el afterAll.
        await restaurarPlataforma?.();
        restaurarPlataforma = undefined;
        // El orden lo fijan las claves foráneas: la sesión del fixture apunta a
        // la membresión (`vt_session_active_membership_id_fkey`), así que las
        // sesiones mueren antes que la membresía, ésta antes que la
        // organización, y las identidades al final.
        await migrador.sinTenant(
          `DELETE FROM vt_session WHERE vt_identity_id IN ('${gore.identidad}', '${admin.identidad}')`,
        );
        await migrador.comoOrg(gore.org, `DELETE FROM membership WHERE organization_id = $1`, [gore.org]);
        await migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [gore.org]);
        await migrador.sinTenant(
          `DELETE FROM vt_identity WHERE id IN ('${gore.identidad}', '${admin.identidad}')`,
        );
        await migrador.sinTenant(`DELETE FROM person WHERE id IN ('${gore.persona}', '${admin.persona}')`);
      }
    } finally {
      try {
        await restaurarPlataforma?.();
      } finally {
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

  it("el grafo trae los nodos y las aristas de la red visible", async () => {
    const res = await pedir("/network", SID_UNACH);
    expect(res.status).toBe(200);
    const red = (await res.json()) as Red;

    const ids = red.nodes.map((n) => n.id);
    expect(ids, "la propia organización es un nodo").toContain(ORG_UNACH);
    expect(ids, "la parte del convenio").toContain(ORG_ANDES_SPA);
    expect(ids, "la co-ejecutora del proyecto").toContain(ORG_UBB);

    // Cada nodo lleva nombre, kind y región para pintarlo.
    const unach = red.nodes.find((n) => n.id === ORG_UNACH)!;
    expect(unach.nombre).toMatch(/adventista/i);
    expect(unach.kind).toBe("universidad");
    expect(unach.region).toBe("Ñuble");

    const par = (a: string, b: string) =>
      red.edges.some(
        (e) => (e.desde === a && e.hasta === b) || (e.desde === b && e.hasta === a),
      );
    expect(par(ORG_UNACH, ORG_ANDES_SPA), "arista de convenio").toBe(true);
    expect(par(ORG_UNACH, ORG_UBB), "arista de proyecto").toBe(true);
  });

  /*
   * `byRegion` CUENTA EL ECOSISTEMA, NO LA RED — cambio del 21-09-2026.
   *
   * Este caso afirmaba que contaba «las organizaciones de la red», y era
   * coherente con cómo estaba hecho: el conteo salía de `nodes`, y `nodes` sale
   * de las aristas. El panel, en cambio, se llama «El territorio» y dibuja Chile.
   *
   * Medido en producción ese día: 3 organizaciones ubicadas, 2 convenios, 2
   * proyectos y CERO filas de partes. Una sola parte no forma pareja, así que
   * cero aristas, cero nodos y el mapa entero en blanco pese a las comunas
   * declaradas. Un producto que empieza tiene organizaciones antes que
   * convenios; si el mapa espera a los convenios, está vacío justo durante los
   * meses en que hay que enseñarlo.
   *
   * Ahora cuenta TODAS las del directorio —ya visibles para cualquiera con
   * contexto (ADR-045), luego no abre nada— y esta prueba fija el significado
   * nuevo: el corpus entero, no el subconjunto vinculado. Desde #332 (I-11) la
   * lectura es con la sesión del gobierno regional: es la vista agregada del
   * territorio, no la red del contexto.
   */
  it("byRegion cuenta el ECOSISTEMA por región, esté vinculado o no", async () => {
    const terr = await territorio();

    // Biobío existe aunque su única organización (UBB) esté vinculada o no, y
    // Ñuble cuenta también a la ST, que no está en la red de UnACh.
    expect(terr.byRegion.some((r) => r.region === "Biobío")).toBe(true);
    expect(terr.byRegion.some((r) => r.region === "Ñuble")).toBe(true);

    // Cada región es una del catálogo, o NULL («sin ubicar»): el texto libre
    // se canoniza en el servidor, antes de contar (#265, iteración 2).
    const catalogo = new Set(
      (await migrador.sinTenant<{ n: string }>(`SELECT nombre_corto AS n FROM region`)).rows.map(
        (r) => r.n,
      ),
    );
    for (const c of terr.byRegion) {
      if (c.region !== null) expect(catalogo.has(c.region), String(c.region)).toBe(true);
      // Nada publicado bajo k.
      if (c.total !== null) expect(c.total).toBeGreaterThanOrEqual(terr.umbralSmallN);
    }
  });

  /*
   * El orden ENTERO es por nombre (es-CL), con «sin ubicar» al final. Ordenar
   * por el conteo delataría, por la posición, cuál de dos regiones suprimidas
   * tiene más. Con el corpus de este archivo Biobío tiene 1, Ñuble 3 y
   * O'Higgins 1: por nombre es Biobío, Ñuble, O'Higgins; por conteo, en
   * cualquiera de los dos sentidos, Ñuble no queda en medio.
   */
  it("byRegion va entero en orden de nombre, sin región al final; no por conteo", async () => {
    const terr = await territorio();
    const nombres = terr.byRegion.map((r) => r.region);
    const conNombre = nombres.filter((n): n is string => n !== null);
    const esperado: (string | null)[] = [...conNombre].sort((x, y) => x.localeCompare(y, "es"));
    if (nombres.includes(null)) esperado.push(null);
    expect(nombres).toEqual(esperado);
    const pos = (region: string) => nombres.indexOf(region);
    expect(pos("Biobío")).toBeLessThan(pos("Ñuble"));
    expect(pos("Ñuble")).toBeLessThan(pos("O'Higgins"));
  });

  /*
   * P-16 — k = 5 también en `byRegion` (decisión del dueño del 28-09-2026,
   * #245; `data/privacidad.md` §3). Frontera k-1 / k / k+1 en una región que el
   * corpus deja vacía (Los Lagos, comuna 10101). La QUINTA organización no
   * tiene comuna: declara la región en texto libre («Región de Los Lagos»).
   * Antes eso era otra celda —4 y 1, las dos suprimidas— y la pantalla,
   * al fundirlas, escribía «menos de 5» de una región que tiene cinco.
   */
  it("byRegion: 4 sin número; la 5ª por texto libre suma a la MISMA celda y publica 5; 6 publica 6", async () => {
    const creadas: string[] = [];
    const losLagos = async () => {
      const terr = await territorio();
      expect(terr.umbralSmallN, "k sale de common/small-n.ts").toBe(5);
      return terr.byRegion.filter((r) => r.region === "Los Lagos" || /lagos/i.test(String(r.region)));
    };
    const alta = async (i: number, comuna: string | null, region: string | null) => {
      const fila = (
        await migrador.query<{ id: string }>(
          `INSERT INTO organization (legal_name, kind, comuna_cut, region)
           VALUES ($1, 'empresa', $2, $3) RETURNING id`,
          [`Small-N #265 prueba ${i}`, comuna, region],
        )
      ).rows[0]!;
      creadas.push(fila.id);
    };
    try {
      expect(await losLagos(), "el supuesto: Los Lagos empieza vacía").toEqual([]);
      for (let i = 1; i <= 4; i++) {
        await alta(i, "10101", null);
        const celdas = await losLagos();
        expect(celdas.length, `con ${i}: una sola celda`).toBe(1);
        expect(celdas[0]!.total, `con ${i} NO se publica el número`).toBeNull();
      }
      await alta(5, null, "Región de Los Lagos");
      let celdas = await losLagos();
      expect(celdas, "texto libre y comuna son UNA celda, canónica").toEqual([
        { region: "Los Lagos", total: 5 },
      ]);
      await alta(6, "10101", null);
      celdas = await losLagos();
      expect(celdas).toEqual([{ region: "Los Lagos", total: 6 }]);
    } finally {
      for (const id of creadas) {
        await migrador.query(`DELETE FROM organization WHERE id = $1`, [id]);
      }
    }
  });

  /*
   * Supresión COMPLEMENTARIA. El total del país se conoce por otra vía, así que
   * si sólo UNA región queda escondida, restar las publicadas la revela. Aquí
   * Biobío y O'Higgins suben a 5 y Ñuble (3) queda sola bajo k: se esconde
   * también la publicada más pequeña —Biobío, primera por nombre entre las de
   * 5—, y O'Higgins sale con su número.
   */
  it("byRegion: si sólo una región queda bajo k, se esconde también la publicada más pequeña", async () => {
    const creadas: string[] = [];
    const alta = async (etiqueta: string, cut: string | null) =>
      creadas.push(
        (
          await migrador.query<{ id: string }>(
            `INSERT INTO organization (legal_name, kind, comuna_cut) VALUES ($1, 'empresa', $2) RETURNING id`,
            [`Small-N #265 complemento ${etiqueta}`, cut],
          )
        ).rows[0]!.id,
      );
    try {
      // Otras suites pueden haber dejado organizaciones en otras regiones o sin
      // ubicar. Cada una de esas celdas recibe 5 más, así queda publicada
      // sea cual sea su tamaño, y Ñuble es la ÚNICA bajo k.
      const antes = (await territorio()).byRegion;
      const extras = antes
        .map((c) => c.region)
        .filter((r) => r !== "Ñuble" && r !== "Biobío" && r !== "O'Higgins");
      for (const region of extras) {
        const cut =
          region === null
            ? null
            : (
                await migrador.sinTenant<{ cut: string }>(
                  `SELECT c.cut FROM comuna c JOIN region r ON r.codigo = c.region_codigo
                    WHERE r.nombre_corto = $1 ORDER BY c.cut LIMIT 1`,
                  [region],
                )
              ).rows[0]!.cut;
        for (let i = 0; i < 5; i++) await alta(`${region ?? "sin-ubicar"}-${i}`, cut);
      }
      for (let i = 0; i < 4; i++) {
        await alta(`bio-${i}`, "08101");
        await alta(`ohi-${i}`, "06101");
      }

      const terr = await territorio();
      const celda = (r: string) => terr.byRegion.find((c) => c.region === r)!.total;
      const escondidas = terr.byRegion.filter((c) => c.total === null);
      expect(celda("Ñuble"), "Ñuble tiene 3").toBeNull();
      expect(escondidas.length, "Ñuble sola la revelaría por diferencia").toBe(2);
      if (extras.length === 0) {
        // Con el corpus limpio el resultado exacto se conoce: Biobío y
        // O'Higgins tienen 5, y la complementaria es la primera por nombre.
        expect(celda("Biobío")).toBeNull();
        expect(celda("O'Higgins")).toBe(5);
      }
    } finally {
      for (const id of creadas) {
        await migrador.query(`DELETE FROM organization WHERE id = $1`, [id]);
      }
    }
  });

  /*
   * #395 — el contrato NO publica un total de las celdas de `byRegion`. Si un
   * día un campo nuevo (p. ej. «totalOrganizaciones») suma esas celdas junto a
   * las suprimidas, la supresión complementaria se despeja por cotas con sólo
   * leer esta respuesta, y este caso tiene que pararlo y mandarlo al
   * inventario de #395 (docs/architecture/INVENTARIO_SMALL_N_TOTALES_395.md).
   * `totalVinculos` cuenta aristas del tenant y `nodes` sólo las organizaciones
   * con aristas devueltas: ninguno es la suma del territorio.
   *
   * #332: el territorio vive en su propio endpoint —la mitad de este caso es
   * que `/network` ya no lo lleva.
   */
  it("byRegion: ninguna respuesta trae un campo que totalice el territorio (#395)", async () => {
    const grafo = (await (await pedir("/network", SID_UNACH)).json()) as Record<string, unknown>;
    expect(Object.keys(grafo).sort()).toEqual([
      "edges",
      "nodes",
      "realzaCobertura",
      "totalVinculos",
      "truncado",
    ]);
    expect(typeof grafo.totalVinculos).toBe("number");
    expect(Array.isArray(grafo.nodes)).toBe(true);

    const terr = (await territorio()) as unknown as Record<string, unknown>;
    expect(Object.keys(terr).sort()).toEqual(["byRegion", "umbralSmallN"]);
    expect(Array.isArray(terr.byRegion)).toBe(true);
  });

  it("byRegion: VT_SMALL_N_THRESHOLD=1 no rebaja k; =7 lo endurece", async () => {
    const previo = process.env.VT_SMALL_N_THRESHOLD;
    try {
      process.env.VT_SMALL_N_THRESHOLD = "1";
      let terr = await territorio();
      expect(terr.umbralSmallN).toBe(5);
      // Ñuble tiene 2 en el corpus: bajo 5, suprimida aunque la variable diga 1.
      expect(terr.byRegion.find((r) => r.region === "Ñuble")!.total).toBeNull();

      process.env.VT_SMALL_N_THRESHOLD = "7";
      terr = await territorio();
      expect(terr.umbralSmallN).toBe(7);
    } finally {
      if (previo === undefined) delete process.env.VT_SMALL_N_THRESHOLD;
      else process.env.VT_SMALL_N_THRESHOLD = previo;
    }
  });

  it("el tope recorta los vínculos pero DICE cuántos hay (truncado), sin corte mudo", async () => {
    // Sin tope, la red se devolvía entera y una respuesta llegó a 22 MB. Este
    // archivo siembra 2 vínculos para UnACh; con el tope en 1, uno se recorta,
    // pero la respuesta declara el total real y que recortó: nada en silencio.
    const antes = process.env.VT_RED_MAX_VINCULOS;
    process.env.VT_RED_MAX_VINCULOS = "1";
    try {
      const red = (await (await pedir("/network", SID_UNACH)).json()) as Red;
      expect(red.totalVinculos).toBeGreaterThanOrEqual(2);
      expect(red.edges.length).toBe(1);
      expect(red.truncado).toBe(true);
    } finally {
      if (antes === undefined) delete process.env.VT_RED_MAX_VINCULOS;
      else process.env.VT_RED_MAX_VINCULOS = antes;
    }
  });

  it("con tope holgado no recorta y lo declara (truncado=false, edges=total)", async () => {
    const antes = process.env.VT_RED_MAX_VINCULOS;
    process.env.VT_RED_MAX_VINCULOS = "1000";
    try {
      const red = (await (await pedir("/network", SID_UNACH)).json()) as Red;
      expect(red.truncado).toBe(false);
      expect(red.edges.length).toBe(red.totalVinculos);
    } finally {
      if (antes === undefined) delete process.env.VT_RED_MAX_VINCULOS;
      else process.env.VT_RED_MAX_VINCULOS = antes;
    }
  });

  it("RLS aísla: otra organización sin vínculos no ve la red de UnACh", async () => {
    const res = await pedir("/network", SID_AGRICOLA);
    expect(res.status).toBe(200);
    const red = (await res.json()) as Red;
    // Agrícola no ve el convenio UnACh↔Andes ni el proyecto UnACh↔UBB.
    // Tras 0128 puede tener aristas propias si otra suite la dejó como
    // co-ejecutora de un proyecto ajeno a este caso; eso no es filtrar la red
    // de UnACh sembrada aquí.
    const ids = red.nodes.map((n) => n.id);
    expect(ids, "no ve Andes, que es del convenio ajeno").not.toContain(ORG_ANDES_SPA);
    expect(ids, "no ve UBB, que es del proyecto ajeno").not.toContain(ORG_UBB);
    const haciaRedDeUnach = red.edges.filter(
      (e) =>
        e.desde === ORG_ANDES_SPA ||
        e.hasta === ORG_ANDES_SPA ||
        e.desde === ORG_UBB ||
        e.hasta === ORG_UBB,
    );
    expect(haciaRedDeUnach, "no filtra aristas del grafo sembrado de UnACh").toEqual([]);
  });

  /*
   * EL MAPA EN BLANCO — el defecto que el dueño vio en producción el 21-09-2026.
   *
   * Sin ni una arista, `nodes` sale vacío por construcción, y `byRegion` salía de
   * `nodes`: la salida temprana devolvía `byRegion: []` y el panel «El
   * territorio» pintaba un país sin nada. Medido en producción ese día: 3
   * organizaciones CON comuna declarada, 2 convenios, 2 proyectos y cero filas de
   * partes —cada entidad con una sola parte, su dueña—. Una sola parte no forma
   * pareja: cero aristas.
   *
   * Este caso es el que separa «no hay vínculos» de «no hay nada», que son cosas
   * distintas y la pantalla tiene que poder decir cuál es. Sin él, el arreglo se
   * revierte el día que alguien vuelva a calcular `byRegion` desde los nodos
   * «para que no diverja de lo que se pinta» — que es exactamente el motivo por
   * el que estaba así.
   *
   * Desde #332 el territorio se pide aparte (`GET /network/by-region`), así que
   * el caso queda en dos mitades: la red propia sigue siendo de cualquier
   * contexto (I-1), y el conteo territorial sigue existiendo aunque no haya ni
   * un vínculo en TODA la plataforma —lo mide la sesión del gobierno regional.
   */
  it("SIN VÍNCULOS el territorio sigue contando: el mapa no se queda en blanco", async () => {
    // Usa una org sin vínculos propios de este fixture: si Agrícola arrastra
    // una arista colateral (0128 + otra suite), el territorio igual se mide.
    const red = (await (await pedir("/network", SID_AGRICOLA)).json()) as Red;
    const haciaAndesOUbb = red.edges.filter(
      (e) =>
        e.desde === ORG_ANDES_SPA ||
        e.hasta === ORG_ANDES_SPA ||
        e.desde === ORG_UBB ||
        e.hasta === ORG_UBB,
    );
    expect(haciaAndesOUbb, "sin aristas al grafo sembrado de UnACh").toEqual([]);

    // El territorio existe igual: hay celdas, publicadas o bajo k (P-16).
    // Antes se comprobaba que la SUMA cuadrara con `count(organization)`; con
    // k = 5 las celdas bajo el umbral no dicen su número, así que lo que se
    // exige es que estén las regiones con organizaciones, no que sumen.
    const terr = await territorio();
    expect(terr.byRegion.length, "pero el territorio existe igual").toBeGreaterThan(0);
    const conComuna = (
      await migrador.query<{ n: string }>(
        `SELECT DISTINCT r.nombre_corto AS n
           FROM organization o
           JOIN comuna c ON c.cut = o.comuna_cut
           JOIN region r ON r.codigo = c.region_codigo`,
      )
    ).rows.map((r) => r.n);
    for (const region of conComuna) {
      expect(terr.byRegion.some((c) => c.region === region), region).toBe(true);
    }
  });

  /*
   * #332 (I-11) — QUIÉN VE EL TERRITORIO. La matriz completa (empresa,
   * universidad, operador, CORFO, relación revocada, plataforma) está en
   * analitica-territorial-http.test.ts; aquí se fija la frontera de este
   * endpoint con las dos sesiones del corpus y la del gobierno regional.
   */
  it("by-region: la universidad y la empresa reciben 403 con la frase del gobierno regional", async () => {
    for (const sid of [SID_UNACH, SID_AGRICOLA]) {
      const res = await pedir("/network/by-region", sid);
      expect(res.status).toBe(403);
      const cuerpo = (await res.json()) as { error: { code: string; message: string } };
      expect(cuerpo.error.code).toBe("VT_AUTH_FORBIDDEN");
      expect(cuerpo.error.message).toContain(FRASE_DEL_TERRITORIO);
    }
    // Y la red propia sigue siendo suya (I-1): /network no se toca para nadie.
    expect((await pedir("/network", SID_UNACH)).status).toBe(200);
    expect((await pedir("/network", SID_AGRICOLA)).status).toBe(200);
  });

  it("by-region: el gobierno regional con relación vigente recibe el conteo", async () => {
    const terr = await territorio();
    expect(terr.umbralSmallN).toBeGreaterThanOrEqual(5);
    expect(terr.byRegion.length).toBeGreaterThan(0);
  });

  /*
   * ───────────────── LOS CO-FIRMANTES TAMBIÉN ESTÁN VINCULADOS (18-09-2026)
   *
   * Hasta hoy una arista era «dueño → parte», así que la red de un contexto salía
   * SIEMPRE en estrella: las contrapartes nunca se tocaban entre sí aunque
   * compartieran el mismo convenio. Decisión del dueño: si dos organizaciones
   * firman el mismo convenio, están vinculadas, y eso se dibuja.
   *
   * No abre nada: las dos ya salían en la respuesta como nodos, y el convenio que
   * las une es uno que este contexto YA puede ver —lo filtra su RLS, que no se
   * toca—. Lo que cambia es el significado de la línea, y con él las cifras.
   */
  it("dos co-firmantes del MISMO convenio quedan unidos entre sí", async () => {
    const conv = (
      await migrador.query(
        `INSERT INTO agreement (organization_id, title, created_by)
         VALUES ($1, 'Convenio a tres bandas', $2) RETURNING id`,
        [ORG_UNACH, MARIA_VT_IDENTITY],
      )
    ).rows[0] as { id: string };
    await migrador.query(
      `INSERT INTO agreement_organization (agreement_id, organization_id, role)
       VALUES ($1, $2, 'firmante'), ($1, $3, 'adherente')`,
      [conv.id, ORG_ANDES_SPA, ORG_UBB],
    );
    limpiar.push({ tabla: "agreement", org: ORG_UNACH, ids: [conv.id] });

    const red = (await (await pedir("/network", SID_UNACH)).json()) as Red;
    const par = (a: string, b: string) =>
      red.edges.some(
        (e) => (e.desde === a && e.hasta === b) || (e.desde === b && e.hasta === a),
      );
    // Las tres parejas del convenio, no sólo las dos que salen del dueño.
    expect(par(ORG_UNACH, ORG_ANDES_SPA), "dueño con la primera parte").toBe(true);
    expect(par(ORG_UNACH, ORG_UBB), "dueño con la segunda parte").toBe(true);
    expect(par(ORG_ANDES_SPA, ORG_UBB), "las dos partes ENTRE SÍ").toBe(true);
  });

  it("la misma pareja no se dibuja dos veces por el mismo convenio", async () => {
    const red = (await (await pedir("/network", SID_UNACH)).json()) as Red;
    const claves = red.edges.map((e) => [e.desde, e.hasta].sort().join("|") + "·" + e.tipo);
    expect(new Set(claves).size, "aristas duplicadas").toBe(claves.length);
  });
});
