/**
 * Servicio de dominio Formación continua — M08 (RF-001 a RF-008).
 * DDL: db/migrations/0021_formacion_continua.sql.
 *
 * -------------------------------------------------- AGRUPAR NO ES REVELAR (RF-003)
 *
 * «Agregar brechas compatibles de varias organizaciones» choca con el
 * aislamiento por organización: agrupar la brecha de una empresa con la de otra
 * revela que ambas tienen ese hueco, y eso no lo decide quien agrupa. La dueña
 * marca su brecha como `ecosistema` o no la marca, y la base lo impone con una
 * clave foránea compuesta contra una columna generada.
 *
 * Aquí, además, se comprueba la VISIBILIDAD antes de intentarlo. No es
 * redundante: la comprobación de claves foráneas se salta RLS, así que sin este
 * paso la base respondería con el nombre de una restricción —que no puede salir
 * hacia afuera (B3 §32)— en vez de con un no-encontrado. Y no-encontrado es lo
 * correcto: decir «prohibido» confirmaría que esa brecha existe.
 */
import type { RequestContext } from "@vt/contracts";
import {
  DomainError,
  ErrorCodes,
  MIN_NOMBRE_INSCRIPCION,
  MIN_TITULO_BRECHA,
  MIN_TITULO_GRUPO,
  MIN_TITULO_OFERTA,
} from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";
import { esFecha } from "../../common/fecha";
import { ES_UUID } from "../../common/uuid";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

export const AMBITOS = ["empresa", "sector", "territorio"] as const;
export const VISIBILIDADES = ["institucional", "ecosistema"] as const;
export const MODALIDADES = ["presencial", "online", "mixta"] as const;
export const RESULTADOS = ["aprobada", "reprobada", "sin_evaluacion"] as const;

export interface BrechaInput {
  title?: string;
  description?: string;
  scopeType?: string;
  scopeOrganizationId?: string;
  scopeLabel?: string;
  headcount?: number;
  priority?: string;
  visibility?: string;
}

export interface OfertaInput {
  title?: string;
  description?: string;
  modality?: string;
  hours?: number;
  level?: string;
  startsOn?: string;
  endsOn?: string;
  visibility?: string;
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

/*
 * `esFecha` vivía aquí —la escribió este módulo tras un 500 con `completed_on =
 * "ayer"`— y subió a `common/fecha.ts` con #284, porque proyectos y prácticas
 * tenían el mismo agujero.
 */

/*
 * Los catálogos que el CHECK de 0021 ya impone, dichos antes de llegar a él.
 * Sin esto `priority: "urgente"` o `visibility: "publica"` reventaban el CHECK
 * y salían como 500 con el nombre de la restricción en el log (H-71-05, #284).
 */
export const PRIORIDADES = ["baja", "media", "alta"] as const;

/**
 * El control que faltaba (defecto 2). `clusterable` protege a quien REGISTRA la
 * brecha; esto protege a la organización de la que HABLA el dato.
 *
 * Una brecha `empresa` que apunta a otra organización y sale al ecosistema
 * publica «esa empresa no sabe hacer X» a todo el mundo. La señalada la ve —la
 * política de lectura del ecosistema se la muestra— y no tiene ninguna ruta para
 * retirarla, porque la fila no es suya. Es exactamente la información comercial
 * que 0021 dice proteger, y su dueña no es quien la escribió.
 *
 * La CHECK de 0025 lo impone; esto está aquí para que el mensaje diga qué pasa
 * en vez de salir el nombre de una restricción (B3 §32).
 */
const señalaATercero = (
  scopeType: string,
  scopeOrganizationId: string | null,
  propia: string,
): boolean => scopeType === "empresa" && scopeOrganizationId !== propia;

const NO_SE_DELATA =
  "Esa brecha habla de otra organización, así que no se publica al ecosistema: " +
  "quién no sabe hacer qué es información suya, y compartirla la decide ella. " +
  "Puedes registrarla para uso interno.";

/** RF-001 + RF-002. */
export const crearBrecha = async (
  tx: Tx,
  ctx: RequestContext,
  input: BrechaInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const title = String(input.title ?? "").trim();
    if (title.length < MIN_TITULO_BRECHA) {
      validacion(`La brecha necesita un título de al menos ${MIN_TITULO_BRECHA} caracteres.`);
    }

    const scopeType = input.scopeType ?? "empresa";
    if (!(AMBITOS as readonly string[]).includes(scopeType)) {
      validacion(`Ámbito inválido. Válidos: ${AMBITOS.join(", ")}.`);
    }

    const visibility = input.visibility ?? "institucional";
    if (!(VISIBILIDADES as readonly string[]).includes(visibility)) {
      validacion(`Visibilidad inválida. Válidas: ${VISIBILIDADES.join(", ")}.`);
    }

    const priority = input.priority ?? "media";
    if (!(PRIORIDADES as readonly string[]).includes(priority)) {
      validacion(`Prioridad inválida. Elige una de: ${PRIORIDADES.join(", ")}.`);
    }

    // El CHECK de la base ya lo impide, pero reventaría con el nombre de la
    // restricción dentro. Aquí se dice qué falta y por qué importa.
    const org = input.scopeOrganizationId ?? null;
    if (org !== null && !ES_UUID.test(String(org))) {
      validacion("La organización de la brecha no es válida: elígela de la lista.");
    }
    const etiqueta = String(input.scopeLabel ?? "").trim() || null;
    if (scopeType === "empresa") {
      if (!org || etiqueta) {
        validacion(
          "Una brecha de empresa se identifica con la organización, y sólo con ella: " +
            "sin saber de quién es, no se puede agrupar con ninguna otra.",
        );
      }
    } else if (!etiqueta || org) {
      validacion(
        `Una brecha de ${scopeType} se identifica con una etiqueta —el sector o el ` +
          `territorio—, y sólo con ella.`,
      );
    }

    if (visibility === "ecosistema" && señalaATercero(scopeType, org, ctx.organizationId)) {
      validacion(NO_SE_DELATA);
    }

    const headcount = Number(input.headcount ?? 1);
    if (!Number.isInteger(headcount) || headcount < 1) {
      validacion("Cuántas personas: un entero de 1 en adelante.");
    }

    const fila = rows(
      await t.query(
        `INSERT INTO training_gap
           (organization_id, created_by, title, description, scope_type,
            scope_organization_id, scope_label, headcount, priority, visibility)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *`,
        [
          ctx.organizationId, // de ctx, nunca del input (ADR-026)
          ctx.identityId,
          title,
          input.description ?? null,
          scopeType,
          org,
          etiqueta,
          headcount,
          priority,
          visibility,
        ],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "TrainingGapRegistered",
      subjectType: "training_gap",
      subjectId: String(fila?.id ?? ""),
    });
    return fila!;
  });

/** Las propias y las que otras compartieron: lo que la política deja ver. */
/** Cuantas hay EN TOTAL, que es lo que el tope mudo no decia. */
export const contarBrechas = async (tx: Tx, ctx: RequestContext): Promise<number> =>
  withTenantContext(tx, ctx, async (t) => {
    const fila = rows(await t.query(`SELECT count(*)::int AS n FROM training_gap`))[0] as
      | { n?: number }
      | undefined;
    return Number(fila?.n ?? 0);
  });

/*
 * Tenia `LIMIT 200` FIJO Y MUDO: cortaba y no lo decia. Doscientas de doscientas
 * y doscientas de trescientas se leen exactamente igual.
 *
 * Y el frontend YA mandaba `limit` via `conTope`, que este endpoint ignoraba.
 */
export const listarBrechas = async (
  tx: Tx,
  ctx: RequestContext,
  opciones: { limite: number; desplazamiento: number } = { limite: 100, desplazamiento: 0 },
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT g.*, o.legal_name
           FROM training_gap g
           JOIN organization o ON o.id = g.organization_id
          -- Desempate por id: ver capability.service. Sin el, paginar repite filas.
          ORDER BY g.created_at DESC, g.id
          LIMIT $1 OFFSET $2`,
        [opciones.limite, opciones.desplazamiento],
      ),
    ),
  );

/**
 * RF-002, la mitad que faltaba. La pantalla ordenaba «márcala como del
 * ecosistema» y no existía ni endpoint ni botón para hacerlo: la única forma era
 * acertar con la visibilidad al registrarla y, si no, la brecha se quedaba
 * encerrada para siempre.
 *
 * La otra mitad —retirar— es `retirarBrecha`, aquí abajo. Estuvo un ciclo
 * entero sin hacer porque RLS no le enseña a la dueña las agrupaciones que
 * OTRAS organizaciones hicieron con su brecha: ni podía verlas ni podía
 * decidir qué pasaba con ellas. 0035 lo resuelve en el motor.
 */
export const compartirBrecha = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const actual = rows(await t.query(`SELECT * FROM training_gap WHERE id = $1`, [id]))[0];
    // Ajena: no-encontrado y no «prohibido». Una brecha del ecosistema se ve
    // desde fuera, y decir «prohibido» confirmaría de quién es.
    if (!actual || String(actual.organization_id) !== ctx.organizationId) {
      noEncontrado("Esa brecha");
    }
    if (
      señalaATercero(
        String(actual!.scope_type),
        actual!.scope_organization_id == null
          ? null
          : String(actual!.scope_organization_id),
        ctx.organizationId,
      )
    ) {
      validacion(NO_SE_DELATA);
    }
    // Ya compartida: no se repite el evento. Auditar dos veces «la compartió»
    // haría creer que la retiró y la volvió a subir.
    if (actual!.visibility === "ecosistema") return actual!;

    const fila = rows(
      await t.query(
        `UPDATE training_gap SET visibility = 'ecosistema', updated_at = now()
          WHERE id = $1 RETURNING *`,
        [id],
      ),
    )[0]!;
    await registrarEvento(t, ctx, {
      eventType: "TrainingGapShared",
      subjectType: "training_gap",
      subjectId: id,
    });
    return fila;
  });

/**
 * RF-002 y RF-003: retirar del ecosistema lo que se compartió.
 *
 * ------------------------------------------------ POR QUÉ ARRASTRA EN VEZ DE NEGARSE
 *
 * El ciclo anterior lo dejó sin hacer con un motivo real: al bajar la
 * visibilidad, las agrupaciones que otras organizaciones hicieron con esa
 * brecha dejan de ser legítimas —agruparon porque estaba publicada—, y RLS no
 * se las enseña a la dueña, así que no podía ni saber cuántas hay.
 *
 * Se resuelve arrastrándolas, no negándose. Negarse mientras hubiera
 * agrupaciones le daría a QUIEN AGRUPA un veto sobre la decisión de la dueña, y
 * 0021 dice lo contrario con todas las letras: «no la decide quien agrupa».
 * Cualquier tercero podría dejar publicada a perpetuidad una brecha que su
 * dueña quiere retirar, con sólo meterla en un grupo.
 *
 * ------------------------------------------------------- QUÉ HACE EL SERVICIO Y QUÉ EL MOTOR
 *
 * El DELETE de aquí es para poder decir CUÁNTAS se deshicieron: el disparador de
 * 0035 no tiene por dónde devolver ese número. El control es el disparador —el
 * `UPDATE` directo desde cualquier otro camino también las barre— y esto es
 * cortesía, el mismo reparto que en `finalizarParticipacion`.
 *
 * Lo que sale hacia afuera es un número y nada más. De quién eran esas
 * agrupaciones es de otras organizaciones y no se cuenta.
 */
export const retirarBrecha = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<{ fila: Row; agrupacionesDeshechas: number }> =>
  withTenantContext(tx, ctx, async (t) => {
    const actual = rows(await t.query(`SELECT * FROM training_gap WHERE id = $1`, [id]))[0];
    // Ajena: no-encontrado y no «prohibido», igual que compartir. La brecha del
    // ecosistema SÍ se ve desde fuera, así que un 403 confirmaría de quién es.
    if (!actual || String(actual.organization_id) !== ctx.organizationId) {
      noEncontrado("Esa brecha");
    }
    // Ya estaba dentro de casa: 200 para que la pantalla no tenga que adivinar
    // el estado, cero deshechas y ningún evento. Auditar «la retiró» sin que
    // hubiera estado fuera diría que pasó algo que no pasó.
    if (actual!.visibility !== "ecosistema") {
      return { fila: actual!, agrupacionesDeshechas: 0 };
    }

    // `RETURNING` y no un DELETE a secas: el adaptador `Tx` devuelve las filas y
    // no el `rowCount`, así que sin él no hay forma de contar. Alcanza sólo a
    // las agrupaciones de ESTA brecha; las políticas de 0035 no dan más.
    const deshechas = rows(
      await t.query(
        `DELETE FROM training_gap_cluster_member WHERE gap_id = $1 RETURNING gap_id`,
        [id],
      ),
    ).length;

    const fila = rows(
      await t.query(
        `UPDATE training_gap SET visibility = 'institucional', updated_at = now()
          WHERE id = $1 RETURNING *`,
        [id],
      ),
    )[0]!;

    // El detalle lleva el número y no los grupos: los ids son de otras
    // organizaciones (data/privacidad.md §2.2).
    await registrarEvento(t, ctx, {
      eventType: "TrainingGapWithdrawn",
      subjectType: "training_gap",
      subjectId: id,
      detail: { groupingsUndone: deshechas },
    });
    return { fila, agrupacionesDeshechas: deshechas };
  });

export const crearGrupo = async (
  tx: Tx,
  ctx: RequestContext,
  input: { title?: string; rationale?: string },
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const title = String(input.title ?? "").trim();
    if (title.length < MIN_TITULO_GRUPO) {
      validacion(`El grupo necesita un título de al menos ${MIN_TITULO_GRUPO} caracteres.`);
    }
    const fila = rows(
      await t.query(
        `INSERT INTO training_gap_cluster (organization_id, created_by, title, rationale)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [ctx.organizationId, ctx.identityId, title, input.rationale ?? null],
      ),
    )[0]!;
    await registrarEvento(t, ctx, {
      eventType: "TrainingGapClusterCreated",
      subjectType: "training_gap_cluster",
      subjectId: String(fila.id),
    });
    return fila;
  });

/**
 * RF-003. Comprueba primero que la brecha se VE —RLS ya decidió eso— y deja que
 * la clave foránea compuesta imponga que además esté compartida. Las dos cosas:
 * la primera da un mensaje decente, la segunda es la que no se puede olvidar.
 */
export const agruparBrecha = async (
  tx: Tx,
  ctx: RequestContext,
  clusterId: string,
  gapId: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const grupo = rows(
      await t.query(`SELECT * FROM training_gap_cluster WHERE id = $1`, [clusterId]),
    )[0];
    if (!grupo || String(grupo.organization_id) !== ctx.organizationId) {
      noEncontrado("Ese grupo");
    }

    const brecha = rows(
      await t.query(
        `SELECT id, clusterable, organization_id FROM training_gap WHERE id = $1`,
        [gapId],
      ),
    )[0];

    // Dos casos distintos, y confundirlos le miente a alguien:
    //
    //  - No se ve: no-encontrado, sin más. Decir «existe pero no la
    //    compartieron» ya es contar algo de otra organización.
    //  - Se ve y es MÍA, pero no la compartí: aquí un 404 mentiría sobre una
    //    fila que quien pregunta tiene delante en su propia lista. Lo que
    //    corresponde es decirle qué le falta hacer.
    //
    // El tercer caso —ajena, visible y no agrupable— no existe: la política
    // sólo muestra de las demás las que están en `ecosistema`.
    if (!brecha) noEncontrado("Esa brecha");
    if (brecha!.clusterable !== true) {
      validacion(
        "Esa brecha no está compartida con el ecosistema, así que no se puede agrupar. " +
          "Agrupar es decir en voz alta que existe: la decisión es de quien la registró.",
      );
    }

    const fila = rows(
      await t.query(
        `INSERT INTO training_gap_cluster_member (cluster_id, gap_id)
         VALUES ($1, $2)
         ON CONFLICT (cluster_id, gap_id) DO NOTHING
         RETURNING *`,
        [clusterId, gapId],
      ),
    )[0] ?? { cluster_id: clusterId, gap_id: gapId };

    // El detalle lleva IDs y nada más (data/privacidad.md §2.2): el título de la
    // brecha es de otra organización y no tiene por qué quedar copiado aquí.
    await registrarEvento(t, ctx, {
      eventType: "TrainingGapClustered",
      subjectType: "training_gap_cluster",
      subjectId: clusterId,
      detail: { gapId },
    });
    return fila;
  });

/**
 * Defecto 4: el grupo era de sólo escritura. Devolvía un número de miembros y no
 * había forma de ver cuáles, así que agrupar mal no tenía vuelta atrás.
 *
 * Las brechas se leen a través de RLS, igual que la lista general: si una dejó
 * de estar disponible, no aparece. El grupo sí es propio y por eso el 404 de
 * arriba es correcto —el grupo de otra ni se mira—.
 */
export const listarMiembros = async (
  tx: Tx,
  ctx: RequestContext,
  clusterId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const grupo = rows(
      await t.query(`SELECT id FROM training_gap_cluster WHERE id = $1`, [clusterId]),
    )[0];
    if (!grupo) noEncontrado("Ese grupo");

    return rows(
      await t.query(
        `SELECT g.*, o.legal_name, m.added_at
           FROM training_gap_cluster_member m
           JOIN training_gap g ON g.id = m.gap_id
           JOIN organization o ON o.id = g.organization_id
          WHERE m.cluster_id = $1
          ORDER BY m.added_at ASC`,
        [clusterId],
      ),
    );
  });

/** Defecto 4, la otra mitad: 0021 concedió el DELETE por escrito para esto. */
export const desagruparBrecha = async (
  tx: Tx,
  ctx: RequestContext,
  clusterId: string,
  gapId: string,
): Promise<void> =>
  withTenantContext(tx, ctx, async (t) => {
    const grupo = rows(
      await t.query(`SELECT id FROM training_gap_cluster WHERE id = $1`, [clusterId]),
    )[0];
    if (!grupo) noEncontrado("Ese grupo");

    // `RETURNING` y no un DELETE a ciegas: sacar lo que ya no está devolvería
    // 200 y quien llama creería que deshizo algo.
    const borrada = rows(
      await t.query(
        `DELETE FROM training_gap_cluster_member
          WHERE cluster_id = $1 AND gap_id = $2
        RETURNING gap_id`,
        [clusterId, gapId],
      ),
    )[0];
    if (!borrada) noEncontrado("Esa brecha en este grupo");

    await registrarEvento(t, ctx, {
      eventType: "TrainingGapUnclustered",
      subjectType: "training_gap_cluster",
      subjectId: clusterId,
      detail: { gapId },
    });
  });

export const listarGrupos = async (tx: Tx, ctx: RequestContext): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT c.*, count(m.gap_id)::int AS miembros
           FROM training_gap_cluster c
           LEFT JOIN training_gap_cluster_member m ON m.cluster_id = c.id
          GROUP BY c.id
          ORDER BY c.created_at DESC`,
      ),
    ),
  );

/** RF-006. Nace en borrador: publicarla es decidir que ya se puede inscribir. */
export const crearOferta = async (
  tx: Tx,
  ctx: RequestContext,
  input: OfertaInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const title = String(input.title ?? "").trim();
    if (title.length < MIN_TITULO_OFERTA) {
      validacion(`La oferta necesita un título de al menos ${MIN_TITULO_OFERTA} caracteres.`);
    }

    const modality = input.modality ?? "presencial";
    if (!(MODALIDADES as readonly string[]).includes(modality)) {
      validacion(`Modalidad inválida. Válidas: ${MODALIDADES.join(", ")}.`);
    }

    // Por defecto «ecosistema», como hasta ahora; lo nuevo es decirlo antes del
    // CHECK de 0021, que lo convertía en 500 (H-71-05, #284).
    const visibility = input.visibility ?? "ecosistema";
    if (!(VISIBILIDADES as readonly string[]).includes(visibility)) {
      validacion(`Visibilidad inválida. Elige una de: ${VISIBILIDADES.join(", ")}.`);
    }

    const hours = input.hours == null ? null : Number(input.hours);
    if (hours !== null && (!Number.isInteger(hours) || hours < 1)) {
      validacion("Las horas son un entero de 1 en adelante.");
    }
    if (input.startsOn && input.endsOn && input.endsOn < input.startsOn) {
      validacion("La fecha de término no puede ser anterior a la de inicio.");
    }

    for (const [nombre, valor] of [
      ["de inicio", input.startsOn],
      ["de término", input.endsOn],
    ] as const) {
      if (valor != null && valor !== "" && !esFecha(String(valor))) {
        validacion(`La fecha ${nombre} no es una fecha (aaaa-mm-dd).`);
      }
    }

    const fila = rows(
      await t.query(
        `INSERT INTO training_offer
           (organization_id, created_by, title, description, modality, hours, level,
            starts_on, ends_on, visibility)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *`,
        [
          ctx.organizationId,
          ctx.identityId,
          title,
          input.description ?? null,
          modality,
          hours,
          input.level ?? null,
          input.startsOn ?? null,
          input.endsOn ?? null,
          visibility,
        ],
      ),
    )[0]!;
    await registrarEvento(t, ctx, {
      eventType: "TrainingOfferCreated",
      subjectType: "training_offer",
      subjectId: String(fila.id),
    });
    return fila;
  });

export const publicarOferta = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const actual = rows(await t.query(`SELECT * FROM training_offer WHERE id = $1`, [id]))[0];
    if (!actual || String(actual.organization_id) !== ctx.organizationId) {
      noEncontrado("Esa oferta");
    }
    if (actual!.status === "cerrada") {
      throw new DomainError(ErrorCodes.CONFLICT, "Esa oferta está cerrada.");
    }
    const fila = rows(
      await t.query(
        `UPDATE training_offer SET status = 'vigente', updated_at = now()
          WHERE id = $1 RETURNING *`,
        [id],
      ),
    )[0]!;
    await registrarEvento(t, ctx, {
      eventType: "TrainingOfferPublished",
      subjectType: "training_offer",
      subjectId: id,
    });
    return fila;
  });

/**
 * El WHERE de las ofertas, en un solo sitio.
 *
 * Existe para que el conteo y la pagina no puedan divergir: si el filtro se
 * escribiera dos veces, el dia que alguien lo cambie en una sola de las dos, el
 * total dejaria de corresponder a lo que se ve y nadie lo notaria.
 */
const dondeDeOferta = (q: string | undefined, valores: unknown[]): string => {
  if (!q) return "";
  valores.push(String(q).trim());
  return `WHERE to_tsvector('spanish', f.title || ' ' || coalesce(f.description, ''))
             @@ plainto_tsquery('spanish', $${valores.length})`;
};

/** Cuantas ofertas hay EN TOTAL con este filtro, que es lo que el tope mudo no decia. */
export const contarOfertas = async (
  tx: Tx,
  ctx: RequestContext,
  filtros: { q?: string | undefined } = {},
): Promise<number> =>
  withTenantContext(tx, ctx, async (t) => {
    const valores: unknown[] = [];
    const donde = dondeDeOferta(filtros.q, valores);
    const fila = rows(
      await t.query(
        `SELECT count(*)::int AS n
           FROM training_offer f
           JOIN organization o ON o.id = f.organization_id
           ${donde}`,
        valores,
      ),
    )[0] as { n?: number } | undefined;
    return Number(fila?.n ?? 0);
  });

/*
 * RF-004. Lo que la política deja ver: las propias y las vigentes ajenas.
 *
 * Tenia `LIMIT 200` FIJO Y MUDO — el mismo defecto que ya se cerro en brechas y
 * en los otros cuatro listados, y el unico de la familia que quedaba: cortaba y
 * no lo decia. Doscientas de doscientas y doscientas de trescientas se leen
 * exactamente igual, asi que la oferta 201 no existia para quien miraba la
 * pantalla y nada se lo advertia.
 *
 * No es cosmetico: con el catalogo lleno, un gestor concluye «no hay oferta para
 * esta brecha» y decide con eso.
 */
export const buscarOfertas = async (
  tx: Tx,
  ctx: RequestContext,
  filtros: { q?: string | undefined },
  opciones: { limite: number; desplazamiento: number } = { limite: 100, desplazamiento: 0 },
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const valores: unknown[] = [];
    const donde = dondeDeOferta(filtros.q, valores);
    return rows(
      await t.query(
        `SELECT f.*, o.legal_name
           FROM training_offer f
           JOIN organization o ON o.id = f.organization_id
           ${donde}
          -- Desempate por id: ver capability.service. Sin el, paginar repite filas.
          ORDER BY f.updated_at DESC, f.id
          LIMIT $${valores.length + 1} OFFSET $${valores.length + 2}`,
        [...valores, opciones.limite, opciones.desplazamiento],
      ),
    );
  });

/** RF-005. */
export const vincularOfertaConBrecha = async (
  tx: Tx,
  ctx: RequestContext,
  offerId: string,
  gapId: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const oferta = rows(
      await t.query(`SELECT * FROM training_offer WHERE id = $1`, [offerId]),
    )[0];
    if (!oferta || String(oferta.organization_id) !== ctx.organizationId) {
      noEncontrado("Esa oferta");
    }
    const brecha = rows(await t.query(`SELECT id FROM training_gap WHERE id = $1`, [gapId]))[0];
    if (!brecha) noEncontrado("Esa brecha");

    const fila = rows(
      await t.query(
        `INSERT INTO training_offer_gap (offer_id, gap_id) VALUES ($1, $2)
         ON CONFLICT (offer_id, gap_id) DO NOTHING RETURNING *`,
        [offerId, gapId],
      ),
    )[0] ?? { offer_id: offerId, gap_id: gapId };

    await registrarEvento(t, ctx, {
      eventType: "TrainingOfferGapLinked",
      subjectType: "training_offer",
      subjectId: offerId,
      detail: { gapId },
    });
    return fila;
  });

/**
 * RF-007. `personLabel` y no una identidad: hoy no existe el rol de estudiante
 * —lo mismo que bloqueó RF-005 de M07—, así que se registra a quién inscribió la
 * institución sin inventar una cuenta que la plataforma no puede autenticar.
 */
export const inscribir = async (
  tx: Tx,
  ctx: RequestContext,
  offerId: string,
  input: { personLabel?: string; personId?: string },
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const oferta = rows(
      await t.query(`SELECT * FROM training_offer WHERE id = $1`, [offerId]),
    )[0];
    if (!oferta) noEncontrado("Esa oferta");

    const label = String(input.personLabel ?? "").trim();
    if (label.length < MIN_NOMBRE_INSCRIPCION) {
      validacion(
        `Hace falta a nombre de quién va la inscripción (al menos ${MIN_NOMBRE_INSCRIPCION} caracteres).`,
      );
    }

    const fila = rows(
      await t.query(
        `INSERT INTO training_enrollment
           (offer_id, organization_id, created_by, person_label, person_id)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [offerId, ctx.organizationId, ctx.identityId, label, input.personId ?? null],
      ),
    )[0]!;
    // Sin `person_label` en el detalle: es una persona identificable y el
    // detalle sólo lleva IDs y códigos (data/privacidad.md §2.2).
    await registrarEvento(t, ctx, {
      eventType: "TrainingEnrollmentCreated",
      subjectType: "training_enrollment",
      subjectId: String(fila.id),
      detail: { offerId },
    });
    return fila;
  });

/**
 * RF-008. Finalizar EQUIVALE a decir cómo terminó: la base no admite lo otro.
 *
 * Y se finaliza UNA vez. Antes la segunda llamada respondía 200 igual que la
 * primera, pisaba `result` y `result_note` y no dejaba evento: la nota original
 * desaparecía sin que quedara constancia de que había existido. La evidencia no
 * se corrige encima —lo mismo que `audit_event` append-only o un acta de
 * reunión—; si de verdad estaba mal, se inscribe otra vez y quedan las dos filas
 * con sus fechas, que es lo que permite ver que hubo una corrección.
 *
 * El 409 de aquí es para que el mensaje se entienda. El control es el disparador
 * de 0025: sin él, cualquier otro camino a la tabla vuelve a perder la nota.
 */
export const finalizarParticipacion = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: { result?: string; note?: string; completedOn?: string },
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const actual = rows(
      await t.query(`SELECT * FROM training_enrollment WHERE id = $1`, [id]),
    )[0];
    if (!actual || String(actual.organization_id) !== ctx.organizationId) {
      noEncontrado("Esa participación");
    }
    if (actual!.status === "finalizada") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Esa participación ya está finalizada y su resultado no se reescribe. " +
          "Si el registro estaba mal, inscribe de nuevo a la persona: así quedan las " +
          "dos anotaciones con sus fechas y se ve que hubo una corrección.",
      );
    }

    const result = String(input.result ?? "");
    if (!(RESULTADOS as readonly string[]).includes(result)) {
      validacion(
        `Finalizar exige decir cómo terminó. Válidos: ${RESULTADOS.join(", ")}. ` +
          `Una participación marcada como terminada sin resultado ocupa el lugar de un dato ` +
          `y no es uno.`,
      );
    }

    const completedOn = input.completedOn ?? null;
    if (completedOn !== null && completedOn !== "" && !esFecha(String(completedOn))) {
      validacion("La fecha de término no es una fecha (aaaa-mm-dd).");
    }

    const fila = rows(
      await t.query(
        `UPDATE training_enrollment
            SET status = 'finalizada', completed_on = COALESCE($2::date, current_date),
                result = $3, result_note = $4, updated_at = now()
          WHERE id = $1
        RETURNING *`,
        [id, completedOn === "" ? null : completedOn, result, input.note ?? null],
      ),
    )[0]!;
    // `result` es un código cerrado, no texto libre: cabe en el detalle. La nota
    // no, que la escribe una persona sobre otra.
    await registrarEvento(t, ctx, {
      eventType: "TrainingEnrollmentCompleted",
      subjectType: "training_enrollment",
      subjectId: id,
      detail: { result },
    });
    return fila;
  });

export const listarParticipaciones = async (
  tx: Tx,
  ctx: RequestContext,
  offerId: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    const filas = rows(
      await t.query(
        `SELECT * FROM training_enrollment WHERE offer_id = $1 ORDER BY created_at DESC`,
        [offerId],
      ),
    );
    /*
     * #323. Sin filas hay dos casos y antes se respondía igual a los dos, 200
     * con `[]`: la oferta existe y no tiene nada, o no existe —o es de otra
     * organización, que para quien pregunta es lo mismo—. La existencia se
     * mira AQUÍ, bajo el inquilino: es la RLS quien decide qué «existe», y por
     * eso lo ajeno y lo inexistente salen con el mismo 404. Se mira sólo cuando
     * no hay filas: quien ve alguna participación ya tiene derecho a la lista, y
     * exigirle además ver el padre le quitaría una lectura que la política le da.
     */
    if (filas.length === 0) {
      const padre = rows(await t.query(`SELECT 1 FROM training_offer WHERE id = $1`, [offerId]));
      if (padre.length === 0) noEncontrado("Esa oferta", QUE_HACER_CON_UN_LISTADO);
    }
    return filas;
  });
