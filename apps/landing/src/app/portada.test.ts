/**
 * Portada pública: lo que no debe volver.
 *
 * La portada anterior pintaba «100% de iniciativas auditadas», «0% datos
 * ocultos» y «∞», decía «Todo registrado, auditado, público» —lo contrario de
 * guardar ≠ publicar— y ataba la marca a una sola región. Además llevaba 570
 * líneas de CSS en un <style> con degradados y sombras rgba(), fuera del alcance
 * de check-contrast. Esto lo impide leyendo los dos archivos tal como quedan.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
// Del paquete de contratos, no de `@/services/roles` de la plataforma: esta
// prueba viaja con la portada a su propio repositorio y el catálogo tiene que
// seguir siendo UNO. Copiar aquí los tres nombres la haría pasar siempre, que es
// lo mismo que borrarla.
import { ROLE_LABELS } from "@vt/contracts";

const aqui = dirname(fileURLToPath(import.meta.url));

/**
 * Se mide lo que se pinta y lo que se aplica, no los comentarios: la cabecera de
 * cada archivo NOMBRA las reglas («cero --vt-p-*», «Ñuble es el piloto») y, sin
 * quitarla, la prueba se rompería por describir lo que prohíbe.
 */
const sinComentarios = (fuente: string) =>
  fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const tsx = sinComentarios(readFileSync(join(aqui, "page.tsx"), "utf8"));
const css = sinComentarios(readFileSync(join(aqui, "page.module.css"), "utf8"));

describe("portada: contenido", () => {
  it("no pinta cifras que el producto no mide", () => {
    expect(tsx).not.toMatch(/100%|\b0%|∞/);
  });

  it("enuncia que guardar no es publicar y no promete lo público", () => {
    expect(tsx).toContain("Guardar no es publicar");
    expect(tsx).not.toMatch(/p[úu]blico/i);
  });

  it("nombra Ñuble solo como piloto, nunca como la marca", () => {
    const menciones = tsx.split("\n").filter((l) => l.includes("Ñuble"));
    expect(menciones.length).toBeGreaterThan(0);
    for (const linea of menciones) expect(linea).toMatch(/piloto/i);
  });
});

describe("portada: tokens y estilos", () => {
  it("el CSS no tiene literales de color ni primitivos --vt-p-*", () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\b(rgba?|hsla?)\(/);
    expect(css).not.toMatch(/--vt-p-/);
  });

  it("sin degradados, desenfoques ni saltos al pasar el puntero", () => {
    expect(css).not.toMatch(/(linear|radial|conic)-gradient\(/);
    expect(css).not.toMatch(/backdrop-filter|box-shadow/);
    expect(css).not.toMatch(/:hover[^{]*\{[^}]*transform/);
  });

  it("el espaciado va por token, nunca en píxeles", () => {
    const declaraciones = css.match(/\b(margin|padding|gap)[a-z-]*\s*:[^;]+;/g) ?? [];
    expect(declaraciones.length).toBeGreaterThan(10);
    for (const d of declaraciones) expect(d, d).not.toMatch(/\d+px/);
  });

  it("sin estilos en línea en la pantalla", () => {
    expect(tsx).not.toMatch(/style=\{\{/);
    expect(tsx).not.toMatch(/<style/);
  });
});

/**
 * Los roles que nombra la portada son los MISMOS que verá quien entre.
 *
 * La portada decía «Gestión institucional» donde el producto dice «Gestor
 * institucional». No es un matiz de estilo: quien lee la portada, entra y ve
 * otra palabra en su chip de contexto tiene que decidir si es lo mismo.
 *
 * Se compara contra `ROLE_LABELS`, que es el único mapa de etiquetas
 * (`services/roles.ts`, T-02), y contra los tres identificadores que admite el
 * CHECK de `membership.role` (migración 0001), que es la autoridad de qué roles
 * EXISTEN. Si mañana alguien añade un rol al DDL, esta prueba no lo detecta
 * —no lee la base— pero sí detecta que la portada invente uno o cambie el
 * nombre de los que hay, que es lo que pasó.
 */

describe('la portada no inventa ni renombra roles', () => {
  /*
   * Sin comentarios: la primera versión de esta prueba se puso roja por su
   * propio archivo. El comentario de `page.tsx` CITA el nombre viejo para
   * explicar qué se corrigió, y leer el fuente en crudo lo contaba como si el
   * rol siguiera ahí. Lo que importa es lo que se renderiza, no lo que se narra.
   */
  const fuente = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), 'page.tsx'),
    'utf8',
  )
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '');

  it('nombra exactamente los tres roles del catálogo, con su etiqueta', () => {
    const etiquetas = Object.values(ROLE_LABELS);
    expect(etiquetas).toHaveLength(3);
    for (const etiqueta of etiquetas) {
      expect(fuente, `la portada no nombra «${etiqueta}»`).toContain(etiqueta);
    }
  });

  it('no cuela un rol que no está en el catálogo', () => {
    // Los dos renombres que hubo que corregir. Si vuelven, esto se pone rojo.
    for (const inventado of ['Gestión institucional', 'Gestión regional']) {
      expect(fuente, `«${inventado}» no es un rol del catálogo`).not.toContain(inventado);
    }
  });
});
