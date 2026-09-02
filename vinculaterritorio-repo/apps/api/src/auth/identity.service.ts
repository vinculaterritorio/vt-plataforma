/**
 * Resolución de identidad canónica tras un login — ADR-045.
 *
 * Las cuatro reglas del ADR, en el orden en que se aplican:
 *
 *  1. (provider, subject) conocido → esa identidad canónica. Nada más que decidir.
 *  2. Desconocido y correo VERIFICADO por el proveedor que coincide exacto con otro
 *     mecanismo de correo también verificado → se vincula a la misma vt_identity.
 *  3. Cualquier duda —correo sin verificar, o coincidencia con más de una identidad—
 *     no vincula: deja una solicitud para que la resuelva una persona (HITL-3).
 *  4. Nunca se crean duplicados silenciosos.
 *
 * Aprovisionar en el primer login es aparte y va apagado por defecto: en un SaaS B2B
 * quien concede el acceso es una membresía, no el hecho de tener cuenta de Google.
 */

export type MotivoLink = "correo_no_verificado" | "correo_en_conflicto" | "sin_membresia";

export interface IdentidadAutenticada {
  provider: string;
  subject: string;
  connection: string | null;
  email: string | null;
  emailVerified: boolean;
  displayName: string;
}

export interface FilaAuthIdentity {
  id: string;
  vtIdentityId: string;
  provider: string;
  subject: string;
  email: string | null;
  emailVerified: boolean;
}

/** Puerto de persistencia. La implementación SQL vive donde exista el pool. */
export interface IdentityRepository {
  buscarPorSubject(provider: string, subject: string): Promise<FilaAuthIdentity | null>;
  /** Mecanismos con ESE correo y `email_verified = true`. El índice parcial del 0004. */
  buscarPorCorreoVerificado(email: string): Promise<FilaAuthIdentity[]>;
  crearIdentidadCanonica(nombre: string): Promise<{ vtIdentityId: string }>;
  vincularMecanismo(vtIdentityId: string, datos: IdentidadAutenticada): Promise<FilaAuthIdentity>;
  registrarUltimoAcceso(authIdentityId: string): Promise<void>;
  crearSolicitudDeVinculacion(
    datos: IdentidadAutenticada,
    motivo: MotivoLink,
    candidata: string | null,
  ): Promise<void>;
}

export type ResultadoResolucion =
  | { tipo: "resuelta"; vtIdentityId: string; vinculada: boolean }
  | { tipo: "requiere_revision"; motivo: MotivoLink }
  | { tipo: "sin_identidad" };

export interface OpcionesResolucion {
  permitirAprovisionamiento: boolean;
}

function normalizarCorreo(email: string | null): string | null {
  const limpio = email?.trim().toLowerCase();
  return limpio ? limpio : null;
}

export async function resolverIdentidad(
  repositorio: IdentityRepository,
  autenticada: IdentidadAutenticada,
  opciones: OpcionesResolucion,
): Promise<ResultadoResolucion> {
  // 1. Mecanismo ya conocido.
  const conocido = await repositorio.buscarPorSubject(autenticada.provider, autenticada.subject);
  if (conocido) {
    await repositorio.registrarUltimoAcceso(conocido.id);
    return { tipo: "resuelta", vtIdentityId: conocido.vtIdentityId, vinculada: false };
  }

  const correo = normalizarCorreo(autenticada.email);

  // 2/3. Vinculación por correo. Sin verificar, no se intenta siquiera: el proveedor
  // no está afirmando que la persona controle esa dirección.
  if (correo && autenticada.emailVerified) {
    const candidatas = await repositorio.buscarPorCorreoVerificado(correo);
    const identidades = [...new Set(candidatas.map((c) => c.vtIdentityId))];
    const unica = identidades[0];

    if (identidades.length === 1 && unica) {
      const vinculada = await repositorio.vincularMecanismo(unica, autenticada);
      await repositorio.registrarUltimoAcceso(vinculada.id);
      return { tipo: "resuelta", vtIdentityId: unica, vinculada: true };
    }

    if (identidades.length > 1) {
      // Vincular de más es un fallo de seguridad; vincular de menos, una molestia.
      await repositorio.crearSolicitudDeVinculacion(autenticada, "correo_en_conflicto", null);
      return { tipo: "requiere_revision", motivo: "correo_en_conflicto" };
    }
  } else if (correo && !autenticada.emailVerified) {
    const candidatas = await repositorio.buscarPorCorreoVerificado(correo);
    const candidata = candidatas[0];
    if (candidata) {
      await repositorio.crearSolicitudDeVinculacion(
        autenticada,
        "correo_no_verificado",
        candidata.vtIdentityId,
      );
      return { tipo: "requiere_revision", motivo: "correo_no_verificado" };
    }
  }

  // 4. Persona nueva para la plataforma.
  if (!opciones.permitirAprovisionamiento) {
    await repositorio.crearSolicitudDeVinculacion(autenticada, "sin_membresia", null);
    return { tipo: "sin_identidad" };
  }

  const { vtIdentityId } = await repositorio.crearIdentidadCanonica(autenticada.displayName);
  const nueva = await repositorio.vincularMecanismo(vtIdentityId, autenticada);
  await repositorio.registrarUltimoAcceso(nueva.id);
  return { tipo: "resuelta", vtIdentityId, vinculada: false };
}

/**
 * Repositorio en memoria: es lo que sostiene el flujo mientras vt-api no tenga pool
 * de PostgreSQL (P-25 residual). Misma semántica que el DDL 0004, incluida la
 * unicidad de (provider, subject).
 */
export class InMemoryIdentityRepository implements IdentityRepository {
  private readonly mecanismos: FilaAuthIdentity[] = [];
  private readonly personas = new Map<string, string>();
  readonly solicitudes: { datos: IdentidadAutenticada; motivo: MotivoLink; candidata: string | null }[] = [];
  private secuencia = 0;

  async buscarPorSubject(provider: string, subject: string): Promise<FilaAuthIdentity | null> {
    return this.mecanismos.find((m) => m.provider === provider && m.subject === subject) ?? null;
  }

  async buscarPorCorreoVerificado(email: string): Promise<FilaAuthIdentity[]> {
    return this.mecanismos.filter((m) => m.emailVerified && m.email?.toLowerCase() === email);
  }

  async crearIdentidadCanonica(nombre: string): Promise<{ vtIdentityId: string }> {
    const vtIdentityId = `vt-identity-${++this.secuencia}`;
    this.personas.set(vtIdentityId, nombre);
    return { vtIdentityId };
  }

  async vincularMecanismo(vtIdentityId: string, datos: IdentidadAutenticada): Promise<FilaAuthIdentity> {
    if (await this.buscarPorSubject(datos.provider, datos.subject)) {
      throw new Error("authentication_identity_provider_subject_key");
    }
    const fila: FilaAuthIdentity = {
      id: `auth-identity-${++this.secuencia}`,
      vtIdentityId,
      provider: datos.provider,
      subject: datos.subject,
      email: datos.email,
      emailVerified: datos.emailVerified,
    };
    this.mecanismos.push(fila);
    return fila;
  }

  async registrarUltimoAcceso(_authIdentityId: string): Promise<void> {
    /* last_authenticated_at; sin efecto observable en memoria */
  }

  async crearSolicitudDeVinculacion(
    datos: IdentidadAutenticada,
    motivo: MotivoLink,
    candidata: string | null,
  ): Promise<void> {
    const yaPendiente = this.solicitudes.some(
      (s) => s.datos.provider === datos.provider && s.datos.subject === datos.subject,
    );
    if (!yaPendiente) this.solicitudes.push({ datos, motivo, candidata });
  }

  nombreDe(vtIdentityId: string): string {
    return this.personas.get(vtIdentityId) ?? "Usuario";
  }

  vaciar(): void {
    this.mecanismos.length = 0;
    this.solicitudes.length = 0;
    this.personas.clear();
  }
}

export const identityRepository = new InMemoryIdentityRepository();
