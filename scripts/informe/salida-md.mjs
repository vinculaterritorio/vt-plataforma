/**
 * El informe en Markdown, pensado para pegarse como comentario de una épica o
 * como actualización del tablero: corto arriba, tablas debajo, desgloses en
 * `<details>`. No lleva nada que no esté en los datos agregados.
 */
import { NO_MEDIDO, SECCIONES } from './agregar.mjs';

export const num = (x) => Math.round(Number(x) || 0).toLocaleString('es-CL');
export function compacto(x) {
  const v = Number(x) || 0;
  if (v >= 1e9) return `${(v / 1e9).toLocaleString('es-CL', { maximumFractionDigits: 2 })} mil M`;
  if (v >= 1e6) return `${(v / 1e6).toLocaleString('es-CL', { maximumFractionDigits: 1 })} M`;
  if (v >= 1e3) return `${(v / 1e3).toLocaleString('es-CL', { maximumFractionDigits: 1 })} k`;
  return num(v);
}
export function duracion(ms) {
  const min = Math.round((Number(ms) || 0) / 60000);
  if (min < 1) return '< 1 min';
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
}
export function fechaLocal(iso) {
  if (!iso) return '—';
  const d = new Date(iso); const p = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
export const pct = (x) => `${Math.round((Number(x) || 0) * 100)} %`;
export function textoCoste(coste, moneda) {
  if (!coste || coste.valor === null) return `${NO_MEDIDO} (${coste?.motivo ?? 'sin tabla de precios'})`;
  return `${coste.valor.toLocaleString('es-CL', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${moneda ? ` ${moneda}` : ''}`;
}
export const cacheEscritura = (t) => (t.cache_escritura_5m ?? 0) + (t.cache_escritura_1h ?? 0);
export const corto = (texto, tope = 70) => { const t = String(texto ?? '').replace(/\s+/g, ' ').trim(); return t.length > tope ? `${t.slice(0, tope - 1)}…` : t; };
export const SALIDAS = { producto: 'Código de producto', pruebas: 'Pruebas', migraciones: 'Migraciones', documentacion: 'Documentación y gobernanza', operaciones: 'Operaciones y entorno', otros: 'Otros', 'solo-github': 'Sólo gestión en GitHub', 'sin-salida': 'Sin salida utilizable' };
/** El gasto por mensajes contra el acumulado que anota el cliente: lo medido es un suelo, y se dice. */
export function textoContraste(c) {
  if (!c?.sesiones || !c.cliente) return '';
  return ` Contraste: en ${c.sesiones} sesiones enteras dentro del rango el cliente anotó ${compacto(c.cliente)} tokens en su \`cost-state\` y por mensajes se midieron ${compacto(c.medido)} (${pct(c.medido / c.cliente)}); el cliente cuenta gasto que no deja mensaje en el transcrito, y la causa de esa diferencia no está determinada. El informe usa lo medido por mensajes, que se puede rastrear uno a uno: tómese como un suelo.`;
}

const celda = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
function tabla(cabeceras, filas) {
  if (!filas.length) return '_Sin filas._\n';
  return [`| ${cabeceras.join(' | ')} |`, `| ${cabeceras.map(() => '---').join(' | ')} |`, ...filas.map((f) => `| ${f.map(celda).join(' | ')} |`)].join('\n') + '\n';
}
const detalle = (titulo, cuerpo) => `<details>\n<summary>${titulo}</summary>\n\n${cuerpo}\n</details>\n`;

export function aMarkdown(inf) {
  const m = inf.moneda; const s = []; const T = Object.fromEntries(SECCIONES);
  const sinSesiones = !inf.medido.transcritos ? `_${NO_MEDIDO}: no se leyeron transcritos._\n` : null;
  s.push(`## Informe de avance · ${inf.rango.desde} a ${inf.rango.hasta}`, '',
    `_Generado el ${fechaLocal(inf.generado)} con \`pnpm informe\` desde el Project 1, \`git\` y los transcritos locales de Claude Code. No contiene texto de las conversaciones._`, '',
    '### Resumen', '', ...inf.resumen.map((l) => `- ${l}`), '');

  // 1
  s.push(`### ${T.frentes}`, '');
  s.push(sinSesiones ?? tabla(['Frente (épica)', 'Sesiones', 'Tokens', '% del gasto', 'Entrada', 'Salida', 'Caché escrita', 'Caché leída', 'Coste'],
    inf.frentes.map((f) => [corto(f.titulo, 64), `${f.sesiones} (${f.sesionesEquivalentes.toLocaleString('es-CL', { maximumFractionDigits: 1 })} equiv.)`, compacto(f.total), pct(f.proporcion), compacto(f.tokens.entrada), compacto(f.tokens.salida), compacto(cacheEscritura(f.tokens)), compacto(f.tokens.cache_lectura), textoCoste(f.coste, m)])));
  if (!sinSesiones) {
    s.push('_Una sesión con varios frentes cuenta en cada uno y reparte su gasto en proporción a las menciones de sus issues («equiv.» es la suma de esas fracciones). «Sin atribuir»: sesiones que no citan ningún issue._', '');
    s.push(detalle('Sesiones dentro de cada frente, por gasto', inf.frentes.map((f) => `**${corto(f.titulo, 80)}**\n\n${tabla(['Sesión', 'Inicio', 'Parte de la sesión', 'Tokens atribuidos', 'Commits'], f.detalle.slice(0, 8).map((d) => [`\`${d.idCorto}\``, fechaLocal(d.inicio), pct(d.fraccion), compacto(d.total), d.commits]))}`).join('\n')));
  }

  // 2
  s.push(`### ${T.entregables}`, '');
  if (!inf.entregables.medido) s.push(`_${NO_MEDIDO}: no se leyó git._`, '');
  else {
    const e = inf.entregables;
    s.push(tabla(['Tipo', 'Commits que lo tocan', 'Archivos distintos', 'Líneas +', 'Líneas −'], e.porTipo.map((t) => [t.titulo, t.commits, t.archivos, num(t.mas), num(t.menos)])));
    s.push(`_${e.commits} commits propios y ${e.merges} merges en \`${e.rama}\` dentro del rango${e.fueraDeLaRama ? `; otros ${e.fueraDeLaRama} commits del rango están en ramas sin integrar` : ''}. Sin empujar a \`${e.remoto}\`: ${e.sinEmpujar === null ? NO_MEDIDO : e.sinEmpujar}. Un commit que toca dos tipos cuenta en los dos._`, '');
  }

  // 3
  s.push(`### ${T['coste-por-salida']}`, '');
  s.push(sinSesiones ?? tabla(['Lo que dejó la sesión', 'Sesiones', 'Commits', 'Tokens', 'Tokens por sesión', 'Coste', 'Coste por sesión'],
    inf.costePorSalida.map((c) => [c.titulo, c.sesiones, c.commits, compacto(c.total), compacto(c.mediaPorSesion), textoCoste(c.coste, m), textoCoste(c.costePorSesion, m)])));
  if (!sinSesiones) s.push('_El tipo es el que más líneas suma entre los commits que la sesión produjo._', '');

  // 4
  s.push(`### ${T.tareas}`, '');
  if (!inf.medido.issues) s.push(`_${NO_MEDIDO}: no se leyeron los issues._`, '');
  else {
    s.push(tabla(['Resultado', 'Issues'], inf.tareasPorResultado.map((r) => [r.resultado, r.n])));
    const fila = (t) => [`#${t.numero}`, corto(t.titulo, 56), t.epica.startsWith('#') ? t.epica : 'sin épica', t.resultado, t.sesiones, compacto(t.tokens), t.commits, t.sinEmpujar];
    const cab = ['Issue', 'Título', 'Épica', 'Resultado', 'Sesiones', 'Tokens', 'Commits', 'Sin empujar'];
    const vivas = inf.tareas.filter((t) => t.resultado !== 'sin actividad' && t.resultado !== 'cerrado antes del rango');
    s.push(detalle(`Las ${vivas.length} tareas con movimiento o a la espera`, tabla(cab, vivas.map(fila))));
    const quietas = inf.tareas.filter((t) => t.resultado === 'sin actividad');
    if (quietas.length) s.push(detalle(`${quietas.length} issues abiertas sin actividad en el rango`, quietas.map((t) => `#${t.numero}`).join(', ') + '\n'));
  }

  // 5
  s.push(`### ${T.fricciones}`, '');
  if (sinSesiones) s.push(sinSesiones);
  else {
    s.push(tabla(['Categoría', 'Veces', 'Sesiones afectadas', 'Lo más frecuente'], inf.fricciones.map((f) => [f.titulo, f.total, f.sesiones, f.desglose[0] ? `${f.desglose[0].detalle} (${f.desglose[0].n})` : '—'])));
    s.push(detalle('Desglose por categoría', inf.fricciones.filter((f) => f.total).map((f) => `**${f.titulo}**\n\n${f.desglose.slice(0, 12).map((d) => `- ${d.detalle}: ${d.n}`).join('\n')}\n`).join('\n')
      + (inf.retrabajo.archivos.length ? `\n**Archivos más reescritos en una misma sesión**\n\n${inf.retrabajo.archivos.slice(0, 10).map((r) => `- \`${r.ruta}\`: ${r.veces} escrituras (sesión \`${r.sesion}\`)`).join('\n')}\n` : '')
      + (inf.retrabajo.ordenes.length ? `\n**Órdenes que fallaron repetidas**\n\n${inf.retrabajo.ordenes.slice(0, 10).map((r) => `- \`${r.orden}\`: ${r.fallos} fallos de la misma orden (sesión \`${r.sesion}\`)`).join('\n')}\n` : '')));
  }

  // 6
  s.push(`### ${T.ineficiencias}`, '');
  if (sinSesiones) s.push(sinSesiones);
  else {
    const i = inf.ineficiencias;
    s.push(`${i.sesiones} de ${i.deSesiones} sesiones no dejaron ni un commit en este repositorio ni un cambio en GitHub: ${compacto(i.total)} tokens (${pct(i.proporcion)} del gasto), coste ${textoCoste(i.coste, m)}. Sólo recuento: una sesión de lectura o de planificación entra aquí aunque haya servido.`, '');
  }

  // 7
  s.push(`### ${T.patrones}`, '');
  if (sinSesiones) s.push(sinSesiones);
  else {
    const p = inf.patrones;
    s.push(tabla(['Se repite', 'Sesiones', 'Veces', 'Qué empaquetar'], p.catalogo.map((c) => [c.titulo, c.sesiones, c.ocurrencias, c.propuesta])));
    const extra = [];
    if (p.secuencias.length) extra.push(`**Secuencias de órdenes repetidas en tres sesiones o más** (candidatas a guion)\n\n${p.secuencias.map((q) => `- \`${q.pasos.join(' → ')}\`: ${q.sesiones} sesiones, ${q.ocurrencias} veces`).join('\n')}\n`);
    if (p.agentes.length) extra.push(`**Agentes lanzados por tipo**\n\n${p.agentes.map((a) => `- \`${a.tipo}\`: ${a.agentes} agentes en ${a.sesiones} sesiones`).join('\n')}\n`);
    if (p.encargosRepetidos.length) extra.push(`**Encargos con el mismo arranque** (candidatos a definición de agente o skill)\n\n${p.encargosRepetidos.map((e) => `- \`${e.tipo}\`: ${e.encargos} encargos casi idénticos en ${e.sesiones} sesiones (huella \`${e.huella}\`)`).join('\n')}\n`);
    if (extra.length) s.push(detalle('Secuencias, agentes y encargos repetidos', extra.join('\n')));
  }

  // 8 y 9
  const filaSesion = (x) => [`\`${x.idCorto}\`${x.mixta ? ' (mixta)' : ''}`, fechaLocal(x.inicio), duracion(x.activoMs), x.modelos.join(', '), x.turnosHumanos, x.agentes, x.llamadas,
    x.issues.slice(0, 6).map((n) => `#${n}`).join(' ') + (x.issues.length > 6 ? ' …' : '') || '—', x.commits.length, compacto(x.total), textoCoste(x.coste, m)];
  s.push(`### ${T['sesiones-caras']}`, '');
  if (sinSesiones) s.push(sinSesiones);
  else {
    s.push(tabla(['Sesión', 'Inicio', 'Tiempo activo', 'Modelo', 'Órdenes de la persona', 'Agentes', 'Herramientas (usos)', 'Issues', 'Commits', 'Tokens', 'Coste'], inf.sesionesCaras.map(filaSesion)));
    s.push(detalle('Qué produjo cada una', inf.sesionesCaras.map((x) => `**\`${x.idCorto}\`** · ${SALIDAS[x.salida]} · entrada ${compacto(x.tokens.entrada)}, salida ${compacto(x.tokens.salida)}, caché escrita ${compacto(cacheEscritura(x.tokens))}, caché leída ${compacto(x.tokens.cache_lectura)}; de agentes, ${compacto(x.totalAgentes)}\n\n${x.commits.length ? x.commits.slice(0, 12).map((c) => `- \`${c.sha}\` ${corto(c.asunto, 96)}${c.sinEmpujar ? ' _(sin empujar)_' : ''}${c.enRama ? '' : ' _(fuera de la rama)_'}`).join('\n') + (x.commits.length > 12 ? `\n- … y ${x.commits.length - 12} más` : '') : '- ningún commit hallado en este repositorio'}\n`).join('\n')));
  }
  s.push(`### ${T.autonomo}`, '');
  if (sinSesiones) s.push(sinSesiones);
  else {
    s.push(tabla(['Sesión', 'Inicio', 'Tramo más largo sin intervención', 'Tiempo activo', 'Agentes', 'Herramientas distintas', 'Usos de herramienta', 'Commits', 'Tokens'],
      inf.autonomas.map((x) => [`\`${x.idCorto}\``, fechaLocal(x.inicio), duracion(x.tramoAutonomoMs), duracion(x.activoMs), x.agentes, x.herramientasDistintas, x.llamadas, x.commits.length, compacto(x.total)])));
    s.push('_«Sin intervención»: tiempo de trabajo seguido entre dos órdenes de la persona, contando la sesión y sus agentes; un hueco de más de cinco minutos sin eventos no cuenta._', '');
  }

  // 10
  s.push(`### ${T.tablero}`, '');
  const t = inf.tablero;
  if (!inf.medido.issues) s.push(`_${NO_MEDIDO}: no se leyeron los issues._`, '');
  else {
    s.push(tabla(['Épica', 'Estado', 'Hijos abiertos', 'Hijos cerrados', 'Avance'], t.epicas.map((e) => [`#${e.numero} ${corto(e.titulo, 60)}`, `${e.abierta ? 'abierta' : 'cerrada'}${e.status ? ` · ${e.status}` : ''}${e.estado ? ` · ${e.estado}` : ''}`, e.abiertos, e.cerrados, e.hijos.length ? `${e.cerrados} de ${e.hijos.length}` : 'sin hijos enlazados'])));
    s.push(`_Issues: ${t.issuesAbiertas} abiertas y ${t.issuesCerradas} cerradas; ${t.cerradasEnRango.length} cerradas y ${t.creadasEnRango.length} creadas dentro del rango. Épica → hijos: ${t.relacion.fuente} (${t.relacion.nativa} por sub-issue, ${t.relacion.casillas} sólo por casilla del cuerpo)._`, '');
    s.push(`**Espera al dueño (${t.esperaDueno.length})**`, '', tabla(['Issue', 'Título', 'Etiquetas', 'Épica'], t.esperaDueno.map((e) => [`#${e.numero}`, corto(e.titulo, 64), e.etiquetas.join(', ') || 'Estado: Bloqueada', e.epica])));
    s.push(detalle('Hijos abiertos de cada épica', t.epicas.filter((e) => e.abiertos).map((e) => `**#${e.numero}**: ${e.hijos.filter((h) => h.abierta).map((h) => `#${h.numero}${h.esperaDueno ? ' (dueño)' : ''}`).join(', ')}`).join('\n\n') + '\n'));
  }
  if (t.medido) s.push(detalle('Ítems del Project por Status', Object.entries(t.porStatus).sort().map(([k, v]) => `- ${k}: ${v}`).join('\n') + `\n\n_${t.items} ítems${t.truncado ? ' (lista TRUNCADA: el Project tiene más)' : ''}._\n`));
  else s.push(`_Project: ${NO_MEDIDO}._`, '');

  // cómo se midió
  const c = inf.comoSeMidio; const l = [];
  l.push(`- **Rango:** ${c.rango.desde} a ${c.rango.hasta} (${c.rango.dias} días completos, ${c.rango.zona}).`);
  if (c.transcritos) {
    const tr = c.transcritos;
    l.push(`- **Transcritos:** ${tr.ficheros} ficheros leídos (${compacto(tr.bytes)}B, ${num(tr.lineas)} líneas, ${tr.ilegibles} ilegibles) y ${tr.saltados} saltados por ser anteriores al rango, en ${tr.carpetas.filter((x) => x.existe).length} carpetas (${tr.carpetas.map((x) => `\`${x.carpeta}\`${x.existe ? '' : ' no existe'}`).join(', ')}). ${tr.sesiones} sesiones trabajaron dentro del repositorio (${tr.mixtas} mixtas, con parte del trabajo fuera); ${tr.ajenas.sesiones} sesiones de otros repositorios quedaron fuera (${compacto(tr.ajenas.tokens)} tokens).`);
    l.push(`- **Gasto:** tokens de \`message.usage\`, una vez por mensaje (\`message.id\`), sesión y agentes. Modelos: ${Object.entries(c.modelos).map(([mod, tk]) => `\`${mod}\` ${compacto(tk.entrada + tk.salida + tk.cache_escritura_5m + tk.cache_escritura_1h + tk.cache_lectura)}`).join(', ') || 'ninguno'}.${tr.mensajesSinDesgloseDeCache ? ` ${tr.mensajesSinDesgloseDeCache} mensajes sin desglose de caché se contaron como escritura de 5 minutos.` : ''}${textoContraste(tr.contraste)}`);
    l.push(`- **Atribución:** issues citados en las órdenes de la persona, en el encargo de cada agente, en órdenes \`gh\` sobre un issue y en los commits producidos. ${tr.mencionesDescartadas} menciones no eran un issue de este repositorio y ${tr.mencionesFueraDelRepo} se escribieron trabajando en otro repositorio: no cuentan. Commits: ${tr.commitsAtribuidos} atribuidos a alguna sesión por su SHA y su hora (${tr.commitsEnVariasSesiones} aparecen en más de una sesión simultánea); ${tr.commitsSinHallar} SHA vistos en las sesiones no están en este repositorio.`);
  }
  if (c.git) l.push(`- **Git:** ${c.git.commitsLeidos} commits del rango en todas las ramas, ${c.git.enLaRama} en \`${c.git.rama}\`; sin empujar a \`${c.git.remoto}\`: ${c.git.sinEmpujar === null ? NO_MEDIDO : c.git.sinEmpujar}.`);
  l.push(`- **GitHub:** ${c.github.issues === null ? `issues ${NO_MEDIDO}` : `${c.github.issues} issues (${c.github.origen.issues ?? 'red'})`}; ${c.github.items === null ? `Project ${NO_MEDIDO}` : `${c.github.items} ítems del Project (${c.github.origen.tablero ?? 'red'})`}. Evidencia de cierre buscada en: ${c.github.alcanceEvidencia.join(', ') || NO_MEDIDO}.`);
  l.push(`- **Precios:** ${c.precios.conTabla ? `tabla de \`scripts/informe/precios.json\`${c.precios.moneda ? ` en ${c.precios.moneda}` : ''}` : 'sin tabla; el coste en dinero no se calcula'}.`);
  s.push('### Cómo se midió', '', ...l, '', `**${NO_MEDIDO}**`, '', ...c.noMedido.map((x) => `- ${x.que}: ${x.motivo}.`), '');
  return s.join('\n').replace(/\n{3,}/g, '\n\n');
}
