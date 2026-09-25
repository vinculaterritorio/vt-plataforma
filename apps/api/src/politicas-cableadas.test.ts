/**
 * Toda ruta de dominio declara su política. Sobre el router real, no sobre una
 * lista escrita a mano.
 *
 * Es la MITAD de VT-SEC-IAM-001 (P0) —«aplicar default deny a las acciones no
 * expresamente autorizadas»—. La otra mitad es el catálogo fail-closed de
 * `policy.guard.ts`; ninguna de las dos basta sola, y el motivo está justo debajo.
 *
 * POR QUÉ EXISTE: `PolicyGuard.canActivate` devuelve `true` sin evaluar nada
 * cuando el handler no trae metadato de política. Un handler al que se le olvida
 * `@RequirePolicy` no falla: se abre. Ya pasó con `GET /audit`, que fue la única
 * de 33 rutas de dominio que esquivaba el guard durante meses, y su única puerta
 * era `exigirContexto`.
 *
 * Y `exigirContexto` es justo lo que hace indetectable el fallo desde fuera:
 * también responde 403 cuando no hay contexto, así que un test por HTTP que
 * comprueba «sin contexto deniega» pasa IGUAL con la política puesta y sin ella.
 * Medido el 05-09-2026 quitando `@RequirePolicy` de `/organizations`: los seis
 * tests de esa suite siguieron en verde. Por eso este test lee el metadato y no
 * el código de respuesta.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { REQUIRE_POLICY } from "./guards/policy.guard";

/**
 * Rutas que legítimamente NO llevan política, cada una con su motivo. Añadir
 * algo aquí es una decisión explícita; olvidarse de `@RequirePolicy` no lo es.
 */
const SIN_POLITICA = new Map<string, string>([
  ["/api/v1/session", "responde QUÉ sesión hay; exigir contexto para preguntarlo es circular"],
  [
    "/api/v1/contexts",
    "lista los contextos activables: por definición se llama ANTES de tener uno",
  ],
  [
    "/api/v1/contexts/actions/activate",
    "es lo que CREA el contexto que las demás exigen. Verificado el 05-09-2026: " +
      "busca la membresía dentro de la identidad de la sesión (`membresiasVigentes`), " +
      "así que pedir un contexto ajeno es indistinguible de pedir uno inexistente",
  ],
  [
    "/api/v1/admin/platform",
    "dice si la plataforma ya tiene dueño; hay que poder preguntarlo antes de serlo",
  ],
  [
    "/api/v1/admin/platform/actions/claim",
    "exigir platform.admin para reclamar platform.admin es circular. Verificado el " +
      "05-09-2026: el reclamo es `INSERT ... WHERE NOT EXISTS` bajo advisory lock, " +
      "y el segundo intento devuelve 409",
  ],
  ["/api/v1/auth/providers", "la pantalla de acceso necesita saber cómo se entra"],
  ["/api/v1/auth/login", "es la puerta"],
  ["/api/v1/auth/callback", "es la puerta"],
  ["/api/v1/auth/logout", "salir nunca se deniega"],
  ["/api/v1/auth/status", "diagnóstico de la puerta"],
  [
    "/api/v1/health/live",
    "sonda de vida: una sonda de alojamiento no trae cookie, y exigirle sesión " +
      "convertiría cada despliegue en un reinicio en bucle. No consulta nada ni " +
      "devuelve nada que no sea la palabra «ok»",
  ],
  [
    "/api/v1/health/ready",
    "sonda de disponibilidad, por lo mismo. Sí toca la base, así que guarda su " +
      "respuesta unos segundos para no ser un amplificador —el límite de " +
      "peticiones no la cubre: cuenta identidades y aquí no hay ninguna—, y no " +
      "dice versiones, ni conexiones, ni el mensaje del error",
  ],
  [
    "/api/v1/health",
    "alias de /health/ready, añadido en el merge del 07-09-2026 porque el " +
      "contrato declara /health a secas y las alertas del alojamiento apuntan " +
      "ahí. Devuelve exactamente lo mismo que ready() —no es una tercera " +
      "respuesta que mantener— y es pública por el mismo motivo: una sonda no " +
      "trae cookie. Esta línea la exigió este test, que vio la ruta nueva sin " +
      "política el día que apareció",
  ],
  [
    "/api/v1/auth/dev-login",
    "desarrollo: crea sesión de prueba cuando entradaDeDesarrolloHabilitada() " +
      "es verdad. No se registra en producción; exigir política sería una capa " +
      "falsa cuando el guard del controlador ya deniega",
  ],
]);

interface Capa {
  ruta: string;
  metodo: string;
  handler: unknown;
}

describe("cableado de políticas", () => {
  let app: INestApplication;
  let capas: Capa[];
  let reflector: Reflector;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    reflector = app.get(Reflector);

    // `_router` PRIMERO: en Express 4 el getter `app.router` lanza
    // «'app.router' is deprecated!» en vez de devolver nada, asi que probarlo
    // antes tumba la suite entera.
    const servidor = app.getHttpAdapter().getInstance();
    const pila = (servidor._router?.stack ?? servidor.router?.stack ?? []) as Array<{
      route?: { path: string; stack: Array<{ method: string; handle: unknown }> };
    }>;

    capas = pila
      .filter((c) => c.route)
      .flatMap((c) =>
        c.route!.stack.map((s) => ({
          ruta: c.route!.path,
          metodo: (s.method ?? "").toUpperCase(),
          handler: s.handle,
        })),
      );
  });

  afterAll(async () => {
    await app.close();
    await closePool();
  });

  it("se leyeron rutas del router: si no, el resto de este archivo no prueba nada", () => {
    // Sin esta comprobación, un cambio en la forma interna de Express dejaría
    // `capas` vacío y los tests de abajo pasarían recorriendo cero elementos.
    expect(capas.length).toBeGreaterThan(25);
    expect(capas.some((c) => c.ruta === "/api/v1/projects")).toBe(true);
  });

  // Express atiende el primer handler registrado y el segundo queda muerto sin aviso
  // (#209: dos POST /admin/organizations, el vivo denegaba siempre).
  it("ningún método+ruta está registrado dos veces", () => {
    const vistas = new Map<string, number>();
    for (const c of capas) vistas.set(`${c.metodo} ${c.ruta}`, (vistas.get(`${c.metodo} ${c.ruta}`) ?? 0) + 1);
    expect([...vistas].filter(([, n]) => n > 1).map(([k]) => k)).toEqual([]);
  });

  it("ninguna ruta de dominio se queda sin política declarada", () => {
    const desnudas = capas
      .filter((c) => !SIN_POLITICA.has(c.ruta))
      .filter((c) => {
        const fn = c.handler as { __handler?: unknown };
        // El handler que Express guarda es el wrapper de Nest; el metadato vive
        // en el método del controlador, que Nest cuelga como `__handler`.
        const objetivo = (fn.__handler ?? fn) as never;
        return !reflector.get(REQUIRE_POLICY, objetivo);
      })
      .map((c) => `${c.metodo} ${c.ruta}`);

    expect(desnudas, `rutas sin @RequirePolicy: ${desnudas.join(", ")}`).toEqual([]);
  });

  it("cada excepción de la lista blanca sigue existiendo como ruta", () => {
    // Una excepción a una ruta borrada es una puerta abierta esperando a que
    // alguien reuse el nombre.
    const rutas = new Set(capas.map((c) => c.ruta));
    const fantasmas = [...SIN_POLITICA.keys()].filter((r) => !rutas.has(r));
    expect(fantasmas, `exenciones que ya no corresponden a nada: ${fantasmas.join(", ")}`).toEqual(
      [],
    );
  });
});
