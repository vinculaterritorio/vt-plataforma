/**
 * Los tipos de la web frente al contrato — #316.
 *
 * El concilio del 01-10-2026 midió que los tipos de `apps/web/src/services/`
 * se escriben a mano y que 13 de 42 pares comparados diferían del contrato:
 * `Need` y `Challenge` sin `version`, la web pintando un campo que el contrato
 * había retirado. Nada lo vigilaba: un tipo escrito a mano no falla cuando el
 * contrato cambia, sigue compilando y miente.
 *
 * DECISIÓN INTERINA del supervisor (02-10-2026), a ratificar por el dueño: no
 * se introduce un generador de tipos ni dependencias nuevas; se COMPARA. La
 * decisión, con lo que deja fuera, está en `docs/architecture/DOC-DRIFT.md`
 * (DD-023 y la sección «Tipos de la web frente al contrato»).
 *
 * Esta prueba es ESTÁTICA: lee `specs/001-vs01/contracts/openapi.yaml` y los
 * `.ts` de `apps/web/src/services/` como texto (el AST de TypeScript, sin
 * comprobar tipos), no levanta nada ni toca PostgreSQL. Corre también en
 * `pnpm test:unit`. Vive en el API, y no en la web, porque aquí ya están `yaml`
 * y el resto de controles del contrato; la web no tiene con qué leer YAML.
 *
 * ──────────────────────────────────────────────────────────────── QUÉ COMPARA
 *
 * Por cada par de la TABLA (tipo de la web ↔ esquema del contrato):
 *
 *  · SOBRA: la web declara un campo que el esquema no tiene. O el API no lo
 *    sirve —y la pantalla lee `undefined`— o lo sirve y el contrato no lo dice.
 *  · FALTA: el contrato marca `required` un campo que la web no declara. El
 *    dato llega siempre y la web no puede usarlo sin saltarse el tipo, que es
 *    exactamente lo que pasó con `version`.
 *
 * ──────────────────────────────────────────────────────── QUÉ NO COMPARA (aún)
 *
 *  · Los TIPOS de cada campo (`string` frente a `integer`), ni `nullable`.
 *  · La opcionalidad: que la web dé por presente un campo que el contrato no
 *    marca `required`, o al revés.
 *  · Los tipos cuya operación declara su respuesta EN LÍNEA, sin esquema con
 *    nombre en `components.schemas`: no hay contra qué emparejarlos. Son la
 *    mayoría de los que quedan sin cubrir.
 *  · Los tipos escritos fuera de `services/` (en componentes y páginas).
 *
 * Un par en verde aquí no dice que el API cumpla el contrato: eso lo mide, con
 * respuestas reales, `pruebas/contrato-en-fetch.ts`. Dice que la web y el papel
 * nombran los mismos campos.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "yaml";
import * as ts from "typescript";

const RAIZ = resolve(__dirname, "../../..");
const CONTRATO = resolve(RAIZ, "specs/001-vs01/contracts/openapi.yaml");
const SERVICIOS = resolve(RAIZ, "apps/web/src/services");

// ------------------------------------------------------------------ el contrato
interface Esquema {
  $ref?: string;
  allOf?: Esquema[];
  properties?: Record<string, unknown>;
  required?: string[];
}
type Esquemas = Record<string, Esquema>;

/** Campos y obligatorios de un esquema, siguiendo `$ref` y sumando `allOf`. */
export function camposDelEsquema(
  esquemas: Esquemas,
  esquema: Esquema,
  vistos: Set<Esquema> = new Set(),
): { campos: Set<string>; obligatorios: Set<string> } {
  const campos = new Set<string>();
  const obligatorios = new Set<string>();
  if (vistos.has(esquema)) return { campos, obligatorios };
  vistos.add(esquema);
  const sumar = (otro: Esquema | undefined) => {
    if (!otro) return;
    const r = camposDelEsquema(esquemas, otro, vistos);
    r.campos.forEach((c) => campos.add(c));
    r.obligatorios.forEach((c) => obligatorios.add(c));
  };
  if (esquema.$ref) sumar(esquemas[esquema.$ref.replace("#/components/schemas/", "")]);
  for (const parte of esquema.allOf ?? []) sumar(parte);
  for (const campo of Object.keys(esquema.properties ?? {})) campos.add(campo);
  for (const campo of esquema.required ?? []) obligatorios.add(campo);
  return { campos, obligatorios };
}

// ------------------------------------------------------------- los tipos de la web
/** Un tipo-objeto exportado: sus campos (¿opcional?) y de quién hereda. */
interface TipoDeLaWeb {
  campos: Map<string, boolean>;
  extiende: string[];
}

/**
 * Los tipos-objeto EXPORTADOS de un fichero: `export interface X {…}` y
 * `export type X = {…}`. Uniones, alias de cadenas y funciones no son objetos
 * con campos y no cuentan.
 */
export function tiposDelFichero(nombre: string, texto: string): Map<string, TipoDeLaWeb> {
  const fuente = ts.createSourceFile(nombre, texto, ts.ScriptTarget.Latest, true);
  const tipos = new Map<string, TipoDeLaWeb>();
  const campos = (miembros: ts.NodeArray<ts.TypeElement>) =>
    new Map(
      miembros
        .filter(ts.isPropertySignature)
        .map((m) => [m.name.getText(fuente).replace(/^['"]|['"]$/g, ""), Boolean(m.questionToken)] as const),
    );
  fuente.forEachChild((nodo) => {
    const exportado =
      ts.canHaveModifiers(nodo) &&
      ts.getModifiers(nodo)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (!exportado) return;
    if (ts.isInterfaceDeclaration(nodo)) {
      tipos.set(nodo.name.text, {
        campos: campos(nodo.members),
        extiende: (nodo.heritageClauses ?? []).flatMap((h) => h.types.map((t) => t.expression.getText(fuente))),
      });
    } else if (ts.isTypeAliasDeclaration(nodo) && ts.isTypeLiteralNode(nodo.type)) {
      tipos.set(nodo.name.text, { campos: campos(nodo.type.members), extiende: [] });
    }
  });
  return tipos;
}

/** Los campos de un tipo, con los que hereda de otro tipo del MISMO fichero. */
function camposConHerencia(tipos: Map<string, TipoDeLaWeb>, nombre: string): Set<string> {
  const tipo = tipos.get(nombre);
  if (!tipo) return new Set();
  const todos = new Set(tipo.campos.keys());
  for (const padre of tipo.extiende) camposConHerencia(tipos, padre).forEach((c) => todos.add(c));
  return todos;
}

// ------------------------------------------------------------------ la comparación
interface Par {
  /** Fichero de `apps/web/src/services/`. */
  archivo: string;
  /** Nombre del tipo exportado en ese fichero. */
  tipo: string;
  /** Nombre en `components.schemas`. */
  esquema: string;
}

/** Divergencias de un par, ya redactadas. Vacío = conforme. */
export function divergenciasDelPar(
  par: Par,
  camposWeb: Set<string>,
  contrato: { campos: Set<string>; obligatorios: Set<string> },
): string[] {
  const rotulo = `${par.archivo}:${par.tipo} ↔ ${par.esquema}`;
  const sobran = [...camposWeb].filter((c) => !contrato.campos.has(c)).sort();
  const faltan = [...contrato.obligatorios].filter((c) => !camposWeb.has(c)).sort();
  return [
    ...sobran.map((c) => `${rotulo}: sobra «${c}» (la web lo declara y el contrato no lo tiene)`),
    ...faltan.map((c) => `${rotulo}: falta «${c}» (el contrato lo marca required y la web no lo declara)`),
  ];
}

/*
 * LA TABLA. Explícita y a mano, a propósito: emparejar por nombre igual
 * escondería justo los casos que importan (`Incidente` ↔ `SecurityIncident`,
 * `Opportunity` ↔ `InternshipOpportunity`), y daría por cubierto un tipo que
 * sólo comparte nombre con un esquema de otra cosa.
 *
 * Empieza por los de mayor uso y los que nombra #316 (necesidad, desafío,
 * sesión, historial) y sigue con todo tipo de `services/` que tiene un esquema
 * con nombre en el contrato.
 */
const TABLA: Par[] = [
  // Necesidades y desafíos: donde nació el hallazgo (`version`).
  { archivo: "needs.ts", tipo: "Need", esquema: "Need" },
  { archivo: "needs.ts", tipo: "NeedDraftInput", esquema: "NeedDraftInput" },
  { archivo: "needs.ts", tipo: "Challenge", esquema: "Challenge" },
  { archivo: "needs.ts", tipo: "AiSuggestions", esquema: "AiSuggestions" },
  { archivo: "challenges.ts", tipo: "Challenge", esquema: "Challenge" },
  { archivo: "challenges.ts", tipo: "ChallengeDraftInput", esquema: "ChallengeDraftInput" },
  // Sesión y contexto.
  { archivo: "session.ts", tipo: "Session", esquema: "Session" },
  { archivo: "session.ts", tipo: "ContextOption", esquema: "ContextOption" },
  // Historial: `actorDisplayName` (#287) sólo viaja a quien administra.
  { archivo: "audit.ts", tipo: "AuditEvent", esquema: "AuditEvent" },
  // El envelope de error que lee `api.ts`.
  { archivo: "api.ts", tipo: "ApiError", esquema: "Error" },
  // Membresías.
  { archivo: "memberships.ts", tipo: "AdminMembership", esquema: "AdminMembership" },
  { archivo: "memberships.ts", tipo: "PersonOption", esquema: "PersonOption" },
  { archivo: "memberships.ts", tipo: "Substitution", esquema: "MembershipSubstitution" },
  // Documentos: los tres son la misma forma del contrato.
  { archivo: "documents.ts", tipo: "NeedDocument", esquema: "FileAssetMeta" },
  { archivo: "agreements.ts", tipo: "AgreementDocument", esquema: "FileAssetMeta" },
  { archivo: "funding.ts", tipo: "FundingChecklistDocument", esquema: "FileAssetMeta" },
  // Proyectos.
  { archivo: "projects.ts", tipo: "Project", esquema: "Project" },
  { archivo: "projects.ts", tipo: "Milestone", esquema: "Milestone" },
  { archivo: "projects.ts", tipo: "Deliverable", esquema: "Deliverable" },
  { archivo: "projects.ts", tipo: "Risk", esquema: "Risk" },
  // Convenios.
  { archivo: "agreements.ts", tipo: "Agreement", esquema: "Agreement" },
  // Financiamiento.
  { archivo: "funding.ts", tipo: "FundingSource", esquema: "FundingSource" },
  { archivo: "funding.ts", tipo: "FundingInstrument", esquema: "FundingInstrument" },
  { archivo: "funding.ts", tipo: "FundingCall", esquema: "FundingCall" },
  { archivo: "funding.ts", tipo: "FundingPrescreen", esquema: "FundingPrescreen" },
  { archivo: "funding.ts", tipo: "FundingApplication", esquema: "FundingApplication" },
  // Prácticas.
  { archivo: "internships.ts", tipo: "Opportunity", esquema: "InternshipOpportunity" },
  { archivo: "internships.ts", tipo: "Application", esquema: "InternshipApplication" },
  { archivo: "internships.ts", tipo: "Assignment", esquema: "InternshipAssignment" },
  // Formación.
  { archivo: "training.ts", tipo: "TrainingGap", esquema: "TrainingGap" },
  { archivo: "training.ts", tipo: "TrainingCluster", esquema: "TrainingCluster" },
  { archivo: "training.ts", tipo: "TrainingOffer", esquema: "TrainingOffer" },
  { archivo: "training.ts", tipo: "TrainingEnrollment", esquema: "TrainingEnrollment" },
  // Reuniones.
  { archivo: "meetings.ts", tipo: "Meeting", esquema: "Meeting" },
  { archivo: "meetings.ts", tipo: "MeetingAgreement", esquema: "MeetingAgreement" },
  { archivo: "meetings.ts", tipo: "MeetingMinutes", esquema: "MeetingMinutes" },
  // Conocimiento, capacidades y matching.
  { archivo: "knowledge.ts", tipo: "KnowledgeAsset", esquema: "KnowledgeAsset" },
  { archivo: "capabilities.ts", tipo: "Capability", esquema: "Capability" },
  { archivo: "matching.ts", tipo: "MatchCandidate", esquema: "MatchCandidate" },
  { archivo: "matching.ts", tipo: "CollaborationInvitation", esquema: "CollaborationInvitation" },
  // Indicadores (catálogo).
  { archivo: "indicator-catalog.ts", tipo: "IndicatorDefinition", esquema: "IndicatorDefinition" },
  { archivo: "indicator-catalog.ts", tipo: "IndicatorMeasurement", esquema: "IndicatorMeasurement" },
  // Organizaciones y seguridad.
  { archivo: "organizations.ts", tipo: "OrganizationFicha", esquema: "OrganizationProfile" },
  { archivo: "security.ts", tipo: "Incidente", esquema: "SecurityIncident" },
];

/*
 * DEUDA CONOCIDA. Divergencias REALES que la prueba destapó el 02-10-2026 y
 * que no se arreglan en #316. No se tapan: están aquí con nombre, y la prueba
 * falla en los dos sentidos —si aparece una que no está en la lista, y si una
 * de la lista deja de existir (se arregló: hay que quitarla)—.
 *
 * Arreglar una es o añadir el campo al tipo de la web, o declararlo en el
 * contrato, según quién tenga razón frente a lo que el API sirve.
 */
const DEUDA_CONOCIDA: string[] = [];

/*
 * EL TRINQUETE. Dos números medidos el 02-10-2026, que sólo se mueven a mejor:
 *
 *  · PISO_DE_CUBIERTOS: cuántos tipos de `services/` están en la tabla. No baja.
 *  · TECHO_SIN_CUBRIR: cuántos tipos-objeto exportados de `services/` NO están
 *    en la tabla. No sube: un tipo nuevo escrito a mano o entra en la tabla o
 *    obliga a subir este número a conciencia, diciendo por qué no se puede
 *    emparejar (hoy, casi siempre: su operación declara la respuesta en línea
 *    y no hay esquema con nombre).
 *
 * Cuando se cubra uno más, se sube el piso y se baja el techo.
 */
const PISO_DE_CUBIERTOS = 44;
const TECHO_SIN_CUBRIR = 62;

// ---------------------------------------------------------------- lo que se mide
const esquemas = (parse(readFileSync(CONTRATO, "utf8")) as { components: { schemas: Esquemas } })
  .components.schemas;

const ficheros = readdirSync(SERVICIOS)
  .filter((f) => f.endsWith(".ts") && !f.includes(".test."))
  .sort();
const tiposPorFichero = new Map(
  // La ruta sale de `readdirSync` sobre un directorio constante del repositorio.
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  ficheros.map((f) => [f, tiposDelFichero(f, readFileSync(resolve(SERVICIOS, f), "utf8"))] as const),
);
const totalDeTipos = [...tiposPorFichero.values()].reduce((n, tipos) => n + tipos.size, 0);

describe("tipos de la web frente al contrato · el control (#316)", () => {
  it("lee interfaces y alias de objeto exportados, con su herencia, y nada más", () => {
    const tipos = tiposDelFichero(
      "ejemplo.ts",
      `
      export interface Base { id: string; nota?: string }
      export interface Hija extends Base { 'con-guion': number }
      export type Alias = { a: string; b?: number };
      export type Union = 'x' | 'y';
      interface Privada { z: string }
      export function f(): void {}
      `,
    );
    expect([...tipos.keys()]).toEqual(["Base", "Hija", "Alias"]);
    expect([...tipos.get("Base")!.campos]).toEqual([["id", false], ["nota", true]]);
    expect([...camposConHerencia(tipos, "Hija")].sort()).toEqual(["con-guion", "id", "nota"]);
  });

  it("suma los campos de `allOf` y sigue `$ref`", () => {
    const todos: Esquemas = {
      Base: { properties: { id: {} }, required: ["id"] },
      Hija: { allOf: [{ $ref: "#/components/schemas/Base" }, { properties: { extra: {} }, required: ["extra"] }] },
    };
    const r = camposDelEsquema(todos, todos.Hija);
    expect([...r.campos].sort()).toEqual(["extra", "id"]);
    expect([...r.obligatorios].sort()).toEqual(["extra", "id"]);
  });

  it("ve las dos faltas: el campo que sobra y el obligatorio que falta", () => {
    const par: Par = { archivo: "x.ts", tipo: "X", esquema: "X" };
    const contrato = { campos: new Set(["id", "version", "nota"]), obligatorios: new Set(["id", "version"]) };
    expect(divergenciasDelPar(par, new Set(["id", "inventado"]), contrato)).toEqual([
      "x.ts:X ↔ X: sobra «inventado» (la web lo declara y el contrato no lo tiene)",
      "x.ts:X ↔ X: falta «version» (el contrato lo marca required y la web no lo declara)",
    ]);
    // Un campo opcional del contrato que la web no declara NO es una falta.
    expect(divergenciasDelPar(par, new Set(["id", "version"]), contrato)).toEqual([]);
  });
});

describe("tipos de la web frente al contrato (#316)", () => {
  it("cada par de la tabla existe en los dos lados, y ninguno está repetido", () => {
    const rotos = TABLA.flatMap((par) => [
      ...(tiposPorFichero.get(par.archivo)?.has(par.tipo) ? [] : [`${par.archivo}:${par.tipo} no existe en la web`]),
      ...(esquemas[par.esquema] ? [] : [`el esquema ${par.esquema} no existe en el contrato`]),
    ]);
    expect(rotos, rotos.join("\n  ")).toEqual([]);
    const claves = TABLA.map((p) => `${p.archivo}:${p.tipo}`);
    expect(new Set(claves).size, "un tipo de la web aparece dos veces en la tabla").toBe(claves.length);
  });

  it("ningún tipo cubierto declara un campo que el contrato no tiene, ni le falta uno obligatorio", () => {
    const halladas = TABLA.flatMap((par) =>
      divergenciasDelPar(
        par,
        camposConHerencia(tiposPorFichero.get(par.archivo) ?? new Map(), par.tipo),
        camposDelEsquema(esquemas, esquemas[par.esquema] ?? {}),
      ),
    );
    const nuevas = halladas.filter((d) => !DEUDA_CONOCIDA.includes(d));
    const saldadas = DEUDA_CONOCIDA.filter((d) => !halladas.includes(d));
    expect(
      nuevas,
      `${nuevas.length} divergencia(s) NUEVA(S) entre la web y el contrato. Arréglalas donde esté el error ` +
        `(el tipo de la web o el contrato, según lo que el API sirve):\n  ${nuevas.join("\n  ")}`,
    ).toEqual([]);
    expect(
      saldadas,
      `${saldadas.length} entrada(s) de DEUDA_CONOCIDA ya no ocurren: quítalas de la lista.\n  ${saldadas.join("\n  ")}`,
    ).toEqual([]);
  });

  it("la cobertura no baja: los tipos cubiertos y los que quedan sin cubrir", () => {
    const cubiertos = TABLA.length;
    const sinCubrir = totalDeTipos - cubiertos;
    console.log(
      `[contrato ↔ web] ${cubiertos} de ${totalDeTipos} tipos-objeto exportados de apps/web/src/services ` +
        `comparados con el contrato (${sinCubrir} sin cubrir; deuda conocida: ${DEUDA_CONOCIDA.length}).`,
    );
    // Si el lector dejara de ver tipos, «sin divergencias» sería un verde vacío.
    expect(totalDeTipos, `sólo se leyeron ${totalDeTipos} tipos de ${SERVICIOS}`).toBeGreaterThan(90);
    expect(cubiertos, "bajó el número de tipos comparados con el contrato").toBeGreaterThanOrEqual(PISO_DE_CUBIERTOS);
    expect(
      sinCubrir,
      `hay ${sinCubrir} tipos de services/ sin comparar y el techo es ${TECHO_SIN_CUBRIR}. Un tipo nuevo ` +
        "escrito a mano entra en la TABLA con su esquema del contrato; si su operación declara la respuesta " +
        "en línea y no hay esquema con nombre, sube TECHO_SIN_CUBRIR diciendo cuál y por qué.",
    ).toBeLessThanOrEqual(TECHO_SIN_CUBRIR);
  });
});
