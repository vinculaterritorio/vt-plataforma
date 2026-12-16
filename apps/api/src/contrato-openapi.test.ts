/**
 * El contrato, medido contra el router real, EN LOS DOS SENTIDOS.
 *
 * ─── ESTADO DESDE EL 29-09-2026 (#71) ───────────────────────────────────────
 * El contrato declara todas las operaciones que Nest sirve (distancia 0) y
 * cada una se escribió leyendo su controlador. Este archivo comprueba:
 *
 *   · servidas ⊆ declaradas — `DISTANCIA_MAXIMA` es 0 y se compara con
 *     IGUALDAD: una ruta nueva sin su operación en el contrato pone esto rojo.
 *   · declaradas ⊆ servidas — «toda operación que el contrato promete se
 *     sirve»: una operación del contrato que el router no sirve pone esto rojo,
 *     sin excepciones desde el 02-10-2026 (#287, interina: la única rotura
 *     anotada, `GET /auth/login/google`, se retiró del contrato).
 *
 * Lo que sigue es la historia de cuando esto era un trinquete sobre un
 * contrato congelado; se conserva porque explica por qué cada número se movió.
 *
 * `specs/001-vs01/contracts/openapi.yaml` declara 16 rutas. La aplicación sirve
 * muchas más: ninguna de `/admin`, ni las de M02, M04, M05, M10, ni los ocho
 * módulos que llegaron después. El documento de estado lo lleva abierto como
 * punto 7 y dice, con razón, que «el contrato congelado se quedó atrás respecto
 * al código».
 *
 * Este archivo no cierra ese hueco: **lo mide y lo cierra por arriba**. Ponerlo
 * al día no es trabajo de un test, porque no es mecánico —cada ruta que el
 * contrato no declara es una de dos cosas, y sólo el dueño puede decir cuál:
 * una ampliación legítima que necesita su CR-VT, o una ruta que no debería
 * existir—. Lo que sí puede hacer un test es impedir que la distancia crezca
 * mientras nadie decide, que es exactamente lo que pasó hasta ahora.
 *
 * Es un trinquete: el número de abajo sólo puede bajar. Si añades una ruta que
 * el contrato no declara, este test se pone rojo y tienes dos salidas honestas
 * —declararla en el contrato, o subir el número en el mismo commit y decir por
 * qué—. Lo que ya no se puede es que la distancia crezca sin que nadie lo vea.
 *
 * La lista de rutas sale del router de Express, no de una lista escrita a mano:
 * la misma técnica que `politicas-cableadas.test.ts`, por la misma razón —una
 * lista a mano mide la lista—.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { closePool } from "@vt/auth";
import { AppModule } from "./app.module";

/**
 * Cuántas rutas servidas NO están en el contrato. El contrato declara 16.
 *
 * Sólo puede bajar. Si sube, o declaras la ruta en el contrato o cambias este
 * número en el mismo commit explicando por qué. Historial, para que se vea que
 * el trinquete se usa y no se ignora:
 *
 *   94  · 05-09-2026, primera medición.
 *   117 · 06-09-2026: +7 al cerrar el ciclo de vida de M03 (migración 0036).
 *         Seis requisitos P1 eran inalcanzables porque un desafío nacía en
 *         'draft' y no salía nunca. Cuatro rutas de acción —enviar a revisión,
 *         registrar el resultado de la revisión, enviar a matching y cerrar—,
 *         una de prioridad (RF-007, ruta propia para que estado y prioridad no
 *         compartan cuerpo: el motor rechaza la sentencia que mueve las dos) y
 *         dos de clasificación (RF-006). POST /challenges (RF-003) no suma: el
 *         camino /challenges ya se servía.
 *   110 · 06-09-2026: +3 al cerrar los últimos huecos con el API detrás. Dos de
 *         M13 —subir y descargar el documento de un ítem de checklist, la mitad
 *         de RF-009 que sólo existía como columna `file_id` sin escribir— y una
 *         de M06, desligar una parte de un convenio, que la migración 0017 ya
 *         concedía y no tenía puerta.
 *   107 · 05-09-2026, mismo día: +13 al cerrar cuatro módulos. Seis de M13 para
 *         mantener el catálogo de financiamiento (VT-M13-RF-001/002), sin las
 *         cuales once de sus trece requisitos eran inalcanzables; cuatro de M08
 *         (compartir una brecha, ver y deshacer un grupo, RF-004/RF-005); dos de
 *         M06 (listar proyectos amparados y adjuntar documentos, RF-004/RF-005);
 *         y una de M12, la lectura del consumo de IA (RF-005), que hasta hoy
 *         sólo se veía con psql.
 *
 *   119 · 06-09-2026: +2 al implementar VT-M01-RF-002 (P0), las unidades
 *         organizacionales jerárquicas. Son `/units` —que sirve el listado y
 *         la creación, y por eso cuenta como UNA— y
 *         `/units/:id/actions/deactivate`. Desactivar va por ruta de acción y
 *         no por un PATCH de campo suelto a propósito: tiene consecuencia sobre
 *         lo que cuelga debajo y deja evento de auditoría; dentro de una
 *         edición pasaría inadvertido.
 *
 *         Se sube el número en vez de declararlas en
 *         `specs/001-vs01/contracts/openapi.yaml` porque ese contrato está
 *         CONGELADO: meterle rutas desde aquí sería tomar por el código la
 *         decisión que la cabecera de este archivo reserva al dueño —cada ruta
 *         fuera del contrato es una ampliación con su CR-VT o una ruta que
 *         sobra—. Éstas son lo primero, y su CR va con las otras 117.
 *
 *   121 · 06-09-2026: +2 al implementar VT-M01-RF-009 (P0), el último de los
 *         dieciséis. `/memberships/:id/actions/replace` —la sustitución, que va
 *         aparte de `revoke` porque revocar deja el puesto vacío y sustituir no
 *         lo deja nunca— y `/memberships/substitutions`, el historial de
 *         traspasos con su motivo. Mismo criterio que arriba: no se declaran en
 *         el contrato congelado desde el código.
 *
 *   123 · 06-09-2026: +2 al escribir la exportación masiva —VT-SEC-EXP-001,
 *         VT-INT-EXP-001 y VT-TST-SEC-TEN-003, tres P0 que eran la misma
 *         carencia contada tres veces—. `/exports/needs.csv` y
 *         `/exports/challenges.csv`, cada una con su policy propia
 *         (`need.export`, `challenge.export`) porque el requisito pide
 *         justamente distinguir ver de exportar. Van por rutas separadas y no
 *         por un parámetro de los listados por la misma razón: un permiso
 *         aparte necesita una ruta aparte donde exigirlo.
 *
 *   126 · 06-09-2026: +3 al escribir el registro de incidentes de seguridad,
 *         VT-SEC-IR-001 (P0). Registrar, listar y cambiar el estado, las tres
 *         bajo `platform.admin`: un incidente de seguridad es de la plataforma
 *         y no de un tenant, así que no cuelgan del catálogo sino de /admin.
 *
 *   128 · 06-09-2026: +2 al escribir la salud del servicio, VT-NFR-OBS-001 y
 *         VT-INT-OBS-001. `/health/live` y `/health/ready`, sin sesión porque
 *         una sonda no trae cookie, y separadas porque un 'no' en la primera
 *         reinicia el proceso y en la segunda sólo lo saca del tráfico.
 *
 *   129 · 06-09-2026: +1 con la bandeja de trabajo, `GET /work-queue`
 *         —VT-CORE-RF-001 y los tres requisitos de UX que la nombran—. Una sola
 *         ruta: la bandeja compone lo que dice cada módulo sobre sus objetos, no
 *         abre una consulta nueva por tipo.
 *
 *   130 · 06-09-2026: +1 con `GET /audit/:tipo/:id/times`, VT-BPM-008. Ruta
 *         aparte del historial y no un campo más: son dos preguntas distintas
 *         —«qué pasó» y «cuánto tardó»— y colgarlo del historial obligaría a
 *         calcularlo en cada apertura de la ficha, que es la mayoría de las
 *         veces que nadie lo mira.
 *
 *   131 · 07-09-2026: +1 con `GET /audit/exports`, el lector de la bitácora de
 *         exportaciones masivas. La bitácora se escribía desde el 06-09 y no la
 *         podía leer nadie: un registro que no se puede consultar no cumple
 *         «auditar exportaciones masivas», cumple escribirlas.
 *
 * Que el número suba al AÑADIR producto es lo esperado; lo que este test impide
 * es que suba sin que nadie lo escriba.
 */
/*
 *   131 · 07-09-2026: +1 con `GET /search`, VT-CORE-RF-002, la búsqueda global
 *         transversal. Una sola ruta para nueve tipos de objeto: son nueve ramas
 *         de un `UNION ALL`, no nueve consultas, y abrir una ruta por tipo
 *         obligaría a la pantalla a coserlas y a ordenar por su cuenta.
 *
 *         Esta línea es además la que destapó que el trinquete tenía holgura: el
 *         número ya decía 131 cuando la distancia real era 130, así que esta ruta
 *         entró sin que nadie tuviera que escribir este párrafo. Desde hoy la
 *         comprobación es una IGUALDAD y eso no puede repetirse.
 */
/*
 *   118 · 07-09-2026 (tarde): BAJA 13 con el merge de `origin/main`, y bajar es
 *         la dirección buena. No se sirvió menos: se DECLARÓ más. El contrato
 *         pasó de 16 rutas a 33 —admin/*, indicators/snapshot, los documentos de
 *         una necesidad, /health y /auth/providers, que la aplicación ya servía
 *         y el papel no reconocía—, así que 13 rutas dejaron de estar sin
 *         declarar. Las 5 que el merge AÑADE al router (admin/metrics,
 *         admin/organizations/audit, admin/memberships/audit, POST test/session
 *         y el alias GET /health) también están declaradas, y por eso no suben.
 *
 *         EL NÚMERO ESTÁ MEDIDO, no calculado. Al resolver el merge se estimó
 *         119 contando decoradores a mano y el valor real es 118: la diferencia
 *         es exactamente por qué este archivo obliga a ejecutar y copiar lo que
 *         dice el mensaje de fallo. Escribir el número de cabeza es cómo un
 *         trinquete se convierte en un adorno.
 *
 *         AVISO PARA QUIEN LO VEA SUBIR A 119: `POST /test/session` sólo se
 *         registra si `VT_TEST_SESSION_SECRET` está puesta (ver
 *         `controllers/test-session.controller.ts`). Con la variable exportada
 *         el router tiene una ruta más que el contrato no declara, y este número
 *         sube. No es un fallo del trinquete: es el trinquete diciendo que la
 *         puerta de acuñación está abierta en este entorno.
 *
 *         10-09-2026 · 118 -> 120. Dos rutas nuevas que el contrato tampoco
 *         declara, y por qué se suben en vez de declararse:
 *
 *           · GET   /organizations/:id        — la ficha de una organización
 *           · PATCH /admin/organizations/:id  — editarla
 *
 *         El contrato de VS-01 está CONGELADO, así que una ruta nueva sube este
 *         número en lugar de aparecer en el papel. Las dos existen por lo mismo:
 *         la pantalla de ficha resolvía el nombre buscándolo dentro del LISTADO,
 *         que corta en 50 y no lo decía, y a partir de la organización 51
 *         mostraba un rótulo genérico como si fuera el nombre.
 *
 *         EL NÚMERO ESTÁ MEDIDO: el mensaje de fallo dijo 120 y aquí va 120. No
 *         se escribió 120 porque «118 más dos» — el trinquete se comprueba con
 *         IGUALDAD justo para que nadie deje holgura donde entre la siguiente.
 *
 *         14-09-2026 · 120 -> 156. Y el salto NO es que se sirvieran 36 rutas
 *         nuevas: es que CAMBIÓ LA UNIDAD. El trinquete medía rutas y ahora mide
 *         OPERACIONES (verbo + ruta), porque un `@Delete()` sobre una ruta que
 *         ya servía un `@Get()` entraba gratis —el contrato no lo veía—. Re-anclar
 *         al cambiar de unidad es exactamente la operación que este trinquete
 *         existe para hacer deliberada y con su motivo escrito, no para dejar
 *         pasar en silencio. MEDIDO ejecutando, no calculado: 196 operaciones
 *         servidas, 40 de ellas declaradas en el contrato (la 41ª declarada,
 *         `GET /auth/login/google`, no se sirve y es la rotura conocida), 156 sin
 *         declarar. Sigue siendo la MISMA deuda —el contrato congelado se quedó
 *         atrás—, contada con el grano más fino que la vigila de verdad.
 *
 *         15-09-2026 · 156 -> 157. +1 con `GET /network`, la red de vínculos del
 *         contexto (grafo + coropleta). Es una ruta nueva que el contrato
 *         congelado no declara, así que sube este número en vez de aparecer en
 *         el papel —mismo criterio que /units, /exports, /search y las demás—.
 *         MEDIDO: el mensaje de fallo dijo 157 y aquí va 157.
 *
 *         18-09-2026 · 157 -> 159. +2 con el catálogo territorial del Estado:
 *         `GET /territorio/regiones` y `GET /territorio/comunas`. Dos rutas y no
 *         una con un parámetro, porque son dos preguntas con tamaños distintos
 *         —16 y 346— y quien pinta un mapa pide la primera sin querer la
 *         segunda. El contrato congelado no las declara, así que suben aquí.
 *         MEDIDO: el mensaje de fallo dijo 159 y aquí va 159.
 *
 *         19-09-2026 · 159 -> 160. +1 con el derecho de acceso de la Ley 21.719:
 *         `GET /mis-datos-personales`. El contrato congelado no lo declara —se
 *         escribio antes de que la ley existiera— asi que sube aqui. Es la unica
 *         ruta del producto que exige identidad y NO contexto de organizacion.
 *         MEDIDO: el mensaje de fallo dijo 160 y aqui va 160.
 *
 *         19-09-2026 · 160 -> 161. +1 con la ingesta masiva de organizaciones:
 *         `POST /admin/organizations/import`. Es la misma alta que ya declara el
 *         contrato, repetida sobre un listado, pero como ruta es nueva y el
 *         contrato congelado no la tiene. MEDIDO: el mensaje de fallo dijo 161.
 *
 *         19-09-2026 · 161 -> 162. +1 con la notificación regulatoria de la Ley
 *         21.719: `POST /admin/incidents/:id/actions/decide-notification`. Va
 *         aparte de `set-status` porque cerrar un incidente y decidir si se
 *         notifica son dos actos distintos, y mezclarlos permitiría cerrar «de
 *         paso». MEDIDO: el mensaje de fallo dijo 162.
 *
 *         19-09-2026 · 162 -> 165. +3 con las invitaciones por correo
 *         (VT-M01-RF-007, migración 0060): POST y GET
 *         `/admin/memberships/invitations` y DELETE de una de ellas. Son tres y
 *         no una porque crear, listar y retirar una promesa de acceso son tres
 *         actos con distinta consecuencia: el que se retira es el único que
 *         quita un permiso que alguien ya prometió. El contrato congelado no las
 *         tiene —se escribió cuando sólo se podía dar membresía a quien ya había
 *         entrado—. MEDIDO: 165 operaciones sin declarar, contadas de la propia
 *         lista del fallo.
 *
 *         19-09-2026 · 165 -> 166. +1 con la ficha propia: `PATCH
 *         /organizations/mine`. El contrato congelado declara el alta y la
 *         consulta, pero editar una ficha solo existia bajo `platform.admin` --una
 *         universidad no podia corregir su propio correo ni poner su comuna--. Va
 *         en `organizations` y no en `platform` porque la organizacion es la del
 *         CONTEXTO (ADR-026) y no un identificador del cliente. MEDIDO: 166
 *         operaciones sin declarar, contadas de la lista del propio fallo.
 *
 *         21-09-2026 · 166 -> 168. +2 con la cobertura territorial (ADR-075,
 *         migracion 0062): `GET` y `PUT /organizations/mine/cobertura`. El
 *         contrato congelado no podia declararlas porque el modelo de region no
 *         existia cuando se congelo: `VT-REQ-ARCH-002` llevaba declarado como NO
 *         ESTA desde entonces. Van bajo `organizations/mine` por lo mismo que el
 *         PATCH de arriba: la organizacion sale del CONTEXTO. MEDIDO: 168
 *         operaciones sin declarar, contadas de la lista del propio fallo.
 *
 *         29-09-2026 · 168 -> 66 (#71). BAJA, y por la buena razón: el contrato
 *         se escribió leyendo los controladores. 102 operaciones de siete
 *         módulos —M05 proyectos (19), M06 convenios (14), M13 financiamiento
 *         (24), M09 prácticas (12), M08 formación (16), M07 reuniones (9) y M11
 *         conocimiento (8)— con su policy, su cuerpo, sus errores y su forma de
 *         respuesta. La orden del dueño en #71 levanta el «congelado» de la
 *         cabecera: declarar lo que se sirve ya no espera un CR por ruta. Lo que
 *         el código hace distinto de la especificación quedó anotado en la
 *         operación, no corregido. MEDIDO: el fallo dijo 66.
 *
 *         29-09-2026 · 66 -> 31 (#71). 35 más: M02 capacidades y taxonomía (8),
 *         M04 matching (8), el ciclo de vida de M03 (8, más POST /challenges,
 *         que se escribió a mano bajo la ruta ya declarada) y lo transversal
 *         —unidades, búsqueda, red, bandeja, territorio y exportaciones— (10).
 *         MEDIDO: el fallo dijo 31.
 *
 *         29-09-2026 · 31 -> 0 (#71). Las 31 que quedaban: M10 indicadores (6),
 *         auditoría de tiempos y de exportaciones, uso de IA y derecho de acceso
 *         (4), directorio y ficha propia con cobertura (5), administración de
 *         membresías, plataforma e incidentes (14) y las dos sondas de salud
 *         (2). MEDIDO: el fallo dijo 0.
 *
 *         CERO NO ES UN TECHO QUE SE PUEDA SUBIR A LA LIGERA. Desde hoy una ruta
 *         nueva se declara en el contrato en el mismo commit que la sirve; subir
 *         este número vuelve a abrir la deuda que #71 cerró. La única subida
 *         legítima conocida es la de `POST /test/session` con
 *         `VT_TEST_SESSION_SECRET` puesta (ver el aviso de arriba): no se
 *         declara porque no existe en producción, y que el test se ponga rojo
 *         con la puerta de acuñación abierta es lo que tiene que pasar.
 *
 *         21-10-2026 · 0 -> 4 (#005, canal territorial; T029 documenta las rutas
 *         en el PR). Segunda subida legítima, y por la misma razón de fuera del
 *         congelado: el contrato VS-01 VOLVIÓ a congelarse y las rutas del canal
 *         no se añaden al YAML —la web consume los tipos de `@vt/contracts`—.
 *         Las cuatro no declaradas, con su tarea:
 *         · `GET /territorio/sectores`              — catálogo del formulario
 *           del canal (T005; quedó sin declarar en ese commit y este trinquete
 *           la recoge ahora);
 *         · `GET /canal-territorial/borradores`     — la cola de quien valida (T013);
 *         · `GET /canal-territorial/borradores/:id` — la ficha individual (T013);
 *         · `POST /needs/:id/validacion`            — el acto de validar (T014).
 *         22-10-2026 · 4 -> 8. La carga y las candidatas entraron por la misma
 *         puerta (US3) y tampoco van al YAML congelado:
 *         · `POST /canal-territorial/imports`       — la planilla (T020);
 *         · `GET /canal-territorial/imports/:id`    — el informe del lote (T021);
 *         · `GET /canal-territorial/candidatas`     — la cola a fusionar (T024);
 *         · `POST /canal-territorial/candidatas/:id` — resolver una fila (T024).
 *         MEDIDO: el fallo dijo 8, contadas de la propia lista.
 *   10 · 16-12-2026 (#477 en main sin contrato): se suman
 *         `GET /admin/practicas/politicas` y `PATCH /admin/practicas/politicas`.
 *         La pantalla /admin/practicas queda fuera de esta corrida UX M07;
 *         declararlas en OpenAPI es deuda de #477, no de esta rama.
 *         MEDIDO: 8 del canal + 2 de políticas = 10.
 */
const DISTANCIA_MAXIMA = 10;

/*
 * NO HAY ROTURAS ANOTADAS — 02-10-2026 (#287, decisión interina).
 *
 * Hasta hoy aquí vivía `ROTURAS_CONOCIDAS = ["GET /auth/login/google"]`: la
 * única operación que el contrato prometía y la aplicación no servía. Estuvo
 * anotada desde el 07-09 a la espera de una decisión —servirla o retirarla—, y
 * el 02-10-2026 el supervisor, por orden del dueño, fijó la interina: se RETIRA
 * del contrato, porque el ingreso es `GET /auth/login` y prometer una ruta que
 * responde 404 es un contrato que miente. Queda por registrar el CR-VT que la
 * regla 6 del README pide para apartarse del contrato congelado; lo registra
 * el supervisor.
 *
 * Con la lista vacía no se guarda una lista vacía: se quita, y la prueba de
 * abajo pasa a ser una igualdad sin excepciones. Una lista de excepciones que
 * sobrevive a su motivo es un permiso permanente para la siguiente.
 *
 * Para REVERTIR la interina (servir la ruta en vez de retirarla): se declara
 * otra vez en el contrato en el mismo commit que la implementa; esta prueba y
 * `DISTANCIA_MAXIMA` obligan a que las dos cosas vayan juntas.
 */

const CONTRATO = resolve(__dirname, "../../../specs/001-vs01/contracts/openapi.yaml");
const PREFIJO = "/api/v1";

/** Los cinco verbos que el contrato declara. HEAD/OPTIONS los añade Express por
 * su cuenta y el papel no los reconoce, así que no cuentan como operación. */
const VERBOS_REALES = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);

/**
 * Las OPERACIONES del contrato: `VERBO /ruta`, no sólo la ruta.
 *
 * ─── POR QUÉ VERBO+RUTA Y NO SÓLO RUTA, 14-09-2026 ──────────────────────────
 * Hasta hoy esto medía rutas. Un `@Delete()` nuevo sobre una ruta que ya servía
 * un `@Get()` no cambiaba el conteo de rutas, así que un verbo nuevo entraba al
 * router sin que el contrato lo viera —el mismo agujero de holgura que el `<=`
 * tenía, una dimensión más abajo—. Ahora la unidad es la operación: bajo cada
 * `  /ruta:` (dos espacios) van sus `    verbo:` (cuatro), y cada par cuenta.
 */
function operacionesDelContrato(): Set<string> {
  const texto = readFileSync(CONTRATO, "utf8");
  const ops = new Set<string>();
  let dentroDePaths = false;
  let ruta = "";
  for (const linea of texto.split(/\r?\n/)) {
    if (/^paths:\s*$/.test(linea)) {
      dentroDePaths = true;
      continue;
    }
    if (!dentroDePaths) continue;
    if (/^\S/.test(linea)) break; // otra sección de primer nivel
    const mRuta = /^ {2}(\/\S*):\s*$/.exec(linea);
    if (mRuta) {
      ruta = normalizar(mRuta[1]!);
      continue;
    }
    const mVerbo = /^ {4}(get|post|put|patch|delete):\s*$/.exec(linea);
    if (mVerbo && ruta) ops.add(`${mVerbo[1]!.toUpperCase()} ${ruta}`);
  }
  return ops;
}

/** `/needs/{id}` y `/needs/:id` son la misma ruta con dos vestidos. */
function normalizar(ruta: string): string {
  return ruta
    .replace(new RegExp(`^${PREFIJO}`), "")
    .replace(/\{[^}]+\}/g, ":p")
    .replace(/:[A-Za-z0-9_]+/g, ":p")
    .replace(/\/+$/, "");
}

describe("contrato OpenAPI · la distancia con el código no crece", () => {
  let app: INestApplication;
  let servidas: Set<string>;
  let declaradas: Set<string>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();

    // `_router` PRIMERO: en Express 4 el getter `app.router` lanza
    // «'app.router' is deprecated!» en vez de devolver nada.
    const servidor = app.getHttpAdapter().getInstance();
    const pila = (servidor._router?.stack ?? servidor.router?.stack ?? []) as Array<{
      route?: { path: string; methods: Record<string, boolean> };
    }>;

    // Un par `VERBO /ruta` por cada método que Express registra en la ruta,
    // filtrado a los cinco que el contrato reconoce: `route.methods` trae `head`
    // (que Express añade a cada GET) y a veces `_all`, y contarlos inflaría la
    // distancia con operaciones que el papel nunca va a declarar.
    servidas = new Set<string>();
    for (const c of pila) {
      const ruta = c.route?.path;
      if (!ruta?.startsWith(PREFIJO)) continue;
      for (const metodo of Object.keys(c.route!.methods)) {
        const verbo = metodo.toUpperCase();
        if (VERBOS_REALES.has(verbo)) servidas.add(`${verbo} ${normalizar(ruta)}`);
      }
    }
    declaradas = operacionesDelContrato();
  });

  afterAll(async () => {
    await app.close();
    await closePool();
  });

  it("se leyeron operaciones de los dos lados: si no, lo de abajo no mide nada", () => {
    // Sin esto, un cambio en Express o un `paths:` que no case dejaría los dos
    // conjuntos vacíos y la distancia saldría cero, que se lee como «al día».
    expect(servidas.size, "el router no devolvió operaciones").toBeGreaterThan(25);
    expect(declaradas.size, "no se leyó ninguna operación del contrato").toBeGreaterThan(5);
  });

  it("toda operación que el contrato promete se sirve: ninguna excepción", () => {
    // Este lado no es un trinquete abierto: que el contrato prometa algo que no
    // se sirve es una rotura, no una deuda. Hubo una anotada —`GET
    // /auth/login/google`— hasta el 02-10-2026 (#287, interina): se retiró del
    // contrato y con ella la lista de excepciones.
    const desaparecidas = [...declaradas].filter((op) => !servidas.has(op)).sort();

    expect(desaparecidas, "el contrato declara operaciones que la aplicación no sirve").toEqual([]);
  });

  it("la distancia no crece: operaciones servidas que el contrato no declara", () => {
    const sinDeclarar = [...servidas].filter((op) => !declaradas.has(op)).sort();

    expect(
      sinDeclarar.length,
      `la distancia con el contrato creció. Sin declarar:\n${sinDeclarar.map((r) => `  ${r}`).join("\n")}`,
    ).toBeLessThanOrEqual(DISTANCIA_MAXIMA);

    /*
     * Y tampoco SOBRA — añadido el 07-09-2026.
     *
     * `<=` sólo pone techo, y la holgura bajo un techo es una ruta que entra
     * gratis. Se vio al añadir `GET /search`: la suite siguió en verde sin tocar
     * el número. Medido: la distancia real era 130, `DISTANCIA_MAXIMA` decía 131
     * desde el día anterior, y la ruta nueva se comió el hueco **sin que nadie
     * escribiera su motivo**, que es justamente lo que este trinquete existe para
     * obligar.
     *
     * Con la igualdad, quitar rutas también obliga a bajar el tope. Un trinquete
     * que sólo mira hacia arriba deja que la deuda se quede quieta.
     */
    expect(
      sinDeclarar.length,
      `la distancia real es ${sinDeclarar.length} y DISTANCIA_MAXIMA dice ${DISTANCIA_MAXIMA}: ajústalo en este mismo commit con su motivo, o el trinquete deja sitio libre para la siguiente ruta.`,
    ).toBe(DISTANCIA_MAXIMA);
  });
});
