/**
 * Sesión server-side del BFF — S-001/S-002, DDL 0004.
 *
 * La cookie lleva un identificador opaco; el almacén guarda su SHA-256. Se define
 * como puerto con dos implementaciones:
 *
 *  - `InMemorySessionStore`: lo que corre hoy. Es lo mismo que ya hacía el Map del
 *    middleware, pero con caducidad y revocación de verdad.
 *  - `PostgresSessionStore`: escrito contra el `Tx` de @vt/auth (query(sql, params)),
 *    que es el único contrato de base que existe en el repo. **No se ha ejecutado
 *    contra una base**: vt-api todavía no tiene driver ni pool, y el host de
 *    PostgreSQL sigue sin decidir (P-25 residual). Está aquí para que el día que
 *    exista el pool no haya que reescribir el flujo, no para afirmar que funciona.
 */
import { crearSid, hashHex } from "./pkce";
import { consultar, hayBaseDeDatos } from "../db/pool";

/** Ejecuta SQL y devuelve filas. Se inyecta para poder probar sin base. */
export type EjecutarSql = <T = any>(sql: string, params?: unknown[]) => Promise<T[]>;

export interface VtSession {
  sid: string;
  identityId: string;
  membershipId: string | null;
  organizationId: string | null;
  organizationName: string | null;
  displayName: string;
  role: string | null;
  connection: string | null;
  createdAt: Date;
  lastSeenAt: Date;
  idleExpiresAt: Date;
  absoluteExpiresAt: Date;
}

export interface NuevaSesion {
  identityId: string;
  displayName: string;
  organizationName?: string | null;
  connection?: string | null;
  membershipId?: string | null;
  organizationId?: string | null;
  role?: string | null;
}

export interface ContextoActivo {
  membershipId: string;
  organizationId: string;
  role: string;
  /** Sólo lo usa el almacén en memoria; con base sale del JOIN con organization. */
  organizationName?: string | null;
}

export type MotivoRevocacion = "logout" | "rotacion" | "membresia_revocada" | "expiracion" | "admin";

export interface SessionStore {
  /** Crea la sesión y devuelve el sid en claro: es la única vez que existe fuera de la cookie. */
  crear(entrada: NuevaSesion, ttl: TtlSesion): Promise<VtSession>;
  /** Devuelve la sesión vigente, o null si no existe, caducó o fue revocada. */
  obtener(sid: string): Promise<VtSession | null>;
  fijarContexto(sid: string, contexto: ContextoActivo): Promise<VtSession | null>;
  revocar(sid: string, motivo: MotivoRevocacion): Promise<void>;
  /** Cambia el identificador conservando la sesión: defensa contra fijación. */
  rotar(sid: string, ttl: TtlSesion): Promise<VtSession | null>;
}

export interface TtlSesion {
  idleSeconds: number;
  absoluteSeconds: number;
}

function enSegundos(desde: Date, segundos: number): Date {
  return new Date(desde.getTime() + segundos * 1000);
}

// --------------------------------------------------------------------- memoria

interface FilaMemoria extends Omit<VtSession, "sid"> {
  sidHash: string;
  revokedAt: Date | null;
}

export class InMemorySessionStore implements SessionStore {
  private readonly filas = new Map<string, FilaMemoria>();

  async crear(entrada: NuevaSesion, ttl: TtlSesion): Promise<VtSession> {
    const sid = crearSid();
    const ahora = new Date();
    const fila: FilaMemoria = {
      sidHash: hashHex(sid),
      identityId: entrada.identityId,
      displayName: entrada.displayName,
      connection: entrada.connection ?? null,
      membershipId: entrada.membershipId ?? null,
      organizationId: entrada.organizationId ?? null,
      organizationName: entrada.organizationName ?? null,
      role: entrada.role ?? null,
      createdAt: ahora,
      lastSeenAt: ahora,
      idleExpiresAt: enSegundos(ahora, ttl.idleSeconds),
      absoluteExpiresAt: enSegundos(ahora, ttl.absoluteSeconds),
      revokedAt: null,
    };
    this.filas.set(fila.sidHash, fila);
    return { ...fila, sid };
  }

  async obtener(sid: string): Promise<VtSession | null> {
    const fila = this.filas.get(hashHex(sid));
    if (!fila || fila.revokedAt) return null;
    const ahora = new Date();
    if (fila.idleExpiresAt <= ahora || fila.absoluteExpiresAt <= ahora) {
      fila.revokedAt = ahora;
      return null;
    }
    // El uso empuja la caducidad por inactividad, nunca la absoluta.
    fila.lastSeenAt = ahora;
    fila.idleExpiresAt = enSegundos(
      ahora,
      Math.round((fila.idleExpiresAt.getTime() - fila.createdAt.getTime()) / 1000),
    );
    if (fila.idleExpiresAt > fila.absoluteExpiresAt) fila.idleExpiresAt = fila.absoluteExpiresAt;
    return { ...fila, sid };
  }

  async fijarContexto(sid: string, contexto: ContextoActivo): Promise<VtSession | null> {
    const fila = this.filas.get(hashHex(sid));
    if (!fila || fila.revokedAt) return null;
    fila.membershipId = contexto.membershipId;
    fila.organizationId = contexto.organizationId;
    fila.organizationName = contexto.organizationName ?? fila.organizationName;
    fila.role = contexto.role;
    return { ...fila, sid };
  }

  async revocar(sid: string, _motivo: MotivoRevocacion): Promise<void> {
    const fila = this.filas.get(hashHex(sid));
    if (fila) fila.revokedAt = new Date();
  }

  async rotar(sid: string, ttl: TtlSesion): Promise<VtSession | null> {
    const anterior = this.filas.get(hashHex(sid));
    if (!anterior || anterior.revokedAt) return null;
    const nueva = await this.crear(
      {
        identityId: anterior.identityId,
        displayName: anterior.displayName,
        connection: anterior.connection,
        membershipId: anterior.membershipId,
        organizationId: anterior.organizationId,
        organizationName: anterior.organizationName,
        role: anterior.role,
      },
      ttl,
    );
    anterior.revokedAt = new Date();
    return nueva;
  }

  /**
   * Inserta una sesión con un sid dado. Es lo que sostiene la sesión de desarrollo
   * y las pruebas mientras el login real no esté configurado; el flujo de Auth0
   * nunca elige el sid, lo genera `crear`.
   */
  sembrar(sid: string, entrada: NuevaSesion, ttl: TtlSesion): VtSession {
    const ahora = new Date();
    const fila: FilaMemoria = {
      sidHash: hashHex(sid),
      identityId: entrada.identityId,
      displayName: entrada.displayName,
      connection: entrada.connection ?? null,
      membershipId: entrada.membershipId ?? null,
      organizationId: entrada.organizationId ?? null,
      organizationName: entrada.organizationName ?? null,
      role: entrada.role ?? null,
      createdAt: ahora,
      lastSeenAt: ahora,
      idleExpiresAt: enSegundos(ahora, ttl.idleSeconds),
      absoluteExpiresAt: enSegundos(ahora, ttl.absoluteSeconds),
      revokedAt: null,
    };
    this.filas.set(fila.sidHash, fila);
    return { ...fila, sid };
  }

  /** Sólo para pruebas y para el arranque en desarrollo. */
  vaciar(): void {
    this.filas.clear();
  }
}

// -------------------------------------------------------------------- Postgres

interface FilaSql {
  vt_identity_id: string;
  active_membership_id: string | null;
  organization_id: string | null;
  connection: string | null;
  full_name: string | null;
  organization_name: string | null;
  role: string | null;
  created_at: string;
  last_seen_at: string;
  idle_expires_at: string;
  absolute_expires_at: string;
}

/**
 * Las tres consultas devuelven lo mismo, así que la proyección se escribe una vez.
 * El nombre sale de `person` y el rol de `membership` por JOIN: no se copian dentro
 * de vt_session. Duplicarlos obligaría a mantenerlos sincronizados y dejaría el
 * nombre de una persona en una tabla que no es la suya.
 */
/*
 * El contexto sólo se proyecta si la membresía SIGUE viva.
 *
 * Y VT-NFR-SEC-001 (P0), «propagar cambios críticos de permisos a APIs,
 * búsqueda, IA y archivos en plazo breve»: el plazo era hasta DOCE HORAS —lo que
 * tardara la sesión en caducar sola— y ahora es la siguiente petición. Se
 * propaga a todo a la vez porque todo pasa por aquí.
 *
 * VT-US-0014, tercer criterio: «el saliente pierde acceso de forma inmediata».
 * Hasta el 06-09-2026 el JOIN era contra `membership` a secas, sin mirar el
 * estado, así que una membresía revocada seguía dando su rol y su organización a
 * la sesión ya abierta: quien acababa de ser revocado operaba con su cookie
 * hasta que la sesión caducara sola, hasta 12 h después. Es la misma forma de
 * defecto que el de `person.deactivated_at`, y por el mismo motivo: dos lectores
 * de la misma tabla con reglas distintas, mandando el permisivo.
 *
 * Se une contra la VISTA `active_membership` y no contra una condición escrita
 * aquí: la vista ya define qué es una membresía vigente —estado, `valid_from` y
 * `valid_until`— y tener esa regla en dos sitios es tener dos reglas.
 *
 * Los `CASE` son necesarios porque `active_membership_id` y `organization_id`
 * viven en la fila de sesión, no en el JOIN: sin ellos el rol se caería y el
 * tenant se quedaría puesto, que es peor que cualquiera de las dos cosas
 * enteras. Y miran `s.active_membership_id IS NOT NULL` a propósito: el act-as
 * de plataforma fija `organization_id` SIN membresía, y anularlo ahí lo
 * rompería.
 *
 * La fila de sesión NO se revoca: se deja de proyectar. Perder una membresía no
 * puede echar a nadie de sus otras organizaciones —María tiene dos—, ni cerrarle
 * la sesión con la que elegiría otro contexto.
 */
const SIN_MEMBRESIA_VIVA = `s.active_membership_id IS NOT NULL AND m.id IS NULL`;

const PROYECCION = `
  s.vt_identity_id,
  CASE WHEN ${SIN_MEMBRESIA_VIVA} THEN NULL ELSE s.active_membership_id END AS active_membership_id,
  CASE WHEN ${SIN_MEMBRESIA_VIVA} THEN NULL ELSE s.organization_id END AS organization_id,
  s.connection,
  s.created_at, s.last_seen_at, s.idle_expires_at, s.absolute_expires_at,
  p.full_name, m.role,
  CASE WHEN ${SIN_MEMBRESIA_VIVA} THEN NULL ELSE o.legal_name END AS organization_name
  FROM fila s
  JOIN vt_identity i ON i.id = s.vt_identity_id
  JOIN person      p ON p.id = i.person_id
  LEFT JOIN active_membership m ON m.id = s.active_membership_id
  LEFT JOIN organization      o ON o.id = s.organization_id`;

export class PostgresSessionStore implements SessionStore {
  constructor(private readonly consultar: EjecutarSql) {}

  async crear(entrada: NuevaSesion, ttl: TtlSesion): Promise<VtSession> {
    const sid = crearSid();
    const filas = await this.consultar<FilaSql>(
      `WITH fila AS (
         INSERT INTO vt_session
           (sid_hash, vt_identity_id, active_membership_id, organization_id, connection,
            idle_expires_at, absolute_expires_at)
         VALUES ($1, $2, $3, $4, $5,
                 now() + ($6 || ' seconds')::interval,
                 now() + ($7 || ' seconds')::interval)
         RETURNING *
       )
       SELECT ${PROYECCION}`,
      [
        hashHex(sid),
        entrada.identityId,
        entrada.membershipId ?? null,
        entrada.organizationId ?? null,
        entrada.connection ?? null,
        String(ttl.idleSeconds),
        String(ttl.absoluteSeconds),
      ],
    );
    const fila = filas[0];
    if (!fila) throw new Error("No se pudo abrir la sesión");
    return this.aSesion(sid, fila);
  }

  async obtener(sid: string): Promise<VtSession | null> {
    // La condición de vigencia va en el UPDATE, no en el código: una sesión caducada
    // no puede refrescarse ni por una carrera entre dos peticiones simultáneas.
    const filas = await this.consultar<FilaSql>(
      `WITH fila AS (
         UPDATE vt_session
            SET last_seen_at = now(),
                idle_expires_at = LEAST(now() + (idle_expires_at - created_at), absolute_expires_at)
          WHERE sid_hash = $1
            AND revoked_at IS NULL
            AND idle_expires_at > now()
            AND absolute_expires_at > now()
            -- Persona deshabilitada: la sesion viva deja de valer AQUI mismo.
            -- SessionService.getSession si lo comprobaba y este almacen no, y el
            -- que manda en cada peticion es este: deshabilitar desde el panel no
            -- expulsaba a nadie hasta que la sesion caducara sola, hasta 12 h
            -- despues. Deshabilitar es la unica palanca de revocacion que hay.
            --
            -- No se revoca la fila, se deja de proyectar: una deshabilitacion
            -- temporal no puede expulsar a alguien de forma permanente.
            AND NOT EXISTS (
              SELECT 1 FROM vt_identity vi
                JOIN person pe ON pe.id = vi.person_id
               WHERE vi.id = vt_session.vt_identity_id
                 AND pe.deactivated_at IS NOT NULL
            )
          RETURNING *
       )
       SELECT ${PROYECCION}`,
      [hashHex(sid)],
    );
    const fila = filas[0];
    return fila ? this.aSesion(sid, fila) : null;
  }

  async fijarContexto(sid: string, contexto: ContextoActivo): Promise<VtSession | null> {
    const filas = await this.consultar<FilaSql>(
      `WITH fila AS (
         UPDATE vt_session
            SET active_membership_id = $2, organization_id = $3
          WHERE sid_hash = $1 AND revoked_at IS NULL AND absolute_expires_at > now()
          RETURNING *
       )
       SELECT ${PROYECCION}`,
      [hashHex(sid), contexto.membershipId, contexto.organizationId],
    );
    const fila = filas[0];
    return fila ? this.aSesion(sid, fila) : null;
  }

  async revocar(sid: string, motivo: MotivoRevocacion): Promise<void> {
    await this.consultar(
      `UPDATE vt_session SET revoked_at = now(), revoked_reason = $2
        WHERE sid_hash = $1 AND revoked_at IS NULL`,
      [hashHex(sid), motivo],
    );
  }

  async rotar(sid: string, ttl: TtlSesion): Promise<VtSession | null> {
    const actual = await this.obtener(sid);
    if (!actual) return null;
    const nueva = await this.crear(
      {
        identityId: actual.identityId,
        displayName: actual.displayName,
        connection: actual.connection,
        membershipId: actual.membershipId,
        organizationId: actual.organizationId,
        organizationName: actual.organizationName,
        role: actual.role,
      },
      ttl,
    );
    await this.revocar(sid, "rotacion");
    return nueva;
  }

  private aSesion(sid: string, fila: FilaSql): VtSession {
    return {
      sid,
      identityId: fila.vt_identity_id,
      membershipId: fila.active_membership_id,
      organizationId: fila.organization_id,
      displayName: fila.full_name ?? "Usuario",
      organizationName: fila.organization_name,
      role: fila.role,
      connection: fila.connection,
      createdAt: new Date(fila.created_at),
      lastSeenAt: new Date(fila.last_seen_at),
      idleExpiresAt: new Date(fila.idle_expires_at),
      absoluteExpiresAt: new Date(fila.absolute_expires_at),
    };
  }
}

/**
 * Almacén en uso. Con DATABASE_URL la sesión vive en `vt_session` y sobrevive a un
 * reinicio y a un despliegue serverless; sin ella, en memoria, suficiente para
 * levantar el frontend sin base pero se pierde al reiniciar.
 *
 * La elección es **perezosa** a propósito. Resolverla al evaluar el módulo la ataba
 * al orden de los imports: si algo cargaba este archivo antes de que se leyera el
 * `.env`, elegía memoria teniendo base, y lo hacía en silencio — la aplicación
 * funcionaba, las sesiones simplemente no se guardaban en ninguna parte.
 */
let almacen: SessionStore | null = null;

function elegido(): SessionStore {
  if (!almacen) {
    almacen = hayBaseDeDatos() ? new PostgresSessionStore(consultar) : new InMemorySessionStore();
  }
  return almacen;
}

export const sessionStore: SessionStore = {
  crear: (entrada, ttl) => elegido().crear(entrada, ttl),
  obtener: (sid) => elegido().obtener(sid),
  fijarContexto: (sid, contexto) => elegido().fijarContexto(sid, contexto),
  revocar: (sid, motivo) => elegido().revocar(sid, motivo),
  rotar: (sid, ttl) => elegido().rotar(sid, ttl),
};

/** El de memoria expone `sembrar`/`vaciar`; el de Postgres no. */
export function almacenEnMemoria(): InMemorySessionStore | null {
  const actual = elegido();
  return actual instanceof InMemorySessionStore ? actual : null;
}

/** Sólo para pruebas: olvida la elección para poder cambiar el entorno. */
export function reiniciarAlmacen(): void {
  almacen = null;
}
