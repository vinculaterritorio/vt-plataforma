/**
 * Servicio de dominio Financiamiento — M13 (VT-M13-RF-001 a RF-013).
 * DDL: db/migrations/0018_financiamiento.sql.
 *
 * ------------------------------------------------------------------ LOS DOS P0
 *
 * RF-006 y RF-012 dicen casi lo mismo: una pre-evaluación —la haga una persona o
 * la IA— **no es una decisión**. La base ya lo impone con dos vocabularios
 * disjuntos que no se pueden cruzar. Lo que añade este archivo es **decir por
 * qué**: un 400 mudo haría pensar en una errata, cuando lo que hay es una regla,
 * y quien la topa tiene que entenderla a la primera.
 */
import type { RequestContext } from "@vt/contracts";
import {
  DomainError,
  ErrorCodes,
  MIN_ETIQUETA_ITEM_POSTULACION,
  MIN_FUNDAMENTO_PREEVALUACION,
  MIN_NOMBRE_FINANCIAMIENTO,
  TIPO_QUE_MANTIENE_EL_CATALOGO_DE_FINANCIAMIENTO,
} from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";
import { esUrlOficial, problemaDeUrlOficial, urlParaBitacora } from "../../common/url-oficial";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

/** Lo que una pre-evaluación puede concluir. Son estimaciones, no veredictos. */
export const RESULTADOS_DE_PREEVALUACION = [
  "probable",
  "improbable",
  "requiere_revision",
] as const;

/** Lo que un resultado OFICIAL puede ser. Disjunto del anterior a propósito. */
export const RESULTADOS_OFICIALES = ["adjudicado", "no_adjudicado", "desistido"] as const;

export const ORIGENES = ["manual", "ia"] as const;
export const TIPOS_DE_SUJETO = ["project", "challenge", "organization"] as const;

/** «Dudoso» es el que hace honesta la lista: sin él todo inseguro sería «cumplido». */
export const ESTADOS_DE_CRITERIO = ["cumplido", "faltante", "dudoso"] as const;

export const PAPELES_DE_PARTE = [
  "beneficiario",
  "asesor",
  "operador",
  "financiador",
] as const;

export const TIPOS_DE_FUENTE = [
  "estado",
  "regional",
  "internacional",
  "privado",
  "universidad",
] as const;

/**
 * RF-001. Quién mantiene el catálogo.
 *
 * ANX-08 hoja 4 asigna «Mantener fuentes de financiamiento» a «Product / Fomento
 * Lead»; en el modelo de roles de VT eso es la Secretaría Técnica de Ñuble, cuyo
 * rol de membresía es `gestor_regional`. Es regional y no pertenece a ninguna de
 * las organizaciones que consumen el catálogo, que es justo la propiedad que
 * hace falta: funding_source / funding_instrument / funding_call NO llevan
 * organization_id (0018) porque son comunes, y por eso mismo no puede escribir
 * en ellas una organización cualquiera.
 *
 * Vive aquí y no en `policy.guard.ts` por una razón concreta: el guard es de
 * todos los módulos y este ciclo no lo toca. La forma en que esto debería
 * consolidarse —una policy `funding.catalog.manage` con su set de roles— está
 * escrita en el informe del ciclo; mientras no exista, el control es éste y
 * está probado por los dos lados en `financiamiento-http.test.ts`.
 *
 * ROL **Y** TIPO DE ORGANIZACIÓN — #342. Hasta el 08-10-2026 esto miraba sólo
 * el rol, y el párrafo de arriba daba por hecho que `gestor_regional` ES la
 * Secretaría Técnica. No lo es: es también el rol de un organismo del Estado
 * (I-3), y antes de #333 se podía dar en cualquier organización. Medido en
 * navegador el 07-10-2026: con ese rol en una organización que no es la
 * Secretaría Técnica, `POST /funding/sources` respondía 201 y la fuente la
 * leían todas las demás. Ahora se exigen las dos cosas: el rol, y que la
 * organización del contexto sea `operador`.
 *
 * `ctx.organizationKind` lo lee el servidor de `organization.kind` al resolver
 * la sesión (session.store.ts, #333); jamás viene del cliente (ADR-026). Si
 * falta, no es la Secretaría Técnica: se deniega.
 *
 * Segunda barrera, independiente (ADR-042): la migración 0088 sólo deja
 * escribir las tres tablas con el inquilino de una organización `operador`.
 */
export const ROL_QUE_MANTIENE_EL_CATALOGO = "gestor_regional";
export const TIPO_QUE_MANTIENE_EL_CATALOGO = TIPO_QUE_MANTIENE_EL_CATALOGO_DE_FINANCIAMIENTO;

const exigirQuienMantieneElCatalogo = (ctx: RequestContext): void => {
  if (
    ctx.role !== ROL_QUE_MANTIENE_EL_CATALOGO ||
    ctx.organizationKind !== TIPO_QUE_MANTIENE_EL_CATALOGO
  ) {
    throw new DomainError(
      ErrorCodes.AUTH_FORBIDDEN,
      "El catálogo de financiamiento —fuentes, instrumentos y convocatorias— es " +
        "común a todas las organizaciones y lo mantiene la Secretaría Técnica " +
        "regional. Tu organización lo consulta y postula, no lo edita.",
    );
  }
};

/** El nombre de tabla sale de aquí, jamás de la petición. */
const TABLA_DE_SUJETO: Record<string, string> = {
  project: "project",
  challenge: "challenge",
  organization: "organization",
};

const DIA_ISO = /^\d{4}-\d{2}-\d{2}$/;

/** El 23505 de PostgreSQL es «ya existe», no «error del servidor». */
const CODIGO_SQL = (e: unknown): string =>
  typeof e === "object" && e !== null && "code" in e ? String((e as { code: unknown }).code) : "";

const enConflicto = async <T>(fn: () => Promise<T>, mensaje: string): Promise<T> => {
  try {
    return await fn();
  } catch (e) {
    if (CODIGO_SQL(e) === "23505") throw new DomainError(ErrorCodes.CONFLICT, mensaje);
    throw e;
  }
};

const exigirUrl = (url: unknown, que: string): string => {
  const v = String(url ?? "").trim();
  if (!/^https?:\/\//i.test(v)) {
    validacion(
      `${que} necesita la dirección oficial donde se publicó, empezando por ` +
        "http:// o https://. Sin fuente comprobable es un rumor, y un rumor no " +
        "se puede citar en una postulación.",
    );
  }
  // La MISMA regla que la bitácora (common/url-oficial.ts, CONTRA R1 de #314).
  const problema = problemaDeUrlOficial(v);
  if (problema) validacion(`La dirección oficial ${problema}. Corrígela y vuelve a guardar.`);
  return v;
};

/**
 * RF-003. «Cuándo se comprobó» sólo puede ser un día pasado o hoy: nadie
 * comprobó mañana. Se contrasta contra CURRENT_DATE de la base y no contra el
 * reloj del proceso, que es el mismo criterio que usa el CHECK de 0023 —el
 * control de verdad—; así los dos no pueden discrepar por zona horaria.
 */
const exigirFechaDeVerificacion = async (t: Tx, valor: unknown): Promise<string> => {
  const v = String(valor ?? "").trim();
  if (!DIA_ISO.test(v)) {
    validacion("Falta la fecha en que se comprobó la fuente, en formato AAAA-MM-DD.");
  }
  const futuro = rows(await t.query(`SELECT ($1::date > CURRENT_DATE) AS futuro`, [v]))[0];
  if (futuro?.futuro === true) {
    validacion(
      `«${v}» está en el futuro: nadie comprobó mañana. La fecha de verificación ` +
        "dice cuándo alguien fue a mirar la página oficial, así que todavía no " +
        "puede haber ocurrido.",
    );
  }
  return v;
};

/**
 * El sello de verificación de una fila del catálogo al CORREGIRLA (#314 G4b,
 * CONTRA O1 y O2 del 15-10-2026).
 *
 * Si cambia lo publicado —la dirección, el nombre, y en una convocatoria
 * también sus fechas y su monto—, el sello tiene que renovarse: hace falta
 * `verifiedOn` y tiene que ser POSTERIOR al vigente, o de hoy. Con la fecha de
 * antes, o una más vieja, el catálogo seguiría diciendo «comprobado el X» de
 * algo que nadie miró (el CONTRA lo esquivó así). Hoy se admite aunque el
 * sello vigente también sea de hoy: corregir una errata el mismo día en que se
 * dio de alta es mirar la página otra vez, no esquivar nada.
 *
 * Sin cambio de contenido, la fecha sigue siendo opcional, pero nunca
 * retrocede. Devuelve el día, o `null` si no viene (se conserva el vigente).
 */
const detalleDeUrls = (anterior: string, nueva: string): Record<string, string> => {
  const d: Record<string, string> = {};
  const a = urlParaBitacora(anterior);
  const n = urlParaBitacora(nueva);
  if (a) d.previousUrl = a;
  if (n) d.officialUrl = n;
  return d;
};

type TablaDelCatalogo = "funding_source" | "funding_instrument" | "funding_call";
const selloAlCorregir = async (
  t: Tx,
  tabla: TablaDelCatalogo,
  id: string,
  cambiaLoPublicado: boolean,
  valor: unknown,
  queCambio: string,
): Promise<string | null> => {
  if (valor === undefined || valor === null || valor === "") {
    if (cambiaLoPublicado) {
      validacion(
        `Cambiaste ${queCambio}: di también el día en que comprobaste la nueva publicación. ` +
          "Sin esa fecha, el sello de verificación hablaría de lo que había antes, no de lo que hay ahora.",
      );
    }
    return null;
  }
  const dia = await exigirFechaDeVerificacion(t, valor);
  const r = rows(
    await t.query(
      `SELECT ($2::date > verified_on) AS posterior, ($2::date = CURRENT_DATE) AS hoy,
              ($2::date < verified_on) AS anterior, verified_on::text AS vigente
         FROM ${tabla} WHERE id = $1`,
      [id, dia],
    ),
  )[0];
  if (r?.anterior === true) {
    validacion(
      `«${dia}» es anterior a la última comprobación (${String(r.vigente)}): el sello de ` +
        "verificación no retrocede. Escribe el día en que volviste a mirar la página oficial.",
    );
  }
  if (cambiaLoPublicado && r?.posterior !== true && r?.hoy !== true) {
    validacion(
      `Cambiaste ${queCambio}, y «${dia}» es la fecha de la comprobación anterior. ` +
        "Escribe el día en que miraste la nueva publicación: posterior al ${vigente} o el de hoy."
          .replace("${vigente}", String(r?.vigente)),
    );
  }
  return dia;
};

const exigirDiaOpcional = (valor: unknown, que: string): string | null => {
  if (valor === null || valor === undefined || valor === "") return null;
  const v = String(valor).trim();
  if (!DIA_ISO.test(v)) validacion(`${que} tiene que ir en formato AAAA-MM-DD.`);
  return v;
};

const exigirNombre = (valor: unknown, que: string): string => {
  const v = String(valor ?? "").trim();
  // El mínimo es contrato con la pantalla del catálogo (#277): sale de
  // `@vt/contracts` para que los dos lados no lleven cada uno su número.
  if (v.length < MIN_NOMBRE_FINANCIAMIENTO) {
    validacion(`${que} necesita un nombre de al menos ${MIN_NOMBRE_FINANCIAMIENTO} caracteres.`);
  }
  return v;
};

export interface PreEvaluacionInput {
  subjectType?: string;
  subjectId?: string;
  origin?: string;
  outcome?: string;
  rationale?: string;
  criteria?: { label: string; status: string; note?: string }[];
}

export interface ResultadoInput {
  result?: string;
  sourceUrl?: string;
  verifiedOn?: string;
}

const validacion = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensaje);
};

/**
 * #323 — lo que el 404 de un LISTADO le dice a la persona que haga. «Los
 * errores dicen qué pasó y qué hacer»: a esos listados se llega por un enlace
 * o desde su listado padre, y esas son las dos salidas. Es el mismo texto para
 * el padre ajeno y para el inexistente; no nombra nada interno.
 */
const QUE_HACER_CON_UN_LISTADO = " Revisa el enlace o vuelve al listado.";

const noEncontrado = (que: string, queHacer = ""): never => {
  throw new DomainError(ErrorCodes.NOT_FOUND, `${que} no existe o no está disponible.${queHacer}`);
};

/** RF-004. El catálogo es común: se busca sin filtro de tenant. */
/*
 * El MISMO WHERE para contar y para buscar. Si se separan, el total cuenta otra
 * cosa que la lista y la pantalla afirma convocatorias que no existen.
 */
const dondeDeConvocatoria = (filtros: { q?: string | undefined; abiertas?: boolean | undefined }): { donde: string; params: unknown[] } => {
  const params: unknown[] = [];
  const condiciones: string[] = [];
  if (filtros.q) {
    params.push(`%${filtros.q}%`);
    condiciones.push(`(c.name ILIKE $${params.length} OR i.name ILIKE $${params.length})`);
  }
  if (filtros.abiertas) {
    // Abierta = hoy cae dentro de la ventana. Se compara en la base, no con el
    // reloj del proceso.
    condiciones.push(
      `(c.opens_on IS NULL OR c.opens_on <= CURRENT_DATE)
       AND (c.closes_on IS NULL OR c.closes_on >= CURRENT_DATE)`,
    );
  }
  return {
    donde: condiciones.length > 0 ? ` WHERE ${condiciones.join(" AND ")}` : "",
    params,
  };
};

/** Cuantas casan EN TOTAL, con el filtro puesto. */
export const contarConvocatorias = async (
  tx: Tx,
  ctx: RequestContext,
  filtros: { q?: string | undefined; abiertas?: boolean | undefined } = {},
): Promise<number> =>
  withTenantContext(tx, ctx, async (t) => {
    const { donde, params } = dondeDeConvocatoria(filtros);
    const fila = rows(
      await t.query(
        `SELECT count(*)::int AS n
           FROM funding_call c
           JOIN funding_instrument i ON i.id = c.instrument_id
           JOIN funding_source s     ON s.id = i.source_id
         ${donde}`,
        params,
      ),
    )[0] as { n?: number } | undefined;
    return Number(fila?.n ?? 0);
  });

/*
 * Acotado desde el 12-09-2026. El frontend YA mandaba `limit` via `conTope` y
 * este endpoint lo IGNORABA: la pantalla creia estar acotando y no lo estaba.
 */
export const buscarConvocatorias = async (
  tx: Tx,
  ctx: RequestContext,
  filtros: { q?: string | undefined; abiertas?: boolean | undefined } = {},
  opciones: { limite: number; desplazamiento: number } = { limite: 100, desplazamiento: 0 },
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const { donde, params } = dondeDeConvocatoria(filtros);
    return rows(
      await t.query(
        `SELECT c.*, i.name AS instrument_name, s.name AS source_name, s.kind AS source_kind
           FROM funding_call c
           JOIN funding_instrument i ON i.id = c.instrument_id
           JOIN funding_source s     ON s.id = i.source_id
         ${donde}
          -- Desempate por id: ver capability.service. Sin el, paginar repite filas.
          ORDER BY c.closes_on NULLS LAST, c.name, c.id
          LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, opciones.limite, opciones.desplazamiento],
      ),
    );
  });

/**
 * Una convocatoria sola no se puede leer: sin el instrumento y la fuente, «Voucher
 * 2026» no dice de quién es el dinero. `RETURNING *` de un INSERT no trae los
 * JOIN, así que el alta y la edición releen por aquí y devuelven exactamente la
 * misma forma que el listado; si no, la pantalla que acaba de crear una
 * convocatoria la pintaría sin instrumento hasta recargar.
 */
const leerConvocatoriaConFuente = async (t: Tx, id: string): Promise<Row> =>
  rows(
    await t.query(
      `SELECT c.*, i.name AS instrument_name, s.name AS source_name, s.kind AS source_kind
         FROM funding_call c
         JOIN funding_instrument i ON i.id = c.instrument_id
         JOIN funding_source s     ON s.id = i.source_id
        WHERE c.id = $1`,
      [id],
    ),
  )[0]!;

const exigirConvocatoria = async (t: Tx, callId: string): Promise<void> => {
  const existe = rows(await t.query(`SELECT 1 FROM funding_call WHERE id = $1`, [callId]));
  if (existe.length === 0) noEncontrado("Esa convocatoria");
};

/**
 * RF-005, RF-006, RF-007 y RF-012. El P0 vive en el CHECK de la base; aquí se
 * explica, que es lo que hace que la regla se entienda en vez de parecer un
 * fallo.
 */
export const crearPreEvaluacion = async (
  tx: Tx,
  ctx: RequestContext,
  callId: string,
  input: PreEvaluacionInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const outcome = String(input.outcome ?? "");
    if (!(RESULTADOS_DE_PREEVALUACION as readonly string[]).includes(outcome)) {
      // El mensaje NO dice sólo «valor inválido». Dice qué es esto y qué no es.
      validacion(
        `«${outcome}» no vale aquí: una pre-evaluación no es una decisión y no ` +
          "vincula a nadie. Puede concluir " +
          `${RESULTADOS_DE_PREEVALUACION.join(", ")}. El resultado oficial se ` +
          "registra aparte, con la fuente en la que se publicó.",
      );
    }

    if (!(ORIGENES as readonly string[]).includes(String(input.origin))) {
      validacion(`Origen inválido. Válidos: ${ORIGENES.join(", ")}.`);
    }

    const rationale = String(input.rationale ?? "").trim();
    if (rationale.length < MIN_FUNDAMENTO_PREEVALUACION) {
      validacion(
        `El fundamento necesita al menos ${MIN_FUNDAMENTO_PREEVALUACION} caracteres. Una ` +
          "estimación sin fundamento no se puede discutir, y lo que no se puede " +
          "discutir no se puede corregir.",
      );
    }

    const tabla = TABLA_DE_SUJETO[String(input.subjectType)];
    if (!tabla) {
      validacion(`Tipo de objeto inválido. Válidos: ${TIPOS_DE_SUJETO.join(", ")}.`);
    }
    await exigirConvocatoria(t, callId);

    // Las comprobaciones de integridad de PostgreSQL no atraviesan RLS —medido
    // el 05-09-2026—, así que el sujeto se comprueba visible aquí.
    const visible = rows(
      await t.query(`SELECT 1 FROM ${tabla} WHERE id = $1`, [input.subjectId]),
    );
    if (visible.length === 0) noEncontrado("Ese objeto");

    const fila = rows(
      await t.query(
        `INSERT INTO funding_prescreen
           (organization_id, call_id, subject_type, subject_id, origin, outcome,
            rationale, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          ctx.organizationId,
          callId,
          input.subjectType,
          input.subjectId,
          input.origin,
          outcome,
          rationale,
          ctx.identityId,
        ],
      ),
    )[0];

    for (const c of input.criteria ?? []) {
      if (!(ESTADOS_DE_CRITERIO as readonly string[]).includes(c.status)) {
        validacion(`Estado de criterio inválido. Válidos: ${ESTADOS_DE_CRITERIO.join(", ")}.`);
      }
      await t.query(
        `INSERT INTO funding_prescreen_criterion (prescreen_id, label, status, note)
         VALUES ($1, $2, $3, $4)`,
        [fila?.id, c.label, c.status, c.note ?? null],
      );
    }

    await registrarEvento(t, ctx, {
      eventType: "FundingPrescreenRecorded",
      subjectType: String(input.subjectType),
      subjectId: String(input.subjectId),
      detail: { disposition: outcome },
    });
    return fila!;
  });

export const listarPreEvaluaciones = async (
  tx: Tx,
  ctx: RequestContext,
  subjectType?: string,
  subjectId?: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const params: unknown[] = [];
    let donde = "";
    if (subjectType && subjectId) {
      if (!TABLA_DE_SUJETO[subjectType]) {
        validacion(`Tipo de objeto inválido. Válidos: ${TIPOS_DE_SUJETO.join(", ")}.`);
      }
      params.push(subjectType, subjectId);
      donde = ` WHERE p.subject_type = $1 AND p.subject_id = $2`;
    }
    return rows(
      await t.query(
        `SELECT p.*, c.name AS call_name, c.closes_on
           FROM funding_prescreen p
           JOIN funding_call c ON c.id = p.call_id
         ${donde}
          ORDER BY p.created_at DESC`,
        params,
      ),
    );
  });

export const listarCriterios = async (
  tx: Tx,
  ctx: RequestContext,
  prescreenId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const filas = rows(
      await t.query(
        `SELECT * FROM funding_prescreen_criterion WHERE prescreen_id = $1 ORDER BY status, label`,
        [prescreenId],
      ),
    );
    /*
     * #323. Sin filas hay dos casos y antes se respondía igual a los dos, 200
     * con `[]`: la preevaluación existe y no tiene nada, o no existe —o es de otra
     * organización, que para quien pregunta es lo mismo—. La existencia se
     * mira AQUÍ, bajo el inquilino: es la RLS quien decide qué «existe», y por
     * eso lo ajeno y lo inexistente salen con el mismo 404. Se mira sólo cuando
     * no hay filas: quien ve alguna fila ya tiene derecho a la lista, y
     * exigirle además ver el padre le quitaría una lectura que la política le da.
     */
    if (filas.length === 0) {
      const padre = rows(await t.query(`SELECT 1 FROM funding_prescreen WHERE id = $1`, [prescreenId]));
      if (padre.length === 0) noEncontrado("Esa preevaluación", QUE_HACER_CON_UN_LISTADO);
    }
    return filas;
  });

/**
 * VT-M13-RF-008 (el espacio de preparación) y **VT-M05-RF-011**: la postulación
 * puede colgar de un proyecto, y el proyecto se comprueba que existe antes de
 * guardarlo. El identificador de M05 se escribe entero a propósito: escrito
 * «RF-011 de M05» ningún barrido de trazabilidad lo encuentra, y el requisito
 * figuraba como no citado estando hecho.
 */
export const crearPostulacion = async (
  tx: Tx,
  ctx: RequestContext,
  callId: string,
  input: { title?: string; projectId?: string },
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const title = String(input.title ?? "").trim();
    if (!title) validacion("La postulación necesita un título.");
    await exigirConvocatoria(t, callId);

    // Proyecto visible = propio. Desde la 0110 (#377, I-28) la base también lo
    // exige (`funding_application_proyecto_misma_organizacion`, 23503); no se
    // traduce: esto va antes y responde 404 al proyecto ajeno.
    if (input.projectId) {
      const proyecto = rows(
        await t.query(`SELECT 1 FROM project WHERE id = $1`, [input.projectId]),
      );
      if (proyecto.length === 0) noEncontrado("Ese proyecto");
    }

    const fila = rows(
      await t.query(
        `INSERT INTO funding_application (organization_id, call_id, project_id, title, created_by)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [ctx.organizationId, callId, input.projectId ?? null, title, ctx.identityId],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "FundingApplicationOpened",
      subjectType: input.projectId ? "project" : "organization",
      subjectId: String(input.projectId ?? ctx.organizationId),
    });
    return fila!;
  });

const leerPostulacion = async (t: Tx, ctx: RequestContext, id: string): Promise<Row> => {
  const fila = rows(await t.query(`SELECT * FROM funding_application WHERE id = $1`, [id]))[0];
  if (!fila || String(fila.organization_id) !== ctx.organizationId) {
    noEncontrado("Esa postulación");
  }
  return fila!;
};

/** RF-010. La presentación ocurre FUERA; esto registra que ocurrió. */
export const presentarPostulacion = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: { submittedOn?: string; reference?: string },
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!input.submittedOn) {
      validacion(
        "Hace falta la fecha en que se presentó: es lo que permite contrastarla " +
          "con el cierre de la convocatoria.",
      );
    }
    const actual = await leerPostulacion(t, ctx, id);
    if (actual.status !== "preparacion") {
      throw new DomainError(ErrorCodes.CONFLICT, "Esa postulación ya fue presentada.");
    }

    const fila = rows(
      await t.query(
        `UPDATE funding_application
            SET status = 'presentada', submitted_on = $2, submission_ref = $3,
                updated_at = now()
          WHERE id = $1
        RETURNING *`,
        [id, input.submittedOn, input.reference ?? null],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "FundingApplicationSubmitted",
      subjectType: "organization",
      subjectId: String(ctx.organizationId),
    });
    return fila!;
  });

/**
 * RF-011 y la otra mitad del P0. Un resultado oficial exige de dónde salió y
 * cuándo se verificó: una recomendación no puede rellenar eso, porque habla de
 * un documento externo que alguien fue a mirar.
 */
export const registrarResultadoOficial = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: ResultadoInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const result = String(input.result ?? "");
    if (!(RESULTADOS_OFICIALES as readonly string[]).includes(result)) {
      validacion(
        `«${result}» no es un resultado oficial. Los oficiales son ` +
          `${RESULTADOS_OFICIALES.join(", ")}. Si lo que tienes es una estimación, ` +
          "va como pre-evaluación, que no vincula a nadie.",
      );
    }
    if (!input.sourceUrl || !esUrlOficial(input.sourceUrl)) {
      validacion(
        "Un resultado oficial necesita la dirección donde se publicó. «Lo dijo un " +
          "correo» no es una fuente que otra persona pueda comprobar.",
      );
    }
    if (!input.verifiedOn) {
      validacion("Falta la fecha en la que se verificó esa publicación.");
    }

    const actual = await leerPostulacion(t, ctx, id);
    if (actual.status === "preparacion") {
      // Un resultado antes de presentar diría que hubo un fallo sobre algo que
      // nadie entregó.
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Esa postulación todavía no se ha presentado: no puede tener resultado.",
      );
    }

    const fila = rows(
      await t.query(
        `UPDATE funding_application
            SET official_result = $2, result_source_url = $3, result_verified_on = $4,
                status = 'cerrada', updated_at = now()
          WHERE id = $1
        RETURNING *`,
        [id, result, input.sourceUrl, input.verifiedOn],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "FundingResultRecorded",
      subjectType: "organization",
      subjectId: String(ctx.organizationId),
      detail: { disposition: result },
    });
    return fila!;
  });

export const listarPostulaciones = async (
  tx: Tx,
  ctx: RequestContext,
  projectId?: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const params: unknown[] = [];
    let donde = "";
    if (projectId) {
      params.push(projectId);
      donde = ` WHERE a.project_id = $1`;
    }
    return rows(
      await t.query(
        `SELECT a.*, c.name AS call_name, c.closes_on, i.name AS instrument_name,
                -- RF-002/RF-003: el instrumento y la fuente de la convocatoria.
                -- Ya salían de aquí; lo que faltaba era que la pantalla los
                -- pintara, y para eso hace falta también la fuente comprobable.
                c.official_url AS call_official_url, c.verified_on AS call_verified_on
           FROM funding_application a
           JOIN funding_call c       ON c.id = a.call_id
           JOIN funding_instrument i ON i.id = c.instrument_id
         ${donde}
          ORDER BY a.created_at DESC`,
        params,
      ),
    );
  });

/** RF-009. */
export const agregarItem = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: { label?: string; required?: boolean },
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const label = String(input.label ?? "").trim();
    // Mismo mínimo que el CHECK de 0018 y que la checklist en pantalla (#277).
    // El mensaje dice cuántos: «necesita un nombre» a secas no explicaba por qué
    // «CV» se rechazaba.
    if (label.length < MIN_ETIQUETA_ITEM_POSTULACION) {
      validacion(
        `El ítem necesita un nombre de al menos ${MIN_ETIQUETA_ITEM_POSTULACION} caracteres.`,
      );
    }
    await leerPostulacion(t, ctx, id);
    return rows(
      await t.query(
        `INSERT INTO funding_application_item (application_id, label, required)
         VALUES ($1, $2, $3) RETURNING *`,
        [id, label, input.required ?? true],
      ),
    )[0]!;
  });

export const marcarItem = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  itemId: string,
  done: boolean,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    await leerPostulacion(t, ctx, id);
    const fila = rows(
      await t.query(
        `UPDATE funding_application_item SET done = $3, updated_at = now()
          WHERE id = $2 AND application_id = $1 RETURNING *`,
        [id, itemId, done],
      ),
    )[0];
    // El `!` que había aquí devolvía undefined y el controlador reventaba al
    // leer `.id`: un ítem que no existe respondía 500 —«fallo del servidor»—
    // cuando lo que pasa es que no está. Medido: 500 en vez de 404.
    if (!fila) noEncontrado("Ese ítem de la checklist");
    return fila!;
  });

/**
 * Los ítems, cada uno con SU documento si lo tiene.
 *
 * El LEFT JOIN es la mitad de DOCUMENTOS de RF-009 vista desde el listado: sin
 * él la pantalla no puede distinguir el ítem que ya tiene el papel del que no,
 * y tendría que pedir uno por uno o —peor— pintar el botón de descarga en
 * todos y descubrir el hueco al pulsarlo.
 *
 * LEFT y no INNER: un ítem sin documento tiene que seguir saliendo. Con INNER
 * desaparecerían justo los que faltan, que son los que importan.
 */
export const listarItems = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    await leerPostulacion(t, ctx, id);
    return rows(
      await t.query(
        `SELECT i.*,
                f.id         AS doc_id,
                f.file_name  AS doc_file_name,
                f.mime_type  AS doc_mime_type,
                f.size_bytes AS doc_size_bytes,
                f.created_at AS doc_created_at
           FROM funding_application_item i
           LEFT JOIN file_asset f ON f.id = i.file_id
          WHERE i.application_id = $1
          ORDER BY i.required DESC, i.label`,
        [id],
      ),
    );
  });

/** RF-013. */
export const sumarParte = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  organizationId: string,
  papel: string,
): Promise<void> =>
  withTenantContext(tx, ctx, async (t) => {
    if (!(PAPELES_DE_PARTE as readonly string[]).includes(papel)) {
      validacion(`Papel inválido. Válidos: ${PAPELES_DE_PARTE.join(", ")}.`);
    }
    await leerPostulacion(t, ctx, id);
    const existe = rows(
      await t.query(`SELECT 1 FROM organization WHERE id = $1`, [organizationId]),
    );
    if (existe.length === 0) noEncontrado("Esa organización");

    await t.query(
      `INSERT INTO funding_application_party (application_id, organization_id, role)
       VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [id, organizationId, papel],
    );
  });

/**
 * RF-013, la mitad que faltaba. `sumarParte` escribía y nada leía: la fila
 * entraba en la base y el requisito —«roles beneficiario/asesor/operador/
 * financiador»— no se podía satisfacer porque nadie podía ver quién era qué.
 *
 * Sale el nombre de la organización y no sólo su uuid: un identificador no le
 * dice a nadie con quién está postulando. `organization` no tiene RLS de tenant
 * propio para el JOIN, así que el LEFT JOIN es lo que evita que una parte
 * desaparezca de la lista si su organización no fuera visible.
 */
export const listarPartes = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    await leerPostulacion(t, ctx, id);
    return rows(
      await t.query(
        `SELECT p.organization_id, p.role, p.added_at, o.legal_name
           FROM funding_application_party p
           LEFT JOIN organization o ON o.id = p.organization_id
          WHERE p.application_id = $1
          ORDER BY p.role, o.legal_name`,
        [id],
      ),
    );
  });

export const quitarParte = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  organizationId: string,
  papel: string,
): Promise<void> =>
  withTenantContext(tx, ctx, async (t) => {
    await leerPostulacion(t, ctx, id);
    const borradas = rows(
      await t.query(
        `DELETE FROM funding_application_party
          WHERE application_id = $1 AND organization_id = $2 AND role = $3
        RETURNING organization_id`,
        [id, organizationId, papel],
      ),
    );
    if (borradas.length === 0) noEncontrado("Esa parte");
  });

// ============================================================================
// RF-001 — MANTENER EL CATÁLOGO (fuentes, instrumentos, convocatorias).
//
// Antes de 0023 esto no existía por ninguna vía del producto: las tres tablas
// tenían sólo GRANT SELECT y no había ruta de alta, así que una convocatoria
// sólo podía nacer dentro de un archivo de test. Sin convocatoria no hay
// pre-evaluación ni postulación, y once de las trece RF quedaban inalcanzables.
//
// Todas estas funciones empiezan por `exigirQuienMantieneElCatalogo`. No es
// decoración: el catálogo lo ven TODAS las organizaciones, así que dejar que
// escriba una cualquiera sería dejar que cambie lo que ven las demás.
// ============================================================================

export const listarFuentes = async (tx: Tx, ctx: RequestContext): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT s.*,
                (SELECT count(*) FROM funding_instrument i WHERE i.source_id = s.id)
                  AS instrument_count
           FROM funding_source s
          ORDER BY s.name`,
      ),
    ),
  );

export const listarInstrumentos = async (
  tx: Tx,
  ctx: RequestContext,
  sourceId?: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const params: unknown[] = [];
    let donde = "";
    if (sourceId) {
      params.push(sourceId);
      donde = ` WHERE i.source_id = $1`;
    }
    return rows(
      await t.query(
        `SELECT i.*, s.name AS source_name, s.kind AS source_kind
           FROM funding_instrument i
           JOIN funding_source s ON s.id = i.source_id
         ${donde}
          ORDER BY s.name, i.name`,
        params,
      ),
    );
  });

export interface FuenteInput {
  name?: string;
  kind?: string;
  officialUrl?: string;
  verifiedOn?: string;
}

export const crearFuente = async (
  tx: Tx,
  ctx: RequestContext,
  input: FuenteInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirQuienMantieneElCatalogo(ctx);
    const name = exigirNombre(input.name, "La fuente");
    const kind = String(input.kind ?? "");
    if (!(TIPOS_DE_FUENTE as readonly string[]).includes(kind)) {
      validacion(`Tipo de fuente inválido. Válidos: ${TIPOS_DE_FUENTE.join(", ")}.`);
    }
    const officialUrl = exigirUrl(input.officialUrl, "La fuente");
    const verifiedOn = await exigirFechaDeVerificacion(t, input.verifiedOn);

    const fila = await enConflicto(
      async () =>
        rows(
          await t.query(
            `INSERT INTO funding_source (name, kind, official_url, verified_on, verified_by)
             VALUES ($1, $2, $3, $4, $5) RETURNING *`,
            [name, kind, officialUrl, verifiedOn, ctx.identityId],
          ),
        )[0],
      `Ya hay una fuente llamada «${name}». El catálogo es común: dos filas con ` +
        "el mismo nombre harían imposible saber a cuál se postuló.",
    );

    await registrarEvento(t, ctx, {
      eventType: "FundingSourceRegistered",
      subjectType: "funding_source",
      subjectId: String(fila!.id),
    });
    return fila!;
  });

export const editarFuente = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: FuenteInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirQuienMantieneElCatalogo(ctx);
    const actual = rows(await t.query(`SELECT * FROM funding_source WHERE id = $1`, [id]))[0];
    if (!actual) noEncontrado("Esa fuente");

    const name = input.name === undefined ? String(actual!.name) : exigirNombre(input.name, "La fuente");
    const kind = input.kind === undefined ? String(actual!.kind) : String(input.kind);
    if (!(TIPOS_DE_FUENTE as readonly string[]).includes(kind)) {
      validacion(`Tipo de fuente inválido. Válidos: ${TIPOS_DE_FUENTE.join(", ")}.`);
    }
    const officialUrl =
      input.officialUrl === undefined
        ? String(actual!.official_url)
        : exigirUrl(input.officialUrl, "La fuente");
    // Cambiar la URL sin volver a decir cuándo se miró dejaría una fecha que ya
    // no habla de lo que hay ahí (#314 CONTRA O2: hasta hoy sólo lo decía este
    // comentario; la fecha no se exigía).
    const verifiedOn = await selloAlCorregir(
      t,
      "funding_source",
      id,
      officialUrl !== String(actual!.official_url) || name !== String(actual!.name),
      input.verifiedOn,
      "la dirección oficial o el nombre de la fuente",
    );

    const fila = await enConflicto(
      async () =>
        rows(
          await t.query(
            `UPDATE funding_source
                SET name = $2, kind = $3, official_url = $4,
                    verified_on = COALESCE($5::date, verified_on),
                    verified_by = CASE WHEN $5::date IS NULL THEN verified_by ELSE $6 END
              WHERE id = $1 RETURNING *`,
            [id, name, kind, officialUrl, verifiedOn, ctx.identityId],
          ),
        )[0],
      `Ya hay otra fuente llamada «${name}».`,
    );

    await registrarEvento(t, ctx, {
      eventType: "FundingSourceUpdated",
      subjectType: "funding_source",
      subjectId: id,
    });
    return fila!;
  });

export interface InstrumentoInput {
  name?: string;
  description?: string;
  officialUrl?: string;
  verifiedOn?: string;
}

export const crearInstrumento = async (
  tx: Tx,
  ctx: RequestContext,
  sourceId: string,
  input: InstrumentoInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirQuienMantieneElCatalogo(ctx);
    const existe = rows(await t.query(`SELECT 1 FROM funding_source WHERE id = $1`, [sourceId]));
    if (existe.length === 0) noEncontrado("Esa fuente");

    const name = exigirNombre(input.name, "El instrumento");
    const officialUrl = exigirUrl(input.officialUrl, "El instrumento");
    const verifiedOn = await exigirFechaDeVerificacion(t, input.verifiedOn);

    const fila = await enConflicto(
      async () =>
        rows(
          await t.query(
            `INSERT INTO funding_instrument
               (source_id, name, description, official_url, verified_on, verified_by)
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
            [
              sourceId,
              name,
              String(input.description ?? "").trim() || null,
              officialUrl,
              verifiedOn,
              ctx.identityId,
            ],
          ),
        )[0],
      `Esa fuente ya tiene un instrumento llamado «${name}».`,
    );

    await registrarEvento(t, ctx, {
      eventType: "FundingInstrumentRegistered",
      subjectType: "funding_instrument",
      subjectId: String(fila!.id),
    });
    return fila!;
  });

export const editarInstrumento = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: InstrumentoInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirQuienMantieneElCatalogo(ctx);
    const actual = rows(await t.query(`SELECT * FROM funding_instrument WHERE id = $1`, [id]))[0];
    if (!actual) noEncontrado("Ese instrumento");

    const name =
      input.name === undefined ? String(actual!.name) : exigirNombre(input.name, "El instrumento");
    const officialUrl =
      input.officialUrl === undefined
        ? String(actual!.official_url)
        : exigirUrl(input.officialUrl, "El instrumento");
    /*
     * #314 G4b (I-31, concilio del 15-10-2026). El CONTRA midió que el sello
     * sobrevivía a un cambio de contenido: se cambiaba la dirección oficial o el
     * nombre sin fecha nueva y el catálogo seguía diciendo «comprobado el X»
     * sobre algo que nadie había mirado. Se EXIGE la fecha nueva, en vez de
     * limpiar el sello, por dos razones: `verified_on` es NOT NULL (0018), así
     * que limpiarlo pediría una migración, y un instrumento sin fecha dejaría de
     * poder citarse en una postulación. Pedir la fecha deja el sello verdadero
     * siempre; limpiarlo lo dejaría verdadero sólo hasta la siguiente edición.
     */
    const urlAnterior = String(actual!.official_url);
    const cambiaLaUrl = officialUrl !== urlAnterior;
    const cambiaElNombre = name !== String(actual!.name);
    const verifiedOn = await selloAlCorregir(
      t,
      "funding_instrument",
      id,
      cambiaLaUrl || cambiaElNombre,
      input.verifiedOn,
      "la dirección oficial o el nombre del instrumento",
    );
    const description =
      input.description === undefined
        ? (actual!.description as string | null)
        : String(input.description).trim() || null;

    const fila = await enConflicto(
      async () =>
        rows(
          await t.query(
            `UPDATE funding_instrument
                SET name = $2, description = $3, official_url = $4,
                    verified_on = COALESCE($5::date, verified_on),
                    verified_by = CASE WHEN $5::date IS NULL THEN verified_by ELSE $6 END
              WHERE id = $1 RETURNING *`,
            [id, name, description, officialUrl, verifiedOn, ctx.identityId],
          ),
        )[0],
      `Esa fuente ya tiene otro instrumento llamado «${name}».`,
    );

    await registrarEvento(t, ctx, {
      eventType: "FundingInstrumentUpdated",
      subjectType: "funding_instrument",
      subjectId: id,
      // De qué dirección a qué dirección, y sólo eso (detalle cerrado en
      // `bitacora/detalle.ts`). Si la URL no cambió, no se repite. Sólo
      // esquema, host y ruta (CONTRA O3): la consulta puede llevar un correo o
      // un token, y la bitácora no se borra. Una URL anterior a la regla va
      // sólo con su host, para que la fila se pueda corregir igual.
      ...(cambiaLaUrl ? { detail: detalleDeUrls(urlAnterior, officialUrl) } : {}),
    });
    return fila!;
  });

export interface ConvocatoriaInput {
  name?: string;
  opensOn?: string | null;
  closesOn?: string | null;
  amountMax?: number | string | null;
  currency?: string;
  officialUrl?: string;
  verifiedOn?: string;
}

/** El importe llega del formulario como texto; un NaN silencioso sería peor. */
const importe = (valor: unknown): number | null => {
  if (valor === null || valor === undefined || valor === "") return null;
  const n = Number(valor);
  if (!Number.isFinite(n) || n <= 0) {
    validacion("El monto máximo tiene que ser un número mayor que cero, o quedar vacío.");
  }
  return n;
};

export const crearConvocatoria = async (
  tx: Tx,
  ctx: RequestContext,
  instrumentId: string,
  input: ConvocatoriaInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirQuienMantieneElCatalogo(ctx);
    const existe = rows(
      await t.query(`SELECT 1 FROM funding_instrument WHERE id = $1`, [instrumentId]),
    );
    if (existe.length === 0) noEncontrado("Ese instrumento");

    const name = exigirNombre(input.name, "La convocatoria");
    const officialUrl = exigirUrl(input.officialUrl, "La convocatoria");
    const verifiedOn = await exigirFechaDeVerificacion(t, input.verifiedOn);
    const opensOn = exigirDiaOpcional(input.opensOn, "La fecha de apertura");
    const closesOn = exigirDiaOpcional(input.closesOn, "La fecha de cierre");
    if (opensOn && closesOn && closesOn < opensOn) {
      validacion("La convocatoria no puede cerrar antes de abrir.");
    }

    const fila = await enConflicto(
      async () =>
        rows(
          await t.query(
            `INSERT INTO funding_call
               (instrument_id, name, opens_on, closes_on, amount_max, currency,
                official_url, verified_on, verified_by)
             VALUES ($1, $2, $3, $4, $5, COALESCE($6, 'CLP'), $7, $8, $9) RETURNING *`,
            [
              instrumentId,
              name,
              opensOn,
              closesOn,
              importe(input.amountMax),
              String(input.currency ?? "").trim() || null,
              officialUrl,
              verifiedOn,
              ctx.identityId,
            ],
          ),
        )[0],
      `Ese instrumento ya tiene una apertura llamada «${name}». Dos aperturas con ` +
        "el mismo nombre harían que «postulamos a ésta» no dijera a cuál.",
    );

    await registrarEvento(t, ctx, {
      eventType: "FundingCallRegistered",
      subjectType: "funding_call",
      subjectId: String(fila!.id),
    });
    return leerConvocatoriaConFuente(t, String(fila!.id));
  });

export const editarConvocatoria = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: ConvocatoriaInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    exigirQuienMantieneElCatalogo(ctx);
    const actual = rows(await t.query(`SELECT * FROM funding_call WHERE id = $1`, [id]))[0];
    if (!actual) noEncontrado("Esa convocatoria");

    const dia = (v: unknown): string | null =>
      v instanceof Date
        ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, "0")}-${String(
            v.getDate(),
          ).padStart(2, "0")}`
        : v === null || v === undefined
          ? null
          : String(v).slice(0, 10);

    const name =
      input.name === undefined ? String(actual!.name) : exigirNombre(input.name, "La convocatoria");
    const officialUrl =
      input.officialUrl === undefined
        ? String(actual!.official_url)
        : exigirUrl(input.officialUrl, "La convocatoria");
    const opensOn =
      input.opensOn === undefined
        ? dia(actual!.opens_on)
        : exigirDiaOpcional(input.opensOn, "La fecha de apertura");
    const closesOn =
      input.closesOn === undefined
        ? dia(actual!.closes_on)
        : exigirDiaOpcional(input.closesOn, "La fecha de cierre");
    if (opensOn && closesOn && closesOn < opensOn) {
      validacion("La convocatoria no puede cerrar antes de abrir.");
    }
    const amountMax =
      input.amountMax === undefined
        ? actual!.amount_max === null || actual!.amount_max === undefined
          ? null
          : Number(actual!.amount_max)
        : importe(input.amountMax);
    const moneda = String(input.currency ?? "").trim() || null;
    const montoAnterior =
      actual!.amount_max === null || actual!.amount_max === undefined ? null : Number(actual!.amount_max);
    const verifiedOn = await selloAlCorregir(
      t,
      "funding_call",
      id,
      name !== String(actual!.name) ||
        officialUrl !== String(actual!.official_url) ||
        opensOn !== dia(actual!.opens_on) ||
        closesOn !== dia(actual!.closes_on) ||
        amountMax !== montoAnterior ||
        (moneda !== null && moneda !== String(actual!.currency)),
      input.verifiedOn,
      "la dirección, el nombre, las fechas o el monto de la convocatoria",
    );

    await enConflicto(
      async () =>
        rows(
          await t.query(
            `UPDATE funding_call
                SET name = $2, opens_on = $3, closes_on = $4, amount_max = $5,
                    currency = COALESCE($6, currency), official_url = $7,
                    verified_on = COALESCE($8::date, verified_on),
                    verified_by = CASE WHEN $8::date IS NULL THEN verified_by ELSE $9 END
              WHERE id = $1 RETURNING *`,
            [
              id,
              name,
              opensOn,
              closesOn,
              amountMax,
              moneda,
              officialUrl,
              verifiedOn,
              ctx.identityId,
            ],
          ),
        )[0],
      `Ese instrumento ya tiene otra apertura llamada «${name}».`,
    );

    await registrarEvento(t, ctx, {
      eventType: "FundingCallUpdated",
      subjectType: "funding_call",
      subjectId: id,
    });
    return leerConvocatoriaConFuente(t, id);
  });
