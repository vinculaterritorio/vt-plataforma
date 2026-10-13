/**
 * ContextController — S-003.
 * GET /contexts: membresías activas y vigentes de la persona autenticada.
 * POST /contexts/actions/activate: revalida la membresía y fija el contexto.
 *
 * CODE-05 cambió la regla de entrada: activar un contexto exige una sesión abierta.
 * Antes bastaba con enviar un membershipId y el endpoint emitía una cookie nueva
 * (hallazgo R-02/C-03), lo que convertía a la lista de membresías en una lista de
 * llaves. Ahora el contexto se elige *dentro* de una sesión: cambiar de contexto
 * recalcula permisos ya autorizados, no otorga nuevos (ADR-026).
 *
 * ───────────────────────── LO QUE SE DESCARTÓ DEL LADO REMOTO, Y QUÉ LO MIDE
 *
 * El remoto reescribía `activateContext` sobre `SessionService.setContext`, que
 * hace un UPDATE EN SITIO de `vt_session` y **nunca reemite la cookie**. Eso es
 * fijación de sesión justo en el instante en que cambian los privilegios: un
 * `vt_sid` capturado antes de activar el contexto sigue valiendo después, y ya
 * con la organización y el rol nuevos. Ninguna prueba de ninguna de las dos
 * ramas lo mide —por eso el cambio se veía inocuo—, y lo que HEAD tiene aquí
 * (`rotarYFijar`: rotar el identificador y sólo entonces fijar) es precisamente
 * la defensa contra eso. Gana la rotación.
 *
 * Se descarta también su `const mutable = ctx as { … }`: escribir sobre el
 * RequestContext de la petición en curso para que la respuesta salga bonita
 * miente sobre lo que ya ejecutaron los guards de ESA misma petición. El
 * contexto nuevo vale a partir de la siguiente, que es cuando el middleware lo
 * vuelve a leer de la sesión.
 */
import { Controller, Get, Post, Body, Req, Res, BadRequestException, ForbiddenException, UnauthorizedException } from "@nestjs/common";
import { Request, Response } from "express";
import { sessionStore, type VtSession } from "../auth/session.store";
import { hayBaseDeDatos } from "../db/pool";
import { cookieDeSesion } from "../auth/cookies";
import { registrarAuthEvent } from "../auth/auth.events";
import { withIdentityContext, withTx } from "@vt/auth";
import type { RequestContext } from "@vt/contracts";
import { registrarEvento } from "../modules/audit/audit.service";
import { isPlatformAdmin } from "../db/platform-admin.repository";

/*
 * AQUÍ HUBO UN `MOCK_MEMBERSHIPS` (retirado el 02-10-2026, #317 y #297).
 *
 * Tres membresías inventadas —«Organización Ejemplo», roles `member` y `admin`
 * que ni existen en el catálogo— que se servían cuando `DATABASE_URL` no estaba
 * puesta. En producción era inalcanzable (sin esa variable `@vt/auth` se niega
 * a abrir el pool y `main.ts` sale con 1). Fuera de producción NO lo era: sin
 * la variable el pool de `@vt/auth` cae a la base local por defecto, el API
 * arranca, y con `AUTH_DEV_LOGIN=true` bastaba pedir `membership-1` para
 * recibir una sesión de `user-1` en `org-1`, identidades que no son de nadie.
 *
 * Sin base no hay membresías que enseñar: la respuesta es vacío, no un ejemplo.
 */

/** Sesión de desarrollo sin login: apagada salvo que se pida explícitamente. */
function loginDeDesarrolloHabilitado(): boolean {
  return process.env.AUTH_DEV_LOGIN === "true" && process.env.NODE_ENV !== "production";
}

function exigirSesion(req: Request): { identityId: string; sid: string } {
  const ctx = (req as any).context;
  const sid = (req as any).sid;
  if (!ctx || !sid) {
    throw new UnauthorizedException({
      error: {
        code: "VT_AUTH_REQUIRED",
        message: "Tu sesión no está activa. Vuelve a la pantalla de acceso.",
        correlationId: (req as any).correlationId || "",
      },
    });
  }
  return { identityId: ctx.identityId, sid };
}

/**
 * Membresías utilizables. Con base de datos sale de la vista `active_membership`
 * (S-003), que por definición no devuelve revocadas ni fuera de vigencia: la regla
 * vive en el esquema y no se reimplementa aquí. Sin base, ninguna.
 *
 * `ultimaMembresiaId` (#337) es la última membresía que la identidad activó,
 * tal como la recuerda el servidor (`VtSession.lastMembershipId`): la opción
 * que coincide sale con `lastUsed: true`. Como mucho una, porque es un id; y
 * NINGUNA si esa membresía ya no está vigente, porque entonces no está en la
 * lista. No se marca «otra de la misma organización» en su lugar: hasta el
 * 13-10-2026 esto mandaba `lastUsed: false` en todas, el cliente buscaba por
 * organización y abría la primera que encontraba.
 */
async function membresiasVigentes(identityId: string, ultimaMembresiaId: string | null = null) {
  if (!hayBaseDeDatos()) return [];

  // #263 (0075, ADR-077): sin inquilino, `membership` sólo deja ver las filas
  // de `vt.identity_id`. `identityId` es el de la sesión (o, sólo con
  // AUTH_DEV_LOGIN, el dueño de la membresía pedida): nunca un dato del cuerpo.
  if (!/^[0-9a-f-]{36}$/i.test(identityId)) return [];
  /*
   * `ORDER BY o.legal_name, m.role, m.id`, y los dos últimos no sobran (#337).
   *
   * Con el nombre de la organización a secas, dos membresías en la MISMA
   * organización salían en el orden en que estuvieran en el montón, y activar
   * una reescribe su fila (`last_used_at`), que puede cambiar de sitio. Medido
   * el 13-10-2026 sobre una base recién sembrada: tras usar la …011 la lista
   * daba [..., …016, …011] y tras usar la …016, [..., …011, …016] —«la
   * primera de esa organización» era justo la que NO se acababa de usar—; en la
   * corrida siguiente, sobre la misma base, no se movió. Un orden que depende
   * del montón no es un orden: el selector no puede barajarse solo.
   */
  const filas = (await withTx((tx) =>
    withIdentityContext(tx, identityId, (t) =>
      t.query(
        `SELECT m.id AS membership_id, m.organization_id, o.legal_name AS organization_name,
                o.kind AS organization_kind, m.role
           FROM active_membership m
           JOIN organization o ON o.id = m.organization_id
          WHERE m.vt_identity_id = $1
          ORDER BY o.legal_name, m.role, m.id`,
        [identityId],
      ),
    ),
  )) as {
    membership_id: string;
    organization_id: string;
    organization_name: string;
    organization_kind: string;
    role: string;
  }[];

  return filas.map((fila) => ({
    membershipId: fila.membership_id,
    organizationId: fila.organization_id,
    organizationName: fila.organization_name,
    // #333: el tipo de CADA opción, para que la interfaz sepa antes de cambiar
    // de contexto qué se podrá hacer en él. Sale del JOIN, nunca del cliente.
    organizationKind: fila.organization_kind,
    role: fila.role,
    ecosystemId: null,
    ecosystemName: null,
    lastUsed: ultimaMembresiaId !== null && fila.membership_id === ultimaMembresiaId,
    status: "active",
  }));
}

@Controller("contexts")
export class ContextController {
  @Get()
  async listContexts(@Req() req: Request) {
    const { identityId } = exigirSesion(req);
    // #337: cuál fue la última la dice la sesión que el middleware acaba de
    // leer de la base, por la identidad de la cookie. Ni la query ni una
    // cabecera: el cliente no declara cuál fue su último contexto (ADR-026).
    const sesion: VtSession | undefined = (req as any).session;
    const membresias = await membresiasVigentes(identityId, sesion?.lastMembershipId ?? null);
    return membresias.map(({ status, ...contexto }) => contexto);
  }

  @Post("actions/activate")
  async activateContext(
    @Body() body: { membershipId: string },
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const ctx = (req as any).context;
    const sidActual = (req as any).sid as string | null;
    const correlacion: string = (req as any).correlationId || "";
    const hayCredencial = Boolean(ctx && sidActual);

    // Primero quién eres, después qué pides (#316). Hasta el 02-10-2026 el
    // cuerpo se validaba ANTES: a quien no había entrado se le contestaba 400
    // «Elige un contexto» en vez del 401 que el contrato declara, y era la
    // única operación con sesión que no respondía 401 al anónimo.
    if (!hayCredencial && !loginDeDesarrolloHabilitado()) {
      throw new UnauthorizedException({
        error: {
          code: "VT_AUTH_REQUIRED",
          message: "Tu sesión no está activa. Vuelve a la pantalla de acceso.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    const { membershipId } = body ?? {};
    if (!membershipId) {
      throw new BadRequestException({
        error: {
          code: "VT_VALIDATION_FAILED",
          message: "Elige un contexto para continuar.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    // La membresía se busca SIEMPRE dentro de la identidad de la sesión: pedir la de
    // otra persona es indistinguible de pedir una que no existe.
    const identityId = hayCredencial
      ? ctx.identityId
      : await buscarIdentidadDeDesarrollo(membershipId);
    const membresias = identityId ? await membresiasVigentes(identityId) : [];
    const membership = membresias.find((m) => m.membershipId === membershipId);

    // No aparecer en la lista de vigentes y estar revocada son lo mismo de cara afuera:
    // pedir un contexto ajeno no debe distinguirse de pedir uno que ya no vale.
    if (!membership || membership.status === "revoked") {
      throw new ForbiddenException({
        error: {
          code: "VT_CONTEXT_INVALID",
          message: "Ese contexto ya no está disponible para ti. Elige otro.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    const contexto = {
      membershipId,
      organizationId: membership.organizationId,
      organizationName: membership.organizationName,
      organizationKind: membership.organizationKind,
      role: membership.role,
    };

    // Rotar el identificador al cambiar de contexto cierra la fijación de sesión:
    // un sid capturado antes del cambio no sirve después.
    const sesion = hayCredencial
      ? await rotarYFijar(sidActual!, contexto)
      : await sessionStore.crear(
          // El nombre real sale de `person` al leer la sesión; aquí sólo es un
          // marcador para el almacén en memoria.
          { identityId: identityId!, displayName: "Usuario", ...contexto },
          { idleSeconds: 60 * 60, absoluteSeconds: 12 * 60 * 60 },
        );

    if (!sesion) {
      throw new UnauthorizedException({
        error: {
          code: "VT_AUTH_REQUIRED",
          message: "Tu sesión expiró. Vuelve a la pantalla de acceso.",
          correlationId: (req as any).correlationId || "",
        },
      });
    }

    // Evidencia de la conmutacion (VT-SEC-AUD-001), DESPUES de que la rotacion
    // haya tenido exito y ANTES de entregar la cookie nueva.
    //
    // POR QUE HACEN FALTA DOS ESCRITURAS Y NO UNA. Mas abajo hay ademas un
    // `registrarAuthEvent`, y no es un duplicado: escribe en `auth_event`
    // (auth/auth.events.ts:66-94), que es la bitacora de autenticacion, sin
    // tenant y con su propio CHECK de siete tipos. `audit_event` es la del
    // dominio, va por organizacion y bajo RLS, y es la que cita el gate S-003.
    // Ninguna de las dos sirve por la otra.
    //
    // (El comentario que habia aqui decia que `registrarAuthEvent` "NO toca
    // PostgreSQL, empuja a un array en memoria". Dejo de ser verdad cuando esa
    // funcion aprendio a escribir en `auth_event`: hoy empuja al array Y hace el
    // INSERT. Se corrige porque un comentario obsoleto en el camino de la
    // evidencia es peor que ninguno.)
    //
    // POR QUE AQUI Y NO ANTES DE ROTAR. El comentario original decia "la
    // evidencia va ANTES que el efecto: si el evento no puede registrarse, la
    // sesion NO se conmuta". Escribiendo antes se cumple esa direccion y se
    // rompe la contraria, que es la que una auditoria necesita: SI HAY FILA,
    // HUBO CAMBIO. Medido el 04-09-2026: con dos peticiones simultaneas del
    // mismo sid -un doble clic- la mitad de las veces una responde 401 y deja
    // igualmente su fila; con ocho, seis filas de una sola conmutacion real. Y
    // no se pueden borrar: audit_event es append-only y el DELETE responde
    // permission denied incluso al rol de la aplicacion. Una tabla de evidencia
    // que miente es peor que una vacia, porque la compuerta la cita como prueba.
    //
    // La direccion que queda abierta -conmutar sin dejar rastro si PostgreSQL
    // cae justo entre la rotacion y este INSERT- es recuperable: la persona
    // reintenta y la siguiente activacion si deja la fila.
    //
    // ─────────────────────────────── CB3-1: POR QUE SIGUE ABIERTA TRAS EL MERGE
    //
    // El lado remoto metia la escritura de la sesion y la de la evidencia en UNA
    // transaccion (`withTx` + `setContext(…, tx)`), y eso es exactamente lo que
    // CB3-1 pide. No se toma, y el motivo no es que no se pueda: es que su
    // version del contexto activo no rota el sid, y entre transaccion y rotacion
    // gana la rotacion (ver la cabecera de este archivo).
    //
    // Lo que dejaba escrito HEAD -«la auditoria va por el pool de
    // packages/auth/src/db.ts y la sesion por el de apps/api/src/db/pool.ts, y no
    // comparten transaccion»- describe el reparto de hoy, no un imposible. La
    // receta, comprobada leyendo el codigo, cabe en tres lineas:
    //
    //   · `apps/api/src/db/pool.ts:79` exporta `enTransaccion(fn)`, que entrega
    //     el MISMO tipo `Tx` de @vt/auth (su `comoTx` ya devuelve filas), asi que
    //     `registrarEvento(tx, …)` lo acepta tal cual;
    //   · `PostgresSessionStore` (auth/session.store.ts:261) recibe su ejecutor
    //     por constructor, de modo que `new PostgresSessionStore(tx.query)`
    //     dentro de esa transaccion rota y fija sobre la misma conexion.
    //
    // NO SE HACE AQUI, y esta es la razon honesta: unir rotacion y auditoria
    // cambia el orden de efectos que la medicion del 04-09 (commit 6989e0d)
    // fijo con concurrencia —dentro de una transaccion el UPDATE de `obtener`
    // toma un bloqueo de fila y la segunda peticion simultanea deja de competir
    // para pasar a esperar—, y esa medicion hay que REPETIRLA con 2 y con 8
    // peticiones simultaneas del mismo sid, contando filas. Requiere PostgreSQL
    // vivo y escribe en `audit_event`, que es append-only y no se puede limpiar:
    // no es una comprobacion que se pueda hacer «por si acaso». Cambiarlo sin
    // esa medicion seria firmar de nuevo lo que 6989e0d encontro por ejecutar.
    //
    // Solo con credencial real y con base: sin sesion (AUTH_DEV_LOGIN, que es un
    // agujero de autenticacion reconocido en el propio .env) cualquiera podria
    // escribir evidencia permanente a nombre de otra persona, sin cookie.
    if (hayCredencial && hayBaseDeDatos()) {
      // Se construye a mano y NO se reutiliza `req.context`: en una sesion recien
      // abierta su organizationId viene vacio y la columna es uuid, asi que el
      // activate respondería 500 a todo login normal. La organizacion buena es la
      // de la membresia ya resuelta y validada contra la identidad de la sesion.
      const ctxAuditoria: RequestContext = {
        requestId: ctx?.requestId ?? correlacion,
        correlationId: correlacion,
        identityId: identityId!,
        membershipId,
        organizationId: membership.organizationId,
        role: membership.role,
        scope: [],
      };
      await withTx((tx) =>
        registrarEvento(tx, ctxAuditoria, {
          eventType: "ContextSwitched",
          subjectType: "membership",
          subjectId: membershipId,
        }),
      );
    }

    registrarAuthEvent({
      eventType: "ContextSwitched",
      vtIdentityId: sesion.identityId,
      correlationId: (req as any).correlationId || null,
    });

    res.setHeader(
      "set-cookie",
      cookieDeSesion(sesion.sid, {
        secure: process.env.NODE_ENV === "production",
        maxAgeSeconds: 12 * 60 * 60,
      }),
    );
    /*
     * `platformAdmin` VA EN LA RESPUESTA, y su ausencia era un defecto de verdad.
     *
     * Encontrado el 07-09-2026 por `openapi-contract-smoke.test.ts`, que valida
     * cada respuesta contra su esquema: el contrato declara `Session` aquí, y
     * `Session.required` incluye `platformAdmin`. Esto devolvía tres campos.
     *
     * No era papeleo. `apps/web/src/contexts/SessionContext.tsx:58` hace
     * `setSession(data)` con esta respuesta —la reemplaza entera, no la mezcla—,
     * así que al cambiar de contexto en la interfaz `session.platformAdmin`
     * pasaba a `undefined`. Consecuencia medible: quien administra la plataforma
     * PERDÍA sus entradas de menú y el camino de administración en cuanto
     * cambiaba de organización, y no volvían hasta recargar la página. El
     * SideNav decide con `canManageMemberships(role, platformAdmin)`.
     *
     * Se resuelve como el middleware: contra la tabla, por identidad. No se
     * hereda de `req.context` porque en el primer activate de una sesión recién
     * abierta ese contexto viene a medias — el mismo motivo por el que la
     * auditoría de aquí abajo se construye a mano.
     */
    const platformAdmin = hayBaseDeDatos() ? await isPlatformAdmin(sesion.identityId) : false;

    return res.status(200).json({
      identityId: sesion.identityId,
      displayName: sesion.displayName,
      platformAdmin,
      activeContext: {
        membershipId: sesion.membershipId,
        organizationId: sesion.organizationId,
        organizationName: membership.organizationName,
        // #333. De la membresía que se acaba de validar contra la base, no de
        // `sesion`: la web reemplaza su sesión entera con esta respuesta, y sin
        // el tipo dejaría de ofrecer «Registrar necesidad» a una empresa hasta
        // la siguiente lectura de /session.
        organizationKind: membership.organizationKind,
        role: sesion.role,
      },
    });
  }
}

async function rotarYFijar(
  sid: string,
  contexto: {
    membershipId: string;
    organizationId: string;
    organizationName?: string | null;
    organizationKind?: string | null;
    role: string;
  },
) {
  const rotada = await sessionStore.rotar(sid, { idleSeconds: 60 * 60, absoluteSeconds: 12 * 60 * 60 });
  if (!rotada) return null;
  return sessionStore.fijarContexto(rotada.sid, contexto);
}

/**
 * Sólo con AUTH_DEV_LOGIN=true: reproduce el comportamiento previo a CODE-05, para
 * poder recorrer el portal mientras no hay tenant (bloqueo A6). Averigua de quién es
 * la membresía y abre sesión como esa persona.
 */
async function buscarIdentidadDeDesarrollo(membershipId: string): Promise<string | null> {
  if (!hayBaseDeDatos()) return null;

  // UUID mal formado: no es un error de servidor, es una membresía que no existe.
  if (!/^[0-9a-f-]{36}$/i.test(membershipId)) return null;

  /*
   * #263 (0075, ADR-077): `membership` ya no se lee sin una autoridad, y este
   * camino no tiene ninguna —es, por diseño, entrar como el dueño de una
   * membresía sin haberse autenticado—. Se busca organización por
   * organización con su inquilino, dentro de UNA transacción de sólo lectura.
   *
   * No es un patrón para copiar: sólo existe porque la función entera muere
   * fuera de desarrollo (la comprobación va aquí dentro además de en el
   * llamador, para que nadie la reutilice sin ella). En producción no corre
   * nunca y no añade ninguna autoridad a la base.
   */
  if (!loginDeDesarrolloHabilitado()) return null;
  return withTx(async (tx) => {
    const organizaciones = (await tx.query(`SELECT id FROM organization ORDER BY id`)) as {
      id: string;
    }[];
    for (const { id } of organizaciones) {
      await tx.query("SELECT set_config('vt.organization_id', $1, true)", [id]);
      const filas = (await tx.query(
        `SELECT vt_identity_id FROM active_membership WHERE id = $1`,
        [membershipId],
      )) as { vt_identity_id: string }[];
      if (filas[0]?.vt_identity_id) return filas[0].vt_identity_id;
    }
    return null;
  });
}
