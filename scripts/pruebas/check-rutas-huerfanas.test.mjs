/**
 * El control de rutas sin pantalla, probado POR LOS DOS LADOS.
 *
 * Con fuentes SINTÉTICAS: lo que se mide es el juicio, no el estado del
 * repositorio. Si estas pruebas leyeran los controladores de verdad dirían
 * «verde» para siempre y no habría forma de saber si puede ponerse rojo.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  rutasDe,
  leerDecoradores,
  llamadasDe,
  caminoDe,
  funcionesUsadas,
  rutasAlcanzadas,
  mencionada,
  huerfanas,
  motivoDeHuerfana,
  declaracionesMuertas,
  declaracionesDeSobra,
  leerRepositorio,
  SIN_PANTALLA,
  DECISION_PENDIENTE,
} from "../check-rutas-huerfanas.mjs";

const CONTROLADOR = `
@Controller("needs")
export class NeedsController {
  @Get()
  async listar() {}

  @Get(":id")
  async ficha() {}

  @Post(":id/actions/convert")
  async convertir() {}
}
`;

test("lee el prefijo del controlador y lo junta con cada método", () => {
  assert.deepEqual(rutasDe(CONTROLADOR), [
    "GET /needs",
    "GET /needs/:id",
    "POST /needs/:id/actions/convert",
  ]);
});

test("un controlador SIN prefijo da rutas en la raíz", () => {
  // Es el caso de `mis-datos-personales`, que cuelga de la raíz a propósito.
  assert.deepEqual(rutasDe('@Controller()\n  @Get("mis-datos")\n'), ["GET /mis-datos"]);
});

test("DOS controladores en un archivo: cada método va con el suyo", () => {
  /*
   * EL FALSO POSITIVO QUE COSTÓ SIETE RUTAS. La primera versión tomaba el PRIMER
   * `@Controller` y se lo aplicaba a todo el archivo. Tres archivos del repositorio
   * tienen dos, y en `matching.controller.ts` el segundo cuelga de la RAÍZ mientras
   * el primero lleva prefijo: las tres acciones de matching salían como «sin
   * pantalla» estando conectadas desde siempre.
   *
   * Un control que señala código sano enseña a ignorarlo, y eso lo inutiliza más
   * rápido que no tenerlo.
   */
  const fuente = `
@Controller("challenges")
class A {
  @Get(":id/candidates")
  listar() {}
}

@Controller()
class B {
  @Post("match-candidates/:id/actions/shortlist")
  destacar() {}
}
`;
  assert.deepEqual(rutasDe(fuente), [
    "GET /challenges/:id/candidates",
    "POST /match-candidates/:id/actions/shortlist",
  ]);
});

test("un método ANTES de cualquier @Controller no inventa una ruta", () => {
  // Un decorador suelto en un archivo que no declara controlador no sirve nada.
  assert.deepEqual(rutasDe('@Get("suelto")\nclass X {}'), []);
});

test("una fuente sin decoradores no inventa rutas", () => {
  assert.deepEqual(rutasDe("export const X = 1;"), []);
});

test("PATCH y DELETE también cuentan: no sólo GET y POST", () => {
  const r = rutasDe('@Controller("x")\n@Patch(":id")\n@Delete(":id")\n');
  assert.deepEqual(r, ["PATCH /x/:id", "DELETE /x/:id"]);
});

// ───────────────────────────── Lo que el lector no sabe leer, lo dice (#313)

test("un decorador con comillas SIMPLES o invertidas se lee igual que con dobles", () => {
  // Hasta el 01-10-2026 la expresión regular sólo veía comillas dobles: una ruta
  // escrita con simples no existía para el control y no podía salir huérfana.
  const fuente = "@Controller('x')\n  @Get(':id')\n  @Post(`:id/actions/y`)\n";
  assert.deepEqual(rutasDe(fuente), ["GET /x/:id", "POST /x/:id/actions/y"]);
  assert.deepEqual(leerDecoradores(fuente).ilegibles, []);
});

test("rojo: un decorador de ruta que no es un literal sale como ILEGIBLE, no se pierde", () => {
  const fuente = [
    '@Controller("x")',
    "  @Get(RUTA_DE_LA_FICHA)",
    '  @Post(["a", "b"])',
    '  @All("comodin")',
    "  @Patch(`${BASE}/y`)",
    '  @Get("buena")',
  ].join("\n");
  const { rutas, ilegibles } = leerDecoradores(fuente);
  assert.deepEqual(rutas, ["GET /x/buena"]);
  assert.equal(ilegibles.length, 4);
  assert.match(ilegibles[0], /línea 2: @Get\(RUTA_DE_LA_FICHA\)/);
});

test("rojo: un @Controller con objeto de opciones también es ilegible", () => {
  assert.equal(leerDecoradores('@Controller({ path: "x", version: "1" })\n@Get()\n').ilegibles.length, 1);
});

test("un decorador nombrado en un comentario no es una ruta ni un ilegible", () => {
  const fuente = '/**\n * un `@Get(":id")` aquí no sirve nada\n */\n@Controller("x")\n// @Post(variable)\n@Get()\n';
  assert.deepEqual(leerDecoradores(fuente), { rutas: ["GET /x"], ilegibles: [] });
});

test("el lector de verdad llega a modules/auth, no sólo a controllers/", () => {
  // Es la única prueba que lee el repositorio, y mide al LECTOR: hasta el
  // 01-10-2026 sólo recorría `apps/api/src/controllers/` y las rutas de acceso
  // no se miraban.
  const { rutas, llamadas, ilegibles } = leerRepositorio();
  for (const r of ["GET /auth/providers", "GET /auth/login", "POST /auth/logout", "GET /needs/:id"]) {
    assert.ok(rutas.includes(r), `falta ${r}`);
  }
  assert.ok(llamadas.length > 100, "se leyeron pocas llamadas del front");
  assert.deepEqual(ilegibles, []);
});

// ───────────────────────────────────────────────── Las llamadas del front

const caminos = (fuente, archivo = "components/X.tsx") =>
  llamadasDe(fuente, archivo).llamadas.map((ll) => `${ll.verbo} /${ll.camino.join("/")}`);

test("apiClient: el verbo sale del método y el parámetro es un comodín", () => {
  const fuente = [
    "apiClient.get<Need[]>('/needs');",
    "apiClient.getConTotal<Need[]>(`/needs?limit=${n}`);",
    "apiClient.post<Need>(`/needs/${id}/actions/convert`, cuerpo);",
    "apiClient.postForm<Doc>(`/needs/${id}/documents`, form);",
    'apiClient.patch<Need>(`/needs/${id}`, {});',
    'apiClient.put<X>("/organizations/mine/cobertura", {});',
    "apiClient.delete<X>(`/agreements/${id}/projects/${projectId}`);",
  ].join("\n");
  assert.deepEqual(caminos(fuente), [
    "GET /needs",
    "GET /needs",
    "POST /needs/*/actions/convert",
    "POST /needs/*/documents",
    "PATCH /needs/*",
    "PUT /organizations/mine/cobertura",
    "DELETE /agreements/*/projects/*",
  ]);
});

test("apiClient con el argumento en la línea siguiente y un tipo con `;` dentro", () => {
  // El tipo `{ id: string; done: boolean }` hacía que la llamada no se viera:
  // ni contaba ni salía como ilegible, y su ruta aparecía huérfana estando viva.
  const fuente = "return apiClient.patch<{ id: string; done: boolean }>(\n    `/funding/applications/${a}/items/${b}`,\n    { done },\n  );";
  assert.deepEqual(caminos(fuente), ["PATCH /funding/applications/*/items/*"]);
});

test("la query no es parte del camino, venga escrita o en una variable", () => {
  const fuente = [
    "apiClient.get(`/search?q=${encodeURIComponent(t)}`);",
    "apiClient.get(`/organizations${cola}`);",
    'apiClient.get(`/funding/prescreens${cola ? `?${cola}` : ""}`);',
  ].join("\n");
  assert.deepEqual(caminos(fuente), ["GET /search", "GET /organizations", "GET /funding/prescreens"]);
});

test("un ternario de dos literales son dos llamadas", () => {
  const fuente = "apiClient.get<C[]>(\n  region ? `/territorio/comunas?region=${r}` : '/territorio/comunas',\n);";
  assert.deepEqual(caminos(fuente), ["GET /territorio/comunas", "GET /territorio/comunas"]);
});

test("rojo: una llamada a apiClient cuyo camino no es un literal es ILEGIBLE", () => {
  const { llamadas, ilegibles } = llamadasDe("apiClient.get<X>(ruta);\napiClient.descargar('/x');", "services/x.ts");
  assert.deepEqual(llamadas, []);
  assert.equal(ilegibles.length, 2);
  assert.match(ilegibles[0], /services\/x\.ts:1: apiClient\.get/);
});

test("fetch y href directos a /api/v1: el verbo sale de `method`, y sin él es GET", () => {
  const fuente = [
    "await fetch(`/api/v1/needs/${id}/documents/${doc.id}/content`, { credentials: 'include' });",
    'await fetch("/api/v1/auth/logout", { method: "POST", credentials: "include" });',
    "comprobacion = fetch(`${API_BASE}/session`, { cache: 'no-store' });",
    '<EnlaceAccion href="/api/v1/exports/challenges.csv" descarga>',
    "href={`/api/v1/exports/needs.csv${estado ? `?status=${estado}` : ''}`}",
    "await fetch(url, init);",
  ].join("\n");
  assert.deepEqual(caminos(fuente), [
    "GET /needs/*/documents/*/content",
    "POST /auth/logout",
    "GET /session",
    "GET /exports/challenges.csv",
    "GET /exports/needs.csv",
  ]);
});

test("lo que está en un comentario no es una llamada", () => {
  const fuente = "/**\n * `GET /api/v1/network` ya viene acotado\n */\n// apiClient.get('/viejo')\nconst x = 1; // fetch('/api/v1/otro')\n";
  assert.deepEqual(caminos(fuente), []);
});

test("un segmento compuesto es un comodín; un literal que no es camino no cuenta", () => {
  assert.deepEqual(caminoDe({ texto: "/exports/\u0001.csv", huecos: ["tipo"] }), ["exports", "*"]);
  assert.equal(caminoDe({ texto: "no-es-un-camino", huecos: [] }), null);
});

// ───────────────────────────────────────────────── ¿La llama alguna pantalla?

const FRONT = llamadasDe(
  [
    "apiClient.get('/needs');",
    "apiClient.get(`/needs/${id}`);",
    "apiClient.post(`/needs/${id}/actions/convert`, {});",
    "apiClient.get('/organizations/mine');",
    "apiClient.get(`/audit/need/${id}`);",
    "apiClient.post(`/admin/persons/${id}/actions/${accion}`);",
  ].join("\n"),
  "components/X.tsx",
).llamadas;

test("una ruta llamada con su verbo y su camino completo está alcanzada", () => {
  assert.equal(mencionada("GET /needs", FRONT), true);
  assert.equal(mencionada("GET /needs/:id", FRONT), true);
  assert.equal(mencionada("POST /needs/:id/actions/convert", FRONT), true);
});

test("rojo: DELETE /needs/:id/actions/borrar-todo, inventada, sale huérfana", () => {
  /*
   * EL CASO QUE EL CONTROL ANTERIOR DABA POR BUENO. Comparaba el camino hasta el
   * primer parámetro, sin verbo: como el front nombra `/needs`, cualquier cosa
   * que colgara de `/needs/:id/…` contaba como alcanzada.
   */
  const rutas = ["GET /needs", "GET /needs/:id", "DELETE /needs/:id/actions/borrar-todo"];
  assert.deepEqual(huerfanas(rutas, FRONT, new Map()), ["DELETE /needs/:id/actions/borrar-todo"]);
});

test("rojo: el mismo camino con el verbo equivocado no está alcanzado", () => {
  assert.equal(mencionada("DELETE /needs/:id", FRONT), false);
  assert.equal(mencionada("PATCH /needs/:id", FRONT), false);
  assert.equal(mencionada("GET /needs/:id/actions/convert", FRONT), false);
});

test("rojo: un camino más corto o más largo que el llamado no está alcanzado", () => {
  assert.equal(mencionada("GET /needs/:id/documents", FRONT), false);
  assert.equal(mencionada("POST /needs/:id/actions", FRONT), false);
});

test("un literal del front casa con un parámetro de la ruta", () => {
  assert.equal(mencionada("GET /audit/:subjectType/:subjectId", FRONT), true);
});

test("como el router, un literal gana a un parámetro", () => {
  const rutas = ["GET /organizations/mine", "GET /organizations/:id"];
  assert.deepEqual(huerfanas(rutas, FRONT, new Map()), ["GET /organizations/:id"]);
});

test("un comodín del front alcanza cada literal que pueda valer", () => {
  const rutas = [
    "POST /admin/persons/:id/actions/deactivate",
    "POST /admin/persons/:id/actions/reactivate",
    "POST /admin/persons/:id/otra/cosa",
  ];
  assert.deepEqual(huerfanas(rutas, FRONT, new Map()), ["POST /admin/persons/:id/otra/cosa"]);
  assert.equal(rutasAlcanzadas(FRONT[5], rutas).length, 2);
});

test("una ruta en la raíz no se da por alcanzada con cualquier barra suelta", () => {
  assert.equal(mencionada("GET /", FRONT), false);
});

// ───────────────────────────────────────── Servicios que ninguna pantalla usa

const SERVICIO = {
  ruta: "apps/web/src/services/knowledge.ts",
  esServicio: true,
  fuente: [
    "export function listAssets() {",
    "  return apiClient.get('/knowledge/assets');",
    "}",
    "export function listLessons(id: string) {",
    "  return apiClient.get(`/knowledge/assets/${id}/lessons`);",
    "}",
    "function pedirFicha(id: string) {",
    "  return apiClient.get(`/knowledge/assets/${id}`);",
    "}",
    "export const cargarFicha = (id: string) => pedirFicha(id);",
  ].join("\n"),
};
const RUTAS_DE_CONOCIMIENTO = [
  "GET /knowledge/assets",
  "GET /knowledge/assets/:id",
  "GET /knowledge/assets/:id/lessons",
];
const juicio = (pantalla) => {
  const archivos = [SERVICIO, { ruta: "apps/web/src/components/K.tsx", esServicio: false, fuente: pantalla }];
  const llamadas = archivos.flatMap((a) => llamadasDe(a.fuente, a.ruta, a.esServicio).llamadas);
  return { llamadas, usadas: funcionesUsadas(archivos) };
};

test("rojo: una función de servicio que ninguna pantalla usa no alcanza su ruta", () => {
  const { llamadas, usadas } = juicio("import { listAssets } from '@/services/knowledge';\nlistAssets();");
  assert.deepEqual(huerfanas(RUTAS_DE_CONOCIMIENTO, llamadas, new Map(), usadas), [
    "GET /knowledge/assets/:id",
    "GET /knowledge/assets/:id/lessons",
  ]);
  assert.match(
    motivoDeHuerfana("GET /knowledge/assets/:id/lessons", llamadas),
    /sólo la llama listLessons\(\) en apps\/web\/src\/services\/knowledge\.ts/,
  );
  assert.equal(motivoDeHuerfana("POST /knowledge/assets", llamadas), "el front no la llama");
});

test("y se alcanza a través de otra función de servicio que sí se usa", () => {
  const { llamadas, usadas } = juicio("listAssets(); cargarFicha(id);");
  assert.ok(usadas.has("pedirFicha"), "pedirFicha la usa cargarFicha, que usa la pantalla");
  assert.deepEqual(huerfanas(RUTAS_DE_CONOCIMIENTO, llamadas, new Map(), usadas), [
    "GET /knowledge/assets/:id/lessons",
  ]);
});

test("un nombre parecido no cuenta como uso: se compara el identificador entero", () => {
  const { usadas } = juicio("listAssetsViejo(); mis.listLessonsX;");
  assert.equal(usadas.has("listAssets"), false);
  assert.equal(usadas.has("listLessons"), false);
});

// ───────────────────────────────────────────────── El juicio

const RUTAS = ["GET /needs", "GET /exports/needs.csv", "GET /health", "POST /test/session"];
const DECLARADAS = new Map([
  ["GET /health", "sonda"],
  ["POST /test/session", "arnés"],
]);
const front = (fuente) => llamadasDe(fuente, "components/X.tsx").llamadas;

test("el lado que pasa: lo alcanzado y lo declarado no cuentan", () => {
  const f = front("apiClient.get('/needs'); <a href=\"/api/v1/exports/needs.csv\">");
  assert.deepEqual(huerfanas(RUTAS, f, DECLARADAS), []);
});

test("rojo: una ruta que nadie llama y nadie declaró", () => {
  assert.deepEqual(huerfanas(RUTAS, front("apiClient.get('/needs')"), DECLARADAS), ["GET /exports/needs.csv"]);
});

test("lo DECLARADO no cuenta aunque el front no lo llame: ésa es la diferencia", () => {
  // Declarar es una decisión; olvidarse no lo es.
  const sueltas = huerfanas(RUTAS, [], DECLARADAS);
  assert.ok(!sueltas.includes("GET /health"));
  assert.ok(!sueltas.includes("POST /test/session"));
  assert.deepEqual(sueltas, ["GET /exports/needs.csv", "GET /needs"]);
});

test("las huérfanas salen ordenadas, para que el diff de un commit sea legible", () => {
  const sueltas = huerfanas(["GET /z", "GET /a", "GET /m"], [], new Map());
  assert.deepEqual(sueltas, ["GET /a", "GET /m", "GET /z"]);
});

// ───────────────────────────────────────────────── Declaraciones muertas

test("rojo: una declaración de una ruta que ya no existe", () => {
  /*
   * Una entrada que sobrevive a su ruta se lee como cobertura: alguien mirará la
   * lista y creerá que esa funcionalidad está decidida cuando ya no está ni en el
   * API. Es el mismo defecto que las entradas muertas del inventario de datos
   * personales.
   */
  const conFantasma = new Map([...DECLARADAS, ["GET /borrada-hace-meses", "motivo viejo"]]);
  assert.deepEqual(declaracionesMuertas(RUTAS, conFantasma), ["GET /borrada-hace-meses"]);
});

test("y sin fantasmas, no dice nada", () => {
  assert.deepEqual(declaracionesMuertas(RUTAS, DECLARADAS), []);
});

test("rojo: una declarada «sin pantalla» que una pantalla ya llama sobra", () => {
  // El día que una de las de #314 reciba pantalla, su declaración tiene que irse:
  // si se quedara, quitarle la pantalla después no pondría nada en rojo.
  const f = front("apiClient.get('/needs'); fetch('/api/v1/health');");
  assert.deepEqual(declaracionesDeSobra(RUTAS, f, DECLARADAS), ["GET /health"]);
  assert.deepEqual(declaracionesDeSobra(RUTAS, front("apiClient.get('/needs')"), DECLARADAS), []);
});

test("toda declaración tiene motivo, y las que esperan decisión nombran su issue", () => {
  const pendientes = [...SIN_PANTALLA].filter(([, motivo]) => motivo.includes(DECISION_PENDIENTE));
  for (const [ruta, motivo] of SIN_PANTALLA) assert.ok(motivo.trim().length > 0, `${ruta} sin motivo`);
  // 24 el 01-10-2026. Sólo baja. #421 sacó tiempos y firma; #422 (S-013) sacó
  // las dos GET de acceso: el cierre visible es POST y el estado es GET /session.
  assert.ok(pendientes.length <= 13, `hay ${pendientes.length} a la espera de ${DECISION_PENDIENTE}; el tope vigente es 13`);
});
