/**
 * ACEPTACIÓN — Seguridad: revocación de acceso en tiempo inmediato y secretos
 * fuera del código, los repositorios y las respuestas (VT-SEC-AUTH-002,
 * VT-SEC-SECRET-001 · P0).
 *
 * Fuente de la obligación: definicion/ ANX-01 + ANX-02 (tests/aceptacion/
 * requisitos.json). Las aserciones se escriben contra el criterio, no contra
 * el código:
 *
 *   VT-SEC-AUTH-002 · «revocar accesos críticos en tiempo razonablemente
 *   inmediato»: con la membresía revocada, la PETICIÓN SIGUIENTE con la misma
 *   sesión ya no entra al dominio (403 VT_CONTEXT_INVALID, sin esperar
 *   caducidades ni reinicios). El control positivo: justo antes, la misma
 *   sesión creaba necesidades; y la identidad sigue pudiendo ejercer su
 *   derecho de acceso a sus datos — lo que se cortó es el acceso de la
 *   organización, no la persona.
 *
 *   VT-SEC-SECRET-001 · «no almacenar secretos en código, repositorios
 *   públicos o logs»: dos frentes reproducibles —
 *     (a) el árbol de fuentes no contiene credenciales horneadas (cadenas de
 *         conexión con clave, claves de API de proveedores, llaves privadas);
 *     (b) las respuestas del API —incluidos los sobres de error y los
 *         endpoints públicos— no filtran las credenciales del entorno ni la
 *         cookie de sesión: provocar 400/401/403/404 no saca un secreto.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createHash, randomUUID } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { arrancar, type AplicacionDePrueba, type PersonaPropia } from "./arnes";
import { CARLA_VT_IDENTITY } from "../mocks/mock-corpus";

const MARCA = `seg4-${Date.now().toString(36)}`;

interface Envelope {
  error?: { code?: string; message?: string; correlationId?: string };
}

describe("Aceptación Seguridad — VT-SEC-AUTH-002 · VT-SEC-SECRET-001", () => {
  let api: AplicacionDePrueba;
  let orgPropia: PersonaPropia;
  /** Segunda organización propia: su membresía jamás se revoca (provocaciones). */
  let orgControl: PersonaPropia;
  /** Carla con identidad pero SIN contexto: para el 403 de dominio sin contexto. */
  const SID_SIN_CONTEXTO = randomUUID();
  let necesidadCreada: string | undefined;

  beforeAll(async () => {
    api = await arrancar(MARCA);
    orgPropia = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Empresa de revocación",
      kind: "empresa",
      rol: "representante_empresarial",
    });
    // Con identidad pero SIN membresía activa: la sesión existe pero no tiene
    // contexto, que es la forma del arnés de registrar una identidad sin
    // contexto activo.
    await api.acuñarSesion(SID_SIN_CONTEXTO, {
      identityId: CARLA_VT_IDENTITY,
      displayName: "Carla Muñoz",
    });
    // Una segunda organización propia con la membresía SIEMPRE activa: sirve
    // para provocar errores en la prueba de secretos, independientemente de
    // que la primera haya revocado la suya.
    orgControl = await api.crearOrganizacionPropia({
      marca: MARCA,
      nombre: "Organización de control",
      kind: "empresa",
      rol: "representante_empresarial",
    });
  });

  afterAll(async () => {
    // Las filas propias de la corrida: la necesidad de control, la membresía
    // (revocada en la prueba), la identidad, la persona y la organización. Las
    // sesiones y los audit_event quedan: evidencia append-only.
    if (necesidadCreada) {
      await api.migrador.comoOrg(orgPropia.org, `DELETE FROM need WHERE id = $1`, [necesidadCreada]);
    }
    const hash = (sid: string) => createHash("sha256").update(sid, "utf8").digest("hex");
    for (const p of [orgPropia, orgControl]) {
      if (!p) continue;
      await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hash(p.sid)]);
      // Lo que cuelga de estas identidades u organizaciones propias: el
      // origen de los campos (field_origin.decided_by), la evidencia de que
      // se ejerció el derecho de acceso (privacy_request), los eventos que
      // escribieron como actor (audit_event.actor_identity) y la membresía.
      // Todo con la autoridad que le corresponde; la evidencia de las
      // organizaciones del seed no se toca.
      await api.migrador.comoOrg(p.org, `DELETE FROM field_origin WHERE organization_id = $1`, [p.org]);
      await api.migrador.comoIdentidad(
        p.identidad,
        `DELETE FROM privacy_request WHERE vt_identity_id = $1`,
        [p.identidad],
      );
      await api.migrador.comoOrg(p.org, `DELETE FROM audit_event WHERE organization_id = $1`, [p.org]);
      await api.migrador.comoOrg(p.org, `DELETE FROM membership WHERE id = $1`, [p.membresia]);
      await api.migrador.sinTenant(`DELETE FROM vt_identity WHERE id = $1`, [p.identidad]);
      await api.migrador.sinTenant(`DELETE FROM person WHERE id = $1`, [p.persona]);
      await api.migrador.sinTenant(`DELETE FROM organization WHERE id = $1`, [p.org]);
    }
    await api.migrador.sinTenant(`DELETE FROM vt_session WHERE sid_hash = $1`, [hash(SID_SIN_CONTEXTO)]);
    await api.cerrar();
  });

  it("VT-SEC-AUTH-002 · la membresía revocada corta el acceso en la petición siguiente (positivo + inmediato)", async () => {
    // Antes de la revocación, la sesión entra al dominio: control positivo.
    const creada = await api.ok<{ id: string }>(
      await api.enviar("/needs", orgPropia.sid, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `${MARCA} control previo a la revocación`,
        description: "Mientras la membresía está activa, la sesión crea necesidades.",
      }),
      201,
    );
    necesidadCreada = creada.id;

    // El acto de revocación: la plataforma pone la membresía en 'revoked'.
    await api.migrador.comoOrg(
      orgPropia.org,
      `UPDATE membership SET status = 'revoked' WHERE id = $1`,
      [orgPropia.membresia],
    );

    // La petición SIGUIENTE, sin esperar nada: el dominio ya no abre.
    const trasRevocar = await api.pedir("/needs", orgPropia.sid);
    expect(trasRevocar.status, "la petición siguiente a la revocación no entra al dominio").toBe(403);
    const cuerpo = (await trasRevocar.json()) as Envelope;
    expect(cuerpo.error?.code, "el rechazo nombra el contexto inválido").toBe("VT_CONTEXT_INVALID");

    // El alcance del corte es preciso: la identidad sigue viva y ejerce su
    // derecho de acceso a sus datos personales; lo que murió es el acceso de
    // LA ORGANIZACIÓN.
    const misDatos = await api.pedir("/mis-datos-personales", orgPropia.sid);
    expect(misDatos.status, "la identidad conserva sus derechos de titular").toBe(200);
    const sesion = await api.ok<{ activeContext: unknown }>(await api.pedir("/session", orgPropia.sid));
    expect(sesion.activeContext, "la sesión quedó sin contexto organizacional").toBeNull();
  });

  it("VT-SEC-SECRET-001 · el código de las aplicaciones no contiene credenciales horneadas", () => {
    // Patrones de alto señal: cadena de conexión con clave incrustada, claves
    // de API de proveedores conocidos, llaves privadas PEM. Cualquier
    // coincidencia es un hallazgo: no hay razón válida para que una credencial
    // viva en el árbol de fuentes.
    //
    // El alcance es el código de aplicación (no los tests): las suites vigentes
    // usan literales FALSOS a propósito para probar el reducto de credenciales
    // (bootstrap.test.ts:15, salud-http.test.ts:142), y los dependencias
    // ajenas (node_modules) no son código nuestro.
    const PATRONES: ReadonlyArray<{ nombre: string; re: RegExp }> = [
      { nombre: "cadena de conexión con clave", re: /postgres(?:ql)?:\/\/[^/\s"']+:[^/@\s"']+@/i },
      { nombre: "clave de API de Google", re: /AIza[0-9A-Za-z_-]{20,}/ },
      { nombre: "clave de API estilo OpenAI", re: /sk-[a-zA-Z0-9_-]{20,}/ },
      { nombre: "llave privada PEM", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
    ];
    const AQUI_DIR = fileURLToPath(new URL(".", import.meta.url));
    const RAIZ = join(AQUI_DIR, "..", "..", "..", "..");
    const BAJO = ["apps/api/src", "packages"];
    const OMITIR_DIR = new Set(["node_modules", "dist", ".turbo", "coverage", "__snapshots__"]);
    const FUENTES = /\.(ts|tsx|js|jsx|mjs|cjs|json|ya?ml|sql|md)$/;
    const ES_PRUEBA = /\.(test|spec)\.(ts|tsx|js|jsx|mjs)$/;

    const archivosBajo = (dir: string): string[] => {
      const entrada = join(RAIZ, dir);
      const out: string[] = [];
      // Rutas compuestas desde la raíz del repositorio y nombres leídos del propio árbol.
      // eslint-disable-next-line security/detect-non-literal-fs-filename
      for (const e of readdirSync(entrada)) {
        if (OMITIR_DIR.has(e)) continue;
        const p = join(entrada, e);
        // Rutas compuestas desde la raíz del repositorio y nombres leídos del propio árbol.
        // eslint-disable-next-line security/detect-non-literal-fs-filename
        if (statSync(p).isDirectory()) out.push(...archivosBajo(join(dir, e)));
        else if (FUENTES.test(e) && !ES_PRUEBA.test(e)) out.push(p);
      }
      return out;
    };

    const hallazgos: string[] = [];
    for (const raiz of BAJO) {
      for (const archivo of archivosBajo(raiz)) {
        // Rutas compuestas desde la raíz del repositorio y nombres leídos del propio árbol.
        // eslint-disable-next-line security/detect-non-literal-fs-filename
        const lineas = readFileSync(archivo, "utf8").split("\n");
        lineas.forEach((linea, i) => {
          for (const { nombre, re } of PATRONES) {
            if (re.test(linea)) {
              hallazgos.push(`${archivo.replace(RAIZ + "/", "")}:${i + 1} · ${nombre}: ${linea.trim().slice(0, 80)}`);
            }
          }
        });
      }
    }
    expect(hallazgos, `credenciales horneadas en el código de aplicación:\n${hallazgos.join("\n")}`).toEqual([]);
  });

  it("VT-SEC-SECRET-001 · provocar errores no filtra credenciales del entorno ni la sesión", async () => {
    // Los secretos del entorno de esta corrida. Cualquiera de ellos en un
    // cuerpo de respuesta es una fuga: el sobre de error, el endpoint público
    // de salud y las respuestas de cada código de estado se revisan ENTEROS.
    const url = new URL(process.env.DATABASE_MIGRATION_URL!);
    const secretos: Array<{ nombre: string; trozo: string }> = [
      { nombre: "clave de la base de datos", trozo: url.password },
    ];
    for (const env of ["DATABASE_URL", "GEMINI_API_KEY", "AUTH0_CLIENT_SECRET", "AUTH0_CLIENT_ID"]) {
      const valor = process.env[env];
      if (valor && valor.length >= 8) secretos.push({ nombre: env, trozo: valor });
    }
    const filtrados = secretos.filter((s) => s.trozo.length >= 8);
    expect(filtrados.length, "hay al menos un secreto de entorno que vigilar").toBeGreaterThan(0);

    // Las respuestas a provocar: 401 (sin cookie), 403 (sesión sin contexto),
    // 404 (objeto inventado), 400 (cuerpo inválido) y los endpoints públicos.
    const respuestas: Response[] = [
      await fetch(`${api.baseUrl}/api/v1/needs`),
      await api.pedir("/needs", SID_SIN_CONTEXTO),
      await api.pedir(`/needs/${randomUUID()}`, orgControl.sid),
      await api.enviar("/needs", orgControl.sid, {
        // Calidad en origen: comuna del catálogo (San Carlos) y sector.
        communeCut: "16301", sectorCode: "salud",
        title: `<b>${MARCA}</b> con marcas`,
        description: "El título con HTML debe dar 400 por el pipe global.",
      }),
      await fetch(`${api.baseUrl}/api/v1/health/live`),
      await fetch(`${api.baseUrl}/api/v1/health/ready`),
    ];
    expect(respuestas.map((r) => r.status), "los códigos provocados: 401/403/404/400 + salud 200").toEqual([
      401, 403, 404, 400, 200, 200,
    ]);

    for (const res of respuestas) {
      const cuerpo = await res.text();
      for (const secreto of filtrados) {
        expect(
          cuerpo.includes(secreto.trozo),
          `${res.url}: la respuesta (${res.status}) filtra ${secreto.nombre}`,
        ).toBe(false);
      }
      // La cookie de sesión tampoco viaja en los cuerpos de error.
      for (const sid of [orgPropia.sid, orgControl.sid]) {
        expect(cuerpo.includes(sid), `${res.url}: la respuesta (${res.status}) filtra el sid`).toBe(false);
      }
    }
  });
});
