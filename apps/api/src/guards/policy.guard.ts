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
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import {
  TIPO_QUE_REGISTRA_NECESIDADES,
  TIPO_QUE_REGISTRA_CAPACIDADES,
  type RequestContext,
} from "@vt/contracts";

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
  "funding.view",
  "funding.manage",
  "agreement.view",
  "agreement.manage",
  "meeting.view",
  "meeting.manage",
  "indicator.view",
  "indicator.record",
  "match.view",
  "match.manage",
  "capability.view",
  "capability.create",
  "capability.update",
  "organization.view",
  // M01. La ficha de la PROPIA organizacion la mantiene quien la gestiona. Sin
  // esto, corregir un correo o poner la comuna que falta era una peticion al
  // dueno de la plataforma: a escala nacional, una cola de soporte con forma de
  // producto. Mismo criterio y mismo conjunto de roles que `unit.manage`.
  "organization.manage",
  // M01. La estructura interna la LEE cualquiera con contexto —hace falta para
  // saber a qué unidad pertenece algo—; administrarla es de quien gestiona.
  "unit.view",
  "unit.manage",
  "audit.view",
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
 * PROPUESTA operativa R-2 (gobernanza/OBJETIVO_SAAS.md R-2) — ratificable por
 * el dueño, primera diferenciación por rol del catálogo. NO es P-05 (no toca
 * visibilidad ST / admisibilidad / bandejas): decide únicamente QUIÉN
 * administra membresías de SU propia organización. Regla propuesta: los
 * gestores (institucional y regional) administran; `representante_empresarial`
 * no. Si el dueño decide otra matriz, este set es el único punto a tocar.
 */
const MEMBERSHIP_ADMIN_ROLES = ["gestor_institucional", "gestor_regional"] as const;

/**
 * ¿Recibe esta sesión el NOMBRE de quien actuó, en el historial? — #287.
 *
 * RATIFICADO POR EL PROPIETARIO el 06-10-2026, #287 (H-71-01). `audit.view`
 * la tiene cualquier rol con contexto, y el historial entregaba a todos
 * `person.full_name`, un dato personal (CL-2, `data/privacidad.md` §1). Desde
 * ahora el nombre es de quien ADMINISTRA:
 *
 *   · la organización: los mismos roles que administran sus membresías
 *     (`MEMBERSHIP_ADMIN_ROLES`), que ya ven quién es quién en esa pantalla, con
 *     membresía activa de verdad;
 *   · o la plataforma (`platformAdmin`), que es otro eje que el rol (LEARN-003).
 *
 * Para el resto el evento lleva el tipo de actor y su rol, sin nombre.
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
    (MEMBERSHIP_ADMIN_ROLES as readonly string[]).includes(ctx.role)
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
const NEED_CREATE_ROLES = ["representante_empresarial"] as const;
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
 * no es una empresa: se deniega.
 *
 * Segunda barrera, independiente (ADR-042): el disparador
 * `need_la_registra_una_empresa` de la 0085 rechaza el INSERT aunque este
 * guard fallara. PARA REVERTIR la decisión: quitar la comprobación de
 * `canActivate` y ese disparador.
 */
const NEED_CREATE_ORGANIZATION_KIND = TIPO_QUE_REGISTRA_NECESIDADES;

/**
 * `capability.create` y `capability.update` exigen el rol `gestor_institucional`
 * Y que la organización del contexto sea `universidad` — #330, decisión
 * interina I-4 del 07-10-2026 («el permiso se decide con rol y tipo de
 * organización atados»).
 *
 * Mismo patrón que `need.create` (#333): la universidad es la única que crea
 * y edita capacidades (regla del dueño del 05-10-2026).
 */
const CAPABILITY_MANAGE_ROLES = ["gestor_institucional"] as const;
const CAPABILITY_ORGANIZATION_KIND = TIPO_QUE_REGISTRA_CAPACIDADES;

/**
 * ¿El contexto es el de una EMPRESA? — para decir la verdad en el 403.
 *
 * Desde #333 (I-4) en una empresa el único rol es `representante_empresarial`,
 * que no está en `MEMBERSHIP_ADMIN_ROLES`, `EXPORT_ROLES`,
 * `ORGANIZATION_EXPORT_ROLES` ni `CHALLENGE_REVIEW_ROLES`. O sea que en una
 * empresa NADIE administra membresías, edita la ficha, ordena la estructura,
 * exporta ni revisa admisibilidad desde su cuenta. Eso NO se arregla aquí
 * ampliando roles: quién lo hace en una empresa es una decisión del dueño
 * (queda anotada en la entrega de #333), y lo más protector es dejarlo cerrado.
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
const CHALLENGE_REVIEW_ROLES = ["gestor_regional", "gestor_institucional"] as const;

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

  canActivate(context: ExecutionContext): boolean {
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
      // Descartado, y no por gusto: este `return true` está ANTES del filtro por
      // MEMBERSHIP_ADMIN_ROLES de más abajo, y en act-as `ctx.role` viene vacío
      // —no hay membresía—, así que la comprobación de rol nunca llegaría a
      // ejecutarse. Admitirlo convertía «consultar lo del tenant observado» en
      // «reescribir quién tiene acceso a él» sin que ningún rol lo respalde.
      // Quién lo mide: platform-admin.test.ts, caso (3), que fija el 403 estable
      // del modo soporte. Coste de descartarlo: cero — ninguna prueba de ninguna
      // de las dos ramas ejercita esa rama con membership.manage.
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

    // 3. Políticas que miran CUÁL rol es. Mensaje sin PII ni detalles internos.
    if (
      requiredPolicy === "membership.manage" &&
      !(MEMBERSHIP_ADMIN_ROLES as readonly string[]).includes(ctx.role)
    ) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message: enUnaEmpresa(ctx)
            ? `En una empresa las membresías no se administran desde tu cuenta: ${PIDESELO_A_PLATAFORMA}`
            : "Tu rol no permite administrar membresías.",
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

    // Mismo criterio que `membership.manage`, y por el mismo motivo: la
    // estructura interna de una institución la ordena quien la gestiona, no
    // quien registra necesidades desde una empresa. Sigue la PROPUESTA R-2, es
    // ratificable, y este set es el único punto a tocar si el dueño decide otra
    // matriz.
    if (
      requiredPolicy === "unit.manage" &&
      !(MEMBERSHIP_ADMIN_ROLES as readonly string[]).includes(ctx.role)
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

    // La ficha de la PROPIA organizacion: el mismo conjunto que `unit.manage` y el
    // mismo sitio para cambiarlo si el dueno ratifica otra matriz. La organizacion
    // la pone el contexto (ADR-026), nunca el cliente.
    if (
      requiredPolicy === "organization.manage" &&
      !(MEMBERSHIP_ADMIN_ROLES as readonly string[]).includes(ctx.role)
    ) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message: enUnaEmpresa(ctx)
            ? `En una empresa la ficha de la organización no se edita desde tu cuenta: ${PIDESELO_A_PLATAFORMA}`
            : "Tu rol no permite editar la ficha de la organización.",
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

    // #333: el rol encaja, pero la organización del contexto no es una empresa.
    // Es el caso de una membresía anterior a la regla (I-4). El mensaje dice qué
    // pasó y qué hacer, sin nombrar tipos internos ni códigos.
    if (
      requiredPolicy === "need.create" &&
      ctx.organizationKind !== NEED_CREATE_ORGANIZATION_KIND
    ) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message:
            "Las necesidades las registra una empresa, y la organización con la que estás trabajando no lo es. " +
            "Si representas a una empresa, cambia a ese contexto desde la barra superior; " +
            "si todavía no tienes acceso a ella, pídeselo a quien administra la plataforma.",
          correlationId,
        },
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
      !(CHALLENGE_REVIEW_ROLES as readonly string[]).includes(ctx.role)
    ) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message: enUnaEmpresa(ctx)
            ? "La admisibilidad de un desafío la revisa la Secretaría Técnica, no la empresa que lo registra. Envíalo a revisión y espera su respuesta."
            : "La revisión de admisibilidad corresponde a quien gestiona, no a quien registra el desafío.",
          correlationId,
        },
      });
    }

    // #330: capability.create y capability.update exigen gestor_institucional
    // Y que la organización del contexto sea una universidad (I-4).
    if (
      (requiredPolicy === "capability.create" || requiredPolicy === "capability.update") &&
      !(CAPABILITY_MANAGE_ROLES as readonly string[]).includes(ctx.role)
    ) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message:
            "El registro y edición de capacidades corresponde a las universidades (gestor institucional). Tu rol no permite gestionar capacidades.",
          correlationId,
        },
      });
    }

    if (
      (requiredPolicy === "capability.create" || requiredPolicy === "capability.update") &&
      ctx.organizationKind !== CAPABILITY_ORGANIZATION_KIND
    ) {
      throw new ForbiddenException({
        error: {
          code: "VT_AUTH_FORBIDDEN",
          message:
            "Las capacidades las registra y mantiene una universidad, y la organización con la que estás trabajando no lo es. " +
            "Si perteneces a una universidad, cambia a ese contexto desde la barra superior; " +
            "si todavía no tienes acceso a ella, pídeselo a quien administra la plataforma.",
          correlationId,
        },
      });
    }

    return true;
  }
}
