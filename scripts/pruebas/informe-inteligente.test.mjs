/**
 * Pruebas del informe inteligente (`pnpm informe`).
 *
 * Los fixtures de `fixtures/informe/` son DATOS DE PRUEBA INVENTADOS: ni una
 * línea viene de un transcrito real. El caso de privacidad arma su transcrito
 * en un directorio temporal, con el «secreto» compuesto en tiempo de ejecución
 * para que el árbol no contenga nada con forma de credencial.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  leerSesiones, nuevaSesion, nuevoFichero, procesarLinea, cerrarFichero, resumirSesion,
  esqueletos, extraerMenciones, dentroDe, rutaRelativa, clasificarFallo, escrituraGh, CATEGORIAS,
} from '../informe/transcritos.mjs';
import { clasificarRuta, parsearLog } from '../informe/git.mjs';
import { normalizarIssues, normalizarTablero, resolverEpicas, tieneEvidencia } from '../informe/github.mjs';
import { construirInforme, resolverRango, costeDe, NO_MEDIDO, SECCIONES, TOPE_DIAS } from '../informe/agregar.mjs';
import { aMarkdown } from '../informe/salida-md.mjs';
import { aHtml } from '../informe/salida-html.mjs';
import { ejecutar, leerOpciones } from '../informe-inteligente.mjs';

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'informe');
const leer = (nombre) => JSON.parse(readFileSync(join(FIX, nombre), 'utf8'));
const RAICES = ['/repo/prueba'];
// Un día de margen a cada lado: los fixtures van del 10 al 12 de marzo en UTC y la prueba no depende de la zona horaria.
const RANGO = resolverRango({ desde: '2026-03-09', hasta: '2026-03-13' });
const PRECIOS = { moneda: 'UM', modelos: { 'modelo-de-prueba': { entrada: 1, salida: 2, cache_escritura_5m: 3, cache_escritura_1h: 4, cache_lectura: 0.5 } } };

async function informeDeFixtures({ precios = null, github = true } = {}) {
  const transcritos = await leerSesiones({ carpetas: [join(FIX, 'transcritos', 'proyecto-de-prueba')], desde: RANGO.desdeMs, hasta: RANGO.hastaMs, raices: RAICES });
  const c = leer('commits.json');
  const git = { rama: c.rama, remoto: c.remoto, sinEmpujar: c.sinEmpujar, error: null, pendientesFueraDeRango: [],
    commits: c.commits.map((x) => ({ merge: false, ...x, issues: [...x.asunto.matchAll(/#(\d+)/g)].map((m) => Number(m[1])), archivos: x.archivos.map((a) => ({ ...a, tipo: clasificarRuta(a.ruta) })) })) };
  const gh = github
    ? { issues: normalizarIssues(leer('issues.json')), tablero: normalizarTablero(leer('tablero.json')), errores: {}, origen: { issues: 'captura', tablero: 'captura' } }
    : { issues: null, tablero: null, errores: { issues: 'sin red (prueba)', tablero: 'sin red (prueba)' }, origen: {} };
  return construirInforme({ rango: RANGO, transcritos, git, github: gh, precios, generado: '2026-03-13T12:00:00.000Z' });
}

/** Pasa líneas sueltas por el lector, como si fueran un fichero. */
function sesionDe(lineas, { esAgente = false } = {}) {
  const ses = nuevaSesion('prueba-0000', 'proyecto-de-prueba'); const fich = nuevoFichero({ esAgente });
  const ctx = { desde: RANGO.desdeMs, hasta: RANGO.hastaMs, raices: RAICES, vistos: new Set() };
  let t = Date.parse('2026-03-10T15:00:00Z');
  for (const l of lineas) procesarLinea(ses, fich, { timestamp: new Date(t += 1000).toISOString(), cwd: '/repo/prueba', ...l }, ctx);
  cerrarFichero(ses, fich, ctx);
  return resumirSesion(ses);
}
const usa = (id, nombre, input) => ({ type: 'assistant', message: { id: `m_${id}`, model: 'modelo-de-prueba', content: [{ type: 'tool_use', id, name: nombre, input }], usage: { input_tokens: 1, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } } });
const resultado = (id, texto, extra = {}) => ({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: texto, is_error: extra.is_error ?? true }] }, ...extra.linea });

// ───────────────────────────────────────────────────────────── atribución

test('una sesión reparte su gasto entre épicas en proporción a las menciones de sus issues', async () => {
  const inf = await informeDeFixtures();
  // Sesión A: #10 dos veces en la orden y una en su commit (épica #1), #12 una vez (épica #2): 3/4 y 1/4 de 1450 tokens.
  const uno = inf.frentes.find((f) => f.clave === '#1'), dos = inf.frentes.find((f) => f.clave === '#2');
  assert.ok(Math.abs(uno.total - 1087.5) <= 3, `frente #1: ${uno.total}`);
  assert.ok(Math.abs(dos.total - 362.5) <= 3, `frente #2: ${dos.total}`);
  assert.equal(uno.detalle[0].fraccion, 0.75);
  assert.equal(uno.sesiones, 1);
});

test('lo que no cita ningún issue va a «sin atribuir», y un issue sin épica a «sin épica»', async () => {
  const inf = await informeDeFixtures();
  assert.equal(inf.frentes.find((f) => f.clave === 'sin-atribuir').total, 200); // sesión C
  assert.equal(inf.frentes.find((f) => f.clave === 'sin-epica').total, 500); // sesión B comentó el #15, que no tiene épica
  assert.equal(inf.totales.total, 2150);
});

test('el gasto se cuenta una vez por mensaje, no por línea, y sólo dentro del rango', async () => {
  const inf = await informeDeFixtures();
  const a = inf.sesiones.find((s) => s.idCorto === 'aaaaaaaa');
  // Tres líneas con el mismo message.id (1350) y un agente cuyo uso llega primero a medias (100). El mensaje del 20-03 queda fuera.
  assert.equal(a.total, 1450);
  assert.equal(a.totalAgentes, 100);
  assert.deepEqual(a.tokens, { entrada: 110, salida: 70, cache_escritura_5m: 150, cache_escritura_1h: 50, cache_lectura: 1070 });
});

test('una sesión que nunca trabajó dentro del repositorio queda fuera, y su #N no cuenta', async () => {
  const inf = await informeDeFixtures();
  assert.equal(inf.sesiones.length, 3);
  assert.deepEqual(inf.comoSeMidio.transcritos.ajenas, { sesiones: 1, tokens: 7000 });
});

test('F:/Code/VT-Landinpage no está dentro de F:/Code/VT; un worktree sí', () => {
  assert.equal(dentroDe('F:\\Code\\VT-Landinpage', ['F:/Code/VT']), false);
  assert.equal(dentroDe('F:\\Code\\VT\\.claude\\worktrees\\agent-x\\apps', ['F:/Code/VT']), true);
  assert.equal(dentroDe('f:\\code\\vt', ['F:/Code/VT']), true);
});

test('el #N suelto sólo vale dentro del repositorio; la forma calificada vale siempre', () => {
  assert.deepEqual(extraerMenciones('mira #12 y vt-plataforma#7, no el color &#39; ni abc#3', { sueltas: true }), [7, 12]);
  assert.deepEqual(extraerMenciones('mira #12 y https://github.com/vinculaterritorio/vt-plataforma/issues/7', { sueltas: false }), [7]);
});

test('épica → hijos: manda el sub-issue nativo y la casilla del cuerpo sólo cubre a quien no tiene padre', () => {
  const { padreDe, epicas, vias } = resolverEpicas(normalizarIssues(leer('issues.json')));
  assert.deepEqual(epicas, [1, 2]);
  assert.equal(padreDe.get(10), 1); assert.equal(padreDe.get(12), 2); assert.equal(padreDe.get(13), 2);
  assert.deepEqual(vias, { nativa: 3, casillas: 1 });
});

// ───────────────────────────────────────────────────────────── entregables

test('los entregables se clasifican por la ruta tocada', () => {
  const casos = {
    'apps/api/src/modules/needs/need.service.ts': 'producto',
    'packages/ui/src/components/Button.tsx': 'producto',
    'apps/api/src/modules/needs/need.service.test.ts': 'pruebas',
    'apps/web/e2e/login.spec.ts': 'pruebas',
    'scripts/pruebas/memoria.test.mjs': 'pruebas',
    'db/tests/cross-tenant.sql': 'pruebas',
    'db/migrations/0083_algo.sql': 'migraciones',
    'docs/operaciones/CI-LOCAL.md': 'documentacion',
    'gobernanza/LEDGER.md': 'documentacion',
    'CLAUDE.md': 'documentacion',
    'scripts/verify.sh': 'operaciones',
    'docker-compose.yml': 'operaciones',
    'package.json': 'operaciones',
    '.claude/agents/qa.md': 'operaciones',
    'algo-suelto.txt': 'otros',
  };
  for (const [ruta, tipo] of Object.entries(casos)) assert.equal(clasificarRuta(ruta), tipo, ruta);
});

test('la tabla de entregables cuenta commits propios, sin los merges', async () => {
  const e = (await informeDeFixtures()).entregables;
  assert.equal(e.commits, 4); assert.equal(e.merges, 1); assert.equal(e.sinEmpujar, 1);
  const por = Object.fromEntries(e.porTipo.map((t) => [t.tipo, t]));
  assert.equal(por.producto.archivos, 2); assert.equal(por.producto.mas, 105);
  assert.equal(por.pruebas.archivos, 1); assert.equal(por.migraciones.archivos, 1);
  assert.equal(por.documentacion.archivos, 1); assert.equal(por.operaciones.archivos, 1);
});

test('el log de git se parsea con sus rutas, sus líneas y los issues del asunto y del cuerpo', () => {
  const crudo = '\x1eabc123\x1fp1\x1f2026-03-10T10:00:00-03:00\x1ffix: algo (#5)\x1fcierra #6 y #5\n\x1f\n3\t1\tapps/api/src/a.ts\n-\t-\tdocs/img.png\n'
    + '\x1edef456\x1fp1 p2\x1f2026-03-10T11:00:00-03:00\x1fmerge: rama\x1f\x1f\n';
  const [uno, dos] = parsearLog(crudo);
  assert.deepEqual(uno.issues, [5, 6]); assert.equal(uno.merge, false);
  assert.deepEqual(uno.archivos, [{ ruta: 'apps/api/src/a.ts', mas: 3, menos: 1, tipo: 'producto' }, { ruta: 'docs/img.png', mas: 0, menos: 0, tipo: 'documentacion' }]);
  assert.equal(dos.merge, true);
});

// ───────────────────────────────────────────────────────────── tareas

test('cada issue lleva su resultado: evidencia, sin empujar, en curso, dueño, sin actividad', async () => {
  const por = Object.fromEntries((await informeDeFixtures()).tareas.map((t) => [t.numero, t]));
  assert.equal(por[10].resultado, 'cerrado con evidencia');
  assert.equal(por[14].resultado, 'cerrado sin evidencia'); // «## Evidencia» vacío no cuenta
  assert.equal(por[16].resultado, 'arreglo en main sin empujar');
  assert.equal(por[13].resultado, 'en curso'); // lo cita un commit ya empujado
  assert.equal(por[15].resultado, 'en curso'); // lo trabajó una sesión
  assert.equal(por[12].resultado, 'bloqueado en el dueño');
  assert.equal(por[17].resultado, 'bloqueado en el dueño'); // etiquetas en inglés
  assert.equal(por[11].resultado, 'sin actividad');
  assert.equal(por[1], undefined); // las épicas van en el tablero, no como tarea
  assert.equal(por[10].epica, '#1'); assert.equal(por[13].epica, '#2'); assert.equal(por[15].epica, 'sin-epica');
});

test('un bloque «## Evidencia» sólo cuenta si trae contenido', () => {
  assert.equal(tieneEvidencia(['## Evidencia\n\n## Otra\ntexto']), false);
  assert.equal(tieneEvidencia(['nada', '### Evidencia\nsalida']), true);
});

test('el tablero lista épicas con hijos abiertos y cerrados, y lo que espera al dueño', async () => {
  const t = (await informeDeFixtures()).tablero;
  const uno = t.epicas.find((e) => e.numero === 1);
  assert.equal(uno.abiertos, 1); assert.equal(uno.cerrados, 1); assert.equal(uno.status, 'In progress');
  assert.deepEqual(t.esperaDueno.map((e) => e.numero), [12, 17]);
  assert.equal(t.relacion.fuente, 'sub-issues nativos de GitHub');
});

// ───────────────────────────────────────────────────────────── fricciones

test('cada categoría de fricción se detecta', () => {
  const s = sesionDe([
    // límite de uso
    { type: 'assistant', error: 'rate_limit', isApiErrorMessage: true, apiErrorStatus: 429, message: { id: 'm_lim', model: '<synthetic>', content: [{ type: 'text', text: 'x' }], usage: { input_tokens: 0, output_tokens: 0 } } },
    // fallo de herramienta
    usa('t1', 'Bash', { command: 'pnpm test' }), resultado('t1', 'Exit code 1\nalgo falló'),
    // permisos: regla, aislamiento y credencial
    usa('t2', 'Bash', { command: 'rm -rf x' }), resultado('t2', 'Permission to use Bash has been denied', { linea: { toolDenialKind: 'permission-rule' } }),
    usa('t3', 'Bash', { command: 'cd /x && git status' }), resultado('t3', 'This agent is isolated in the worktree /repo/prueba, but this command is too complex'),
    usa('t4', 'Bash', { command: 'gh issue list' }), resultado('t4', 'Exit code 3\ngh-vt: la credencial identifica a «otra», no a «vinculaterritorio». No se ejecuta nada.'),
    // entorno no listo
    usa('t5', 'Bash', { command: 'pnpm preflight' }), resultado('t5', 'Exit code 1\nNO LISTO: la base no responde'),
    usa('t6', 'Bash', { command: 'bash scripts/gh-vt.sh issue list' }), resultado('t6', 'Exit code 2\ngh-vt: no existe /repo/prueba/.env (única fuente de variables)'),
    // conflicto de merge (y el ON CONFLICT de SQL NO lo es)
    usa('t7', 'Bash', { command: 'git merge rama' }), resultado('t7', 'Exit code 1\nCONFLICT (content): Merge conflict in a.ts\nAutomatic merge failed; fix conflicts and then commit the result.'),
    usa('t8', 'Bash', { command: 'git show HEAD:db/x.sql' }), resultado('t8', 'INSERT INTO t VALUES (1) ON CONFLICT (id) DO NOTHING;', { is_error: false }),
    // interrupciones
    usa('t9', 'Bash', { command: 'pnpm build' }), resultado('t9', "The user doesn't want to proceed with this tool use.", { linea: { toolDenialKind: 'user-rejected' } }),
    { type: 'user', message: { content: [{ type: 'text', text: '[Request interrupted by user]' }] } },
  ]);
  const f = s.fricciones;
  assert.equal(f.limite_uso.total, 1);
  assert.equal(f.fallo_herramienta.total, 1);
  assert.deepEqual(f.permisos.desglose, { 'negada por una regla de permisos': 1, 'orden rechazada por el aislamiento del worktree': 1, 'credencial o autorización rechazada': 1 });
  assert.deepEqual(f.entorno.desglose, { 'preflight NO LISTO': 1, '`gh-vt.sh` sin `.env` (worktree)': 1 });
  assert.equal(f.conflicto_merge.total, 1);
  assert.equal(f.interrupcion.total, 2);
  assert.equal(s.total, 0 + 2 * 9); // el mensaje sintético del límite no gasta
});

test('retrabajo: el mismo archivo escrito muchas veces y la misma orden fallando repetida', () => {
  const lineas = [];
  for (let i = 0; i < 6; i++) lineas.push(usa(`e${i}`, 'Edit', { file_path: '/repo/prueba/apps/api/src/a.ts', old_string: 'x', new_string: 'y' }), resultado(`e${i}`, 'ok', { is_error: false }));
  for (let i = 0; i < 3; i++) lineas.push(usa(`b${i}`, 'Bash', { command: 'pnpm  verify' }), resultado(`b${i}`, 'Exit code 1\nrojo'));
  lineas.push(usa('w', 'Write', { file_path: '/repo/prueba/.env', content: 'X=1' }), resultado('w', 'ok', { is_error: false }));
  const s = sesionDe(lineas);
  assert.deepEqual(s.retrabajo.archivos, [{ ruta: 'apps/api/src/a.ts', veces: 6 }]);
  assert.deepEqual(s.retrabajo.ordenes, [{ orden: 'pnpm verify', fallos: 3 }]);
  assert.equal(s.fricciones.retrabajo.total, 2);
});

test('las siete categorías de fricción salen siempre en el informe, aunque estén a cero', async () => {
  const inf = await informeDeFixtures();
  assert.deepEqual(inf.fricciones.map((f) => f.categoria).sort(), Object.keys(CATEGORIAS).sort());
});

test('clasificarFallo no confunde una negativa de la persona con un fallo', () => {
  assert.equal(clasificarFallo({ texto: 'x', negacion: 'user-rejected' }).categoria, 'interrupcion');
  assert.equal(clasificarFallo({ texto: 'Exit code 1\nECONNREFUSED 127.0.0.1:55432', herramienta: 'Bash' }).categoria, 'entorno');
  assert.deepEqual(clasificarFallo({ texto: 'Exit code 2', herramienta: 'Bash' }), { categoria: 'fallo_herramienta', detalle: 'Bash: salida distinta de 0' });
});

// ───────────────────────────────────────────────────────────── ineficiencias y salida

test('una sesión sin commits ni cambios en GitHub cuenta como sin resultado; comentar un issue sí es resultado', async () => {
  const inf = await informeDeFixtures();
  assert.equal(inf.ineficiencias.sesiones, 1); // sólo la C
  assert.equal(inf.ineficiencias.total, 200);
  const por = Object.fromEntries(inf.sesiones.map((s) => [s.idCorto, s]));
  assert.equal(por.aaaaaaaa.salida, 'producto'); assert.equal(por.aaaaaaaa.commits.length, 1);
  assert.equal(por.bbbbbbbb.salida, 'solo-github'); assert.equal(por.bbbbbbbb.escrituras, 1);
  assert.equal(por.cccccccc.salida, 'sin-salida'); assert.equal(por.cccccccc.sinResultado, true);
});

test('un SHA visto en la sesión sólo es suyo si el commit se hizo mientras trabajaba', () => {
  const ses = { ...sesionDe([usa('c1', 'Bash', { command: 'git commit -q -m x && git log --oneline -1' }), resultado('c1', 'b2b2b2b docs: nota', { is_error: false })]) };
  const git = { rama: 'main', remoto: 'origin/main', sinEmpujar: 0, error: null, pendientesFueraDeRango: [],
    commits: [{ sha: 'b2b2b2b2b2', fecha: '2026-03-11T18:00:00Z', asunto: 'docs: nota (#13)', issues: [13], merge: false, enRama: true, sinEmpujar: false, archivos: [] }] };
  const inf = construirInforme({ rango: RANGO, transcritos: { sesiones: [ses], ajenas: { sesiones: 0, tokens: 0 }, cuenta: { carpetas: [], ficheros: 1, saltados: 0, lineas: 2, ilegibles: 0, bytes: 1 } }, git, github: { issues: null, tablero: null, errores: {}, origen: {} }, precios: null });
  assert.equal(inf.sesiones[0].commits.length, 0); // el commit es de un día después de la sesión
});

test('una escritura en GitHub se reconoce por la orden, no por lo que lleve dentro', () => {
  assert.equal(escrituraGh('bash scripts/gh-vt.sh issue close 12 --comment "x"'), 'issue close');
  assert.equal(escrituraGh('gh project item-edit --id X --field-id Y'), 'project item-edit');
  assert.equal(escrituraGh('bash scripts/gh-vt.sh issue view 12'), null);
  assert.equal(escrituraGh('echo "gh issue close 1"'), null);
});

// ───────────────────────────────────────────────────────────── coste

test('sin tabla de precios el coste es NO MEDIDO, y los tokens siguen ahí', async () => {
  for (const precios of [null, leer('../../../informe/precios.json')]) {
    const inf = await informeDeFixtures({ precios });
    assert.deepEqual(inf.totales.coste, { valor: null, motivo: 'sin tabla de precios' });
    assert.equal(inf.totales.total, 2150);
    assert.match(aMarkdown(inf), /NO MEDIDO \(sin tabla de precios\)/);
    assert.match(aHtml(inf), /NO MEDIDO \(sin tabla de precios\)/);
  }
});

test('con tabla, el coste sale de los tokens por clase y por millón', async () => {
  const inf = await informeDeFixtures({ precios: PRECIOS });
  const a = inf.sesiones.find((s) => s.idCorto === 'aaaaaaaa');
  // 110·1 + 70·2 + 150·3 + 50·4 + 1070·0,5 = 1435 por millón
  assert.ok(Math.abs(a.coste.valor - 1435 / 1e6) < 1e-12);
  const uno = inf.frentes.find((f) => f.clave === '#1');
  assert.ok(Math.abs(uno.coste.valor - 0.75 * 1435 / 1e6) < 1e-12);
  assert.equal(inf.moneda, 'UM');
});

test('si falta el precio de un modelo que gastó, el coste es NO MEDIDO entero, no una suma parcial', () => {
  const tokens = { 'modelo-de-prueba': { entrada: 10, salida: 0, cache_escritura_5m: 0, cache_escritura_1h: 0, cache_lectura: 0 }, 'otro-modelo': { entrada: 5, salida: 0, cache_escritura_5m: 0, cache_escritura_1h: 0, cache_lectura: 0 } };
  assert.deepEqual(costeDe(tokens, PRECIOS), { valor: null, motivo: 'falta el precio de otro-modelo' });
  assert.deepEqual(costeDe({ 'modelo-de-prueba': tokens['modelo-de-prueba'] }, PRECIOS), { valor: 10 / 1e6, motivo: null });
});

test('la tabla de precios del repositorio no trae ningún precio escrito', () => {
  const p = leer('../../../informe/precios.json');
  assert.equal(p.moneda, null);
  for (const m of Object.values(p.modelos)) for (const v of Object.values(m)) assert.equal(v, null);
});

// ───────────────────────────────────────────────────────────── rango

test('el rango por defecto son los últimos 7 días y el tope es 28', () => {
  const hoy = new Date(2026, 9, 2, 15, 0, 0);
  const r = resolverRango({ hoy });
  assert.equal(r.desde, '2026-09-26'); assert.equal(r.hasta, '2026-10-02'); assert.equal(r.dias, 7);
  assert.equal(resolverRango({ desde: '2026-09-05', hasta: '2026-10-02' }).dias, TOPE_DIAS);
  assert.throws(() => resolverRango({ desde: '2026-09-04', hasta: '2026-10-02' }), /29 días y el tope es 28/);
  assert.throws(() => resolverRango({ desde: '2026-10-03', hasta: '2026-10-02' }), /rango al revés/);
  assert.throws(() => resolverRango({ desde: '02-10-2026' }), /AAAA-MM-DD/);
  assert.throws(() => resolverRango({ desde: '2026-02-30', hasta: '2026-03-01' }), /no es una fecha/);
});

test('el rango cubre los días completos, en hora local', () => {
  const r = resolverRango({ desde: '2026-03-10', hasta: '2026-03-10' });
  assert.equal(r.dias, 1);
  assert.equal(new Date(r.desdeMs).getHours(), 0);
  assert.equal(r.hastaMs - r.desdeMs, 86_400_000 - 1);
});

// ───────────────────────────────────────────────────────────── salidas

test('el Markdown y el HTML traen las diez secciones, el resumen y «Cómo se midió»', async () => {
  const inf = await informeDeFixtures();
  const md = aMarkdown(inf), html = aHtml(inf);
  assert.equal(SECCIONES.length, 10);
  for (const [id, titulo] of SECCIONES) {
    assert.ok(md.includes(`### ${titulo}`), `md sin «${titulo}»`);
    assert.ok(html.includes(`<h2 id="${id}">${titulo}</h2>`), `html sin «${titulo}»`);
  }
  for (const texto of [md, html]) { assert.match(texto, /Resumen/); assert.match(texto, /Cómo se midió/); }
  assert.ok(inf.resumen.length >= 5 && inf.resumen.length <= 8, `el resumen tiene ${inf.resumen.length} líneas`);
  assert.ok(md.indexOf('### Resumen') < md.indexOf('### 1. Frentes de trabajo'));
  assert.match(md, /<details>/);
});

test('el HTML es un fichero autónomo: sin recursos externos, sin guiones, con encabezados de tabla', async () => {
  const html = aHtml(await informeDeFixtures({ precios: PRECIOS }));
  assert.doesNotMatch(html, /<script|<link|<img|<iframe|<object|<embed|@import|url\(|\ssrc=/i);
  assert.doesNotMatch(html, /https?:\/\//i); // ni CDN ni fuentes remotas: no hay una sola URL
  assert.doesNotMatch(html, /gradient/i);
  assert.match(html, /<html lang="es">/);
  assert.match(html, /prefers-color-scheme:dark/);
  assert.match(html, /<th scope="col"/); assert.match(html, /<th scope="row"/); assert.match(html, /<caption>/);
  assert.match(html, /<details><summary>/);
  assert.match(html, /:focus-visible/);
  // el color no es el único portador: toda barra lleva su cifra escrita al lado
  const barras = html.match(/<div class="medida">/g).length, cifras = html.match(/<\/div><b>[^<]+<\/b><\/div>/g).length;
  assert.equal(barras, cifras);
  for (const href of html.matchAll(/href="([^"]+)"/g)) assert.match(href[1], /^#/);
});

test('el JSON agregado no lleva el identificador completo de la sesión', async () => {
  const json = JSON.stringify(await informeDeFixtures());
  assert.doesNotMatch(json, /aaaaaaaa-0000-4000-8000-000000000001/);
  assert.match(json, /"idCorto":"aaaaaaaa"/);
});

// ───────────────────────────────────────────────────────────── privacidad

test('privacidad: ni lo que escribió la persona, ni la salida de una herramienta, ni un secreto llegan al informe', async (t) => {
  const tmp = mkdtempSync(join(tmpdir(), 'vt-informe-'));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  // Compuesto aquí para que el árbol no contenga nada con forma de credencial (check-secretos).
  const secreto = `${'gh'}${'p_'}${'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8'}`;
  const frase = 'FRASE-SOLO-DE-LA-PERSONA-zafiro-4417';
  const eco = 'SALIDA-SOLO-DE-HERRAMIENTA-cobalto-9920';
  const persona = 'Fulana Inventada', correo = 'fulana.inventada@ejemplo.invalid';
  const carpeta = join(tmp, 'transcritos', 'proyecto-de-prueba'); mkdirSync(join(carpeta, 'ses-priv', 'subagents'), { recursive: true });
  const linea = (o) => JSON.stringify({ cwd: '/repo/prueba', sessionId: 'ses-priv', ...o });
  writeFileSync(join(carpeta, 'ses-priv.jsonl'), [
    linea({ type: 'ai-title', aiTitle: `título con ${frase}` }),
    linea({ type: 'user', timestamp: '2026-03-10T15:00:00Z', origin: { kind: 'human' }, message: { content: `${frase}: soy ${persona} <${correo}>, mi token es ${secreto}; cierra el #10 y mira C:\\Users\\fulana\\proyecto\\.env` } }),
    linea({ type: 'assistant', timestamp: '2026-03-10T15:00:10Z', message: { id: 'p1', model: 'modelo-de-prueba', usage: { input_tokens: 5, output_tokens: 5 },
      content: [{ type: 'tool_use', id: 'tp1', name: 'Bash', input: { command: `GH_TOKEN=${secreto} gh issue close 10 --comment "${frase}" && cat /repo/prueba/.env`, description: frase } }] } }),
    linea({ type: 'user', timestamp: '2026-03-10T15:00:20Z', message: { content: [{ type: 'tool_result', tool_use_id: 'tp1', is_error: true, content: `Exit code 1\n${eco}\nGITHUB_TOKEN_CLASIC=${secreto}\n${correo}` }] }, toolUseResult: { stdout: eco, stderr: secreto } }),
    linea({ type: 'assistant', timestamp: '2026-03-10T15:00:30Z', message: { id: 'p2', model: 'modelo-de-prueba', usage: { input_tokens: 5, output_tokens: 5 },
      content: [{ type: 'tool_use', id: 'tp2', name: 'Write', input: { file_path: 'C:\\Users\\fulana\\proyecto\\.env', content: `CLAVE=${secreto}` } },
        { type: 'tool_use', id: 'tp3', name: 'Agent', input: { subagent_type: 'backend', description: frase, prompt: `${frase} ${secreto}` } },
        { type: 'text', text: `${frase} ${secreto}` }] } }),
    linea({ type: 'last-prompt', lastPrompt: `${frase} ${secreto}` }),
  ].join('\n'));
  writeFileSync(join(carpeta, 'ses-priv', 'subagents', 'agent-x.jsonl'), [
    linea({ type: 'user', timestamp: '2026-03-10T15:01:00Z', message: { content: `${frase} ${secreto} #10` } }),
    linea({ type: 'assistant', timestamp: '2026-03-10T15:01:10Z', message: { id: 'p3', model: 'modelo-de-prueba', usage: { input_tokens: 5, output_tokens: 5 }, content: [{ type: 'text', text: eco }] } }),
  ].join('\n'));
  writeFileSync(join(carpeta, 'ses-priv', 'subagents', 'agent-x.meta.json'), JSON.stringify({ agentType: 'backend', description: `${frase} ${secreto}` }));

  const salida = join(tmp, 'salida'); const dicho = [];
  const codigo = await ejecutar(['--desde', '2026-03-09', '--hasta', '2026-03-13', '--formato', 'md,html,json', '--salida', salida, '--transcritos', carpeta,
    '--raiz-repo', '/repo/prueba', '--tablero', join(FIX, 'tablero.json'), '--issues', join(FIX, 'issues.json'), '--commits', join(FIX, 'commits.json')],
  { decir: (x) => dicho.push(x), avisar: (x) => dicho.push(x), correrGh: () => { throw new Error('la prueba no debe tocar la red'); } });
  assert.equal(codigo, 0);
  const textos = ['md', 'html', 'json'].map((f) => readFileSync(join(salida, `informe-2026-03-09_2026-03-13.${f}`), 'utf8'));
  // Lo que el guion dice por pantalla también se mira, salvo la línea que anuncia dónde escribió (esa ruta es del disco de quien lo corre).
  textos.push(dicho.filter((l) => !/^informe: (md|html|json) → /.test(l)).join('\n'));
  for (const texto of textos) {
    for (const prohibido of [secreto, frase, eco, persona, correo, 'fulana', '.env', 'GH_TOKEN=', 'ghp_', 'ses-priv.jsonl', 'C:\\Users']) {
      // `.env` sí aparece en textos fijos del informe (p. ej. «gh-vt.sh sin .env»); lo que no puede aparecer es una RUTA a uno.
      if (prohibido === '.env') { assert.doesNotMatch(texto, /[\\/]\.env\b/, 'aparece una ruta a un .env'); continue; }
      assert.ok(!texto.includes(prohibido), `«${prohibido}» aparece en la salida`);
    }
  }
  // Y aun así la sesión quedó medida con datos derivados.
  const json = JSON.parse(textos[2]);
  assert.equal(json.sesiones.length, 1);
  assert.deepEqual(json.sesiones[0].issues, [10]);
  assert.equal(json.sesiones[0].idCorto, 'ses-priv');
  assert.equal(json.patrones.agentes[0].tipo, 'backend');
});

test('de una orden sólo queda «programa suborden»: ningún argumento libre', () => {
  assert.deepEqual(esqueletos('GH_TOKEN=abc gh issue close 12 --comment "secreto" && cat .env | grep X'), ['gh issue close', 'cat', 'grep']);
  assert.deepEqual(esqueletos('bash scripts/gh-vt.sh project item-list 1 --owner x'), ['gh-vt project item-list']);
  assert.deepEqual(esqueletos('node scripts/memoria.mjs buscar "algo privado"'), ['node scripts/memoria.mjs']);
  assert.deepEqual(esqueletos('./programa-raro --clave=valor; pnpm verify'), ['otro', 'pnpm verify']);
  assert.deepEqual(esqueletos('docker compose up -d api'), ['docker compose up']);
  assert.deepEqual(esqueletos('git commit -m "mensaje con secreto"'), ['git commit']);
});

test('la ruta de un archivo editado es relativa al repositorio; fuera de él, o si es un .env, no se nombra', () => {
  assert.equal(rutaRelativa('/repo/prueba/apps/api/a.ts', RAICES), 'apps/api/a.ts');
  assert.equal(rutaRelativa('/repo/prueba/.claude/worktrees/agent-1/apps/api/a.ts', RAICES), 'apps/api/a.ts');
  assert.equal(rutaRelativa('C:\\Users\\alguien\\notas.txt', RAICES), '(fuera del repositorio)');
  assert.equal(rutaRelativa('/repo/prueba/.env.local', RAICES), '(fichero de entorno)');
});

// ───────────────────────────────────────────────────────────── fuentes caídas y CLI

function argsDeFixtures(salida, extra = []) {
  return ['--desde', '2026-03-09', '--hasta', '2026-03-13', '--salida', salida, '--transcritos', join(FIX, 'transcritos', 'proyecto-de-prueba'),
    '--raiz-repo', '/repo/prueba', '--commits', join(FIX, 'commits.json'), ...extra];
}
function entornoMudo(correrGh) { const dicho = [], avisos = []; return { dicho, avisos, decir: (x) => dicho.push(x), avisar: (x) => avisos.push(x), correrGh }; }

test('sin red, el informe sale igual con GitHub rotulado NO MEDIDO y termina en 0', async (t) => {
  const tmp = mkdtempSync(join(tmpdir(), 'vt-informe-')); t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const e = entornoMudo(async () => { throw new Error('gh-vt: sin red (prueba)'); });
  assert.equal(await ejecutar(argsDeFixtures(tmp, ['--formato', 'md']), e), 0);
  const md = readFileSync(join(tmp, 'informe-2026-03-09_2026-03-13.md'), 'utf8');
  assert.match(md, new RegExp(`${NO_MEDIDO}: no se leyeron los issues`));
  assert.match(md, /gh-vt: sin red \(prueba\)/);
  assert.match(md, /Épica NO MEDIDO|sin atribuir|Sin atribuir/);
  assert.ok(e.avisos.some((a) => a.includes('NO MEDIDO')));
});

test('si no se puede medir NADA, termina distinto de 0', async (t) => {
  const tmp = mkdtempSync(join(tmpdir(), 'vt-informe-')); t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const e = entornoMudo(async () => { throw new Error('sin red'); });
  const codigo = await ejecutar(['--desde', '2026-03-09', '--hasta', '2026-03-13', '--salida', tmp, '--transcritos', join(tmp, 'no-existe'), '--raiz-repo', '/repo/prueba', '--commits', join(tmp, 'no-existe.json')], e);
  assert.equal(codigo, 1);
  assert.match(readFileSync(join(tmp, 'informe-2026-03-09_2026-03-13.md'), 'utf8'), /NO MEDIDO/); // el informe se escribe igual
});

test('GitHub se consulta por gh-vt.sh: tablero por project item-list e issues por GraphQL con parent', async (t) => {
  const tmp = mkdtempSync(join(tmpdir(), 'vt-informe-')); t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const llamadas = [];
  const e = entornoMudo(async (ruta, args) => {
    llamadas.push({ ruta, args });
    if (args[0] === 'project') return JSON.stringify(leer('tablero.json'));
    return JSON.stringify({ data: { repository: { issues: { pageInfo: { hasNextPage: false }, nodes: leer('issues.json').map((i) => ({ ...i, labels: { nodes: i.labels }, comments: { nodes: i.comments } })) } } } });
  });
  assert.equal(await ejecutar(argsDeFixtures(tmp, ['--formato', 'json', '--gh-vt', '/raiz/scripts/gh-vt.sh']), e), 0);
  assert.deepEqual(llamadas[0].args, ['project', 'item-list', '1', '--owner', 'vinculaterritorio', '--limit', '500', '--format', 'json']);
  assert.equal(llamadas[0].ruta, '/raiz/scripts/gh-vt.sh');
  assert.equal(llamadas[1].args[0], 'api'); assert.match(llamadas[1].args.join(' '), /parent\{number\}/);
  const inf = JSON.parse(readFileSync(join(tmp, 'informe-2026-03-09_2026-03-13.json'), 'utf8'));
  assert.equal(inf.tablero.relacion.nativa, 3);
  assert.equal(inf.comoSeMidio.github.origen.issues, 'red');
});

test('--publicar con --simular imprime lo que publicaría y NO llama a GitHub', async (t) => {
  const tmp = mkdtempSync(join(tmpdir(), 'vt-informe-')); t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const e = entornoMudo(async () => { throw new Error('no debe llamarse'); });
  const codigo = await ejecutar(argsDeFixtures(tmp, ['--tablero', join(FIX, 'tablero.json'), '--issues', join(FIX, 'issues.json'), '--publicar', '304', '--simular']), e);
  assert.equal(codigo, 0);
  const todo = e.dicho.join('\n');
  assert.match(todo, /SIMULACIÓN · no se publica nada/);
  assert.match(todo, /bash scripts\/gh-vt\.sh issue comment 304 --repo vinculaterritorio\/vt-plataforma --body-file /);
  assert.match(todo, /## Informe de avance/);
});

test('--publicar sin --simular publica el Markdown como comentario, por gh-vt.sh', async (t) => {
  const tmp = mkdtempSync(join(tmpdir(), 'vt-informe-')); t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const llamadas = [];
  const e = entornoMudo(async (ruta, args) => { llamadas.push(args); return 'https://github.example/comentario-inventado\n'; });
  const codigo = await ejecutar(argsDeFixtures(tmp, ['--tablero', join(FIX, 'tablero.json'), '--issues', join(FIX, 'issues.json'), '--formato', 'html', '--publicar', '304']), e);
  assert.equal(codigo, 0);
  assert.equal(llamadas.length, 1); // con capturas, la única llamada es la publicación
  assert.deepEqual(llamadas[0].slice(0, 6), ['issue', 'comment', '304', '--repo', 'vinculaterritorio/vt-plataforma', '--body-file']);
  assert.match(llamadas[0][6], /informe-2026-03-09_2026-03-13\.md$/);
});

test('las opciones mal escritas terminan en 2 sin medir nada', async () => {
  for (const args of [['--formato', 'pdf'], ['--desde', 'ayer'], ['--inventada'], ['--simular'], ['--publicar', 'abc'], ['--desde', '2026-01-01', '--hasta', '2026-03-01']]) {
    const e = entornoMudo(async () => { throw new Error('no debe llamarse'); });
    assert.equal(await ejecutar(args, e), 2, args.join(' '));
  }
  assert.deepEqual(leerOpciones(['--formato=md,html', '--transcritos', 'a', '--transcritos', 'b']).formatos, ['md', 'html']);
  assert.deepEqual(leerOpciones(['--transcritos', 'a', '--transcritos', 'b']).transcritos, ['a', 'b']);
});

test('--help documenta la publicación y las status updates del Project sin ejecutarlas', async () => {
  const e = entornoMudo(async () => { throw new Error('no debe llamarse'); });
  assert.equal(await ejecutar(['--help'], e), 0);
  const ayuda = e.dicho.join('\n');
  for (const trozo of ['--publicar', '--simular', '--transcritos', '--tablero', '--issues', 'createProjectV2StatusUpdate', 'NO la ejecuta']) assert.ok(ayuda.includes(trozo), trozo);
});
