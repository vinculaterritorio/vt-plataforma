/**
 * Rol y tipo de organización van atados — #333, decisión interina I-4.
 *
 * La regla la impone la BASE (disparador `membership_rol_corresponde_al_tipo`,
 * migración 0085). Lo de aquí es la primera barrera y, sobre todo, el mensaje:
 * un `check_violation` de PostgreSQL no le dice a quien rellena un formulario
 * qué rol elegir. Cada ruta que da, cambia o devuelve una membresía pregunta
 * aquí ANTES de escribir, y además traduce el rechazo de la base por si algún
 * camino llegara a ella sin preguntar.
 *
 * Los textos nombran roles y tipos como los nombra la pantalla
 * (`ROLE_LABELS`, «una universidad»), nunca los ids del catálogo.
 */
import {
  DomainError,
  ErrorCodes,
  ROLE_LABELS,
  ROL_POR_TIPO_DE_ORGANIZACION,
  TIPOS_DE_ORGANIZACION,
  TIPO_DE_ORGANIZACION_EN_FRASE,
  esTipoDeOrganizacion,
  rolCorrespondeAlTipo,
  rolQueCorrespondeAlTipo,
} from "@vt/contracts";
import type { Tx } from "@vt/auth";
import { traducirRestricciones } from "./errores-pg";

/** Nombre con el que el disparador de la 0085 firma su rechazo en `membership`. */
export const RESTRICCION_ROL_Y_TIPO = "membership_rol_corresponde_al_tipo";
/** Y el de `need`: una necesidad sólo se inserta en una empresa. */
export const RESTRICCION_NECESIDAD_DE_EMPRESA = "need_la_registra_una_empresa";
/** Y el de `organization`: el tipo no cambia con membresías sin revocar o necesidades. */
export const RESTRICCION_TIPO_CON_HISTORIA = "organization_tipo_no_cambia_con_historia";
/** 0112 (#355, CONTRA O-2): el tipo de una organización con relación de observación vigente no cambia. */
export const RESTRICCION_TIPO_SI_OBSERVA = "organization_tipo_no_cambia_si_observa";
/** 0113 (#388): una organización sólo edita su propia ficha (42501). */
export const RESTRICCION_SOLO_LA_PROPIA = "organization_solo_la_propia";
/** 0113 (#388): nombre legal, tipo y región, sólo la administración de la plataforma (42501). */
export const RESTRICCION_AUTORIDAD_DE_LA_PLATAFORMA = "organization_autoridad_de_la_plataforma";
/** 0113 (#388): el alta de una organización, sólo la administración de la plataforma (42501). */
export const RESTRICCION_ALTA_DE_LA_PLATAFORMA = "organization_la_da_de_alta_la_plataforma";

const ES_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const filas = <T>(r: unknown): T[] =>
  Array.isArray(r) ? (r as T[]) : ((r as { rows?: T[] } | null)?.rows ?? []);

/**
 * `organization.kind` de esa organización, leído en la transacción que va a
 * escribir. `null` si no existe. `organization` no lleva RLS: se lee igual con
 * inquilino, con alcance de plataforma o sin ninguno.
 */
export async function tipoDeLaOrganizacion(tx: Tx, organizationId: string): Promise<string | null> {
  if (!ES_UUID.test(organizationId)) return null;
  const res = await tx.query(`SELECT kind FROM organization WHERE id = $1`, [organizationId]);
  const fila = filas<{ kind?: string }>(res)[0];
  return fila?.kind ? String(fila.kind) : null;
}

const etiqueta = (rol: string): string => ROLE_LABELS[rol] ?? rol;

/** «una universidad», o «esta organización» si el tipo no se conoce. */
const enFrase = (tipo: string | null): string =>
  esTipoDeOrganizacion(tipo) ? TIPO_DE_ORGANIZACION_EN_FRASE[tipo] : "esta organización";

/** «una empresa», «una secretaría técnica o un organismo del Estado»… */
function dondeSeDa(rol: string): string | null {
  const tipos = TIPOS_DE_ORGANIZACION.filter((t) => ROL_POR_TIPO_DE_ORGANIZACION[t] === rol);
  if (tipos.length === 0) return null;
  return tipos.map((t) => TIPO_DE_ORGANIZACION_EN_FRASE[t]).join(" o ");
}

/** Qué pasó y qué hacer, para un alta, una invitación o un cambio de rol. */
export function mensajeRolNoCorresponde(rol: string, tipo: string | null): string {
  const esperado = rolQueCorrespondeAlTipo(tipo);
  if (!esperado) {
    return (
      "No se pudo comprobar de qué tipo es esta organización, así que no se dio el rol. " +
      "Revisa su ficha en Administración y vuelve a intentarlo."
    );
  }
  const donde = dondeSeDa(rol);
  return (
    `En ${enFrase(tipo)} el rol es ${etiqueta(esperado)}. ` +
    (donde
      ? `${etiqueta(rol)} corresponde a ${donde}. `
      : "") +
    `Elige ${etiqueta(esperado)}, o da el acceso en la organización que corresponde.`
  );
}

/** Para una membresía que ya existe con un rol que no encaja (anterior a la regla). */
export function mensajeMembresiaFueraDeRegla(
  rol: string,
  tipo: string | null,
  queSeIntenta: "reactivar" | "traspasar",
): string {
  const esperado = rolQueCorrespondeAlTipo(tipo);
  const comoSeguir = esperado
    ? `Da de alta a la persona con el rol ${etiqueta(esperado)}.`
    : "Revisa la ficha de la organización en Administración.";
  return queSeIntenta === "reactivar"
    ? `Esta membresía tiene el rol ${etiqueta(rol)}, que no corresponde a ${enFrase(tipo)}: ` +
        `es anterior a esa regla y no se puede reactivar. ${comoSeguir}`
    : `Este puesto tiene el rol ${etiqueta(rol)}, que no corresponde a ${enFrase(tipo)}: ` +
        `es anterior a esa regla y no se puede traspasar. Revoca la membresía y ` +
        `${comoSeguir.charAt(0).toLowerCase()}${comoSeguir.slice(1)}`;
}

/**
 * El rol pedido para una membresía NUEVA (alta, invitación, cambio de rol,
 * asignación de plataforma) tiene que ser el del tipo de la organización.
 * 400 `VT_VALIDATION_FAILED` con `details[0].field = "role"`.
 */
export async function exigirRolDelTipo(tx: Tx, organizationId: string, rol: string): Promise<void> {
  const tipo = await tipoDeLaOrganizacion(tx, organizationId);
  if (rolCorrespondeAlTipo(rol, tipo)) return;
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensajeRolNoCorresponde(rol, tipo), [
    { field: "role" },
  ]);
}

/**
 * Una membresía que YA existe sólo recupera la vigencia (o se traspasa) si su
 * rol encaja con el tipo de su organización. 409 `VT_CONFLICT`: no es un dato
 * mal escrito de quien pide, es el estado de esa fila.
 */
export async function exigirMembresiaEnRegla(
  tx: Tx,
  organizationId: string,
  rol: string,
  queSeIntenta: "reactivar" | "traspasar",
): Promise<void> {
  const tipo = await tipoDeLaOrganizacion(tx, organizationId);
  if (rolCorrespondeAlTipo(rol, tipo)) return;
  throw new DomainError(ErrorCodes.CONFLICT, mensajeMembresiaFueraDeRegla(rol, tipo, queSeIntenta));
}

/**
 * Lo que ata el tipo de una organización: sus membresías sin revocar y sus
 * necesidades. El rol de cada persona y quién registra necesidades dependen del
 * tipo, así que cambiarlo con eso dentro saca de regla a todos sus miembros —o
 * devuelve el alta de necesidades a una membresía antigua— sin que nadie los
 * haya tocado (hallazgo de QA del 07-10-2026).
 *
 * LA TRANSACCIÓN TIENE QUE TRAER EL INQUILINO DE ESA ORGANIZACIÓN. Las dos
 * tablas llevan RLS forzada: sin él esto cuenta 0 y 0, y un «no tiene nada» que
 * en realidad es «no lo vi» dejaría pasar el cambio. El disparador de la 0085
 * lo fija por su cuenta; aquí lo fija quien llama (`withTenantContext`).
 */
export async function historiaQueAtaElTipo(
  tx: Tx,
  organizationId: string,
): Promise<{ membresias: number; necesidades: number }> {
  const res = await tx.query(
    `SELECT (SELECT count(*)::int FROM membership
              WHERE organization_id = $1 AND status IS DISTINCT FROM 'revoked') AS membresias,
            (SELECT count(*)::int FROM need WHERE organization_id = $1) AS necesidades`,
    [organizationId],
  );
  const fila = filas<{ membresias?: number; necesidades?: number }>(res)[0];
  return { membresias: Number(fila?.membresias ?? 0), necesidades: Number(fila?.necesidades ?? 0) };
}

/** Qué pasó y qué hacer cuando no se puede cambiar el tipo. Sin ids ni nombres internos. */
export function mensajeTipoNoCambia(membresias: number, necesidades: number): string {
  const partes: string[] = [];
  if (membresias > 0) {
    partes.push(membresias === 1 ? "1 membresía sin revocar" : `${membresias} membresías sin revocar`);
  }
  if (necesidades > 0) {
    partes.push(necesidades === 1 ? "1 necesidad" : `${necesidades} necesidades`);
  }
  const queTiene = partes.length > 0 ? partes.join(" y ") : "membresías sin revocar o necesidades";
  return (
    `No se cambió el tipo de esta organización: tiene ${queTiene}, y del tipo dependen el rol de ` +
    "cada persona y quién puede registrar necesidades. " +
    (necesidades > 0
      ? "Una organización con necesidades no cambia de tipo: registra la organización correcta y da de alta ahí a sus personas."
      : "Revoca primero sus membresías y vuelve a intentarlo; después se dan de alta con el rol del tipo nuevo.")
  );
}

/**
 * Por si una escritura llega a la base sin haber preguntado: el rechazo del
 * disparador sale como 409 con una frase, no como 500 con el texto del motor.
 * El mensaje no puede ser tan preciso como el de arriba —aquí ya no se sabe qué
 * rol ni qué tipo—, y por eso las rutas preguntan antes.
 */
export const conLaReglaDeLaBase = <T>(fn: () => Promise<T>): Promise<T> =>
  traducirRestricciones(fn, {
    [RESTRICCION_ROL_Y_TIPO]: {
      codigo: ErrorCodes.CONFLICT,
      mensaje:
        "Ese rol no corresponde al tipo de esta organización, y no se guardó ningún cambio. " +
        "En una empresa el rol es Representante empresarial; en una universidad, Gestor institucional; " +
        "en una secretaría técnica o un organismo del Estado, Gestor regional.",
    },
    [RESTRICCION_TIPO_CON_HISTORIA]: {
      codigo: ErrorCodes.CONFLICT,
      mensaje:
        "No se cambió el tipo de esta organización: tiene membresías sin revocar o necesidades, y del " +
        "tipo dependen el rol de cada persona y quién puede registrar necesidades. Revoca primero sus " +
        "membresías; si tiene necesidades, registra la organización correcta y da de alta ahí a sus personas.",
    },
    [RESTRICCION_TIPO_SI_OBSERVA]: {
      codigo: ErrorCodes.CONFLICT,
      mensaje:
        "No se cambió el tipo de esta organización: observa su región como gobierno regional. " +
        "Revoca primero la relación de observación y vuelve a cambiar el tipo.",
    },
    // 0113 (#388): la base rechaza con 42501 una escritura de `organization`
    // que no es de la propia organización ni de la plataforma. Las rutas ya
    // escriben con el inquilino o con el alcance que corresponde; si alguna
    // llegara sin él, sale como 403 con una frase y no como 500.
    [RESTRICCION_SOLO_LA_PROPIA]: {
      codigo: ErrorCodes.AUTH_FORBIDDEN,
      mensaje:
        "No se guardó ningún cambio: una organización sólo puede editar su propia ficha. " +
        "Elige esa organización como contexto, o pide el cambio a la administración de la plataforma.",
    },
    [RESTRICCION_AUTORIDAD_DE_LA_PLATAFORMA]: {
      codigo: ErrorCodes.AUTH_FORBIDDEN,
      mensaje:
        "No se guardó ningún cambio: el nombre legal, el tipo, la región y la comuna de una organización los " +
        "cambia la administración de la plataforma. Pídeselo a ella; el resto de la ficha sí lo puedes editar.",
    },
    [RESTRICCION_ALTA_DE_LA_PLATAFORMA]: {
      codigo: ErrorCodes.AUTH_FORBIDDEN,
      mensaje:
        "No se creó la organización: el alta la hace la administración de la plataforma. " +
        "Pídele que la registre.",
    },
  });
