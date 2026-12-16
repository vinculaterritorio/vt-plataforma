/**
 * La conversión de lo escrito a `tsquery`, sin base de datos.
 *
 * Es la parte que puede estar mal sin que se note: un `tsquery` mal formado no
 * devuelve pocos resultados, hace que PostgreSQL responda con un error de
 * sintaxis. Y es también la única superficie por donde el texto de quien busca se
 * acerca al SQL, así que los casos feos están aquí y no en la suite HTTP.
 */
import { describe, it, expect } from "vitest";
import {
  aConsulta,
  sinEnhe,
  enlaceDe,
  RUTA_DEL_TIPO,
  NOMBRE_DEL_TIPO,
  MINIMO_DE_LA_BUSQUEDA,
  recortarResultados,
} from "./consulta";

describe("de lo escrito a la consulta", () => {
  it("EL LADO QUE DEBE PASAR: al último token le pone el comodín y a los otros no", () => {
    expect(aConsulta("riego")).toBe("riego:*");
    expect(aConsulta("riego arand")).toBe("riego & arand:*");
    expect(aConsulta("plan de riego tecnif")).toBe("plan & de & riego & tecnif:*");
  });

  it("la eñe se normaliza igual que al indexar", () => {
    // Si esto cambiara sin cambiar la 0047, «Ñuble» quedaría indexado como `nubl`
    // y buscarlo por su nombre no lo encontraría: peor que no hacer nada.
    expect(aConsulta("Ñuble")).toBe("nuble:*");
    expect(aConsulta("ñuble")).toBe("nuble:*");
    expect(sinEnhe("Ñuble y Curicó")).toBe("Nuble y Curicó");
  });

  it("nada de lo que escriba alguien puede llegar a ser sintaxis", () => {
    // Ninguno de estos produce un operador: los caracteres que to_tsquery
    // interpreta —& | ! ( ) : ' *— no sobreviven al troceo.
    for (const feo of [
      "riego & (",
      "riego | !agua",
      "riego:*:*",
      "'; DROP TABLE need; --",
      "riego') OR ('1'='1",
      "<script>alert(1)</script>",
      "riego\\",
    ]) {
      const c = aConsulta(feo);
      if (c === null) continue;
      /*
       * Un solo comodín, al final, y ningún otro operador en medio. Se comprueba
       * troceando y no con una expresión regular: la primera versión usaba
       * `/^tok( & tok)*:\*$/`, que tiene un cuantificador dentro de otro y es
       * justo lo que `security/detect-unsafe-regex` marca como error. La regla
       * tenía razón —esa forma se atraganta con una entrada larga que casi
       * encaja—, y aquí además el troceo dice mejor lo que se quiere decir.
       */
      const piezas = c.split(" & ");
      expect(piezas.length, feo).toBeGreaterThan(0);
      piezas.forEach((pieza, i) => {
        const ultima = i === piezas.length - 1;
        const cuerpo = ultima ? pieza.slice(0, -2) : pieza;
        if (ultima) expect(pieza.endsWith(":*"), feo).toBe(true);
        expect(cuerpo.length, feo).toBeGreaterThan(0);
        // Sólo letras y dígitos: ni comillas, ni paréntesis, ni : ni * ni ! ni |.
        expect(/^[\p{L}\p{N}]+$/u.test(cuerpo), `${feo} → ${pieza}`).toBe(true);
      });
    }
  });

  it("y aun así encuentra la palabra que había dentro del texto feo", () => {
    // Descartar los símbolos no puede significar descartar la búsqueda: si
    // «riego & (» devolviera null, un paréntesis de más vaciaría la pantalla.
    expect(aConsulta("riego & (")).toBe("riego:*");
    expect(aConsulta("'; DROP TABLE need; --")).toBe("drop & table & need:*");
  });

  it("sin nada que buscar devuelve null, que no es lo mismo que sin resultados", () => {
    for (const vacio of ["", "   ", "&&&", "()", "-"]) {
      expect(aConsulta(vacio), JSON.stringify(vacio)).toBeNull();
    }
    // Una letra tampoco: con una letra todo se parece a todo.
    expect(aConsulta("a")).toBeNull();
    expect(MINIMO_DE_LA_BUSQUEDA).toBe(2);
    expect(aConsulta("ab")).toBe("ab:*");
  });

  it("los acentos NO se tocan aquí: de eso se encarga el lematizador", () => {
    // Medido sobre PostgreSQL: la configuración «spanish» indexa «arándanos»
    // como `arandan`, así que quitar tildes por nuestra cuenta sería hacer dos
    // veces el mismo trabajo y arriesgarse a hacerlo distinto.
    expect(aConsulta("arándano")).toBe("arándano:*");
  });
});

describe("dónde lleva cada resultado", () => {
  it("los nueve tipos tienen ruta y nombre, y ninguno se quedó a medias", () => {
    expect(Object.keys(RUTA_DEL_TIPO)).toHaveLength(9);
    for (const tipo of Object.keys(RUTA_DEL_TIPO)) {
      expect(NOMBRE_DEL_TIPO[tipo], tipo).toBeTruthy();
      expect(enlaceDe(tipo, "abc"), tipo).toMatch(/^\//);
    }
  });

  it("con ficha lleva a la ficha; sin ficha, a la lista, y se nota", () => {
    expect(enlaceDe("need", "abc")).toBe("/needs/abc");
    expect(enlaceDe("agreement", "abc")).toBe("/agreements");
    expect(enlaceDe("internship_opportunity", "abc")).toBe(
      "/internships?oportunidad=abc",
    );
  });

  it("un tipo que no existe no inventa una ruta", () => {
    expect(enlaceDe("inventado", "abc")).toBeNull();
  });
});

describe("recortarResultados: los topes no son mudos", () => {
  const fila = (tipo: string, id: number) => ({ tipo, id, rango: 1 });

  it("con más de POR_TIPO de un mismo tipo, recorta a POR_TIPO y avisa hayMas", () => {
    const filas = Array.from({ length: 11 }, (_, i) => fila("need", i));
    const { items, hayMas } = recortarResultados(filas, 10, 40);
    expect(items.filter((f) => f.tipo === "need").length).toBe(10);
    expect(hayMas).toBe(true);
  });

  it("dentro de los dos topes, no recorta ni avisa", () => {
    const filas = [fila("need", 1), fila("project", 2), fila("organization", 3)];
    const { items, hayMas } = recortarResultados(filas, 10, 40);
    expect(items.length).toBe(3);
    expect(hayMas).toBe(false);
  });

  it("con más del tope global, recorta al tope y avisa aunque ningún tipo lo pase", () => {
    // 5 tipos × 9 = 45 > 40, y 9 < POR_TIPO: el desborde es global, no por tipo.
    const filas = ["a", "b", "c", "d", "e"].flatMap((t) =>
      Array.from({ length: 9 }, (_, i) => fila(t, i)),
    );
    const { items, hayMas } = recortarResultados(filas, 10, 40);
    expect(items.length).toBe(40);
    expect(hayMas).toBe(true);
  });
});
