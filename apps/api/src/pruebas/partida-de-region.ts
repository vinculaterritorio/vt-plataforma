/**
 * La partida de las pruebas HTTP de #327: una organización de cada tipo, con y
 * sin región declarada, cada una con una persona que lleva el rol de su tipo.
 *
 * ─────────────────────────────────────────────────────────── POR QUÉ EXISTE
 *
 * El corpus del seed (`db/seed-dev.sql`) no sirve para medir quién lee una
 * necesidad ajena: ninguna de sus cinco organizaciones declara
 * `organization.region` (medido el 13-10-2026: 0 de 5), no tiene ningún
 * organismo del Estado, y sus dos universidades y sus dos empresas están en
 * comunas de regiones distintas. Con él, «no la lee» sale en verde por falta de
 * dato y no porque la regla lo impida.
 *
 * Aquí la situación es la MÁS ABIERTA posible: la empresa dueña, otra empresa,
 * una universidad, dos organismos del Estado y un operador declaran la MISMA
 * región. Lo que una prueba afirme cerrado lo estará por la regla. Y alrededor,
 * los casos que la regla tiene que distinguir: una universidad de otra región,
 * una universidad y una empresa sin región declarada, y una membresía de la
 * universidad cuyo rol no es el de su tipo (anterior a la 0085).
 *
 * La región es un texto ÚNICO de cada corrida: nada de lo sembrado aquí
 * comparte región con el seed ni con otra corrida.
 *
 * Dos personas, a propósito: la CREADORA sólo pertenece a las empresas y es
 * quien registra las necesidades; la LECTORA pertenece a todas las demás. Así
 * una prueba puede buscar el nombre y el identificador de quien creó la
 * necesidad en lo que recibe quien la lee.
 *
 * Todo se crea con la conexión del migrador (dueño de las tablas, sin
 * superusuario: cada escritura con su inquilino) y se retira en `limpiar`.
 */
import { randomUUID } from "node:crypto";
import type { SessionService } from "@vt/auth";
import type { MigradorConTenant } from "./migrador-con-tenant";

export type Actor =
  /** La empresa dueña de las necesidades. Región R. */
  | "empresa"
  /** Otra empresa de la misma región. */
  | "otraEmpresa"
  /** Una empresa que no declara región. */
  | "empresaSinRegion"
  /** La universidad de la región R. */
  | "universidad"
  /** Una universidad de OTRA región. */
  | "universidadDeOtraRegion"
  /** Una universidad que no declara región. */
  | "universidadSinRegion"
  /** Un organismo del Estado de la región R, con `gestor_regional`. */
  | "organismoDelEstado"
  /** Otro organismo del Estado de la misma región. */
  | "otroOrganismoDelEstado"
  /** Un operador (Secretaría Técnica) de la región R. */
  | "operador";

/** Las sesiones que no son «la persona con el rol de su tipo». */
export type SesionExtra =
  /** En la universidad, con `representante_empresarial`: rol que no es el de su tipo. */
  "universidadConRolAjeno";

const REPARTO: ReadonlyArray<{
  actor: Actor;
  tipo: "empresa" | "universidad" | "estado" | "operador";
  rol: string;
  region: "R" | "otra" | null;
  quien: "creadora" | "lectora";
  nombre: string;
}> = [
  { actor: "empresa", tipo: "empresa", rol: "representante_empresarial", region: "R", quien: "creadora", nombre: "Empresa dueña" },
  { actor: "otraEmpresa", tipo: "empresa", rol: "representante_empresarial", region: "R", quien: "lectora", nombre: "Otra empresa" },
  { actor: "empresaSinRegion", tipo: "empresa", rol: "representante_empresarial", region: null, quien: "creadora", nombre: "Empresa sin región" },
  { actor: "universidad", tipo: "universidad", rol: "gestor_institucional", region: "R", quien: "lectora", nombre: "Universidad" },
  { actor: "universidadDeOtraRegion", tipo: "universidad", rol: "gestor_institucional", region: "otra", quien: "lectora", nombre: "Universidad de otra región" },
  { actor: "universidadSinRegion", tipo: "universidad", rol: "gestor_institucional", region: null, quien: "lectora", nombre: "Universidad sin región" },
  { actor: "organismoDelEstado", tipo: "estado", rol: "gestor_regional", region: "R", quien: "lectora", nombre: "Organismo del Estado" },
  { actor: "otroOrganismoDelEstado", tipo: "estado", rol: "gestor_regional", region: "R", quien: "lectora", nombre: "Otro organismo del Estado" },
  { actor: "operador", tipo: "operador", rol: "gestor_regional", region: "R", quien: "lectora", nombre: "Operador" },
];

export interface PartidaDeRegion {
  /** Marca única de la corrida: prefijo de todo lo que se siembra y se crea. */
  marca: string;
  /** El texto de región que comparten las organizaciones «de la región R». */
  region: string;
  /** Identificador de organización de cada actor. */
  org: Record<Actor, string>;
  /** Nombre legal de cada organización, como lo devuelve el API. */
  nombre: Record<Actor, string>;
  /** Cookie de sesión de cada actor (y de las sesiones extra). */
  sid: Record<Actor | SesionExtra, string>;
  /** La persona que registra las necesidades: nombre e identidad. */
  creadora: { nombre: string; identidad: string };
  /** La persona de todas las demás organizaciones. */
  lectora: { nombre: string; identidad: string };
  /** Retira todo lo sembrado y todo lo que las pruebas crearon en estas organizaciones. */
  limpiar(): Promise<void>;
}

export async function sembrarPartidaDeRegion(
  migrador: MigradorConTenant,
  sesiones: SessionService,
  marca: string,
): Promise<PartidaDeRegion> {
  const region = `Región de prueba ${marca}`;
  const otraRegion = `Otra región de prueba ${marca}`;

  const persona = async (nombre: string) => {
    const p = (
      await migrador.sinTenant<{ id: string }>(`INSERT INTO person (full_name) VALUES ($1) RETURNING id`, [nombre])
    ).rows[0]!.id;
    const i = (
      await migrador.sinTenant<{ id: string }>(`INSERT INTO vt_identity (person_id) VALUES ($1) RETURNING id`, [p])
    ).rows[0]!.id;
    return { persona: p, identidad: i, nombre };
  };
  const creadora = await persona(`${marca} Creadora Apellido`);
  const lectora = await persona(`${marca} Lectora Apellido`);

  const org = {} as Record<Actor, string>;
  const nombre = {} as Record<Actor, string>;
  const membresia = {} as Record<Actor, string>;
  const sid = {} as Record<Actor | SesionExtra, string>;

  for (const r of REPARTO) {
    const legal = `${marca} ${r.nombre}`;
    const textoDeRegion = r.region === "R" ? region : r.region === "otra" ? otraRegion : null;
    org[r.actor] = (
      await migrador.sinTenant<{ id: string }>(
        `INSERT INTO organization (legal_name, kind, region) VALUES ($1, $2, $3) RETURNING id`,
        [legal, r.tipo, textoDeRegion],
      )
    ).rows[0]!.id;
    nombre[r.actor] = legal;
    const quien = r.quien === "creadora" ? creadora : lectora;
    membresia[r.actor] = (
      await migrador.comoOrg<{ id: string }>(
        org[r.actor],
        `INSERT INTO membership (vt_identity_id, organization_id, role) VALUES ($1, $2, $3) RETURNING id`,
        [quien.identidad, org[r.actor], r.rol],
      )
    ).rows[0]!.id;
    sid[r.actor] = randomUUID();
    await sesiones.registerFixture(sid[r.actor], {
      identityId: quien.identidad,
      displayName: quien.nombre,
      organizationId: org[r.actor],
      membershipId: membresia[r.actor],
      role: r.rol,
    });
  }

  // La membresía cuyo rol NO es el de su tipo: representante empresarial en una
  // universidad. La 0085 ya no deja crearla; producción tiene una (medido sobre
  // la copia del 01-10-2026). Va a nombre de la CREADORA, que no tiene otra
  // membresía en esa universidad.
  const membresiaAjena = (
    await migrador.anteriorALaRegla<{ id: string }>(
      org.universidad,
      `INSERT INTO membership (vt_identity_id, organization_id, role)
       VALUES ($1, $2, 'representante_empresarial') RETURNING id`,
      [creadora.identidad, org.universidad],
    )
  ).rows[0]!.id;
  sid.universidadConRolAjeno = randomUUID();
  await sesiones.registerFixture(sid.universidadConRolAjeno, {
    identityId: creadora.identidad,
    displayName: creadora.nombre,
    organizationId: org.universidad,
    membershipId: membresiaAjena,
    role: "representante_empresarial",
  });

  const organizaciones = Object.values(org);

  const limpiar = async (): Promise<void> => {
    // Cada paso corre aunque falle el anterior (para dejar lo menos posible),
    // pero un fallo NO se traga (#335, acta del 15-10 §2): al final se lanza con
    // todos los que fallaron. Antes se descartaba el error y una limpieza rota
    // —p. ej. borrar como un rol sin DELETE— dejaba filas que tumbaban otra prueba.
    const fallos: string[] = [];
    const paso = (p: Promise<unknown>) =>
      p.catch((error: unknown) => {
        fallos.push(error instanceof Error ? error.message : String(error));
      });
    // Lo que cuelga de las necesidades y los desafíos, en el orden de sus claves.
    const POR_ORGANIZACION = [
      `DELETE FROM ai_suggestion WHERE organization_id = $1`,
      `DELETE FROM ai_interaction WHERE organization_id = $1`,
      `DELETE FROM field_origin WHERE organization_id = $1`,
      `DELETE FROM file_asset WHERE organization_id = $1`,
      `DELETE FROM challenge WHERE organization_id = $1`,
      `DELETE FROM need WHERE organization_id = $1`,
      `DELETE FROM audit_event WHERE organization_id = $1`,
      `DELETE FROM idempotency_record WHERE organization_id = $1`,
    ];
    for (const id of organizaciones) {
      for (const sentencia of POR_ORGANIZACION) await paso(migrador.comoOrg(id, sentencia, [id]));
    }
    await paso(
      migrador.sinTenant(`DELETE FROM vt_session WHERE vt_identity_id = ANY($1::uuid[])`, [
        [creadora.identidad, lectora.identidad],
      ]),
    );
    for (const id of organizaciones) {
      await paso(migrador.comoOrg(id, `DELETE FROM membership WHERE organization_id = $1`, [id]));
    }
    await paso(
      migrador.sinTenant(`DELETE FROM vt_identity WHERE id = ANY($1::uuid[])`, [
        [creadora.identidad, lectora.identidad],
      ]),
    );
    await paso(
      migrador.sinTenant(`DELETE FROM person WHERE id = ANY($1::uuid[])`, [[creadora.persona, lectora.persona]]),
    );
    await paso(migrador.sinTenant(`DELETE FROM organization WHERE id = ANY($1::uuid[])`, [organizaciones]));
    if (fallos.length > 0) {
      throw new Error(`La limpieza de la partida ${marca} falló en ${fallos.length} paso(s): ${fallos.join("; ")}`);
    }
  };

  return {
    marca,
    region,
    org,
    nombre,
    sid,
    creadora: { nombre: creadora.nombre, identidad: creadora.identidad },
    lectora: { nombre: lectora.nombre, identidad: lectora.identidad },
    limpiar,
  };
}

/** Lo que queda de una partida en la base: para que `limpiar` no sea una afirmación. */
export async function restosDeLaPartida(migrador: MigradorConTenant, marca: string): Promise<number> {
  const r = await migrador.sinTenant<{ n: string }>(
    `SELECT (SELECT count(*) FROM organization WHERE legal_name LIKE $1)
          + (SELECT count(*) FROM person WHERE full_name LIKE $1) AS n`,
    [`${marca}%`],
  );
  return Number(r.rows[0]?.n ?? 0);
}
