/**
 * Guard de política de acceso — ADR-068, T-07.
 * Especificación: VT-SEC-API-001, VT-IAM-RF-011, VT-ES-0015.
 *
 * VT-M01-RF-005 (P0) «aplicar denegación por defecto» es lo que hace este
 * guard, y por eso está aquí y no en cada servicio: ninguna operación de
 * dominio llega al servicio sin identidad y sin contexto activo válido. No se
 * permite salvo que se demuestre; ADR-027 regla 1.
 *
 * Evalúa sobre `req.context` (inyectado por RequestContextMiddleware desde la
 * cookie de sesión — jamás del cliente, ADR-026):
 *   1. Sin identidad → 401 VT_AUTH_REQUIRED.
 *   2. Policy de dominio sin contexto activo válido → 403 VT_CONTEXT_INVALID.
 *
 * Destil C1 Brief L35–37 / data/roles.md §1 (R-1b):
 *   need.create  → solo `representante_empresarial` (la industria registra)
 *                  Y en una organización `kind = 'empresa'` (#333, I-4).
 *   need.update  → industria (edita su borrador) y `gestor_institucional` (estructura).
 *   need.convert → mismos que update (en SU org; RLS).
 *   need.view    → cualquier membresía activa del catálogo.
 * P-05 intacta: no hay visibilidad ST ni bandeja de admisibilidad.
 * Un contexto con rol fuera de catálogo es inválido (CHECK 0004).
 *
 * El aislamiento por organización lo garantiza RLS (0003, ADR-042); este guard
 * garantiza que ninguna operación de dominio llegue al servicio sin contexto.
 */
import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  NotFoundException,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { esOrganismoDelEstado } from "../common/actor";
import { consultar } from "../db/pool";
import { MENSAJE_ESTADO_NO_REGISTRA_MEDICIONES, MENSAJE_NO_OBSERVA } from "../common/quien-observa";
import { type RequestContext } from "@vt/contracts";
import {
  impedimentoParaMantenerCapacidades,
  mensajeDeNoMantenerCapacidades,
} from "../common/quien-mantiene-capacidades";
import {
  ROLES_QUE_REVISAN_ADMISIBILIDAD,
  mensajeDeRolQueNoRevisaAdmisibilidad,
} from "../common/quien-decide-admisibilidad";
import {
  impedimentoParaGestionarElMatching,
  mensajeDeNoGestionarElMatching,
} from "../common/quien-gestiona-el-matching";

export const REQUIRE_POLICY = "vt:policy";

/** Declara la política exigida por un handler: `@RequirePolicy("need.create")`. */
export const RequirePolicy = (policy: DomainPolicy) => SetMetadata(REQUIRE_POLICY, policy);

/**
 * Marca de handler: «esta LECTURA también la hace quien administra la
 * plataforma, aunque no tenga contexto de organización».
 *
 * Es para catálogos COMUNES —tablas sin `organization_id`— cuya escritura ya es
 * de plataforma (`platform.admin`, que no exige contexto, #286) y cuya lectura
 * lleva una policy de dominio porque también la usa cualquier membresía. Sin la
 * marca, quien administra la plataforma sin organización elegida podía crear y
 * trasladar nodos de la taxonomía y no podía listarlos: 403 VT_CONTEXT_INVALID
 * en `GET /capability-taxonomy`, medido el 02-10-2026.
 *
 * Va en el HANDLER y no en la policy a propósito: `capability.view` también
 * protege `GET /capabilities`, que sí es de inquilino. Una excepción en la
 * policy habría abierto las dos.
 *
 * Lo que NO hace: no da nada a quien no administra la plataforma (sigue
 * necesitando contexto), ni fija inquilino. El handler que la lleve tiene que
 * leer por `enPlataforma` cuando no hay contexto, no por `withTenantContext`.
 */
export const LECTURA_DE_PLATAFORMA = "vt:lectura-de-plataforma";
export const TambienLeePlataforma = () => SetMetadata(LECTURA_DE_PLATAFORMA, true);

/** Políticas de dominio VS-01: exigen contexto de organización activo. */
const DOMAIN_POLICIES = [
  "need.create",
  "need.view",
  "need.update",
  "need.convert",
  // #005 (FR-007, Q2=A): admitir, pedir antecedentes, archivar y fijar la
  // visibilidad de un borrador del canal. Lo decide el MANDATO (canal_validador,
  // 0122), no el rol: la revisión la hace la organización con mandato vigente.
  "need.validate",
  // VT-INT-EXP-001 (P0), «distinguir permiso de visualización de permiso de
  // exportación masiva». Es una policy aparte y no un parámetro de need.view
  // justamente porque el requisito pide que se puedan separar: ver una ficha
  // deja a la persona dentro del sistema, bajar el catálogo entero saca una
  // copia que ya vive fuera, sin RLS, sin sesión que caduque y sin membresía
  // que revocar.
  "need.export",
  // La portabilidad de la organización: NO es un catálogo más, es la copia
  // completa de todo lo que el sistema guarda de un cliente. Va como policy
  // propia y con un conjunto de roles propio por la misma razón por la que
  // `need.export` es distinta de `need.view`, sólo que un grado más arriba:
  // exportar un catálogo saca una lista; esto saca la institución entera.
  "organization.export",
  "challenge.view",
  "challenge.create",
  "challenge.export",
  // M03 · P-05. Revisar la admisibilidad no es crear: la hace quien gestiona,
  // no quien registra el desafío.
  "challenge.review",
  // M05. El spec congelado NO define una matriz de roles para proyectos, asi
  // que aqui no se inventa: caen en el caso general -contexto activo con
  // membresia real-, igual que need.view y challenge.view. Cuando el dueno
  // decida quien formula y quien solo consulta, este es el unico punto a tocar.
  "project.view",
  "project.create",
  "project.update",
  // Directorio de organizaciones: caso general -contexto activo con membresia
  // real-. No lleva matriz de roles porque el spec congelado no la define.
  // M11. `publish` va aparte de `manage` a proposito: hoy las tiene la misma
  // membresia, pero el dia que el dueno decida «publica solo direccion» se toca
  // un set de roles y no diez rutas.
  // M08.
  "training.view",
  "training.manage",
  "knowledge.view",
  "knowledge.manage",
  "knowledge.publish",
  "internship.view",
  "internship.manage",
  "internship.apply",
  // M07 Oleada B · B1: carreras y cupos de la universidad (D25).
  "internship.supply.manage",
  // M07 Oleada B · B2: inscripción de estudiantes (D25).
  "internship.students.manage",
  // M07 Oleada B · B3: plantillas/rúbricas (sólo univ.) e informes (ambas partes).
  "internship.templates.manage",
  "internship.reports.write",
  "funding.view",
  "funding.manage",
  "agreement.view",
  "agreement.manage",
  "meeting.view",
  "meeting.manage",
  "indicator.view",
  "indicator.record",
  "match.view",
  // #353 (L-214): gestionar el matching —buscar compatibles, proponer, lista
  // corta, descartar, invitar, caducar— es de la Secretaría Técnica: rol
  // `gestor_regional` en una organización `operador`. Ver
  // `common/quien-gestiona-el-matching` y la 0100, que es la autoridad.
  "match.manage",
  // #353. RESPONDER una invitación va aparte de gestionar, a propósito: la
  // responde la organización INVITADA (#343, I-19), que suele ser una
  // universidad y a veces la propia empresa dueña (la Secretaría Técnica la
  // invitó por una capacidad suya, #352 H1). No lleva conjunto de roles: el
  // servicio decide por DE QUIÉN es la invitación (403 a quien invita a otra
  // organización, I-19) y la base por el alcance de invitación (0089).
  "match.respond",
  // #331 (0116, I-10 e I-34). VER los procesos de la región observada —sólo
  // recuentos suprimidos, sin candidatos ni textos— es del gobierno regional:
  // un organismo del Estado con el rol de su tipo (aquí) y con la relación de
  // observación vigente (en el servicio, que la lee en la base). No es
  // `match.view`: ésa la tiene cualquier membresía, y lo que cada una lee lo
  // recorta la base por su organización; ésta abre una vía ajena.
  "regional.observe",
  // #332 (I-11, 07-10-2026; relación de la 0112, #355): la analítica AGREGADA
  // DEL TERRITORIO —la comparación entre organizaciones de M10 y el conteo
  // territorial de `/network/by-region`— es del gobierno regional y de quien
  // administra la plataforma, siempre con k = 5. `indicator.view` sigue dando
  // las cifras de la PROPIA organización a cualquier membresía (I-1): ésta es
  // la otra mitad de I-11, la vista que cruza organizaciones. Igual que
  // `regional.observe` (#331): aquí sólo se exige ser organismo del Estado con
  // el rol de su tipo (o plataforma); la relación vigente la comprueba el
  // servicio en la base, con la misma frase del 403.
  "regional.analytics.view",
  "capability.view",
  "capability.create",
  "capability.update",
  "organization.view",
  // M01. La ficha y la cobertura de la organización del contexto. Hasta #342
  // las mantenía quien la gestionaba («sin esto, corregir un correo era una
  // petición al dueño de la plataforma»). El dueño decidió lo contrario el
  // 07-10-2026 (L-196): la mantiene la administración de la plataforma. Ver
  // `ROLES_DE_ORGANIZACION_QUE_ADMINISTRAN`.
  "organization.manage",
  // M01. La estructura interna la LEE cualquiera con contexto —hace falta para
  // saber a qué unidad pertenece algo—; administrarla es de quien gestiona.
  "unit.view",
  "unit.manage",
  "audit.view",
  // #342 (L-196). LEER quiénes integran la organización del contexto va aparte
  // de administrarlas, por lo mismo que `need.export` va aparte de `need.view`:
  // son dos permisos que desde el 07-10-2026 tienen dueños distintos. Sin esta
  // policy, quitarle la administración a un gestor le quitaba también la lista,
  // y dejaba de saber con quién comparte la organización.
  "membership.view",
  "membership.manage",
  "platform.admin",
] as const;
/**
 * Politicas SOBRE UNO MISMO: exigen identidad y NADA MAS.
 *
 * Son la tercera clase, y hacen falta porque las otras dos no sirven para esto.
 * `DOMAIN_POLICIES` exige contexto activo con membresia real; `PLATFORM_POLICIES`
 * exige administrar la plataforma. El derecho de una persona a sus propios datos
 * (Ley 21.719, ARCOP) no depende de ninguna de las dos cosas:
 *
 *   · Alguien que entro y todavia no eligio organizacion tiene el derecho.
 *   · Alguien a quien le REVOCARON la membresia sigue teniendolo —y es justo
 *     entonces cuando es mas probable que lo ejerza—.
 *
 * Exigir contexto activo habria convertido un derecho en un privilegio de quien
 * esta dentro de una institucion. Y no llevarlas a ninguna clase tampoco era
 * opcion: `canActivate` empieza con `if (!requiredPolicy) return true`, asi que
 * un handler SIN policy queda abierto del todo, ni siquiera pide sesion.
 *
 * Lo que NO habilitan: mirar los datos de OTRA persona. Eso no se resuelve con
 * una policy sino en el controlador, que toma la identidad de la sesion y nunca
 * de un parametro.
 */
const SELF_POLICIES = ["self.data.view"] as const;

export type DomainPolicy =
  | (typeof DOMAIN_POLICIES)[number]
  | (typeof SELF_POLICIES)[number];

/** Operaciones de plataforma: no exigen membresía ni tenant (C-16). */
const PLATFORM_POLICIES = ["platform.admin"] as const;

/**
 * QUÉ ROLES DE ORGANIZACIÓN ADMINISTRAN SU ORGANIZACIÓN: NINGUNO — #342.
 *
 * DECISIÓN DEL DUEÑO del 07-10-2026 (L-196,
 * `gobernanza/DECISIONES_DUENO_2026-10-07.md`): «nadie puede administrar o auto
 * administrar su organización; ese rol y acción sólo queda disponible para la
 * administración». Dar, cambiar el rol, revocar o reactivar una membresía,
 * invitar, sustituir a quien ocupa un puesto y editar la ficha o la cobertura
 * de la organización son de la administración de la plataforma, y de nadie más.
 *
 * Hasta #342 esta lista se llamaba `MEMBERSHIP_ADMIN_ROLES` y decía
 * `gestor_institucional` y `gestor_regional` (PROPUESTA R-2, que nunca llegó a
 * ratificarse). Con ella un gestor regional daba ese mismo rol a personas
 * ajenas a su organización, que es la primera mitad de #342.
 *
 * La lista se CONSERVA, vacía, a propósito: es el único punto a tocar si el
 * dueño decide otra matriz, y deja escrito que la respuesta es «ninguno» y no
 * «se nos olvidó preguntar». La autoridad que sí administra es otro eje que el
 * rol (LEARN-003): `ctx.platformAdmin`, que el servidor resuelve contra
 * `platform_admin` en cada petición. Ver `administraLaOrganizacion`.
 *
 * Quién lo mide: `administrar-es-de-plataforma-http.test.ts`. Reponer aquí un
 * rol lo pone en rojo.
 */
const ROLES_DE_ORGANIZACION_QUE_ADMINISTRAN: readonly string[] = [];

/**
 * ¿Administra esta sesión la organización de su contexto? — #342 (L-196).
 *
 * Se llama DESPUÉS de comprobar el contexto activo, así que las dos preguntas
 * van por separado (LEARN-003): CUÁL organización la contesta el contexto —una
 * membresía real en ella, que pone el servidor (ADR-026)— y CON QUÉ autoridad,
 * la capacidad de plataforma. Ninguna sustituye a la otra:
 *
 *   · Un rol de organización, el que sea, no administra: 403.
 *   · Quien administra la plataforma SIN contexto no llega aquí: recibe
 *     VT_CONTEXT_INVALID, porque estas rutas trabajan sobre la organización del
 *     contexto y sin ella no hay sobre qué. La plataforma coloca a una persona
 *     en CUALQUIER organización por `platform.admin`
 *     (`POST /admin/persons/:id/actions/assign-organization`).
 *   · El modo soporte (act-as) sigue sin dar esto: la rama de más abajo sólo
 *     deja consultar. Hoy además es inalcanzable —`act-as` responde 403 desde
 *     el 05-09-2026 y `vt_session_contexto_coherente` (0004) no admite
 *     organización sin membresía—, así que abrirla aquí sería conceder una
 *     escritura que nadie puede probar por HTTP.
 */
const administraLaOrganizacion = (ctx: RequestContext): boolean =>
  ctx.platformAdmin === true || ROLES_DE_ORGANIZACION_QUE_ADMINISTRAN.includes(ctx.role);

/**
 * Quién LEE la lista de quienes integran la organización del contexto
 * (`membership.view`, `GET /admin/memberships`) — #342, decisión INTERINA.
 *
 * L-196 retira ADMINISTRAR; no dice nada de leer. Se decide lo más protector
 * que no deje a nadie sin saber con quién comparte la organización: la lista la
 * siguen leyendo los mismos dos roles que la leían hasta #342, y quien
 * administra la plataforma. NO se abre a `representante_empresarial`: nunca la
 * leyó, y abrirla sería estrenar una lectura de nombres de personas
 * (`person.full_name`, CL-2) que nadie pidió. Consecuencia que ya existía y
 * sigue: en una empresa nadie la lee desde su cuenta.
 *
 * A qué organizaciones pertenece UNA MISMA persona no pasa por aquí: es
 * `GET /contexts`, sin policy, para cualquier sesión.
 *
 * Las otras dos lecturas del mantenedor —invitaciones pendientes (llevan el
 * correo de quien aún no entra) y el historial de sustituciones— y el buscador
 * global de personas se quedan en `membership.manage`: existen para administrar
 * y ninguna hace falta para saber con quién se comparte la organización.
 *
 * PARA REVERTIR: quitar un rol de aquí lo deja sin la lista; añadir
 * `representante_empresarial` se la abre.
 */
const MEMBERSHIP_VIEW_ROLES = ["gestor_institucional", "gestor_regional"] as const;

/**
 * Quién ordena la estructura interna (`unit.manage`). SIN CAMBIO en #342.
 *
 * Compartía conjunto con las membresías. Que L-196 alcance a las unidades es
 * lectura de un agente, no una decisión del dueño («a confirmar», en
 * `DECISIONES_DUENO_2026-10-07.md`): se le da su propia lista para que retirar
 * la administración de membresías no la arrastre, y sigue siendo la PROPUESTA
 * R-2 ratificable. Si el dueño confirma que también es de plataforma, este set
 * es el único punto a tocar.
 */
const UNIT_ADMIN_ROLES = ["gestor_institucional", "gestor_regional"] as const;

/**
 * ¿Recibe esta sesión el NOMBRE de quien actuó, en el historial? — #287.
 *
 * RATIFICADO POR EL PROPIETARIO el 06-10-2026, #287 (H-71-01). `audit.view`
 * la tiene cualquier rol con contexto, y el historial entregaba a todos
 * `person.full_name`, un dato personal (CL-2, `data/privacidad.md` §1). Desde
 * entonces el nombre es de:
 *
 *   · los roles que ya ven quién es quién en la lista de membresías de su
 *     organización (`MEMBERSHIP_VIEW_ROLES`), con membresía activa de verdad;
 *   · o la plataforma (`platformAdmin`), que es otro eje que el rol (LEARN-003).
 *
 * Para el resto el evento lleva el tipo de actor y su rol, sin nombre.
 *
 * #342 NO CAMBIA A QUIÉN SE LE DA. La ratificación de #287 decía «los mismos
 * roles que administran sus membresías»; esos roles ya no administran (L-196),
 * pero siguen leyendo la lista con los nombres, que era el motivo. Si el dueño
 * quiere que el nombre sea sólo de plataforma, es decidirlo: no se deduce de
 * L-196.
 *
 * Vive aquí, junto a los conjuntos de roles, para que haya UN sitio que tocar
 * si el dueño decide otra matriz. PARA REVERTIRLA a «todos ven el nombre»: que
 * devuelva `true`. Para retirarlo del todo (opción A de la issue): `false`.
 */
export function verNombreDelActor(ctx: RequestContext): boolean {
  if (ctx.platformAdmin) return true;
  return (
    Boolean(ctx.organizationId) &&
    Boolean(ctx.membershipId) &&
    (MEMBERSHIP_VIEW_ROLES as readonly string[]).includes(ctx.role)
  );
}

/**
 * Quién puede EXPORTAR — VT-INT-EXP-001 (P0).
 *
 * Los gestores sí; «representante_empresarial» no. El requisito pide distinguir
 * ver de exportar, y una distinción que se la conceda a todos los que ya ven no
 * distingue nada: sería la misma policy con otro nombre.
 *
 * El criterio es el mismo que en membership.manage y sale del mismo sitio: la
 * industria REGISTRA lo suyo (C1 Brief L35-37, data/roles.md §1), la
 * universidad ESTRUCTURA el catálogo. Sacar una copia completa del catálogo es
 * un acto de quien lo administra.
 *
 * Es PROPUESTA operativa, ratificable como R-2, y este set es el único punto a
 * tocar si el dueño decide otra matriz. Lo que NO es negociable en código es
 * que exista el punto: hoy la exportación tiene dónde restringirse.
 */
const EXPORT_ROLES = ["gestor_institucional", "gestor_regional"] as const;

/**
 * Quién puede llevarse la organización ENTERA. Sólo `gestor_institucional`, y
 * es a propósito más estrecho que `EXPORT_ROLES`.
 *
 * El costo de que esté mal, en las dos direcciones, que es lo que decide:
 * si sobra alguien en la lista, una copia completa de una institución llega a
 * manos que no debían tenerla y eso no se deshace --el archivo ya vive fuera,
 * sin RLS, sin sesión que caduque y sin membresía que revocar--. Si falta
 * alguien, recibe un 403, lo dice, y ampliar esta línea cuesta un commit.
 *
 * `gestor_regional` queda fuera de momento por eso y no porque se haya medido
 * que no le corresponde: es una decisión conservadora tomada sin respuesta del
 * dueño, y queda escrita aquí para que se pueda revisar en un sitio.
 */
const ORGANIZATION_EXPORT_ROLES = ["gestor_institucional"] as const;

/**
 * R-1b — DESTIL, no propuesta (C1 Brief WF01-WF10 L35-37; data/roles.md §1;
 * data/preguntas-negocio.md Q-E1: «la necesidad es de la empresa»):
 * el INGRESO corresponde a la industria; la universidad ESTRUCTURA (WF-06/07)
 * pero no origina; la ST (gestor_regional) es contexto/home — admisibilidad
 * es el siguiente incremento, no una policy inventada aquí.
 */
/**
 * #005 (0120/0122): el alta la registra una empresa o una organización
 * territorial, y el rol de cada una es el de su tipo. Este gate sólo descarta
 * roles que no registran necesidades en NINGÚN tipo (gestor institucional);
 * cuál de los dos tipos registra lo decide el chequeo de tipo de abajo, igual
 * que la base con el disparador. Antes sólo entraba el representante: con el
 * quinto tipo, el gestor regional de una territorial también ingresa.
 */
const NEED_CREATE_ROLES = ["representante_empresarial", "gestor_regional"] as const;
/**
 * `need.create` mira además el TIPO de la organización del contexto — #333,
 * decisión interina I-4 del 07-10-2026 («el permiso se decide con rol y tipo
 * de organización atados»).
 *
 * El rol solo no bastaba. Medido el 07-10-2026: había membresías activas
 * `representante_empresarial` en una organización `universidad` (una en la
 * base local y una en la copia de producción), y con ellas una universidad veía
 * «Registrar necesidad» y este guard le aceptaba el alta. La 0085 impide crear
 * membresías así, pero NO corrige las que ya existen: por eso la pregunta se
 * hace aquí a la organización y no sólo a la membresía.
 *
 * `ctx.organizationKind` lo lee el servidor de `organization.kind` al resolver
 * la sesión (session.store.ts); jamás viene del cliente (ADR-026). Si falta,
 * no es ninguna de las dos: se deniega.
 *
 * #005 (canal territorial, 0118/0120): el alta la registra una empresa O una
 * organización territorial — el quinto tipo entra al catálogo con su rol y el
 * disparador del alta admite los mismos dos. Esta lista es la primera
 * barrera; la segunda es el disparador `need_la_registra_una_empresa`, que
 * admite exactamente los mismos tipos.
 *
 * Segunda barrera, independiente (ADR-042): el disparador
 * `need_la_registra_una_empresa` de la 0085 rechaza el INSERT aunque este
 * guard fallara. PARA REVERTIR la decisión: quitar la comprobación de
 * `canActivate` y ese disparador.
 */
const NEED_CREATE_ORGANIZATION_KINDS = ["empresa", "territorial"] as const;

/*
 * `capability.create` y `capability.update` exigen el rol `gestor_institucional`
 * Y que la organización del contexto sea `universidad` — #330, decisión
 * interina I-4 del 07-10-2026 («el permiso se decide con rol y tipo de
 * organización atados»). Mismo patrón que `need.create` (#333).
 *
 * La lista de roles y el tipo NO se declaran aquí: están en
 * `common/quien-mantiene-capacidades`, que es de donde los lee también la
 * proyección de `capability.service` (H-1 de #344).
 */

/**
 * ¿El contexto es el de una EMPRESA? — para decir la verdad en el 403.
 *
 * Desde #333 (I-4) en una empresa el único rol es `representante_empresarial`,
 * que no está en `UNIT_ADMIN_ROLES`, `EXPORT_ROLES`,
 * `ORGANIZATION_EXPORT_ROLES` ni `CHALLENGE_REVIEW_ROLES`. O sea que en una
 * empresa NADIE ordena la estructura, exporta ni revisa admisibilidad desde su
 * cuenta. Eso NO se arregla aquí ampliando roles: quién lo hace en una empresa
 * es una decisión del dueño (queda anotada en la entrega de #333), y lo más
 * protector es dejarlo cerrado.
 *
 * Las membresías y la ficha dejaron de ser un caso de empresa en #342: desde
 * L-196 no las administra ningún rol en NINGÚN tipo de organización, y su 403
 * dice lo mismo en todas (ver `administraLaOrganizacion`).
 *
 * Lo que sí se arregla es el mensaje. «Pídesela a un gestor institucional de tu
 * institución» manda a alguien que en una empresa no existe (hallazgo de QA del
 * 07-10-2026). Se dice lo que es verdad hoy: desde la cuenta de una empresa no
 * se hace, y se le pide a quien administra la plataforma.
 */
const enUnaEmpresa = (ctx: RequestContext): boolean => ctx.organizationKind === "empresa";
const PIDESELO_A_PLATAFORMA = "pídeselo a quien administra la plataforma.";
/** Industria edita su borrador; universidad estructura (C1 Brief L36). */
const NEED_UPDATE_ROLES = ["representante_empresarial", "gestor_institucional"] as const;

// M03 · P-05, decidido el 06-09-2026. `representante_empresarial` NO, porque
// sería admitir su propio desafío; los otros dos sí.
//
// Sobre `gestor_regional` —la Secretaría Técnica, que en el documento es quien
// revisa—: hasta el 02-10-2026 este comentario decía la verdad medida de
// entonces, «hoy no puede llegar», porque `challenge` tenía una sola política
// de RLS y la Secretaría Técnica no veía los desafíos de otra organización ni
// para leerlos. Una empresa enviaba su desafío a revisión y se quedaba ahí para
// siempre. La migración 0081 lo cierra: enviar a revisión comparte el desafío
// con la organización que revisa.
//
// DECISIÓN DEL DUEÑO, ratificada el 07-10-2026 (interina
// desde el 02-10-2026): revisa la organización `kind = 'operador'`
// (la Secretaría Técnica), con la misma región si ambas la declaran. Esa regla
// vive en la base (`vt_organizaciones_en_revision()`), no en este set: aquí
// sólo se dice qué ROL puede pulsar el botón. La revisión por otro
// `gestor_institucional` de la misma organización sigue existiendo y no cambia.
//
// Queda un límite que es decisión de producto: la regla de no autorrevisión va
// por IDENTIDAD, así que un desafío no lo revisa quien lo creó, tampoco desde
// la Secretaría Técnica. En el corpus sembrado le pasa a los desafíos que María
// crea en UnACh: ella es también la única persona de la Secretaría Técnica.
// Está anotado en DECISIONES_PENDIENTES.
//
// Esto NO sustituye al control del motor, lo dobla. Una regla de rol se esquiva
// cambiando de contexto —la identidad ...031 tiene dos membresías activas con
// roles distintos en la misma organización, medido—; el CHECK
// `challenge_revision_no_es_autorrevision` va por IDENTIDAD y no se esquiva.
//
// El conjunto y la frase del 403 viven en `common/quien-decide-admisibilidad`
// desde #350: la ficha del desafío pregunta lo mismo para decirle a la pantalla
// si quien mira puede decidir, y tiene que leer la misma lista y el mismo texto.
const CHALLENGE_REVIEW_ROLES = ROLES_QUE_REVISAN_ADMISIBILIDAD;

/** Catálogo canónico de membership.role (roles.md §1 = CHECK 0004). */
const ROLE_CATALOG = [
  "gestor_institucional",
  "gestor_regional",
  "representante_empresarial",
] as const;

@Injectable()
export class PolicyGuard implements CanActivate {
  // @Inject explícito: tsx/esbuild no emite design:paramtypes (igual que
  // RequestContextMiddleware con SessionService) — sin esto, reflector llega undefined.
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {}

  // boolean para las policies de contexto puro; Promise SÓLO en need.validate,
  // que consulta el mandato (canal_validador, 0122). Así las demás rutas —y sus
  // pruebas sincrónicas— no cambian de forma.
  canActivate(context: ExecutionContext): boolean | Promise<boolean> {
    const requiredPolicy = this.reflector.get<string>(REQUIRE_POLICY, context.getHandler());
    if (!requiredPolicy) return true; // Handler sin policy (auth/session/contexts operan pre-contexto)

    const req = context.switchToHttp().getRequest<{
      context?: RequestContext;
      correlationId?: string;
    }>();
    const ctx = req.context;
    const correlationId = req.correlationId || "";

    // 1. Identidad: sin sesión no hay evaluación posible.
    if (!ctx?.identityId) {
      throw new UnauthorizedException({
        error: {
          code: "VT_AUTH_REQUIRED",
          // Un solo texto para VT_AUTH_REQUIRED (#177): decia que paso y no
        // decia que hacer, y era el que recibia la mayor parte de la superficie.
        message: "Tu sesión no está activa. Vuelve a la pantalla de acceso.",
          correlationId,
        },
      });
    }

    /*
     * VT-SEC-IAM-001 (P0) — «aplicar default deny a las acciones no expresamente
     * autorizadas». Fail-closed: una policy que no está en el catálogo es un error
     * de configuración, no un permiso implícito.
     *
     * Y la cita lleva su letra pequeña, porque esta línea sola NO es default deny:
     * `canActivate` empieza con `if (!requiredPolicy) return true`, así que un
     * handler al que se le olvide `@RequirePolicy` queda abierto. La otra mitad del
     * requisito la sostiene `politicas-cableadas.test.ts`, que lee el metadato del
     * router REAL y exige que toda ruta declare la suya o esté en una lista de
     * excepciones con su motivo escrito. Las dos juntas son el default deny; una
     * sola, no.
     *
     * Hasta el 19-09-2026 este requisito P0 constaba como citado sin estarlo:
     * aparecía como ejemplo de formato en un comentario de `check-trazabilidad.mjs`.
     */
    if (
      !(DOMAIN_POLICIES as readonly string[]).includes(requiredPolicy) &&
      !(SELF_POLICIES as readonly string[]).includes(requiredPolicy)
    ) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message: "No tienes permiso para esta acción.",
          correlationId,
        },
      });
    }

    // C-16: capacidad de plataforma. No se finge un rol del catálogo.
    if ((PLATFORM_POLICIES as readonly string[]).includes(requiredPolicy)) {
      if (!ctx.platformAdmin) {
        throw new ForbiddenException({
          error: {
            code: "VT_AUTH_FORBIDDEN",
            message: "Esta acción es de quien administra la plataforma.",
            correlationId,
          },
        });
      }
      return true;
    }

    /*
     * Sobre uno mismo: la identidad ya se comprobo en el paso 1 y no hace falta
     * nada mas. Va DESPUES de plataforma y ANTES del contexto activo a
     * proposito: si fuera despues, una persona sin organizacion elegida —o a
     * quien acaban de revocar la membresia— recibiria VT_CONTEXT_INVALID al
     * pedir sus propios datos, y eso convierte un derecho en un privilegio.
     */
    if ((SELF_POLICIES as readonly string[]).includes(requiredPolicy)) {
      return true;
    }

    // Lectura de un catálogo común marcada en el handler: a quien administra la
    // plataforma le basta el puesto, igual que para escribirlo. Va ANTES del
    // contexto y del act-as: ninguno de los dos decide nada sobre una tabla que
    // no es de ninguna organización. Ver `TambienLeePlataforma`.
    if (
      ctx.platformAdmin &&
      this.reflector.get<boolean>(LECTURA_DE_PLATAFORMA, context.getHandler()) === true
    ) {
      return true;
    }

    // 2. Contexto activo con membresía real: organizationId + membershipId +
    //    rol del catálogo. Falta cualquiera → el contexto no habilita dominio.
    const hasActiveContext =
      Boolean(ctx.organizationId) &&
      Boolean(ctx.membershipId) &&
      (ROLE_CATALOG as readonly string[]).includes(ctx.role);

    // Act-as (C-16): org en sesión, sin membresía inventada. Solo lectura de
    // dominio del tenant observado. No origina ni muta (C-14 / CB-H1):
    // need.create exigiría representante_empresarial; no se finge ese rol.
    if (ctx.platformAdmin && ctx.organizationId && !hasActiveContext) {
      // Consultar lo del tenant observado, sí. LLEVÁRSELO, no: need.export y
      // challenge.export están deliberadamente FUERA de esta lista. Actuar como
      // una organización es una capacidad de soporte, y soporte que se descarga
      // el catálogo completo de un cliente es la fuga que VT-SEC-EXP-001 existe
      // para poder ver. Aquí ni siquiera llega a la bitácora: no ocurre.
      //
      // El merge del 07-09-2026 traía aquí un cuarto elemento, "membership.manage".
      // Descartado, y no por gusto: este `return true` está ANTES de la
      // comprobación de quién administra de más abajo, y en act-as `ctx.role`
      // viene vacío —no hay membresía—, así que nunca llegaría a ejecutarse.
      // Admitirlo convertía «consultar lo del tenant observado» en «reescribir
      // quién tiene acceso a él».
      // Quién lo mide: platform-admin.test.ts, caso (3), que fija el 403 estable
      // del modo soporte, y `policy.guard.administrar.test.ts`.
      //
      // #342 (L-196) NO LO ABRE, aunque ahora quien administra es justo la
      // plataforma. El modo soporte está cerrado por decisión del dueño del
      // 05-09-2026 (VT-US-0017 pide cinco condiciones y dos no existen) y una
      // sesión con organización y sin membresía no puede existir (CHECK
      // `vt_session_contexto_coherente`, 0004): añadir aquí `membership.manage`
      // sería una escritura concedida a un modo que nadie puede ejercitar por
      // HTTP, esperando al día en que act-as se abra «sólo para consultar».
      // Cuando se abra, quién escribe en él se decide entonces.
      const actAsRead: readonly string[] = ["need.view", "challenge.view", "audit.view"];
      if (actAsRead.includes(requiredPolicy)) {
        return true;
      }
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message:
            "Actuar como una organización permite consultar lo suyo, no registrar ni modificar. El ingreso lo hace un representante empresarial con membresía real.",
          correlationId,
        },
      });
    }

    if (!hasActiveContext) {
      throw new ForbiddenException({
        error: {
          code: "VT_CONTEXT_INVALID",
          message: "Activa un contexto para continuar.",
          correlationId,
        },
      });
    }

    // 3. Políticas que miran QUIÉN es. Mensaje sin PII ni detalles internos.
    //
    // #342 (L-196): administrar las membresías de una organización es de la
    // administración de la plataforma. El mensaje es el mismo en todo tipo de
    // organización —ya no hay ninguno donde un rol lo haga— y dice qué pasó y
    // a quién pedírselo.
    if (requiredPolicy === "membership.manage" && !administraLaOrganizacion(ctx)) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message:
            "Las membresías de una organización las administra la administración de la plataforma, " +
            "no la propia organización. Si hay que dar, cambiar o retirar un acceso, " +
            PIDESELO_A_PLATAFORMA,
          correlationId,
        },
      });
    }

    // #342, interina: leer quiénes integran la organización. Ver
    // `MEMBERSHIP_VIEW_ROLES`. La plataforma también la lee: quien administra
    // las membresías de una organización tiene que poder verlas.
    if (
      requiredPolicy === "membership.view" &&
      ctx.platformAdmin !== true &&
      !(MEMBERSHIP_VIEW_ROLES as readonly string[]).includes(ctx.role)
    ) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message: `Tu rol no permite consultar quiénes integran la organización: ${PIDESELO_A_PLATAFORMA}`,
          correlationId,
        },
      });
    }

    // VT-INT-EXP-001 (P0). Se evalúa junto a las demás policies que miran CUÁL
    // rol es, y no en el controlador, porque una regla en el controlador se
    // esquiva llamando al servicio por otra ruta.
    // La portabilidad, con su propia lista y su propio mensaje: decirle a quien
    // la pide «tu rol permite consultar el catálogo» sería contestar a otra
    // pregunta. Va aquí, junto a las demás, y no en el controlador, porque una
    // regla en el controlador se esquiva llamando al servicio por otra ruta.
    if (
      requiredPolicy === "organization.export" &&
      !(ORGANIZATION_EXPORT_ROLES as readonly string[]).includes(ctx.role)
    ) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message: enUnaEmpresa(ctx)
            ? `En una empresa la copia completa de la organización no se descarga desde tu cuenta: ${PIDESELO_A_PLATAFORMA}`
            : "Llevarse la copia completa de la organización corresponde a quien la " +
              "gestiona. Pídesela a un gestor institucional de tu institución.",
          correlationId,
        },
      });
    }

    if (
      (requiredPolicy === "need.export" || requiredPolicy === "challenge.export") &&
      !(EXPORT_ROLES as readonly string[]).includes(ctx.role)
    ) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message: enUnaEmpresa(ctx)
            ? `Tu rol permite consultar el catálogo, no exportarlo completo. En una empresa la exportación no se hace desde tu cuenta: ${PIDESELO_A_PLATAFORMA}`
            : "Tu rol permite consultar el catálogo, no exportarlo completo.",
          correlationId,
        },
      });
    }

    // La estructura interna de una institución la ordena quien la gestiona, no
    // quien registra necesidades desde una empresa. Sigue la PROPUESTA R-2, es
    // ratificable, y `UNIT_ADMIN_ROLES` es el único punto a tocar si el dueño
    // decide otra matriz. #342 no la toca: ver ese set.
    if (
      requiredPolicy === "unit.manage" &&
      !(UNIT_ADMIN_ROLES as readonly string[]).includes(ctx.role)
    ) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message: enUnaEmpresa(ctx)
            ? `En una empresa la estructura de la organización no se administra desde tu cuenta: ${PIDESELO_A_PLATAFORMA}`
            : "Tu rol no permite administrar la estructura de la organización.",
          correlationId,
        },
      });
    }

    // #342 (L-196): la ficha y la cobertura de la organización del contexto las
    // mantiene la administración de la plataforma, igual que sus membresías y
    // con la misma regla. La organización la pone el contexto (ADR-026), nunca
    // el cliente.
    if (requiredPolicy === "organization.manage" && !administraLaOrganizacion(ctx)) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message:
            "La ficha de una organización y su cobertura las mantiene la administración de la plataforma, " +
            "no la propia organización. Si hay un dato que corregir, " +
            PIDESELO_A_PLATAFORMA,
          correlationId,
        },
      });
    }

    if (
      requiredPolicy === "need.create" &&
      !(NEED_CREATE_ROLES as readonly string[]).includes(ctx.role)
    ) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message:
            "El ingreso de necesidades corresponde a la industria (representante empresarial de la empresa). Tu rol estructura las necesidades ya ingresadas.",
          correlationId,
        },
      });
    }

    // M07 Oleada B · D25: carreras, cupos, estudiantes y plantillas los
    // administra el gestor institucional de una universidad. El servicio
    // vuelve a exigir organizationKind = universidad (segunda barrera).
    if (
      (requiredPolicy === "internship.supply.manage" ||
        requiredPolicy === "internship.students.manage" ||
        requiredPolicy === "internship.templates.manage") &&
      ctx.role !== "gestor_institucional"
    ) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message:
            "Administrar la oferta universitaria, las inscripciones o las plantillas de informe " +
            "corresponde a quien gestiona la universidad. Cambia de contexto o pídeselo a un gestor institucional.",
          correlationId,
        },
      });
    }

    // B3 · D25: escribir/firmar informes lo hacen gestor univ. o representante
    // empresarial (insumo). El servicio acota plantilla y autoría.
    if (
      requiredPolicy === "internship.reports.write" &&
      ctx.role !== "gestor_institucional" &&
      ctx.role !== "representante_empresarial"
    ) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message:
            "Escribir o firmar un informe de práctica corresponde a quien gestiona la universidad " +
            "o a quien representa a la empresa anfitriona. Cambia de contexto o pídeselo a esa persona.",
          correlationId,
        },
      });
    }

    // #333: el rol encaja, pero la organización del contexto no registra
    // necesidades (no es empresa ni territorial). Es el caso de una membresía
    // anterior a la regla (I-4). El mensaje dice qué pasó y qué hacer, sin
    // nombrar tipos internos ni códigos.
    if (
      requiredPolicy === "need.create" &&
      !(NEED_CREATE_ORGANIZATION_KINDS as readonly string[]).includes(ctx.organizationKind ?? "")
    ) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message:
            "Las necesidades las registra una empresa o una organización territorial, y la organización con la que estás trabajando no lo es. " +
            "Si representas a una empresa o a una organización territorial, cambia a ese contexto desde la barra superior; " +
            "si todavía no tienes acceso a ella, pídeselo a quien administra la plataforma.",
          correlationId,
        },
      });
    }

    // #005 (FR-007, Q2=A): validar el canal es del mandato. La organización del
    // contexto tiene que tener una fila VIGENTE en canal_validador (0122) — en
    // el piloto, sólo UNACH-VCM. El mandato es dato, no código; la lectura cruza
    // inquilinos a propósito: la tabla no lleva RLS y el guard la consulta por la
    // conexión del pool, nunca con nada del cliente (ADR-026).
    //
    // Sin mandato la negación ES el 404 de «no existe», no un 403: es lo que
    // manda el contrato de validación del canal (validacion.md, FR-010 — «la
    // ruta de decisión es la que 404»), y T014 lo mide byte a byte contra el
    // 404 de una necesidad inexistente. Hasta el 20-10-2026 esto negaba con
    // 403 y su propio texto; ese cuerpo distinguía a quien preguntaba (decía
    // «tu organización no tiene el mandato»), que es justo lo que FR-010
    // prohíbe para la decisión. El guard sigue siendo la barrera: sin mandato
    // no se llega al servicio.
    if (requiredPolicy === "need.validate") {
      return consultar(
        `SELECT 1 AS uno FROM canal_validador WHERE organization_id = $1 AND vigente LIMIT 1`,
        [ctx.organizationId ?? ""],
      ).then((mandato) => {
        if (mandato.length === 0) {
          throw new NotFoundException({
            error: {
              code: "VT_NOT_FOUND",
              // EL MISMO cuerpo que `noExiste()` de need.service.ts: lo
              // indistinguible se construye con la misma pieza, no con dos
              // textos que «dicen lo mismo».
              message: "La necesidad no existe o no está disponible.",
              correlationId,
            },
          });
        }
        return true;
      });
    }

    if (
      (requiredPolicy === "need.update" ||
        requiredPolicy === "need.convert" ||
        requiredPolicy === "challenge.create") &&
      !(NEED_UPDATE_ROLES as readonly string[]).includes(ctx.role)
    ) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message:
            requiredPolicy === "challenge.create"
              ? "Tu rol no permite modificar este desafío."
              : "Tu rol no permite modificar esta necesidad.",
          correlationId,
        },
      });
    }

    if (
      requiredPolicy === "challenge.review" &&
      !CHALLENGE_REVIEW_ROLES.includes(ctx.role)
    ) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message: mensajeDeRolQueNoRevisaAdmisibilidad(ctx),
          correlationId,
        },
      });
    }

    // #353 (L-214): el matching lo gestiona la Secretaría Técnica. Rol y tipo
    // atados, con la regla y sus frases en `common/quien-gestiona-el-matching`,
    // que también lee la ficha del desafío (`matchingAccess`). La autoridad es
    // la base (0100): una empresa que llegara aquí sin este guard no escribe.
    if (requiredPolicy === "match.manage") {
      const impedimento = impedimentoParaGestionarElMatching(ctx);
      if (impedimento) {
        throw new ForbiddenException({
          error: {
            code: "VT_AUTH_FORBIDDEN",
            message: mensajeDeNoGestionarElMatching(ctx, impedimento),
            correlationId,
          },
        });
      }
    }

    // #331: los procesos de la región observada, sólo para un organismo del
    // Estado con el rol de su tipo. La relación vigente la exige el servicio
    // (vive en la base), con la misma frase.
    if (requiredPolicy === "regional.observe" && !esOrganismoDelEstado(ctx)) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message: MENSAJE_NO_OBSERVA,
          correlationId,
        },
      });
    }

    // #332 (I-11): la analítica agregada del territorio es del gobierno
    // regional o de quien administra la plataforma (otro eje que el rol,
    // LEARN-003). La relación vigente la exige el servicio (vive en la base),
    // con la misma frase que `regional.observe`.
    if (
      requiredPolicy === "regional.analytics.view" &&
      ctx.platformAdmin !== true &&
      !esOrganismoDelEstado(ctx)
    ) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message: MENSAJE_NO_OBSERVA,
          correlationId,
        },
      });
    }

    // #332 (6.4, propuesta I-35): un organismo del Estado observa las cifras y
    // no registra mediciones. Por TIPO de organización, con cualquier rol: el
    // gobierno regional con relación, CORFO o SERCOTEC, igual. Lo que registra
    // una organización es «lo suyo» (I-1), y una medición declarada por quien
    // observa el territorio entraría en la comparación como si fuera de otra.
    if (requiredPolicy === "indicator.record" && ctx.organizationKind === "estado") {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message: MENSAJE_ESTADO_NO_REGISTRA_MEDICIONES,
          correlationId,
        },
      });
    }

    // #330: capability.create y capability.update exigen gestor_institucional
    // Y que la organización del contexto sea una universidad (I-4). La regla y
    // sus dos frases viven en `common/quien-mantiene-capacidades`, porque la
    // proyección de una capacidad pregunta lo mismo para decirle a la pantalla
    // qué puede hacer quien mira (H-1 de #344): una sola fuente, un solo texto.
    if (requiredPolicy === "capability.create" || requiredPolicy === "capability.update") {
      const impedimento = impedimentoParaMantenerCapacidades(ctx);
      if (impedimento) {
        throw new ForbiddenException({
          error: {
            code: "VT_AUTH_FORBIDDEN",
            message: mensajeDeNoMantenerCapacidades(impedimento),
            correlationId,
          },
        });
      }
    }

    return true;
  }
}
