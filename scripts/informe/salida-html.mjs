/**
 * El informe como un único fichero HTML autónomo: sin CDN, sin fuentes
 * remotas, sin imágenes, sin guiones. Es una herramienta interna, no una
 * pantalla del producto, pero respeta lo que el repositorio no negocia:
 * contraste AA en claro y en oscuro (`prefers-color-scheme`), el color nunca
 * es el único portador de significado (toda barra lleva su cifra y todo estado
 * su texto), tablas con encabezados, y navegable por teclado (enlaces de
 * sección y `<details>` nativos). Sin gradientes ni emojis.
 */
import { NO_MEDIDO, SECCIONES } from './agregar.mjs';
import { num, compacto, duracion, fechaLocal, pct, textoCoste, cacheEscritura, corto, SALIDAS, textoContraste } from './salida-md.mjs';

const e = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** Negritas y código del resumen (que llega en Markdown), ya escapado. */
const enLinea = (v) => e(v).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>');

const CSS = `
:root{color-scheme:light dark;--fondo:#ffffff;--texto:#1b1f24;--tenue:#48525d;--borde:#6b7682;--suave:#eef1f4;--barra:#1d4f91;--carril:#dfe5eb;--foco:#0b57d0}
@media (prefers-color-scheme:dark){:root{--fondo:#12161b;--texto:#e8ecf0;--tenue:#b6bfc9;--borde:#8e99a5;--suave:#1d242c;--barra:#8ab8f0;--carril:#2b343e;--foco:#9cc4ff}}
*{box-sizing:border-box}
body{margin:0;background:var(--fondo);color:var(--texto);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}
main,header,nav,footer{max-width:76rem;margin:0 auto;padding:0 1.25rem}
header{padding-top:1.5rem}
h1{font-size:1.6rem;margin:0 0 .25rem}
h2{font-size:1.25rem;margin:2.5rem 0 .75rem;padding-top:.75rem;border-top:2px solid var(--borde)}
h3{font-size:1rem;margin:1.25rem 0 .5rem}
p,li{max-width:70rem}
.nota,caption{color:var(--tenue);font-size:.9rem}
caption{text-align:left;padding:.25rem 0 .5rem;caption-side:top}
a{color:var(--foco)}
a:focus-visible,summary:focus-visible{outline:3px solid var(--foco);outline-offset:2px}
.saltar{position:absolute;left:-999rem}
.saltar:focus{position:static}
nav ul{display:flex;flex-wrap:wrap;gap:.25rem 1rem;list-style:none;padding:0;margin:.75rem 0}
table{border-collapse:collapse;width:100%;margin:.5rem 0 1rem;font-size:.92rem}
th,td{border:1px solid var(--borde);padding:.35rem .5rem;text-align:left;vertical-align:top;overflow-wrap:anywhere}
thead th{background:var(--suave)}
td.n,th.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.medida{display:flex;align-items:center;gap:.5rem;min-width:9rem}
.carril{flex:1;height:.8rem;background:var(--carril);border:1px solid var(--borde)}
.carril span{display:block;height:100%;background:var(--barra)}
.medida b{font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}
details{border:1px solid var(--borde);margin:.5rem 0;padding:.25rem .75rem}
summary{cursor:pointer;font-weight:600;padding:.35rem 0}
.resumen{border:2px solid var(--borde);padding:.5rem 1.25rem;background:var(--suave)}
.estado{border:1px solid var(--borde);padding:0 .35rem;white-space:nowrap}
.sinmedir{font-weight:600;border-bottom:2px dotted var(--borde)}
code{font-family:ui-monospace,Consolas,monospace;font-size:.9em}
footer{padding-bottom:3rem}
`;

const sinMedir = (motivo) => `<p><span class="sinmedir">${NO_MEDIDO}</span>: ${e(motivo)}.</p>`;
function tabla(titulo, cabeceras, filas) {
  if (!filas.length) return `<p class="nota">${e(titulo)}: sin filas.</p>`;
  const th = cabeceras.map((c) => `<th scope="col"${c.n ? ' class="n"' : ''}>${e(c.t ?? c)}</th>`).join('');
  const tr = filas.map((f) => `<tr>${f.map((v, i) => {
    const c = cabeceras[i]; const html = v && typeof v === 'object' && 'html' in v ? v.html : e(v);
    return i === 0 ? `<th scope="row">${html}</th>` : `<td${c.n ? ' class="n"' : ''}>${html}</td>`;
  }).join('')}</tr>`).join('\n');
  return `<table><caption>${e(titulo)}</caption><thead><tr>${th}</tr></thead><tbody>\n${tr}\n</tbody></table>`;
}
/** Barra horizontal: la cifra va siempre escrita al lado; la barra sólo la acompaña. */
const barra = (valor, maximo, texto) => ({ html: `<div class="medida"><div class="carril" aria-hidden="true"><span style="width:${maximo > 0 ? Math.max(0, Math.min(100, (valor / maximo) * 100)).toFixed(1) : 0}%"></span></div><b>${e(texto)}</b></div>` });
const N = (t) => ({ t, n: true });
const coste = (c, m) => (c?.valor === null || !c ? { html: `<span class="sinmedir">${e(textoCoste(c, m))}</span>` } : textoCoste(c, m));
const desplegable = (titulo, cuerpo) => `<details><summary>${e(titulo)}</summary>\n${cuerpo}\n</details>`;

export function aHtml(inf) {
  const m = inf.moneda; const p = []; const T = Object.fromEntries(SECCIONES);
  const sec = (id) => `<h2 id="${id}">${e(T[id])}</h2>`;
  const sinSesiones = !inf.medido.transcritos ? sinMedir('no se leyeron transcritos') : null;

  // 1 — frentes: sesiones y gasto, lado a lado
  p.push(sec('frentes'));
  if (sinSesiones) p.push(sinSesiones);
  else {
    const maxS = Math.max(...inf.frentes.map((f) => f.sesionesEquivalentes), 0), maxT = Math.max(...inf.frentes.map((f) => f.total), 0);
    p.push(tabla('Sesiones y gasto por frente. Un frente es una épica del Project.', ['Frente (épica)', 'Sesiones', 'Gasto en tokens', N('% del gasto'), N('Entrada'), N('Salida'), N('Caché escrita'), N('Caché leída'), 'Coste'],
      inf.frentes.map((f) => [f.titulo, barra(f.sesionesEquivalentes, maxS, `${f.sesiones} (${f.sesionesEquivalentes.toLocaleString('es-CL', { maximumFractionDigits: 1 })} equiv.)`), barra(f.total, maxT, compacto(f.total)), pct(f.proporcion), compacto(f.tokens.entrada), compacto(f.tokens.salida), compacto(cacheEscritura(f.tokens)), compacto(f.tokens.cache_lectura), coste(f.coste, m)])));
    p.push('<p class="nota">Una sesión con varios frentes cuenta en cada uno y reparte su gasto en proporción a las menciones de sus issues; «equiv.» es la suma de esas fracciones. «Sin atribuir» reúne las sesiones que no citan ningún issue: no se reparten a ojo.</p>');
    for (const f of inf.frentes) {
      p.push(desplegable(`${corto(f.titulo, 90)}: ${f.detalle.length} sesiones, de mayor a menor gasto`, tabla(`Sesiones del frente ${f.clave}`, ['Sesión', 'Inicio', N('Parte de la sesión'), 'Tokens atribuidos', 'Coste', N('Commits')],
        f.detalle.map((d) => [{ html: `<code>${e(d.idCorto)}</code>` }, fechaLocal(d.inicio), pct(d.fraccion), barra(d.total, f.detalle[0]?.total ?? 0, compacto(d.total)), coste({ valor: d.coste, motivo: f.coste.motivo ?? 'sin tabla de precios' }, m), d.commits]))));
    }
  }

  // 2 — entregables
  p.push(sec('entregables'));
  if (!inf.entregables.medido) p.push(sinMedir('no se leyó git'));
  else {
    const en = inf.entregables; const maxA = Math.max(...en.porTipo.map((t) => t.archivos), 0);
    p.push(tabla(`Entregables por tipo, medidos por las rutas que tocan los commits de ${en.rama}.`, ['Tipo', N('Commits que lo tocan'), 'Archivos distintos', N('Líneas añadidas'), N('Líneas quitadas')],
      en.porTipo.map((t) => [t.titulo, t.commits, barra(t.archivos, maxA, num(t.archivos)), num(t.mas), num(t.menos)])));
    p.push(`<p class="nota">${en.commits} commits propios y ${en.merges} merges en <code>${e(en.rama)}</code> dentro del rango${en.fueraDeLaRama ? `; otros ${en.fueraDeLaRama} commits del rango están en ramas sin integrar` : ''}. Sin empujar a <code>${e(en.remoto)}</code>: ${en.sinEmpujar === null ? NO_MEDIDO : en.sinEmpujar}. Un commit que toca dos tipos cuenta en los dos.</p>`);
  }

  // 3 — coste por tipo de salida
  p.push(sec('coste-por-salida'));
  if (sinSesiones) p.push(sinSesiones);
  else {
    const maxM = Math.max(...inf.costePorSalida.map((c) => c.mediaPorSesion), 0);
    p.push(tabla('Gasto por sesión según lo que la sesión dejó. El tipo es el que más líneas suma entre sus commits.', ['Lo que dejó la sesión', N('Sesiones'), N('Commits'), N('Tokens'), 'Tokens por sesión', 'Coste', 'Coste por sesión'],
      inf.costePorSalida.map((c) => [c.titulo, c.sesiones, c.commits, compacto(c.total), barra(c.mediaPorSesion, maxM, compacto(c.mediaPorSesion)), coste(c.coste, m), coste(c.costePorSesion, m)])));
  }

  // 4 — tareas
  p.push(sec('tareas'));
  if (!inf.medido.issues) p.push(sinMedir('no se leyeron los issues'));
  else {
    const maxR = Math.max(...inf.tareasPorResultado.map((r) => r.n), 0);
    p.push(tabla('Issues por resultado.', ['Resultado', 'Issues'], inf.tareasPorResultado.map((r) => [r.resultado, barra(r.n, maxR, String(r.n))])));
    const cab = ['Issue', 'Título', 'Épica', 'Resultado', N('Sesiones'), N('Tokens'), N('Commits'), N('Sin empujar')];
    const fila = (t) => [`#${t.numero}`, t.titulo, t.epica.startsWith('#') ? t.epica : 'sin épica', { html: `<span class="estado">${e(t.resultado)}</span>` }, t.sesiones, compacto(t.tokens), t.commits, t.sinEmpujar];
    const vivas = inf.tareas.filter((t) => t.resultado !== 'sin actividad' && t.resultado !== 'cerrado antes del rango');
    p.push(tabla('Tareas con movimiento o a la espera, y qué produjo cada una.', cab, vivas.map(fila)));
    const resto = inf.tareas.filter((t) => t.resultado === 'sin actividad' || t.resultado === 'cerrado antes del rango');
    if (resto.length) p.push(desplegable(`${resto.length} issues sin actividad en el rango o cerradas antes y citadas`, tabla('Issues sin actividad o cerradas antes del rango.', cab, resto.map(fila))));
  }

  // 5 — fricciones
  p.push(sec('fricciones'));
  if (sinSesiones) p.push(sinSesiones);
  else {
    const maxF = Math.max(...inf.fricciones.map((f) => f.total), 0);
    p.push(tabla('Fricciones por categoría.', ['Categoría', 'Veces', N('Sesiones afectadas'), 'Lo más frecuente'],
      inf.fricciones.map((f) => [f.titulo, barra(f.total, maxF, String(f.total)), f.sesiones, f.desglose[0] ? `${f.desglose[0].detalle} (${f.desglose[0].n})` : 'ninguna'])));
    for (const f of inf.fricciones.filter((x) => x.total)) {
      p.push(desplegable(`${f.titulo}: desglose`, tabla(`Desglose de «${f.titulo}».`, ['Detalle', 'Veces'], f.desglose.map((d) => [d.detalle, barra(d.n, f.desglose[0].n, String(d.n))]))
        + (f.categoria === 'retrabajo' ? tabla('Archivos más reescritos en una misma sesión.', ['Archivo', N('Escrituras'), 'Sesión'], inf.retrabajo.archivos.map((r) => [{ html: `<code>${e(r.ruta)}</code>` }, r.veces, r.sesion]))
          + tabla('Órdenes que fallaron repetidas.', ['Orden (esqueleto)', N('Fallos de la misma orden'), 'Sesión'], inf.retrabajo.ordenes.map((r) => [{ html: `<code>${e(r.orden)}</code>` }, r.fallos, r.sesion])) : '')));
    }
  }

  // 6 — ineficiencias
  p.push(sec('ineficiencias'));
  if (sinSesiones) p.push(sinSesiones);
  else {
    const i = inf.ineficiencias;
    p.push(tabla('Sesiones que no dejaron ni un commit en este repositorio ni un cambio en GitHub. Sólo recuento y coste agregado.', ['Medida', 'Valor'], [
      ['Sesiones sin resultado', barra(i.sesiones, i.deSesiones, `${i.sesiones} de ${i.deSesiones}`)],
      ['Tokens', barra(i.total, inf.totales.total, `${compacto(i.total)} (${pct(i.proporcion)} del gasto)`)],
      ['Coste', coste(i.coste, m)],
    ]));
    p.push('<p class="nota">Una sesión de lectura o de planificación entra aquí aunque haya servido: se cuenta lo que quedó escrito, no lo que se aprendió.</p>');
  }

  // 7 — patrones
  p.push(sec('patrones'));
  if (sinSesiones) p.push(sinSesiones);
  else {
    const pt = inf.patrones;
    p.push(tabla('Lo que se repite entre sesiones, con qué empaquetar.', ['Se repite', N('Sesiones'), N('Veces'), 'Qué empaquetar'], pt.catalogo.map((c) => [{ html: enLinea(c.titulo) }, c.sesiones, c.ocurrencias, { html: enLinea(c.propuesta) }])));
    if (pt.secuencias.length) p.push(desplegable('Secuencias de órdenes repetidas en tres sesiones o más', tabla('Secuencias candidatas a guion.', ['Secuencia', N('Sesiones'), N('Veces')], pt.secuencias.map((q) => [{ html: `<code>${e(q.pasos.join(' → '))}</code>` }, q.sesiones, q.ocurrencias]))));
    if (pt.agentes.length) p.push(desplegable('Agentes lanzados por tipo', tabla('Agentes por tipo.', ['Tipo de agente', N('Agentes'), N('Sesiones')], pt.agentes.map((a) => [a.tipo, a.agentes, a.sesiones]))));
    if (pt.encargosRepetidos.length) p.push(desplegable('Encargos con el mismo arranque', tabla('Encargos casi idénticos: candidatos a definición de agente o skill.', ['Tipo de agente', N('Encargos'), N('Sesiones'), 'Huella'], pt.encargosRepetidos.map((x) => [x.tipo, x.encargos, x.sesiones, x.huella]))));
  }

  // 8 y 9 — sesiones
  const produjo = (x) => `<h3><code>${e(x.idCorto)}</code> · ${e(SALIDAS[x.salida])}</h3><p class="nota">Entrada ${compacto(x.tokens.entrada)}, salida ${compacto(x.tokens.salida)}, caché escrita ${compacto(cacheEscritura(x.tokens))}, caché leída ${compacto(x.tokens.cache_lectura)}; de agentes, ${compacto(x.totalAgentes)}. Herramientas: ${e(x.herramientas.map((h) => `${h.nombre} ${h.n}`).join(', ') || 'ninguna')}.</p>`
    + (x.commits.length ? `<ul>${x.commits.map((c) => `<li><code>${e(c.sha)}</code> ${e(c.asunto)}${c.sinEmpujar ? ' (sin empujar)' : ''}${c.enRama ? '' : ' (fuera de la rama)'}</li>`).join('')}</ul>` : '<p class="nota">Ningún commit hallado en este repositorio.</p>');
  p.push(sec('sesiones-caras'));
  if (sinSesiones) p.push(sinSesiones);
  else {
    const maxT = inf.sesionesCaras[0]?.total ?? 0;
    p.push(tabla('Las diez sesiones con más gasto.', ['Sesión', 'Inicio', N('Tiempo activo'), 'Modelo', N('Órdenes de la persona'), N('Agentes'), N('Usos de herramienta'), 'Issues', N('Commits'), 'Tokens', 'Coste'],
      inf.sesionesCaras.map((x) => [{ html: `<code>${e(x.idCorto)}</code>${x.mixta ? ' (mixta)' : ''}` }, fechaLocal(x.inicio), duracion(x.activoMs), x.modelos.join(', '), x.turnosHumanos, x.agentes, x.llamadas, x.issues.map((n) => `#${n}`).join(' ') || 'ninguno', x.commits.length, barra(x.total, maxT, compacto(x.total)), coste(x.coste, m)])));
    p.push(desplegable('Qué produjo cada una', inf.sesionesCaras.map(produjo).join('\n')));
  }
  p.push(sec('autonomo'));
  if (sinSesiones) p.push(sinSesiones);
  else {
    const maxA = inf.autonomas[0]?.tramoAutonomoMs ?? 0;
    p.push(tabla('Sesiones con el tramo de trabajo más largo sin intervención de la persona.', ['Sesión', 'Inicio', 'Tramo más largo sin intervención', N('Tiempo activo'), N('Agentes'), N('Herramientas distintas'), N('Usos de herramienta'), N('Commits'), N('Tokens')],
      inf.autonomas.map((x) => [{ html: `<code>${e(x.idCorto)}</code>` }, fechaLocal(x.inicio), barra(x.tramoAutonomoMs, maxA, duracion(x.tramoAutonomoMs)), duracion(x.activoMs), x.agentes, x.herramientasDistintas, x.llamadas, x.commits.length, compacto(x.total)])));
    p.push('<p class="nota">«Sin intervención»: tiempo de trabajo seguido entre dos órdenes de la persona, contando la sesión y sus agentes; un hueco de más de cinco minutos sin eventos no cuenta.</p>');
  }

  // 10 — tablero
  p.push(sec('tablero'));
  const t = inf.tablero;
  if (!inf.medido.issues) p.push(sinMedir('no se leyeron los issues'));
  else {
    p.push(tabla('Épicas y sus hijos.', ['Épica', 'Estado', N('Hijos abiertos'), N('Hijos cerrados'), 'Avance'],
      t.epicas.map((x) => [`#${x.numero} ${x.titulo}`, `${x.abierta ? 'abierta' : 'cerrada'}${x.status ? ` · ${x.status}` : ''}${x.estado ? ` · ${x.estado}` : ''}`, x.abiertos, x.cerrados, x.hijos.length ? barra(x.cerrados, x.hijos.length, `${x.cerrados} de ${x.hijos.length} cerrados`) : 'sin hijos enlazados'])));
    p.push(`<p class="nota">Issues: ${t.issuesAbiertas} abiertas y ${t.issuesCerradas} cerradas; ${t.cerradasEnRango.length} cerradas y ${t.creadasEnRango.length} creadas dentro del rango. Épica → hijos: ${e(t.relacion.fuente)} (${t.relacion.nativa} por sub-issue, ${t.relacion.casillas} sólo por casilla del cuerpo).</p>`);
    for (const x of t.epicas.filter((y) => y.hijos.length)) {
      p.push(desplegable(`#${x.numero}: ${x.abiertos} abiertos, ${x.cerrados} cerrados`, tabla(`Hijos de la épica #${x.numero}.`, ['Issue', 'Título', 'Estado'], x.hijos.map((h) => [`#${h.numero}`, h.titulo, `${h.abierta ? 'abierta' : 'cerrada'}${h.esperaDueno ? ' · espera al dueño' : ''}`]))));
    }
    p.push(tabla(`Lo que espera al dueño: ${t.esperaDueno.length} issues abiertas con etiqueta de decisión o bloqueo.`, ['Issue', 'Título', 'Etiquetas', 'Épica'], t.esperaDueno.map((x) => [`#${x.numero}`, x.titulo, x.etiquetas.join(', ') || 'Estado: Bloqueada', x.epica])));
  }
  if (t.medido) p.push(desplegable('Ítems del Project por Status', tabla(`Project: ${t.items} ítems${t.truncado ? ' (lista TRUNCADA)' : ''}.`, ['Tipo y Status', N('Ítems')], Object.entries(t.porStatus).sort().map(([k, v]) => [k, v]))));
  else p.push(sinMedir('no se leyó el Project'));

  // cómo se midió
  const c = inf.comoSeMidio; const l = [];
  l.push(`<strong>Rango:</strong> ${e(c.rango.desde)} a ${e(c.rango.hasta)} (${c.rango.dias} días completos, ${e(c.rango.zona)}).`);
  if (c.transcritos) {
    const tr = c.transcritos;
    l.push(`<strong>Transcritos:</strong> ${tr.ficheros} ficheros leídos (${compacto(tr.bytes)}B, ${num(tr.lineas)} líneas, ${tr.ilegibles} ilegibles) y ${tr.saltados} saltados por ser anteriores al rango, en las carpetas ${tr.carpetas.map((x) => `<code>${e(x.carpeta)}</code>${x.existe ? '' : ' (no existe)'}`).join(', ')}. ${tr.sesiones} sesiones trabajaron dentro del repositorio (${tr.mixtas} mixtas); ${tr.ajenas.sesiones} de otros repositorios quedaron fuera (${compacto(tr.ajenas.tokens)} tokens).`);
    l.push(`<strong>Gasto:</strong> tokens de <code>message.usage</code>, una vez por mensaje (<code>message.id</code>), sesión y agentes. Modelos: ${Object.entries(c.modelos).map(([mod, tk]) => `<code>${e(mod)}</code> ${compacto(tk.entrada + tk.salida + tk.cache_escritura_5m + tk.cache_escritura_1h + tk.cache_lectura)}`).join(', ') || 'ninguno'}.${enLinea(textoContraste(tr.contraste))}`);
    l.push(`<strong>Atribución:</strong> issues citados en las órdenes de la persona, en el encargo de cada agente, en órdenes <code>gh</code> sobre un issue y en los commits producidos. ${tr.mencionesDescartadas} menciones no eran un issue de este repositorio y ${tr.mencionesFueraDelRepo} se escribieron trabajando en otro: no cuentan. Commits: ${tr.commitsAtribuidos} atribuidos a alguna sesión por su SHA y su hora (${tr.commitsEnVariasSesiones} aparecen en más de una sesión simultánea); ${tr.commitsSinHallar} SHA vistos en las sesiones no están en este repositorio.`);
  }
  if (c.git) l.push(`<strong>Git:</strong> ${c.git.commitsLeidos} commits del rango en todas las ramas, ${c.git.enLaRama} en <code>${e(c.git.rama)}</code>; sin empujar a <code>${e(c.git.remoto)}</code>: ${c.git.sinEmpujar === null ? NO_MEDIDO : c.git.sinEmpujar}.`);
  l.push(`<strong>GitHub:</strong> ${c.github.issues === null ? `issues ${NO_MEDIDO}` : `${c.github.issues} issues (${e(c.github.origen.issues ?? 'red')})`}; ${c.github.items === null ? `Project ${NO_MEDIDO}` : `${c.github.items} ítems del Project (${e(c.github.origen.tablero ?? 'red')})`}. Evidencia de cierre buscada en: ${e(c.github.alcanceEvidencia.join(', ') || NO_MEDIDO)}.`);
  l.push(`<strong>Precios:</strong> ${c.precios.conTabla ? `tabla de <code>scripts/informe/precios.json</code>${c.precios.moneda ? ` en ${e(c.precios.moneda)}` : ''}` : 'sin tabla; el coste en dinero no se calcula'}.`);

  const titulo = `Informe de avance · ${inf.rango.desde} a ${inf.rango.hasta}`;
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${e(titulo)}</title>
<style>${CSS}</style>
</head>
<body>
<a class="saltar" href="#contenido">Saltar al contenido</a>
<header>
<h1>${e(titulo)}</h1>
<p class="nota">Generado el ${e(fechaLocal(inf.generado))} con <code>pnpm informe</code> desde el Project 1, <code>git</code> y los transcritos locales de Claude Code. No contiene texto de las conversaciones.</p>
</header>
<nav aria-label="Secciones del informe"><ul>
<li><a href="#resumen">Resumen</a></li>
${SECCIONES.map(([id, tit]) => `<li><a href="#${id}">${e(tit)}</a></li>`).join('\n')}
<li><a href="#como-se-midio">Cómo se midió</a></li>
</ul></nav>
<main id="contenido">
<h2 id="resumen">Resumen</h2>
<div class="resumen"><ul>
${inf.resumen.map((r) => `<li>${enLinea(r)}</li>`).join('\n')}
</ul></div>
${p.join('\n')}
<h2 id="como-se-midio">Cómo se midió</h2>
<ul>
${l.map((x) => `<li>${x}</li>`).join('\n')}
</ul>
<h3>${NO_MEDIDO}</h3>
<ul>
${c.noMedido.map((x) => `<li>${enLinea(x.que)}: ${enLinea(x.motivo)}.</li>`).join('\n')}
</ul>
</main>
<footer><p class="nota">Herramienta interna. El detalle queda en local (<code>.informes/</code>); lo que se publica es el Markdown.</p></footer>
</body>
</html>
`;
}
