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
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import { withTenantContext, type Tx } from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";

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

/** Los mismos que la nota de cierre de un proyecto. Con cinco cabe «corto». */
const MIN_MOTIVO = 10;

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
const dia = (v: unknown): string | null => {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = String(v);
  return s.length >= 10 ? s.slice(0, 10) : s;
};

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
  const referencia = hoy.toISOString().slice(0, 10);

  if (desde && referencia < desde) return "por_comenzar";
  // `>` y no `>=`: un convenio que vence «el 15» vale el 15. Cortarlo un día
  // antes es el tipo de error que nadie nota hasta una auditoría.
  if (hasta && referencia > hasta) return "vencido";
  return "vigente";
}

const leerConvenio = async (t: Tx, ctx: RequestContext, id: string): Promise<Row> => {
  const fila = rows(await t.query(`SELECT * FROM agreement WHERE id = $1`, [id]))[0];
  if (!fila || String(fila.organization_id) !== ctx.organizationId) noEncontrado("Ese convenio");
  return fila!;
};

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

/** RF-003. Poner en vigencia exige las dos fechas: sin ellas no se puede alertar. */
export const activarConvenio = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  input: { validFrom?: string; validUntil?: string },
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const actual = await leerConvenio(t, ctx, id);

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
    if (limpio.length < MIN_MOTIVO) {
      validacion(
        "Terminar un convenio necesita un motivo: sin él nadie sabrá por qué dejó " +
          "de valer.",
      );
    }
    const actual = await leerConvenio(t, ctx, id);
    if (actual.status === "terminado") {
      throw new DomainError(ErrorCodes.CONFLICT, "Ese convenio ya está terminado.");
    }

    const fila = rows(
      await t.query(
        `UPDATE agreement
            SET status = 'terminado', terminated_on = CURRENT_DATE,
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
    const proyecto = rows(await t.query(`SELECT 1 FROM project WHERE id = $1`, [projectId]));
    if (proyecto.length === 0) noEncontrado("Ese proyecto");

    await t.query(
      `INSERT INTO agreement_project (agreement_id, project_id)
       VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [id, projectId],
    );
  });

export const desligarProyecto = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
  projectId: string,
): Promise<void> =>
  withTenantContext(tx, ctx, async (t) => {
    await leerConvenio(t, ctx, id);
    await t.query(
      `DELETE FROM agreement_project WHERE agreement_id = $1 AND project_id = $2`,
      [id, projectId],
    );
  });

export const listarConvenios = async (tx: Tx, ctx: RequestContext): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT * FROM agreement ORDER BY COALESCE(valid_until, '9999-12-31'), title`,
        [],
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
 * la hace la base con `CURRENT_DATE`, no el reloj del proceso: dos relojes
 * distintos harían que la lista cambiara según qué servidor respondiera.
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
            AND valid_until <= CURRENT_DATE + ($1 || ' days')::interval
          ORDER BY valid_until`,
        [dias],
      ),
    ),
  );
};
