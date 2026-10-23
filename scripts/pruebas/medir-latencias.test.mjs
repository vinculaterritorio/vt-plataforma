// El instrumento de latencias espera al límite por identidad (#462). Con una
// sola sesión, pasado el límite el API responde 429 + Retry-After; esa espera no
// es latencia del producto y la clase no puede quedarse sin muestras por ella.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const GUION = fileURLToPath(new URL("../medir-latencias.mjs", import.meta.url));

function correr(base, { args = [], env = {} } = {}) {
  return new Promise((ok) => {
    const hijo = spawn(process.execPath, [GUION, ...args], {
      env: { ...process.env, VT_MEDIR_BASE: base, VT_MEDIR_SID: "sid-de-prueba", VT_MEDIR_N: "30", VT_MEDIR_CONCURRENCIA: "6", ...env },
    });
    let salida = "";
    hijo.stdout.on("data", (d) => (salida += d));
    hijo.stderr.on("data", (d) => (salida += d));
    hijo.on("close", (codigo) => ok({ codigo, salida }));
  });
}

test("un 429 con Retry-After se espera y se repite: la clase se mide entera", async () => {
  let atendidas = 0;
  const servidor = createServer((req, res) => {
    atendidas++;
    // Las peticiones 13 a 18 chocan con el límite, como una ventana agotada.
    if (atendidas >= 13 && atendidas <= 18) {
      res.writeHead(429, { "retry-after": "1", "content-type": "application/json" });
      return res.end("{}");
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end("[]");
  });
  await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
  const { port } = servidor.address();
  try {
    const { salida } = await correr(`http://127.0.0.1:${port}`);
    assert.match(salida, /✓ lecturas \(perf-1\): p95 \d+ ms · umbral 2000 ms · 30 muestras/);
    assert.match(salida, /6 petición\(es\) esperaron al límite por identidad/);
  } finally {
    servidor.close();
  }
});

test("las escrituras van con su propia sesión y un cuerpo que el alta acepta (#463)", async () => {
  let cuerposMalos = 0;
  const servidor = createServer((req, res) => {
    if (req.method !== "POST") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end("[]");
    }
    let cuerpo = "";
    req.on("data", (d) => (cuerpo += d));
    req.on("end", () => {
      // Como el API: sólo quien puede registrar necesidades escribe.
      if (!String(req.headers.cookie).includes("vt_sid=sid-que-escribe")) {
        res.writeHead(403, { "content-type": "application/json" });
        return res.end("{}");
      }
      const leido = JSON.parse(cuerpo || "{}");
      if (typeof leido.description !== "string" || leido.description === "") cuerposMalos++;
      res.writeHead(201, { "content-type": "application/json" });
      res.end("{}");
    });
  });
  await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
  const { port } = servidor.address();
  try {
    const base = `http://127.0.0.1:${port}`;
    const sinSesion = await correr(base, { args: ["--escribir-de-verdad"] });
    assert.match(sinSesion.salida, /escrituras \(perf-2\): NO MEDIDO — sin VT_MEDIR_SID_ESCRITURA/);

    const conSesion = await correr(base, {
      args: ["--escribir-de-verdad"],
      env: { VT_MEDIR_SID_ESCRITURA: "sid-que-escribe" },
    });
    assert.match(conSesion.salida, /✓ escrituras \(perf-2\): p95 \d+ ms · umbral 2500 ms · 30 muestras/);
    assert.equal(cuerposMalos, 0, "el cuerpo del alta lleva description");
  } finally {
    servidor.close();
  }
});

test("las lecturas se reparten entre las sesiones de VT_MEDIR_SIDS (#468)", async () => {
  const vistas = new Set();
  const servidor = createServer((req, res) => {
    if (req.method === "GET") vistas.add(String(req.headers.cookie));
    res.writeHead(200, { "content-type": "application/json" });
    res.end("[]");
  });
  await new Promise((ok) => servidor.listen(0, "127.0.0.1", ok));
  const { port } = servidor.address();
  try {
    const { salida } = await correr(`http://127.0.0.1:${port}`, { env: { VT_MEDIR_SIDS: "sid-a,sid-b,sid-c" } });
    assert.match(salida, /sesiones {4}: 3 de lectura/);
    assert.deepEqual([...vistas].sort(), ["vt_sid=sid-a", "vt_sid=sid-b", "vt_sid=sid-c"]);
  } finally {
    servidor.close();
  }
});
