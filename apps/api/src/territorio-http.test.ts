/**
 * `GET /territorio/*` — el catálogo del Estado, por HTTP y contra la base real.
 *
 * Lo que se afirma aquí no es «responde 200»: es que el catálogo que sale por el
 * API es el mismo país que entró por la migración 0057, en el orden en que se
 * lee, y que un filtro imposible no se disfraza de región vacía.
 */
import "reflect-metadata";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import type { AddressInfo } from "node:net";
import { closePool } from "@vt/auth";
import { AppModule } from "./app.module";
import { acunarSesion } from "./tools/acunar-sesion";
import { MARIA_VT_IDENTITY, ORG_UNACH, MEMBERSHIP_MARIA_UNACH } from "./mocks/mock-corpus";
import { escucharEnLoopback } from "./pruebas/escuchar";

describe("GET /territorio", () => {
  let app: INestApplication;
  let baseUrl: string;
  let sid: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api/v1");
    await app.init();
    await escucharEnLoopback(app);
    baseUrl = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
    const s = await acunarSesion({
      identityId: MARIA_VT_IDENTITY,
      organizationId: ORG_UNACH,
      membershipId: MEMBERSHIP_MARIA_UNACH,
      ttlSeconds: 600,
    });
    sid = s.sid;
  });

  afterAll(async () => {
    await app.close();
    await closePool();
  });

  const pedir = (ruta: string) =>
    fetch(`${baseUrl}/api/v1${ruta}`, { headers: { cookie: `vt_sid=${sid}` } });

  it("las 16 regiones, de NORTE A SUR y no por código", async () => {
    const res = await pedir("/territorio/regiones");
    expect(res.status).toBe(200);
    const regiones = (await res.json()) as {
      codigo: string;
      nombre: string;
      nombreCorto: string;
      orden: number;
    }[];
    expect(regiones).toHaveLength(16);

    // La primera es Arica y Parinacota, cuyo código es 15: ordenar por código
    // pondría el país del revés, y es el error que se comete al mirar la clave.
    expect(regiones[0]!.codigo).toBe("15");
    expect(regiones[0]!.nombre).toMatch(/Arica/);
    expect(regiones.at(-1)!.codigo).toBe("12");
    expect(regiones.at(-1)!.nombre).toMatch(/Magallanes/);
    expect(regiones.map((r) => r.orden)).toEqual([...Array(16)].map((_, i) => i + 1));

    /*
     * El oficial y el corto son DOS cosas y las dos salen. El Estado llama a la
     * 13 «Metropolitana de Santiago»; ningún desplegable escribe eso, y la
     * canonización del frontend compara exacto contra «Metropolitana». Mandar
     * sólo el oficial convertiría en «sin ubicar» a quien sí declaró su comuna.
     */
    const rm = regiones.find((r) => r.codigo === "13")!;
    expect(rm.nombre).toBe("Metropolitana de Santiago");
    expect(rm.nombreCorto).toBe("Metropolitana");
    const aysen = regiones.find((r) => r.codigo === "11")!;
    expect(aysen.nombre).toMatch(/Ibáñez/);
    expect(aysen.nombreCorto).toBe("Aysén");
  });

  it("las 346 comunas del país", async () => {
    const res = await pedir("/territorio/comunas");
    expect(res.status).toBe(200);
    const comunas = (await res.json()) as { cut: string; nombre: string; region: string }[];
    expect(comunas).toHaveLength(346);
    // Sin tope y sin páginas: el tamaño no es función de los datos de nadie.
    expect(new Set(comunas.map((c) => c.cut)).size).toBe(346);
    for (const c of comunas) expect(c.cut.slice(0, 2)).toBe(c.region);
  });

  it("filtra por región, y son las que el censo dice", async () => {
    const res = await pedir("/territorio/comunas?region=16");
    const comunas = (await res.json()) as { cut: string; nombre: string }[];
    expect(comunas).toHaveLength(21); // Ñuble
    expect(comunas.map((c) => c.nombre)).toContain("Chillán Viejo");
    /*
     * Por nombre dentro de la región, y ordenadas EN ESPAÑOL. Se compara contra
     * `localeCompare('es')` a propósito: es el orden que espera quien lee la
     * lista, no el que da la colación de la base. Con la de la base —`en_US`—
     * `Ñiquén` salía la ÚLTIMA, después de Yungay, en la región que le da nombre
     * al producto.
     */
    expect(comunas.map((c) => c.nombre)).toEqual(
      [...comunas.map((c) => c.nombre)].sort((a, b) => a.localeCompare(b, "es")),
    );
    const nombres = comunas.map((c) => c.nombre);
    expect(nombres.indexOf("Ñiquén")).toBe(nombres.indexOf("Ninhue") + 1);
  });

  it("un `region` que no tiene forma de código NO devuelve una lista vacía", async () => {
    /*
     * Devolver cero comunas para «Ñuble» escrito con letras se leería como «esa
     * región no tiene comunas», que no es un estado del país. Se ignora el
     * filtro y se devuelven todas: la pantalla puede filtrar, pero el API no
     * inventa un vacío.
     */
    const res = await pedir("/territorio/comunas?region=Ñuble");
    expect(res.status).toBe(200);
    expect((await res.json()) as unknown[]).toHaveLength(346);
  });

  it("una región que existe como código pero no en Chile devuelve vacío de verdad", async () => {
    // `99` sí tiene forma de código y no existe: aquí el vacío SÍ es la respuesta
    // correcta, y se distingue del caso de arriba.
    const res = await pedir("/territorio/comunas?region=99");
    expect(res.status).toBe(200);
    expect((await res.json()) as unknown[]).toHaveLength(0);
  });

  it("sin sesión no se sirve: es catálogo público, pero la puerta es la misma", async () => {
    const res = await fetch(`${baseUrl}/api/v1/territorio/regiones`);
    expect(res.status).toBe(401);
  });
});
