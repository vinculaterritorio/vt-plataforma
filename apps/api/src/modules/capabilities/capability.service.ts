/**
 * Servicio de dominio Capability — M02 (VT-M02-RF-001 a RF-008).
 * DDL: db/migrations/0013_capacidades.sql.
 *
 * Este módulo es distinto a los demás en una cosa que cambia todas las reglas:
 * **la lectura cruza el tenant**. Buscar capacidades entre organizaciones es su
 * motivo de existir, así que RLS ya no acota a la propia y deja de ser la red de
 * seguridad de siempre. Dos consecuencias que no son negociables:
 *
 *  1. El texto de búsqueda viaja SIEMPRE como parámetro. En el resto del sistema
 *     una interpolación quedaría contenida por RLS dentro del tenant; aquí no la
 *     contiene nadie.
 *  2. La escritura sí sigue acotada, y se comprueba en el servicio ANTES de
 *     lanzarla. La política de lectura del ecosistema deja VER la fila ajena, y
 *     un UPDATE sobre ella afectaría cero filas: la aplicación reportaría éxito
 *     sobre nada. Medido el 05-09-2026: `UPDATE 0`, sin error.
 */
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { isUuid } from "../../db/membership.repository";
import {
  ROLES_QUE_MANTIENEN_CAPACIDADES,
  impedimentoParaMantenerCapacidades,
  mensajeDeNoMantenerCapacidades,
} from "../../common/quien-mantiene-capacidades";
import { registrarEvento } from "../audit/audit.service";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

export const TIPOS_DE_SUJETO = ["organizacion", "unidad", "persona"] as const;
export const ESTADOS_DE_VALIDACION = [
  "declarada",
  "en_revision",
  "validada",
  "rechazada",
] as const;

/**
 * RF-007 pide institucional, regional o autorizada. Sólo hay dos, y la ausencia
 * de «regional» está razonada en la cabecera de la migración 0013: necesita
 * saber qué organizaciones comparten región y lo único que hay es
 * `organization.ecosystem_id`, una columna sin tabla detrás y nula en todas las
 * filas. Un tercer valor que se comportara como otro sería una etiqueta que
 * promete un límite que no impone.
 */
export const VISIBILIDADES = ["institucional", "ecosistema"] as const;

export interface CapacidadInput {
  subjectType?: string;
  subjectPersonId?: string;
  subjectUnit?: string;
  title?: string;
  description?: string;
  taxonomyId?: string;
  availability?: string;
}

export interface CapacidadEdicionInput {
  title?: string;
  description?: string | null;
  subjectType?: string;
  subjectUnit?: string | null;
  taxonomyId?: string | null;
  availability?: string | null;
}

export interface FiltrosDeCapacidad {
  q?: string | undefined;
  taxonomyId?: string | undefined;
  validationStatus?: string | undefined;
  subjectType?: string | undefined;
  onlyMine?: boolean | undefined;
}

/** Lo que sale al cliente. `personId` NO está: ver `proyectar`. */
export interface CapacidadVisible {
  id: string;
  organizationId: string;
  organizationName: string | null;
  subjectType: string;
  subjectUnit: string | null;
  personName: string | null;
  personId?: string;
  title: string;
  description: string | null;
  taxonomyId: string | null;
  taxonomyLabel: string | null;
  validationStatus: string;
  visibility: string;
  availability: string | null;
  ownedByMe: boolean;
  /** Quien mira puede validar o rechazar esta capacidad. */
  puedeValidar: boolean;
  motivoNoPuedeValidar: string | null;
  /**
   * La capacidad está validada o rechazada y quien mira puede devolverla a
   * «declarada» o a «en revisión». `false` también cuando no hay dictamen que
   * retirar: entonces el motivo es `null`.
   */
  puedeRetirarDictamen: boolean;
  motivoNoPuedeRetirarDictamen: string | null;
  createdAt: unknown;
}

const validacion = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensaje);
};

const prohibido = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.AUTH_FORBIDDEN, mensaje);
};

const noEncontrada = (): never => {
  throw new DomainError(
    ErrorCodes.NOT_FOUND,
    "Esa capacidad no existe o no está disponible.",
  );
};

/**
 * EL CONTROL DE DOS PERSONAS (#344 punto 2; interinas I-14 e I-15 tal como las
 * dejó el concilio del 09-10-2026).
 *
 * Validar o rechazar una capacidad es un dictamen sobre un texto, y no lo da
 * quien escribió ese texto. «Quien lo escribió» son dos personas posibles:
 *
 *   · quien REGISTRÓ la capacidad (`created_by`), y
 *   · quien EDITÓ su contenido por última vez (`last_edited_by`, 0091).
 *
 * Hasta el 13-10-2026 sólo se miraba la primera: otra gestora de la misma
 * universidad podía reescribir entera la capacidad de una colega y validar su
 * propio texto (objeción de CONTRA en el acta; prueba 1 de
 * `capacidades-http.test.ts`).
 *
 * `last_edited_by` es NULL en una fila que el API anterior a la 0091 insertó y
 * nadie ha editado después: se lee como «el contenido es de quien la
 * registró». Validar, rechazar, pedir revisión y cambiar la visibilidad NO
 * escriben esa columna, y tiene que seguir así: si un cambio de visibilidad la
 * moviera, borraría quién escribió el texto y esa persona podría validarlo.
 *
 * ─────────────────────────────── LÍMITES CONOCIDOS, SIN DECISIÓN DEL DUEÑO
 *
 * Lo que este control NO impide, dicho para que nadie lo dé por cubierto. Los
 * dos casos los señaló el CONTRA (13-10-2026), no se han decidido, y cada uno
 * tiene una prueba que DOCUMENTA lo que pasa hoy («límites conocidos, sin
 * decisión», en `capacidades-http.test.ts`). No se corrigen aquí: cerrarlos es
 * una regla de producto.
 *
 *   · H-9 — sólo se recuerda a la ÚLTIMA editora. A registra, B reescribe el
 *     texto, C cambia un campo menor: la última editora es C, y B valida un
 *     texto que es suyo. Hacen falta tres personas, y las dos ediciones quedan
 *     en la bitácora con quién firmó cada una. Cerrarlo pide recordar a TODAS
 *     las que editaron desde el último dictamen, o qué campo tocó cada una.
 *
 *   · H-2 — la autora no puede desdecir un rechazo sin tocar el texto, pero
 *     con dos ediciones (cambiar algo y devolverlo) el MISMO texto rechazado
 *     vuelve a `declarada`: cada edición difiere de la anterior, así que I-13
 *     se cumple en las dos. Lo único que lo delata es la bitácora, donde queda
 *     el `sello_anulado` con `from: rechazada`. Cerrarlo pide comparar con el
 *     texto que se dictaminó, que hoy no se guarda.
 */
type Impedimento = "sin_autora" | "es_la_autora" | "es_la_ultima_editora";

const ultimaEditora = (fila: Row): string | null => {
  if (fila.last_edited_by) return String(fila.last_edited_by);
  return fila.created_by ? String(fila.created_by) : null;
};

/** Por qué `yo` no puede validar ni rechazar esta capacidad; `null` si puede. */
const impedimentoParaDictaminar = (fila: Row, yo: string): Impedimento | null => {
  // I-14: sin autora no hay contra quién comprobar que valida otra persona.
  if (!fila.created_by) return "sin_autora";
  if (String(fila.created_by) === yo) return "es_la_autora";
  if (ultimaEditora(fila) === yo) return "es_la_ultima_editora";
  return null;
};

/**
 * Quiénes pueden dictaminar hoy en la universidad del contexto: las
 * identidades con membresía activa y vigente de un rol que mantiene
 * capacidades. Qué roles son NO se repite aquí: es la misma lista que usa el
 * guard (`common/quien-mantiene-capacidades`). Se filtra por la organización A
 * MANO además de por RLS: la lectura de `membership` tiene más de una política
 * (0075) y con el inquilino puesto también deja ver las de las organizaciones
 * que coejecutan con ésta.
 */
const gestorasDeLaUniversidad = async (t: Tx, ctx: RequestContext): Promise<ReadonlySet<string>> =>
  new Set(
    rows(
      await t.query(
        `SELECT DISTINCT vt_identity_id
           FROM active_membership
          WHERE organization_id = $1
            AND role = ANY($2::text[])`,
        [ctx.organizationId, [...ROLES_QUE_MANTIENEN_CAPACIDADES]],
      ),
    )
      .map((f) => f.vt_identity_id)
      .filter(Boolean)
      .map(String),
  );

/** ¿Queda alguien que no sea ni la autora ni la última editora? (P3b del concilio.) */
const hayOtraQuePuedaDictaminar = (fila: Row, gestoras: ReadonlySet<string>): boolean => {
  const autora = fila.created_by ? String(fila.created_by) : null;
  const editora = ultimaEditora(fila);
  for (const gestora of gestoras) {
    if (gestora !== autora && gestora !== editora) return true;
  }
  return false;
};

/**
 * Qué pasó y qué hacer, sin jerga ni identificadores (CLAUDE.md, reglas de
 * producto). Dos correcciones del concilio del 09-10-2026:
 *
 *   · I-14 (sin autora): el mensaje decía «debe resolverlo la administración
 *     de la plataforma», y ninguna ruta de plataforma valida capacidades.
 *     Prometía una vía que no existe. Ahora dice lo que hay: no se puede.
 *   · P3b (nadie más puede): con una sola gestora —o con dos, cuando una la
 *     registró y la otra la editó— «que la valide otra persona» no es un paso
 *     que se pueda dar. El paso real es que la plataforma incorpore a otra
 *     gestora (L-196: sólo ella da membresías), y la capacidad queda sin
 *     validar hasta entonces.
 */
const motivoDeNoDictaminar = (impedimento: Impedimento, hayOtra: boolean): string => {
  if (impedimento === "sin_autora") {
    return (
      "No consta quién registró la capacidad, así que no se puede comprobar que la valide una persona distinta. " +
      "Por ahora no se puede validar ni rechazar desde la aplicación."
    );
  }
  const quePaso =
    impedimento === "es_la_autora"
      ? "No puedes validar ni rechazar una capacidad que registraste tú"
      : "No puedes validar ni rechazar una capacidad cuyo contenido editaste tú por última vez";
  return hayOtra
    ? `${quePaso}. Tiene que hacerlo otra persona gestora de tu universidad.`
    : `${quePaso}, y hoy tu universidad no tiene otra persona gestora que pueda hacerlo. ` +
        "Pide a la administración de la plataforma que incorpore a otra persona gestora; " +
        "hasta entonces la capacidad queda sin validar.";
};

/**
 * DESHACER UN DICTAMEN TAMBIÉN ES DICTAMINAR (I-15, condición 2 del concilio).
 *
 * Devolver una capacidad `validada` o `rechazada` a `declarada` o a
 * `en_revision` borra el sello de quien dictaminó. Hasta el 13-10-2026 esas dos
 * transiciones no comprobaban nada: la autora quitaba con un clic la
 * validación que otra persona puso, o revertía su rechazo sin cambiar una
 * letra (pruebas 2 y 3 de `capacidades-http.test.ts`).
 *
 * Retira un dictamen quien podría darlo —ni la autora ni la última editora—,
 * y además quien lo puso, que retira lo suyo. Esa segunda rama sólo se nota en
 * las filas anteriores al control, selladas por su propia autora: quitarse la
 * validación que una misma se dio deja la capacidad MENOS validada, que es
 * hacia donde empuja la regla.
 *
 * Lo que la autora SÍ puede hacer con un rechazo: corregir el contenido. Un
 * cambio real devuelve la capacidad a `declarada` (I-13) y lo deja escrito en
 * la bitácora con su código; lo que no puede es desdecir a quien dictaminó sin
 * tocar el texto.
 */
const esDictamen = (estado: unknown): estado is "validada" | "rechazada" =>
  estado === "validada" || estado === "rechazada";

const impedimentoParaRetirarDictamen = (fila: Row, yo: string): Impedimento | null => {
  if (fila.validated_by && String(fila.validated_by) === yo) return null;
  return impedimentoParaDictaminar(fila, yo);
};

/**
 * Quién queda, entre las gestoras de la universidad, que pueda retirar este
 * dictamen —además de quien pregunta, que no puede—. Se pregunta para no mandar
 * a nadie a quien tampoco puede (H-10 del CONTRA): «que la quite otra persona
 * gestora» era mentira cuando la única otra era la autora.
 *
 *   · `quienDictamino`: sigue siendo gestora activa. Puede haber dejado de
 *     serlo, y entonces nombrarla es mandar a una puerta cerrada.
 *   · `otra`: alguien que no la registró, no la editó por última vez ni la
 *     selló. Sin autora no hay «otra»: sólo retira quien dictaminó (I-14).
 */
const quienPuedeRetirarElDictamen = (
  fila: Row,
  gestoras: ReadonlySet<string>,
): { quienDictamino: boolean; otra: boolean } => {
  const autora = fila.created_by ? String(fila.created_by) : null;
  const editora = ultimaEditora(fila);
  const selladora = fila.validated_by ? String(fila.validated_by) : null;
  let otra = false;
  if (autora !== null) {
    for (const gestora of gestoras) {
      if (gestora !== autora && gestora !== editora && gestora !== selladora) {
        otra = true;
        break;
      }
    }
  }
  return { quienDictamino: selladora !== null && gestoras.has(selladora), otra };
};

/**
 * Qué pasó y un paso que EXISTA. Dos correcciones del CONTRA (H-10):
 *
 *   (a) decía «puede quitarla quien la validó u otra persona gestora de tu
 *       universidad» a la última editora de una capacidad que otra registró:
 *       la única «otra» era la autora, que tampoco puede. Ahora se nombra sólo
 *       a quien de verdad puede, y si no queda nadie, se dice;
 *   (b) sin autora decía «sólo puede quitarla quien la puso», y no es verdad:
 *       cualquier gestora la devuelve a «declarada» editando su contenido.
 *
 * El paso que siempre existe es ése: un cambio real anula el dictamen (I-13).
 * No se promete lo que venga después: que «otra persona podrá validarla»
 * depende de cuántas gestoras queden, y sin autora no se valida (I-14).
 */
const motivoDeNoRetirarDictamen = (
  dictamen: "validada" | "rechazada",
  impedimento: Impedimento,
  quien: { quienDictamino: boolean; otra: boolean },
): string => {
  const esValidacion = dictamen === "validada";
  const nombres: string[] = [];
  if (quien.quienDictamino) nombres.push(esValidacion ? "quien la validó" : "quien la rechazó");
  if (quien.otra) nombres.push("una persona gestora que no la haya registrado ni editado por última vez");
  const verbo = esValidacion ? "Puede quitarla" : "Puede retirarlo";
  const quienPuede =
    nombres.length > 0
      ? `${verbo} ${nombres.join(", o ")}.`
      : esValidacion
        ? "Hoy no queda en tu universidad nadie que pueda quitarla."
        : "Hoy no queda en tu universidad nadie que pueda retirarlo.";
  const editar = esValidacion
    ? "Si lo que cambió es el contenido, edítala: al guardar un cambio vuelve a «declarada»."
    : "Si corriges su contenido, edítala y guárdala: con un cambio vuelve a «declarada».";

  if (impedimento === "sin_autora") {
    const quePaso = esValidacion
      ? "No consta quién registró esta capacidad, así que no se puede comprobar que quite su validación una persona distinta de quien la escribió."
      : "No consta quién registró esta capacidad, así que no se puede comprobar que retire su rechazo una persona distinta de quien la escribió.";
    // Sin autora no se nombra a «nadie»: el paso de editar basta y existe.
    return quien.quienDictamino ? `${quePaso} ${quienPuede} ${editar}` : `${quePaso} ${editar}`;
  }

  const deQuien =
    impedimento === "es_la_autora"
      ? "una capacidad que registraste tú"
      : "una capacidad cuyo contenido editaste tú por última vez";
  const quePaso = esValidacion
    ? `No puedes quitar la validación que otra persona puso a ${deQuien}.`
    : `No puedes revertir el rechazo que otra persona puso a ${deQuien}.`;
  return `${quePaso} ${quienPuede} ${editar}`;
};

/**
 * RF-006, el control del módulo. `person.full_name` es CL-2 y `membership.*`
 * revela afiliación laboral (`data/privacidad.md`), así que una capacidad de
 * persona vista desde otra organización diría «esta persona identificada trabaja
 * ahí y sabe de esto». Eso convierte una búsqueda de capacidades en un
 * directorio de personas de otras instituciones, que es justo lo que el
 * requisito manda separar.
 *
 * Fuera de la propia organización se devuelve la capacidad y NO la persona. Ni
 * el nombre ni el identificador: un uuid estable es reidentificable en cuanto
 * aparece en dos búsquedas, y quien lo tenga puede correlacionar.
 *
 * `person` NO está bajo RLS —es el plano de identidad global, ADR-045—, así que
 * esto no lo impide la base: lo impide esta función, y por eso tiene prueba por
 * los dos lados.
 */
/** Quién mira, con lo que hace falta para decidir qué puede hacer sobre una fila. */
interface QuienMira {
  organizacion: string;
  yo: string;
  /**
   * El 403 que el guard le dará a CUALQUIER escritura de capacidades, si su rol
   * o el tipo de su organización no las mantienen; `null` si sí. Va primero, y
   * manda sobre todo lo demás.
   */
  motivoDeNoMantener: string | null;
  /** Vacío si no hizo falta consultarlo: ver `proyectarParaQuienMira`. */
  gestoras: ReadonlySet<string>;
}

type LoQuePuede = Pick<
  CapacidadVisible,
  "puedeValidar" | "motivoNoPuedeValidar" | "puedeRetirarDictamen" | "motivoNoPuedeRetirarDictamen"
>;

/**
 * Qué puede hacer quien mira sobre ESTA capacidad, y por qué no.
 *
 * Tiene que ser la decisión que tomaría `PATCH /capabilities/:id/validation`,
 * entera, y esa decisión tiene DOS escalones:
 *
 *   1. el guard (`capability.update`): rol y tipo de organización. Si no pasa,
 *      el servidor responde 403 antes de mirar la fila, da igual quién la
 *      registró o quién la selló;
 *   2. `validarCapacidad`: el control de dos personas, sobre la fila.
 *
 * Hasta el 13-10-2026 esto sólo miraba el segundo. H-1 del CONTRA: a la
 * representante de una empresa que había sellado su propia capacidad se le
 * decía `puedeRetirarDictamen: true` —es su sello—, y el guard le negaba la
 * escritura; y a un rol que sólo lee dentro de una universidad se le decía
 * `puedeValidar: true` sobre lo que no había registrado.
 *
 * Los motivos van AQUÍ y no sólo en el 403: con el botón deshabilitado nadie
 * llega a provocar el error, así que es el único sitio donde se leen. Sobre lo
 * ajeno no hay nada que dictaminar ni motivo que dar.
 */
const loQuePuedeQuienMira = (fila: Row, propia: boolean, quien: QuienMira): LoQuePuede => {
  if (!propia) {
    return {
      puedeValidar: false,
      motivoNoPuedeValidar: null,
      puedeRetirarDictamen: false,
      motivoNoPuedeRetirarDictamen: null,
    };
  }
  // Sólo hay dictamen que retirar si la capacidad está validada o rechazada.
  const dictamen = esDictamen(fila.validation_status) ? fila.validation_status : null;

  // Escalón 1: el guard. El motivo es su misma frase.
  if (quien.motivoDeNoMantener !== null) {
    return {
      puedeValidar: false,
      motivoNoPuedeValidar: quien.motivoDeNoMantener,
      puedeRetirarDictamen: false,
      motivoNoPuedeRetirarDictamen: dictamen ? quien.motivoDeNoMantener : null,
    };
  }

  // Escalón 2: el control de dos personas.
  const impedimento = impedimentoParaDictaminar(fila, quien.yo);
  const impedimentoRetirar = dictamen ? impedimentoParaRetirarDictamen(fila, quien.yo) : null;
  return {
    puedeValidar: impedimento === null,
    motivoNoPuedeValidar: impedimento
      ? motivoDeNoDictaminar(impedimento, hayOtraQuePuedaDictaminar(fila, quien.gestoras))
      : null,
    puedeRetirarDictamen: dictamen !== null && impedimentoRetirar === null,
    motivoNoPuedeRetirarDictamen:
      dictamen && impedimentoRetirar
        ? motivoDeNoRetirarDictamen(
            dictamen,
            impedimentoRetirar,
            quienPuedeRetirarElDictamen(fila, quien.gestoras),
          )
        : null,
  };
};

/**
 * ¿Hay que saber quién más es gestora para redactar el motivo de esta fila?
 * Sí cuando quien mira no puede dictaminar por haberla registrado o editado
 * («tiene que hacerlo otra persona», o no queda otra: P3b), y sí cuando no
 * puede retirar un dictamen (a quién se nombra: H-10). El de «sin autora» al
 * validar no nombra a nadie.
 */
const elMotivoNombraAOtras = (fila: Row, yo: string): boolean => {
  const impedimento = impedimentoParaDictaminar(fila, yo);
  if (impedimento !== null && impedimento !== "sin_autora") return true;
  return esDictamen(fila.validation_status) && impedimentoParaRetirarDictamen(fila, yo) !== null;
};

const proyectar = (fila: Row, quien: QuienMira): CapacidadVisible => {
  const propia = String(fila.organization_id) === quien.organizacion;
  const { puedeValidar, motivoNoPuedeValidar, puedeRetirarDictamen, motivoNoPuedeRetirarDictamen } =
    loQuePuedeQuienMira(fila, propia, quien);

  // `created_by`, `last_edited_by` y `validated_by` NO salen: son personas, y
  // lo que la pantalla necesita saber es qué puede hacer quien mira, no quién
  // hizo qué (eso lo sirve la bitácora, a quien administra).
  return {
    id: String(fila.id),
    organizationId: String(fila.organization_id),
    organizationName: (fila.legal_name as string) ?? null,
    subjectType: String(fila.subject_type),
    subjectUnit: (fila.subject_unit as string) ?? null,
    personName: propia ? ((fila.full_name as string) ?? null) : null,
    ...(propia && fila.subject_person_id
      ? { personId: String(fila.subject_person_id) }
      : {}),
    title: String(fila.title),
    description: (fila.description as string) ?? null,
    taxonomyId: (fila.taxonomy_id as string) ?? null,
    taxonomyLabel: (fila.taxonomy_label as string) ?? null,
    validationStatus: String(fila.validation_status),
    visibility: String(fila.visibility),
    availability: (fila.availability as string) ?? null,
    ownedByMe: propia,
    puedeValidar,
    motivoNoPuedeValidar,
    puedeRetirarDictamen,
    motivoNoPuedeRetirarDictamen,
    createdAt: fila.created_at,
  };
};

/**
 * Proyecta las filas para quien mira.
 *
 * Lo primero es preguntar lo que pregunta el guard —¿este rol, en este tipo de
 * organización, mantiene capacidades?— con su misma función. Si no, no hay
 * nada más que decidir ni que consultar: todas sus filas llevan esa frase.
 *
 * La lista de gestoras sólo hace falta para redactar un motivo —el de «tiene
 * que hacerlo otra persona»—, así que se consulta UNA vez por petición y sólo
 * si alguna fila propia lo necesita. Fuera de una universidad no se consulta
 * nunca: allí no hay gestoras de las que hablar.
 */
const proyectarParaQuienMira = async (
  t: Tx,
  ctx: RequestContext,
  filas: Row[],
): Promise<CapacidadVisible[]> => {
  const organizacion = ctx.organizationId!;
  const yo = String(ctx.identityId);
  const noMantiene = impedimentoParaMantenerCapacidades(ctx);
  const motivoDeNoMantener = noMantiene ? mensajeDeNoMantenerCapacidades(noMantiene) : null;

  const hayMotivoQueRedactar =
    motivoDeNoMantener === null &&
    filas.some((f) => String(f.organization_id) === organizacion && elMotivoNombraAOtras(f, yo));
  const gestoras = hayMotivoQueRedactar ? await gestorasDeLaUniversidad(t, ctx) : new Set<string>();
  const quien: QuienMira = { organizacion, yo, motivoDeNoMantener, gestoras };
  return filas.map((f) => proyectar(f, quien));
};

/**
 * Lee una capacidad y exige que sea de la organización activa. NO basta con que
 * la consulta devuelva fila: la política de lectura del ecosistema deja ver las
 * ajenas, y un UPDATE sobre una de ellas afecta cero filas sin dar error.
 */
const exigirPropia = async (
  t: Tx,
  ctx: RequestContext,
  id: string,
  forUpdate = false,
): Promise<Row> => {
  // Un id malformado no puede existir, y tiene que responder lo MISMO que uno
  // ajeno: si el 500 de PostgreSQL —«invalid input syntax for type uuid»—
  // llegara al cliente, la forma del error ya diría si el uuid es real (B3 §33).
  if (!isUuid(id)) noEncontrada();
  const sql = forUpdate
    ? `SELECT * FROM capability WHERE id = $1 FOR UPDATE`
    : `SELECT * FROM capability WHERE id = $1`;
  const fila = rows(await t.query(sql, [id]))[0];
  if (!fila || String(fila.organization_id) !== ctx.organizationId) {
    // Ajena e inexistente responden igual: quien no puede tocarla tampoco tiene
    // por qué saber que existe (B3 §33).
    noEncontrada();
  }
  return fila!;
};

/** RF-001. Nace `declarada` e `institucional`: los dos DEFAULT del DDL. */
export const crearCapacidad = async (
  tx: Tx,
  ctx: RequestContext,
  input: CapacidadInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const title = String(input.title ?? "").trim();
    if (!title) validacion("La capacidad necesita un título.");

    const tipo = String(input.subjectType ?? "");
    if (!(TIPOS_DE_SUJETO as readonly string[]).includes(tipo)) {
      validacion(`Tipo de sujeto inválido. Válidos: ${TIPOS_DE_SUJETO.join(", ")}.`);
    }
    // Se comprueba aquí, y no se deja al CHECK, para responder 400 con un
    // mensaje útil en vez de un 500 con el nombre de la restricción dentro.
    if (tipo === "persona" && !input.subjectPersonId) {
      validacion("Una capacidad de persona necesita indicar de quién es.");
    }
    if (tipo === "unidad" && !String(input.subjectUnit ?? "").trim()) {
      validacion("Una capacidad de unidad necesita el nombre de la unidad.");
    }

    /**
     * RF-006 por el lado de la ESCRITURA, que es el que faltaba.
     *
     * El recorte de `proyectar` decide por `capability.organization_id`: si la
     * fila es tuya, el nombre sale. Sin esta comprobación bastaba con apuntar
     * `subjectPersonId` a alguien de OTRA organización para que la fila fuera
     * tuya y el nombre —CL-2— saliera en la respuesta. `person` no está bajo
     * RLS (ADR-045), así que la base no lo impide: lo impide esto.
     *
     * Persona inexistente y persona ajena responden IGUAL. Si el error
     * distinguiera, esta ruta sería un oráculo que confirma uuids de personas.
     */
    if (tipo === "persona") {
      const personId = String(input.subjectPersonId);
      const suya =
        isUuid(personId) &&
        rows(
          await t.query(
            `SELECT 1
               FROM vt_identity vi
               JOIN membership m ON m.vt_identity_id = vi.id
              WHERE vi.person_id = $1
                AND m.organization_id = $2
                AND m.status = 'active'
              LIMIT 1`,
            [personId, ctx.organizationId],
          ),
        ).length > 0;
      if (!suya) {
        validacion(
          "Sólo puedes registrar capacidades de personas de tu organización activa.",
        );
      }
    }

    // El FK reventaba con el nombre de la restricción dentro y salía como 500.
    if (input.taxonomyId) {
      const existe =
        isUuid(input.taxonomyId) &&
        rows(
          await t.query(`SELECT 1 FROM capability_taxonomy WHERE id = $1`, [input.taxonomyId]),
        ).length > 0;
      if (!existe) validacion("Esa categoría de la taxonomía no existe.");
    }

    // Quien registra escribió el contenido: es también su última editora (0091).
    const fila = rows(
      await t.query(
        `INSERT INTO capability
           (organization_id, created_by, last_edited_by, subject_type, subject_person_id, subject_unit,
            title, description, taxonomy_id, availability)
         VALUES ($1, $2, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING *`,
        [
          ctx.organizationId, // de ctx, nunca del input
          ctx.identityId,
          tipo,
          tipo === "persona" ? input.subjectPersonId : null,
          tipo === "unidad" ? String(input.subjectUnit).trim() : null,
          title,
          input.description ?? null,
          input.taxonomyId ?? null,
          input.availability ?? null,
        ],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "CapabilityCreated",
      subjectType: "capability",
      subjectId: String(fila?.id ?? ""),
    });
    return fila!;
  });

/**
 * RF-003. Busca en la organización propia y en lo que el ecosistema comparte:
 * las dos políticas de RLS hacen el filtro, no un `WHERE` que alguien pueda
 * olvidar. `onlyMine` acota a lo propio cuando quien busca administra su casa.
 */
/*
 * El MISMO WHERE para contar y para buscar, construido una sola vez.
 *
 * Si se separan, la pantalla dice «se muestran 100 de 400» con un filtro que
 * solo casa 120, y quien lo lea concluira que hay 280 escondidas que no
 * existen. Un total que miente es peor que ningun total.
 */
const dondeDeCapacidad = (
  ctx: RequestContext,
  filtros: FiltrosDeCapacidad,
): { donde: string; params: unknown[] } => {
  const condiciones: string[] = [];
  const params: unknown[] = [];

  const empujar = (sql: (n: number) => string, valor: unknown) => {
    params.push(valor);
    condiciones.push(sql(params.length));
  };

  if (filtros.onlyMine) empujar((n) => `c.organization_id = $${n}`, ctx.organizationId);

  if (filtros.validationStatus) {
    if (!(ESTADOS_DE_VALIDACION as readonly string[]).includes(filtros.validationStatus)) {
      // 400 y no lista vacía: una lista vacía esconde la errata de quien llama.
      validacion(
        `Estado de validación inválido. Válidos: ${ESTADOS_DE_VALIDACION.join(", ")}.`,
      );
    }
    empujar((n) => `c.validation_status = $${n}`, filtros.validationStatus);
  }

  if (filtros.subjectType) {
    if (!(TIPOS_DE_SUJETO as readonly string[]).includes(filtros.subjectType)) {
      validacion(`Tipo de sujeto inválido. Válidos: ${TIPOS_DE_SUJETO.join(", ")}.`);
    }
    empujar((n) => `c.subject_type = $${n}`, filtros.subjectType);
  }

  if (filtros.taxonomyId) {
    // Mismo motivo que los otros filtros: un valor que la columna no puede
    // contener es un 400 con su mensaje, no un 500 con el texto del driver.
    if (!isUuid(filtros.taxonomyId)) {
      validacion("La categoría se filtra por su identificador, y ése no lo es.");
    }
    empujar((n) => `c.taxonomy_id = $${n}`, filtros.taxonomyId);
  }

  // Parámetro, siempre. Aquí RLS no acota al tenant: no hay red debajo.
  //
  // Y escapado: `%` y `_` son comodines de ILIKE, no texto. Sin esto, `?q=%`
  // devolvía la tabla entera —medido el 05-09-2026, siete filas— y buscar
  // «100% en secado» traía cualquier cosa con «100» delante. Lo que se escribe
  // en una caja de búsqueda es texto; el patrón lo pone la aplicación.
  if (filtros.q) {
    const literal = filtros.q.replace(/[\\%_]/g, (c) => `\\${c}`);
    empujar(
      (n) => `(c.title ILIKE $${n} ESCAPE '\\' OR c.description ILIKE $${n} ESCAPE '\\')`,
      `%${literal}%`,
    );
  }

  return {
    donde: condiciones.length > 0 ? ` WHERE ${condiciones.join(" AND ")}` : "",
    params,
  };
};

/** Cuantas casan EN TOTAL, con el filtro puesto. */
export const contarCapacidades = async (
  tx: Tx,
  ctx: RequestContext,
  filtros: FiltrosDeCapacidad = {},
): Promise<number> => {
  const { donde, params } = dondeDeCapacidad(ctx, filtros);
  return withTenantContext(tx, ctx, async (t) => {
    const fila = rows(
      await t.query(
        `SELECT count(*)::int AS n
           FROM capability c
           JOIN organization o        ON o.id = c.organization_id
           LEFT JOIN person p         ON p.id = c.subject_person_id
           LEFT JOIN capability_taxonomy tx ON tx.id = c.taxonomy_id
         ${donde}`,
        params,
      ),
    )[0] as { n?: number } | undefined;
    return Number(fila?.n ?? 0);
  });
};

/*
 * Acotado desde el 12-09-2026. El frontend YA mandaba `limit` via `conTope` y
 * este endpoint lo IGNORABA: la pantalla creia estar acotando y no lo estaba.
 */
export const buscarCapacidades = async (
  tx: Tx,
  ctx: RequestContext,
  filtros: FiltrosDeCapacidad = {},
  opciones: { limite: number; desplazamiento: number } = { limite: 100, desplazamiento: 0 },
): Promise<CapacidadVisible[]> => {
  const { donde, params } = dondeDeCapacidad(ctx, filtros);

  return withTenantContext(tx, ctx, async (t) => {
    const filas = rows(
      await t.query(
        `SELECT c.*, o.legal_name, p.full_name, tx.label AS taxonomy_label
           FROM capability c
           JOIN organization o        ON o.id = c.organization_id
           LEFT JOIN person p         ON p.id = c.subject_person_id
           LEFT JOIN capability_taxonomy tx ON tx.id = c.taxonomy_id
         ${donde}
          -- El desempate por id NO es adorno: sin el, un ORDER BY sobre una
          -- columna con repetidos mas OFFSET puede devolver una fila DOS veces
          -- en paginas distintas y saltarse otra por completo. PostgreSQL no
          -- promete un orden estable entre filas empatadas, y empatan a menudo:
          -- varias creadas en la misma importacion comparten created_at.
          ORDER BY o.legal_name, c.title, c.id
           LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, opciones.limite, opciones.desplazamiento],
      ),
    );
    // El nombre se recorta AQUÍ, después de traerlo: la consulta lo necesita
    // para la organización propia y no puede saber por fila si toca.
    return proyectarParaQuienMira(t, ctx, filas);
  });
};

export const obtenerCapacidad = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<CapacidadVisible> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!isUuid(id)) noEncontrada();
    const fila = rows(
      await t.query(
        `SELECT c.*, o.legal_name, p.full_name, tx.label AS taxonomy_label
           FROM capability c
           JOIN organization o        ON o.id = c.organization_id
           LEFT JOIN person p         ON p.id = c.subject_person_id
           LEFT JOIN capability_taxonomy tx ON tx.id = c.taxonomy_id
          WHERE c.id = $1`,
        [id],
      ),
    )[0];
    if (!fila) noEncontrada();
    return (await proyectarParaQuienMira(t, ctx, [fila!]))[0]!;
  });

/** RF-005. Validar deja constancia de quién y cuándo; el CHECK lo exige. */
export const validarCapacidad = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  estado: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!(ESTADOS_DE_VALIDACION as readonly string[]).includes(estado)) {
      validacion(
        `Estado de validación inválido. Válidos: ${ESTADOS_DE_VALIDACION.join(", ")}.`,
      );
    }
    /*
     * Con la fila BLOQUEADA, como hace `actualizarCapacidad`. La decisión de
     * abajo depende de quién escribió el contenido y de qué dictamen hay; leída
     * sin bloqueo, una edición en curso de la misma persona queda fuera de la
     * foto: el control pasa con el texto anterior y el UPDATE se aplica sobre
     * el nuevo. Reproducido el 13-10-2026 («expected 200 to be 403»): quien
     * acababa de reescribir la capacidad sellaba su propio texto.
     */
    const cap = await exigirPropia(t, ctx, id, true);

    const yo = String(ctx.identityId);
    const sella = estado === "validada" || estado === "rechazada";
    if (sella) {
      // Validar o rechazar es dictaminar: ni quien la registró ni quien editó
      // su contenido por última vez (403), ni nadie si no consta autora (I-14).
      const impedimento = impedimentoParaDictaminar(cap, yo);
      if (impedimento) {
        // Sólo al negar se mira quién más hay: es lo que decide si el paso es
        // «que lo haga otra persona» o «que la plataforma incorpore a otra».
        const hayOtra =
          impedimento === "sin_autora" ||
          hayOtraQuePuedaDictaminar(cap, await gestorasDeLaUniversidad(t, ctx));
        prohibido(motivoDeNoDictaminar(impedimento, hayOtra));
      }
    } else if (esDictamen(cap.validation_status)) {
      // `declarada` o `en_revision` sobre una validada o rechazada: se borra el
      // sello de quien dictaminó. Lo retira quien podría darlo, o quien lo puso.
      const impedimento = impedimentoParaRetirarDictamen(cap, yo);
      if (impedimento) {
        prohibido(
          motivoDeNoRetirarDictamen(
            cap.validation_status,
            impedimento,
            quienPuedeRetirarElDictamen(cap, await gestorasDeLaUniversidad(t, ctx)),
          ),
        );
      }
    }

    const fila = rows(
      await t.query(
        `UPDATE capability
            SET validation_status = $2,
                validated_at = CASE WHEN $3 THEN now() ELSE NULL END,
                validated_by = CASE WHEN $3 THEN $4::uuid ELSE NULL END,
                updated_at = now()
          WHERE id = $1
        RETURNING *`,
        [id, estado, sella, ctx.identityId],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "CapabilityValidationChanged",
      subjectType: "capability",
      subjectId: id,
      detail: { disposition: estado },
    });
    return fila!;
  });

/**
 * El valor de un campo de texto tal como se compara: recortado, y vacío es
 * «no hay». Sirve para los dos lados —lo que llega y lo que ya estaba— porque
 * `crearCapacidad` guarda la descripción sin recortar: comparar el valor
 * recortado contra el guardado daría por distinto lo que nadie cambió.
 */
const comparable = (valor: unknown): string | null => {
  if (valor === null || valor === undefined) return null;
  const texto = String(valor).trim();
  return texto ? texto : null;
};

/** Un uuid se compara sin mayúsculas: la base lo devuelve en minúsculas. */
const uuidComparable = (valor: unknown): string | null => comparable(valor)?.toLowerCase() ?? null;

/**
 * Qué deja atrás una edición que cambia de verdad el contenido (I-13, tal como
 * la dejó el concilio del 09-10-2026). El código va a `audit_event.detail`:
 * es lo único que conserva que hubo un sello y que se anuló, porque la fila
 * vuelve a `declarada` sin rastro (`data/privacidad.md` §2.2: códigos, no texto).
 *
 *   validada | rechazada → `sello_anulado`     había firma de alguien sobre un
 *                                              texto que ya no es el que vio
 *   en_revision          → `revision_anulada`  se había pedido revisión de otro
 *                                              texto; no había sello que anular
 */
export const CODIGO_DE_ANULACION = {
  validada: "sello_anulado",
  rechazada: "sello_anulado",
  en_revision: "revision_anulada",
} as const;
export type EstadoAnulable = keyof typeof CODIGO_DE_ANULACION;
export type CodigoDeAnulacion = (typeof CODIGO_DE_ANULACION)[EstadoAnulable];

const estadoQueSeAnula = (estado: unknown): EstadoAnulable | null =>
  Object.prototype.hasOwnProperty.call(CODIGO_DE_ANULACION, String(estado))
    ? (String(estado) as EstadoAnulable)
    : null;

/**
 * Lo que devuelve una edición: la fila como quedó y QUÉ ANULÓ.
 *
 * `validacionAnulada` es el mismo código que se escribe en la bitácora, o
 * `null` si la edición no anuló nada (era `declarada`, o no difería ningún
 * valor y no se escribió). Sale en la respuesta de `PATCH /capabilities/:id`
 * para que la pantalla pueda decir «tu edición anuló la validación» sin
 * deducirlo: comparando el estado que cargó con el que recibe no lo ve cuando
 * alguien valida entre la carga y el guardado —los dos son `declarada`—, que es
 * justo cuando la persona menos se lo espera. Sólo el servidor, con la fila
 * bloqueada, sabe qué había.
 */
export interface EdicionDeCapacidad {
  fila: Row;
  validacionAnulada: CodigoDeAnulacion | null;
}

/**
 * #344 (Punto 2): Edición de una capacidad propia desde su fila.
 * Permite cambiar título, descripción, tipo de sujeto (organización/unidad), unidad,
 * categoría de taxonomía y disponibilidad.
 */
export const actualizarCapacidad = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: CapacidadEdicionInput,
): Promise<EdicionDeCapacidad> =>
  withTenantContext(tx, ctx, async (t) => {
    // M6: Lectura con FOR UPDATE dentro de la transacción
    const previa = await exigirPropia(t, ctx, id, true);

    // B5: PATCH {} no escribe ni audita
    const campos = [
      "title",
      "description",
      "subjectType",
      "subjectUnit",
      "taxonomyId",
      "availability",
    ] as const;
    const algunoPresente = campos.some((k) => input[k] !== undefined);
    if (!algunoPresente) {
      return { fila: previa, validacionAnulada: null };
    }

    let nuevoTitulo: string = String(previa.title ?? "");
    if (input.title !== undefined) {
      if (typeof input.title !== "string") {
        validacion("El título de la capacidad debe ser texto.");
      }
      nuevoTitulo = input.title.trim();
      if (!nuevoTitulo) validacion("La capacidad necesita un título.");
      if (nuevoTitulo.length > 300) {
        validacion("El título de la capacidad no puede superar los 300 caracteres.");
      }
    }

    let nuevoTipo = previa.subject_type;
    if (input.subjectType !== undefined) {
      nuevoTipo = String(input.subjectType ?? "");
      if (!(TIPOS_DE_SUJETO as readonly string[]).includes(nuevoTipo as any)) {
        validacion(`Tipo de sujeto inválido. Válidos: ${TIPOS_DE_SUJETO.join(", ")}.`);
      }
    }

    // El CHECK capability_sujeto_coherente exige:
    // (subject_type = 'persona') = (subject_person_id IS NOT NULL)
    // (subject_type = 'unidad')  = (subject_unit IS NOT NULL)
    let nuevaPersonaId: string | null = null;
    let nuevaUnidad: string | null = null;
    if (nuevoTipo === "persona") {
      nuevaPersonaId = previa.subject_person_id ? String(previa.subject_person_id) : null;
      // M2: PATCH subjectType="persona" sobre no persona da 400
      if (!nuevaPersonaId) {
        validacion(
          "No se puede cambiar el tipo a persona en una capacidad que no fue creada para una persona. Registra una nueva capacidad de persona.",
        );
      }
    } else if (nuevoTipo === "unidad") {
      if (input.subjectUnit !== undefined) {
        if (input.subjectUnit !== null && typeof input.subjectUnit !== "string") {
          validacion("El nombre de la unidad debe ser texto.");
        }
        nuevaUnidad = String(input.subjectUnit ?? "").trim();
      } else {
        nuevaUnidad = previa.subject_unit ? String(previa.subject_unit).trim() : null;
      }
      if (!nuevaUnidad) {
        validacion("Una capacidad de unidad necesita el nombre de la unidad.");
      }
      if (nuevaUnidad && nuevaUnidad.length > 255) {
        validacion("El nombre de la unidad no puede superar los 255 caracteres.");
      }
    }

    let nuevaTaxonomia = previa.taxonomy_id;
    if (input.taxonomyId !== undefined) {
      if (input.taxonomyId === null || input.taxonomyId === "") {
        nuevaTaxonomia = null;
      } else {
        if (!isUuid(input.taxonomyId)) {
          validacion("La categoría de la taxonomía debe ser un identificador válido.");
        }
        const existe =
          rows(
            await t.query(`SELECT 1 FROM capability_taxonomy WHERE id = $1`, [input.taxonomyId]),
          ).length > 0;
        if (!existe) validacion("Esa categoría de la taxonomía no existe.");
        nuevaTaxonomia = input.taxonomyId;
      }
    }

    let nuevaDescripcion = previa.description;
    if (input.description !== undefined) {
      if (input.description !== null) {
        if (typeof input.description !== "string") {
          validacion("La descripción de la capacidad debe ser texto.");
        }
        if (input.description.length > 5000) {
          validacion("La descripción de la capacidad no puede superar los 5000 caracteres.");
        }
      }
      // M1: Si viene null o string vacío, vaciar la descripción
      nuevaDescripcion = (input.description && input.description.trim()) ? input.description.trim() : null;
    }

    let nuevaDisponibilidad = previa.availability;
    if (input.availability !== undefined) {
      if (input.availability !== null) {
        if (typeof input.availability !== "string") {
          validacion("La disponibilidad debe ser texto.");
        }
        if (input.availability.length > 500) {
          validacion("La disponibilidad no puede superar los 500 caracteres.");
        }
      }
      nuevaDisponibilidad = (input.availability && input.availability.trim()) ? input.availability.trim() : null;
    }

    /*
     * ¿Difiere de verdad algún valor? (I-13, concilio del 09-10-2026, P1.)
     *
     * La página de edición envía SIEMPRE sus cinco campos, cambie algo o no.
     * Hasta hoy bastaba con que un campo viniera para reiniciar el estado: abrir
     * una capacidad validada y pulsar «Guardar» le quitaba el sello. Se compara
     * valor a valor, ya normalizado por los dos lados, y si ninguno difiere no
     * se escribe NADA —ni la fila ni la bitácora—, igual que con `PATCH {}`:
     * guardar sin cambiar nada no es editar.
     *
     * La fila está bloqueada desde `exigirPropia(…, true)`: lo que se compara
     * es lo que hay, no lo que había cuando alguien abrió la página.
     */
    const difiere =
      comparable(nuevoTitulo) !== comparable(previa.title) ||
      comparable(nuevaDescripcion) !== comparable(previa.description) ||
      String(nuevoTipo) !== String(previa.subject_type) ||
      uuidComparable(nuevaPersonaId) !== uuidComparable(previa.subject_person_id) ||
      comparable(nuevaUnidad) !== comparable(previa.subject_unit) ||
      uuidComparable(nuevaTaxonomia) !== uuidComparable(previa.taxonomy_id) ||
      comparable(nuevaDisponibilidad) !== comparable(previa.availability);
    if (!difiere) {
      return { fila: previa, validacionAnulada: null };
    }

    /*
     * Un cambio real deja la capacidad `declarada` y sin sello, venga de donde
     * venga: de `validada` o `rechazada` (la firma era sobre otro texto) y
     * también de `en_revision` (la revisión se pidió sobre otro texto).
     * `capability_validacion_coherente` exige que estado y sello vayan juntos.
     */
    const anulado = estadoQueSeAnula(previa.validation_status);
    const fila = rows(
      await t.query(
        `UPDATE capability
            SET title = $2,
                description = $3,
                subject_type = $4,
                subject_person_id = $5,
                subject_unit = $6,
                taxonomy_id = $7,
                availability = $8,
                validation_status = 'declarada',
                validated_at = NULL,
                validated_by = NULL,
                last_edited_by = $9,
                updated_at = now()
          WHERE id = $1
        RETURNING *`,
        [
          id,
          nuevoTitulo,
          nuevaDescripcion,
          nuevoTipo,
          nuevaPersonaId,
          nuevaUnidad,
          nuevaTaxonomia,
          nuevaDisponibilidad,
          // Quien cambia un valor pasa a ser quien escribió el contenido, y ya
          // no lo dictamina. Sólo aquí y al registrar: ver el control de dos
          // personas, arriba.
          ctx.identityId,
        ],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "CapabilityUpdated",
      subjectType: "capability",
      subjectId: id,
      // Sólo códigos: de qué estado salió y por qué. Quién y cuándo ya los lleva
      // el evento; quién había sellado está en su `CapabilityValidationChanged`.
      ...(anulado
        ? { detail: { code: CODIGO_DE_ANULACION[anulado], from: anulado, to: "declarada" } }
        : {}),
    });
    // El MISMO código que acaba de quedar en la bitácora, no uno recalculado.
    return { fila: fila!, validacionAnulada: anulado ? CODIGO_DE_ANULACION[anulado] : null };
  });

/** RF-007. Compartir con el ecosistema es un acto explícito, no un default. */
export const cambiarVisibilidad = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  visibilidad: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!(VISIBILIDADES as readonly string[]).includes(visibilidad)) {
      // «regional» merece su propio mensaje: no es una errata de quien llama,
      // es un nivel que el requisito pide y que hoy no se puede imponer. Un 400
      // mudo haría pensar que se escribió mal.
      if (visibilidad === "regional") {
        validacion(
          "La visibilidad regional todavía no existe: hace falta definir qué " +
            "organizaciones comparten región antes de poder limitarla a eso. " +
            "Usa «institucional» o «ecosistema».",
        );
      }
      validacion(`Visibilidad inválida. Válidas: ${VISIBILIDADES.join(", ")}.`);
    }
    await exigirPropia(t, ctx, id);

    const fila = rows(
      await t.query(
        `UPDATE capability SET visibility = $2, updated_at = now()
          WHERE id = $1 RETURNING *`,
        [id, visibilidad],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "CapabilityVisibilityChanged",
      subjectType: "capability",
      subjectId: id,
      detail: { disposition: visibilidad },
    });
    return fila!;
  });
