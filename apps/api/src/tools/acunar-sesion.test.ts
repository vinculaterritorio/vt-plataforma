/**
 * Acuñar una sesión para poder verificar en navegador.
 *
 * Las pantallas de M06, M07, M08, M11 y M13 se escribieron sin abrirlas nunca:
 * `AUTH_DEV_LOGIN` está en `false` —que es lo correcto, con esa variable en
 * `true` cualquiera entra sin credencial— y sin sesión no hay pantalla que ver.
 * La salida no es relajar la puerta: es acuñar la sesión POR FUERA de la
 * aplicación, desde una herramienta de línea de comandos que no tiene ruta HTTP
 * y por tanto no añade superficie de ataque.
 *
 * Lo que se prueba aquí no es que se escriba una fila. Es que la escriba donde
 * el middleware la busca y con lo que el middleware necesita, porque una sesión
 * sin rol pasa la autenticación y deja todas las pantallas vacías: parecería un
 * defecto de las pantallas y sería del fixture. Por eso el aserto va contra
 * `sessionStore.obtener`, el mismo método que corre en producción.
 *
 * Y se prueba por el lado que debe fallar, dos veces: en producción no acuña
 * nada, y no acuña un contexto que la aplicación negaría —una membresía
 * revocada—. Una herramienta de desarrollo que reparte contextos que el
 * producto no daría es un agujero aunque no tenga puerto abierto.
 *
 * La limpieza revoca, no borra: `vt_app_runtime` no tiene DELETE sobre
 * `vt_session` y eso es deliberado —una sesión es evidencia—.
 */
import { describe, it, expect, afterAll, vi } from "vitest";
import { getPool, closePool } from "@vt/auth";
import { acunarSesion } from "./acunar-sesion";
import { sessionStore } from "../auth/session.store";
import { hashHex } from "../auth/pkce";
import {
  CARLA_VT_IDENTITY,
  MARIA_VT_IDENTITY,
  ORG_UBB,
  ORG_ANDES_SPA,
  MEMBERSHIP_CARLA_UBB,
} from "../mocks/mock-corpus";

/** Todo sid acuñado aquí se revoca al final, exista o no la sesión. */
const ACUNADOS: string[] = [];
async function acunarYRecordar(...args: Parameters<typeof acunarSesion>) {
  const resultado = await acunarSesion(...args);
  ACUNADOS.push(resultado.sid);
  return resultado;
}

afterAll(async () => {
  if (ACUNADOS.length > 0) {
    await getPool().query(
      `UPDATE vt_session SET revoked_at = now(), revoked_reason = 'admin'
        WHERE sid_hash = ANY($1::text[])`,
      [ACUNADOS.map(hashHex)],
    );
  }
  await closePool();
});

describe("acuñar una sesión para verificar en navegador", () => {
  it("la lee el mismo camino que autentica, con su organización y su rol", async () => {
    const { sid } = await acunarYRecordar({
      identityId: CARLA_VT_IDENTITY,
      organizationId: ORG_UBB,
    });

    const sesion = await sessionStore.obtener(sid);

    expect(sesion, "el middleware no encontró la sesión acuñada").not.toBeNull();
    expect(sesion!.identityId).toBe(CARLA_VT_IDENTITY);
    expect(sesion!.organizationId).toBe(ORG_UBB);
    // Sin membresía resuelta la sesión autentica y no autoriza nada: las
    // pantallas saldrían vacías y el defecto parecería estar en ellas.
    expect(sesion!.membershipId, "no resolvió la membresía").toBe(MEMBERSHIP_CARLA_UBB);
    expect(sesion!.role, "sesión sin rol: toda pantalla saldría vacía").toBe(
      "gestor_institucional",
    );
  });

  it("no acuña un contexto que la aplicación negaría: membresía revocada", async () => {
    // María tiene membresía en Andes SpA, pero está `revoked` en el seed.
    await expect(
      acunarSesion({ identityId: MARIA_VT_IDENTITY, organizationId: ORG_ANDES_SPA }),
    ).rejects.toThrow(/membres[ií]a activa/i);
  });

  /**
   * Este test empezó siendo vacuo y se supo al sabotearlo: con la guarda de esta
   * herramienta borrada seguía verde, porque `registerFixture` también se niega en
   * producción y su mensaje también dice «producción». Medía la guarda de otro.
   *
   * Lo que se mide ahora es lo que la guarda existe para conseguir: que en
   * producción la herramienta **no toque la base**. Sin la guarda propia sí la
   * toca —consulta la identidad y la membresía— y sólo se niega al final.
   */
  it("en producción no acuña nada, y ni siquiera consulta la base", async () => {
    const anterior = process.env.NODE_ENV;
    const espia = vi.spyOn(getPool(), "query");
    process.env.NODE_ENV = "production";
    try {
      await expect(
        acunarSesion({ identityId: CARLA_VT_IDENTITY, organizationId: ORG_UBB }),
      ).rejects.toThrow("acuñar sesiones no está disponible en producción.");
      expect(espia, "consultó la base antes de negarse").not.toHaveBeenCalled();
    } finally {
      process.env.NODE_ENV = anterior;
      espia.mockRestore();
    }
  });
});
