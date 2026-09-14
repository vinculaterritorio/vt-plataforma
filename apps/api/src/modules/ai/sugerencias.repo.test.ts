/**
 * El campo destino y la disposición MEDIDA — S-006.
 *
 * Estas pruebas fijan las dos reglas que el 13-09-2026 no se cumplían y que un
 * refactor puede tirar sin que nada más se ponga rojo. Las dos se midieron
 * contra la API real antes de escribirlas; no son hipótesis.
 *
 *  1. **A qué campo va cada clase.** Aplicar «Objetivo esperado» borraba la
 *     descripción escrita por la persona, porque el contrato no decía a dónde
 *     iba nada y el controlador escribía siempre en `description`. Tres de las
 *     cuatro clases que devuelve el modelo no corresponden a ningún campo.
 *
 *  2. **Quién decide si hubo edición.** `disposition` llegaba en el cuerpo de la
 *     petición y se escribía tal cual en la bitácora: un POST con texto
 *     inventado y `"applied"` quedaba registrado como sugerencia aplicada sin
 *     editar.
 *
 * Lo que NO se prueba aquí es el aislamiento entre inquilinos: eso necesita dos
 * sesiones reales y PostgreSQL con RLS, y vive en
 * `scripts/probe-asistente-hitl.mjs`. Una prueba unitaria con un `Tx` de mentira
 * diría que la RLS funciona sin haberla ejercido nunca, que es peor que no
 * tenerla.
 */
import { describe, it, expect } from "vitest";
import { campoDeLaClase, CAMPO_POR_CLASE } from "./ai.port";
import { disposicionMedida, normalizar } from "./sugerencias.repo";

describe("a qué campo va cada clase de sugerencia", () => {
  it("«Síntesis del problema» es la única que se escribe, y va a la descripción", () => {
    expect(campoDeLaClase("Síntesis del problema")).toBe("description");
  });

  it("las tres orientativas no van a ningún campo", () => {
    // No es una limitación temporal: un antecedente FALTANTE no se pega en un
    // campo, y objetivo y capacidad pertenecen al desafío (S-007), no al
    // borrador de la necesidad.
    expect(campoDeLaClase("Objetivo esperado")).toBeNull();
    expect(campoDeLaClase("Antecedente faltante")).toBeNull();
    expect(campoDeLaClase("Capacidad potencialmente necesaria")).toBeNull();
  });

  it("una clase que el modelo se invente NO aterriza en ningún campo", () => {
    // La dirección del error importa: equivocarse hacia «no hago nada» cuesta
    // una sugerencia que no se puede aplicar; equivocarse hacia «lo meto en
    // description» cuesta el texto que había escrito una persona.
    expect(campoDeLaClase("Recomendación estratégica")).toBeNull();
    expect(campoDeLaClase("")).toBeNull();
  });

  it("ninguna clase apunta a un campo que no exista en `need`", () => {
    const editables = ["title", "description", "territory", null];
    for (const [clase, campo] of Object.entries(CAMPO_POR_CLASE)) {
      expect(editables, `«${clase}» apunta a un campo inexistente`).toContain(campo);
    }
  });

  it("nunca apunta a `original_text`, que la IA no sobrescribe jamás", () => {
    // VT-AI-01-001. La pantalla lo rotula «Inmutable. La IA no lo sobrescribe»,
    // y aquí se impide que una clase nueva convierta esa frase en mentira.
    expect(Object.values(CAMPO_POR_CLASE)).not.toContain("original_text");
  });
});

describe("la disposición se mide, no se acepta", () => {
  const propuesta = "Los productores de frambuesa en San Carlos pierden fruta.";

  it("texto idéntico → applied", () => {
    expect(disposicionMedida(propuesta, propuesta)).toBe("applied");
  });

  it("texto cambiado → applied_edited", () => {
    expect(disposicionMedida(propuesta, `${propuesta} Y algo más.`)).toBe("applied_edited");
  });

  it("una palabra distinta ya es una edición", () => {
    expect(
      disposicionMedida(propuesta, propuesta.replace("frambuesa", "arándano")),
    ).toBe("applied_edited");
  });

  it("los espacios que añade el navegador al pintar NO son una edición", () => {
    // Un textarea puede devolver saltos y espacios que la persona no escribió.
    // Contarlos como edición llenaría la bitácora de «aplicada con edición»
    // falsos y esa etiqueta dejaría de significar nada.
    expect(disposicionMedida(propuesta, `  ${propuesta}\n`)).toBe("applied");
    expect(disposicionMedida(propuesta, propuesta.replace(" ", "   "))).toBe("applied");
  });

  it("no le cree al cliente: la comparación es con lo que propuso el modelo", () => {
    // Reproduce el defecto exacto que se midió: el cliente afirmaba «applied»
    // mandando un texto que la IA nunca escribió.
    expect(
      disposicionMedida(propuesta, "ESTO LO ESCRIBI YO ENTERO, LA IA NO PROPUSO NADA PARECIDO"),
    ).toBe("applied_edited");
  });

  it("normalizar no destruye el contenido, sólo el espaciado", () => {
    expect(normalizar("  hola   mundo \n")).toBe("hola mundo");
  });
});
