#!/usr/bin/env node
/**
 * Cada requisito de la línea base está citado en el código, declarado con el
 * motivo medido de por qué no lo está, o cuenta para un trinquete que sólo puede
 * bajar.
 *
 * **Por qué hace falta.** Hasta el 06-09-2026 la respuesta a «¿cuánto falta?»
 * salía de leer documentos de gobernanza, y los documentos decían más de lo que
 * el código sostenía. Al contrastarlos por primera vez aparecieron trece
 * requisitos de módulo sin una sola cita, ocho de ellos P0 —y de esos, cinco
 * estaban implementados y sólo les faltaba el identificador escrito entero—.
 *
 * **El oráculo es ANX-01, no ANX-08**, y la corrección importa. ANX-08 hoja 4
 * trae 125 requisitos: sólo la familia `VT-Mxx-RF-xxx` del catálogo de módulos.
 * El Master Requirements Register trae **367**, con las familias de seguridad,
 * NFR, integraciones, datos, privacidad, agentes de IA, procesos, UX y pruebas
 * —dos tercios del total, y donde vive la mayoría de los P0—. Medir sólo ANX-08
 * daba «16 de 16 P0» cuando la línea base tiene **152**. Y ANX-08 está además
 * incompleto: le falta `VT-M12-RF-011` (P0), que sí está en ANX-01 y en el
 * backlog D1.
 *
 * **La cita tiene que estar en el código.** Una cita en `gobernanza/` o en un
 * CSV de planificación no ata nada: son los documentos que ya dijeron de más.
 * Sólo cuenta lo que está dentro del monorepo, que es lo que se ejecuta.
 *
 * **El archivo de declaraciones no cuenta como cita.** Se descubrió
 * escribiéndolo: declarar un requisito lo hacía desaparecer de la lista de no
 * citados, y el control se volvía una máquina de taparse a sí misma.
 *
 * **Tres estados y un trinquete.** Declarar de golpe todo lo no trazado, con
 * motivo medido, no se hace en una tarde; fingir que sí produce declaraciones
 * inventadas, que es peor que no tenerlas. Así que lo no trazado se cuenta y se
 * acota: el número sólo puede bajar, y bajarlo es citar o declarar de verdad. Es
 * el mismo instrumento que el trinquete del contrato OpenAPI y por el mismo
 * motivo: lo que no se puede cerrar hoy, al menos que no crezca sin que nadie
 * lo vea.
 *
 * **Se pone rojo por los dos lados**: por lo que falta y por lo que sobra —una
 * declaración de un requisito que ya está citado es una declaración caducada—.
 *
 * ─── TRES REQUISITOS DE GOBERNANZA QUE ESTE ARCHIVO ES ──────────────────────
 *
 * No los cumple: los ES, y por eso se citan aquí y en ningún otro sitio.
 *
 *  · VT-REQ-GOV-007 — «obtener el conteo final mecánicamente desde el registro
 *    consolidado». La cifra que este guion imprime sale de leer ANX-01, no de
 *    una lista copiada ni de sumar a mano. Ése era exactamente el problema que
 *    lo trajo: el conteo se hacía leyendo documentos de gobernanza.
 *
 *  · VT-REQ-BLD-001 (P0) — «todo backlog debe poder rastrearse al DMR o a una
 *    tarea técnica derivada justificada». Es la misma regla vista del revés: un
 *    identificador de módulo citado en el código que no exista en el registro
 *    pone esto en rojo.
 *
 *  · VT-REQ-GOV-003 (P0) — «conservar IDs existentes durante consolidación y
 *    evolución». Renumerar un requisito rompe su cita y este guion lo dice. No
 *    impide renumerar; impide hacerlo en silencio, que es lo que pide.
 *
 * Depende de `check-bytes-de-control.mjs`: un archivo con un byte de control es
 * binario para las herramientas de texto y su contenido no se ve. Es exactamente
 * como este barrido se equivocó la primera vez.
 */
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, relative, dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { requisitosDelMrr } from "./lee-baseline.mjs";
import { SIN_CITAR } from "./trazabilidad-declarada.mjs";

/**
 * Cuántos requisitos de la línea base pueden estar sin citar y sin declarar.
 *
 * Sólo puede bajar. Historial, para que se vea que el trinquete se usa y no se
 * ignora:
 *
 *   188 · 06-09-2026, primera medición contra ANX-01 entero. Antes se medía sólo
 *         ANX-08 —125 de 367— y este número no existía: los 242 requisitos de
 *         las otras familias no los contaba nadie. El reparto por familia:
 *         NFR 31, AI 30, INT 24, TST 22, SEC 20, UX 14, BPM 13, REQ 13, DAT 11,
 *         IAM 9, CORE 4, PRIV 3.
 *
 *         Se puso en 188 y no en el 180 que yo había estimado, porque 188 es lo
 *         que salió al ejecutarlo. Un tope estimado es un tope que ya empieza
 *         mintiendo.
 *
 *   169 · 06-09-2026, la familia SEC entera, mirada una por una. Cuatro estaban
 *         hechas y sin citar —el kill switch de IA (VT-SEC-AI-005), el mínimo
 *         privilegio de los roles de base (VT-SEC-IAM-002), la autorización que
 *         RLS ya impone sobre cualquier búsqueda (VT-SEC-SEARCH-001) y los
 *         controles sobre archivos subidos, con lista blanca de mime y tope de
 *         10 MiB en el controlador Y en el DDL (VT-SEC-FILE-001)—. Las otras
 *         quince, declaradas: MFA, cifrado, backups, break-glass y acceso de
 *         soporte no son código de esta aplicación, o esperan CR-VT-0001.
 *
 *   157 · 06-09-2026, las familias IAM, PRIV y CORE. Cuatro estaban hechas y sin
 *         citar: acumular varios roles compatibles (el UNIQUE es por rol, y en
 *         el corpus una identidad ya tiene dos), la vigencia de las invitaciones
 *         (`expires_at` impuesto en la consulta, no sólo guardado), el diseño de
 *         agregación que evita identificar personas (el umbral small-N, que
 *         deniega mientras nadie fije el número) y la reutilización de objetos
 *         canónicos (que la impone `check-boundaries.mjs`, no una convención).
 *         Las otras ocho, declaradas, y cinco de ellas «a medias» con la mitad
 *         que falta escrita: contar cuatro sextos como seis es lo que este
 *         control existe para impedir.
 *
 *   146 · 06-09-2026, la familia DAT. SIETE de once estaban hechas y sin citar, y
 *         no por descuido: son propiedades del modelo que nadie había atado a su
 *         identificador —la procedencia de un dato, la eliminación lógica en vez
 *         del DELETE, el subject del proveedor que nunca sustituye a la identidad
 *         interna, las relaciones multiinstitucionales como TABLA y no como
 *         columna, titularidad/responsabilidad/visibilidad en tres columnas
 *         distintas, la taxonomía común gobernada, y la vigencia con fechas—.
 *         Las tres declaradas son «a medias» o de alcance: internacionalización,
 *         y el versionado de documentos que sigue abierto desde el 05-09.
 *
 *   133 · 06-09-2026, la familia BPM. Ocho de trece estaban hechas, y cinco de
 *         ellas P0: los estados atados a su evidencia —«closed» exige fecha,
 *         actor y un motivo de diez caracteres—, la degradación controlada
 *         cuando cae la IA, el historial reconstruible, la colaboración
 *         interinstitucional declarada con su papel, un match que nunca es
 *         selección (tres estados y no dos), la pre-evaluación no vinculante y
 *         el cierre que no publica solo. Las cinco declaradas dicen qué mitad
 *         falta; la más honesta es la del responsable identificable: todo objeto
 *         tiene AUTOR, y autor no es responsable.
 *
 *         (Y aquí no se nombran identificadores declarados. Este archivo también
 *         lo barre el control, así que citar uno en su propio historial lo marca
 *         como «declaración caducada». Pasó al escribir esta entrada.)
 *
 *   120 · 06-09-2026, la familia REQ. Casi toda es gobernanza de requisitos y su
 *         evidencia son actas, no el repositorio: ocho declaradas como proceso,
 *         con su motivo. Las otras cinco sí toca el código, y tres de ellas SON
 *         este archivo —el conteo mecánico desde el registro consolidado, la
 *         trazabilidad del backlog al DMR y la conservación de identificadores—.
 *         Las dos de arquitectura: la multiinstitucionalidad está en el esquema;
 *         la multirregionalidad NO, y es P0. Esa es la cuarta consecuencia de la
 *         decisión 1 y la primera que no es funcional sino estructural.
 *
 *   106 · 06-09-2026, la familia UX. Siete de catorce estaban hechas, cinco de
 *         ellas P0: la navegación por dominio y no por módulos técnicos, la que
 *         se arma según permisos, los enlaces profundos estables, la búsqueda
 *         que no revela lo no autorizado —lo mismo que ya imponía RLS—, la
 *         diferencia visual entre lo que sugirió la IA y lo que validó una
 *         persona, la que separa guardar de publicar, y la que muestra fuente y
 *         carácter no vinculante en fomento. Las siete declaradas incluyen tres
 *         ausencias limpias: no hay progressive disclosure (cero elementos
 *         details en todo el front), no hay notificaciones, y no hay onboarding.
 *
 *    85 · 06-09-2026, la familia TST: dieciséis de veintidós, y diez de ellas P0.
 *         Casi todas estaban escritas hace tiempo y sin identificador —el corpus
 *         sintético, los cuatro recorridos de módulo en navegador, el
 *         aislamiento cross-tenant en búsqueda, archivos y analítica, que
 *         guardar no publica, que la IA no presenta su estimación como decisión,
 *         los recorridos por teclado— y una es de hoy: la sustitución de puesto
 *         con su revocación. La propia puerta es la que impide liberar con un
 *         bloqueo crítico.
 *
 *         Las seis declaradas incluyen la más incómoda: «incorporar QA y
 *         criterios de aceptación desde la definición del requisito» es
 *         exactamente lo que NO ocurrió en esta línea base, y lo dice su propio
 *         paquete.
 *
 *    61 · 06-09-2026, la familia INT. Ocho citadas y dieciséis declaradas, casi
 *         todas porque la integración de la que hablan NO EXISTE todavía: el
 *         producto tiene una sola externa —el proveedor de IA— y la
 *         autenticación delegada. Lo citado es lo que esa única integración sí
 *         demuestra: se consume sólo por la capa autorizada, cruza el contexto
 *         mínimo, el dominio no conoce el nombre de ningún proveedor, el mock es
 *         el adaptador POR DEFECTO, y el catálogo de fomento exige fuente y
 *         fecha de verificación en las tres tablas.
 *
 *         Dos declaraciones son avisos y no burocracia: no hay rate limiting
 *         —ni en el login— y no se analiza el contenido de los archivos subidos.
 *         Con la aplicación sin desplegar el riesgo es teórico; con ella
 *         desplegada, no.
 *
 *    32 · 06-09-2026, la familia AI. Catorce citadas y quince declaradas. Media
 *         familia habla de RETRIEVAL —índices semánticos, autorizar antes de
 *         recuperar, inyección en contenido recuperado— y aquí no hay
 *         recuperación: lo que cruza es el texto de la necesidad del propio
 *         tenant. Lo citado es fuerte: la IA no persiste nada, el catálogo de
 *         agentes lleva propósito, versión de prompt y nivel de intervención
 *         humana POR AGENTE, el consumo se atribuye por las cuatro dimensiones
 *         que hacen falta, y el único sitio que comprueba el nivel del proveedor
 *         y el consentimiento de uso de datos es el que un camino borrado
 *         esquivaba.
 *
 *         Una declaración es un aviso: no hay retrieval, pero sí hay texto de
 *         usuario viajando al modelo, y hoy no se sanea ni se delimita.
 *
 *     0 · 06-09-2026, la familia NFR y el cierre. **Ya no queda ni un requisito
 *         sin trazar**: los 367 de la línea base están citados en el código o
 *         declarados con su motivo medido. Media familia NFR son números de
 *         servicio —disponibilidad, percentiles, RPO, RTO— y un número de
 *         servicio no se cumple escribiendo código: se cumple midiéndolo sobre
 *         algo desplegado. No hay despliegue, así que ninguno está medido, y
 *         decirlo de otra forma sería inventar la cifra más fácil de inventar
 *         que existe.
 *
 *         Con el tope en CERO este trinquete cambia de oficio: ya no sirve para
 *         reducir una deuda, sirve para que no vuelva a crecer. Un requisito
 *         nuevo, o uno que pierda su cita, pone la puerta roja el mismo día.
 */
const SIN_TRAZAR_MAXIMO = 0;

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..");
const ANX01 = join(
  RAIZ, "definicion", "02_Baseline_Controlado", "Anexos",
  "VinculaTerritorio_DMR_V1_0_Baseline_Annexes",
  "ANX-01_VinculaTerritorio_Master_Requirements_Register_MRR_V1_0_Baseline.xlsx",
);

/*
 * Aquí hubo hasta el 14-09-2026 una lista de directorios a saltar por NOMBRE
 * («.next», «dist»…) y un paseo recursivo por el disco. Una lista de nombres
 * pierde contra un `distDir` parametrizable: `apps/web/.next-live` —85 archivos
 * de bundle, 61 con extensión del barrido— entraba entero, y la presión estaba
 * demostrada en vivo: un id plantado dentro del bundle hacía exigir «la
 * declaración caducó: bórrala». Un artefacto de compilación podía empujar el
 * trinquete sin que nadie escribiera una línea de producto.
 *
 * El universo se lee ahora de git (`archivosDelUniverso`, más abajo): lo que
 * el `.gitignore` declara artefacto no puede citar ni descitar nada, sin
 * mantener una segunda lista que se quede corta a la siguiente reorganización.
 */

/*
 * QUÉ CUENTA COMO CITA — y por qué esto es una lista blanca y no un barrido.
 *
 * Hasta el 08-09-2026 este guion vivía en `vinculaterritorio-repo/scripts/`, así
 * que `RAIZ` era el monorepo y el barrido sólo veía código. `definicion/`,
 * `gobernanza/`, `data/` y `specs/` quedaban FUERA por accidente geográfico.
 *
 * Al subir el monorepo a la raíz, `RAIZ` pasó a ser el repositorio entero y el
 * barrido empezó a contar como «cita» cualquier mención en prosa. El efecto
 * medido en el acto: 37 requisitos declarados pasaron a «caducados» porque
 * aparecían nombrados en `gobernanza/ESTADO_MEDIDO_2026-09-05.md` y en
 * `definicion/…/D1_Backlog_P0_README.md`.
 *
 * Eso destruye el trinquete. `definicion/` es el REGISTRO DE REQUISITOS: nombra
 * los 367 por construcción, así que contarlo daría trazabilidad del 100 % sin
 * escribir una línea. Y `gobernanza/` son informes de estado escritos por el
 * propio agente: contarlos es exactamente el fallo que el guion evita al no
 * aceptar el archivo de declaraciones como cita —declarar taparía—.
 *
 * Así que el universo se declara, no se hereda del sitio donde caiga el guion.
 * Si mañana se mueve otra vez, la lista sigue diciendo lo mismo.
 *
 * COSTE SI ESTA LISTA SE QUEDA CORTA: un requisito citado de verdad en un
 * directorio ausente sale como «sin trazar» y la puerta se pone roja. Es un
 * falso ROJO, ruidoso y barato. El error contrario —incluir prosa— es un falso
 * VERDE, silencioso, y es el que hay que evitar.
 */
const UNIVERSO = [
  "apps",      // el código de la aplicación
  "packages",  // las librerías compartidas
  "db",        // migraciones y suites SQL
  "docs",      // ADR y documentación de ingeniería del monorepo
  "infra",
  "scripts",
];

/*
 * Recortes DENTRO del universo. Van por ruta completa, no por nombre de
 * directorio, para que excluir uno no excluya de rebote a otro que se llame
 * igual en otra rama del árbol.
 *
 * `docs/historico/` es el archivo de documentos RETIRADOS. Se llenó el
 * 08-09-2026 al mezclar `origin/main`, que archivó ahí 35 .md. Medido en el
 * acto: cuatro requisitos declarados pasaron a «declaración caducada» porque
 * aparecían nombrados en `docs/historico/2026-09/AUDITORIA_MULTIROL_2026-08-27.md`.
 *
 * Un informe archivado es lo contrario de una cita: dice lo que se creía
 * entonces, no lo que el código sostiene hoy. Contarlo deja pasar requisitos que
 * nadie implementó porque alguien los nombró una vez en una auditoría vieja.
 *
 * `docs/corridas/` sale por el MISMO motivo, y se añadió el 19-09-2026 cuando el
 * propio guion lo enseñó. Un informe de corrida es un informe de estado escrito
 * por el agente —la misma categoría que `gobernanza/`, que ya está fuera del
 * universo con este argumento escrito unas líneas más arriba— y sólo se distingue
 * de `docs/historico/` en que todavía no lo han archivado.
 *
 * CÓMO SE VIO: al escribir la bitácora del derecho de acceso hubo que explicar por
 * qué el requisito de portabilidad del cliente (PRIV, PORT-001) **sigue sin implementar** —es la portabilidad de los datos
 * del CLIENTE, no el derecho del titular— y nombrarlo en esa frase puso la puerta
 * roja: «declarado como no citado, pero está citado». O sea, con la lista sin este
 * recorte, **documentar por qué un requisito no está lo cuenta como hecho**. Eso es
 * un falso VERDE silencioso, que es el error que esta lista existe para evitar, y
 * además desincentiva escribir el hueco.
 *
 * MEDIDO antes de tocar nada: en TODO `docs/corridas/` aparece UN solo
 * identificador de requisito, y es ése. Así que el recorte no rebaja ninguna
 * cobertura existente: cero requisitos dependían de una bitácora para contar como
 * citados. Y comprobado por los dos lados: un ID inventado escrito en una bitácora
 * NO pasa a citado, y el mismo ID en `apps/` sí.
 */
const RECORTES = ["docs/historico", "docs/corridas"].map((p) => join(RAIZ, ...p.split("/")));
const recortado = (ruta) => RECORTES.some((r) => ruta === r || ruta.startsWith(r + sep));
const EXTENSIONES = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|sql|json|md|css|yml|yaml|sh|html|txt)$/i;
/*
 * El archivo de DECLARACIONES no cuenta como cita: si contara, declarar taparía.
 *
 * Y este guion SÍ cuenta, aunque el 19-09-2026 estuvo un rato fuera y fue un error:
 * su cabecera cita de verdad los tres requisitos de gobierno del registro que
 * ESTE control implementa —VT-REQ-GOV-003, VT-REQ-GOV-007 y VT-REQ-BLD-001—, así
 * que excluirlo habría dejado sin trazar precisamente lo que sostiene. Lo que no
 * puede contar son los IDs de EJEMPLO de los comentarios, y ésos se arreglaron
 * donde estaban: escritos con `nnn` en vez de tres dígitos, para que la expresión
 * regular no los reconozca. Ver la nota junto a RE_OTRAS.
 */
const NO_ES_CITA = new Set([join(RAIZ, "scripts", "trazabilidad-declarada.mjs")]);

/** Acepta la forma abreviada "VT-Mnn-RF-007/008", que sí es una cita de las dos. */
const RE_MODULO = /VT-M(\d{2})-RF-(\d{3})((?:\/\d{3})*)/g;
/*
 * Las demás familias se citan enteras: VT-SEC-IAM-nnn, VT-AI-ARCH-nnn, VT-NFR-nnn…
 *
 * LOS EJEMPLOS VAN CON `nnn` Y NO CON DÍGITOS, y no es estilo. Escritos con tres
 * dígitos —como estuvieron hasta el 19-09-2026— esta línea se los cita a sí misma:
 * el barrido incluye `scripts/`, así que el «default deny» de la familia SEC
 * (IAM-001, P0), la validación de outputs estructurados antes de persistirlos de la
 * familia AI (ARCH-005, P0) y uno de NFR constaban como CITADOS sin una línea de
 * código detrás. Tres
 * requisitos de cobertura regalada por un comentario que sólo quería enseñar el
 * formato. Se vio al excluir este archivo entero por otro motivo y ver aparecer
 * cinco «sin citar» de golpe.
 */
const RE_OTRAS = /VT-[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*-\d{3}/g;

/**
 * El universo, leído de git y no del disco.
 *
 * `git ls-files -co --exclude-standard` lista lo rastreado MÁS lo nuevo sin
 * `git add` —el trabajo a medias no pierde sus citas—, y deja fuera todo lo que
 * el `.gitignore` declara artefacto. El conteo pasa a ser función del commit y
 * del `.gitignore`, no del directorio de trabajo donde caiga la corrida: la
 * cifra de «archivos revisados» ya se había movido sola tres veces (546 → 663 →
 * 772) sin que nadie cambiara el universo de verdad.
 *
 * El `existsSync` final no es decoración: `-c` lista también lo rastreado que
 * se borró del disco, y aquí se citan los bytes que existen.
 */
function archivosDelUniverso() {
  const salida = execFileSync(
    "git",
    ["ls-files", "-co", "--exclude-standard", "-z", "--", ...UNIVERSO],
    { cwd: RAIZ, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  return salida
    .split("\0")
    .filter(Boolean)
    .map((r) => join(RAIZ, r))
    .filter((p) => !recortado(p) && EXTENSIONES.test(p) && !NO_ES_CITA.has(p) && existsSync(p));
}

const requisitos = requisitosDelMrr(ANX01);

// Un directorio del universo que no exista es un fallo, no un cero silencioso:
// significa que el repositorio se reorganizó otra vez y esta lista se quedó
// atrás. Sin esto, la puerta seguiría midiendo con medio código y saldría verde.
const ausentes = UNIVERSO.filter((d) => !existsSync(join(RAIZ, d)));
if (ausentes.length > 0) {
  console.error(
    `El universo de búsqueda declara directorios que no existen: ${ausentes.join(", ")}. ` +
      `Actualiza UNIVERSO en este guion; medir con menos código daría un verde falso.`,
  );
  process.exit(1);
}

const revisados = archivosDelUniverso();
if (revisados.length === 0) {
  console.error("cero archivos revisados: el barrido no midió nada");
  process.exit(1);
}

/** id -> archivos donde aparece. */
const citas = new Map();
const apunta = (id, archivo) => {
  if (!citas.has(id)) citas.set(id, new Set());
  citas.get(id).add(relative(RAIZ, archivo).split("\\").join("/"));
};

for (const archivo of revisados) {
  const texto = readFileSync(archivo, "utf8");
  for (const [, mod, num, extra] of texto.matchAll(RE_MODULO)) {
    apunta(`VT-M${mod}-RF-${num}`, archivo);
    for (const n of extra.split("/").filter(Boolean)) apunta(`VT-M${mod}-RF-${n}`, archivo);
  }
  for (const [id] of texto.matchAll(RE_OTRAS)) apunta(id, archivo);
}

const declarados = new Map(SIN_CITAR.map((d) => [d.id, d]));
const problemas = [];
const sinTrazar = [];

for (const [id, q] of requisitos) {
  const citado = citas.has(id);
  const declarado = declarados.has(id);
  if (citado && declarado) {
    problemas.push(
      `${id} — declarado como no citado, pero está citado en ${[...citas.get(id)].join(", ")}. La declaración caducó: bórrala.`,
    );
  }
  if (!citado && !declarado) sinTrazar.push(q);
}
for (const id of declarados.keys()) {
  if (!requisitos.has(id)) {
    problemas.push(`${id} — declarado y no existe en el registro maestro ANX-01.`);
  }
}
/*
 * Sólo se comprueba la familia de módulos contra el registro. Las demás citas
 * del código son historias de ingeniería (`VT-ES-…`), verificaciones
 * (`VT-VER-…`) y pruebas del backlog, que no son filas del MRR.
 */
for (const id of citas.keys()) {
  if (/^VT-M\d{2}-RF-\d{3}$/.test(id) && !requisitos.has(id)) {
    problemas.push(`${id} — citado en ${[...citas.get(id)].join(", ")} y NO existe en ANX-01.`);
  }
}

if (sinTrazar.length > SIN_TRAZAR_MAXIMO) {
  const ejemplos = sinTrazar.slice(0, 8).map((q) => `${q.id} (${q.prioridad})`).join(", ");
  problemas.push(
    `${sinTrazar.length} requisitos sin citar y sin declarar, y el tope son ${SIN_TRAZAR_MAXIMO}. ` +
      `Cita los que estén hechos, declara los que no, o sube el tope en el mismo commit diciendo por qué. Ejemplos: ${ejemplos}…`,
  );
}

const p0 = [...requisitos.values()].filter((q) => q.prioridad.startsWith("P0"));
const p0Citados = p0.filter((q) => citas.has(q.id)).length;
const citados = requisitos.size - sinTrazar.length - declarados.size;

if (problemas.length) {
  console.error("Trazabilidad contra la línea base (ANX-01):\n");
  for (const p of problemas) console.error("  ✗ " + p);
  console.error(`\n${problemas.length} problema(s) de trazabilidad.`);
  process.exit(1);
}

console.log(
  `${requisitos.size} requisitos en ANX-01 · ${citados} citados en el código · ` +
    `${declarados.size} declarados con motivo · ${sinTrazar.length} sin trazar (tope ${SIN_TRAZAR_MAXIMO}) · ` +
    `P0: ${p0Citados}/${p0.length} citados · ${revisados.length} archivos revisados`,
);
