/**
 * SessionService — sesión BFF vt_sid DURABLE en PostgreSQL (R-4/T-10).
 * Tabla `vt_session` (migración 0004_bff_session_google): infraestructura de auth
 * PRE-contexto, sin RLS (patrón 0003:20, igual que las tablas de identidad).
 *
 * El vt_sid es un identificador opaco que mapea a la fila server-side; en la
 * tabla vive sólo su SHA-256.
 * Cookie: Secure (HTTPS en prod), HttpOnly, SameSite=Lax (ADR-026).
 *
 * Minimización (CB-2): la tabla NO guarda email ni display_name. El
 * displayName se resuelve de person.full_name en cada lectura; ningún claim
 * del IdP se persiste. identityId es SIEMPRE el uuid canónico de vt_identity
 * (S-002/T-10 — cierra CB2-3; el FK lo garantiza físicamente).
 *
 * La sesión sobrevive reinicios del proceso; el Map in-memory murió.
 */

import { createHash, randomBytes } from "crypto";

/** Mismo hash que apps/api/src/auth/pkce.ts: vt_session guarda el sid hasheado. */
function hashSid(sid: string): string {
  return createHash("sha256").update(sid, "utf8").digest("hex");
}
import { getPool, withTx } from "./db";
import type { Tx } from "./db-context";

export interface VTSession {
  /** uuid canónico de vt_identity (FK físico en la tabla session). */
  identityId: string;
  /** person.full_name, resuelto al leer — jamás persistido en session. */
  displayName: string;
  organizationId?: string | undefined; // Contextual, no canónico
  membershipId?: string | undefined;
  role?: string | undefined;
  createdAt: number;
  expiresAt: number;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Un vt_sid puede tener dos formas y las dos son legitimas: uuid, que es como
 * lo emitia createSession, y 64 hex, que es lo que emite el almacen al ROTAR la
 * sesion al cambiar de contexto. Validar solo uuid dejaba el logout sin efecto
 * despues de una rotacion: destroySession salia por el guard y la sesion seguia
 * viva. El guard existe para no responder 500 a una cookie con basura, no para
 * autorizar: lo que decide es el hash contra la tabla.
 */
const SID_RE = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{64})$/i;

/**
 * Lee la cookie vt_sid EXIGIENDO que aparezca una sola vez.
 *
 * Viene del lado remoto y se conserva porque tapa un agujero real que `leerSid`
 * (apps/api/src/auth/cookies.ts:31-35) no ve: su expresion
 * (?:^|;\s*)vt_sid=([a-f0-9-]+) devuelve la PRIMERA coincidencia, asi que una
 * cabecera con dos vt_sid= —lo que consigue quien pueda escribir una cookie en
 * un subdominio— elige por el servidor cual de las dos sesiones vale. Aqui dos
 * valores son cero valores.
 *
 * PERO SU VALIDACION SE CAMBIO, y esto no es cosmetico. El remoto comprobaba
 * UUID_RE, heredado de cuando createSession hacia randomUUID(). En HEAD los sid
 * son 64 hex —randomBytes(32).toString("hex") aqui abajo, y crearSid() en
 * apps/api/src/auth/pkce.ts:46-48, que es el que usa sessionStore—, de modo que
 * con UUID_RE esta funcion devuelve undefined para TODA cookie emitida por un
 * login real, por la rotacion de contexto y por el POST /test/session que el
 * dueno decidio conservar. Medido:
 *
 *   node -e "const{randomBytes}=require('crypto');
 *            const U=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
 *            console.log(U.test(randomBytes(32).toString('hex')))"   ->  false
 *
 * Como esta funcion la usan el middleware de RequestContext, el logout de
 * modules/auth/auth.controller.ts:338 y los controladores de contexto y de
 * plataforma, dejar UUID_RE convertia a los cuatro en «aqui no hay sesion» sin
 * un solo error en el log. Se valida con SID_RE, que es la misma regla que ya
 * aplican getSession y destroySession: una sola definicion de que es un sid
 * legible, no dos.
 */
export function readSessionCookie(cookie: string | undefined): string | undefined {
  const values = (cookie ?? "").split(";").map((part) => part.trim())
    .filter((part) => part.startsWith("vt_sid="))
    .map((part) => part.slice("vt_sid=".length));
  return values.length === 1 && SID_RE.test(values[0]!) ? values[0] : undefined;
}

interface SessionRow {
  vt_identity_id: string;
  full_name: string;
  organization_id: string | null;
  active_membership_id: string | null;
  role: string | null;
  created_at: Date;
  absolute_expires_at: Date;
  idle_expires_at: Date;
  revoked_at: Date | null;
  deactivated_at: Date | null;
}

const toSession = (r: SessionRow): VTSession => ({
  identityId: String(r.vt_identity_id),
  displayName: String(r.full_name ?? ""),
  organizationId: r.organization_id ? String(r.organization_id) : undefined,
  membershipId: r.active_membership_id ? String(r.active_membership_id) : undefined,
  // El rol viene del JOIN con membership, no de una copia dentro de la sesión:
  // copiarlo obligaría a sincronizarlos y dejaría un permiso revocado vivo.
  role: r.role ? String(r.role) : undefined,
  createdAt: new Date(r.created_at).getTime(),
  expiresAt: new Date(r.absolute_expires_at).getTime(),
});

/** Lo que devuelven las tres lecturas; se escribe una vez. */
const PROYECCION = `
  s.vt_identity_id, s.organization_id, s.active_membership_id, m.role,
  s.created_at, s.absolute_expires_at, s.idle_expires_at, s.revoked_at,
  p.full_name, p.deactivated_at
    FROM vt_session s
    JOIN vt_identity vi ON vi.id = s.vt_identity_id
    JOIN person p ON p.id = vi.person_id
    LEFT JOIN membership m ON m.id = s.active_membership_id
   WHERE s.sid_hash = $1`;

/**
 * #263 (0075, ADR-077): `membership` sólo deja leer, sin inquilino, las filas
 * de `vt.identity_id`. Esta sentencia lo fija con la identidad de la PROPIA
 * sesión, leída por el hash del sid: la da la base a partir de la credencial,
 * no quien llama. Local a la transacción; sid inexistente → vacío → cero filas.
 */
const FIJAR_IDENTIDAD_DE_LA_SESION = `
  SELECT set_config('vt.identity_id',
           COALESCE((SELECT vt_identity_id::text FROM vt_session WHERE sid_hash = $1), ''),
           true) AS _ctx_set`;

/** Una sesión no se borra: se revoca. Es evidencia, y vt_app_runtime no tiene DELETE. */
/**
 * Motivos admitidos por el CHECK de vt_session (migracion 0004). Escribir uno
 * fuera de la lista no da un error de datos: lanza una excepcion del driver que
 * el filtro global convierte en 500 VT_CONFLICT con el SQL crudo dentro.
 */
const MOTIVO = {
  LOGOUT: "logout",
  EXPIRACION: "expiracion",
  ADMIN: "admin",
} as const;

const REVOCAR = `UPDATE vt_session SET revoked_at = now(), revoked_reason = $2
                  WHERE sid_hash = $1 AND revoked_at IS NULL
                  RETURNING id`;

/**
 * Fijar contexto revalidando la membresia DENTRO del propio UPDATE.
 *
 * Se toma la idea del lado remoto y se adapta al esquema de HEAD (sid_hash,
 * active_membership_id, revoked_at IS NULL). Antes el UPDATE escribia lo que le
 * pasara el llamador sin comprobar nada: cualquiera que invocara este metodo con
 * un par (organizationId, membershipId) arbitrario se fijaba una organizacion
 * ajena en su propia sesion, y la unica comprobacion vivia en el controlador.
 * Ahora la condicion viaja con la escritura: entre leer la membresia y
 * escribirla no queda hueco.
 *
 * Se une contra la VISTA active_membership y no contra membership con las
 * condiciones escritas a mano —que es lo que hacia el remoto—: la vista ya
 * define que es una membresia vigente (0001:69-73: status activo, valid_from y
 * valid_until) y tener esa regla en dos sitios es tener dos reglas. Es la misma
 * decision, y por el mismo motivo, que apps/api/src/auth/session.store.ts:230-232.
 *
 * m.vt_identity_id = s.vt_identity_id es lo que impide activar el contexto de
 * otra persona: la membresia se busca dentro de la identidad de la sesion.
 *
 * Los dos campos se escriben juntos porque el CHECK vt_session_contexto_coherente
 * (0004:81-83) exige (active_membership_id IS NULL) = (organization_id IS NULL).
 */
const FIJAR_CONTEXTO = `
  UPDATE vt_session s
     SET organization_id = m.organization_id,
         active_membership_id = m.id
    FROM active_membership m
   WHERE s.sid_hash = $1
     AND s.revoked_at IS NULL
     AND s.absolute_expires_at > now()
     AND m.id = $3
     AND m.organization_id = $2
     AND m.role = $4
     AND m.vt_identity_id = s.vt_identity_id
  RETURNING s.id`;

export class SessionService {
  /**
   * Crea sesión nueva para una identidad canónica YA provisionada (S-002).
   * Retorna el vt_sid que viaja en la cookie; en la tabla se guarda su hash.
   *
   * Escribe en `vt_session`, que es lo que lee RequestContextMiddleware. Antes
   * escribía en `session`, y el efecto no era sutil: el usuario completaba el
   * login de Google, recibía la cookie, y la primera petición daba 401.
   */
  async createSession(vtIdentityId: string, ttlSeconds: number = 3600): Promise<string> {
    // Mismo formato que el que emite el almacen al rotar: 64 hex.
    const vt_sid = randomBytes(32).toString("hex");
    await getPool().query(
      `INSERT INTO vt_session (sid_hash, vt_identity_id, idle_expires_at, absolute_expires_at)
       VALUES ($1, $2, now() + make_interval(secs => $3), now() + make_interval(secs => $3))`,
      [hashSid(vt_sid), vtIdentityId, ttlSeconds],
    );
    return vt_sid;
  }

  /**
   * Recupera sesión, o undefined si no existe, está revocada o venció.
   * Vencida o de persona desactivada → se revoca (perezoso) y se responde undefined.
   */
  async getSession(vt_sid: string): Promise<VTSession | undefined> {
    if (!SID_RE.test(vt_sid)) return undefined; // cookie malformada ≠ error 500
    const hash = hashSid(vt_sid);
    // #263 (0075, ADR-077): el rol sale del JOIN con `membership`, que sin
    // inquilino sólo deja ver las filas de `vt.identity_id`. La identidad se
    // toma de la propia fila de sesión por el hash que calculó el servidor, en
    // la MISMA transacción: `set_config(..., true)` no sobrevive fuera de ella.
    const row = await withTx(async (tx) => {
      await tx.query(FIJAR_IDENTIDAD_DE_LA_SESION, [hash]);
      const filas = (await tx.query(`SELECT ${PROYECCION}`, [hash])) as SessionRow[];
      return filas[0];
    });
    if (!row) return undefined;
    if (row.revoked_at != null) return undefined;
    if (row.deactivated_at != null) {
      await getPool().query(REVOCAR, [hash, MOTIVO.ADMIN]);
      return undefined;
    }
    // `<=` y no `<`, del lado remoto: el instante exacto del vencimiento
    // pertenece a la sesion caducada. Con `<` una sesion cuya caducidad cae en
    // el milisegundo que se lee sigue viva. Y es la regla que ya aplica el otro
    // lector de la MISMA tabla, apps/api/src/auth/session.store.ts:112: dos
    // lectores con reglas distintas terminan mandando el permisivo, que es la
    // forma exacta del defecto de person.deactivated_at.
    const ahora = Date.now();
    if (
      new Date(row.absolute_expires_at).getTime() <= ahora ||
      new Date(row.idle_expires_at).getTime() <= ahora
    ) {
      await getPool().query(REVOCAR, [hash, MOTIVO.EXPIRACION]);
      return undefined;
    }
    // Traza de uso; sin efecto funcional (no renueva expiración).
    await getPool().query("UPDATE vt_session SET last_seen_at = now() WHERE sid_hash = $1", [hash]);
    return toSession(row);
  }

  /**
   * Agrega contexto a sesión existente (cuando la persona activa un contexto).
   * ADR-026: organizationId nunca viaja del cliente como autoridad — el caller
   * (ContextController) lo deriva de active_membership server-side.
   *
   * `role` ya no se ignora, pero tampoco se guarda: en vt_session el rol sale
   * del JOIN con membership. Se usa como CONDICION del UPDATE (ver
   * FIJAR_CONTEXTO), asi que un rol que no coincide con el vigente devuelve
   * false en vez de escribir. Ese es el caso que el llamador traduce a 403:
   * entre que leyo la membresia y la escribe, alguien pudo cambiarla.
   *
   * `tx` opcional, del lado remoto: permite meter la escritura de la sesion en
   * la MISMA transaccion que la evidencia de auditoria, que es lo que pide
   * CB3-1. Sin `tx` se usa el pool y el comportamiento es el de antes.
   *
   * AVISO, y hay que decirlo: HOY NO LO LLAMA NADIE. ContextController (D-7) se
   * quedo con la ROTACION del sid via sessionStore, porque un UPDATE en sitio no
   * reemite cookie y deja abierta la fijacion de sesion justo en el instante en
   * que cambian los privilegios. Se endurece igual porque esto es API publica de
   * @vt/auth y estaba escribiendo sin comprobar nada; no porque se ejercite.
   */
  async setContext(
    vt_sid: string,
    organizationId: string,
    membershipId: string,
    role: string,
    tx?: Tx,
  ): Promise<boolean> {
    if (!SID_RE.test(vt_sid)) return false;
    const params = [hashSid(vt_sid), organizationId, membershipId, role];
    // #263 (0075, ADR-077): FIJAR_CONTEXTO busca la membresía en
    // `active_membership`, que sin inquilino sólo deja ver las de
    // `vt.identity_id`. La identidad se toma de la propia sesión por el hash:
    // la condición `m.vt_identity_id = s.vt_identity_id` sigue impidiendo
    // activar el contexto de otra persona.
    const fijar = async (t: Tx): Promise<boolean> => {
      await t.query(FIJAR_IDENTIDAD_DE_LA_SESION, [params[0]]);
      // El Tx de packages/auth/src/db.ts devuelve el ARRAY de filas, no un
      // Result de pg: contarlas es la unica forma de saber si el UPDATE toco algo.
      const filas = await t.query(FIJAR_CONTEXTO, params);
      return Array.isArray(filas) && filas.length === 1;
    };
    return tx ? fijar(tx) : withTx(fijar);
  }

  /**
   * Act-as de plataforma: org validada en servidor, sin inventar membership.role.
   * active_membership_id queda NULL, así que el rol del JOIN también (ADR-026).
   *
   * NO LLAMAR. Escribir organization_id con active_membership_id en NULL es
   * exactamente lo que prohibe el CHECK vt_session_contexto_coherente
   * (0004:81-83): el UPDATE lanza y el filtro global lo devuelve como 500 con el
   * SQL de PostgreSQL dentro. Esta sin llamadores A PROPOSITO desde el
   * 05-09-2026; el motivo completo esta en el comentario del modo soporte de
   * apps/api/src/controllers/platform-admin.controller.ts. Se conserva el metodo
   * para no borrar API publica dentro de un merge, no porque funcione.
   */
  async setActingOrganization(vt_sid: string, organizationId: string): Promise<boolean> {
    if (!SID_RE.test(vt_sid) || !UUID_RE.test(organizationId)) return false;
    const res = await getPool().query(
      `UPDATE vt_session
          SET organization_id = $2, active_membership_id = NULL
        WHERE sid_hash = $1 AND revoked_at IS NULL AND absolute_expires_at > now()
        RETURNING id`,
      [hashSid(vt_sid), organizationId],
    );
    return res.rowCount === 1;
  }

  /** Invalida sesión (logout). Revoca; la fila se conserva como evidencia. */
  async destroySession(vt_sid: string): Promise<boolean> {
    if (!SID_RE.test(vt_sid)) return false;
    const res = await getPool().query(REVOCAR, [hashSid(vt_sid), MOTIVO.LOGOUT]);
    return (res.rowCount ?? 0) > 0;
  }

  /**
   * SOLO tests/dev (CB2-5/CB3-4): registra una sesión pre-hecha con sid fijo.
   *
   * Escribe en `vt_session`, que es la tabla que lee `RequestContextMiddleware`
   * a través de `sessionStore`. Antes escribía en `session`, y como el camino
   * que autentica nunca mira esa tabla, toda petición de las suites end-to-end
   * respondía 401: ocho suites en rojo por una sola causa, con síntomas que
   * apuntaban a límites de campo y a RLS en vez de al fixture.
   *
   * `vt_session` guarda el sid HASHEADO, así que aquí se hashea igual que en
   * apps/api/src/auth/pkce.ts: sha256 sobre utf8, en hexadecimal. Las dos
   * mitades no comparten módulo —packages/auth no puede importar de apps/api—,
   * y por eso hay un round-trip en apps/api/src/auth/fixture-session.test.ts
   * que falla si el hash deja de coincidir.
   *
   * `role` no se guarda: en `vt_session` sale del JOIN con membership. Un
   * fixture que pase `role` sin `membershipId` no tendrá rol, que es la misma
   * regla que aplica en producción.
   *
   * identityId DEBE ser un uuid de vt_identity existente (FK físico) — los
   * fixtures usan los del seed (…031/032/033). El UPSERT es por `sid_hash`:
   * re-ejecutar una suite con el mismo sid resetea la fila, incluido el
   * contexto a NULL si no viene, y revive una sesión revocada.
   */
  /*
   * DOS PLAZOS, NO UNO — CORREGIDO EL 14-09-2026.
   *
   * Esto tomaba un solo `ttlSeconds` y lo metía en las DOS columnas
   * (`now() + make_interval(secs => $5)` repetido). Consecuencia medida sobre
   * `vt_session`: en las sesiones acuñadas para pruebas,
   * `absolute_expires_at - idle_expires_at` daba `00:00:00` en todas.
   *
   * En producción esos dos plazos son distintos y esa diferencia ES el
   * mecanismo: `auth.service.ts:211-212` pone una hora de inactividad —que se
   * empuja con cada petición— y doce horas absolutas, que no se empujan. Una
   * sesión con los dos plazos iguales no puede caducar por inactividad nunca,
   * porque el instante en que lo haría es el mismo en que muere de todos modos.
   *
   * Lo que costaba: TODA prueba de navegador de este repositorio entra con una
   * sesión acuñada por aquí, así que todas medían una sesión con una forma que
   * producción no produce, y el aviso de «sesión por caducar» de S-001 no era
   * ejercitable de punta a punta ni en principio.
   *
   * `absoluteTtlSeconds` cae por defecto en `ttlSeconds` para no cambiar lo que
   * hacen las llamadas de un solo argumento; quien quiera la forma de
   * producción pasa los dos, como hace `tools/acunar-sesion.ts`.
   */
  async registerFixture(
    vt_sid: string,
    session: Partial<VTSession> & { identityId: string },
    ttlSeconds: number = 3600,
    absoluteTtlSeconds: number = ttlSeconds,
  ): Promise<void> {
    if (process.env.NODE_ENV === "production") {
      throw new Error("registerFixture no está disponible en producción.");
    }
    await getPool().query(
      `INSERT INTO vt_session
         (sid_hash, vt_identity_id, active_membership_id, organization_id,
          idle_expires_at, absolute_expires_at)
       VALUES ($1, $2, $3, $4,
               now() + make_interval(secs => $5),
               now() + make_interval(secs => $6))
       ON CONFLICT (sid_hash) DO UPDATE SET
         vt_identity_id       = EXCLUDED.vt_identity_id,
         active_membership_id = EXCLUDED.active_membership_id,
         organization_id      = EXCLUDED.organization_id,
         idle_expires_at      = EXCLUDED.idle_expires_at,
         absolute_expires_at  = EXCLUDED.absolute_expires_at,
         last_seen_at         = now(),
         revoked_at           = NULL,
         revoked_reason       = NULL`,
      [
        hashSid(vt_sid),
        session.identityId,
        session.membershipId ?? null,
        session.organizationId ?? null,
        ttlSeconds,
        absoluteTtlSeconds,
      ],
    );
  }
}
