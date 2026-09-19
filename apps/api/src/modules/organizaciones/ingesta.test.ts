/**
 * El lector del listado de organizaciones, por los dos lados.
 *
 * Los casos no son inventados por simetría: son las tres formas en que una
 * planilla real llega rota —el punto y coma de Excel en español, la marca de orden
 * de bytes, y el nombre con una coma dentro— más la que hace daño de verdad, que es
 * la misma institución dos veces.
 *
 * Todo sin base: este módulo no toca `pg`, y por eso se puede probar así.
 */
import { describe, it, expect } from "vitest";
import {
  leerListado,
  motivoDeRechazo,
  catalogoDe,
  resolverComuna,
  ALIAS_DE_COMUNA,
  repetidasEnElArchivo,
  normalizarNombre,
  partirLinea,
  detectarSeparador,
  resumir,
  FILAS_MAXIMAS,
  type FilaLeida,
} from "./ingesta";

const fila = (p: Partial<FilaLeida>): FilaLeida => ({
  numero: 1,
  nombreLegal: "Universidad de Prueba",
  tipo: "universidad",
  cut: "16101",
  ...p,
});

describe("leer el archivo", () => {
  it("el caso corriente: coma, cabecera en castellano", () => {
    const r = leerListado("nombre_legal,tipo,cut\nUniversidad A,universidad,16101\n");
    expect(r.problemas).toEqual([]);
    expect(r.separador).toBe(",");
    expect(r.filas).toEqual([
      { numero: 1, nombreLegal: "Universidad A", tipo: "universidad", cut: "16101" },
    ]);
  });

  it("Excel en español guarda con punto y coma, y se detecta solo", () => {
    const r = leerListado("nombre_legal;tipo;cut\nUniversidad A;universidad;16101\n");
    expect(r.separador).toBe(";");
    expect(r.problemas).toEqual([]);
    expect(r.filas[0]!.nombreLegal).toBe("Universidad A");
  });

  it("y la marca de orden de bytes de Excel no rompe la cabecera", () => {
    // Sin quitarla, la primera columna llega como «\uFEFFnombre_legal» y no
    // coincide con nada: el archivo entero se rechazaría por «falta el nombre».
    const r = leerListado("\uFEFFnombre_legal,tipo,cut\nUniversidad A,universidad,16101\n");
    expect(r.problemas).toEqual([]);
    expect(r.filas).toHaveLength(1);
  });

  it("un nombre entrecomillado con una coma dentro NO se parte en dos", () => {
    const r = leerListado('nombre_legal,tipo,cut\n"Universidad de Chile, Sede Norte",estado,13101\n');
    expect(r.filas[0]!.nombreLegal).toBe("Universidad de Chile, Sede Norte");
    expect(r.filas[0]!.tipo).toBe("estado");
    expect(r.filas[0]!.cut).toBe("13101");
  });

  it("los finales de línea de Windows no dejan un retorno de carro en el CUT", () => {
    const r = leerListado("nombre_legal,tipo,cut\r\nUniversidad A,universidad,16101\r\n");
    expect(r.filas[0]!.cut).toBe("16101");
    expect(motivoDeRechazo(r.filas[0]!)).toBeNull();
  });

  it("la columna del CUT es opcional: un listado de nombres sirve igual", () => {
    const r = leerListado("nombre_legal,tipo\nUniversidad A,universidad\n");
    expect(r.problemas).toEqual([]);
    expect(r.filas[0]!.cut).toBe("");
  });

  it("sin la columna del nombre, se dice qué se leyó y con qué separador", () => {
    const r = leerListado("razon_social,tipo\nUniversidad A,universidad\n");
    expect(r.filas).toEqual([]);
    expect(r.problemas[0]).toMatch(/Falta la columna del nombre legal/);
    // El mensaje enseña la cabecera leída: sin eso, quien lo recibe no sabe si el
    // problema es el nombre de la columna o el separador.
    expect(r.problemas[0]).toMatch(/razon_social/);
    expect(r.problemas[0]).toMatch(/separador/);
  });

  it("sin la columna del tipo, dice cuáles son los válidos", () => {
    const r = leerListado("nombre_legal\nUniversidad A\n");
    expect(r.problemas.some((p) => /Falta la columna del tipo/.test(p))).toBe(true);
    expect(r.problemas.some((p) => /universidad, empresa, estado, operador/.test(p))).toBe(true);
  });

  it("un archivo vacío lo dice, en vez de devolver cero filas como si estuviera bien", () => {
    expect(leerListado("").problemas).toEqual(["El archivo está vacío."]);
    expect(leerListado("\n\n  \n").problemas).toEqual(["El archivo está vacío."]);
  });

  it("pasado el tope NO se procesa una parte: se rechaza entero", () => {
    const cuerpo = Array.from(
      { length: FILAS_MAXIMAS + 1 },
      (_, i) => `Universidad ${i},universidad,16101`,
    ).join("\n");
    const r = leerListado(`nombre_legal,tipo,cut\n${cuerpo}\n`);
    expect(r.filas).toEqual([]);
    expect(r.problemas[0]).toMatch(/tope por envío/);
    // Es lo contrario de un corte mudo: cargar las 2000 primeras y callar dejaría
    // a quien sube el archivo sin saber cuáles entraron.
    expect(r.problemas[0]).toMatch(/NO se ha procesado ninguna/);
  });

  it("justo en el tope sí entra", () => {
    const cuerpo = Array.from(
      { length: FILAS_MAXIMAS },
      (_, i) => `Universidad ${i},universidad,16101`,
    ).join("\n");
    const r = leerListado(`nombre_legal,tipo,cut\n${cuerpo}\n`);
    expect(r.problemas).toEqual([]);
    expect(r.filas).toHaveLength(FILAS_MAXIMAS);
  });

  it("numera las filas como las ve quien tiene la planilla abierta", () => {
    const r = leerListado("nombre_legal,tipo\nA uno,empresa\nB dos,empresa\n");
    // La cabecera no cuenta: la primera fila de datos es la 1.
    expect(r.filas.map((f) => f.numero)).toEqual([1, 2]);
  });
});

describe("juzgar la forma de una fila", () => {
  it("una fila correcta no tiene motivo de rechazo", () => {
    expect(motivoDeRechazo(fila({}))).toBeNull();
  });

  it("sin comuna también es correcta", () => {
    expect(motivoDeRechazo(fila({ cut: "" }))).toBeNull();
  });

  it("un tipo inventado se rechaza diciendo cuáles valen", () => {
    const m = motivoDeRechazo(fila({ tipo: "fundacion" }));
    expect(m).toMatch(/fundacion/);
    expect(m).toMatch(/universidad, empresa, estado, operador/);
  });

  it("un tipo vacío no dice «« » no es un tipo»", () => {
    expect(motivoDeRechazo(fila({ tipo: "" }))).toMatch(/\(vacío\)/);
  });

  it("un nombre de una letra, y uno de 201, se rechazan", () => {
    expect(motivoDeRechazo(fila({ nombreLegal: "U" }))).toMatch(/entre 2 y 200/);
    expect(motivoDeRechazo(fila({ nombreLegal: "U".repeat(201) }))).toMatch(/entre 2 y 200/);
  });

  it("y uno de 2 y otro de 200 pasan: el límite se prueba por sus dos bordes", () => {
    expect(motivoDeRechazo(fila({ nombreLegal: "UC" }))).toBeNull();
    expect(motivoDeRechazo(fila({ nombreLegal: "U".repeat(200) }))).toBeNull();
  });

  it("un código de dígitos que no mide 5 se rechaza sin preguntarle a la base", () => {
    expect(motivoDeRechazo(fila({ cut: "1610" }))).toMatch(/5 dígitos/);
    expect(motivoDeRechazo(fila({ cut: "161011" }))).toMatch(/5 dígitos/);
  });

  it("un NOMBRE de comuna ya no se rechaza por la forma: se resuelve contra el catálogo", () => {
    /*
     * Esto cambió a propósito. Antes «ñuble» salía rechazado por «no tiene forma de
     * código», y esa regla obligaba a que cada planilla del país trajera los 346
     * códigos. Ahora la forma calla y decide el catálogo, que es quien sabe.
     */
    expect(motivoDeRechazo(fila({ cut: "Chillán" }))).toBeNull();
  });
});

describe("la misma institución dos veces", () => {
  it("normaliza acentos, mayúsculas y espacios", () => {
    expect(normalizarNombre("  Universidad de CONCEPCIÓN  ")).toBe("universidad de concepcion");
    expect(normalizarNombre("Universidad  de   Concepcion")).toBe("universidad de concepcion");
  });

  it("la caza dentro del archivo, aunque esté escrita distinto", () => {
    const filas = [
      fila({ numero: 1, nombreLegal: "Universidad de Concepción" }),
      fila({ numero: 2, nombreLegal: "Universidad de Ñuble" }),
      fila({ numero: 3, nombreLegal: "UNIVERSIDAD DE CONCEPCION" }),
    ];
    const r = repetidasEnElArchivo(filas);
    // La 3 repite a la 1, y el informe tiene que poder decir CUÁL repite a CUÁL.
    expect(r.get(3)).toBe(1);
    expect(r.has(2)).toBe(false);
    expect(r.size).toBe(1);
  });

  it("sin repetidas, el mapa está vacío", () => {
    expect(repetidasEnElArchivo([fila({ numero: 1 }), fila({ numero: 2, nombreLegal: "Otra" })]).size).toBe(0);
  });
});

describe("partir y detectar", () => {
  it("las comillas dobladas son una comilla literal", () => {
    expect(partirLinea('a,"di ""hola""",c', ",")).toEqual(["a", 'di "hola"', "c"]);
  });

  it("un campo vacío sigue siendo un campo", () => {
    expect(partirLinea("a,,c", ",")).toEqual(["a", "", "c"]);
  });

  it("a igualdad de columnas gana la coma, que es el estándar", () => {
    expect(detectarSeparador("nombre_legal")).toBe(",");
  });

  it("y con tabulaciones también se entiende", () => {
    expect(detectarSeparador("nombre_legal\ttipo\tcut")).toBe("\t");
  });
});

describe("el informe cuenta lo que hay", () => {
  it("separa nuevas, existentes y rechazadas, y cuenta las que se quedan sin mapa", () => {
    const r = resumir(
      [
        { estado: "nueva", fila: fila({ numero: 1 }) },
        { estado: "nueva", fila: fila({ numero: 2, cut: "" }) },
        { estado: "ya-existe", fila: fila({ numero: 3 }), organizationId: "x" },
        { estado: "rechazada", fila: fila({ numero: 4 }), motivo: "porque sí" },
      ],
      ",",
      [],
      false,
    );
    expect(r).toMatchObject({
      leidas: 4,
      nuevas: 2,
      yaExistian: 1,
      rechazadas: 1,
      sinTerritorio: 1,
      aplicado: false,
    });
  });

  it("`sinTerritorio` cuenta sólo las NUEVAS: una que ya existe no se va a crear sin comuna", () => {
    const r = resumir(
      [{ estado: "ya-existe", fila: fila({ numero: 1, cut: "" }), organizationId: "x" }],
      ",",
      [],
      true,
    );
    expect(r.sinTerritorio).toBe(0);
    expect(r.aplicado).toBe(true);
  });
});

describe("resolver la comuna: por código o por nombre", () => {
  const catalogo = catalogoDe([
    { cut: "16101", nombre: "Chillán" },
    { cut: "16103", nombre: "Chillán Viejo" },
    { cut: "06204", nombre: "Marchihue" },
    { cut: "16207", nombre: "Treguaco" },
  ]);

  it("una columna vacía no es un error: hay organizaciones sin territorio", () => {
    expect(resolverComuna("", catalogo)).toEqual({ cut: null });
    expect(resolverComuna("   ", catalogo)).toEqual({ cut: null });
  });

  it("un código que existe pasa, y uno que no existe dice cuál era", () => {
    expect(resolverComuna("16101", catalogo)).toEqual({ cut: "16101" });
    const m = resolverComuna("99999", catalogo);
    expect("motivo" in m && m.motivo).toMatch(/99999/);
  });

  it("el nombre resuelve al código, ignorando tildes, mayúsculas y espacios de más", () => {
    expect(resolverComuna("Chillán", catalogo)).toEqual({ cut: "16101" });
    expect(resolverComuna("  chillan  ", catalogo)).toEqual({ cut: "16101" });
    expect(resolverComuna("CHILLÁN VIEJO", catalogo)).toEqual({ cut: "16103" });
  });

  it("un nombre que no está NO se adivina: se rechaza diciendo qué hacer", () => {
    /*
     * «Chillan Nuevo» se parece muchísimo a dos comunas reales. Adivinar pondría la
     * institución en el mapa equivocado y nadie lo vería nunca: aquí no hay
     * coincidencia aproximada de ninguna clase.
     */
    const m = resolverComuna("Chillan Nuevo", catalogo);
    expect("motivo" in m && m.motivo).toMatch(/No reconozco la comuna/);
  });

  it("si dos comunas compartieran nombre, se rechaza y se dicen sus códigos", () => {
    /*
     * Hoy los 346 nombres son únicos --medido sobre la planilla oficial--, pero una
     * propiedad del mundo que se cumple hoy no es una garantía. Si deja de cumplirse,
     * el silencio metería una institución en la comuna de otra.
     */
    const ambiguo = catalogoDe([
      { cut: "16101", nombre: "San Pedro" },
      { cut: "13505", nombre: "San Pedro" },
    ]);
    const m = resolverComuna("san pedro", ambiguo);
    expect("motivo" in m && m.motivo).toMatch(/2 comunas/);
    expect("motivo" in m && m.motivo).toMatch(/16101/);
    expect("motivo" in m && m.motivo).toMatch(/13505/);
  });

  it("las dos grafías en circulación resuelven, y apuntan a comunas que existen", () => {
    expect(resolverComuna("Marchigüe", catalogo)).toEqual({ cut: "06204" });
    expect(resolverComuna("Trehuaco", catalogo)).toEqual({ cut: "16207" });

    // Y el alias NO puede apuntar a un código que no está en el catálogo.
    for (const [grafia, cut] of ALIAS_DE_COMUNA) {
      expect(catalogo.porCut.has(cut), `el alias «${grafia}» apunta a ${cut}`).toBe(true);
    }
  });

  it("un alias que apunta a un código inexistente no se usa en silencio", () => {
    const sinEsaComuna = catalogoDe([{ cut: "16101", nombre: "Chillán" }]);
    const m = resolverComuna("Marchigüe", sinEsaComuna);
    expect("motivo" in m && m.motivo).toMatch(/No reconozco la comuna/);
  });
});
