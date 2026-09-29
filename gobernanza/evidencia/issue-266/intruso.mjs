// Proceso AJENO que imita lo que en macOS hace el asignador de puertos efímeros
// (issue #266): acaba escuchando en 127.0.0.1 en el MISMO puerto que una prueba
// abrió con listen(0) sin dirección. Contesta como el 404 por defecto de Express.
// Recibe los puertos por un canal de control en 127.0.0.1:32660 (fuera de 3130-3151).
//
// Uso (base DESECHABLE, nunca vt_dev):
//   node gobernanza/evidencia/issue-266/intruso.mjs &
//   NODE_OPTIONS="--import=file:///<ruta>/gobernanza/evidencia/issue-266/espia.mjs" \
//     DATABASE_URL=… DATABASE_MIGRATION_URL=… npx vitest run <ficheros>   (en apps/api)
//   curl -s http://127.0.0.1:32660/stats     → avisos, robados, rechazados, peticiones
// Medido el 29-09-2026 (suite API entera, 120 ficheros): sin el arreglo 62
// binds robados, 838 peticiones robadas, 57 ficheros / 610 pruebas en rojo;
// con el arreglo 62 EADDRINUSE, 1 bind robado (el servidor en `::` que
// escuchar.test.ts abre A PROPÓSITO para ver el rechazo) y 0 peticiones
// robadas; 1472 pasan / 1 omitida.
import http from "node:http";
import { appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const LOG = join(tmpdir(), "vt-intruso-266.log");
const log = (s) => { appendFileSync(LOG, s + "\n"); };
const stats = { avisos: 0, robados: 0, rechazados: 0, peticiones: 0 };

const control = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  if (u.pathname === "/stats") { res.end(JSON.stringify(stats)); return; }
  const port = Number(u.searchParams.get("port"));
  const dir = u.searchParams.get("address");
  stats.avisos++;
  const s = http.createServer((q, r) => {
    stats.peticiones++;
    log(`PETICION robada puerto=${port} ${q.method} ${q.url}`);
    r.writeHead(404, { "content-type": "text/html; charset=utf-8" });
    r.end(`<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><title>Error</title></head><body><pre>Cannot ${q.method} ${q.url}</pre></body></html>\n`);
  });
  s.on("error", (e) => {
    stats.rechazados++;
    log(`bind 127.0.0.1:${port} (la prueba escucha en ${dir}) -> ${e.code}`);
    res.end("rechazado");
  });
  s.listen(port, "127.0.0.1", () => {
    stats.robados++;
    log(`bind 127.0.0.1:${port} (la prueba escucha en ${dir}) -> OK, robado`);
    s.unref();
    res.end("robado");
  });
});
control.listen(32660, "127.0.0.1", () => log(`intruso listo pid=${process.pid}`));
