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
import { consultar, enTransaccion, hayBaseDeDatos } from "../db/pool";

/** Ejecuta SQL y devuelve filas. Se inyecta para poder probar sin base. */
export type EjecutarSql = <T = any>(sql: string, params?: unknown[]) => Promise<T[]>;

/**
 * Ejecuta `fn` en UNA transacción y le entrega un `EjecutarSql` atado a ella.
 * Hace falta para escribir `membership` desde #254 (0073): su RLS exige
 * `vt.organization_id`, y `set_config(..., true)` sólo vive dentro de una
 * transacción —suelto sobre el pool, la siguiente consulta puede salir por otra
 * conexión—.
 */
export type EnTransaccionSql = <R>(fn: (consultar: EjecutarSql) => Promise<R>) => Promise<R>;

export interface VtSession {
  sid: string;
  identityId: string;
  membershipId: string | null;
  organizationId: string | null;
  organizationName: string | null;
  /**
   * `organization.kind` de la organización del contexto: universidad, empresa,
   * estado u operador (#333). Sale del MISMO JOIN que el nombre, en cada
   * petición: no se copia en `vt_session` ni lo manda el cliente (ADR-026).
   * `null` sin contexto, y también si la membresía dejó de estar viva.
   */
  organizationKind: string | null;
  displayName: string;
  role: string | null;
  connection: string | null;
  createdAt: Date;
  lastSeenAt: Date;
  idleExpiresAt: Date;
  absoluteExpiresAt: Date;
  /**
   * B-04 — la última organización que esta identidad activó, para que al reabrir
   * la aplicación no haya que volver a elegir contexto.
   *
   * NO sale de la sesión: sale de `membership.last_organization_id`, columna que
   * crea la migración 0048. Por eso sobrevive a la rotación del sid —que ocurre
   * en cada cambio de contexto— y al cierre del navegador. Es `null` mientras la
   * identidad no haya activado ningún contexto nunca.
   */
  lastOrganizationId: string | null;
  /**
   * #337 — la última membresía que esta identidad activó. Permite distinguir entre
   * múltiples membresías dentro de la misma organización (María en UnACh).
   */
  lastMembershipId?: string | null;
}

export interface NuevaSesion {
  identityId: string;
  displayName: string;
  organizationName?: string | null;
  /** Sólo lo usa el almacén en memoria; con base sale del JOIN con organization. */
  organizationKind?: string | null;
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
  /** Igual que el nombre: sólo para el almacén en memoria. */
  organizationKind?: string | null;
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

/*
 * `lastOrganizationId` NO va en la fila, y por eso se excluye del `Omit`: en la
 * base vive en `membership`, colgada de la IDENTIDAD, no de la sesión. Guardarla
 * aquí dentro haría que se perdiera al rotar el sid —que es lo que ocurre en
 * cada cambio de contexto— y este almacén dejaría de parecerse al de verdad
 * justo en la propiedad que B-04 necesita.
 */
interface FilaMemoria extends Omit<VtSession, "sid" | "lastOrganizationId" | "lastMembershipId"> {
  sidHash: string;
  revokedAt: Date | null;
}

export class InMemorySessionStore implements SessionStore {
  private readonly filas = new Map<string, FilaMemoria>();
  /** B-04, por identidad: sobrevive a la rotación del sid, igual que en la base. */
  private readonly ultimaOrganizacion = new Map<string, string>();
  /** #337, por identidad: recuerda la membresía exacta que se activó. */
  private readonly ultimaMembresia = new Map<string, string>();

  private conUltima(fila: FilaMemoria, sid: string): VtSession {
    return {
      ...fila,
      sid,
      lastOrganizationId: this.ultimaOrganizacion.get(fila.identityId) ?? null,
      lastMembershipId: this.ultimaMembresia.get(fila.identityId) ?? null,
    };
  }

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
      organizationKind: entrada.organizationKind ?? null,
      role: entrada.role ?? null,
      createdAt: ahora,
      lastSeenAt: ahora,
      idleExpiresAt: enSegundos(ahora, ttl.idleSeconds),
      absoluteExpiresAt: enSegundos(ahora, ttl.absoluteSeconds),
      revokedAt: null,
    };
    this.filas.set(fila.sidHash, fila);
    return this.conUltima(fila, sid);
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
    return this.conUltima(fila, sid);
  }

  async fijarContexto(sid: string, contexto: ContextoActivo): Promise<VtSession | null> {
    const fila = this.filas.get(hashHex(sid));
    if (!fila || fila.revokedAt) return null;
    fila.membershipId = contexto.membershipId;
    fila.organizationId = contexto.organizationId;
    fila.organizationName = contexto.organizationName ?? fila.organizationName;
    // El tipo NO se hereda del contexto anterior: es de ESTA organización o no
    // se sabe. Arrastrar el de la anterior daría a una universidad el tipo de
    // la empresa de la que se viene.
    fila.organizationKind = contexto.organizationKind ?? null;
    fila.role = contexto.role;
    // B-04: se recuerda por IDENTIDAD, igual que el UPDATE sobre membership.
    this.ultimaOrganizacion.set(fila.identityId, contexto.organizationId);
    // #337: última membresía recordada por IDENTIDAD.
    this.ultimaMembresia.set(fila.identityId, contexto.membershipId);
    return this.conUltima(fila, sid);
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
        organizationKind: anterior.organizationKind,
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
      organizationKind: entrada.organizationKind ?? null,
      role: entrada.role ?? null,
      createdAt: ahora,
      lastSeenAt: ahora,
      idleExpiresAt: enSegundos(ahora, ttl.idleSeconds),
      absoluteExpiresAt: enSegundos(ahora, ttl.absoluteSeconds),
      revokedAt: null,
    };
    this.filas.set(fila.sidHash, fila);
    return this.conUltima(fila, sid);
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
  organization_kind: string | null;
  role: string | null;
  created_at: string;
  last_seen_at: string;
  idle_expires_at: string;
  absolute_expires_at: string;
  last_organization_id: string | null;
  last_membership_id: string | null;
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
  CASE WHEN ${SIN_MEMBRESIA_VIVA} THEN NULL ELSE o.legal_name END AS organization_name,
  -- #333: el tipo de la organización del contexto, con la misma regla que el
  -- nombre. De aquí lo toma el guard para \`need.create\`: una organización que
  -- no es empresa no registra necesidades, tenga el rol que tenga la membresía.
  CASE WHEN ${SIN_MEMBRESIA_VIVA} THEN NULL ELSE o.kind END AS organization_kind,
  /*
   * B-04. Se busca por IDENTIDAD y no por la membresía de esta sesión, porque la
   * pregunta que responde es «¿dónde estaba trabajando esta persona?», y la
   * respuesta puede estar en otra de sus membresías.
   *
   * \`NULLS LAST\` importa: una membresía con \`last_organization_id\` puesto pero
   * \`last_used_at\` nulo no puede ganarle a una con fecha. Sólo entran las que
   * tienen organización recordada; el resto no son candidatas.
   */
  (SELECT mm.last_organization_id
     FROM membership mm
    WHERE mm.vt_identity_id = s.vt_identity_id
      AND mm.last_organization_id IS NOT NULL
    ORDER BY mm.last_used_at DESC NULLS LAST
    LIMIT 1) AS last_organization_id,
  /*
   * #337. B-04 extendido: última MEMBRESÍA recordada por IDENTIDAD.
   * Permite que una persona con dos membresías en la misma organización (María
   * en UnACh) reabra exactamente la membresía que estaba usando.
   */
  (SELECT mm.id
     FROM membership mm
    WHERE mm.vt_identity_id = s.vt_identity_id
      AND mm.last_organization_id IS NOT NULL
      AND mm.last_used_at IS NOT NULL
    ORDER BY mm.last_used_at DESC NULLS LAST
    LIMIT 1) AS last_membership_id
  FROM fila s
  JOIN vt_identity i ON i.id = s.vt_identity_id
  JOIN person      p ON p.id = i.person_id
  LEFT JOIN active_membership m ON m.id = s.active_membership_id
  LEFT JOIN organization      o ON o.id = s.organization_id`;

/*
 * #263 (0075, ADR-077): `membership` ya no se lee sin autoridad. La proyección
 * necesita dos lecturas de membresías —el rol de la activa y la última
 * organización recordada, que puede estar en OTRA de las membresías de la
 * persona— y sin inquilino la única autoridad que las cubre es «las propias»:
 * `vt.identity_id`.
 *
 * La identidad se toma de la PROPIA fila de sesión, por el hash del sid que ya
 * calculó el servidor: ni la da el cliente ni la da el código que llama. Si el
 * sid no existe, el GUC queda vacío y la sentencia siguiente no devuelve nada,
 * que es lo que ya pasaba.
 *
 * Va en una transacción porque `set_config(..., true)` muere con ella
 * (LEARN-007). No cambia el orden de bloqueos: este SELECT no bloquea nada y la
 * sentencia que sigue es la misma de antes, con el mismo único bloqueo de fila
 * sobre `vt_session`. Lo usan `crear` y `fijarContexto`, que ya abrían
 * transacción o son raros; `obtener` va en línea (ver abajo).
 */
/*
 * La misma autoridad, pero para `obtener`, que corre en CADA petición.
 *
 * Con `FIJAR_IDENTIDAD_DE_LA_SESION` dentro de una transacción la resolución
 * de sesión pasaba de UNA ida y vuelta a CUATRO (BEGIN · set_config · sentencia
 * · COMMIT), cada una ocupando una conexión del pool y la última alargando el
 * bloqueo de la fila de `vt_session`. Medido en #263: T-STRESS-L1 (50
 * peticiones en paralelo) subió un 50 %.
 *
 * Aquí las dos sentencias viajan en UN mensaje del protocolo simple. PostgreSQL
 * ejecuta las sentencias de un mismo mensaje como una transacción implícita:
 * el `set_config(..., true)` de la primera vale para la segunda y muere al
 * terminar el mensaje; si algo falla, la transacción implícita se deshace y la
 * conexión vuelve limpia al pool (medido: tras un error, el GUC sale vacío y la
 * siguiente consulta de la conexión no ve membresías). El orden está
 * garantizado porque son dos sentencias, no dos partes de una.
 *
 * El protocolo simple no admite parámetros, así que el hash va escrito en la
 * sentencia. Es seguro por construcción y además se comprueba: es el SHA-256
 * en hexadecimal que calcula `hashHex` en el servidor (64 caracteres
 * [0-9a-f]), nunca el valor de la cookie. Cualquier otra forma lanza antes de
 * tocar la base.
 */
const HASH_DE_SESION = /^[0-9a-f]{64}$/;

function identidadDeLaSesionEnLinea(hash: string): string {
  if (!HASH_DE_SESION.test(hash)) {
    throw new Error("hash de sesión con forma inesperada");
  }
  return `SELECT set_config('vt.identity_id',
           COALESCE((SELECT vt_identity_id::text FROM vt_session WHERE sid_hash = '${hash}'), ''),
           true)`;
}

const FIJAR_IDENTIDAD_DE_LA_SESION = `
  SELECT set_config('vt.identity_id',
           COALESCE((SELECT vt_identity_id::text FROM vt_session WHERE sid_hash = $1), ''),
           true) AS _ctx_set`;

export class PostgresSessionStore implements SessionStore {
  constructor(
    private readonly consultar: EjecutarSql,
    private readonly transaccion: EnTransaccionSql,
  ) {}

  async crear(entrada: NuevaSesion, ttl: TtlSesion): Promise<VtSession> {
    const sid = crearSid();
    // La identidad de una sesión que se CREA es la que el servidor ya
    // autenticó (login, rotación, desarrollo): la misma que va a la fila.
    const filas = await this.transaccion(async (consultar) => {
      await consultar("SELECT set_config('vt.identity_id', $1::text, true) AS _ctx_set", [
        entrada.identityId,
      ]);
      return consultar<FilaSql>(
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
    });
    const fila = filas[0];
    if (!fila) throw new Error("No se pudo abrir la sesión");
    return this.aSesion(sid, fila);
  }

  async obtener(sid: string): Promise<VtSession | null> {
    // La condición de vigencia va en el UPDATE, no en el código: una sesión caducada
    // no puede refrescarse ni por una carrera entre dos peticiones simultáneas.
    //
    // #263: UNA ida y vuelta, no una transacción de cuatro. Ver
    // `identidadDeLaSesionEnLinea`: el GUC de identidad y la sentencia van en
    // el mismo mensaje, que PostgreSQL ejecuta como una sola transacción
    // implícita.
    const hash = hashHex(sid);
    const filas = await this.consultar<FilaSql>(
      `${identidadDeLaSesionEnLinea(hash)};
       WITH fila AS (
         UPDATE vt_session
            SET last_seen_at = now(),
                idle_expires_at = LEAST(now() + (idle_expires_at - created_at), absolute_expires_at)
          WHERE sid_hash = '${hash}'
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
    );
    const fila = filas[0];
    return fila ? this.aSesion(sid, fila) : null;
  }

  /**
   * B-04 — dónde se recuerda el contexto, y por qué AQUÍ.
   *
   * `origin/main` puso esta escritura dentro de `SessionService.setContext`
   * (`packages/auth`). Copiarla ahí en esta rama habría sido código muerto: ese
   * método lleva escrito «HOY NO LO LLAMA NADIE», porque el controlador de
   * contexto usa `rotarYFijar` —rotar el sid y sólo entonces fijar—, ya que un
   * UPDATE en sitio no reemite la cookie y deja abierta la fijación de sesión
   * justo en el instante en que cambian los privilegios.
   *
   * `rotarYFijar` termina AQUÍ. Éste es el único camino por el que un contexto
   * se activa de verdad, así que es donde la memoria tiene que escribirse.
   *
   * Va en la MISMA sentencia, colgando de `fila`: si la sesión no se actualizó
   * —revocada, caducada, sid que no existe— la subconsulta `EXISTS` es falsa y
   * no se recuerda nada. Recordar un contexto que no llegó a activarse haría que
   * la próxima apertura mandara a la persona a una organización en la que no
   * entró.
   *
   * `membership` tiene RLS desde la 0073 (#254, ADR-076): se ESCRIBE sólo en
   * la organización de `vt.organization_id` (y desde la 0075, #263, se lee con
   * una autoridad explícita: inquilino o identidad de la sesión).
   * Sin fijarlo, este UPDATE afectaría a cero filas SIN ERROR y la memoria de
   * contexto quedaría muerta sin que nada se quejara —lo que este párrafo ya
   * avisaba antes de que hubiera RLS—. Por eso va en una transacción con el
   * inquilino del contexto que se ACTIVA: la organización de la membresía que
   * el controlador ya validó contra la identidad de la sesión, nunca un dato
   * del cliente (ADR-026). La FK `vt_session_membresia_de_su_org` (0011)
   * garantiza además que membresía y organización son del mismo par.
   *
   * No cambia el orden de bloqueos: sigue siendo UNA sentencia que toma la
   * fila de `vt_session` y la de `membership`; sólo se antepone un `set_config`,
   * que no bloquea nada.
   */
  async fijarContexto(sid: string, contexto: ContextoActivo): Promise<VtSession | null> {
    const filas = await this.transaccion(async (consultar) => {
      await consultar("SELECT set_config('vt.organization_id', $1, true)", [
        contexto.organizationId,
      ]);
      // #263: la proyección lee también las OTRAS membresías de la persona
      // (última organización). Sin esto saldría sólo la del contexto nuevo;
      // hoy se corrige a mano más abajo, pero no hay por qué depender de eso.
      await consultar(FIJAR_IDENTIDAD_DE_LA_SESION, [hashHex(sid)]);
      return consultar<FilaSql>(
        `WITH fila AS (
           UPDATE vt_session
              SET active_membership_id = $2, organization_id = $3
            WHERE sid_hash = $1 AND revoked_at IS NULL AND absolute_expires_at > now()
            RETURNING *
         ), recordada AS (
           UPDATE membership
              SET last_organization_id = $3, last_used_at = now()
            WHERE id = $2 AND EXISTS (SELECT 1 FROM fila)
            RETURNING id
         )
         SELECT ${PROYECCION}`,
        [hashHex(sid), contexto.membershipId, contexto.organizationId],
      );
    });
    const fila = filas[0];
    if (!fila) return null;
    /*
     * `lastOrganizationId` se corrige a mano, y no es cosmético.
     *
     * Todas las subsentencias de una CTE ven el MISMO snapshot, así que la
     * subconsulta de la proyección no puede ver el UPDATE que `recordada` acaba
     * de hacer: devolvería la organización ANTERIOR. Una lectura posterior
     * —otro `GET /session`— sí la ve, porque es otra sentencia.
     *
     * Dejarlo así daría una respuesta que se contradice sola: activas un
     * contexto y la misma respuesta dice que el último usado es otro. Tras esta
     * sentencia la última organización usada es, por definición, la que se
     * acaba de activar.
     */
    return {
      ...this.aSesion(sid, fila),
      lastOrganizationId: contexto.organizationId,
      lastMembershipId: contexto.membershipId,
    };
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
        organizationKind: actual.organizationKind,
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
      organizationKind: fila.organization_kind ?? null,
      role: fila.role,
      connection: fila.connection,
      createdAt: new Date(fila.created_at),
      lastSeenAt: new Date(fila.last_seen_at),
      idleExpiresAt: new Date(fila.idle_expires_at),
      absoluteExpiresAt: new Date(fila.absolute_expires_at),
      lastOrganizationId: fila.last_organization_id ?? null,
      lastMembershipId: fila.last_membership_id ?? null,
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
    almacen = hayBaseDeDatos()
      ? new PostgresSessionStore(consultar, (fn) =>
          enTransaccion((tx) =>
            fn(<T = any>(sql: string, params?: unknown[]) => tx.query(sql, params) as Promise<T[]>),
          ),
        )
      : new InMemorySessionStore();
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
