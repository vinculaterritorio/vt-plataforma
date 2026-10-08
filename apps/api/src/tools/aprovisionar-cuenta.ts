/**
 * Aprovisionar la cuenta de una persona REAL — herramienta de operación (#295).
 *
 * ─────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * Medido el 01-10-2026: la cuenta del dueño tenía capacidad de plataforma y
 * cero membresías en la base local; `/contexts` salía vacío y no podía usar el
 * producto. Otra sesión lo «arregló» con tres `INSERT INTO membership` a mano y
 * no quedó ni un evento en `audit_event`: otorgamientos sin rastro. Y cada
 * reconstrucción de la base repetía el problema.
 *
 * Esto hace lo mismo que haría el producto, por las mismas funciones y con los
 * mismos eventos, y nada más:
 *
 *   · membresía a quien YA entró  → `asignarMembresia` + `MembershipCreated` /
 *     `MembershipReactivated`, igual que `POST /admin/persons/:id/actions/
 *     assign-organization` (platform-admin.controller.ts);
 *   · membresía a quien NO entró  → `invitar` + `MembershipInvited`, igual que
 *     `POST /admin/memberships/invitations` (admin-memberships.controller.ts);
 *     se materializa sola en su primer ingreso con correo verificado (0060);
 *   · capacidad de plataforma     → fila en `platform_admin_pendiente` (0052),
 *     que el ingreso consume con correo verificado. Es el ÚNICO mecanismo del
 *     producto, también para la primera persona: el reclamo que valía con la
 *     tabla vacía se retiró en #346.
 *
 * ──────────────────────────────────────────────────────── NADA FIJO EN EL CÓDIGO
 *
 * Ni un correo, ni un identificador de organización, ni un rol por defecto.
 * Todo llega por argumento o por un fichero JSON que no se versiona. El
 * catálogo de roles se lee de `@vt/contracts` (`ROLE_LABELS`), no se copia.
 *
 * ──────────────────────────────────────────────────────────────── EL ACTOR
 *
 * `audit_event.actor_identity` y `membership_pendiente.invitada_por` apuntan a
 * `vt_identity`: no existe una identidad «de sistema» y aquí no se inventa una.
 * Quien otorga se DECLARA con `--actor <correo>` y tiene que ser una identidad
 * que ya entró, con correo verificado, que administre la plataforma y esté
 * habilitada: la misma autoridad que exige `@RequirePolicy("platform.admin")`
 * en la ruta que esto imita. Si el actor no cumple, las membresías quedan
 * POSPUESTAS y no se escribe ninguna.
 *
 * La línea de comandos no autentica a nadie: el actor es una declaración de
 * quien ejecuta con acceso a la máquina y a la base. Por eso los eventos llevan
 * `origin: "ops.aprovisionar-cuenta"`, para que la bitácora distinga un acto de
 * operación de uno hecho con sesión.
 *
 * La capacidad de plataforma lleva actor desde la migración 0076 (H-295-01):
 * el pendiente guarda quién lo registró (`registrada_por`), el ingreso lo copia
 * a `platform_admin.granted_by` al consumirlo y deja `PlatformAdminGranted` en
 * `auth_event` (no en `audit_event`, que exige una organización que la
 * plataforma no tiene). Aquí se escribe `registrada_por` con el MISMO actor
 * válido que otorga las membresías. Sin actor válido el pendiente se registra
 * igual, con `registrada_por` NULL, y la salida lo dice en voz alta: es el caso
 * del primer administrador de una base nueva, que no tiene a nadie antes.
 *
 * ──────────────────────────────────────────────────────────────── LA BASE
 *
 * Todo va por el pool de la aplicación (`vt_app` → `vt_app_runtime`,
 * NOBYPASSRLS) y bajo `withTenantContext` / `withIdentityContext`. La única
 * excepción es el `INSERT` en `platform_admin_pendiente`: el runtime sólo tiene
 * `SELECT` y `UPDATE` de consumo sobre ella (0052: «lo escribe operación con el
 * rol migrador»), así que esa sentencia —una— va por `DATABASE_MIGRATION_URL`.
 * La tabla no tiene RLS: no se salta ninguna política.
 *
 * ──────────────────────────────────────────────────────────── PRIVACIDAD
 *
 * El correo nunca sale entero por la salida ni entra en `audit_event.detail`
 * (data/privacidad.md §2): se enmascara al imprimir, y el detalle lleva ids,
 * el rol y el código de origen. Tampoco se imprime el nombre de la persona.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { ROLE_LABELS, rolCorrespondeAlTipo, type RequestContext } from "@vt/contracts";
import { getPool, withIdentityContext, withTenantContext, withTx, type Tx } from "@vt/auth";
import {
  asignarMembresia,
  isPlatformAdmin,
  organizationExists,
} from "../db/platform-admin.repository";
import { findByIdentityOrgRole, setMembershipStatus } from "../db/admin-membership.repository";
import { invitar, listarPendientes } from "../db/membresia-pendiente.repository";
import { isUuid } from "../db/membership.repository";
import { tipoDeLaOrganizacion } from "../common/rol-y-tipo";
import { registrarEvento } from "../modules/audit/audit.service";

/** Cómo se reconoce en la bitácora un acto hecho con esta herramienta. */
export const ORIGEN = "ops.aprovisionar-cuenta";

/** Lo que se dice cuando el pendiente de plataforma se registra sin actor válido. */
export const AVISO_SIN_ACTOR =
  "SIN ACTOR válido: queda sin registro de quién la otorga (sólo debería pasar con el primer administrador)";

/** Lo que `--verificar` dice de una capacidad sin rastro de quién ni de cómo. */
export const SIN_REGISTRO_DE_OTORGAMIENTO = "sin registro (anterior a 0076)";

/** Los eventos que cuentan como «esta membresía tiene alta con rastro». */
/*
 * Qué cuenta como RASTRO de que alguien otorgó la membresía. Incluye
 * `MembershipReactivated`: una reactivación es un otorgamiento explícito, con
 * actor, y es justo lo que deja `--regularizar`. Sin ella, una membresía recién
 * regularizada seguía saliendo «SIN RASTRO» en `--verificar` (medido el
 * 01-10-2026 sobre la base local: tres regularizadas y las tres señaladas).
 */
const EVENTOS_DE_ALTA = [
  "MembershipCreated",
  "MembershipGrantedByInvitation",
  "MembershipSubstituted",
  "MembershipReactivated",
];

/** El catálogo, leído de donde vive (`packages/contracts/src/roles.ts`). */
const rolesDelCatalogo = (): string[] => Object.keys(ROLE_LABELS);

/** Un fallo de entrada o de precondición: su mensaje es apto para la salida. */
export class ErrorDeAprovisionamiento extends Error {}

const rechaza = (mensaje: string): never => {
  throw new ErrorDeAprovisionamiento(mensaje);
};

export interface PeticionDeMembresia {
  organizationId: string;
  role: string;
}

export interface PeticionDeCuenta {
  correo: string;
  plataforma: boolean;
  membresias: PeticionDeMembresia[];
}

export interface Peticion {
  cuentas: PeticionDeCuenta[];
  /** Correo de quien otorga. Sin él no se toca ninguna membresía. */
  actor?: string | undefined;
  /** Sin esto es un ENSAYO: dice qué haría y no escribe. */
  aplicar: boolean;
  /** Sólo lee y lista; excluye todo lo demás. */
  verificar: boolean;
  /** Revoca y vuelve a otorgar, con rastro, las pedidas que existen sin evento de alta. */
  regularizar: boolean;
}

export type Resultado =
  | "creada"
  | "reactivada"
  | "regularizada"
  | "ya_existia"
  | "ya_existia_sin_rastro"
  | "invitada"
  | "ya_invitada"
  | "pendiente_creada"
  | "ya_pendiente"
  | "ya_vigente"
  | "pospuesta";

export interface Accion {
  /** `plataforma` o `membresia`. */
  sobre: "plataforma" | "membresia";
  organizationId?: string;
  role?: string;
  resultado: Resultado;
  /** Verdadero si ESTA corrida escribió. En ensayo es siempre falso. */
  escrito: boolean;
  nota?: string;
}

export interface MembresiaVista {
  membershipId: string;
  organizationId: string;
  role: string;
  status: string;
  /** Tipos de evento de la bitácora que nombran esta membresía. */
  eventos: string[];
  sinRastroDeAlta: boolean;
}

export interface EstadoDeCuenta {
  correo: string;
  identidad: "verificada" | "sin_verificar" | "no_existe";
  vtIdentityId: string | null;
  deshabilitada: boolean;
  plataforma: "vigente" | "pendiente" | "consumida_no_vigente" | "no";
  /**
   * Quién otorgó la capacidad (0076), cuando hay capacidad u otorgamiento del
   * que hablar; `null` si no hay ninguno. `quien` es un `vt_identity.id`, nunca
   * un correo, y es `null` cuando no hay registro de quién.
   */
  plataformaOtorgadaPor: { quien: string | null; via: "pendiente" | "reclamo" | null } | null;
  membresias: MembresiaVista[];
  invitacionesVivas: { organizationId: string; role: string }[];
}

export interface InformeDeCuenta {
  correo: string;
  estado: EstadoDeCuenta;
  acciones: Accion[];
}

export interface Informe {
  modo: "ensayo" | "aplicar" | "verificar";
  /** `host:puerto/base`, sin usuario ni clave. Para confirmar contra qué se corre. */
  destino: string;
  /** El `correlation_id` que llevan los eventos de esta corrida. */
  corrida: string;
  cuentas: InformeDeCuenta[];
  /** Cuántas acciones escribieron algo. */
  escritas: number;
  /** Cuántas no se pudieron hacer todavía. */
  pospuestas: number;
}

// ───────────────────────────────────────────────────────────── utilidades puras

/**
 * `a***@dominio`. El dominio se deja: es lo que permite a quien opera saber de
 * qué cuenta se habla sin que la dirección quede escrita en un log.
 */
export function enmascararCorreo(correo: string): string {
  const limpio = correo.trim().toLowerCase();
  const arroba = limpio.lastIndexOf("@");
  if (arroba < 1) return "***";
  return `${limpio.slice(0, 1)}***${limpio.slice(arroba)}`;
}

const normalizar = (correo: string): string => correo.trim().toLowerCase();

/** La misma forma que exige el alta por invitación del producto. */
const FORMA_DE_CORREO = /^[^@\s]+@[^@\s]+$/;

/** `host:puerto/base` de una cadena de conexión; nunca usuario ni clave. */
export function destinoDe(url: string | undefined): string {
  try {
    const u = new URL(url ?? "");
    return `${u.hostname}:${u.port || "5432"}${u.pathname}`;
  } catch {
    return "desconocido";
  }
}

const USO = `uso: tsx src/tools/aprovisionar-cuenta.cli.ts
         --correo <correo> [--plataforma] [--membresia <organizationId>:<rol>]...
         [--actor <correo>] [--aplicar] [--regularizar]
       tsx src/tools/aprovisionar-cuenta.cli.ts --desde <ruta.json> [--aplicar] [--regularizar]
       tsx src/tools/aprovisionar-cuenta.cli.ts --correo <correo> --verificar

  Sin --aplicar es un ENSAYO: dice qué haría y no escribe.
  --actor      quien otorga las membresías: ya entró, correo verificado y
               administra la plataforma. Sin actor válido se posponen.
  --plataforma deja el otorgamiento pendiente; se aplica en el siguiente ingreso
               de esa persona con correo verificado. Queda registrado que lo
               otorga --actor; sin actor válido queda sin registro de quién.
  --regularizar  las membresías pedidas que existen SIN evento de alta se revocan
               y se vuelven a otorgar en una transacción, con sus dos eventos.
  --verificar  sólo lee: identidad, plataforma (y quién la otorgó, si quedó
               registrado), membresías y cuáles no tienen evento de alta en la
               bitácora.
  roles: ${rolesDelCatalogo().join(" | ")}`;

export const textoDeUso = (): string => USO;

/**
 * Lee los argumentos. No toca la base ni el disco: `--desde` sólo deja la ruta.
 * Devuelve la petición a medias y la ruta, para que `cargarPeticion` las una.
 */
export function leerArgumentos(argv: readonly string[]): { peticion: Peticion; desde?: string } {
  const cuenta: PeticionDeCuenta = { correo: "", plataforma: false, membresias: [] };
  const peticion: Peticion = { cuentas: [], aplicar: false, verificar: false, regularizar: false };
  let desde: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = String(argv.at(i) ?? "");
    const valor = (): string => {
      i += 1;
      const v = argv.at(i);
      if (v === undefined || v.startsWith("--")) rechaza(`${arg} necesita un valor.\n${USO}`);
      return String(v);
    };
    if (arg === "--correo") cuenta.correo = valor();
    else if (arg === "--plataforma") cuenta.plataforma = true;
    else if (arg === "--membresia") cuenta.membresias.push(leerMembresia(valor()));
    else if (arg === "--actor") peticion.actor = valor();
    else if (arg === "--desde") desde = valor();
    else if (arg === "--aplicar") peticion.aplicar = true;
    else if (arg === "--verificar") peticion.verificar = true;
    else if (arg === "--regularizar") peticion.regularizar = true;
    else rechaza(`No conozco el argumento «${arg}».\n${USO}`);
  }

  const hayCuentaSuelta = cuenta.correo !== "" || cuenta.plataforma || cuenta.membresias.length > 0;
  if (desde !== undefined && hayCuentaSuelta) {
    rechaza("--desde no se mezcla con --correo, --plataforma ni --membresia: o el fichero o los argumentos.");
  }
  if (hayCuentaSuelta) peticion.cuentas.push(cuenta);
  if (peticion.verificar && (peticion.aplicar || peticion.regularizar)) {
    rechaza("--verificar sólo lee: no se combina con --aplicar ni con --regularizar.");
  }
  return desde === undefined ? { peticion } : { peticion, desde };
}

/** `<organizationId>:<rol>`. El uuid no lleva dos puntos, así que el corte es el primero. */
function leerMembresia(texto: string): PeticionDeMembresia {
  const corte = texto.indexOf(":");
  if (corte < 1 || corte === texto.length - 1) {
    rechaza(`--membresia se escribe <organizationId>:<rol>, y llegó «${texto}».`);
  }
  return { organizationId: texto.slice(0, corte).trim(), role: texto.slice(corte + 1).trim() };
}

/**
 * Une el fichero de `--desde` a la petición. Forma del fichero:
 *
 *     { "actor": "<correo>",
 *       "cuentas": [ { "correo": "<correo>", "plataforma": true,
 *                      "membresias": [ { "organizationId": "<uuid>", "rol": "<rol>" } ] } ] }
 *
 * El fichero lleva correos: no se versiona.
 */
export function cargarPeticion(leido: { peticion: Peticion; desde?: string }): Peticion {
  const { peticion, desde } = leido;
  if (desde === undefined) return peticion;

  let crudo: unknown;
  try {
    // La ruta la escribe quien ejecuta la herramienta en su propia máquina, con
    // acceso ya a la base: no es entrada de un tercero. Mismo criterio que env.ts.
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    crudo = JSON.parse(readFileSync(desde, "utf8"));
  } catch {
    // Sin el mensaje original: el de JSON.parse puede citar el contenido.
    rechaza("No se pudo leer el fichero de --desde como JSON.");
  }
  const doc = (crudo ?? {}) as { actor?: unknown; cuentas?: unknown };
  if (!Array.isArray(doc.cuentas)) rechaza("El fichero de --desde necesita una lista «cuentas».");

  const cuentas = (doc.cuentas as unknown[]).map((c): PeticionDeCuenta => {
    const o = (c ?? {}) as { correo?: unknown; plataforma?: unknown; membresias?: unknown };
    const membresias = Array.isArray(o.membresias) ? (o.membresias as unknown[]) : [];
    return {
      correo: String(o.correo ?? ""),
      plataforma: o.plataforma === true,
      membresias: membresias.map((m) => {
        const mm = (m ?? {}) as { organizationId?: unknown; rol?: unknown; role?: unknown };
        return {
          organizationId: String(mm.organizationId ?? ""),
          role: String(mm.rol ?? mm.role ?? ""),
        };
      }),
    };
  });
  const actor = peticion.actor ?? (typeof doc.actor === "string" ? doc.actor : undefined);
  return { ...peticion, cuentas, actor };
}

// ─────────────────────────────────────────────────────────────────── lecturas

const filas = <T>(r: unknown): T[] =>
  Array.isArray(r) ? (r as T[]) : ((r as { rows?: T[] } | null)?.rows ?? []);

/** Sólo `organizationId` gobierna la RLS; `identityId` es el actor del evento. */
const contextoDe = (organizationId: string, actor: string, corrida: string): RequestContext => ({
  requestId: corrida,
  correlationId: corrida,
  identityId: actor,
  membershipId: "",
  organizationId,
  role: "",
  scope: [],
});

interface IdentidadDeCorreo {
  vtIdentityId: string;
  verificado: boolean;
  deshabilitada: boolean;
}

/**
 * Las identidades que afirman ese correo. Se resuelve por la fila que escribió
 * el propio ingreso (ADR-045): aquí no se crea ninguna identidad, jamás.
 */
async function identidadesDe(correo: string): Promise<IdentidadDeCorreo[]> {
  const res = await getPool().query(
    `SELECT vi.id AS vt_identity_id,
            bool_or(ai.email_verified) AS verificado,
            bool_or(p.deactivated_at IS NOT NULL) AS deshabilitada
       FROM authentication_identity ai
       JOIN vt_identity vi ON vi.id = ai.vt_identity_id
       JOIN person p ON p.id = vi.person_id
      WHERE lower(btrim(ai.email)) = $1
      GROUP BY vi.id`,
    [correo],
  );
  return filas<{ vt_identity_id: string; verificado: boolean; deshabilitada: boolean }>(res).map(
    (f) => ({
      vtIdentityId: String(f.vt_identity_id),
      verificado: f.verificado === true,
      deshabilitada: f.deshabilitada === true,
    }),
  );
}

/** La identidad verificada de un correo; más de una es ambigüedad y no se elige. */
async function identidadVerificada(correo: string): Promise<IdentidadDeCorreo | null> {
  const verificadas = (await identidadesDe(correo)).filter((i) => i.verificado);
  if (verificadas.length > 1) {
    rechaza(
      `Hay ${verificadas.length} identidades con el correo ${enmascararCorreo(correo)} verificado. ` +
        "No se elige una al azar: resuélvelo antes desde el producto.",
    );
  }
  return verificadas[0] ?? null;
}

async function leerEstado(correo: string): Promise<EstadoDeCuenta> {
  const todas = await identidadesDe(correo);
  const identidad = await identidadVerificada(correo);
  const vtIdentityId = identidad?.vtIdentityId ?? null;

  const pendiente = filas<{ viva: boolean; registrada_por: string | null }>(
    await getPool().query(
      `SELECT concedida_a IS NULL AS viva, registrada_por
         FROM platform_admin_pendiente WHERE email = $1`,
      [correo],
    ),
  )[0];
  const vigente = vtIdentityId ? await isPlatformAdmin(vtIdentityId) : false;
  // Quién la otorgó: de la capacidad vigente si la hay; si no, del pendiente.
  const capacidad = vigente
    ? filas<{ granted_by: string | null; origen: string | null }>(
        await getPool().query(
          `SELECT granted_by, origen FROM platform_admin WHERE vt_identity_id = $1`,
          [vtIdentityId],
        ),
      )[0]
    : undefined;
  const plataformaOtorgadaPor: EstadoDeCuenta["plataformaOtorgadaPor"] = capacidad
    ? {
        quien: capacidad.granted_by == null ? null : String(capacidad.granted_by),
        via: capacidad.origen === "pendiente" || capacidad.origen === "reclamo" ? capacidad.origen : null,
      }
    : pendiente !== undefined
      ? { quien: pendiente.registrada_por == null ? null : String(pendiente.registrada_por), via: "pendiente" }
      : null;
  const plataforma: EstadoDeCuenta["plataforma"] = vigente
    ? "vigente"
    : pendiente === undefined
      ? "no"
      : pendiente.viva
        ? "pendiente"
        : "consumida_no_vigente";

  const invitacionesVivas = filas<{ organization_id: string; role: string }>(
    await getPool().query(
      `SELECT organization_id, role FROM membership_pendiente
        WHERE lower(email) = $1 AND concedida_a IS NULL
        ORDER BY creada_en`,
      [correo],
    ),
  ).map((f) => ({ organizationId: String(f.organization_id), role: String(f.role) }));

  return {
    correo,
    identidad: identidad ? "verificada" : todas.length > 0 ? "sin_verificar" : "no_existe",
    vtIdentityId,
    deshabilitada: identidad?.deshabilitada ?? false,
    plataforma,
    plataformaOtorgadaPor,
    membresias: vtIdentityId ? await membresiasDe(vtIdentityId) : [],
    invitacionesVivas,
  };
}

/**
 * Las membresías de la persona, leídas con SU autoridad (`vt.identity_id`,
 * 0075), y para cada una qué dice la bitácora de su organización (RLS por
 * inquilino, 0003). Dos lecturas con dos contextos, ninguna sin política.
 */
async function membresiasDe(vtIdentityId: string): Promise<MembresiaVista[]> {
  const propias = filas<{ id: string; organization_id: string; role: string; status: string }>(
    await withTx((tx) =>
      withIdentityContext(tx, vtIdentityId, (t) =>
        t.query(
          `SELECT id, organization_id, role, status FROM membership
            WHERE vt_identity_id = $1
            ORDER BY valid_from, id`,
          [vtIdentityId],
        ),
      ),
    ),
  );
  const vistas: MembresiaVista[] = [];
  for (const m of propias) {
    const eventos = await withTx((tx) => eventosDeMembresia(tx, String(m.organization_id), String(m.id)));
    vistas.push({
      membershipId: String(m.id),
      organizationId: String(m.organization_id),
      role: String(m.role),
      status: String(m.status),
      eventos,
      sinRastroDeAlta: !eventos.some((e) => EVENTOS_DE_ALTA.includes(e)),
    });
  }
  return vistas;
}

/** Tipos de evento que nombran a esa membresía en la bitácora de su organización. */
async function eventosDeMembresia(tx: Tx, organizationId: string, membershipId: string): Promise<string[]> {
  return withTenantContext(tx, contextoDe(organizationId, "", ""), async (t) =>
    filas<{ event_type: string }>(
      await t.query(
        `SELECT DISTINCT event_type FROM audit_event
          WHERE (subject_type = 'membership' AND subject_id::text = $1)
             OR detail->>'membershipId' = $1
             OR detail->>'successorMembershipId' = $1
          ORDER BY event_type`,
        [membershipId],
      ),
    ).map((f) => String(f.event_type)),
  );
}

// ───────────────────────────────────────────────────────────────── validación

/**
 * Todo lo que puede estar mal en la petición, ANTES de escribir nada. Un rol
 * fuera del catálogo, una organización que no existe o un rol que no es el del
 * tipo de su organización (#333, I-4) paran la corrida entera, también para las
 * demás cuentas: media petición aplicada es peor que ninguna.
 */
async function validar(peticion: Peticion): Promise<Peticion> {
  if (peticion.cuentas.length === 0) rechaza(`Falta a quién aprovisionar.\n${USO}`);
  const roles = rolesDelCatalogo();
  const cuentas = peticion.cuentas.map((c) => ({ ...c, correo: normalizar(c.correo) }));

  for (const c of cuentas) {
    if (!FORMA_DE_CORREO.test(c.correo) || c.correo.length > 254) {
      rechaza("Un correo de la petición no tiene forma de correo.");
    }
    for (const m of c.membresias) {
      if (!roles.includes(m.role)) {
        rechaza(`El rol «${m.role}» no está en el catálogo. Roles: ${roles.join(", ")}.`);
      }
      if (!isUuid(m.organizationId)) {
        rechaza(`«${m.organizationId}» no es un identificador de organización (uuid).`);
      }
    }
  }
  const actor = peticion.actor === undefined ? undefined : normalizar(peticion.actor);
  if (actor !== undefined && !FORMA_DE_CORREO.test(actor)) {
    rechaza("El correo de --actor no tiene forma de correo.");
  }

  const organizaciones = [...new Set(cuentas.flatMap((c) => c.membresias.map((m) => m.organizationId)))];
  await withTx(async (tx) => {
    for (const id of organizaciones) {
      if (!(await organizationExists(tx, id))) {
        rechaza(`La organización ${id} no existe en esta base. No se escribió nada.`);
      }
    }
    /*
     * #333 (I-4): rol y tipo de organización van atados. La base rechazaría la
     * membresía (disparador de la 0085) y el ingreso se saltaría la invitación,
     * pero para entonces otras cuentas de la misma petición ya estarían
     * escritas. Se dice aquí, antes de escribir nada, y con el rol que sí vale.
     */
    for (const c of cuentas) {
      for (const m of c.membresias) {
        const tipo = await tipoDeLaOrganizacion(tx, m.organizationId);
        if (!rolCorrespondeAlTipo(m.role, tipo)) {
          rechaza(
            `El rol «${m.role}» no corresponde a la organización ${m.organizationId}, que es de tipo ` +
              `«${tipo ?? "desconocido"}»: empresa → representante_empresarial; universidad → ` +
              `gestor_institucional; operador y estado → gestor_regional. No se escribió nada.`,
          );
        }
      }
    }
  });
  return { ...peticion, cuentas, actor };
}

/** El actor, si de verdad puede otorgar. Si no, por qué no. */
async function resolverActor(
  correo: string | undefined,
): Promise<{ vtIdentityId: string } | { motivo: string }> {
  if (correo === undefined) return { motivo: "falta --actor: quién otorga" };
  const identidad = await identidadVerificada(correo);
  if (!identidad) {
    return { motivo: "el actor todavía no entró con ese correo verificado" };
  }
  if (identidad.deshabilitada || !(await isPlatformAdmin(identidad.vtIdentityId))) {
    return {
      motivo:
        "el actor no administra la plataforma (o está deshabilitado); si su capacidad está " +
        "pendiente, que vuelva a entrar y se repite la orden",
    };
  }
  return { vtIdentityId: identidad.vtIdentityId };
}

// ───────────────────────────────────────────────────────────────── escrituras

/**
 * La única sentencia que no va por el rol de la aplicación (ver cabecera). Se
 * niega si la cadena del migrador no apunta a la MISMA base que el pool: dejar
 * el otorgamiento en una base y las membresías en otra sería un fallo mudo.
 */
async function precargarPlataforma(correo: string, registradaPor: string | null): Promise<boolean> {
  const url = process.env.DATABASE_MIGRATION_URL?.trim();
  if (!url) {
    rechaza(
      "Para dejar pendiente la capacidad de plataforma hace falta DATABASE_MIGRATION_URL: " +
        "el rol de la aplicación no puede crear otorgamientos (0052).",
    );
  }
  const propio = destinoDe(process.env.DATABASE_URL);
  if (propio !== "desconocido" && destinoDe(url) !== propio) {
    rechaza(
      `DATABASE_MIGRATION_URL apunta a ${destinoDe(url)} y DATABASE_URL a ${propio}. ` +
        "Tienen que ser la misma base.",
    );
  }
  const migrador = new Pool({ connectionString: url, max: 1 });
  try {
    const res = await migrador.query(
      `INSERT INTO platform_admin_pendiente (email, registrada_por) VALUES ($1, $2)
       ON CONFLICT (email) DO NOTHING
       RETURNING email`,
      [correo, registradaPor],
    );
    return (res.rowCount ?? 0) > 0;
  } finally {
    await migrador.end();
  }
}

/**
 * `actor` es la identidad de `--actor` si puede otorgar, o `null`. Con `null` el
 * pendiente se registra igual —el primer administrador no tiene a nadie antes—,
 * pero queda sin registro de quién, y la nota lo dice: no se calla.
 */
async function tratarPlataforma(estado: EstadoDeCuenta, aplicar: boolean, actor: string | null): Promise<Accion> {
  const base = { sobre: "plataforma" as const };
  if (estado.plataforma === "vigente") return { ...base, resultado: "ya_vigente", escrito: false };
  if (estado.plataforma === "pendiente") {
    return {
      ...base,
      resultado: "ya_pendiente",
      escrito: false,
      nota: "se aplica en su siguiente ingreso con correo verificado",
    };
  }
  if (estado.plataforma === "consumida_no_vigente") {
    // La fila ya se consumió y la capacidad no está: alguien la retiró después.
    // Volver a darla es deshacer esa decisión; no lo decide una herramienta.
    return {
      ...base,
      resultado: "pospuesta",
      escrito: false,
      nota: "su otorgamiento ya se consumió y la capacidad se retiró después: lo decide una persona",
    };
  }
  const cuando =
    estado.identidad === "verificada"
      ? "ya tiene identidad: tiene que volver a entrar para que se aplique"
      : "se aplica en su primer ingreso con correo verificado";
  const nota = actor === null ? `${cuando}; ${AVISO_SIN_ACTOR}` : `${cuando}; otorga ${actor}`;
  if (!aplicar) return { ...base, resultado: "pendiente_creada", escrito: false, nota };
  const escrito = await precargarPlataforma(estado.correo, actor);
  return { ...base, resultado: escrito ? "pendiente_creada" : "ya_pendiente", escrito, nota };
}

/** El detalle de un evento de membresía: el mismo de la ruta, con otro origen. */
const detalleDeMembresia = (m: PeticionDeMembresia, membershipId: string, destinatario: string) => ({
  organizationId: m.organizationId,
  role: m.role,
  membershipId,
  targetIdentityId: destinatario,
  origin: ORIGEN,
});

/**
 * Membresía para quien YA tiene identidad. Mismo cuerpo que
 * `assignOrganization`: inquilino de la organización AFECTADA, `asignarMembresia`
 * y el evento en la MISMA transacción (si la evidencia no entra, el cambio no).
 */
async function otorgar(
  m: PeticionDeMembresia,
  destinatario: string,
  actor: string,
  opciones: { aplicar: boolean; regularizar: boolean; corrida: string },
): Promise<Accion> {
  const base = { sobre: "membresia" as const, organizationId: m.organizationId, role: m.role };
  const ctx = contextoDe(m.organizationId, actor, opciones.corrida);

  return withTx((tx) =>
    withTenantContext(tx, ctx, async (t) => {
      const previa = await findByIdentityOrgRole(t, m.organizationId, destinatario, m.role);

      if (previa && previa.status === "active") {
        const eventos = await eventosDeMembresia(t, m.organizationId, previa.id);
        if (eventos.some((e) => EVENTOS_DE_ALTA.includes(e))) {
          return { ...base, resultado: "ya_existia", escrito: false };
        }
        if (!opciones.regularizar) {
          return {
            ...base,
            resultado: "ya_existia_sin_rastro",
            escrito: false,
            nota: "existe sin evento de alta; con --regularizar se revoca y se vuelve a otorgar con rastro",
          };
        }
        if (!opciones.aplicar) return { ...base, resultado: "regularizada", escrito: false };
        /*
         * Regularizar NO fabrica un `MembershipCreated` con fecha de hoy para
         * una fila que alguien insertó antes: eso sería escribir en la bitácora
         * algo que no pasó. Se hace lo que sí pasa: se revoca el otorgamiento
         * sin rastro y se otorga de nuevo, con las dos funciones del producto y
         * sus dos eventos, en una transacción —nadie ve la membresía caída—.
         */
        await setMembershipStatus(t, m.organizationId, previa.id, "revoked");
        await registrarEvento(t, ctx, {
          eventType: "MembershipRevoked",
          subjectType: "membership",
          subjectId: previa.id,
          detail: detalleDeMembresia(m, previa.id, destinatario),
        });
        const { membershipId } = await asignarMembresia(t, destinatario, m.organizationId, m.role);
        await registrarEvento(t, ctx, {
          eventType: "MembershipReactivated",
          subjectType: "membership",
          subjectId: membershipId,
          detail: detalleDeMembresia(m, membershipId, destinatario),
        });
        return { ...base, resultado: "regularizada", escrito: true };
      }

      const previsto: Resultado = previa ? "reactivada" : "creada";
      if (!opciones.aplicar) return { ...base, resultado: previsto, escrito: false };

      const { membershipId, resultado } = await asignarMembresia(t, destinatario, m.organizationId, m.role);
      if (resultado === "ya_existia") return { ...base, resultado: "ya_existia", escrito: false };
      await registrarEvento(t, ctx, {
        eventType: resultado === "creada" ? "MembershipCreated" : "MembershipReactivated",
        subjectType: "membership",
        subjectId: membershipId,
        detail: detalleDeMembresia(m, membershipId, destinatario),
      });
      return { ...base, resultado, escrito: true };
    }),
  );
}

/**
 * Membresía para quien AÚN NO entró: la invitación del producto (0060). Se
 * materializa en su primer ingreso con correo verificado y ahí deja
 * `MembershipGrantedByInvitation`. El correo va a su columna, nunca al detalle.
 */
async function dejarInvitacion(
  m: PeticionDeMembresia,
  correo: string,
  actor: string,
  opciones: { aplicar: boolean; corrida: string },
): Promise<Accion> {
  const base = { sobre: "membresia" as const, organizationId: m.organizationId, role: m.role };
  const nota = "invitación: se materializa en su primer ingreso con correo verificado";
  const ctx = contextoDe(m.organizationId, actor, opciones.corrida);

  return withTx((tx) =>
    withTenantContext(tx, ctx, async (t) => {
      const vivas = await listarPendientes(t, m.organizationId);
      if (vivas.some((v) => v.email.toLowerCase() === correo && v.role === m.role)) {
        return { ...base, resultado: "ya_invitada", escrito: false, nota };
      }
      if (!opciones.aplicar) return { ...base, resultado: "invitada", escrito: false, nota };

      const creada = await invitar(t, {
        organizationId: m.organizationId,
        email: correo,
        role: m.role,
        invitadaPor: actor,
      });
      await registrarEvento(t, ctx, {
        eventType: "MembershipInvited",
        subjectType: "membership_pendiente",
        subjectId: creada.id,
        detail: { organizationId: m.organizationId, role: m.role, origin: ORIGEN },
      });
      return { ...base, resultado: "invitada", escrito: true, nota };
    }),
  );
}

// ───────────────────────────────────────────────────────────────── la operación

export async function aprovisionar(entrada: Peticion): Promise<Informe> {
  const peticion = await validar(entrada);
  const corrida = `ops-${randomUUID()}`;
  const informe: Informe = {
    modo: peticion.verificar ? "verificar" : peticion.aplicar ? "aplicar" : "ensayo",
    destino: destinoDe(process.env.DATABASE_URL),
    corrida,
    cuentas: [],
    escritas: 0,
    pospuestas: 0,
  };

  if (peticion.verificar) {
    for (const c of peticion.cuentas) {
      informe.cuentas.push({ correo: c.correo, estado: await leerEstado(c.correo), acciones: [] });
    }
    return informe;
  }

  const actor = await resolverActor(peticion.actor);

  for (const c of peticion.cuentas) {
    const estado = await leerEstado(c.correo);
    const acciones: Accion[] = [];

    if (estado.deshabilitada) {
      // El producto no deja operar a una persona deshabilitada; aquí tampoco se
      // le reparte nada. Habilitarla es otra decisión y tiene su ruta.
      const nota = "la persona está deshabilitada: se habilita antes, desde Administración";
      if (c.plataforma) acciones.push({ sobre: "plataforma", resultado: "pospuesta", escrito: false, nota });
      for (const m of c.membresias) {
        acciones.push({ sobre: "membresia", ...m, resultado: "pospuesta", escrito: false, nota });
      }
    } else {
      if (c.plataforma) {
        acciones.push(
          await tratarPlataforma(estado, peticion.aplicar, "motivo" in actor ? null : actor.vtIdentityId),
        );
      }
      for (const m of c.membresias) {
        if ("motivo" in actor) {
          acciones.push({ sobre: "membresia", ...m, resultado: "pospuesta", escrito: false, nota: actor.motivo });
        } else if (estado.vtIdentityId) {
          acciones.push(
            await otorgar(m, estado.vtIdentityId, actor.vtIdentityId, {
              aplicar: peticion.aplicar,
              regularizar: peticion.regularizar,
              corrida,
            }),
          );
        } else {
          acciones.push(
            await dejarInvitacion(m, c.correo, actor.vtIdentityId, { aplicar: peticion.aplicar, corrida }),
          );
        }
      }
    }

    informe.escritas += acciones.filter((a) => a.escrito).length;
    informe.pospuestas += acciones.filter((a) => a.resultado === "pospuesta").length;
    informe.cuentas.push({
      correo: c.correo,
      // Releído DESPUÉS de escribir: lo que se imprime es lo que quedó, no lo que se pidió.
      estado: peticion.aplicar ? await leerEstado(c.correo) : estado,
      acciones,
    });
  }
  return informe;
}

// ─────────────────────────────────────────────────────────────────── la salida

const VERBO: Record<Resultado, [ensayo: string, hecho: string]> = {
  creada: ["se crearía", "creada"],
  reactivada: ["se reactivaría (estaba revocada)", "reactivada (estaba revocada)"],
  regularizada: ["se regularizaría (revocar y otorgar con rastro)", "regularizada (revocada y otorgada con rastro)"],
  ya_existia: ["ya existe, con rastro: nada que hacer", "ya existía, con rastro: sin cambios"],
  ya_existia_sin_rastro: ["ya existe SIN RASTRO de alta", "ya existía SIN RASTRO de alta: sin cambios"],
  invitada: ["se dejaría invitada", "invitada"],
  ya_invitada: ["ya está invitada: nada que hacer", "ya estaba invitada: sin cambios"],
  pendiente_creada: ["se dejaría pendiente", "pendiente registrada"],
  ya_pendiente: ["ya está pendiente: nada que hacer", "ya estaba pendiente: sin cambios"],
  ya_vigente: ["ya vigente: nada que hacer", "ya vigente: sin cambios"],
  pospuesta: ["NO SE PUEDE todavía", "NO SE HIZO"],
};

/**
 * Quién otorgó la capacidad de plataforma, para la línea `plataforma:`. Un
 * identificador de identidad, nunca un correo.
 *
 *   · sin vía ni actor → anterior a la 0076: no hay nada que mostrar, y se dice;
 *   · reclamo          → la propia persona. Sólo en filas anteriores a #346:
 *                        la vía se retiró y ya nada la escribe;
 *   · pendiente        → quien lo registró, o que no quedó registro de quién.
 */
function redactarOtorgamiento(o: EstadoDeCuenta["plataformaOtorgadaPor"]): string {
  if (o === null) return "";
  if (o.via === null) return ` — otorgada por: ${SIN_REGISTRO_DE_OTORGAMIENTO}`;
  if (o.via === "reclamo") return " — reclamo del primer administrador (la propia persona)";
  return o.quien === null
    ? " — otorgada por: sin registro de quién (pendiente anterior a 0076 o registrado sin actor)"
    : ` — otorgada por la identidad ${o.quien} (pendiente)`;
}

/** El texto que imprime la CLI. Aquí, y no en la CLI, para poder probarlo. */
export function redactar(informe: Informe): string {
  const ensayo = informe.modo === "ensayo";
  const lineas: string[] = [
    `modo: ${informe.modo.toUpperCase()}${ensayo ? " — no se escribió nada; repite con --aplicar" : ""}`,
    `destino: ${informe.destino}`,
  ];
  if (informe.modo === "aplicar") lineas.push(`corrida (correlation_id de los eventos): ${informe.corrida}`);

  for (const c of informe.cuentas) {
    const e = c.estado;
    lineas.push("", `cuenta ${enmascararCorreo(c.correo)}`);
    lineas.push(
      `  identidad: ${e.identidad}${e.vtIdentityId ? ` (${e.vtIdentityId})` : ""}` +
        (e.deshabilitada ? " — DESHABILITADA" : ""),
    );
    lineas.push(`  plataforma: ${e.plataforma}${redactarOtorgamiento(e.plataformaOtorgadaPor)}`);
    if (e.membresias.length === 0) lineas.push("  membresías: ninguna");
    for (const m of e.membresias) {
      lineas.push(
        `  membresía ${m.membershipId} · org ${m.organizationId} · ${m.role} · ${m.status} · ` +
          (m.sinRastroDeAlta ? "SIN RASTRO de alta en la bitácora" : "con rastro") +
          (m.eventos.length > 0 ? ` [${m.eventos.join(", ")}]` : ""),
      );
    }
    for (const i of e.invitacionesVivas) {
      lineas.push(`  invitación viva · org ${i.organizationId} · ${i.role}`);
    }
    for (const a of c.acciones) {
      const que = a.sobre === "plataforma" ? "plataforma" : `membresía org ${a.organizationId} · ${a.role}`;
      const verbo = VERBO[a.resultado][ensayo ? 0 : 1];
      lineas.push(`  → ${que}: ${verbo}${a.nota ? ` — ${a.nota}` : ""}`);
    }
  }

  if (informe.modo !== "verificar") {
    lineas.push(
      "",
      ensayo
        ? `resumen: ENSAYO, 0 escrituras; ${informe.pospuestas} sin poder hacerse todavía`
        : `resumen: ${informe.escritas} escritura(s); ${informe.pospuestas} sin hacer`,
    );
    if (informe.pospuestas > 0) {
      lineas.push("queda por hacer: corrige lo señalado y vuelve a correr la MISMA orden (es idempotente).");
    }
  } else {
    const sinRastro = informe.cuentas.flatMap((c) => c.estado.membresias).filter((m) => m.sinRastroDeAlta);
    lineas.push("", `resumen: ${sinRastro.length} membresía(s) SIN RASTRO de alta en la bitácora`);
  }
  return lineas.join("\n");
}
