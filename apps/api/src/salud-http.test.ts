/**
 * Salud del servicio — VT-NFR-OBS-001 y VT-INT-OBS-001, por HTTP.
 *
 * Lo que se prueba no es «devuelve 200»: eso lo hace cualquier cosa. Se prueba
 * lo que hace útil a un endpoint de salud y peligroso si está mal:
 *
 *   · responde SIN sesión, porque una sonda no trae cookie;
 *   · `live` no depende de nada externo y `ready` sí, que es la diferencia
 *     entre reiniciar el proceso y sacarlo del reparto de tráfico;
 *   · no cuenta versiones, ni cadenas de conexión, ni mensajes de error;
 *   · `ready` guarda su respuesta unos segundos, porque si no es un
 *     amplificador: barato para quien lo llama y caro para quien lo sirve.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { cerrarPool } from "./db/pool";
import { olvidarSalud } from "./controllers/health.controller";
import { escucharEnLoopback } from "./pruebas/escuchar";

interface Comprobacion {
  nombre: string;
  estado: string;
  latenciaMs: number | null;
  nota?: string;
}
interface Salud {
  estado: string;
  comprobaciones: Comprobacion[];
}

describe("VT-NFR-OBS-001 · salud del servicio", () => {
  let app: INestApplication;
  let baseUrl: string;

  const pedir = (ruta: string) => fetch(`${baseUrl}/api/v1${ruta}`);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
  });

  beforeEach(() => olvidarSalud());

  afterAll(async () => {
    delete process.env.AI_KILL_SWITCH;
    await app.close();
    await closePool();
  });

  it("responden sin sesión: una sonda no trae cookie", async () => {
    expect((await pedir("/health/live")).status).toBe(200);
    expect((await pedir("/health/ready")).status).toBe(200);
  });

  it("`live` no mira nada externo, y por eso puede decir que sí siempre", async () => {
    const cuerpo = (await (await pedir("/health/live")).json()) as { estado: string };
    expect(cuerpo.estado).toBe("ok");
    // Si `live` trajera comprobaciones, estaría mirando dependencias, y un hipo
    // del pool haría que el alojamiento reiniciase el proceso.
    expect((cuerpo as unknown as Salud).comprobaciones).toBeUndefined();
  });

  it("`ready` sí comprueba la base, y lo dice con su latencia", async () => {
    const cuerpo = (await (await pedir("/health/ready")).json()) as Salud;
    const base = cuerpo.comprobaciones.find((c) => c.nombre === "base-de-datos");

    expect(base?.estado).toBe("ok");
    expect(base?.latenciaMs).toBeGreaterThanOrEqual(0);
    expect(cuerpo.estado).toBe("ok");
  });

  it("lo que no se midió no lleva latencia: la IA dice null, no «0 ms» (#332, S-30)", async () => {
    const cuerpo = (await (await pedir("/health/ready")).json()) as Salud;
    const ia = cuerpo.comprobaciones.find((c) => c.nombre === "asistencia-ia");

    expect(ia).toBeDefined();
    // `toBeNull`, no `toBeFalsy`: un 0 también es falsy y es justo lo que se retira.
    expect(ia?.latenciaMs).toBeNull();
  });

  it("con el interruptor de la IA puesto queda DEGRADADO, no caído", async () => {
    // El producto está diseñado para seguir sin IA (VT-BPM-003). Un 503 aquí
    // sacaría del tráfico un servicio que funciona.
    process.env.AI_KILL_SWITCH = "true";
    olvidarSalud();

    const res = await pedir("/health/ready");
    expect(res.status).toBe(200);
    const cuerpo = (await res.json()) as Salud;
    expect(cuerpo.estado).toBe("degradado");
    expect(cuerpo.comprobaciones.find((c) => c.nombre === "asistencia-ia")?.estado).toBe(
      "degradado",
    );

    delete process.env.AI_KILL_SWITCH;
  });

  it("no cuenta nada de dentro: ni versiones, ni conexiones, ni SQL", async () => {
    const crudo = await (await pedir("/health/ready")).text();

    // Son endpoints públicos: lo que digan lo lee cualquiera.
    expect(crudo).not.toMatch(/postgres|password|vt_app|127\.0\.0\.1|localhost|:5\d{4}/i);
    expect(crudo).not.toMatch(/select|from |version|node|nest/i);
  });

  it("`ready` guarda su respuesta: no es un amplificador", async () => {
    const primera = (await (await pedir("/health/ready")).json()) as Salud;
    const segunda = (await (await pedir("/health/ready")).json()) as Salud;

    // La misma latencia medida en las dos significa que la segunda NO consultó:
    // dos consultas reales dan dos números distintos salvo casualidad, y por eso
    // se compara el objeto entero y no sólo el estado.
    expect(segunda).toEqual(primera);
  });

  /*
   * EL LADO QUE DEBE FALLAR DE VERDAD: la base configurada y sin responder.
   *
   * Hace falta este caso y no basta con el de abajo, y se descubrió
   * saboteando: quitando la consulta ENTERA del controlador, la suite seguía en
   * 8 de 8, porque el único caso rojo era el de «no hay base configurada» y ése
   * ni siquiera llega a consultar. Una comprobación de salud que pasa sin haber
   * comprobado nada es peor que no tenerla.
   *
   * Se apunta el pool a un puerto muerto. Hay que CERRARLO antes: `obtenerPool`
   * recuerda que ya lo intentó, así que cambiar la variable sin cerrar no
   * cambia nada.
   */
  it("con la base configurada pero sin responder, «ready» también dice 503", async () => {
    const url = process.env.DATABASE_URL;
    const espera = process.env.DATABASE_CONNECTION_TIMEOUT_MS;

    await cerrarPool();
    process.env.DATABASE_URL = "postgresql://vt_app:x@127.0.0.1:1/vt";
    process.env.DATABASE_CONNECTION_TIMEOUT_MS = "300";
    olvidarSalud();

    const res = await pedir("/health/ready");
    expect(res.status).toBe(503);
    const cuerpo = (await res.json()) as Salud;
    expect(cuerpo.comprobaciones.find((c) => c.nombre === "base-de-datos")?.estado).toBe("caido");

    // Y el mensaje del error no sale: puede traer la cadena de conexión.
    expect(JSON.stringify(cuerpo)).not.toMatch(/127.0.0.1|ECONNREFUSED|vt_app/i);

    await cerrarPool();
    if (url !== undefined) process.env.DATABASE_URL = url;
    if (espera === undefined) delete process.env.DATABASE_CONNECTION_TIMEOUT_MS;
    else process.env.DATABASE_CONNECTION_TIMEOUT_MS = espera;
    olvidarSalud();
  });

  /*
   * EL LADO QUE DEBE FALLAR, sin mocks.
   *
   * Se quita la configuración de la base, que es lo que ve el proceso cuando no
   * la tiene. Cerrar el pool NO sirve: `cerrarPool` deja `intentado = false` y
   * la siguiente consulta lo vuelve a abrir, así que la prueba salía en verde
   * midiendo una base perfectamente viva. Medido al escribirla.
   */
  it("sin base que responda, «ready» dice 503 y «live» sigue diciendo que sí", async () => {
    const url = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    olvidarSalud();

    const res = await pedir("/health/ready");
    expect(res.status).toBe(503);
    const cuerpo = (await res.json()) as Salud;
    expect(cuerpo.estado).toBe("caido");
    const base = cuerpo.comprobaciones.find((c) => c.nombre === "base-de-datos");
    expect(base?.estado).toBe("caido");
    // Sin base configurada no hay consulta que medir (#332, S-30).
    expect(base?.latenciaMs).toBeNull();

    // Y esto es lo que separa las dos rutas: el proceso sigue vivo, así que el
    // alojamiento tiene que sacarlo del tráfico, no reiniciarlo.
    expect((await pedir("/health/live")).status).toBe(200);

    process.env.DATABASE_URL = url;
    olvidarSalud();
  });

  it("y la olvida: no se queda con una foto vieja para siempre", async () => {
    const antes = (await (await pedir("/health/ready")).json()) as Salud;
    olvidarSalud();
    process.env.AI_KILL_SWITCH = "true";
    const despues = (await (await pedir("/health/ready")).json()) as Salud;

    expect(antes.estado).toBe("ok");
    expect(despues.estado).toBe("degradado");
    delete process.env.AI_KILL_SWITCH;
  });

  /*
   * EL COMMIT — #237. Lo único de identidad que publica este endpoint público.
   *
   * Se prueba por la ruta que lee el vigía (`/health`) y por `ready`, que
   * comparten cuerpo. `olvidarSalud()` antes de cada petición: el commit va
   * dentro de la respuesta cacheada. En la máquina de pruebas no existe
   * `apps/api/.vt-commit` (sólo lo escribe el Dockerfile), así que manda la
   * variable; la precedencia del fichero se prueba en `identidad-de-build.test.ts`.
   */
  describe("#237 · el commit desplegado", () => {
    const original = process.env.VT_COMMIT;
    const conCommit = async (valor: string | undefined, ruta = "/health") => {
      if (valor === undefined) delete process.env.VT_COMMIT;
      else process.env.VT_COMMIT = valor;
      olvidarSalud();
      const res = await pedir(ruta);
      const crudo = await res.text();
      return { res, crudo, cuerpo: JSON.parse(crudo) as Salud & { commit?: unknown } };
    };

    afterAll(() => {
      if (original === undefined) delete process.env.VT_COMMIT;
      else process.env.VT_COMMIT = original;
      olvidarSalud();
    });

    it("con VT_COMMIT válido, /health y /health/ready lo publican", async () => {
      const sha = "0123456789abcdef0123456789abcdef01234567";
      expect((await conCommit(sha)).cuerpo.commit).toBe(sha);
      expect((await conCommit(sha, "/health/ready")).cuerpo.commit).toBe(sha);
      expect((await conCommit(sha.slice(0, 7))).cuerpo.commit).toBe(sha.slice(0, 7));
    });

    it("sin VT_COMMIT el campo está y vale null: ausente sería ambiguo", async () => {
      const { cuerpo } = await conCommit(undefined);
      expect(cuerpo).toHaveProperty("commit");
      expect(cuerpo.commit).toBeNull();
    });

    it("un valor que no es SHA da null y NO se refleja en la respuesta", async () => {
      for (const malo of [
        "<script>alert(1)</script>",
        "abc1234-sucio",
        "abc1234 NODE_ENV=production",
        "deadbee\"}, \"inyectado\": true",
        "ABCDEF1234",
        "desconocido",
      ]) {
        const { cuerpo, crudo } = await conCommit(malo);
        expect(cuerpo.commit, malo).toBeNull();
        expect(crudo, malo).not.toContain(malo);
        expect(crudo).not.toMatch(/inyectado|script|sucio|NODE_ENV/);
      }
    });

    it("no publica nada más del entorno: las claves son exactamente tres", async () => {
      const sha = "fedcba9";
      const { cuerpo, crudo } = await conCommit(sha);
      expect(Object.keys(cuerpo).sort()).toEqual(["commit", "comprobaciones", "estado"]);
      // Ningún otro valor del entorno aparece en la respuesta. Se miran los de
      // 5 o más caracteres: más cortos coinciden por azar con «ok» o un número.
      const filtrados = Object.entries(process.env)
        .filter(([k, v]) => k !== "VT_COMMIT" && typeof v === "string" && v.length >= 5)
        .filter(([, v]) => crudo.includes(v as string))
        .map(([k]) => k);
      expect(filtrados).toEqual([]);
      // Y las viejas prohibiciones siguen: ni versiones, ni runtime, ni conexión.
      expect(crudo).not.toMatch(/version|node|nest|postgres|localhost|production|development/i);
    });
  });
});
