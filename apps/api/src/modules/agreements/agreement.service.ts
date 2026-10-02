/**
 * Servicio de dominio Convenios — M06 (VT-M06-RF-001 a RF-007).
 * DDL: db/migrations/0017_convenios.sql.
 *
 * ------------------------------------------------- VENCIDO SE CALCULA, NO SE GUARDA
 *
 * La base sólo admite `borrador`, `vigente` y `terminado`. «Vencido» no es un
 * estado: es una comparación con la fecha de hoy. Guardarlo obligaría a que
 * alguien ejecutara algo para que fuese cierto, y el día que nadie lo ejecute el
 * sistema diría «vigente» de un convenio caducado hace meses —una mentira con
 * aspecto de dato—.
 *
 * Y sí, en 0014 la caducidad de una invitación SÍ se materializa. La diferencia
 * es real y no es descuido: la de una invitación es terminal —la ventana se
 * cerró—, mientras que un convenio vencido puede prorrogarse mañana y volver a
 * estar vigente. Un estado que puede desandarse no se guarda.
 */
import { comoDia } from "../../bandeja/pendiente";
import type { RequestContext } from "@vt/contracts";
import {
  DomainError,
  ErrorCodes,
  MIN_MOTIVO_TERMINO_CONVENIO,
} from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";
import { isUuid } from "../../db/membership.repository";
import { exigirIdDelCuerpo } from "../../common/uuid";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

/** Lo que la base admite en `status`. Fíjate en lo que NO está. */
export const ESTADOS_GUARDABLES = ["borrador", "vigente", "terminado"] as const;

/** Lo que una persona ve. `vencido` y `por_comenzar` sólo existen aquí. */
export const ESTADOS_EFECTIVOS = [
  "borrador",
  "por_comenzar",
  "vigente",
  "vencido",
  "terminado",
] as const;

export const TIPOS_DE_CONVENIO = [
  "marco",
  "especifico",
  "carta_intencion",
  "memorandum",
] as const;

export const PAPELES_DE_PARTE = ["firmante", "adherente", "patrocinador"] as const;

/**
 * Cuántos días antes se avisa de un vencimiento. **Sí lleva valor por defecto**,
 * a diferencia del umbral small-N de M10: equivocarse aquí no expone a nadie,
 * sólo cambia cuántas filas se listan. No toda ausencia de decisión merece
 * bloquear.
 */
export const DIAS_DE_AVISO_POR_DEFECTO = 60;

/*
 * El mínimo del motivo de término vive en `@vt/contracts`
 * (`MIN_MOTIVO_TERMINO_CONVENIO`, #280): la pantalla lo lee de ahí. Diez, como
 * la nota de cierre de un proyecto: con cinco cabe «corto».
 */

export interface ConvenioInput {
  title?: string;
  kind?: string;
  summary?: string;
  signedOn?: string;
  validFrom?: string;
  validUntil?: string;
}

const validacion = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensaje);
};

const noEncontrado = (que: string): never => {
  throw new DomainError(ErrorCodes.NOT_FOUND, `${que} no existe o no está disponible.`);
};

/**
 * Fecha como día ISO, sin hora: comparar convenios por milisegundos no tiene
 * sentido.
 *
 * Trata el `Date` aparte a propósito. `node-pg` devuelve las columnas `date`
 * como objetos `Date`, no como texto, y `String(new Date(...))` da «Sat Aug 06
 * 2026 ...»: cortar sus diez primeros caracteres produce «Sat Aug 0», que al
 * compararse con «2026-09-05» sale mayor porque «S» > «2». El resultado era que
 * TODO convenio parecía «por comenzar». Sólo se vio contra PostgreSQL real: las
 * pruebas unitarias le pasaban cadenas ISO y no tocaban este camino.
 */
export const dia = (v: unknown): string | null => {
  if (!v) return null;
  // Los campos del calendario del `Date`, y NO `toISOString()`. `node-pg`
  // construye la fecha en medianoche LOCAL, así que pasarla por UTC la corre al
  // día anterior en cualquier huso positivo: la misma clase de error que el
  // defecto de más abajo, en la otra dirección. Aquí no hay que convertir nada
  // —una columna `date` ya es un día de calendario, sin huso— sólo leerla.
  if (v instanceof Date) {
    const mm = String(v.getMonth() + 1).padStart(2, "0");
    const dd = String(v.getDate()).padStart(2, "0");
    return `${v.getFullYear()}-${mm}-${dd}`;
  }
  const s = String(v);
  return s.length >= 10 ? s.slice(0, 10) : s;
};

/**
 * ------------------------------------------------------ EL DÍA ES EL DE CHILE
 *
 * El servidor corre en UTC y quien mira la pantalla está en Chile. Entre las
 * 20:00 y la medianoche el día UTC ya es el siguiente, así que `vencido` se
 * calculaba contra mañana: TODAS las noches, durante horas, un convenio que
 * valía «hasta hoy» se mostraba «Vencido». Medido el 05-09-2026.
 *
 * La zona es del dominio y no del despliegue: la institución es chilena y sus
 * convenios vencen a la medianoche de Chile aunque el proceso se mude de
 * región. Por eso es una constante aquí y no `TZ` del entorno, que cambiaría el
 * resultado del negocio al cambiar de servidor.
 *
 * Y no se resta un número fijo de horas: Chile alterna UTC-3 y UTC-4, así que
 * cualquier desfase escrito a mano acierta medio año.
 */
export const ZONA_HORARIA = "America/Santiago";

const PARTES_DEL_DIA = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONA_HORARIA,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** El día de calendario que es en Chile en ese instante, como `YYYY-MM-DD`. */
export const diaEnChile = (instante: Date): string => {
  // `formatToParts` y no `format()`: el formato de `en-CA` es ISO hoy, pero
  // depende de los datos de la ICU, y un `05/09/2026` silencioso rompería toda
  // comparación de cadenas de este archivo sin dar error.
  const p = Object.fromEntries(
    PARTES_DEL_DIA.formatToParts(instante).map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}`;
};

/**
 * El mismo día, calculado por PostgreSQL. `porVencer` compara en la base —dos
 * relojes distintos harían que la lista cambiara según qué servidor
 * respondiera— pero la base corre en UTC, así que `CURRENT_DATE` traía el
 * defecto de arriba a la consulta.
 *
 * El instante es un parámetro para que una prueba pueda pinchar uno de la
 * franja mala; en producción entra `now()` y el reloj sigue siendo el de la
 * base.
 */
export const diaEnChileSQL = (instante: string = "now()"): string =>
  `((${instante}) AT TIME ZONE '${ZONA_HORARIA}')::date`;

/**
 * RF-006. El reloj entra como argumento y no se lee dentro: un test que
 * dependiera de la fecha real caducaría solo.
 */
export function estadoEfectivo(
  convenio: { status: string; valid_from?: unknown; valid_until?: unknown },
  hoy: Date,
): (typeof ESTADOS_EFECTIVOS)[number] {
  // Terminado y borrador mandan sobre las fechas: los decidió una persona. Un
  // convenio terminado en marzo no vuelve a estar vigente porque su ventana
  // llegue hasta diciembre.
  if (convenio.status === "terminado") return "terminado";
  if (convenio.status === "borrador") return "borrador";

  const desde = dia(convenio.valid_from);
  const hasta = dia(convenio.valid_until);
  const referencia = diaEnChile(hoy);

  if (desde && referencia < desde) return "por_comenzar";
  // `>` y no `>=`: un convenio que vence «el 15» vale el 15. Cortarlo un día
  // antes es el tipo de error que nadie nota hasta una auditoría.
  if (hasta && referencia > hasta) return "vencido";
  return "vigente";
}

const leerConvenio = async (t: Tx, ctx: RequestContext, id: string): Promise<Row> => {
  // Un id que no es uuid revienta en PostgreSQL con «invalid input syntax» y
  // sale como 500. Es la MISMA respuesta que un convenio ajeno (B3 SS33): que
  // el error cambie segun la forma del id ya dice si existe.
  if (!isUuid(id)) noEncontrado("Ese convenio");
  const fila = rows(await t.query(`SELECT * FROM agreement WHERE id = $1`, [id]))[0];
  if (!fila || String(fila.organization_id) !== ctx.organizationId) noEncontrado("Ese convenio");
  return fila!;
};

/**
 * El convenio existe y es de esta organizacion, o 404. Lo usan los documentos
 * (RF-004), que viven en otro archivo y no pueden repetir esta comprobacion sin
 * arriesgarse a que las dos se separen.
 */
export const exigirConvenioVisible = async (
  t: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row> => leerConvenio(t, ctx, id);

/** RF-001. Nace en borrador: firmar es otra cosa que registrar. */
export const crearConvenio = async (
  tx: Tx,
  ctx: RequestContext,
  input: ConvenioInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const title = String(input.title ?? "").trim();
    if (!title) validacion("El convenio necesita un título.");

    const kind = input.kind ?? "marco";
    if (!(TIPOS_DE_CONVENIO as readonly string[]).includes(kind)) {
      validacion(`Tipo inválido. Válidos: ${TIPOS_DE_CONVENIO.join(", ")}.`);
    }

    const fila = rows(
      await t.query(
        `INSERT INTO agreement
           (organization_id, created_by, title, kind, summary, signed_on, valid_from, valid_until)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          ctx.organizationId, // de ctx, nunca del input
          ctx.identityId,
          title,
          kind,
          input.summary ?? null,
          input.signedOn ?? null,
          input.validFrom ?? null,
          input.validUntil ?? null,
        ],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "AgreementRegistered",
      subjectType: "agreement",
      subjectId: String(fila?.id ?? ""),
    });
    return fila!;
  });

/**
 * RF-003. Poner en vigencia exige las dos fechas: sin ellas no se puede alertar.
 *
 * Y exige, además, que el convenio no esté terminado. Era la única de las tres
 * transiciones que no miraba el estado actual: el UPDATE salía, el CHECK
 * `agreement_terminacion_coherente` —que ata `terminated_on` y el motivo a
 * `status='terminado'`— lo rechazaba, y la ruta respondía 500
 * VT_INTERNAL_ERROR. Justo el error que esta función ya evitaba para las
 * fechas, cometido con el estado. Ahora es simétrica con `terminarConvenio`,
 * que responde 409 al terminar dos veces.
 */
export const activarConvenio = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: { validFrom?: string; validUntil?: string },
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const actual = await leerConvenio(t, ctx, id);

    // Reabrir un convenio terminado es una decisión de negocio que nadie ha
    // tomado —ni el DDL la admite, porque el motivo y la fecha de término
    // tendrían que borrarse—. 409 y no 400: no es que el cuerpo esté mal, es
    // que el convenio está en otro estado.
    if (actual.status === "terminado") {
      throw new DomainError(
        ErrorCodes.CONFLICT,
        "Ese convenio está terminado y no vuelve a ponerse en vigencia. " +
          "Registra uno nuevo si las partes acordaron continuar.",
      );
    }

    const desde = input.validFrom ?? dia(actual.valid_from);
    const hasta = input.validUntil ?? dia(actual.valid_until);

    // El CHECK de la base ya lo impide, pero reventaría con el nombre de la
    // restricción dentro (B3 §32). Aquí se dice qué falta.
    if (!desde || !hasta) {
      validacion(
        "Un convenio vigente necesita desde cuándo y hasta cuándo: sin eso no se " +
          "puede medir cuántos están activos ni avisar de su vencimiento.",
      );
    }
    if (hasta! < desde!) {
      validacion("La fecha de término no puede ser anterior a la de inicio.");
    }

    const fila = rows(
      await t.query(
        `UPDATE agreement
            SET status = 'vigente', valid_from = $2, valid_until = $3, updated_at = now()
          WHERE id = $1
        RETURNING *`,
        [id, desde, hasta],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "AgreementActivated",
      subjectType: "agreement",
      subjectId: id,
    });
    return fila!;
  });

/** Terminar es una decisión de una persona, con fecha y motivo. */
export const terminarConvenio = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  motivo: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const limpio = String(motivo ?? "").trim();
    if (limpio.length < MIN_MOTIVO_TERMINO_CONVENIO) {
      validacion(
        `Terminar un convenio necesita un motivo de al menos ${MIN_MOTIVO_TERMINO_CONVENIO} ` +
          "caracteres: sin él nadie sabrá por qué dejó de valer.",
      );
    }
    const actual = await leerConvenio(t, ctx, id);
    if (actual.status === "terminado") {
      throw new DomainError(ErrorCodes.CONFLICT, "Ese convenio ya está terminado.");
    }

    const fila = rows(
      await t.query(
        // El día de Chile y no `CURRENT_DATE`: la base corre en UTC, así que
        // terminar un convenio a las 21:00 lo fechaba MAÑANA. Un registro que
        // dice que algo dejó de valer un día que todavía no ha llegado.
        `UPDATE agreement
            SET status = 'terminado', terminated_on = ${diaEnChileSQL()},
                termination_note = $2, updated_at = now()
          WHERE id = $1
        RETURNING *`,
        [id, limpio],
      ),
    )[0];

    await registrarEvento(t, ctx, {
      eventType: "AgreementTerminated",
      subjectType: "agreement",
      subjectId: id,
    });
    return fila!;
  });

/** RF-002. */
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
    await leerConvenio(t, ctx, id);
    // Vacía o malformada reventaba el SELECT de abajo con 22P02 (QA de #223; #284).
    exigirIdDelCuerpo(organizationId, {
      falta: "Falta la organización (organizationId): elige la que se suma al convenio.",
      noExiste: "Esa organización no existe o no está disponible.",
    });

    // `organization` no está bajo RLS, así que se comprueba a mano para
    // responder 404 en vez de dejar reventar la clave foránea.
    const existe = rows(
      await t.query(`SELECT 1 FROM organization WHERE id = $1`, [organizationId]),
    );
    if (existe.length === 0) noEncontrado("Esa organización");

    await t.query(
      `INSERT INTO agreement_organization (agreement_id, organization_id, role)
       VALUES ($1, $2, $3)
       ON CONFLICT (agreement_id, organization_id) DO UPDATE SET role = EXCLUDED.role`,
      [id, organizationId, papel],
    );

    // Auditar sumar y no desligar dejaría un rastro que sólo cuenta la mitad:
    // se vería una parte que desaparece sin que conste que alguna vez estuvo.
    // Es el reparto que M08 ya tiene en sus dos puente (`TrainingGapClustered`
    // y `TrainingGapUnclustered`).
    await registrarEvento(t, ctx, {
      eventType: "AgreementPartyAdded",
      subjectType: "agreement",
      subjectId: id,
      detail: { organizationId, role: papel },
    });
  });

/**
 * RF-002, la vuelta atrás. El mismo argumento que desligar un proyecto:
 * relacionar una parte por error y no poder deshacerlo dejaría una relación
 * falsa para siempre, y ahí no hay nada firmado que proteger. Borrar el
 * convenio sigue sin poderse, y por eso 0017 concede DELETE sobre
 * `agreement_organization` y no sobre `agreement`.
 *
 * ------------------------------------------ NO SE IMPIDE QUEDARSE SIN NINGUNA PARTE
 *
 * Se pensó y se decidió que no, con la base delante.
 *
 * El congelado (ANX-08 hoja 4, VT-M06-RF-002) pide «relacionar múltiples
 * organizaciones en un convenio»: es una capacidad, no una cardinalidad mínima.
 * Y el módulo ya fabrica convenios con cero partes por dos puertas —registrar y
 * activar, medido: se pone `vigente` sin ninguna—, así que cerrar la tercera
 * impediría llegar a un estado que él mismo produce, y dejaría clavada para
 * siempre la primera parte que alguien sumó por error: justo lo que este
 * borrado viene a arreglar.
 *
 * «Cero partes» tampoco es «convenio sin nadie»: `agreement.organization_id` —la
 * organización que lo registra y lo gobierna— consta siempre y no está aquí.
 *
 * Si el negocio quisiera un mínimo, el sitio no es este servicio. Un CHECK no
 * puede mirar otra tabla, así que serían dos disparadores —uno al pasar a
 * `vigente` y otro al borrar la última—, y esa decisión no la ha tomado nadie.
 * Imponerla sólo aquí sería rodeable con un DELETE directo: teatro.
 */
export const desligarParte = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  organizationId: string,
): Promise<void> =>
  withTenantContext(tx, ctx, async (t) => {
    await leerConvenio(t, ctx, id);
    // Un id que no es uuid revienta con «invalid input syntax» y sale como 500;
    // la respuesta tiene que ser la misma que la de una parte que no está.
    if (!isUuid(organizationId)) noEncontrado("Esa parte");

    // `RETURNING` y no un DELETE a ciegas: sacar lo que ya no está devolvería
    // 200 y quien llama creería que deshizo algo.
    const borrada = rows(
      await t.query(
        `DELETE FROM agreement_organization
          WHERE agreement_id = $1 AND organization_id = $2
        RETURNING organization_id`,
        [id, organizationId],
      ),
    )[0];
    if (!borrada) noEncontrado("Esa parte en este convenio");

    await registrarEvento(t, ctx, {
      eventType: "AgreementPartyRemoved",
      subjectType: "agreement",
      subjectId: id,
      detail: { organizationId },
    });
  });

/**
 * RF-005. El proyecto tiene que ser VISIBLE: la clave foránea lo aceptaría
 * igual, porque las comprobaciones de integridad de PostgreSQL no atraviesan
 * RLS —medido el 05-09-2026 con la evidencia de entregables—.
 */
export const relacionarProyecto = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  projectId: string,
): Promise<void> =>
  withTenantContext(tx, ctx, async (t) => {
    await leerConvenio(t, ctx, id);
    // Sin proyecto, o con uno que no es un uuid, el SELECT de abajo reventaba
    // con 22P02 y salía 500 (hallazgo H-71-09 y QA de #223; #284).
    exigirIdDelCuerpo(projectId, {
      falta: "Falta el proyecto (projectId): elige el que quieres relacionar con el convenio.",
      noExiste: "Ese proyecto no existe o no está disponible.",
    });
    const proyecto = rows(await t.query(`SELECT 1 FROM project WHERE id = $1`, [projectId]));
    if (proyecto.length === 0) noEncontrado("Ese proyecto");

    await t.query(
      `INSERT INTO agreement_project (agreement_id, project_id)
       VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [id, projectId],
    );
  });

/**
 * El gemelo de `desligarParte`, y hasta hoy con el defecto que aquella evita:
 * era un DELETE a ciegas que respondia 200 aunque no alcanzara ninguna fila, y
 * quien llamaba creia que habia deshecho algo. Un id que no es uuid, ademas,
 * salia como 500 en vez de 404.
 *
 * Se corrige aqui porque dejar los dos borrados del modulo con respuestas
 * distintas para el mismo caso es peor que tener los dos mal: quien lea uno
 * dara por buena la otra.
 */
export const desligarProyecto = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  projectId: string,
): Promise<void> =>
  withTenantContext(tx, ctx, async (t) => {
    await leerConvenio(t, ctx, id);
    if (!isUuid(projectId)) noEncontrado("Ese proyecto");
    const borrada = rows(
      await t.query(
        `DELETE FROM agreement_project
          WHERE agreement_id = $1 AND project_id = $2
        RETURNING project_id`,
        [id, projectId],
      ),
    )[0];
    if (!borrada) noEncontrado("Ese proyecto en este convenio");
  });

/**
 * RF-005. Sin este listado la pantalla puede relacionar proyectos y no puede
 * ensenar cuales relaciono: relacionar a ciegas es peor que no poder hacerlo.
 *
 * El JOIN a `project` va bajo el mismo tenant, asi que si un proyecto dejara de
 * ser visible desapareceria de aqui en vez de salir como un uuid suelto.
 */
export const listarProyectos = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    await leerConvenio(t, ctx, id);
    return rows(
      await t.query(
        `SELECT ap.project_id, p.title, p.status, ap.linked_at
           FROM agreement_project ap
           JOIN project p ON p.id = ap.project_id
          WHERE ap.agreement_id = $1
          ORDER BY p.title`,
        [id],
      ),
    );
  });

/** Cuantos hay EN TOTAL, que es lo que una pagina llena no dice. */
export const contarConvenios = async (tx: Tx, ctx: RequestContext): Promise<number> =>
  withTenantContext(tx, ctx, async (t) => {
    const fila = rows(await t.query(`SELECT count(*)::int AS n FROM agreement`, []))[0] as
      | { n?: number }
      | undefined;
    return Number(fila?.n ?? 0);
  });

/*
 * Se acota desde el 12-09-2026. Antes devolvia TODOS los convenios de la
 * organizacion, sin tope y sin decir cuantos eran.
 *
 * Medido en una base de laboratorio con 50.000 filas:
 *
 *   sin acotar    277 ms   ordenacion EN DISCO (merge externo de 6,7 MB)   22 MB
 *   LIMIT 5000    101 ms   top-N en memoria (1,8 MB)                       ~2 MB
 *   LIMIT 100      58 ms   top-N en memoria (50 kB)                        42 kB
 *
 * Y esos 22 MB eran con las columnas de texto VACIAS: las filas sinteticas solo
 * traian `title`. Con `summary` y `termination_note` reales, mas.
 *
 * El ORDER BY va sobre un COALESCE, que ningun indice puede servir: por eso
 * poner indices NO arregla esto y solo acotar lo arregla.
 *
 * El `SELECT *` se queda a proposito: la lista del frontend pinta `summary` y
 * `terminationNote`, asi que recortar columnas exigiria saber cuales necesita
 * CADA pantalla y arriesga romperlas. La ganancia grande es pasar de 50.000
 * filas a 100; lo otro es de segundo orden.
 */
export const listarConvenios = async (
  tx: Tx,
  ctx: RequestContext,
  opciones: { limite: number; desplazamiento: number },
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT * FROM agreement
          ORDER BY COALESCE(valid_until, '9999-12-31'), title
          LIMIT $1 OFFSET $2`,
        [opciones.limite, opciones.desplazamiento],
      ),
    ),
  );

export const listarPartes = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) => {
    await leerConvenio(t, ctx, id);
    return rows(
      await t.query(
        `SELECT ao.organization_id, ao.role, o.legal_name
           FROM agreement_organization ao
           JOIN organization o ON o.id = ao.organization_id
          WHERE ao.agreement_id = $1
          ORDER BY o.legal_name`,
        [id],
      ),
    );
  });

/**
 * RF-007. Los que vencen dentro de la ventana y siguen vigentes. La comparación
 * la hace la base, no el reloj del proceso: dos relojes distintos harían que la
 * lista cambiara según qué servidor respondiera. Pero contra el día de CHILE,
 * no contra `CURRENT_DATE`: la base corre en UTC y de 20:00 a medianoche eso
 * adelantaba la ventana un día entero.
 */
export const porVencer = async (
  tx: Tx,
  ctx: RequestContext,
  dias: number = DIAS_DE_AVISO_POR_DEFECTO,
): Promise<Row[]> => {
  if (!Number.isInteger(dias) || dias < 0) {
    validacion("La ventana de aviso se mide en días completos y no puede ser negativa.");
  }
  return withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT * FROM agreement
          WHERE status = 'vigente'
            AND valid_until IS NOT NULL
            AND valid_until <= ${diaEnChileSQL()} + ($1 || ' days')::interval
          ORDER BY valid_until`,
        [dias],
      ),
    ),
  );
};

/**
 * Convenios vigentes que caducan — VT-CORE-RF-001.
 *
 * Un convenio no se «hace»: se renueva o se deja morir, y las dos cosas hay que
 * decidirlas ANTES de la fecha. Por eso entra en la bandeja mientras está
 * vigente y con fecha de fin, y no cuando ya venció: entonces ya no hay decisión
 * que tomar, hay un hecho.
 */
export const pendientes = async (tx: Tx, ctx: RequestContext) =>
  withTenantContext(tx, ctx, async (t) => {
    const filas = rows(
      await t.query(
        `SELECT id, title, status, valid_until
           FROM agreement
          WHERE status = 'vigente' AND valid_until IS NOT NULL
          ORDER BY valid_until ASC`,
      ),
    );
    return filas.map((f) => ({
      tipo: "agreement",
      id: String(f.id),
      titulo: String(f.title),
      estado: String(f.status),
      siguienteAccion: "Decidir si se renueva antes de que venza, o dejar escrito que no se renueva.",
      plazo: comoDia(f.valid_until),
    }));
  });
