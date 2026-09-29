/**
 * Una sesión que NO SE PUDO LEER deja rastro; una que no existe, no.
 *
 * Las dos responden lo mismo al cliente —401 «Tu sesión no está activa»— y eso
 * está bien: se falla cerrado. Lo que no puede ser es que también sean iguales
 * en el servidor, porque entonces «la base está caída o es la equivocada» se lee
 * como «a esa persona se le caducó la sesión», que es la respuesta más normal
 * que existe.
 *
 * LO QUE COSTÓ, y por eso hay una prueba en vez de una nota. El 09-09-2026 la
 * suite de navegador dejó 85 fallos. En 48 de ellos el navegador mandaba una
 * cookie recién acuñada y recibía este 401; las capturas enseñaban la pantalla
 * de acceso, así que se buscó una regresión en el frontend y se anotó un
 * sospechoso —la auto-activación de contexto rotando el sid— que las trazas de
 * red terminaron refutando: no había NI UNA petición de activación, el 401
 * llegaba en la primera lectura de sesión. Una línea en la consola del API lo
 * habría dicho en el primer minuto.
 *
 * El hermano de al lado —el `catch` de la capacidad de plataforma (C-16)— ya
 * llevaba su aviso, con este mismo razonamiento escrito encima. La lectura de
 * la sesión se había quedado atrás.
 *
 * Los dos lados de cada control, más el tercero que importa aquí: que el aviso
 * no inunde. Una base caída son miles de peticiones por minuto.
 */
import "reflect-metadata";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { sessionStore } from "../auth/session.store";
import { RequestContextMiddleware, reiniciarAvisoDeSesion } from "./request-context.middleware";

/** 64 hex: la forma que el almacén acepta antes de mirar la tabla. */
const SID = "a".repeat(64);

function peticion() {
  const req = { headers: { cookie: `vt_sid=${SID}` } } as any;
  /*
   * El doble era `{}` a secas, y eso dejó de valer el 17-09-2026: el middleware
   * escribe `X-Correlation-Id` en la respuesta (#176), y una `Response` de
   * Express siempre tiene `setHeader`. Un doble que no se parece a lo que el
   * código recibe de verdad no prueba lo que dice probar — aquí reventaba con
   * «setHeader is not a function», que es el propio doble fallando, no el
   * middleware.
   *
   * Se recogen las cabeceras para poder mirarlas, que es lo que permite la
   * comprobación del final.
   */
  const cabeceras: Record<string, string> = {};
  const res = {
    setHeader(nombre: string, valor: string) {
      cabeceras[nombre.toLowerCase()] = valor;
    },
  } as any;
  let llamado = false;
  const next = () => {
    llamado = true;
  };
  return { req, res, next, cabeceras, siguio: () => llamado };
}

describe("una sesión ilegible no se disfraza de sesión caducada", () => {
  let escrito: string[];
  let consola: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    reiniciarAvisoDeSesion();
    escrito = [];
    consola = vi.spyOn(console, "error").mockImplementation((...partes: unknown[]) => {
      escrito.push(partes.map(String).join(" "));
    });
  });

  afterEach(() => {
    consola.mockRestore();
    vi.restoreAllMocks();
    reiniciarAvisoDeSesion();
  });

  it("LADO ROJO: si la lectura revienta, la petición sigue sin sesión Y queda escrito el motivo", async () => {
    // Con `code`, como los errores de red de Node y los de pg. El mensaje lleva
    // un correo a propósito: desde #278 el aviso escribe el código y nunca el
    // mensaje, y sin un correo ahí «no lo repite» no podría fallar.
    vi.spyOn(sessionStore, "obtener").mockRejectedValue(
      Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:55432 (persona.prueba278@correo.cl)"), {
        code: "ECONNREFUSED",
      }),
    );

    const { req, res, next, siguio } = peticion();
    await new RequestContextMiddleware().use(req, res, next);

    // Falla cerrado: ni contexto ni sesión, y la cadena de middlewares continúa.
    expect(siguio(), "el middleware tragó la petición en vez de seguir").toBe(true);
    expect(req.context, "montó un contexto sin sesión").toBeUndefined();
    expect(req.session, "montó una sesión que no pudo leer").toBeUndefined();

    // Y no en silencio. Sin esta parte, el control existe y no se ve.
    expect(escrito, "no se escribió nada: el motivo se perdió").toHaveLength(1);
    expect(escrito[0]).toContain("no se pudo LEER la sesión");
    // El código del motor: sin él el aviso dice «algo falló» y no sirve.
    expect(escrito[0]).toContain("código=ECONNREFUSED");
    // Y el mensaje no (#278, data/privacidad.md §2).
    expect(escrito[0], "el aviso repite el mensaje del error").not.toContain("persona.prueba278@correo.cl");
    expect(escrito[0], "el aviso repite el mensaje del error").not.toContain("127.0.0.1:55432");
    // Y hacia dónde mirar, que es la diferencia entre un aviso y una pista.
    expect(escrito[0]).toContain("DATABASE_URL");
  });

  it("LADO VERDE: un sid que sencillamente no existe no escribe nada", async () => {
    vi.spyOn(sessionStore, "obtener").mockResolvedValue(undefined);

    const { req, res, next, siguio } = peticion();
    await new RequestContextMiddleware().use(req, res, next);

    expect(siguio()).toBe(true);
    expect(req.session).toBeUndefined();
    // Una cookie vieja es lo más corriente del mundo. Si esto escribiera, el
    // aviso del otro lado quedaría enterrado entre ruido y no serviría de nada.
    expect(escrito, "una sesión inexistente ensució el registro").toHaveLength(0);
  });

  it("no inunda, y los que se calla no desaparecen: los cuenta", async () => {
    vi.spyOn(sessionStore, "obtener").mockRejectedValue(new Error("la base no contesta"));
    const fallar = async () => {
      const { req, res, next } = peticion();
      await new RequestContextMiddleware().use(req, res, next);
    };

    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-09-09T12:00:00Z"));
      await fallar();
      await fallar();
      await fallar();

      // Una base caída son miles de peticiones por minuto: un aviso por cada una
      // es otra forma de no decir nada.
      expect(escrito, "un aviso por petición inunda el registro").toHaveLength(1);
      expect(escrito[0]).toContain("(1 vez");

      // Pasado el minuto vuelve a hablar, y los DOS que se calló entran en la
      // cuenta. Sin esto, silenciar sería perder.
      vi.setSystemTime(new Date("2026-09-09T12:01:01Z"));
      await fallar();

      expect(escrito, "pasado el minuto no volvió a avisar").toHaveLength(2);
      expect(escrito[1], "los avisos callados se perdieron en vez de contarse").toContain(
        "(3 veces",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("y aun asi la respuesta lleva el identificador de correlacion", async () => {
    // El caso mas dificil: la base no contesta. Justo entonces hace mas falta
    // poder cruzar esta peticion con el log del servidor, porque el cliente ve
    // un 401 identico al de una sesion caducada (#176, y la razon es #H-03).
    vi.spyOn(sessionStore, "obtener").mockRejectedValue(new Error("la base no contesta"));
    const { req, res, next, cabeceras } = peticion();
    await new RequestContextMiddleware().use(req, res, next);

    expect(cabeceras["x-correlation-id"]).toBeTruthy();
    expect(cabeceras["x-correlation-id"]).toBe(req.correlationId);
  });
});
