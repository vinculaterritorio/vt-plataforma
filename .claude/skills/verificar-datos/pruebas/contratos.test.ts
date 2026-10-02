/**
 * V-01, V-02, V-03 y V-04 contra bases de verdad, por los dos lados: cada
 * control sale VERDE sobre la semilla limpia y ROJO sobre un clon con el
 * defecto sembrado. Si el control dejara de medir, el lado ROJO caería.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { contratos, cutInvalidos, completitudFactNecesidad, fugaAnalytics } from "../scripts/checks.ts";
import { baseDePrueba, contexto, IDENTIDAD_1, IDENTIDAD_2, NEED_ORG_1, NEED_ORG_4, ORG_1 } from "./_apoyo.ts";

const conBase = async (
  preparar: string,
  cuerpo: (ctx: ReturnType<typeof contexto>) => Promise<void>,
) => {
  const { conexion, borrar } = await baseDePrueba(preparar);
  try {
    await cuerpo(contexto({ conexion }));
  } finally {
    await borrar();
  }
};

// ─────────────────────────────────────────────────────────────── V-01

test("V-01 · la semilla limpia cumple los cinco contratos", () =>
  conBase("", async (ctx) => {
    const r = await contratos(ctx);
    assert.equal(r.estado, "VERDE", r.detalle.join("\n"));
    assert.equal(r.valor, "5/5 contratos en verde");
  }));

/** Un defecto por contrato, cada uno en su clon: ninguno tapa a otro. */
const DEFECTOS: [string, string][] = [
  ["v01-necesidad-convertida-tiene-desafio",
    `UPDATE need SET status = 'converted' WHERE id = '${NEED_ORG_1}';`],
  ["v01-desafio-en-la-organizacion-de-su-necesidad",
    `INSERT INTO challenge (organization_id, need_id, created_by, title)
     VALUES ('${ORG_1}', '${NEED_ORG_4}', '${IDENTIDAD_1}', 'cruzado');`],
  ["v01-organizacion-nombre-unico",
    `INSERT INTO organization (legal_name, kind)
     SELECT upper(legal_name) || '  ', kind FROM organization WHERE id = '${ORG_1}';`],
  ["v01-bitacora-sujeto-existe",
    `INSERT INTO audit_event (organization_id, event_type, subject_type, subject_id)
     VALUES ('${ORG_1}', 'NeedCreated', 'need', gen_random_uuid());`],
  // Lo revisa otra persona: el motor prohíbe la autorrevisión
  // (`challenge_revision_no_es_autorrevision`).
  ["v01-marca-de-transicion-con-evento",
    `INSERT INTO challenge (organization_id, need_id, created_by, title, status, reviewed_by, reviewed_at)
     VALUES ('${ORG_1}', '${NEED_ORG_1}', '${IDENTIDAD_1}', 'admitido sin evento', 'admissible', '${IDENTIDAD_2}', now());`],
];

for (const [contrato, defecto] of DEFECTOS) {
  test(`V-01 · ${contrato} detecta su defecto`, () =>
    conBase(defecto, async (ctx) => {
      const r = await contratos(ctx);
      assert.equal(r.estado, "ROJO");
      const linea = r.detalle.find((d) => d.includes(contrato));
      assert.ok(linea?.startsWith("✗"), `el contrato no lo vio: ${linea}`);
    }));
}

// #288: «pedir antecedentes» también escribe `reviewed_at` (challenge.service.ts),
// y su evento es ChallengeInfoRequested. Exigir ChallengeAdmitted era un falso rojo.
test("V-01 · pedir antecedentes deja reviewed_at y no es una marca sin evento", () =>
  conBase(
    `WITH c AS (
       INSERT INTO challenge (organization_id, need_id, created_by, title, status,
                              info_request, info_requested_at, reviewed_by, reviewed_at)
       VALUES ('${ORG_1}', '${NEED_ORG_1}', '${IDENTIDAD_1}', 'con antecedentes pedidos', 'draft',
               'falta el alcance', now(), '${IDENTIDAD_2}', now())
       RETURNING id)
     INSERT INTO audit_event (organization_id, event_type, subject_type, subject_id)
     SELECT '${ORG_1}', 'ChallengeInfoRequested', 'challenge', id FROM c;`,
    async (ctx) => {
      const r = await contratos(ctx);
      const linea = r.detalle.find((d) => d.includes("v01-marca-de-transicion-con-evento"));
      assert.ok(linea?.startsWith("✓"), `falso rojo: ${linea}`);
    },
  ));

// ─────────────────────────────────────────────────────────────── V-03

test("V-03 · la semilla no tiene CUT inválidos", () =>
  conBase("", async (ctx) => {
    const r = await cutInvalidos(ctx);
    assert.equal(r.estado, "VERDE", r.detalle.join("\n"));
  }));

test("V-03 · sin la FK, un CUT inexistente se detecta", () =>
  conBase(
    `ALTER TABLE need DROP CONSTRAINT need_commune_cut_fkey;
     UPDATE need SET commune_cut = '99999' WHERE id = '${NEED_ORG_1}';`,
    async (ctx) => {
      const r = await cutInvalidos(ctx);
      assert.equal(r.estado, "ROJO");
      assert.equal(r.valor, "1 CUT inválido(s)");
    },
  ));

test("V-03 · un nombre no normalizado se informa pero NO pone rojo", () =>
  conBase(`UPDATE need SET territory = 'Narnia' WHERE id = '${NEED_ORG_1}';`, async (ctx) => {
    const r = await cutInvalidos(ctx);
    assert.equal(r.estado, "VERDE");
    assert.ok(r.detalle.some((d) => d.includes("need.territory_no_normalizado: 1")), r.detalle.join("\n"));
  }));

// ─────────────────────────────────────────────────────────────── V-02

test("V-02 · sin analytics.fact_necesidad es NO MEDIDO, no verde", () =>
  conBase("", async (ctx) => {
    assert.equal((await completitudFactNecesidad(ctx)).estado, "NO MEDIDO");
  }));

const FACT = `CREATE SCHEMA analytics;
  CREATE TABLE analytics.fact_necesidad AS
    SELECT id, organization_id, created_at, status, commune_cut FROM need;`;

test("V-02 · con commune_cut nulo, la completitud no llega al 98 %", () =>
  conBase(FACT, async (ctx) => {
    const r = await completitudFactNecesidad(ctx);
    assert.equal(r.estado, "ROJO");
    assert.match(r.valor, /^0\.0 %/);
  }));

test("V-02 · con los campos críticos completos, verde", () =>
  conBase(`${FACT} UPDATE analytics.fact_necesidad SET commune_cut = '16101';`, async (ctx) => {
    const r = await completitudFactNecesidad(ctx);
    assert.equal(r.estado, "VERDE", r.valor);
  }));

// ─────────────────────────────────────────────────────────────── V-04

test("V-04 · sin esquema analytics es NO MEDIDO", () =>
  conBase("", async (ctx) => {
    assert.equal((await fugaAnalytics(ctx)).estado, "NO MEDIDO");
  }));

/**
 * La vista con fuga: sin `security_invoker`, corre con los permisos de su
 * dueño, y su dueño aquí es el superusuario, que ignora RLS. Es exactamente
 * el defecto que la opción (i) del ADR de D1-1 tiene que evitar.
 */
const VISTA = (opciones: string, filtro = "") => `CREATE SCHEMA analytics;
  CREATE VIEW analytics.fact_necesidad ${opciones} AS
    SELECT id, organization_id, created_at FROM need ${filtro};
  GRANT USAGE ON SCHEMA analytics TO vt_app_runtime;
  GRANT SELECT ON analytics.fact_necesidad TO vt_app_runtime;`;

test("V-04 · una vista que se salta RLS se detecta como fuga", () =>
  conBase(VISTA(""), async (ctx) => {
    const r = await fugaAnalytics(ctx);
    assert.equal(r.estado, "ROJO", r.detalle.join("\n"));
    assert.ok(r.detalle[0]!.startsWith("✗ analytics.fact_necesidad"));
  }));

test("V-04 · con security_invoker, cada tenant ve sólo lo suyo", () =>
  conBase(VISTA("WITH (security_invoker = true)"), async (ctx) => {
    const r = await fugaAnalytics(ctx);
    assert.equal(r.estado, "VERDE", r.detalle.join("\n"));
    assert.match(r.detalle[0]!, /0 fila\(s\) ajena\(s\) vistas, [1-9]\d* propia\(s\)/);
  }));

test("V-04 · una vista vacía no prueba nada: NO MEDIDO, no verde", () =>
  conBase(VISTA("WITH (security_invoker = true)", "WHERE false"), async (ctx) => {
    assert.equal((await fugaAnalytics(ctx)).estado, "NO MEDIDO");
  }));

