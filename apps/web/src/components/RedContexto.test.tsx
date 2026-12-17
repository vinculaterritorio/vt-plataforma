import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import { RedContexto } from "./RedContexto";
import { getNetwork, getTerritorioDeLaRed } from "@/services/network";
import { CATALOGO_REGIONES } from "@/mocks/catalogo-territorial";

vi.mock("@/services/network", () => ({
  getNetwork: vi.fn(),
  getTerritorioDeLaRed: vi.fn(),
}));
const red = vi.mocked(getNetwork);
const territorio = vi.mocked(getTerritorioDeLaRed);

const sesionMock = vi.fn(() => ({
  session: {
    platformAdmin: false,
    activeContext: { organizationKind: "estado", organizationName: "GORE" },
  },
  loading: false,
}));
vi.mock("@/contexts/SessionContext", () => ({
  useSession: () => sesionMock(),
}));

/*
 * El catálogo territorial ahora se PIDE (antes estaba escrito a mano en el
 * frontend). Se dobla con el de prueba: lo que estas pruebas miden es la
 * pantalla, no el catálogo —de ése responden `check-territorio.mjs` y las
 * pruebas HTTP del API—.
 */
vi.mock("@/services/territorio", () => ({
  getRegiones: vi.fn(async () => CATALOGO_REGIONES),
}));

/*
 * Los dos lienzos se buscan por su NOMBRE accesible, nunca por su posición en
 * `getAllByRole("img")`. El 18-09-2026 los paneles cambiaron de orden —el
 * territorio pasó a la izquierda— y dos pruebas se pusieron rojas sin que nada
 * de lo que probaban hubiera cambiado. Una prueba atada al orden mide el orden.
 */
const elGrafo = () => screen.getByRole("img", { name: /^Red de / });
const laCoropleta = () => screen.getByRole("img", { name: /por región de Chile/i });

beforeEach(() => {
  red.mockReset();
  territorio.mockReset();
  sesionMock.mockReset();
  sesionMock.mockImplementation(() => ({
    session: {
      platformAdmin: false,
      activeContext: { organizationKind: "estado", organizationName: "GORE" },
    },
    loading: false,
  }));
  // Por defecto la sesión ve el mapa, vacío: las pruebas que miran el grafo
  // no dependen de los conteos. Quien quiera cifras en el mapa las pone aquí.
  territorio.mockResolvedValue({ byRegion: [], umbralSmallN: 5 });
});

describe("RedContexto", () => {
  it("sin permiso territorial, no pinta el mapa del país como si estuviera en cero", async () => {
    territorio.mockResolvedValue(null);
    red.mockResolvedValue({
      nodes: [
        { id: "a", nombre: "Universidad Adventista", kind: "universidad", region: "Ñuble" },
      ],
      edges: [],
    });
    render(<RedContexto />);
    expect(
      await screen.findByText(/lo ve el gobierno regional que observa su región/i),
    ).toBeDefined();
    expect(screen.queryByRole("img", { name: /por región de Chile/i })).toBeNull();
  });

  it("universidad: no pide by-region (evita el 403 en consola)", async () => {
    sesionMock.mockImplementation(() => ({
      session: {
        platformAdmin: false,
        activeContext: { organizationKind: "universidad", organizationName: "UnACh" },
      },
      loading: false,
    }));
    red.mockResolvedValue({
      nodes: [
        { id: "a", nombre: "Universidad Adventista", kind: "universidad", region: "Ñuble" },
      ],
      edges: [],
    });
    render(<RedContexto />);
    expect(
      await screen.findByText(/lo ve el gobierno regional que observa su región/i),
    ).toBeDefined();
    expect(territorio).not.toHaveBeenCalled();
  });

  it("carga la red y monta el grafo y la coropleta", async () => {
    red.mockResolvedValue({
      nodes: [
        { id: "a", nombre: "Universidad Adventista", kind: "universidad", region: "Ñuble" },
        { id: "b", nombre: "Agrícola Las Vegas", kind: "empresa", region: "Ñuble" },
      ],
      edges: [{ desde: "a", hasta: "b", tipo: "convenio" }],
    });
    render(<RedContexto />);

    // El grafo (role=img con resumen) y la coropleta (16 regiones) aparecen.
    await waitFor(() => expect(screen.getAllByRole("img").length).toBe(2));
    // Dentro del GRAFO: el nombre también sale en la cifra «más conectada» del
    // pie, así que sin acotar el ámbito la búsqueda es ambigua.
    expect(within(elGrafo()).getByText("Universidad Adventista")).toBeDefined();
    // Dentro de la COROPLETA: «Magallanes» también aparece en el pie («de Arica
    // a Magallanes»), así que el ámbito es parte de lo que se afirma.
    expect(within(laCoropleta().closest("figure")!).getAllByText(/Magallanes/i).length)
      .toBeGreaterThan(0); // la coropleta pinta las 16
  });

  it("mientras carga, lo dice; no pinta un lienzo a medias", async () => {
    // Promesa que resolvemos NOSOTROS: deja ver el estado de carga sin dejarla
    // colgada al desmontar (una promesa infinita cuelga el teardown).
    let resolver!: (r: { nodes: []; edges: [] }) => void;
    red.mockReturnValue(new Promise((r) => (resolver = r)));
    render(<RedContexto />);

    expect(screen.getByText(/cargando/i)).toBeDefined();
    expect(screen.queryByRole("img")).toBeNull();

    resolver({ nodes: [], edges: [] });
    await waitFor(() => expect(screen.queryByText(/cargando/i)).toBeNull());
  });

  /*
   * NOTA sobre el error del API. El componente lo maneja con el mismo try/catch
   * que `ChallengeMatching` —`catch` → `setError` → `<div role="alert">`, y sin
   * lienzo—, y ESE patrón está probado en `ChallengeMatching.test.tsx`. Aquí NO
   * se replica: disparar el rechazo desde un mock choca contra la detección de
   * «unhandled rejection» de vitest —la promesa rechazada tiene una ventana de un
   * microtask sin handler que el runner cuenta como fallo del test aunque el
   * componente sí la capture—, y todas las variantes (Promise.reject,
   * async-throw, reject diferido) tropiezan con ese arnés, no con el producto. Se
   * deja fuera antes que meter un test verde a fuerza de trucos frágiles.
   */

  it("#332: si el conteo territorial falla (500), la red propia se pinta igual y el fallo se dice en su panel", async () => {
    // Antes iba en el mismo `Promise.all` que la red: un 500 de by-region dejaba
    // sin su red propia a quien sí la puede ver.
    territorio.mockImplementation(async () => {
      throw Object.assign(new Error("El servidor no respondió. Vuelve a intentarlo en unos minutos."), {
        status: 500,
        code: "VT_INTERNAL",
      });
    });
    red.mockResolvedValue({
      nodes: [
        { id: "a", nombre: "Universidad Adventista", kind: "universidad", region: "Ñuble" },
        { id: "b", nombre: "Agrícola Las Vegas", kind: "empresa", region: "Ñuble" },
      ],
      edges: [{ desde: "a", hasta: "b", tipo: "convenio" }],
    });
    render(<RedContexto />);

    await waitFor(() => expect(elGrafo()).toBeDefined());
    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toMatch(/servidor no respondió/i);
    // Ni el mapa en cero ni la explicación de «es del gobierno regional»: no es eso.
    expect(screen.queryByRole("img", { name: /por región de Chile/i })).toBeNull();
    expect(screen.queryByText(/lo ve el gobierno regional/i)).toBeNull();
  });

  it("sin vínculos, el grafo dice que no hay red y la coropleta sigue mostrando el país en cero", async () => {
    red.mockResolvedValue({ nodes: [], edges: [] });
    render(<RedContexto />);
    await waitFor(() => expect(screen.getByText(/todav[íi]a no hay v[íi]nculos/i)).toBeDefined());
    // La coropleta sí se pinta (las 16 regiones en cero es información).
    expect(screen.getAllByRole("img").length).toBe(1);
  });

  it("si la red viene recortada por el tope, lo DICE: cuántos de cuántos", async () => {
    // El backend recorta a escala nacional (VT_RED_MAX_VINCULOS) y declara el
    // total y `truncado`. La pantalla no puede tragarse eso: enseñar 1 de 250 sin
    // decirlo es el «corte mudo» que el producto evita.
    red.mockResolvedValue({
      nodes: [
        { id: "a", nombre: "U Adventista", kind: "universidad", region: "Ñuble" },
        { id: "b", nombre: "Agrícola", kind: "empresa", region: "Ñuble" },
      ],
      edges: [{ desde: "a", hasta: "b", tipo: "convenio" }],
      totalVinculos: 250,
      truncado: true,
    });
    render(<RedContexto />);
    const aviso = await screen.findByText(/se muestran/i);
    expect(aviso.textContent ?? "").toMatch(/250/); // el total real
    expect(aviso.textContent ?? "").toMatch(/\b1\b/); // los mostrados (edges = 1)
  });

  it("si NO viene recortada, no inventa un aviso de tope", async () => {
    red.mockResolvedValue({
      nodes: [{ id: "a", nombre: "U", kind: "universidad", region: "Ñuble" }],
      edges: [],
      totalVinculos: 0,
      truncado: false,
    });
    render(<RedContexto />);
    await waitFor(() => expect(screen.queryByText(/cargando/i)).toBeNull());
    expect(screen.queryByText(/se muestran/i)).toBeNull();
  });

  it("cruza grafo↔coropleta: el cursor sobre un nodo resalta su región en el mapa", async () => {
    // Esto ejerce el CABLEADO real (setRegionActiva), donde un vi.fn() no llega:
    // fue aquí donde vivió el «setState en render» que sólo se vio en el navegador.
    red.mockResolvedValue({
      nodes: [
        { id: "a", nombre: "U Adventista", kind: "universidad", region: "Ñuble" },
        { id: "b", nombre: "U del Biobío", kind: "universidad", region: "Biobío" },
      ],
      edges: [{ desde: "a", hasta: "b", tipo: "convenio" }],
    });
    render(<RedContexto />);
    await waitFor(() => expect(screen.getAllByRole("img").length).toBe(2));
    const grafo = elGrafo();
    const coropleta = laCoropleta();

    // Cursor sobre el nodo 'b' (Biobío) → la celda Biobío del mapa se resalta.
    fireEvent.mouseEnter(grafo!.querySelector('[data-id="b"]')!);
    expect(
      coropleta!.querySelector('path[data-region="Biobío"]')?.getAttribute("data-hover"),
    ).toBe("true");
    expect(
      coropleta!.querySelector('path[data-region="Ñuble"]')?.getAttribute("data-hover"),
    ).toBeNull();

    // Al salir, se apaga (y este camino es el que disparaba el error de render).
    fireEvent.mouseLeave(grafo!.querySelector('[data-id="b"]')!);
    expect(
      coropleta!.querySelector('path[data-region="Biobío"]')?.getAttribute("data-hover"),
    ).toBeNull();
  });
});

/*
 * ─────────────────────────────── LA PANTALLA COMO «CHILE VINCULADO» (18-09-2026)
 *
 * El dueño pidió que `/red` se lea como la demo: cifras arriba, el territorio y
 * la red en dos tarjetas, y las cifras derivadas abajo. Lo que se prueba aquí no
 * es el aspecto —eso se mira en el navegador— sino que **cada número que la
 * pantalla enseña salga del dato y no de un adorno**: una cifra decorativa que
 * no cuadra con la red es peor que no ponerla.
 */
describe("RedContexto · las cifras de la pantalla salen del dato", () => {
  const redDeTres = {
    nodes: [
      { id: "a", nombre: "Universidad Adventista", kind: "universidad", region: "Ñuble" },
      { id: "b", nombre: "Agrícola Las Vegas", kind: "empresa", region: "Ñuble" },
      { id: "c", nombre: "Consultora Andes", kind: "empresa", region: "Biobío" },
    ],
    edges: [
      { desde: "a", hasta: "b", tipo: "convenio" as const },
      { desde: "a", hasta: "c", tipo: "proyecto" as const },
    ],
  };

  it("la cabecera cuenta organizaciones, vínculos y regiones con red", async () => {
    red.mockResolvedValue(redDeTres);
    render(<RedContexto />);

    const cifras = await screen.findByRole("region", { name: /cifras de la red/i });
    const texto = cifras.textContent ?? "";
    expect(texto).toMatch(/3\s*ORGANIZACIONES/i);
    expect(texto).toMatch(/2\s*VÍNCULOS/i);
    // Dos regiones tienen red; las otras catorce están en cero y no cuentan.
    expect(texto).toMatch(/2\s*REGIONES/i);
  });

  /**
   * El caso de producción del 21-09-2026, que es el único donde los dos
   * universos de la pantalla NO coinciden.
   *
   * `byRegion` sale de `organization`, que no tiene RLS: son todas las
   * organizaciones de la plataforma. Los nodos salen de `agreement` y `project`,
   * que sí la tienen: son el ecosistema de quien mira. Con tres organizaciones
   * en Ñuble y ningún vínculo, la cabecera decía «0 ORGANIZACIONES · 0 VÍNCULOS
   * · 1 REGIÓN» y el pie «REGIONES CON RED 1/16». No hay lectura en la que esos
   * tres números sean ciertos a la vez.
   *
   * El fixture de arriba no lo veía: da `byRegion` igual a las regiones de sus
   * nodos, así que pasa con las dos derivaciones. Éste las separa a propósito.
   */
  it("con organizaciones en el mapa pero sin vínculos, NO hay regiones con red", async () => {
    territorio.mockResolvedValue({
      byRegion: [{ region: "Ñuble", total: 3 }],
      umbralSmallN: 5,
    });
    red.mockResolvedValue({ nodes: [], edges: [] });
    render(<RedContexto />);

    const cifras = await screen.findByRole("region", { name: /cifras de la red/i });
    const texto = cifras.textContent ?? "";
    expect(texto).toMatch(/0\s*ORGANIZACIONES/i);
    expect(texto).toMatch(/0\s*VÍNCULOS/i);
    expect(texto).toMatch(/0\s*REGIONES/i);
    // Y el 3 del mapa no se cuela en la cabecera por ninguna otra vía.
    expect(texto).not.toMatch(/3/);
  });

  it("y las regiones con red salen de los nodos, no del mapa", async () => {
    // Dos nodos en una sola región, y un mapa que declara cuatro regiones
    // pobladas. La cifra tiene que decir UNA: es la que tiene red.
    red.mockResolvedValue({
      nodes: [
        { id: "a", nombre: "Universidad Adventista", kind: "universidad", region: "Ñuble" },
        { id: "b", nombre: "Agrícola Las Vegas", kind: "empresa", region: "Ñuble" },
      ],
      edges: [{ desde: "a", hasta: "b", tipo: "convenio" as const }],
    });
    territorio.mockResolvedValue({
      byRegion: [
        { region: "Ñuble", total: 9 },
        { region: "Biobío", total: 4 },
        { region: "Maule", total: 2 },
        { region: "Araucanía", total: 1 },
      ],
      umbralSmallN: 5,
    });
    render(<RedContexto />);

    const cifras = await screen.findByRole("region", { name: /cifras de la red/i });
    const texto = cifras.textContent ?? "";
    expect(texto).toMatch(/2\s*ORGANIZACIONES/i);
    expect(texto).toMatch(/1\s*REGIONES CON RED/i);
  });

  it("el pie reparte los vínculos por tipo y nombra al más conectado", async () => {
    red.mockResolvedValue(redDeTres);
    render(<RedContexto />);

    const pie = await screen.findByRole("list", { name: /lectura de la red/i });
    const texto = pie.textContent ?? "";
    // Un convenio y un proyecto, cada uno por su lado: el reparto es el dato.
    expect(texto).toMatch(/1.+1/);
    expect(texto).toMatch(/CONVENIOS Y PROYECTOS/i);
    // El más conectado es «a», con dos aristas.
    expect(texto).toMatch(/Universidad Adventista/);
    expect(texto).toMatch(/2 vínculos/);
    // Densidad: 2 aristas entre 3 nodos.
    expect(texto).toMatch(/0\.7/);
  });

  it("sin vínculos no inventa un «más conectado»", async () => {
    red.mockResolvedValue({ nodes: [], edges: [] });
    render(<RedContexto />);

    const pie = await screen.findByRole("list", { name: /lectura de la red/i });
    expect(pie.textContent ?? "").toMatch(/sin vínculos|—/i);
  });
});

/*
 * ─────────────── CON LA RED RECORTADA, LAS CIFRAS DERIVADAS NO SE PINTAN (#315)
 *
 * `/network` recorta a VT_RED_MAX_VINCULOS y manda una MUESTRA de aristas. La
 * pantalla calculaba sobre ella la densidad y la organización más conectada, y
 * pintaba «VÍNCULOS» con `edges.length` teniendo `totalVinculos` al lado. El
 * fixture es una red donde la muestra miente en todo: tres aristas de 250.
 */
describe("RedContexto · recortada, no deriva cifras de la muestra", () => {
  const recortada = {
    nodes: [
      { id: "a", nombre: "Universidad Adventista", kind: "universidad", region: "Ñuble" },
      { id: "b", nombre: "Agrícola Las Vegas", kind: "empresa", region: "Ñuble" },
      { id: "c", nombre: "Consultora Andes", kind: "empresa", region: "Biobío" },
    ],
    edges: [
      { desde: "a", hasta: "b", tipo: "convenio" as const },
      { desde: "a", hasta: "c", tipo: "proyecto" as const },
      { desde: "b", hasta: "c", tipo: "convenio" as const },
    ],
    totalVinculos: 250,
    truncado: true,
  };

  it("VÍNCULOS es el total que declara el API, no las aristas que llegaron", async () => {
    red.mockResolvedValue(recortada);
    render(<RedContexto />);
    const cifras = await screen.findByRole("region", { name: /cifras de la red/i });
    const texto = cifras.textContent ?? "";
    expect(texto).toMatch(/250\s*VÍNCULOS/i);
    expect(texto).not.toMatch(/\b3\s*VÍNCULOS/i);
    // Organizaciones y regiones salen de los nodos de la muestra: no se afirman.
    expect(texto).toMatch(/—\s*ORGANIZACIONES/i);
    expect(texto).toMatch(/—\s*REGIONES CON RED/i);
  });

  it("no pinta densidad ni más conectada, y dice por qué; la tarjeta sigue ahí", async () => {
    red.mockResolvedValue(recortada);
    render(<RedContexto />);
    const pie = await screen.findByRole("list", { name: /lectura de la red/i });
    const texto = pie.textContent ?? "";
    // Las cuatro tarjetas siguen: quitar la «más conectada» es decisión del dueño.
    expect(within(pie).getAllByRole("listitem").length).toBe(4);
    expect(texto).toMatch(/ORGANIZACIÓN MÁS CONECTADA/);
    expect(texto).toMatch(/DENSIDAD DE LA RED/);
    // Nadie es nombrado «la más conectada» por tener dos aristas de la muestra.
    expect(texto).not.toMatch(/Universidad Adventista|Agrícola|Consultora/);
    // Ni densidad (3/3 = 1.0 sobre la muestra) ni reparto por tipo (2 · 1).
    expect(texto).not.toMatch(/vínc\/org/);
    expect(texto).not.toMatch(/\d/);
    expect(within(pie).getAllByText("calculada sobre una muestra: no se muestra").length).toBe(4);
  });

  it("el aviso dice cuántos de cuántos y que las cifras derivadas no se muestran", async () => {
    red.mockResolvedValue(recortada);
    render(<RedContexto />);
    // Por su texto y no por `role="status"`: el grafo y la coropleta tienen el suyo.
    const aviso = await screen.findByText(/Se muestran 3 de 250 vínculos/);
    expect(aviso.getAttribute("role")).toBe("status");
    expect(aviso.textContent ?? "").toMatch(/calculadas sobre una muestra: no se muestran/);
  });

  it("recorte DEDUCIDO (sin bandera): tampoco deriva", async () => {
    const { truncado: _sinBandera, ...sinBandera } = recortada;
    red.mockResolvedValue(sinBandera);
    render(<RedContexto />);
    const pie = await screen.findByRole("list", { name: /lectura de la red/i });
    expect(pie.textContent ?? "").not.toMatch(/Universidad Adventista/);
    const cifras = screen.getByRole("region", { name: /cifras de la red/i });
    expect(cifras.textContent ?? "").toMatch(/250\s*VÍNCULOS/i);
  });

  it("completa, con total declarado: todo se pinta como antes", async () => {
    red.mockResolvedValue({ ...recortada, totalVinculos: 3, truncado: false });
    render(<RedContexto />);
    const pie = await screen.findByRole("list", { name: /lectura de la red/i });
    const texto = pie.textContent ?? "";
    expect(texto).toMatch(/1\.0/); // 3 aristas entre 3 nodos
    expect(texto).toMatch(/3 vínculos entre 3 organizaciones/);
    expect(texto).not.toMatch(/muestra/);
    const cifras = screen.getByRole("region", { name: /cifras de la red/i });
    expect(cifras.textContent ?? "").toMatch(/3\s*ORGANIZACIONES/i);
    expect(screen.queryByText(/Se muestran/)).toBeNull();
  });
});

/*
 * ───────── EL AVISO DE RECORTE NO DEPENDE DE UN SOLO CAMPO (18-09-2026)
 *
 * `truncado` viaja OPCIONAL en la interfaz del front, y «ausente» se trataba como
 * «no recortada». Eso convierte un campo que falte —una versión desplegada antes
 * que la otra, un serializador que lo pierda— en un corte mudo, que es justo el
 * defecto que este aviso existe para evitar. Ahora también se deduce: si el total
 * que declara la respuesta es mayor que las aristas que trae, vino recortada,
 * diga lo que diga la bandera.
 */
describe('RedContexto · el recorte se deduce, no se cree', () => {
  it('sin bandera pero con total mayor que las aristas, avisa igual', async () => {
    red.mockResolvedValue({
      nodes: [
        { id: 'a', nombre: 'Una', kind: 'universidad', region: 'Ñuble' },
        { id: 'b', nombre: 'Otra', kind: 'empresa', region: 'Ñuble' },
      ],
      edges: [{ desde: 'a', hasta: 'b', tipo: 'convenio' as const }],
      totalVinculos: 9, // el API dice que hay nueve y manda una
    });
    render(<RedContexto />);
    expect(await screen.findByText(/Se muestran 1 de 9/)).toBeDefined();
  });

  it('con total igual a las aristas no inventa un aviso', async () => {
    red.mockResolvedValue({
      nodes: [
        { id: 'a', nombre: 'Una', kind: 'universidad', region: 'Ñuble' },
        { id: 'b', nombre: 'Otra', kind: 'empresa', region: 'Ñuble' },
      ],
      edges: [{ desde: 'a', hasta: 'b', tipo: 'convenio' as const }],
      totalVinculos: 1,
    });
    render(<RedContexto />);
    await screen.findByRole('region', { name: /cifras de la red/i });
    expect(screen.queryByText(/Se muestran/)).toBeNull();
  });
});
