/**
 * Unidades organizacionales jerárquicas — VT-M01-RF-002 (P0), VT-US-0013.
 *
 * La estructura interna de una institución: facultad -> departamento ->
 * laboratorio. Existe porque `role_grant` concede permisos sobre el ámbito
 * `'unit'` desde la migración 0005 y hasta 0038 no había ninguna unidad a la
 * que apuntar.
 *
 * **Aquí no vive ninguna de las cinco reglas.** Están en el motor, en la
 * migración 0038: la organización del padre, la profundidad, la inmovilidad de
 * la jerarquía y qué pasa al desactivar. Este servicio traduce, no decide. La
 * comprobación que hace antes de desactivar existe para dar un mensaje que
 * nombre las unidades que estorban —el trigger también lo hace, pero su texto
 * es de base de datos—; si alguien la borrara, el motor seguiría negándose.
 * Eso es lo que la convierte en cortesía y no en el control.
 */
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes } from "@vt/contracts";
import type { Tx } from "@vt/auth";
import { withTenantContext } from "@vt/auth";
import { registrarEvento } from "../audit/audit.service";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

/*
 * El tipo va en la VARIABLE y no sólo en el retorno de la flecha. TypeScript
 * únicamente estrecha después de llamar a algo que devuelve `never` si puede
 * verlo en la anotación de la constante; escrito `(m: string): never =>`, la
 * llamada no descarta el `undefined` de la línea siguiente y salen tres
 * errores que parecen del código y son de la firma.
 */
const validacion: (mensaje: string) => never = (mensaje) => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensaje);
};
const noEncontrado: (mensaje: string) => never = (mensaje) => {
  throw new DomainError(ErrorCodes.NOT_FOUND, `${mensaje} no existe.`);
};
const conflicto: (mensaje: string) => never = (mensaje) => {
  throw new DomainError(ErrorCodes.CONFLICT, mensaje);
};

export interface UnidadInput {
  name?: string;
  parentId?: string | null;
}

/**
 * Toda la estructura de la organización activa, de arriba abajo.
 *
 * Devuelve la lista plana con `depth` y `parentId`: armar el árbol es cosa de
 * quien pinta. Ordenar por profundidad y nombre garantiza que un padre siempre
 * llega antes que sus hijas, así que se puede construir de una pasada.
 *
 * Las inactivas VIENEN INCLUIDAS, con su estado. Ocultarlas dejaría huecos en
 * el árbol —una rama activa colgando de una unidad que no aparece— y quien mira
 * no sabría por qué le falta un nivel.
 */
export const listarUnidades = async (tx: Tx, ctx: RequestContext): Promise<Row[]> =>
  withTenantContext(tx, ctx, async (t) =>
    rows(
      await t.query(
        `SELECT id, organization_id, parent_id, name, depth, status, created_at
           FROM unit
          ORDER BY depth, lower(name)`,
        [],
      ),
    ),
  );

export const crearUnidad = async (
  tx: Tx,
  ctx: RequestContext,
  input: UnidadInput,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const name = String(input.name ?? "").trim();
    if (!name) validacion("La unidad necesita un nombre.");

    const parentId = input.parentId ?? null;
    if (parentId !== null) {
      // Sin esto el error sería el del trigger, que habla de claves foráneas.
      // Con FORCE RLS, una unidad de otra organización tampoco se ve aquí: la
      // respuesta correcta es «no existe», no «no puedes».
      const padre = rows(
        await t.query(`SELECT id, depth, status FROM unit WHERE id = $1`, [parentId]),
      )[0];
      if (!padre) noEncontrado("Esa unidad padre");
      if (padre.status === "inactive") {
        conflicto("No se cuelga una unidad nueva de una que está desactivada.");
      }
    }

    let fila: Row;
    try {
      fila = rows(
        await t.query(
          `INSERT INTO unit (organization_id, parent_id, name, created_by)
           VALUES ($1, $2, $3, $4)
           RETURNING id, organization_id, parent_id, name, depth, status, created_at`,
          [ctx.organizationId, parentId, name, ctx.identityId],
        ),
      )[0]!;
    } catch (e) {
      throw traduce(e, name);
    }

    await registrarEvento(t, ctx, {
      eventType: "UnitCreated",
      subjectType: "unit",
      subjectId: String(fila.id),
      detail: { parentId, depth: fila.depth },
    });

    return fila;
  });

/**
 * Desactivar. La regla 4 de VT-US-0013: se dice qué pasa con las dependientes,
 * y lo que pasa es que no se puede mientras cuelgue una activa.
 */
export const desactivarUnidad = async (
  tx: Tx,
  ctx: RequestContext,
  id: string,
): Promise<Row> =>
  withTenantContext(tx, ctx, async (t) => {
    const unidad = rows(await t.query(`SELECT id, status FROM unit WHERE id = $1`, [id]))[0];
    if (!unidad) noEncontrado("Esa unidad");
    if (unidad.status === "inactive") return unidad;

    const hijas = rows(
      await t.query(
        `SELECT name FROM unit WHERE parent_id = $1 AND status = 'active' ORDER BY lower(name)`,
        [id],
      ),
    ).map((h) => String(h.name));

    if (hijas.length > 0) {
      conflicto(
        `No se desactiva mientras cuelguen unidades activas: ${hijas.join(", ")}. ` +
          "Desactívalas primero, de abajo arriba.",
      );
    }

    let fila: Row;
    try {
      fila = rows(
        await t.query(
          `UPDATE unit SET status = 'inactive' WHERE id = $1
           RETURNING id, organization_id, parent_id, name, depth, status, created_at`,
          [id],
        ),
      )[0]!;
    } catch (e) {
      throw traduce(e, "");
    }

    await registrarEvento(t, ctx, {
      eventType: "UnitDeactivated",
      subjectType: "unit",
      subjectId: String(fila.id),
      detail: {},
    });

    return fila;
  });

/**
 * Los errores del motor, dichos en el idioma del producto. Sin filtrar SQL:
 * B3 §32 prohíbe que un nombre de restricción viaje al cliente, y de todas
 * formas «unit_profundidad_controlada» no le dice nada a nadie.
 */
function traduce(e: unknown, name: string): Error {
  const texto = String((e as { message?: string })?.message ?? "");
  if (texto.includes("unit_profundidad_controlada") || texto.includes("unit_raiz_es_nivel_uno")) {
    return new DomainError(
      ErrorCodes.CONFLICT,
      "La jerarquía admite cinco niveles y esta unidad sería el sexto.",
    );
  }
  if (texto.includes("unit_nombre_unico_entre_hermanas")) {
    return new DomainError(
      ErrorCodes.CONFLICT,
      `Ya hay una unidad llamada «${name}» colgando de la misma.`,
    );
  }
  if (texto.includes("unit_padre_de_la_misma_organizacion") || texto.includes("padre no existe")) {
    return new DomainError(ErrorCodes.NOT_FOUND, "Esa unidad padre no existe.");
  }
  if (texto.includes("unit_nombre_no_vacio")) {
    return new DomainError(ErrorCodes.VALIDATION_FAILED, "La unidad necesita un nombre.");
  }
  return e as Error;
}
