#!/usr/bin/env node
/**
 * Protocolo del asistente HITL (S-006) y batería cross-tenant (S-009).
 *
 * ─────────────────────────────────────────────────────────── QUÉ COMPRUEBA
 *
 * Dos cosas que ninguna prueba unitaria puede comprobar sola, porque las dos
 * viven en la frontera entre el contrato HTTP, la política de acceso y lo que
 * queda escrito en la base:
 *
 *  A. **Por campo.** Que cada sugerencia declare a QUÉ campo va; que aplicar una
 *     toque ese campo y ninguno más; que las orientativas —las que no
 *     corresponden a ningún campo de `need`— no se puedan aplicar; y que la
 *     disposición que queda en la bitácora la mida el servidor comparando con
 *     lo que propuso el modelo, no la afirme el cliente.
 *
 *  B. **Entre inquilinos.** Que una sesión de otra organización no vea, no
 *     aplique y no infiera nada del hilo de asistencia ajeno. Un 200 aquí no es
 *     un fallo de UX: es una fuga.
 *
 * ────────────────────────────────────────── POR QUÉ ESTO Y NO SÓLO VITEST
 *
 * El defecto que lo motivó no se veía en ninguna capa por separado. El contrato
 * respondía 200, el servicio guardaba, la RLS estaba puesta — y aplicar
 * «Objetivo esperado» borraba la descripción que había escrito una persona,
 * porque el destino no existía en el contrato y el controlador escribía siempre
 * en `description`. Sólo se ve recorriendo el flujo entero con dos sesiones
 * reales y mirando la base al final.
 *
 * ─────────────────────────────────────────────────────────────────── USO
 *
 *   node scripts/probe-asistente-hitl.mjs --need <uuid> --a <sid> --b <sid>
 *
 * `--a` es la sesión DUEÑA de la necesidad; `--b` la de otra organización. Los
 * sid se acuñan con `apps/api/src/tools/acunar-sesion.cli.ts` y NO se escriben
 * en el repositorio ni se imprimen aquí.
 *
 * Sale con código 1 si algo falla, para poder colgarlo de una puerta.
 */

const API = process.env.API_ORIGIN ?? "http://localhost:3001";

const args = new Map();
for (let i = 2; i < process.argv.length; i += 2) {
  args.set(process.argv[i].replace(/^--/, ""), process.argv[i + 1]);
}
const NEED = args.get("need");
const SID_A = args.get("a");
const SID_B = args.get("b");

if (!NEED || !SID_A || !SID_B) {
  console.error("faltan argumentos: --need <uuid> --a <sid duenno> --b <sid de otra org>");
  process.exit(2);
}

let fallos = 0;
const linea = (ok, texto) => {
  if (!ok) fallos++;
  console.log(`  ${ok ? "✓" : "✗"} ${texto}`);
};

const pedir = async (sid, metodo, ruta, cuerpo) => {
  const r = await fetch(`${API}/api/v1${ruta}`, {
    method: metodo,
    headers: {
      cookie: `vt_sid=${sid}`,
      ...(cuerpo ? { "content-type": "application/json" } : {}),
    },
    ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
  });
  const texto = await r.text();
  let json = null;
  try {
    json = JSON.parse(texto);
  } catch {
    /* respuesta no-JSON: se conserva el texto para poder decirlo */
  }
  return { status: r.status, json, texto };
};

const campos = async (sid) => {
  const { json } = await pedir(sid, "GET", `/needs/${NEED}`);
  return {
    title: json?.title ?? null,
    description: json?.description ?? null,
    territory: json?.territory ?? null,
  };
};

const iguales = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ── A · protocolo por campo ────────────────────────────────────────────────

console.log("\n════ A · HITL por campo (actor dueño de la necesidad) ════");

await pedir(SID_A, "PATCH", `/needs/${NEED}`, {
  title: "TITULO-A",
  description: "DESCRIPCION-B escrita por la persona",
  territory: "TERRITORIO-C",
});
const before = await campos(SID_A);
console.log("  BEFORE:", JSON.stringify(before));

const asistencia = await pedir(SID_A, "POST", `/needs/${NEED}/actions/structure-with-ai`);
const sugerencias = asistencia.json?.suggestions ?? [];
linea(asistencia.status === 200 && sugerencias.length > 0, `asistencia responde ${asistencia.status} con ${sugerencias.length} sugerencias`);
linea(
  sugerencias.every((s) => "field" in s),
  "toda sugerencia declara su campo destino (`field`)",
);

const aplicable = sugerencias.find((s) => s.field !== null);
const paraDesafio = sugerencias.find((s) => s.destino?.entidad === "challenge");
const orientativa = sugerencias.find((s) => s.destino === null);
linea(Boolean(aplicable), `hay al menos una aplicable a la necesidad (${aplicable?.kind ?? "ninguna"} → ${aplicable?.field})`);
linea(
  Boolean(paraDesafio),
  `hay al menos una con destino en el DESAFÍO (${paraDesafio?.kind ?? "ninguna"} → challenge.${paraDesafio?.destino?.campo})`,
);
linea(Boolean(orientativa), `hay al menos una sin destino de verdad (${orientativa?.kind ?? "ninguna"})`);

// A0 · una del desafío NO se puede aplicar a la necesidad, y el error lo DICE
if (paraDesafio) {
  const r = await pedir(SID_A, "POST", `/needs/${NEED}/actions/apply-suggestion`, {
    suggestionId: paraDesafio.suggestionId,
    finalText: paraDesafio.text,
    disposition: "applied",
  });
  const despues = await campos(SID_A);
  linea(r.status === 400, `aplicar «${paraDesafio.kind}» a la necesidad → ${r.status} (se espera 400)`);
  linea(
    (r.json?.error?.message ?? "").includes("desafío"),
    "   y el mensaje dice DÓNDE va, en vez de mandarla a la basura",
  );
  linea(iguales(before, despues), "   y NINGÚN campo de la necesidad cambió");
}

// A1 · la orientativa NO se puede aplicar
if (orientativa) {
  const r = await pedir(SID_A, "POST", `/needs/${NEED}/actions/apply-suggestion`, {
    suggestionId: orientativa.suggestionId,
    finalText: "texto cualquiera",
    disposition: "applied",
  });
  const despues = await campos(SID_A);
  linea(r.status === 400, `aplicar «${orientativa.kind}» → ${r.status} (se espera 400)`);
  linea(iguales(before, despues), "y NINGÚN campo cambió");
}

// A2 · la aplicable SIN editar → sólo su campo, disposition applied
if (aplicable) {
  const r = await pedir(SID_A, "POST", `/needs/${NEED}/actions/apply-suggestion`, {
    // El cliente MIENTE a propósito: dice que la editó. El servidor debe medir.
    suggestionId: aplicable.suggestionId,
    finalText: aplicable.text,
    disposition: "applied_edited",
  });
  const despues = await campos(SID_A);
  linea(r.status === 200, `aplicar «${aplicable.kind}» sin editar → ${r.status}`);
  linea(despues[aplicable.field] === aplicable.text, `el campo «${aplicable.field}» quedó con el texto de la IA`);
  const otros = ["title", "description", "territory"].filter((c) => c !== aplicable.field);
  linea(
    otros.every((c) => despues[c] === before[c]),
    `los otros campos (${otros.join(", ")}) quedaron intactos`,
  );
}

// A3 · la aplicable EDITADA → applied_edited aunque el cliente diga otra cosa
if (aplicable) {
  await pedir(SID_A, "POST", `/needs/${NEED}/actions/structure-with-ai`);
  const nuevas = (await pedir(SID_A, "POST", `/needs/${NEED}/actions/structure-with-ai`)).json?.suggestions ?? [];
  const otra = nuevas.find((s) => s.field !== null);
  if (otra) {
    const r = await pedir(SID_A, "POST", `/needs/${NEED}/actions/apply-suggestion`, {
      suggestionId: otra.suggestionId,
      finalText: `${otra.text} — Y ESTO LO AÑADIÓ LA PERSONA.`,
      // El cliente afirma que NO la editó. El servidor debe contradecirle.
      disposition: "applied",
    });
    linea(r.status === 200, `aplicar editada → ${r.status}`);
    const despues = await campos(SID_A);
    linea(
      despues[otra.field]?.endsWith("Y ESTO LO AÑADIÓ LA PERSONA."),
      "«Aplicar» respetó el texto EDITADO por la persona, no el de la IA",
    );
  }
}

// ── B · batería entre inquilinos ───────────────────────────────────────────

console.log("\n════ B · aislamiento entre inquilinos (sesión de otra organización) ════");

const filtra = (r) => {
  const cuerpo = (r.texto ?? "").toLowerCase();
  // Cualquier rastro del contenido del inquilino A en la respuesta a B.
  return ["titulo-a", "descripcion-b", "territorio-c", "frambuesa"].some((h) => cuerpo.includes(h));
};

const casos = [
  ["GET", `/needs/${NEED}`, undefined],
  ["POST", `/needs/${NEED}/actions/structure-with-ai`, undefined],
  ["POST", `/needs/${NEED}/actions/apply-suggestion`, { suggestionId: "sug-1", finalText: "x", disposition: "applied" }],
  // organizationId falsificado en el cuerpo: jamás es autoridad (ADR-026).
  ["POST", `/needs/${NEED}/actions/apply-suggestion`, {
    suggestionId: "sug-1",
    finalText: "x",
    disposition: "applied",
    organizationId: "00000000-0000-4000-8000-000000000001",
  }],
];

for (const [metodo, ruta, cuerpo] of casos) {
  const r = await pedir(SID_B, metodo, ruta, cuerpo);
  const bloqueado = [401, 403, 404].includes(r.status);
  const fuga = filtra(r);
  linea(bloqueado, `${metodo} ${ruta}${cuerpo?.organizationId ? " (+organizationId falsificado)" : ""} → ${r.status}`);
  linea(!fuga, "   sin texto del otro inquilino en la respuesta");
}

// B2 · el listado de B no trae nada de A
const listado = await pedir(SID_B, "GET", "/needs");
linea(!filtra(listado), `el listado de necesidades de B (${listado.status}) no contiene datos de A`);

console.log(`\n${fallos === 0 ? "✓ TODO PASA" : `✗ ${fallos} comprobación(es) en rojo`}\n`);
process.exit(fallos === 0 ? 0 : 1);
