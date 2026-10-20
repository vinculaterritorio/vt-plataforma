/**
 * Un gobierno regional de prueba, con la relación de observación VIGENTE
 * otorgada por el camino de producción, y la administración de la plataforma
 * que la otorga — #332 (I-11) sobre la relación de la 0112 (#355).
 *
 * ─────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * Desde #407 la comparación de indicadores (`GET /indicators/definitions/:code/comparison`)
 * y el conteo territorial (`GET /network/by-region`) son de quien tiene
 * `regional.analytics.view`: un organismo del Estado con `gestor_regional` Y
 * con la relación vigente, o la administración de la plataforma. Las pruebas
 * que medían el small-N, el aislamiento y la supresión por esas dos rutas lo
 * hacían con una universidad, y #407 las convirtió en «403» y borró lo que
 * afirmaban del lado permitido. Para reponerlo hace falta una sesión que PUEDA
 * leerlas, y construirla bien son ochenta líneas que no deben copiarse en cada
 * fichero.
 *
 * ─────────────────────────────────────────────────────────────── QUÉ CREA
 *
 *   · un organismo del Estado (`kind = estado`) con región PROPIA de la corrida
 *     (la 0112 admite un solo observador por región: no comparte con nadie);
 *   · su persona, con `gestor_regional`, y su sesión (`sid`);
 *   · una identidad de la administración de la plataforma, aislada en
 *     `platform_admin` con el candado de siempre (`platform-admin-aislado.ts`),
 *     que OTORGA la relación por HTTP (`POST /admin/organizations/:id/regional-observation`):
 *     un INSERT por detrás no ejercitaría el disparador ni la política;
 *   · con `conPlataforma`, además, dos sesiones de esa administración: sin
 *     contexto (`sidPlataforma`) y con contexto, en una empresa propia
 *     (`sidPlataformaConContexto`), y el candado queda tomado hasta `limpiar`.
 *     Sin `conPlataforma` el candado se suelta en cuanto se otorga: la relación
 *     no depende de que quien la otorgó siga administrando.
 *
 * ─────────────────────────────────────────────────────────────── LIMPIEZA
 *
 * `limpiar` retira TODO lo sembrado y las mediciones e eventos de bitácora de
 * sus organizaciones. Cada paso corre aunque falle el anterior, pero ningún
 * fallo se traga: al final lanza con todos (#335, acta del 15-10 §2). Después
 * comprueba que no quedan organizaciones ni personas con la marca y que
 * `regional_observation` sigue FORZADA; si no, lanza.
 *
 * La relación no se borra desde la aplicación (no tiene DELETE) ni como
 * propietario con la RLS forzada: el propietario quita el forzado, borra las de
 * SU organización y lo repone en la MISMA transacción, bajo bloqueo exclusivo,
 * igual que `gobierno-regional-observa-http.test.ts`. Si el proceso muere a
 * medias, se deshace entera y la tabla queda forzada.
 */
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import type { SessionService } from "@vt/auth";
import type { MigradorConTenant } from "./migrador-con-tenant";
import { aislarPlatformAdmin } from "./platform-admin-aislado";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface GobiernoRegional {
  /** El organismo del Estado que observa. */
  org: string;
  nombre: string;
  /** La región de la relación: texto único de la corrida. */
  region: string;
  identidad: string;
  membresia: string;
  /** Sesión del gobierno regional, con `gestor_regional` y la relación vigente. */
  sid: string;
  /** Sólo con `conPlataforma`: la administración de la plataforma, sin contexto. */
  sidPlataforma: string | null;
  /** Sólo con `conPlataforma`: la misma identidad, con contexto en una empresa propia. */
  sidPlataformaConContexto: string | null;
  /** La empresa del contexto de la administración (sólo con `conPlataforma`). */
  empresaDeLaPlataforma: string | null;
  /** Revoca la relación por HTTP (200). Desde ahí el gobierno regional deja de ver la analítica. */
  revocar(): Promise<void>;
  /** Retira todo; lanza si algo falló o si quedó algo. */
  limpiar(): Promise<void>;
}

export async function sembrarGobiernoRegional(opciones: {
  migrador: MigradorConTenant;
  sesiones: SessionService;
  baseUrl: string;
  /** Prefijo único de la corrida: nombra todo lo que se siembra. */
  marca: string;
  /** Mantiene aislada la administración de la plataforma, con sus dos sesiones, hasta `limpiar`. */
  conPlataforma?: boolean;
  /**
   * Comuna del domicilio del organismo (`comuna_cut`). Sin ella cae en la celda
   * «sin ubicar» de `byRegion`, y esa celda bajo k cambia qué complemento se
   * esconde: una suite que mida el reparto exacto del corpus la pasa para
   * dejarlo en una región holgada. La región de la RELACIÓN no cambia: es el
   * texto de `organization.region`.
   */
  comuna?: string;
}): Promise<GobiernoRegional> {
  const { migrador, sesiones, baseUrl, marca, conPlataforma = false, comuna = null } = opciones;
  const region = `Región ${marca} gobierno regional`;
  const nombre = `${marca} Gobierno regional`;

  const persona = async (nombreCompleto: string) => {
    const p = (
      await migrador.sinTenant<{ id: string }>(`INSERT INTO person (full_name) VALUES ($1) RETURNING id`, [
        nombreCompleto,
      ])
    ).rows[0]!.id;
    const i = (
      await migrador.sinTenant<{ id: string }>(`INSERT INTO vt_identity (person_id) VALUES ($1) RETURNING id`, [p])
    ).rows[0]!.id;
    return { persona: p, identidad: i };
  };

  const gore = await persona(`${marca} Persona del gobierno regional`);
  const org = (
    await migrador.sinTenant<{ id: string }>(
      `INSERT INTO organization (legal_name, kind, region, comuna_cut) VALUES ($1, 'estado', $2, $3) RETURNING id`,
      [nombre, region, comuna],
    )
  ).rows[0]!.id;
  const membresia = (
    await migrador.comoOrg<{ id: string }>(
      org,
      `INSERT INTO membership (vt_identity_id, organization_id, role) VALUES ($1, $2, 'gestor_regional') RETURNING id`,
      [gore.identidad, org],
    )
  ).rows[0]!.id;
  const sid = randomUUID();
  await sesiones.registerFixture(sid, {
    identityId: gore.identidad,
    displayName: `${marca} Persona del gobierno regional`,
    organizationId: org,
    membershipId: membresia,
    role: "gestor_regional",
  });

  const admin = await persona(`${marca} Administración de la plataforma`);
  const sidAdmin = randomUUID();
  await sesiones.registerFixture(sidAdmin, { identityId: admin.identidad, displayName: `${marca} Administración` });

  const candado = new Pool({ connectionString: process.env.DATABASE_MIGRATION_URL!, max: 1 });
  let restaurar: (() => Promise<void>) | undefined;
  const soltar = async () => {
    const r = restaurar;
    restaurar = undefined;
    await r?.();
  };
  const conLaPlataforma = async <T>(cuerpo: () => Promise<T>): Promise<T> => {
    if (restaurar) return cuerpo();
    restaurar = await aislarPlatformAdmin(candado, [admin.identidad]);
    try {
      return await cuerpo();
    } finally {
      await soltar();
    }
  };

  const enviar = (ruta: string) =>
    fetch(`${baseUrl}/api/v1${ruta}`, {
      method: "POST",
      headers: { cookie: `vt_sid=${sidAdmin}`, "content-type": "application/json" },
      body: "{}",
    });

  let empresa: string | null = null;
  let sidConContexto: string | null = null;
  const organizaciones: string[] = [org];

  const revocar = () =>
    conLaPlataforma(async () => {
      const res = await enviar(`/admin/organizations/${org}/regional-observation/actions/revoke`);
      if (res.status !== 200) throw new Error(`revocar la relación de observación: ${res.status} ${await res.text()}`);
    });

  const limpiar = async (): Promise<void> => {
    const fallos: string[] = [];
    const paso = (p: Promise<unknown>) =>
      p.catch((error: unknown) => {
        fallos.push(error instanceof Error ? error.message : String(error));
      });
    try {
      if (ES_UUID.test(org)) {
        await paso(
          migrador.sinTenant(
            `LOCK TABLE regional_observation IN ACCESS EXCLUSIVE MODE;
             ALTER TABLE regional_observation NO FORCE ROW LEVEL SECURITY;
             DELETE FROM regional_observation WHERE observer_organization_id = '${org}';
             ALTER TABLE regional_observation FORCE ROW LEVEL SECURITY;`,
          ),
        );
      }
      for (const id of organizaciones) {
        await paso(migrador.comoOrg(id, `DELETE FROM indicator_measurement WHERE organization_id = $1`, [id]));
        await paso(migrador.comoOrg(id, `DELETE FROM audit_event WHERE organization_id = $1`, [id]));
      }
      await paso(
        migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = ANY($1::uuid[])`, [
          [gore.identidad, admin.identidad],
        ]),
      );
      for (const id of organizaciones) {
        await paso(migrador.comoOrg(id, `DELETE FROM membership WHERE organization_id = $1`, [id]));
      }
      await paso(migrador.sinTenant(`DELETE FROM organization WHERE id = ANY($1::uuid[])`, [organizaciones]));
    } finally {
      // platform_admin apunta a la identidad: se repone ANTES de borrarla, y el
      // candado se suelta pase lo que pase, o la siguiente suite se bloquea.
      await paso(soltar());
      await paso(candado.end());
    }
    await paso(
      migrador.sinTenant(`DELETE FROM vt_identity WHERE id = ANY($1::uuid[])`, [[gore.identidad, admin.identidad]]),
    );
    await paso(migrador.sinTenant(`DELETE FROM person WHERE id = ANY($1::uuid[])`, [[gore.persona, admin.persona]]));

    const restos = Number(
      (
        await migrador.sinTenant<{ n: string }>(
          `SELECT (SELECT count(*) FROM organization WHERE legal_name LIKE $1)
                + (SELECT count(*) FROM person WHERE full_name LIKE $1) AS n`,
          [`${marca}%`],
        )
      ).rows[0]?.n ?? 0,
    );
    if (restos !== 0) fallos.push(`quedaron ${restos} organizaciones o personas con la marca ${marca}`);
    const forzada = (
      await migrador.sinTenant<{ f: boolean }>(
        `SELECT relforcerowsecurity AS f FROM pg_class WHERE oid = 'public.regional_observation'::regclass`,
      )
    ).rows[0]?.f;
    if (forzada !== true) fallos.push("regional_observation quedó sin FORCE ROW LEVEL SECURITY");
    if (fallos.length > 0) {
      throw new Error(`La limpieza del gobierno regional ${marca} falló en ${fallos.length} paso(s): ${fallos.join("; ")}`);
    }
  };

  /*
   * Si algo falla al montar (el otorgamiento, una sesión), se limpia lo que ya
   * se sembró y se suelta el candado antes de relanzar: si no, la siguiente
   * suite que aísle `platform_admin` se queda esperándolo.
   */
  try {
    if (conPlataforma) {
      restaurar = await aislarPlatformAdmin(candado, [admin.identidad]);
      empresa = (
        await migrador.sinTenant<{ id: string }>(
          `INSERT INTO organization (legal_name, kind) VALUES ($1, 'empresa') RETURNING id`,
          [`${marca} Empresa de la administración`],
        )
      ).rows[0]!.id;
      organizaciones.push(empresa);
      const membresiaAdmin = (
        await migrador.comoOrg<{ id: string }>(
          empresa,
          `INSERT INTO membership (vt_identity_id, organization_id, role)
           VALUES ($1, $2, 'representante_empresarial') RETURNING id`,
          [admin.identidad, empresa],
        )
      ).rows[0]!.id;
      sidConContexto = randomUUID();
      await sesiones.registerFixture(sidConContexto, {
        identityId: admin.identidad,
        displayName: `${marca} Administración`,
        organizationId: empresa,
        membershipId: membresiaAdmin,
        role: "representante_empresarial",
      });
    }

    await conLaPlataforma(async () => {
      const otorgar = await enviar(`/admin/organizations/${org}/regional-observation`);
      if (otorgar.status !== 201) {
        throw new Error(`otorgar la relación de observación: ${otorgar.status} ${await otorgar.text()}`);
      }
    });
  } catch (error) {
    // Se relanza el error de montar; si además falla la limpieza, se le añade
    // al mensaje (ES2020 no tiene `cause`) para que ninguno de los dos se pierda.
    try {
      await limpiar();
    } catch (alLimpiar) {
      const texto = alLimpiar instanceof Error ? alLimpiar.message : String(alLimpiar);
      if (error instanceof Error) error.message += ` — y su limpieza también falló: ${texto}`;
    }
    throw error;
  }

  return {
    org,
    nombre,
    region,
    identidad: gore.identidad,
    membresia,
    sid,
    sidPlataforma: conPlataforma ? sidAdmin : null,
    sidPlataformaConContexto: sidConContexto,
    empresaDeLaPlataforma: empresa,
    revocar,
    limpiar,
  };
}
