/**
 * #266: el servidor de cada prueba HTTP escucha donde la prueba le habla.
 *
 * Dos lados. El de comportamiento: con `escucharEnLoopback` otro proceso ya no
 * puede quedarse con 127.0.0.1 en el puerto de la prueba (EADDRINUSE) y la
 * petición la contesta Nest. El estático: ningún fichero vuelve a abrir un
 * servidor de prueba con `listen(0)` sin dirección, que es lo que dejó a
 * `personas-asignacion-http` recibiendo el 404 en HTML de otro servidor.
 */
import "reflect-metadata";
import { describe, it, expect, afterEach } from "vitest";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import http from "node:http";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { HOST_DE_PRUEBA, escucharEnLoopback, origenDePrueba } from "./escuchar";

const SRC = join(__dirname, "..");

function ficherosTs(dir: string): string[] {
  const salida: string[] = [];
  // Ruta derivada de __dirname; sin entrada externa.
  // eslint-disable-next-line security/detect-non-literal-fs-filename
  for (const nombre of readdirSync(dir)) {
    const ruta = join(dir, nombre);
    // eslint-disable-next-line security/detect-non-literal-fs-filename
    if (statSync(ruta).isDirectory()) salida.push(...ficherosTs(ruta));
    else if (ruta.endsWith(".ts")) salida.push(ruta);
  }
  return salida;
}

/** Un servidor ajeno que intenta 127.0.0.1 en ese puerto. Devuelve el resultado del bind. */
function intentarRobar(puerto: number): Promise<{ codigo: string; server: http.Server }> {
  const ajeno = http.createServer((_q, r) => {
    r.writeHead(404, { "content-type": "text/html" });
    r.end("<!DOCTYPE html>ajeno");
  });
  return new Promise((resolve) => {
    ajeno.once("error", (e: NodeJS.ErrnoException) => resolve({ codigo: e.code ?? "?", server: ajeno }));
    ajeno.listen(puerto, HOST_DE_PRUEBA, () => resolve({ codigo: "OK", server: ajeno }));
  });
}

describe("#266 · servidor de prueba en loopback", () => {
  let app: INestApplication | undefined;
  const abiertos: http.Server[] = [];

  afterEach(async () => {
    for (const s of abiertos.splice(0)) if (s.listening) await new Promise((r) => s.close(r));
    await app?.close();
    app = undefined;
  });

  it("escucharEnLoopback deja el puerto tomado en 127.0.0.1: el ajeno recibe EADDRINUSE y contesta Nest", async () => {
    const moduleRef = await Test.createTestingModule({}).compile();
    app = moduleRef.createNestApplication({ logger: false });
    const origen = await escucharEnLoopback(app);
    const puerto = Number(new URL(origen).port);
    expect(origen).toBe(`http://127.0.0.1:${puerto}`);

    const robo = await intentarRobar(puerto);
    abiertos.push(robo.server);
    expect(robo.codigo).toBe("EADDRINUSE");

    const res = await fetch(`${origen}/no-existe`);
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/json");
  });

  it("origenDePrueba se niega con un servidor que escucha en :: (la causa de #266)", async () => {
    const s = http.createServer();
    abiertos.push(s);
    await new Promise<void>((r) => s.listen(0, r));
    expect(() => origenDePrueba(s)).toThrow(/#266/);
  });

  it("ningún servidor de prueba abre listen(0) sin dirección", () => {
    const culpables: string[] = [];
    for (const ruta of ficherosTs(SRC)) {
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      const texto = readFileSync(ruta, "utf8");
      if (/\.listen\(\s*0\s*\)|startOIDCMockServer\(\s*0\s*\)/.test(texto)) {
        culpables.push(relative(SRC, ruta).replaceAll("\\", "/"));
      }
    }
    expect(culpables, "usa escucharEnLoopback(app) o pasa HOST_DE_PRUEBA (#266)").toEqual([]);
  });
});
