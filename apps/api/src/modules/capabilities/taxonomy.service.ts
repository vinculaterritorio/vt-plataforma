/**
 * Taxonomía de capacidades — VT-M02-RF-002, «clasificar mediante taxonomía común».
 *
 * COMÚN es la palabra que manda: una taxonomía por organización no serviría para
 * buscar entre organizaciones, que es el motivo de existir de M02. Por eso la
 * tabla no lleva `organization_id` ni RLS, y por eso administrarla es una
 * operación de plataforma y no de cada institución.
 *
 * Nace VACÍA y aquí no se rellena. Qué categorías tiene el ecosistema de Ñuble
 * es una decisión de producto que el backlog congelado no trae; inventarlas
 * sería decidirla desde el código.
 */
import type { RequestContext } from "@vt/contracts";
import { DomainError, ErrorCodes, MAX_ETIQUETA_TAXONOMIA } from "@vt/contracts";
import type { Tx } from "@vt/auth";
import { ES_UUID } from "../../common/uuid";
import { validarCampoDeTexto } from "../../common/sanitize";

type Row = Record<string, unknown>;
const rows = (r: unknown): Row[] => (Array.isArray(r) ? (r as Row[]) : []);

const validacion = (mensaje: string): never => {
  throw new DomainError(ErrorCodes.VALIDATION_FAILED, mensaje);
};

/** Código estable para referirse a un nodo sin depender de su etiqueta. */
const CODIGO = /^[a-z0-9][a-z0-9._-]{1,63}$/;

export interface NodoInput {
  code?: string;
  label?: string;
  parentId?: string | null;
}

/**
 * NO va dentro de `withTenantContext`: la tabla no es de ningún inquilino y esto
 * se llama desde rutas de plataforma, donde puede no haber organización activa.
 * Fijar un tenant inexistente rompería la conexión para lo siguiente que la use.
 *
 * Desde la 0079 (#300, decisión del dueño del 06-10-2026) la tabla lleva RLS forzada, pero su LECTURA
 * está abierta a cualquier transacción —es catálogo—: listar no necesita
 * declarar nada. Crear y mover sí exigen el alcance de plataforma.
 */
export const listarTaxonomia = async (tx: Tx): Promise<Row[]> =>
  rows(
    await tx.query(
      `SELECT id, code, label, parent_id FROM capability_taxonomy ORDER BY code`,
      [],
    ),
  );

/**
 * Un ciclo (a -> b -> a) cuelga cualquier recorrido del árbol y no lo puede
 * impedir un CHECK: la base sólo evita que un nodo sea su propio padre.
 *
 * Hasta el CONTRA de #314 (R2, 15-10-2026) esto subía hacia la raíz con un
 * tope de 64 saltos y, al agotarlo, contestaba «no desciende»: con una cadena
 * de 66 nodos se pudo colgar la raíz de la hoja más honda y quedó un ciclo
 * guardado (medido). Ahora es UNA consulta recursiva sin tope de profundidad,
 * con `CYCLE` para que un ciclo que ya estuviera guardado de antes no la
 * cuelgue: termina siempre y no decide nada por haberse cansado.
 */
const desciendeDe = async (tx: Tx, candidato: string, posibleHijo: string): Promise<boolean> => {
  const fila = rows(
    await tx.query(
      `WITH RECURSIVE hacia_la_raiz(id, parent_id) AS (
         SELECT id, parent_id FROM capability_taxonomy WHERE id = $2
         UNION ALL
         SELECT t.id, t.parent_id
           FROM capability_taxonomy t
           JOIN hacia_la_raiz h ON t.id = h.parent_id
       ) CYCLE id SET hay_ciclo USING recorrido
       SELECT EXISTS (SELECT 1 FROM hacia_la_raiz WHERE id = $1) AS desciende`,
      [candidato, posibleHijo],
    ),
  )[0];
  return fila?.desciende === true;
};

/**
 * El padre existe, o 404 con qué hacer. Un id que no es uuid no puede existir y
 * se responde igual: sin el guardián, el 22P02 era un 500 (#284).
 */
const exigirPadre = async (tx: Tx, parentId: string): Promise<void> => {
  const existe =
    ES_UUID.test(parentId) &&
    rows(await tx.query(`SELECT 1 FROM capability_taxonomy WHERE id = $1`, [parentId])).length > 0;
  if (!existe) {
    throw new DomainError(
      ErrorCodes.NOT_FOUND,
      "Esa categoría padre no existe. Elige otra del árbol o créala primero.",
    );
  }
};

export const crearNodo = async (
  tx: Tx,
  _ctx: RequestContext,
  input: NodoInput,
): Promise<Row> => {
  validarCampoDeTexto("code", input.code);
  validarCampoDeTexto("label", input.label);
  const code = String(input.code ?? "").trim().toLowerCase();
  const label = String(input.label ?? "").trim();
  if (!CODIGO.test(code)) {
    validacion(
      "El código admite minúsculas, dígitos, punto, guion y guion bajo, entre 2 y 64 caracteres.",
    );
  }
  if (!label) validacion("La categoría necesita una etiqueta legible.");
  // #314 G4a (I-31): la etiqueta es un rótulo de filtro, con tope. Sin él cabía
  // el cuerpo entero de la petición en un catálogo que ve todo el ecosistema.
  if (label.length > MAX_ETIQUETA_TAXONOMIA) {
    validacion(
      `La etiqueta admite hasta ${MAX_ETIQUETA_TAXONOMIA} caracteres y tiene ${label.length}. ` +
        "Escribe un rótulo corto: es lo que se lee en el filtro de capacidades.",
    );
  }

  if (input.parentId) await exigirPadre(tx, String(input.parentId));

  const yaEsta = rows(
    await tx.query(`SELECT 1 FROM capability_taxonomy WHERE code = $1`, [code]),
  );
  if (yaEsta.length > 0) {
    // 409 y no dejar que reviente el UNIQUE: el error del driver trae el nombre
    // del índice, que es una fuga de esquema (B3 §32).
    throw new DomainError(
      ErrorCodes.CONFLICT,
      `Ya existe una categoría con el código "${code}".`,
    );
  }

  return rows(
    await tx.query(
      `INSERT INTO capability_taxonomy (code, label, parent_id)
       VALUES ($1, $2, $3) RETURNING id, code, label, parent_id`,
      [code, label, input.parentId ?? null],
    ),
  )[0]!;
};

export const moverNodo = async (
  tx: Tx,
  _ctx: RequestContext,
  id: string,
  parentId: string | null,
): Promise<Row> => {
  /*
   * #314 G4a (I-31): el ciclo se comprueba BAJO CANDADO. Sin él, dos traslados
   * concurrentes —a bajo b y b bajo a— leían cada uno el árbol de antes del
   * otro, los dos veían que no había ciclo, y los dos escribían: quedaba
   * a -> b -> a guardado, que la base no puede impedir. El candado es de
   * transacción y por el árbol entero: los traslados son raros y de plataforma,
   * y serializarlos no le cuesta nada a nadie. En READ COMMITTED, cada
   * consulta de después del candado ve lo que el otro traslado ya confirmó.
   */
  await tx.query(`SELECT pg_advisory_xact_lock(hashtext('capability_taxonomy.mover'))`, []);
  const nodo = rows(await tx.query(`SELECT 1 FROM capability_taxonomy WHERE id = $1`, [id]));
  if (nodo.length === 0) {
    throw new DomainError(ErrorCodes.NOT_FOUND, "Esa categoría no existe.");
  }
  if (parentId) {
    if (parentId === id) {
      validacion("Una categoría no puede colgar de sí misma.");
    }
    // Sin esto, un padre inexistente llegaba al UPDATE y la clave foránea salía
    // como 500 (H-71-06, #284). El mismo 404 que ya daba `crearNodo`.
    await exigirPadre(tx, parentId);
    if (await desciendeDe(tx, id, parentId)) {
      validacion(
        "No se puede colgar una categoría de una de sus propias descendientes: " +
          "dejaría un ciclo y el árbol no se podría recorrer.",
      );
    }
  }
  return rows(
    await tx.query(
      `UPDATE capability_taxonomy SET parent_id = $2 WHERE id = $1
       RETURNING id, code, label, parent_id`,
      [id, parentId],
    ),
  )[0]!;
};
