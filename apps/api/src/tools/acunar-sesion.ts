/**
 * Acuñar una sesión de verificación — herramienta de línea de comandos.
 *
 * Existe para poder ABRIR las pantallas en un navegador contra PostgreSQL real
 * sin encender `AUTH_DEV_LOGIN`, que es una escalada anónima: con esa variable
 * en `true` cualquiera entra sin credencial, y en esta aplicación eso encadenaba
 * hasta reclamar la administración de plataforma (el reclamo se retiró en #346;
 * la entrada sin credencial sigue siendo una escalada por sí sola).
 *
 * La diferencia entre esto y aquello es dónde vive la puerta. `AUTH_DEV_LOGIN`
 * abre una ruta HTTP en el proceso que atiende Internet. Esto no añade
 * superficie: es un binario que hay que ejecutar con acceso a la máquina y a la
 * base, y quien ya tiene las dos cosas no necesita una sesión para nada.
 *
 * Tres cosas que sí hace, y que un `INSERT` a mano no haría:
 *
 *  - escribe por `SessionService.registerFixture`, así que la fila cae en
 *    `vt_session` con el sid hasheado igual que en el login real. Un INSERT a
 *    mano duplicaría el hash y ese duplicado ya rompió ocho suites una vez;
 *  - resuelve la membresía ACTIVA de esa persona en esa organización. Sin ella
 *    la sesión autentica pero no autoriza, y todas las pantallas salen vacías:
 *    parecería defecto de las pantallas y sería del fixture;
 *  - se niega a acuñar lo que la aplicación negaría. Una membresía revocada no
 *    da contexto por esta puerta tampoco.
 *
 * Uso:
 *     pnpm exec tsx src/tools/acunar-sesion.ts <identityId> [organizationId]
 *
 * Imprime el sid por stdout y nada más, para poder capturarlo. Lo demás va por
 * stderr.
 */
import { randomBytes } from "node:crypto";
import { SessionService, getPool, withIdentityContext, withTx } from "@vt/auth";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface OpcionesAcunar {
  /** uuid de `vt_identity`, no de `person`. */
  identityId: string;
  /** Sin organización la sesión queda autenticada y sin contexto (WF-02). */
  organizationId?: string | undefined;
  /**
   * Con qué rol, cuando la persona tiene VARIAS membresías en la misma
   * organización. Sin esto la elección la decidía el orden de la consulta, y no
   * había orden: ver la nota de `MEMBRESIA_ACTIVA`.
   *
   * Si se pide un rol que esa persona no tiene ahí, NO se acuña con otro: se
   * falla con el nombre puesto. Caer de vuelta al primero disponible es lo que
   * convirtió esto en una moneda al aire.
   */
  role?: string | undefined;
  ttlSeconds?: number;
}

export interface SesionAcunada {
  sid: string;
  identityId: string;
  displayName: string;
  organizationId: string | null;
  membershipId: string | null;
  role: string | null;
}

/**
 * La misma condición que usa la aplicación para decir que una membresía vale:
 * `status = 'active'` y vigencia no vencida. Escrita aquí una vez y no repetida.
 */
const MEMBRESIA_ACTIVA = `
     SELECT m.id, m.role
       FROM membership m
      WHERE m.vt_identity_id = $1
        AND m.organization_id = $2
        AND m.status = 'active'
        AND (m.valid_until IS NULL OR m.valid_until > now())
        AND ($3::text IS NULL OR m.role = $3)
      ORDER BY m.valid_from, m.id
      LIMIT 1`;

/*
 * `ORDER BY m.valid_from, m.id`, Y EL SEGUNDO CAMPO NO SOBRA.
 *
 * Corregido el 09-09-2026. Con `ORDER BY m.valid_from` a secas esto era una
 * MONEDA AL AIRE, y se vio ejecutando: María Fuentes tiene dos membresías en la
 * Universidad Adventista -gestora institucional y representante empresarial- y
 * el seed les pone el MISMO `valid_from`, igual hasta el microsegundo. Sin
 * desempate PostgreSQL puede devolver cualquiera de las dos, y devolvía
 * cualquiera de las dos: dos ejecuciones del mismo comando, con los mismos
 * argumentos, imprimieron roles distintos.
 *
 * Lo que costaba: las trece specs de navegador que entran como «maria» recibían
 * un rol u otro según la corrida. `dialogo.spec.ts` -diez pruebas- necesita una
 * gestora para que exista el botón que abre el modal, y cuando salía cruz las
 * diez fallaban a la vez con «no salió el botón». Se leía como una regresión de
 * la interfaz y era el fixture. El arnés de `e2e/sesion.ts` incluso DECLARA en
 * su comentario «María Fuentes, gestor_institucional en la UnACh»: la
 * declaración y el comportamiento llevaban divergiendo en silencio.
 *
 * El desempate por `id` lo hace determinista; el filtro por `role` deja que
 * quien llama DIGA lo que necesita en vez de confiar en un orden.
 */

export async function acunarSesion(opciones: OpcionesAcunar): Promise<SesionAcunada> {
  // Primero, y antes de tocar la base: en producción esta herramienta no
  // existe. Si la comprobación fuera después, en producción ya habría
  // consultado la identidad antes de negarse.
  if (process.env.NODE_ENV === "production") {
    throw new Error("acuñar sesiones no está disponible en producción.");
  }

  /*
   * Dos plazos y no uno, porque producción tiene dos: una hora de inactividad
   * —que se empuja con cada petición— y doce horas absolutas, que no. Son los
   * mismos números que pone `auth/auth.service.ts:211-212` en el login real.
   *
   * `ttlSeconds` sigue significando lo que significaba —cuánto dura la sesión
   * como máximo— y por eso alimenta el plazo ABSOLUTO. Lo que se añade es el de
   * inactividad, que antes no existía: `registerFixture` metía el mismo valor
   * en las dos columnas y toda prueba de navegador entraba con una sesión cuya
   * forma producción no produce.
   */
  const { identityId, organizationId, ttlSeconds = 12 * 60 * 60 } = opciones;
  const inactividadSegundos = Math.min(60 * 60, ttlSeconds);

  if (!UUID_RE.test(identityId)) {
    throw new Error(`identityId no es un uuid: ${identityId}`);
  }
  if (organizationId !== undefined && !UUID_RE.test(organizationId)) {
    throw new Error(`organizationId no es un uuid: ${organizationId}`);
  }

  const persona = await getPool().query<{ full_name: string }>(
    `SELECT p.full_name
       FROM vt_identity i
       JOIN person p ON p.id = i.person_id
      WHERE i.id = $1 AND p.deactivated_at IS NULL`,
    [identityId],
  );
  if (persona.rowCount === 0) {
    throw new Error(`no hay identidad vigente ${identityId}`);
  }
  const displayName = persona.rows[0]!.full_name;

  let membershipId: string | null = null;
  let role: string | null = null;
  if (organizationId) {
    // #263 (0075, ADR-077): `membership` no se lee sin autoridad. La de aquí
    // es la de la persona por la que se acuña la sesión, que es exactamente
    // lo que esta herramienta hace (y que en producción no existe).
    const filas = (await withTx((tx) =>
      withIdentityContext(tx, identityId, (t) =>
        t.query(MEMBRESIA_ACTIVA, [identityId, organizationId, opciones.role ?? null]),
      ),
    )) as { id: string; role: string }[];
    const membresia = { rowCount: filas.length, rows: filas };
    if (membresia.rowCount === 0) {
      throw new Error(
        `no hay membresía activa de ${displayName} en la organización ${organizationId}` +
          (opciones.role ? ` con el rol ${opciones.role}` : ""),
      );
    }
    membershipId = membresia.rows[0]!.id;
    role = membresia.rows[0]!.role;
  }

  // Mismo formato que emite el almacén al rotar: 64 hex.
  const sid = randomBytes(32).toString("hex");
  await new SessionService().registerFixture(
    sid,
    {
      identityId,
      organizationId: organizationId ?? undefined,
      membershipId: membershipId ?? undefined,
    },
    inactividadSegundos,
    ttlSeconds,
  );

  return { sid, identityId, displayName, organizationId: organizationId ?? null, membershipId, role };
}
