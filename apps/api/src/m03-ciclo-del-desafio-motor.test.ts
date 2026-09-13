/**
 * M03 — el ciclo de vida del desafío, medido contra el MOTOR (migración 0036).
 *
 * Aquí no hay HTTP ni servicio: se habla con PostgreSQL. Es a propósito, porque
 * lo que se prueba es justamente que estas reglas NO dependen de que el servicio
 * se acuerde de aplicarlas. Un control que sólo vive en la capa de servicio se
 * salta con un `UPDATE` desde psql, desde un script de migración de datos o
 * desde el próximo endpoint que alguien añada sin leer este archivo.
 *
 * Todo control va por los DOS lados: la sentencia que debe fallar y la que debe
 * pasar. Un control probado sólo por el lado que falla puede estar cerrando de
 * más —y bloqueando el caso legítimo— sin que nada lo delate.
 *
 * La conexión es la del migrador, que es la DUEÑA de las tablas: con FORCE ROW
 * LEVEL SECURITY las políticas también le aplican, y los disparadores y los
 * CHECK no distinguen a nadie. Si estas reglas la frenan a ella, no hay usuario
 * que las esquive.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Pool } from "pg";
import { migradorConTenant, type MigradorConTenant } from "./pruebas/migrador-con-tenant";
import {
  MARIA_VT_IDENTITY,
  CARLA_VT_IDENTITY,
  RODRIGO_VT_IDENTITY,
  ORG_UNACH,
  ORG_AGRICOLA_LAS_VEGAS,
} from "./mocks/mock-corpus";

const URL_MIGRADOR = process.env.DATABASE_MIGRATION_URL!;

/**
 * El oráculo externo: `postgres`, superusuario, a propósito. Evade RLS, así que
 * ve lo que ninguna sesión de la aplicación ve. Se usa para UNA sola cosa —
 * comprobar que la foránea compuesta de `challenge_taxonomy` muerde de verdad—
 * y el motivo es que por las vías normales nunca se llega a ella: RLS y el
 * disparador paran antes. Un control al que no se llega es un control que puede
 * estar roto y se ve igual.
 */
const URL_ORACULO = URL_MIGRADOR.replace(
  /\/\/[^@]+@/,
  "//postgres:vt_password_dev@",
);

const MARCA = `m03motor-${Date.now().toString(36)}`;

const MOTIVO = "el cliente retiró el encargo por cambio de temporada";
const ANTECEDENTES = "falta el volumen anual y quién es la contraparte técnica";

describe("M03 · el ciclo del desafío lo manda el motor", () => {
  let migrador: MigradorConTenant;
  let oraculo: Pool;
  /** Nodo de la taxonomía compartida que usan las pruebas de RF-006. */
  let nodo: string;

  /** Un desafío nuevo en `draft`, con objetivo y alcance salvo que se pidan vacíos. */
  const nuevoDesafio = async (over: { objective?: string | null; scope?: string | null } = {}) => {
    const r = await migrador.query<{ id: string }>(
      `INSERT INTO challenge (organization_id, created_by, title, objective, scope)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [
        ORG_UNACH,
        MARIA_VT_IDENTITY,
        `${MARCA} desafío`,
        over.objective === undefined ? "reducir pérdidas post-cosecha" : over.objective,
        over.scope === undefined ? "packing de Chillán, temporada 2027" : over.scope,
      ],
    );
    return r.rows[0]!.id;
  };

  const estado = async (id: string) =>
    (
      await migrador.query<{ status: string; visibility: string; priority: string | null }>(
        `SELECT status, visibility, priority FROM challenge WHERE id = $1`,
        [id],
      )
    ).rows[0]!;

  /** Lleva un desafío hasta `submitted` por la puerta legítima. */
  const enviarARevision = (id: string) =>
    migrador.query(`UPDATE challenge SET status = 'submitted' WHERE id = $1`, [id]);

  /** …y hasta `admissible`, revisado por alguien que no es quien lo creó. */
  const declararAdmisible = (id: string, revisor = CARLA_VT_IDENTITY) =>
    migrador.query(
      `UPDATE challenge SET status = 'admissible', reviewed_by = $2, reviewed_at = now()
        WHERE id = $1`,
      [id, revisor],
    );

  const publicar = (id: string) =>
    migrador.query(
      `UPDATE challenge
          SET status = 'published', visibility = 'ecosystem', sent_to_matching_at = now()
        WHERE id = $1`,
      [id],
    );

  beforeAll(async () => {
    migrador = migradorConTenant(ORG_UNACH, URL_MIGRADOR);
    oraculo = new Pool({ connectionString: URL_ORACULO, max: 1 });
    // `capability_taxonomy` es un catálogo COMPARTIDO y sin RLS (0013): se
    // escribe sin tenant y a propósito.
    nodo = (
      await migrador.sinTenant<{ id: string }>(
        `INSERT INTO capability_taxonomy (code, label) VALUES ($1, $2) RETURNING id`,
        [`${MARCA}-agroindustria`, "Agroindustria"],
      )
    ).rows[0]!.id;
  });

  afterAll(async () => {
    // Se borran los DESAFÍOS y el CASCADE se lleva sus clasificaciones. Borrar
    // primero `challenge_taxonomy` no funciona: el disparador de RF-006 impide
    // quitarle etiquetas a un desafío cerrado, y esta suite cierra varios. Por
    // la vía del CASCADE el padre ya no se ve cuando el disparador mira, que es
    // el caso de limpieza que la migración deja pasar a propósito.
    await migrador.comoOrg(ORG_AGRICOLA_LAS_VEGAS, `DELETE FROM challenge WHERE title LIKE $1`, [
      `${MARCA}%`,
    ]);
    await migrador.query(`DELETE FROM challenge WHERE title LIKE $1`, [`${MARCA}%`]);
    await migrador.sinTenant(`DELETE FROM capability_taxonomy WHERE code LIKE $1`, [`${MARCA}%`]);
    await migrador.end();
    await oraculo.end();
  });

  // ---------------------------------------------------------------- el grafo
  describe("el grafo de estados", () => {
    it("el desafío nace en borrador y privado: si no, lo de abajo no mide nada", async () => {
      const id = await nuevoDesafio();
      expect(await estado(id)).toMatchObject({ status: "draft", visibility: "private" });
    });

    it("draft → submitted pasa", async () => {
      const id = await nuevoDesafio();
      await enviarARevision(id);
      expect((await estado(id)).status).toBe("submitted");
    });

    it("draft → published NO pasa: saltarse la revisión es lo que RF-004 impide", async () => {
      const id = await nuevoDesafio();
      await expect(
        migrador.query(
          `UPDATE challenge SET status='published', visibility='ecosystem',
                  sent_to_matching_at=now() WHERE id = $1`,
          [id],
        ),
      ).rejects.toThrow(/no pasa de «draft» a «published»/);
      expect((await estado(id)).status).toBe("draft");
    });

    it("draft → admissible NO pasa", async () => {
      const id = await nuevoDesafio();
      await expect(
        migrador.query(
          `UPDATE challenge SET status='admissible', reviewed_by=$2, reviewed_at=now()
            WHERE id = $1`,
          [id, CARLA_VT_IDENTITY],
        ),
      ).rejects.toThrow(/no pasa de «draft» a «admissible»/);
    });

    it("admissible → draft NO pasa: borraría una decisión ya tomada", async () => {
      const id = await nuevoDesafio();
      await enviarARevision(id);
      await declararAdmisible(id);
      await expect(
        migrador.query(`UPDATE challenge SET status='draft' WHERE id = $1`, [id]),
      ).rejects.toThrow(/no pasa de «admissible» a «draft»/);
      expect((await estado(id)).status).toBe("admissible");
    });

    it("published → submitted NO pasa", async () => {
      const id = await nuevoDesafio();
      await enviarARevision(id);
      await declararAdmisible(id);
      await publicar(id);
      await expect(
        migrador.query(`UPDATE challenge SET status='submitted' WHERE id = $1`, [id]),
      ).rejects.toThrow(/no pasa de «published» a «submitted»/);
    });

    it("editar el borrador no es una transición y sigue funcionando", async () => {
      // El caso legítimo que un grafo mal escrito rompe sin avisar: `editarBorrador`
      // no toca `status`, así que no debe pasar por el grafo.
      const id = await nuevoDesafio();
      await expect(
        migrador.query(`UPDATE challenge SET title = $2, updated_at = now() WHERE id = $1`, [
          id,
          `${MARCA} título corregido`,
        ]),
      ).resolves.toBeDefined();
    });
  });

  // ------------------------------------------------------ RF-003 / estructura
  describe("RF-003 · a revisión no se va sin objetivo ni alcance", () => {
    it("sin alcance NO se envía a revisión", async () => {
      const id = await nuevoDesafio({ scope: null });
      await expect(enviarARevision(id)).rejects.toThrow(/objetivo y alcance escritos/);
      expect((await estado(id)).status).toBe("draft");
    });

    it("con el alcance en blancos tampoco: btrim, no NULL", async () => {
      const id = await nuevoDesafio({ scope: "   " });
      await expect(enviarARevision(id)).rejects.toThrow(/objetivo y alcance escritos/);
    });

    it("con los dos escritos sí", async () => {
      const id = await nuevoDesafio();
      await expect(enviarARevision(id)).resolves.toBeDefined();
    });
  });

  // ------------------------------------------------------------------ RF-004
  describe("RF-004 · la revisión de admisibilidad", () => {
    it("quien creó el desafío NO puede declararlo admisible", async () => {
      const id = await nuevoDesafio();
      await enviarARevision(id);
      await expect(declararAdmisible(id, MARIA_VT_IDENTITY)).rejects.toThrow(
        /challenge_revision_no_es_autorrevision/,
      );
      expect((await estado(id)).status).toBe("submitted");
    });

    it("otra identidad sí", async () => {
      const id = await nuevoDesafio();
      await enviarARevision(id);
      await expect(declararAdmisible(id, CARLA_VT_IDENTITY)).resolves.toBeDefined();
      expect((await estado(id)).status).toBe("admissible");
    });

    it("no se puede reusar la constancia de una revisión anterior", async () => {
      // El rodeo concreto: se revisa, se devuelve a borrador, se reenvía, y se
      // declara admisible SIN volver a revisar. `reviewed_at` seguiría ahí.
      const id = await nuevoDesafio();
      await enviarARevision(id);
      await migrador.query(
        `UPDATE challenge SET status='draft', info_request=$2, info_requested_at=now()
          WHERE id = $1`,
        [id, ANTECEDENTES],
      );
      await enviarARevision(id);
      await expect(
        migrador.query(
          `UPDATE challenge SET status='admissible', reviewed_by=$2 WHERE id = $1`,
          [id, CARLA_VT_IDENTITY],
        ),
      ).rejects.toThrow(/constancia de quién revisó y cuándo, en esta misma revisión/);
    });

    it("«admisible» sin revisor no existe ni forzándolo desde SQL", async () => {
      const id = await nuevoDesafio();
      await enviarARevision(id);
      await expect(
        migrador.query(`UPDATE challenge SET status='admissible' WHERE id = $1`, [id]),
      ).rejects.toThrow(/constancia de quién revisó/);
    });

    it("y la constancia no se borra después dejando el estado puesto", async () => {
      // Este rodeo no pasa por el grafo —`status` no cambia— así que el
      // disparador lo deja pasar y quien lo para es el CHECK. Sin esta prueba,
      // `challenge_admisible_lleva_revision` podría estar mal escrito y todo lo
      // demás seguiría verde, porque en las otras rutas el disparador contesta
      // primero.
      const id = await nuevoDesafio();
      await enviarARevision(id);
      await declararAdmisible(id);
      await expect(
        migrador.query(
          `UPDATE challenge SET reviewed_by=NULL, reviewed_at=NULL WHERE id = $1`,
          [id],
        ),
      ).rejects.toThrow(/challenge_admisible_lleva_revision/);
    });
  });

  // ------------------------------------------------------------------ RF-005
  describe("RF-005 · solicitar antecedentes", () => {
    it("devolver a borrador SIN decir qué falta NO pasa", async () => {
      const id = await nuevoDesafio();
      await enviarARevision(id);
      await expect(
        migrador.query(`UPDATE challenge SET status='draft' WHERE id = $1`, [id]),
      ).rejects.toThrow(/es pedir antecedentes: hay que decir cuáles/);
      expect((await estado(id)).status).toBe("submitted");
    });

    it("con la solicitud escrita sí, y el desafío vuelve a ser editable", async () => {
      const id = await nuevoDesafio();
      await enviarARevision(id);
      await expect(
        migrador.query(
          `UPDATE challenge SET status='draft', info_request=$2, info_requested_at=now()
            WHERE id = $1`,
          [id, ANTECEDENTES],
        ),
      ).resolves.toBeDefined();
      expect((await estado(id)).status).toBe("draft");
    });

    it("una solicitud de dos letras no es una solicitud", async () => {
      const id = await nuevoDesafio();
      await enviarARevision(id);
      await expect(
        migrador.query(
          `UPDATE challenge SET status='draft', info_request='no', info_requested_at=now()
            WHERE id = $1`,
          [id],
        ),
      ).rejects.toThrow(/challenge_antecedentes_coherentes/);
    });

    it("media solicitud —texto sin fecha— tampoco", async () => {
      const id = await nuevoDesafio();
      await expect(
        migrador.query(`UPDATE challenge SET info_request=$2 WHERE id = $1`, [id, ANTECEDENTES]),
      ).rejects.toThrow(/challenge_antecedentes_coherentes/);
    });
  });

  // ------------------------------------------------------------ RF-008/RF-009
  describe("RF-009 · enviar a matching tiene consecuencia", () => {
    it("publicar SIN levantar la visibilidad NO pasa", async () => {
      const id = await nuevoDesafio();
      await enviarARevision(id);
      await declararAdmisible(id);
      await expect(
        migrador.query(
          `UPDATE challenge SET status='published', sent_to_matching_at=now() WHERE id=$1`,
          [id],
        ),
      ).rejects.toThrow(/challenge_visibilidad_sigue_al_estado/);
      expect((await estado(id)).visibility).toBe("private");
    });

    it("publicar levantando la visibilidad sí", async () => {
      const id = await nuevoDesafio();
      await enviarARevision(id);
      await declararAdmisible(id);
      await expect(publicar(id)).resolves.toBeDefined();
      expect(await estado(id)).toMatchObject({ status: "published", visibility: "ecosystem" });
    });

    it("un borrador NO puede estar en el ecosistema", async () => {
      // El otro lado del mismo control: sin él, «publicar» se podría simular
      // subiendo la visibilidad y dejando el estado quieto.
      const id = await nuevoDesafio();
      await expect(
        migrador.query(`UPDATE challenge SET visibility='ecosystem' WHERE id=$1`, [id]),
      ).rejects.toThrow(/challenge_visibilidad_sigue_al_estado/);
    });

    it("el sello de «enviado a matching» no se pone sin enviar", async () => {
      const id = await nuevoDesafio();
      await expect(
        migrador.query(`UPDATE challenge SET sent_to_matching_at=now() WHERE id=$1`, [id]),
      ).rejects.toThrow(/challenge_matching_sellado/);
    });

    /**
     * La otra mitad de RF-009, que la migración 0037 añadió al motor: el
     * proceso de matching no puede EMPEZAR por su cuenta sobre algo que nadie
     * envió. Sin esto, «enviar a matching» seguía siendo una etiqueta: bastaba
     * insertar candidatos contra un borrador y el matching existía igual.
     *
     * Va por clave foránea compuesta contra una columna generada
     * (`challenge.matchable`) y no por disparador, que es la técnica ya probada
     * en 0014 (`invitable`) y 0021 (`clusterable`): una columna generada no se
     * puede escribir a mano, así que no hay forma de mentirle.
     */
    describe("y el matching no empieza solo", () => {
      /** Una capacidad cualquiera de la que colgar el candidato. */
      const nuevaCapacidad = async (): Promise<string> => {
        const { rows } = await migrador.query<{ id: string }>(
          `INSERT INTO capability (organization_id, subject_type, title, visibility)
           VALUES ($1, 'organizacion', $2, 'ecosistema') RETURNING id`,
          [ORG_UNACH, `${MARCA} capacidad`],
        );
        return rows[0]!.id;
      };

      const colgarCandidato = (desafio: string, capacidad: string) =>
        migrador.query(
          `INSERT INTO match_candidate (organization_id, challenge_id, capability_id,
                                        origin, rationale)
           VALUES ($1, $2, $3, 'ia', 'da igual el motivo, lo que se mide es de dónde cuelga')
           RETURNING id`,
          [ORG_UNACH, desafio, capacidad],
        );

      it("un candidato NO cuelga de un desafío que nadie envió", async () => {
        const id = await nuevoDesafio();
        const capacidad = await nuevaCapacidad();
        await expect(colgarCandidato(id, capacidad)).rejects.toThrow(
          /match_candidate_desafio_enviado/,
        );
      });

      it("y sí de uno enviado", async () => {
        // El otro lado. Sin él, una foránea rota —o una que apuntara a algo que
        // nunca es cierto— se vería idéntica desde el test de arriba.
        const id = await nuevoDesafio();
        await enviarARevision(id);
        await declararAdmisible(id);
        await publicar(id);
        const capacidad = await nuevaCapacidad();

        const { rows } = await colgarCandidato(id, capacidad);
        expect(rows[0]).toBeDefined();

        await migrador.query(`DELETE FROM match_candidate WHERE challenge_id=$1`, [id]);
      });

      it("y cerrar el desafío después no se lleva por delante a sus candidatos", async () => {
        // Por eso `matchable` incluye `closed` y no sólo `published`: si no, el
        // cierre —que es un acto legítimo de RF-010— rompería la foránea de
        // filas que ya existían y el motor impediría cerrar.
        const id = await nuevoDesafio();
        await enviarARevision(id);
        await declararAdmisible(id);
        await publicar(id);
        const capacidad = await nuevaCapacidad();
        await colgarCandidato(id, capacidad);

        await expect(
          migrador.query(
            `UPDATE challenge SET status='closed', closed_at=now(), closed_by=$2,
                    closure_reason=$3 WHERE id=$1`,
            [id, MARIA_VT_IDENTITY, MOTIVO],
          ),
        ).resolves.toBeDefined();

        await migrador.query(`DELETE FROM match_candidate WHERE challenge_id=$1`, [id]);
      });
    });
  });

  // ------------------------------------------------------------------ RF-007
  describe("RF-007 · prioridad y admisibilidad son ortogonales", () => {
    it("NO se cambian las dos en la misma sentencia", async () => {
      const id = await nuevoDesafio();
      await expect(
        migrador.query(`UPDATE challenge SET status='submitted', priority='alta' WHERE id=$1`, [
          id,
        ]),
      ).rejects.toThrow(/no se cambian en la misma operación/);
      expect(await estado(id)).toMatchObject({ status: "draft", priority: null });
    });

    it("por separado, las dos pasan", async () => {
      const id = await nuevoDesafio();
      await migrador.query(`UPDATE challenge SET priority='alta' WHERE id=$1`, [id]);
      await enviarARevision(id);
      expect(await estado(id)).toMatchObject({ status: "submitted", priority: "alta" });
    });

    it("un desafío urgente puede seguir sin ser admisible", async () => {
      const id = await nuevoDesafio();
      await migrador.query(`UPDATE challenge SET priority='alta' WHERE id=$1`, [id]);
      expect(await estado(id)).toMatchObject({ status: "draft", priority: "alta" });
    });

    it("y un desafío admisible puede no correr prisa", async () => {
      const id = await nuevoDesafio();
      await enviarARevision(id);
      await declararAdmisible(id);
      expect(await estado(id)).toMatchObject({ status: "admissible", priority: null });
    });

    it("la prioridad se puede bajar y borrar en cualquier estado no cerrado", async () => {
      const id = await nuevoDesafio();
      await migrador.query(`UPDATE challenge SET priority='alta' WHERE id=$1`, [id]);
      await enviarARevision(id);
      await migrador.query(`UPDATE challenge SET priority='baja' WHERE id=$1`, [id]);
      await migrador.query(`UPDATE challenge SET priority=NULL WHERE id=$1`, [id]);
      expect((await estado(id)).priority).toBeNull();
    });

    it("una prioridad inventada no entra", async () => {
      const id = await nuevoDesafio();
      await expect(
        migrador.query(`UPDATE challenge SET priority='urgentísima' WHERE id=$1`, [id]),
      ).rejects.toThrow(/challenge_priority_check/);
    });
  });

  // ------------------------------------------------------------------ RF-010
  describe("RF-010 · cerrar con motivo, y el cierre es terminal", () => {
    const cerrar = (id: string, motivo: string | null) =>
      migrador.query(
        `UPDATE challenge SET status='closed', closed_at=now(), closed_by=$2, closure_reason=$3
          WHERE id=$1`,
        [id, MARIA_VT_IDENTITY, motivo],
      );

    it("sin motivo NO se cierra", async () => {
      const id = await nuevoDesafio();
      await expect(cerrar(id, null)).rejects.toThrow(/challenge_cierre_coherente/);
      expect((await estado(id)).status).toBe("draft");
    });

    it("con un motivo de dos letras tampoco", async () => {
      const id = await nuevoDesafio();
      await expect(cerrar(id, "no")).rejects.toThrow(/challenge_cierre_coherente/);
    });

    it("con motivo sí, desde borrador", async () => {
      const id = await nuevoDesafio();
      await expect(cerrar(id, MOTIVO)).resolves.toBeDefined();
      expect((await estado(id)).status).toBe("closed");
    });

    it("con motivo sí, desde publicado, y conserva la visibilidad que tenía", async () => {
      const id = await nuevoDesafio();
      await enviarARevision(id);
      await declararAdmisible(id);
      await publicar(id);
      await cerrar(id, MOTIVO);
      expect(await estado(id)).toMatchObject({ status: "closed", visibility: "ecosystem" });
    });

    it("el estado «cerrado» sin fecha de cierre no existe", async () => {
      const id = await nuevoDesafio();
      await expect(
        migrador.query(`UPDATE challenge SET status='closed' WHERE id=$1`, [id]),
      ).rejects.toThrow(/challenge_cierre_coherente/);
    });

    it("un desafío cerrado no se reabre", async () => {
      const id = await nuevoDesafio();
      await cerrar(id, MOTIVO);
      await expect(
        migrador.query(`UPDATE challenge SET status='draft' WHERE id=$1`, [id]),
      ).rejects.toThrow(/cerrado no se modifica/);
    });

    it("y tampoco se le retoca el motivo", async () => {
      // El rodeo de dos sentencias que la inmutabilidad cierra: si sólo se
      // bloqueara `status`, reescribir `closure_reason` dejaría el cierre
      // contando otra historia.
      const id = await nuevoDesafio();
      await cerrar(id, MOTIVO);
      await expect(
        migrador.query(`UPDATE challenge SET closure_reason=$2 WHERE id=$1`, [
          id,
          "en realidad fue por otra cosa muy distinta",
        ]),
      ).rejects.toThrow(/cerrado no se modifica/);
    });

    it("ni el título", async () => {
      const id = await nuevoDesafio();
      await cerrar(id, MOTIVO);
      await expect(
        migrador.query(`UPDATE challenge SET title=$2 WHERE id=$1`, [id, `${MARCA} otro`]),
      ).rejects.toThrow(/cerrado no se modifica/);
    });
  });

  // ------------------------------------------------------------------ RF-006
  describe("RF-006 · clasificación por taxonomía", () => {
    const clasificar = (id: string, taxonomyId = nodo, org = ORG_UNACH) =>
      migrador.query(
        `INSERT INTO challenge_taxonomy (challenge_id, taxonomy_id, organization_id, added_by)
         VALUES ($1, $2, $3, $4)`,
        [id, taxonomyId, org, MARIA_VT_IDENTITY],
      );

    it("un borrador se clasifica", async () => {
      const id = await nuevoDesafio();
      await expect(clasificar(id)).resolves.toBeDefined();
      const r = await migrador.query(
        `SELECT 1 FROM challenge_taxonomy WHERE challenge_id=$1 AND taxonomy_id=$2`,
        [id, nodo],
      );
      expect(r.rows.length).toBe(1);
    });

    it("la misma etiqueta dos veces no se duplica", async () => {
      const id = await nuevoDesafio();
      await clasificar(id);
      await expect(clasificar(id)).rejects.toThrow(/challenge_taxonomy_pkey/);
    });

    it("la etiqueta se puede retirar", async () => {
      const id = await nuevoDesafio();
      await clasificar(id);
      await migrador.query(
        `DELETE FROM challenge_taxonomy WHERE challenge_id=$1 AND taxonomy_id=$2`,
        [id, nodo],
      );
      const r = await migrador.query(`SELECT 1 FROM challenge_taxonomy WHERE challenge_id=$1`, [
        id,
      ]);
      expect(r.rows.length).toBe(0);
    });

    it("clasificar un desafío AJENO no se puede aunque se ponga el tenant propio", async () => {
      // El ataque exacto: la fila lleva MI organización —así RLS la deja
      // escribir— pero apunta a un desafío de otra. Con una foránea simple a
      // `challenge(id)` esto pasaría.
      const ajeno = (
        await migrador.comoOrg<{ id: string }>(
          ORG_AGRICOLA_LAS_VEGAS,
          `INSERT INTO challenge (organization_id, created_by, title)
           VALUES ($1, $2, $3) RETURNING id`,
          [ORG_AGRICOLA_LAS_VEGAS, RODRIGO_VT_IDENTITY, `${MARCA} desafío ajeno`],
        )
      ).rows[0]!.id;

      // Quien lo para primero es el disparador, porque su SELECT también pasa
      // por RLS y desde el tenant propio el desafío ajeno no existe.
      await expect(clasificar(ajeno)).rejects.toThrow(/no es de tu organización/);
    });

    it("y la foránea compuesta muerde por debajo, medido con el superusuario", async () => {
      // Por las vías normales nunca se llega a la foránea: RLS y el disparador
      // paran antes. Con `postgres` —que evade RLS— el disparador SÍ encuentra
      // el desafío ajeno y lo deja pasar, y entonces se ve quién queda debajo.
      // Sin esta prueba, la foránea podría estar mal escrita y las de arriba
      // seguirían verdes.
      const ajeno = (
        await migrador.comoOrg<{ id: string }>(
          ORG_AGRICOLA_LAS_VEGAS,
          `INSERT INTO challenge (organization_id, created_by, title)
           VALUES ($1, $2, $3) RETURNING id`,
          [ORG_AGRICOLA_LAS_VEGAS, RODRIGO_VT_IDENTITY, `${MARCA} desafío ajeno para el oráculo`],
        )
      ).rows[0]!.id;

      await expect(
        oraculo.query(
          `INSERT INTO challenge_taxonomy (challenge_id, taxonomy_id, organization_id, added_by)
           VALUES ($1, $2, $3, $4)`,
          [ajeno, nodo, ORG_UNACH, MARIA_VT_IDENTITY],
        ),
      ).rejects.toThrow(/challenge_taxonomy_es_de_su_desafio/);
    });

    it("un desafío cerrado no se reclasifica", async () => {
      const id = await nuevoDesafio();
      await migrador.query(
        `UPDATE challenge SET status='closed', closed_at=now(), closed_by=$2, closure_reason=$3
          WHERE id=$1`,
        [id, MARIA_VT_IDENTITY, MOTIVO],
      );
      await expect(clasificar(id)).rejects.toThrow(/cerrado no se reclasifica/);
    });

    it("y a uno cerrado tampoco se le quitan las que tenía", async () => {
      const id = await nuevoDesafio();
      await clasificar(id);
      await migrador.query(
        `UPDATE challenge SET status='closed', closed_at=now(), closed_by=$2, closure_reason=$3
          WHERE id=$1`,
        [id, MARIA_VT_IDENTITY, MOTIVO],
      );
      await expect(
        migrador.query(`DELETE FROM challenge_taxonomy WHERE challenge_id=$1`, [id]),
      ).rejects.toThrow(/cerrado no se reclasifica/);
    });

    it("clasificar no cambia el estado: las dos dimensiones son independientes", async () => {
      const id = await nuevoDesafio();
      await clasificar(id);
      expect((await estado(id)).status).toBe("draft");
    });

    it("la clasificación AJENA no se lee desde el tenant propio", async () => {
      // Este test existe porque el saboteo lo pidió: quitando FORCE ROW LEVEL
      // SECURITY de `challenge_taxonomy` la suite entera seguía verde. Todo lo
      // de arriba lo paraba el disparador —que consulta `challenge`, otra
      // tabla—, así que la política de ESTA tabla no la ejercitaba nadie y
      // podía estar mal escrita sin que se notara.
      const ajeno = (
        await migrador.comoOrg<{ id: string }>(
          ORG_AGRICOLA_LAS_VEGAS,
          `INSERT INTO challenge (organization_id, created_by, title)
           VALUES ($1, $2, $3) RETURNING id`,
          [ORG_AGRICOLA_LAS_VEGAS, RODRIGO_VT_IDENTITY, `${MARCA} desafío ajeno clasificado`],
        )
      ).rows[0]!.id;
      await migrador.comoOrg(
        ORG_AGRICOLA_LAS_VEGAS,
        `INSERT INTO challenge_taxonomy (challenge_id, taxonomy_id, organization_id, added_by)
         VALUES ($1, $2, $3, $4)`,
        [ajeno, nodo, ORG_AGRICOLA_LAS_VEGAS, RODRIGO_VT_IDENTITY],
      );

      // Su dueña sí la ve: si esto fallara, la política estaría cerrando de más.
      const suya = await migrador.comoOrg(
        ORG_AGRICOLA_LAS_VEGAS,
        `SELECT 1 FROM challenge_taxonomy WHERE challenge_id = $1`,
        [ajeno],
      );
      expect(suya.rows.length).toBe(1);

      const desdeUnach = await migrador.query(
        `SELECT 1 FROM challenge_taxonomy WHERE challenge_id = $1`,
        [ajeno],
      );
      expect(desdeUnach.rows.length).toBe(0);
    });

    it("sin contexto de organización no se ve ninguna clasificación", async () => {
      const id = await nuevoDesafio();
      await clasificar(id);
      const sinTenant = await migrador.sinTenant(
        `SELECT 1 FROM challenge_taxonomy WHERE challenge_id = $1`,
        [id],
      );
      expect(sinTenant.rows.length).toBe(0);
    });
  });
});
