/**
 * Quién administra una organización en las pruebas de navegador, desde #342.
 *
 * Decisión del dueño (07-10-2026, L-196): ningún rol de organización da,
 * cambia, revoca ni reactiva membresías, ni invita, ni sustituye, ni edita la
 * ficha de su organización. Lo hace SÓLO la administración de la plataforma, y
 * sólo en una organización donde tiene una membresía que es su contexto (opción
 * A, 08-10-2026): sin contexto el API responde 403 `VT_CONTEXT_INVALID`.
 *
 * Hasta entonces los specs recorrían esos flujos como María, gestora
 * institucional de la UnACh. Sentar a María en `platform_admin` para seguir
 * usando su sesión habría borrado la contracara: María es justamente la gestora
 * que entra a la misma pantalla y NO debe ver los controles. Así que cada spec
 * trae su propia administradora —una persona nueva, con su membresía en la
 * organización y su fila en `platform_admin`— y la retira al terminar.
 *
 * Todo se escribe con el oráculo (superusuario), como una siembra explícita de
 * la prueba: el producto no tiene, a propósito, ninguna ruta por la que una
 * sesión se dé esta capacidad (#346).
 */
import { consultar, valor, lit, sentarEnPlataforma, soltarDePlataforma } from "./oraculo";
import type { Forastera } from "./sesion";

export interface Sembrada {
  persona: string;
  identidad: string;
  /** Vacía si se creó sin membresía. */
  membresia: string;
  nombre: string;
}

export interface Administradora extends Sembrada {
  /** Para `entrarComo`: la sesión nace con esa membresía de contexto. */
  sesion: Forastera;
}

/** Una persona con identidad y, si se pide, una membresía activa en esa organización. */
export function sembrarPersona(
  nombre: string,
  membresia?: { organizationId: string; role: string; status?: "active" | "revoked" },
): Sembrada {
  const persona = valor(
    `WITH nueva AS (INSERT INTO person (full_name) VALUES (${lit(nombre)}) RETURNING id) SELECT id FROM nueva`,
  );
  const identidad = valor(
    `WITH nueva AS (INSERT INTO vt_identity (person_id) VALUES ('${persona}') RETURNING id) SELECT id FROM nueva`,
  );
  if (!membresia) return { persona, identidad, membresia: "", nombre };
  const id = valor(
    `WITH nueva AS (
       INSERT INTO membership (vt_identity_id, organization_id, role, status)
       VALUES ('${identidad}', '${membresia.organizationId}', ${lit(membresia.role)}, ${lit(membresia.status ?? "active")})
       RETURNING id
     ) SELECT id FROM nueva`,
  );
  return { persona, identidad, membresia: id, nombre };
}

/**
 * Una persona con una membresía ANTERIOR a la regla de #333: su rol no es el
 * que corresponde al tipo de la organización. La base ya no deja insertarla
 * (disparador de la 0085), y sin embargo existen —producción tiene dos— y
 * «cambiar el rol» sirve justamente para ponerlas en regla. Mismas cuatro
 * sentencias en un solo `psql -c`, una transacción, que
 * `plantarNecesidadAnteriorALaRegla` en `oraculo.ts`.
 */
export function sembrarConRolAnteriorALaRegla(
  nombre: string,
  organizationId: string,
  role: string,
): Sembrada {
  const sin = sembrarPersona(nombre);
  const membresia = valor(
    `alter table membership disable trigger membership_rol_corresponde_al_tipo;
     create temp table _membresia_anterior on commit drop as
       with nueva as (
         insert into membership (vt_identity_id, organization_id, role, status)
         values ('${sin.identidad}', '${organizationId}', ${lit(role)}, 'active') returning id
       ) select id from nueva;
     alter table membership enable trigger membership_rol_corresponde_al_tipo;
     select id from _membresia_anterior;`,
  );
  return { ...sin, membresia };
}

/**
 * Una administradora de la plataforma CON membresía en esa organización.
 * `role` es el que corresponde al tipo de la organización (#333): la base
 * rechaza cualquier otro.
 */
export function sembrarAdministradora(
  nombre: string,
  organizationId: string,
  role: string,
): Administradora {
  const sembrada = sembrarPersona(nombre, { organizationId, role });
  if (!sentarEnPlataforma(sembrada.identidad)) {
    throw new Error(`${nombre} ya estaba en platform_admin: la identidad no es nueva`);
  }
  return {
    ...sembrada,
    sesion: { identityId: sembrada.identidad, organizationId, role, nombre },
  };
}

/**
 * Retira a quienes sembró la prueba. La fila de `platform_admin` va PRIMERO y
 * se comprueba: si quedara, `roles/platform-admin.spec.ts` y `modulo-a-gd1a`
 * encontrarían el puesto ocupado por una identidad que no esperan.
 *
 * El resto es de mejor esfuerzo: la base `vt_e2e` se reconstruye en cada
 * corrida, y una persona de prueba que ya firmó eventos de auditoría no siempre
 * se puede borrar (la bitácora no se reescribe para que una prueba quede limpia).
 */
export function retirarSembradas(...sembradas: Array<Sembrada | undefined>): void {
  const vivas = sembradas.filter((s): s is Sembrada => Boolean(s));
  if (vivas.length === 0) return;
  const identidades = vivas.map((s) => `'${s.identidad}'`).join(", ");
  for (const s of vivas) soltarDePlataforma(s.identidad);
  const quedan = valor(
    `select count(*)::text from platform_admin where vt_identity_id in (${identidades})`,
  );
  if (quedan !== "0") {
    throw new Error(`quedaron ${quedan} filas de platform_admin de esta prueba sin retirar`);
  }
  consultar(
    `UPDATE vt_session SET active_membership_id = NULL, organization_id = NULL
      WHERE vt_identity_id IN (${identidades})`,
  );
  consultar(
    `DELETE FROM membership_substitution
      WHERE outgoing_membership_id IN (SELECT id FROM membership WHERE vt_identity_id IN (${identidades}))
         OR successor_membership_id IN (SELECT id FROM membership WHERE vt_identity_id IN (${identidades}))`,
  );
  consultar(`DELETE FROM membership_pendiente WHERE invitada_por IN (${identidades})`);
  consultar(`DELETE FROM membership WHERE vt_identity_id IN (${identidades})`);
  consultar(`DELETE FROM vt_session WHERE vt_identity_id IN (${identidades})`);
  consultar(`DELETE FROM vt_identity WHERE id IN (${identidades})`);
  consultar(
    `DELETE FROM person WHERE id IN (${vivas.map((s) => `'${s.persona}'`).join(", ")})`,
  );
}
