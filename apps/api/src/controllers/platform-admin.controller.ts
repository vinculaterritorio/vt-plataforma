/**
 * Capacidad de plataforma (C-16) — no es membership.role (roles.md §1).
 * Listar y mantener organizaciones, act-as (cerrado), personas on/off.
 *
 * AQUÍ NO SE OBTIENE LA CAPACIDAD (#346). Hasta el 08-10-2026 este controlador
 * servía `POST platform/actions/claim` —con `platform_admin` vacía, la primera
 * sesión que lo llamara se quedaba la plataforma— y `GET platform`, que le decía
 * a cualquier sesión si el puesto estaba libre. Orden del dueño del 07-10: «esto
 * jamás debe y puede ser un ofrecimiento real». Las dos rutas se retiraron, no
 * se deshabilitaron, y toda ruta de este controlador exige `platform.admin`.
 * El primer administrador nace por un otorgamiento pendiente que registra
 * operación (`tools/aprovisionar-cuenta`, `platform_admin_pendiente`) y que el
 * ingreso aplica con correo verificado. Lo vigila
 * `plataforma-sin-reclamo-http.test.ts`.
 *
 * VT-M01-RF-001 (P0) «crear y mantener organizaciones diferenciadas»: el
 * `POST organizations` de aquí es el único sitio donde nace una organización,
 * con su `kind` —lo que las diferencia— y dejando evento de auditoría. El
 * `organizationId` nace en el servidor, no en el cuerpo (ADR-026).
 */
import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  Req,
  HttpCode,
  Inject,
  ForbiddenException,
  NotFoundException,
  ConflictException,
  BadRequestException,
  Patch,
  Query,
} from "@nestjs/common";
import { Request } from "express";
import { SessionService, withPlatformContext, withPlatformScope, withTenantContext, withTx, type Tx } from "@vt/auth";
import { RequirePolicy } from "../guards/policy.guard";
import { MIN_NOMBRE_LEGAL_ORGANIZACION } from "@vt/contracts";
import { requireCtx, domainCtx } from "./support";
import { resolveIdentity } from "../db/identity.repository";
import { isUuid } from "../db/membership.repository";
import { registrarEvento } from "../modules/audit/audit.service";
import {
  contarSesionesAbiertas,
  createOrganization,
  existeComuna,
  updateOrganization,
  type FichaOrganizacion,
  isOrgKind,
  listOrganizations,
  listPersonsAll,
  organizationExists,
  setPersonDeactivated,
  personaExiste,
  asignarMembresia,
  identidadDePersona,
  findOrganization,
} from "../db/platform-admin.repository";
import { calculatePlatformMetrics, listOrganizationsAdmin, auditMemberships } from "../modules/admin/admin.service";
import { loadOidcConfig, OidcConfigError, type OidcConfig } from "../auth/oidc.config";
import { oidcIsLocalMock } from "../modules/auth/oidc.config";
import { entradaDeDesarrolloHabilitada } from "../auth/dev-login";
import { importarOrganizaciones } from "../modules/organizaciones/ingesta.service";
import { enPlataforma } from "./plataforma";
import {
  actualizarPoliticas,
  leerPoliticas,
  type PoliticaPatch,
} from "../modules/internships/politicas.service";
import {
  leerObservacion,
  otorgarObservacion,
  revocarObservacion,
  RechazoDeObservacion,
  type RelacionDeObservacion,
} from "../modules/observacion-regional/observacion-regional.service";
import {
  conLaReglaDeLaBase,
  exigirRolDelTipo,
  historiaQueAtaElTipo,
  mensajeTipoNoCambia,
  tipoDeLaOrganizacion,
} from "../common/rol-y-tipo";

/** Catalogo canonico (data/roles.md §1 = CHECK fisico de la migracion 0001). */
const ROLE_CATALOG = [
  "gestor_institucional",
  "gestor_regional",
  "representante_empresarial",
] as const;

const cid = (req: Request): string =>
  ((req as unknown as { correlationId?: string }).correlationId as string) || "";

// AQUI NO SE LEE LA COOKIE DE SESION.
//
// El merge del 07-09-2026 traia un `extractSid(req)` sobre `readSessionCookie`
// para que `act-as` pudiera llamar a `setActingOrganization(sid, id)`. Se
// descarta entero junto con esa rama: act-as responde 403 a proposito (ver el
// bloque largo dentro de `actAs`), asi que el unico consumidor del sid ya no
// existe. Quien necesite el contexto de la peticion usa `requireCtx(req)`, que
// lo toma del middleware; un controlador que vuelva a parsear la cabecera
// `cookie` por su cuenta es una segunda puerta a la sesion, y la sesion tiene
// una sola.
/**
 * ─── POSTURA DE SEGURIDAD ──────────────────────────────────────────────────
 *
 * `GET /admin/security` responde lo que el servidor PUEDE respaldar sobre cómo
 * se entra a este despliegue, y dice en voz alta lo que NO puede saber. Existe
 * porque la alternativa —una pantalla que afirme «MFA activo» porque alguien lo
 * escribió en una plantilla— es peor que no tener pantalla: convierte una
 * suposición en un hecho para quien la lee.
 *
 * El segundo factor NUNCA se afirma desde aquí. Esta plataforma no consulta la
 * API de gestión de ningún proveedor de identidad, así que sobre el segundo
 * factor sólo caben tres respuestas honestas —no aplica, no lo gestiono, no lo
 * puedo verificar— y son las que da `decidirSegundoFactor`.
 */

/** De qué depende el resto de la respuesta. */
export type ModoDeIdentidad = "mock" | "oidc" | "sin_configurar";

export interface BloqueDeSegundoFactor {
  estado: "no_aplicable" | "no_gestionable" | "no_verificable";
  titular: string;
  detalle: string;
  queHaceFalta: string;
}

/**
 * Función PURA: del modo y del emisor sale el bloque, sin tocar entorno ni base.
 * Se exporta para poder probar las cuatro ramas sin montar la aplicación ni
 * reescribir `process.env` a mitad de una suite.
 *
 * Los cuatro textos son la entrega, no un adorno. Están redactados para que
 * quien los lea sepa a quién preguntar; no se resumen ni se «mejoran» sin que
 * alguien decida qué se está afirmando de más.
 */
export function decidirSegundoFactor(
  modo: ModoDeIdentidad,
  emisor: string,
): BloqueDeSegundoFactor {
  if (modo === "sin_configurar") {
    return {
      estado: "no_aplicable",
      titular: "Sin proveedor de identidad configurado",
      detalle:
        "Faltan variables de configuración del proveedor, así que hoy nadie puede entrar por esa puerta. Mientras no las haya, la pregunta por el segundo factor no tiene respuesta que dar.",
      queHaceFalta:
        "Configurar las variables que faltan. Sus nombres están arriba; sus valores no se muestran aquí ni se piden por esta pantalla.",
    };
  }
  if (modo === "mock") {
    return {
      estado: "no_aplicable",
      titular: "Sin segundo factor: proveedor de pruebas",
      detalle:
        "Este entorno autentica contra un proveedor local de pruebas, no contra el proveedor de identidad real. No hay segundo factor, y no debe haberlo: este modo no existe en producción.",
      queHaceFalta:
        "Nada aquí. En producción el emisor es el proveedor de identidad real y este bloque cambia solo.",
    };
  }
  if (emisor === "accounts.google.com") {
    return {
      estado: "no_gestionable",
      titular: "Lo impone la cuenta de Google, no esta plataforma",
      detalle:
        "El emisor configurado es Google directo. El segundo factor lo decide cada persona en su cuenta de Google: VinculaTerritorio no puede exigirlo, no puede desactivarlo y no puede comprobar si lo tiene. Esta pantalla no te va a decir que está activo, porque no lo sabe.",
      queHaceFalta:
        "Exigir segundo factor a las cuentas privilegiadas (VT-SEC-IAM-003) requiere el tenant del proveedor de identidad, con Google como conexión social (ADR-069). Ese tenant es el bloqueo A6 y es una decisión humana pendiente; no se resuelve desde aquí.",
    };
  }
  return {
    estado: "no_verificable",
    titular: "Se configura en el proveedor; aquí no se puede afirmar",
    detalle:
      "El segundo factor se activa en el panel del proveedor de identidad. Esta plataforma no consulta su API de gestión, así que no puede afirmar ni negar que esté activo. No te fíes de esta pantalla para esa respuesta: compruébalo en el proveedor.",
    queHaceFalta:
      "Comprobarlo en el panel del proveedor, en la política de acceso del tenant. Si quieres que esta pantalla lo afirme, hace falta darle lectura a la API de gestión del proveedor, y eso es una decisión de alcance, no un ajuste.",
  };
}

/** Sólo el host: ni esquema, ni ruta, ni barra final. */
function soloHost(dominio: string): string {
  return dominio
    .trim()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");
}

/**
 * Transacción con el alcance de PLATAFORMA declarado — #263 (0075, ADR-077).
 *
 * Las lecturas de consola que cruzan organizaciones (directorio de personas
 * con sus membresías, métricas, auditoría de membresías) ya no ven
 * `membership` sin una autoridad. Ésta es la suya, y sólo va en rutas con
 * `@RequirePolicy("platform.admin")`. La identidad sale de la sesión
 * (`domainCtx`), y la base comprueba por su cuenta que esté en
 * `platform_admin` y habilitada: el guard y la política son dos barreras
 * independientes (ADR-042).
 */
async function comoPlataforma<T>(req: Request, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const ctx = await domainCtx(req);
  return withTx((tx) => withPlatformContext(tx, String(ctx.identityId), fn));
}

@Controller("admin")
export class PlatformAdminController {
  constructor(@Inject(SessionService) private readonly sessionService: SessionService) {}

  @Get("organizations")
  @RequirePolicy("platform.admin")
  async organizations() {
    return withTx(async (tx) => {
      const rows = await listOrganizations(tx);
      return rows.map((o) => ({
        organizationId: o.organizationId,
        organizationName: o.legalName,
        kind: o.kind,
      }));
    });
  }

  /**
   * Postura de seguridad del despliegue — lo que la pantalla `/admin/seguridad`
   * no tiene que inventarse.
   *
   * LO QUE NO SALE DE AQUÍ, Y NO ES NEGOCIABLE: ni `AUTH0_CLIENT_ID`, ni
   * `AUTH0_CLIENT_SECRET`, ni la URL completa del redirect, ni el valor de
   * ninguna otra variable de entorno, ni un correo, ni ningún otro dato
   * personal. Sólo el HOST del emisor y NOMBRES de variables.
   *
   * Esto está escrito aquí porque éste es el punto exacto donde, dentro de seis
   * meses, alguien va a proponer añadir «el clientId, que total es público».
   * No. Público no significa que esta ruta tenga que repartirlo: el clientId
   * identifica la aplicación registrada en el proveedor y, junto con el redirect
   * completo, es media receta para montar una pantalla de consentimiento que
   * parezca la nuestra. Una pantalla de administración que enumera credenciales
   * es una pantalla que hay que proteger dos veces. Si alguna vez hace falta
   * mostrarlo, se decide y se escribe por qué; no se cuela en un campo más.
   *
   * `emisor` es HOST y no URL por lo mismo: basta para saber contra qué se
   * autentica y no arrastra ni ruta ni parámetros.
   */
  @Get("security")
  @RequirePolicy("platform.admin")
  async security() {
    let config: OidcConfig | null = null;
    let faltan: string[] = [];
    try {
      config = loadOidcConfig();
    } catch (err) {
      // Sólo se traduce la falta de configuración. Cualquier otro error se
      // propaga: una pantalla de seguridad que se traga excepciones es una
      // pantalla que informa en verde mientras el defecto pasa.
      if (!(err instanceof OidcConfigError)) throw err;
      faltan = err.missing;
    }

    const modo: ModoDeIdentidad =
      config === null ? "sin_configurar" : oidcIsLocalMock() ? "mock" : "oidc";
    const emisor = config === null ? "" : soloHost(config.domain);

    // Los TTL de sesión y `cookieSecure` NO dependen de las variables que faltan,
    // pero `loadOidcConfig` aborta antes de leerlos. Se vuelve a llamar con
    // marcadores en las ausentes para leer SÓLO esos tres campos: así los valores
    // por defecto siguen viviendo en un único sitio en vez de copiarse aquí,
    // donde se desincronizarían en silencio. Ninguno de los marcadores sale en la
    // respuesta —los campos que los usarían están más arriba y valen "" o false—.
    const sesion =
      config ??
      loadOidcConfig({
        ...process.env,
        AUTH0_DOMAIN: "sin-configurar.invalid",
        AUTH0_CLIENT_ID: "sin-configurar",
        AUTH0_CLIENT_SECRET: "sin-configurar",
        APP_BASE_URL: "https://sin-configurar.invalid",
      });

    return {
      proveedorDeIdentidad: {
        modo,
        emisor,
        conexion: config === null ? "" : config.googleConnection,
        altaAutomatica: config === null ? false : config.allowJitProvisioning,
        faltan,
      },
      segundoFactor: decidirSegundoFactor(modo, emisor),
      sesion: {
        inactividadSegundos: sesion.sessionIdleTtlSeconds,
        absolutaSegundos: sesion.sessionAbsoluteTtlSeconds,
        // Literales porque `cookies.ts` los pone SIEMPRE, sin condición: la
        // cookie se construye con "HttpOnly" y "SameSite=Lax" fijos y no hay
        // rama que los quite. Leerlos de una variable sugeriría que se pueden
        // apagar desde fuera, y no se puede.
        cookieHttpOnly: true as const,
        cookieSameSite: "Lax" as const,
        cookieSecure: sesion.cookieSecure,
        abiertasAhora: await contarSesionesAbiertas(),
      },
      accesoDeDesarrollo: {
        // El MISMO predicado que abre la puerta, importado de donde vive. Dos
        // copias de una condición de seguridad se desincronizan, y este campo
        // existe justamente para que se vea si esa puerta está abierta.
        habilitado: entradaDeDesarrolloHabilitada(),
        variable: "AUTH_DEV_LOGIN" as const,
      },
    };
  }

  /**
   * Alta de tenant (R-3 residual). No siembra GORE/CORFO/SERCOTEC.
   * organizationId nace en servidor. No inventa membresía.
   */
  @Post("organizations")
  @HttpCode(201)
  @RequirePolicy("platform.admin")
  async createOrg(
    @Body() body: { legalName?: string; kind?: string; comunaCut?: string },
    @Req() req: Request,
  ) {
    const legalName = String(body?.legalName ?? "").trim();
    const kind = String(body?.kind ?? "").trim();
    if (legalName.length < MIN_NOMBRE_LEGAL_ORGANIZACION || legalName.length > 200) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message: `Indica el nombre legal de la organización (entre ${MIN_NOMBRE_LEGAL_ORGANIZACION} y 200 caracteres).`,
          correlationId: cid(req),
        },
      });
    }
    if (!isOrgKind(kind)) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message:
            "El tipo debe ser universidad, empresa, estado, operador o territorial. No se inventan roles.",
          correlationId: cid(req),
        },
      });
    }
    /*
     * La comuna es OPCIONAL y viene del catálogo del Estado (migración 0057).
     *
     * Opcional porque las organizaciones que ya existen no la tienen y obligar
     * aquí dejaría el alta rota para quien todavía no la sabe. Pero si viene,
     * tiene que ser una de las 346: se comprueba la forma aquí y la existencia
     * contra la tabla, para devolver un 400 que se entiende en vez del 500 que
     * daría la clave foránea —que también la cazaría, y le diría a quien rellena
     * el formulario que el producto está roto en vez de que se equivocó—.
     */
    const comunaCut = body?.comunaCut == null ? null : String(body.comunaCut).trim();
    if (comunaCut !== null && comunaCut !== "" && !/^\d{5}$/.test(comunaCut)) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message: "La comuna se identifica con su código territorial de 5 dígitos (CUT).",
          correlationId: cid(req),
        },
      });
    }

    const ctx = await domainCtx(req);
    return conLaReglaDeLaBase(() => withTx(async (tx) => {
      if (comunaCut) {
        if (!(await existeComuna(tx, comunaCut))) {
          throw new BadRequestException({
            error: {
              code: "VT_VALIDATION_FAILED",
              message: `No existe ninguna comuna con el código ${comunaCut}. Consulta /territorio/comunas.`,
              correlationId: cid(req),
            },
          });
        }
      }
      // 0113 (#388): el alta la escribe sólo el alcance de plataforma.
      const org = await withPlatformScope(tx, String(ctx.identityId), (t) =>
        createOrganization(t, {
          legalName,
          kind,
          comunaCut: comunaCut || null,
        }),
      );
      const auditCtx = { ...ctx, organizationId: org.organizationId };
      await registrarEvento(tx, auditCtx, {
        eventType: "OrganizationCreated",
        subjectType: "organization",
        subjectId: org.organizationId,
        detail: { organizationId: org.organizationId, kind },
      });
      return {
        organizationId: org.organizationId,
        organizationName: org.legalName,
        kind: org.kind,
        comunaCut: org.comunaCut ?? null,
      };
    }));
  }

  /**
   * `POST /admin/organizations/import` — dar de alta un listado entero.
   *
   * Vive junto al alta de una porque es la MISMA operación repetida: usa
   * `createOrganization` y `existeComuna`, las mismas del alta individual, para que
   * no haya dos definiciones de qué es una organización válida. El día que el alta
   * pida un campo más, la importación lo pedirá sola.
   *
   * ENSAYO POR DEFECTO. Sin `?aplicar=1` no escribe nada: lee, juzga e informa. El
   * motivo está en `ingesta.service.ts` y se resume en que aplicar por accidente
   * deja cientos de organizaciones que hay que borrar a mano.
   *
   * 200 y no 201 a propósito, incluso cuando crea: la respuesta es un INFORME, y
   * puede describir cero creaciones. Un 201 con «se crearon 0» es una contradicción
   * que quien automatice esto tendría que desenredar mirando el cuerpo.
   */
  @Post("organizations/import")
  @HttpCode(200)
  @RequirePolicy("platform.admin")
  async importarOrgs(
    @Body() body: { csv?: unknown },
    @Query("aplicar") aplicar: string | undefined,
    @Req() req: Request,
  ) {
    const csv = typeof body?.csv === "string" ? body.csv : null;
    if (csv === null) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message:
            "Manda el listado en el campo `csv`, como texto. La primera línea son " +
            "las cabeceras: nombre_legal, tipo y, si la sabes, cut.",
          correlationId: cid(req),
        },
      });
    }

    /*
     * Sólo `1` y `true` aplican. Cualquier otra cosa —incluido `?aplicar=0` y
     * `?aplicar=false`— se queda en ensayo. Es fail-closed: ante una duda sobre lo
     * que quiso decir quien llamó, la respuesta correcta es no escribir.
     */
    const escribir = aplicar === "1" || aplicar === "true";

    const ctx = await domainCtx(req);
    return conLaReglaDeLaBase(() => withTx(async (tx) => {
      // 0113 (#388): el alta la escribe sólo el alcance de plataforma.
      const informe = await withPlatformScope(tx, String(ctx.identityId), (t) =>
        importarOrganizaciones(t, csv, escribir),
      );
      /*
       * La bitácora se escribe AQUÍ y no dentro del servicio, y no es preferencia:
       * ADR-001 prohíbe que un módulo importe el interior de otro, y la puerta
       * rechazó la primera versión por `../audit/audit.service`. La lista de aristas
       * publicadas lleva trinquete —sólo puede bajar—, así que añadir una habría
       * gastado el presupuesto de acoplamiento del proyecto en una comodidad.
       *
       * Sigue siendo atómico: es la MISMA transacción que creó las organizaciones.
       * Y va un apunte POR organización, como en el alta de una en una: un solo
       * evento «se importaron 400» no responde «¿quién creó ésta y cuándo?», que es
       * la pregunta que se hace cuando algo va mal con una.
       */
      for (const v of informe.veredictos) {
        if (v.estado !== "nueva" || !v.organizationId) continue;
        await registrarEvento(
          tx,
          { ...ctx, organizationId: v.organizationId },
          {
            eventType: "OrganizationCreated",
            subjectType: "organization",
            subjectId: v.organizationId,
            /*
             * `origin` y no una clave nueva: `bitacora/detalle.ts` lleva lista blanca
             * y el primer intento metió `viaImportacion`, que rechazó con su motivo
             * —«lo que no se puede es colar un campo que nadie previó»—. `origin` ya
             * existe para esto, con la misma forma punteada que
             * `platform.assign-organization`.
             */
            detail: {
              organizationId: v.organizationId,
              kind: v.fila.tipo,
              origin: "platform.import-organizations",
            },
          },
        );
      }
      return informe;
    }));
  }

  /**
   * Edición de la ficha (10-09-2026). Vive AQUÍ y no en `/organizations` porque
   * aquí ya vivía el alta: escribir organizaciones es de `platform.admin`, y
   * repartir la escritura en dos sitios con dos permisos distintos es como se
   * acaba con una puerta que nadie revisó.
   *
   * Si esto tiene que abrirse al gestor de su propia organización, se abre
   * entonces y con su criterio: ensanchar después es fácil, estrechar no.
   *
   * PATCH y no PUT: llegan sólo los campos que cambian. Mandar la ficha entera
   * obligaría al cliente a leerla antes, y dos clientes a la vez se pisarían
   * los campos que ninguno tocó.
   */
  @Patch("organizations/:id")
  @RequirePolicy("platform.admin")
  async updateOrg(
    @Param("id") id: string,
    @Body() body: Record<string, unknown>,
    @Req() req: Request,
  ) {
    const malo: (message: string) => never = (message: string) => {
      throw new BadRequestException({
        error: { code: "VT_VALIDATION_FAILED", message, correlationId: cid(req) },
      });
    };

    /** Texto opcional: `null` borra el campo, ausente no lo toca. */
    const texto = (clave: string, max: number): string | null | undefined => {
      if (!(clave in body)) return undefined;
      const crudo = body[clave];
      if (crudo === null) return null;
      const v = String(crudo).trim();
      if (v.length === 0) return null;
      if (v.length > max) malo(`El campo «${clave}» no puede pasar de ${max} caracteres.`);
      return v;
    };

    // Se ponen SOLO las claves que llegaron. Con `exactOptionalPropertyTypes`
    // una clave presente con valor `undefined` NO es lo mismo que ausente, y
    // aquí la diferencia importa: ausente = no tocar, null = borrar.
    const ficha: FichaOrganizacion = {};
    for (const [clave, max] of [
      ["abbreviation", 32],
      ["region", 120],
      ["email", 254],
      ["website", 400],
      ["description", 2000],
    ] as const) {
      const v = texto(clave, max);
      if (v !== undefined) ficha[clave] = v;
    }

    if ("legalName" in body) {
      const v = String(body.legalName ?? "").trim();
      if (v.length < MIN_NOMBRE_LEGAL_ORGANIZACION || v.length > 200) {
        malo(`Indica el nombre legal de la organización (entre ${MIN_NOMBRE_LEGAL_ORGANIZACION} y 200 caracteres).`);
      }
      ficha.legalName = v;
    }
    if ("kind" in body) {
      const v = String(body.kind ?? "").trim();
      if (!isOrgKind(v)) {
        malo("El tipo debe ser universidad, empresa, estado, operador o territorial. No se inventan roles.");
      }
      ficha.kind = v;
    }
    // El correo se comprueba aquí Y en la base (organization_email_forma). Que
    // el CHECK exista no basta: sin esto el cliente recibiría un 500 del motor
    // en vez de una frase que explique qué escribió mal.
    if (typeof ficha.email === "string" && !/^[^@\s]+@[^@\s]+$/.test(ficha.email)) {
      malo("Ese correo no tiene forma de correo: falta la arroba o sobra un espacio.");
    }
    /*
     * #391 (I-32, migración 0115): la comuna es de AUTORIDAD, como la región, y
     * sólo la cambia la administración —aquí, con el alcance de plataforma—. La
     * leen la afinidad territorial del matching y el umbral del directorio. Hasta
     * #391 esta ruta la ignoraba en silencio aunque la pantalla de administración
     * la mandaba (X-01): «guardado» sobre algo que no se guardaba.
     */
    if ("comunaCut" in body) {
      const crudo = body.comunaCut;
      if (crudo === null || String(crudo).trim() === "") {
        ficha.comunaCut = null;
      } else {
        const cut = String(crudo).trim();
        if (!/^[0-9]{5}$/.test(cut)) {
          malo("La comuna se identifica con su código territorial de 5 dígitos (CUT). Consulta /territorio/comunas.");
        }
        ficha.comunaCut = cut;
      }
    }

    const ctx = await domainCtx(req);
    // `conLaReglaDeLaBase`: si el cambio de tipo llegara a la base sin la
    // pregunta de abajo, el rechazo del disparador de la 0085 sale como 409.
    return conLaReglaDeLaBase(() => withTx(async (tx) => {
      /*
       * #333 (I-4, hallazgo de QA): el TIPO no cambia mientras la organización
       * tenga membresías sin revocar o necesidades. Pasar una universidad a
       * empresa devolvía el alta de necesidades a su membresía antigua de
       * representante empresarial, y pasar una empresa a universidad dejaba a
       * todos sus miembros fuera de regla. Sólo se pregunta si el tipo CAMBIA:
       * editar el resto de la ficha, o mandar el mismo tipo, sigue igual.
       *
       * Se cuenta con el inquilino de ESA organización: `membership` y `need`
       * llevan RLS forzada y sin él darían 0 y 0. La organización es la de la
       * ruta, bajo `platform.admin`, igual que la auditoría de más abajo.
       */
      if (ficha.kind !== undefined) {
        const tipoActual = await tipoDeLaOrganizacion(tx, id);
        if (tipoActual !== null && tipoActual !== ficha.kind) {
          const { membresias, necesidades } = await withTenantContext(
            tx,
            { ...ctx, organizationId: id },
            (t) => historiaQueAtaElTipo(t, id),
          );
          if (membresias > 0 || necesidades > 0) {
            throw new ConflictException({
              error: {
                code: "VT_CONFLICT",
                message: mensajeTipoNoCambia(membresias, necesidades),
                correlationId: cid(req),
              },
            });
          }
        }
      }

      /*
       * La comuna, contra el catálogo ANTES de escribir: la clave foránea la
       * cazaría igual, pero como «error interno del servidor».
       */
      if (typeof ficha.comunaCut === "string" && !(await existeComuna(tx, ficha.comunaCut))) {
        malo(`No existe ninguna comuna con el código ${ficha.comunaCut}. Consulta /territorio/comunas.`);
      }

      // 0113 (#388) y 0115 (#391): nombre legal, tipo, región y comuna, sólo con
      // el alcance de plataforma.
      const org = await withPlatformScope(tx, String(ctx.identityId), (t) =>
        updateOrganization(t, id, ficha),
      );
      if (!org) {
        throw new NotFoundException({
          error: {
            code: "VT_NOT_FOUND",
            message: "Esa organización no está en el directorio.",
            correlationId: cid(req),
          },
        });
      }
      const auditCtx = { ...ctx, organizationId: org.organizationId };
      await registrarEvento(tx, auditCtx, {
        eventType: "OrganizationUpdated",
        subjectType: "organization",
        subjectId: org.organizationId,
        // `rowCount` es cuántos campos se tocaron. La bitácora no admite texto
        // libre (CLAVES_DE_DETALLE), así que NO se guardan los valores: para
        // eso está el estado, no el registro.
        detail: {
          organizationId: org.organizationId,
          kind: org.kind,
          rowCount: Object.values(ficha).filter((v) => v !== undefined).length,
        },
      });
      return {
        organizationId: org.organizationId,
        organizationName: org.legalName,
        kind: org.kind,
      };
    }));
  }

  /**
   * Actuar en una organización sin inventar membresía. Org resuelta en servidor.
   */
  @Post("organizations/:id/actions/act-as")
  @HttpCode(200)
  @RequirePolicy("platform.admin")
  async actAs(@Param("id") id: string, @Req() req: Request) {
    requireCtx(req);
    const exists = await withTx((tx) => organizationExists(tx, id));
    if (!exists) {
      throw new NotFoundException({
        error: {
          code: "VT_NOT_FOUND",
          message: "La organización no existe o no está disponible.",
          correlationId: cid(req),
        },
      });
    }
    // El modo soporte NO esta disponible, y responde diciendolo.
    //
    // Hasta el 05-09-2026 esta rama llamaba a setActingOrganization, que escribe
    // organization_id con active_membership_id en NULL: exactamente lo que
    // prohibe el CHECK vt_session_contexto_coherente (migracion 0004). El
    // resultado era un 500 con el SQL de PostgreSQL dentro del mensaje, contra
    // B3 s32, y etiquetado VT_CONFLICT, que es codigo de 409.
    //
    // Antes de eso "funcionaba" escribiendo en la tabla `session` -la que el
    // middleware NO lee- y calculando la respuesta sobre el contexto mutado en
    // memoria. Devolvia 200 sin que la sesion real cambiara nunca. Sobre eso se
    // firmo "act-as verificado": la rama de act-as del guard jamas se ejercio.
    //
    // POR QUE NO SE ABRE AHORA. VT-US-0017 enumera CINCO condiciones para el
    // acceso de soporte y dos no se pueden entregar hoy: la aprobacion de un
    // segundo responsable es imposible -el reclamo, retirado en #346, solo permitia
    // que existiera UN administrador de plataforma- y la notificacion a la organizacion
    // afectada no existe. Entregar tres de cinco es recortar un P0 de seguridad
    // congelado, y eso exige CR-VT. Decision del dueno, 05-09-2026: cerrar a
    // proposito en vez de abrir a medias.
    //
    // Se deniega DESPUES de comprobar que la organizacion existe, para no
    // convertir esta ruta en un oraculo de que organizaciones hay.
    throw new ForbiddenException({
      error: {
        code: "VT_AUTH_FORBIDDEN",
        message:
          "El modo soporte no está disponible todavía. Para operar en otra " +
          "organización hace falta una membresía en ella: se asigna desde el " +
          "directorio de personas de Administración.",
        correlationId: cid(req),
      },
    });
  }

  /**
   * #355, pieza (c): la ficha de administración lee si la organización observa
   * su región, para pintar la sección y ofrecer otorgar o revocar. Sólo
   * `platform.admin`, bajo el alcance de plataforma (la RLS de
   * `regional_observation` sólo deja leer ahí, o a la propia observadora). 404
   * si la organización no existe; si existe y no observa, `current: null`.
   */
  @Get("organizations/:id/regional-observation")
  @RequirePolicy("platform.admin")
  async regionalObservation(@Param("id") id: string, @Req() req: Request) {
    try {
      return await enPlataforma(req, (tx) => leerObservacion(tx, id));
    } catch (error) {
      if (error instanceof RechazoDeObservacion && error.motivo === "no_existe") {
        throw new NotFoundException({
          error: {
            code: "VT_NOT_FOUND",
            message: "Esa organización no está en el directorio. Vuelve al listado de organizaciones y elígela de nuevo.",
            correlationId: cid(req),
          },
        });
      }
      throw error;
    }
  }

  /**
   * #355 (interina I-29; migración 0112): la administración de la plataforma
   * marca a un organismo del Estado como GOBIERNO REGIONAL que observa su
   * región. Con esa relación vigente, y sólo con ella, lee en sólo lectura las
   * necesidades `converted` de las empresas de esa región, con ficha mínima
   * (`needs.controller.ts`, `comoNecesidadObservada`). CORFO, SERCOTEC y la
   * Secretaría Técnica no leen nada por esta vía.
   *
   * La organización es la de la RUTA y la elige quien administra; el cuerpo no
   * lleva nada: la región se copia de la ficha de la organización y el sello es
   * la identidad de la sesión (ADR-026). La bitácora queda en la organización
   * AFECTADA, como el alta de membresía de más abajo, con sólo identificadores
   * (CLAVES_DE_DETALLE): la región es texto y no entra.
   *
   * Un solo observador por región (decisión interina del concilio, H8 del
   * CONTRA de la pieza c): si otra organización ya observa esa región, 409.
   * Lo decide `otorgarObservacion` bajo un candado por región.
   */
  @Post("organizations/:id/regional-observation")
  @HttpCode(201)
  @RequirePolicy("platform.admin")
  async grantRegionalObservation(@Param("id") id: string, @Req() req: Request) {
    return this.observacion(req, id, "RegionalObservationGranted", otorgarObservacion);
  }

  /** #355: revocar la relación. Lee 0 al instante; no se borra: queda la historia. */
  @Post("organizations/:id/regional-observation/actions/revoke")
  @HttpCode(200)
  @RequirePolicy("platform.admin")
  async revokeRegionalObservation(@Param("id") id: string, @Req() req: Request) {
    return this.observacion(req, id, "RegionalObservationRevoked", revocarObservacion);
  }

  private async observacion(
    req: Request,
    organizationId: string,
    evento: "RegionalObservationGranted" | "RegionalObservationRevoked",
    acto: (tx: Tx, organizationId: string) => Promise<RelacionDeObservacion>,
  ): Promise<RelacionDeObservacion> {
    try {
      return await enPlataforma(req, async (tx, ctx) => {
        const relacion = await acto(tx, organizationId);
        await registrarEvento(
          tx,
          { ...ctx, organizationId },
          {
            eventType: evento,
            subjectType: "regional_observation",
            subjectId: relacion.regionalObservationId,
            detail: { organizationId },
          },
        );
        return relacion;
      });
    } catch (error) {
      if (!(error instanceof RechazoDeObservacion)) throw error;
      const cuerpo = (code: string, message: string) => ({ error: { code, message, correlationId: cid(req) } });
      switch (error.motivo) {
        case "no_existe":
          throw new NotFoundException(
            cuerpo("VT_NOT_FOUND", "Esa organización no está en el directorio. Vuelve al listado de organizaciones y elígela de nuevo."),
          );
        case "no_es_del_estado":
          throw new ConflictException(
            cuerpo(
              "VT_CONFLICT",
              "Sólo un organismo del Estado puede observar su región, y esta organización no lo es. " +
                "Si es el gobierno regional, corrige primero su tipo en la ficha.",
            ),
          );
        case "sin_region":
          throw new ConflictException(
            cuerpo(
              "VT_CONFLICT",
              "Esta organización no declara región, y la relación observa la región que ella declara. " +
                "Declara su región en la ficha y vuelve a intentarlo.",
            ),
          );
        case "region_observada":
          throw new ConflictException(
            cuerpo(
              "VT_CONFLICT",
              `Ya hay un organismo que observa ${error.region ?? "esa región"}: revoca primero esa relación.`,
            ),
          );
        case "ya_observa":
          throw new ConflictException(
            cuerpo(
              "VT_CONFLICT",
              "Esta organización ya observa su región. Para cambiar la región, revoca la relación y vuelve a otorgarla.",
            ),
          );
        case "no_observa":
          throw new ConflictException(
            cuerpo(
              "VT_CONFLICT",
              "Esta organización no tiene una relación de observación vigente: no hay nada que revocar. Recarga la ficha para ver su estado.",
            ),
          );
      }
    }
  }

  @Get("persons/directory")
  @RequirePolicy("platform.admin")
  async directory(@Req() req: Request) {
    return comoPlataforma(req, (tx) => listPersonsAll(tx));
  }

  /**
   * Dar a una persona una membresia en una organizacion existente.
   *
   * ─────────────────────────────────────────────── POR QUE ESTA RUTA EXISTE
   *
   * Una persona entra con Google, se crea su identidad y se queda SIN
   * organizacion. Eso es valido —es el estado transitorio entre registrarse y
   * que alguien la ubique— pero hasta hoy era un callejon: la pantalla de
   * personas la veia y no habia forma de asignarla. La otra ruta que crea
   * membresias, `POST /admin/memberships`, no sirve para esto: trabaja SOBRE
   * LA ORGANIZACION DEL CONTEXTO ACTIVO bajo `membership.manage`, o sea que
   * quien gestiona una universidad puede dar de alta en la suya y en ninguna
   * mas. Aqui hace falta lo contrario: plataforma colocando a alguien en
   * CUALQUIER organizacion. Por eso vive bajo `platform.admin` y por eso no se
   * amplia la otra: ampliarla habria dado a cada gestor institucional la
   * capacidad de repartir membresias en casas ajenas.
   *
   * ORGANIZACION NO ES ROL. La organizacion contesta «a que entidad
   * pertenece»; el rol, «que puede hacer». Se piden las dos porque el modelo
   * las exige juntas —`membership.role` es NOT NULL con CHECK fisico desde la
   * migracion 0001—, pero el rol NO se inventa aqui: lo elige quien
   * administra, del catalogo de `data/roles.md`. Poner un rol por defecto
   * seria inventar una politica de producto que nadie ha decidido; la
   * diferenciacion de poderes por rol es P-05 y sigue abierta.
   *
   * NO DESTRUYE NADA. Si la persona ya tenia membresias, siguen donde estaban:
   * el dominio admite varias y esta ruta solo suma. La idempotencia se apoya en
   * `membership_unique (vt_identity_id, organization_id, role)`, que ya existia,
   * no en un mecanismo nuevo.
   */
  @Post("persons/:id/actions/assign-organization")
  @HttpCode(200)
  @RequirePolicy("platform.admin")
  async assignOrganization(
    @Param("id") personId: string,
    @Body() body: { organizationId?: string; role?: string },
    @Req() req: Request,
  ) {
    const ctx = await domainCtx(req);
    const organizationId = String(body?.organizationId ?? "");
    const role = String(body?.role ?? "");

    if (!(ROLE_CATALOG as readonly string[]).includes(role)) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message:
            "Elige el rol con el que entra: gestor institucional, gestor regional o representante empresarial.",
          correlationId: cid(req),
        },
      });
    }

    // #333: `conLaReglaDeLaBase` traduce el rechazo del disparador de la 0085
    // por si la escritura llegara a la base sin pasar por `exigirRolDelTipo`.
    return conLaReglaDeLaBase(() => withTx(async (tx) => {
      // La identidad se resuelve DESDE el id de persona de la ruta. El cliente
      // no manda `vtIdentityId`: si lo mandara, seria autoridad del navegador
      // sobre a quien se esta tocando (ADR-026).
      const vtIdentityId = await identidadDePersona(tx, personId);
      if (!vtIdentityId) {
        throw new NotFoundException({
          error: {
            code: "VT_NOT_FOUND",
            message: "Esa persona no existe.",
            correlationId: cid(req),
          },
        });
      }

      if (!(await organizationExists(tx, organizationId))) {
        throw new NotFoundException({
          error: {
            code: "VT_NOT_FOUND",
            message:
              "Esa organizacion no existe. Elige una del listado en vez de escribir el identificador.",
            correlationId: cid(req),
          },
        });
      }

      // #333 (I-4): rol y tipo van atados. Quien administra la plataforma elige
      // la organización Y el rol; el rol tiene que ser el del tipo de ESA
      // organización. Ser de plataforma no exime: ésta es justo la ruta por la
      // que una persona acabó de representante empresarial en una universidad.
      await exigirRolDelTipo(tx, organizationId, role);

      // #254 (0073, ADR-076): `membership` se escribe sólo en la organización
      // de `vt.organization_id`. La de plataforma escribe en la AFECTADA —la
      // misma en la que ya audita abajo—: la autoridad es `platform.admin`
      // (guard) y la organización se comprobó que existe; el cuerpo sólo la
      // NOMBRA como destino, igual que ya hacía antes de la RLS. Sin esto el INSERT lo rechaza WITH CHECK, y el UPDATE de
      // reactivar afectaría a cero filas en silencio.
      const { membershipId, resultado } = await withTenantContext(
        tx,
        { ...ctx, organizationId },
        (t) => asignarMembresia(t, vtIdentityId, organizationId, role),
      );

      // Se audita en la organizacion AFECTADA, no en la del administrador: lo
      // que hay que poder revisar despues es quien entro en esa casa. El
      // detalle no lleva correo ni nombre (privacidad.md §2): lleva los
      // identificadores con los que se puede reconstruir el hecho.
      if (resultado !== "ya_existia") {
        await registrarEvento(
          tx,
          { ...ctx, organizationId },
          {
            eventType:
              resultado === "creada" ? "MembershipCreated" : "MembershipReactivated",
            subjectType: "membership",
            subjectId: membershipId,
            // Las claves salen de CLAVES_DE_DETALLE (bitacora/detalle.ts). Se
            // usa `targetIdentityId`, que existe justo para «a quien se le
            // hizo», y no `personId` ni `vtIdentityId`, que la lista blanca
            // rechaza a proposito: el contrato de la bitacora no se amplia de
            // paso mientras se implementa otra cosa.
            detail: {
              organizationId,
              role,
              membershipId,
              targetIdentityId: vtIdentityId,
              origin: "platform.assign-organization",
            },
          },
        );
      }

      const org = await findOrganization(organizationId);
      return {
        membershipId,
        resultado,
        personId,
        organizationId,
        organizationName: org?.legalName ?? null,
        organizationKind: org?.kind ?? null,
        role,
      };
    }));
  }

  @Post("persons/:id/actions/deactivate")
  @HttpCode(200)
  @RequirePolicy("platform.admin")
  async deactivate(@Param("id") id: string, @Req() req: Request) {
    return this.togglePerson(id, req, true);
  }

  @Post("persons/:id/actions/reactivate")
  @HttpCode(200)
  @RequirePolicy("platform.admin")
  async reactivate(@Param("id") id: string, @Req() req: Request) {
    return this.togglePerson(id, req, false);
  }

  // ─── LAS TRES RUTAS DEL PANEL DE PLATAFORMA — ENTRAN SIN PRUEBA ────────────
  //
  // Llegan del merge del 07-09-2026 y las consume `admin/dashboard/page.tsx`.
  // Se conservan porque son lectura pura bajo `platform.admin`, pero hay que
  // decirlo tal cual: NO las cubre ninguna prueba —ni unitaria, ni e2e— ni
  // llevan cita VT-*. Viven aqui, y no en el `admin.controller.ts` con el que
  // venian, porque ese controlador cruzaba la frontera `admin -> audit` y
  // ponia roja la puerta (`scripts/check-boundaries.mjs`, ARISTAS_MAXIMAS=12).
  //
  // La paginacion esta FIJA en (1, 100) porque las rutas no aceptan parametros
  // de consulta: con mas de 100 filas la pagina 2 es inalcanzable. No es corte
  // mudo —`admin.service` devuelve `meta:{total,page,limit}` y quien lea la
  // respuesta ve que faltan— pero sigue siendo un tope sin manera de pasarlo.

  /** Métricas globales de plataforma para el panel de administración. */
  @Get("metrics")
  @RequirePolicy("platform.admin")
  async metrics(@Req() req: Request) {
    return comoPlataforma(req, (tx) => calculatePlatformMetrics(tx));
  }

  /** Listado de organizaciones con detalle. Primera página de 100, ver nota. */
  @Get("organizations/audit")
  @RequirePolicy("platform.admin")
  async organizationsAudit(@Req() req: Request) {
    return comoPlataforma(req, (tx) => listOrganizationsAdmin(tx, 1, 100));
  }

  /**
   * #392: la ficha completa de una organización para quien administra la
   * plataforma, SIN contexto de inquilino. La pantalla
   * `admin/organizations/[id]` pedía esta ficha a `GET /organizations/:id`,
   * que exige contexto activo (`organization.view`): quien administra la
   * plataforma sin membresías no tiene ninguno que activar y recibía 403
   * «Activa un contexto para continuar», con la ficha —y la sección de
   * observación regional de #355, que vive en esta pantalla y tampoco exige
   * contexto— fuera de su alcance (H5 del CONTRA de #355).
   *
   * Va AQUÍ y no como una excepción de alcance en `GET /organizations/:id`
   * porque el patrón del repo son las RUTAS de plataforma, no los alcances
   * cruzados: la edición de esta ficha ya vive en
   * `PATCH /admin/organizations/:id` y su observación regional en
   * `GET /admin/organizations/:id/regional-observation`, ambas bajo
   * `platform.admin` y sin `exigirContexto`. Leer la ficha es la tercera
   * cara del mismo dado: misma authority, misma familia de rutas.
   *
   * La `organization` no lleva RLS —son las tablas con `organization_id` las
   * forzadas—, así que basta `withTx` como en `GET /admin/organizations`.
   * El SELECT es el de la ficha pública: misma forma de respuesta
   * (`OrganizationProfile`), misma resolución de región por catálogo. 404 con
   * el mismo cuerpo que la ficha pública cuando el id no es uuid o no existe:
   * «no existe» y «no se pudo leer» no son lo mismo (#310).
   *
   * OJO AL ORDEN: esta ruta se declara DESPUÉS de `organizations/audit` a
   * propósito. Express registra en orden de declaración y
   * `/admin/organizations/audit` es de dos segmentos: si `:id` se registrara
   * antes, «audit» casaría como id y el listado respondería 404. El caso de
   * regresión va en `ficha-de-administracion-http.test.ts`.
   */
  @Get("organizations/:id")
  @RequirePolicy("platform.admin")
  async fichaDeOrganizacion(@Param("id") id: string, @Req() req: Request) {
    const noExiste = () =>
      new NotFoundException({
        error: {
          code: "VT_NOT_FOUND",
          message: "Esa organización no está en el directorio.",
          correlationId: cid(req),
        },
      });
    // Un id que no es uuid se responde 404 y no se manda a la base: el cast
    // `$1::uuid` reventaría con 22P02 y el cliente vería un 500 donde lo que
    // pasa es que pidió algo que no existe. (Mismo criterio que la ficha pública.)
    if (!isUuid(id)) throw noExiste();
    const filas = await withTx((tx) =>
      tx.query(
        `SELECT o.id, o.legal_name, o.kind, o.abbreviation,
                COALESCE(r.nombre_corto, o.region) AS region,
                c.nombre AS comuna, o.comuna_cut,
                o.email, o.website, o.description, o.created_at, o.updated_at
           FROM organization o
           LEFT JOIN comuna c ON c.cut = o.comuna_cut
           LEFT JOIN region r ON r.codigo = c.region_codigo
          WHERE o.id = $1::uuid`,
        [id],
      ),
    );
    const fila = (Array.isArray(filas) ? filas : [])[0] as
      | Record<string, unknown>
      | undefined;
    if (!fila) throw noExiste();
    return {
      id: fila.id,
      legalName: fila.legal_name,
      kind: fila.kind,
      abbreviation: fila.abbreviation ?? null,
      region: fila.region ?? null,
      comuna: fila.comuna ?? null,
      comunaCut: fila.comuna_cut ?? null,
      email: fila.email ?? null,
      website: fila.website ?? null,
      description: fila.description ?? null,
      createdAt: fila.created_at,
      updatedAt: fila.updated_at,
    };
  }

  /** Membresías de todas las organizaciones. Primera página de 100, ver nota. */
  @Get("memberships/audit")
  @RequirePolicy("platform.admin")
  async membershipsAudit(@Req() req: Request) {
    return comoPlataforma(req, (tx) => auditMemberships(tx, 1, 100));
  }

  private async togglePerson(personId: string, req: Request, deactivated: boolean) {
    const ctx = await domainCtx(req);
    const actor = await resolveIdentity(ctx.identityId);
    if (actor && actor.personId === personId) {
      throw new ConflictException({
        error: {
          code: "VT_CONFLICT",
          message: deactivated
            ? "No puedes deshabilitarte a ti mismo."
            : "Tu cuenta ya está activa.",
          correlationId: cid(req),
        },
      });
    }
    return comoPlataforma(req, async (tx) => {
      /*
       * Primero, si existe (#323). El UPDATE de abajo no toca filas en dos casos
       * distintos —la persona ya está en ese estado, o no hay tal persona— y
       * los dos salían como 409 «ya está deshabilitada o no existe»: un
       * conflicto sobre alguien que no existe, y un mensaje que se cubría con
       * las dos posibilidades porque no sabía cuál era.
       */
      if (!(await personaExiste(tx, personId))) {
        throw new NotFoundException({
          error: {
            code: "VT_NOT_FOUND",
            message:
              "Esa persona no existe o no está disponible. Vuelve al directorio de personas y elígela de nuevo.",
            correlationId: cid(req),
          },
        });
      }
      const ok = await setPersonDeactivated(tx, personId, deactivated);
      if (!ok) {
        throw new ConflictException({
          error: {
            code: "VT_CONFLICT",
            message: deactivated
              ? "Esa persona ya está deshabilitada. Recarga el directorio para ver su estado."
              : "Esa persona ya está habilitada. Recarga el directorio para ver su estado.",
            correlationId: cid(req),
          },
        });
      }
      const all = await listPersonsAll(tx);
      return all.find((p) => p.personId === personId);
    });
  }

  /** M07 #477: interruptores de canal A/B/C y mercado/marco. */
  @Get("practicas/politicas")
  @RequirePolicy("platform.admin")
  async leerPoliticasPracticas(@Req() req: Request) {
    return enPlataforma(req, (tx) => leerPoliticas(tx));
  }

  @Patch("practicas/politicas")
  @RequirePolicy("platform.admin")
  async parchearPoliticasPracticas(@Req() req: Request, @Body() body: PoliticaPatch) {
    return enPlataforma(req, (tx, ctx) => actualizarPoliticas(tx, ctx, body ?? {}));
  }
}
