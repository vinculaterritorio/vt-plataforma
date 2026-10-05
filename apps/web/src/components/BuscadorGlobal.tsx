/**
 * La caja de búsqueda de la barra superior — VT-CORE-RF-002.
 *
 * ────────────────────────────────────────────────── POR QUÉ VA EN LA BARRA
 *
 * «Búsqueda global transversal» sólo significa algo si está en todas las
 * pantallas. Una pantalla `/buscar` a la que hay que navegar es un buscador que
 * se usa cuando ya sabes que quieres buscar; en la barra, se usa cuando no sabes
 * dónde está lo que buscas, que es el caso que el requisito describe.
 *
 * ───────────────────────────────────────────────── LO QUE HACE ESTE ARCHIVO
 *
 * Nada de decidir. El API devuelve cada resultado con su etiqueta y su enlace ya
 * puestos; aquí sólo se pinta, se espera a que la persona deje de escribir y se
 * navega. La única regla local es el retardo, y está abajo con su motivo.
 *
 * ──────────────────────────────────────────── ACCESIBILIDAD, QUE NO ES UN EXTRA
 *
 * Es un `combobox` con lista desplegable, y el patrón de ARIA para eso pide
 * cuatro cosas que aquí están: `role="combobox"` con `aria-expanded` en el campo,
 * `aria-controls` apuntando al listado, `aria-activedescendant` diciendo cuál
 * está resaltado, y las flechas moviendo esa marca **sin mover el foco** —el foco
 * se queda en el campo, que es lo que permite seguir escribiendo—.
 *
 * Y una región `aria-live` que dice cuántos resultados hay. Sin ella, quien usa
 * un lector de pantalla escribe y no ocurre nada audible: la lista aparece en un
 * sitio del árbol que no está leyendo.
 */

"use client";

import { useEffect, useId, useRef, useState } from "react";
import { etiquetaDeBusqueda } from "@/services/etiqueta-de-busqueda";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { buscar, type ResultadoDeBusqueda } from "@/services/busqueda";
import { useClaveDeContexto } from "@/contexts/clave-de-contexto";
import styles from "./BuscadorGlobal.module.css";

/**
 * Cuánto se espera desde la última tecla antes de preguntar.
 *
 * No es un número estético: sin él, «arándanos» son nueve consultas y ocho de
 * ellas ya no le importan a nadie cuando llegan. 250 ms es lo que se tarda en
 * escribir una letra más sin que la lista se sienta parada.
 */
const ESPERA_MS = 250;

export function BuscadorGlobal() {
  const router = useRouter();
  const idCampo = useId();
  const idLista = `${idCampo}-lista`;

  const [texto, setTexto] = useState("");
  const [items, setItems] = useState<ResultadoDeBusqueda[]>([]);
  const [minimo, setMinimo] = useState(2);
  const [huboConsulta, setHuboConsulta] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [resaltado, setResaltado] = useState(-1);
  // El API recorta por tope y lo declara; la lista lo dice en vez de enseñar una
  // parte como si fuera todo (el mismo «corte mudo» que el producto evita).
  const [hayMas, setHayMas] = useState(false);

  const caja = useRef<HTMLDivElement>(null);
  /**
   * El número de la última petición lanzada. Las respuestas pueden llegar
   * desordenadas —«ri» puede contestar después de «riego»— y sin esto la lista se
   * quedaría con los resultados de lo que ya no está escrito.
   */
  const ultima = useRef(0);

  /*
   * EL BUSCADOR VIVE EN LA BARRA, Y LA BARRA NO SE REMONTA AL CAMBIAR DE
   * CONTEXTO (#321). El `Shell` remonta el contenido con la membresía activa
   * como `key`; esto queda fuera a propósito, así que tiene que soltar por su
   * cuenta lo que encontró para el contexto anterior. Medido el 05-10-2026: con
   * «frambuesa» escrita en la universidad, activar la Secretaría Técnica y
   * volver al campo ofrecía la necesidad de la universidad —título y estado—
   * bajo el chip de la Secretaría; y una búsqueda lenta de la universidad que
   * llegaba tras el cambio se pintaba igual.
   *
   * Lo ESCRITO se conserva —es de la persona, no de la organización— y se
   * vuelve a preguntar con el contexto nuevo. Lo ENCONTRADO se tira en el acto.
   */
  const claveDeContexto = useClaveDeContexto();
  const claveVista = useRef(claveDeContexto);

  useEffect(() => {
    if (claveVista.current !== claveDeContexto) {
      claveVista.current = claveDeContexto;
      setItems([]);
      setHuboConsulta(false);
      setResaltado(-1);
      setHayMas(false);
    }
    const limpio = texto.trim();
    // Sin esto, cada montaje de la barra (toda pantalla con Shell) dispara
    // GET /search?q= a los 250 ms. En prod se vio en Network/Burp como lluvia
    // de 404 VT_NOT_FOUND mientras la API Railway no trae el controlador.
    // El API ya trata «todavía no escribiste bastante» con consulta:null;
    // no hace falta preguntarle con la caja vacía.
    if (limpio.length < minimo) {
      setItems([]);
      setHuboConsulta(false);
      setBuscando(false);
      setResaltado(-1);
      setHayMas(false);
      return;
    }
    const t = window.setTimeout(async () => {
      const mio = ++ultima.current;
      setBuscando(true);
      try {
        const r = await buscar(limpio);
        if (mio !== ultima.current) return; // llegó tarde: ya hay otra en vuelo
        setItems(r.items);
        setMinimo(r.minimo);
        setHuboConsulta(r.consulta !== null);
        setResaltado(-1);
        setHayMas(r.hayMas === true);
      } catch {
        // Un buscador que no responde no puede romper la pantalla en la que
        // está: se queda sin resultados y quien busca sigue trabajando.
        if (mio === ultima.current) {
          setItems([]);
          setHuboConsulta(false);
          setHayMas(false);
        }
      } finally {
        if (mio === ultima.current) setBuscando(false);
      }
    }, ESPERA_MS);
    return () => {
      window.clearTimeout(t);
      // Lo que ya volaba era para otro texto o para otro contexto: su
      // respuesta no se pinta, llegue cuando llegue.
      ultima.current += 1;
    };
  }, [texto, minimo, claveDeContexto]);

  // Cerrar al pulsar fuera. Sin esto, la lista se queda encima del contenido y
  // hay que borrar el texto para quitarla.
  useEffect(() => {
    const fuera = (e: MouseEvent) => {
      if (caja.current && !caja.current.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, []);

  const ir = (r: ResultadoDeBusqueda) => {
    if (!r.enlace) return;
    setAbierto(false);
    setTexto("");
    router.push(r.enlace);
  };

  const teclas = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setAbierto(false);
      return;
    }
    if (!abierto || items.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setResaltado((i) => (i + 1) % items.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setResaltado((i) => (i <= 0 ? items.length - 1 : i - 1));
    } else if (e.key === "Enter" && resaltado >= 0) {
      e.preventDefault();
      ir(items[resaltado]!);
    }
  };

  const desplegado = abierto && texto.trim().length > 0;

  return (
    <div className={styles.caja} ref={caja}>
      {/*
        * EL RÓTULO NO PROMETE UN ALCANCE, Y ES LA SEGUNDA VEZ QUE SE CORRIGE.
        *
        * Decía «Buscar en todo»: falso, porque `need` y `challenge` están
        * aislados por inquilino y nunca se ve lo de otra organización.
        *
        * Se cambió a «Buscar en {organización}» el 14-09-2026, y también era
        * falso, en la dirección contraria. Medido sobre las políticas: hay
        * `capability_ecosistema_lectura` y `training_offer_vigente_lectura`, que
        * SÍ dejan ver capacidades compartidas y ofertas publicadas de OTRAS
        * organizaciones, y `organization` no tiene RLS en absoluto, así que el
        * buscador encuentra instituciones del ecosistema entero. Son cuatro
        * políticas escritas a propósito: el alcance es correcto y lo que estaba
        * mal era la etiqueta.
        *
        * De las nueve fuentes que busca `RUTA_DEL_TIPO`, unas están aisladas y
        * otras son del ecosistema. Ninguna frase corta dice eso sin mentir en
        * algún caso, así que el rótulo no lo intenta: dice qué hace el control y
        * el marcador de posición dice qué tipos alcanza. Lo que se puede o no
        * ver lo decide la RLS, y cada resultado llega ya con su etiqueta de tipo
        * y su organización.
        */}
      <label className={styles.etiqueta} htmlFor={idCampo}>
        Buscar
      </label>
      {/*
        * La lupa hace visible lo que el rotulo ya decia solo a los lectores de
        * pantalla: que esto es un buscador. Antes el campo era un rectangulo
        * redondeado con un texto gris dentro, indistinguible de un campo de
        * texto cualquiera hasta leer el marcador de posicion.
        *
        * Es decorativa (`aria-hidden`) y no clicable: el nombre accesible sigue
        * saliendo del <label>, que no se toca. No sustituye a la etiqueta
        * visible que pide CLAUDE.md; esa sigue pendiente y anotada en el gate.
        */}
      <Search className={styles.lupa} aria-hidden="true" focusable="false" />
      <input
        id={idCampo}
        type="text"
        className={styles.campo}
        value={texto}
        placeholder="Necesidades, desafíos, organizaciones, capacidades…"
        autoComplete="off"
        role="combobox"
        aria-expanded={desplegado}
        aria-controls={idLista}
        aria-autocomplete="list"
        aria-activedescendant={resaltado >= 0 ? `${idLista}-${resaltado}` : undefined}
        onChange={(e) => {
          setTexto(e.target.value);
          setAbierto(true);
        }}
        onFocus={() => setAbierto(true)}
        onKeyDown={teclas}
      />

      {/*
        * Lo que oye quien no ve la lista. `polite` y no `assertive`: interrumpir
        * a alguien en mitad de una palabra para decirle cuántos resultados hay
        * es peor que esperarse a que haga una pausa.
        */}
      <span className={styles.soloLectores} aria-live="polite">
        {desplegado && !buscando
          ? huboConsulta
            ? `${items.length} ${items.length === 1 ? "resultado" : "resultados"}${
                hayMas ? ", y hay más: afina la búsqueda" : ""
              }`
            : `Escribe al menos ${minimo} letras`
          : ""}
      </span>

      {desplegado && (
        <ul className={styles.lista} id={idLista} role="listbox" aria-label="Resultados">
          {!huboConsulta && (
            <li className={styles.aviso}>Escribe al menos {minimo} letras.</li>
          )}
          {huboConsulta && items.length === 0 && !buscando && (
            <li className={styles.aviso}>Nada coincide con lo que escribiste.</li>
          )}
          {items.map((r, i) => (
            <li
              key={`${r.tipo}-${r.id}`}
              id={`${idLista}-${i}`}
              role="option"
              aria-selected={i === resaltado}
              className={i === resaltado ? `${styles.item} ${styles.itemResaltado}` : styles.item}
              onMouseEnter={() => setResaltado(i)}
              onMouseDown={(e) => {
                // `onMouseDown` y no `onClick`: el clic llega después del blur, y
                // para entonces la lista ya se cerró y no hay nada que pulsar.
                e.preventDefault();
                ir(r);
              }}
            >
              <span className={styles.tipo}>{r.etiqueta}</span>
              <span className={styles.titulo}>{r.titulo}</span>
              {/*
                El estado se dice en castellano y con las MISMAS palabras que la
                ficha: `etiquetaDeBusqueda` reutiliza los mapas de `labels.ts`.
                Antes se pintaba `r.contexto` tal cual, que es la columna cruda
                de la base —`draft`, `ejecucion`—, y convivía con el `BORRADOR`
                de la tabla de al lado. Si no hay etiqueta devuelve `null` y no
                se pinta nada: enseñar el valor crudo es el defecto, no el
                remedio. */}
              {etiquetaDeBusqueda(r.tipo, r.contexto) && (
                <span className={styles.contexto}>
                  {etiquetaDeBusqueda(r.tipo, r.contexto)}
                </span>
              )}
            </li>
          ))}
          {hayMas && items.length > 0 && (
            <li className={styles.aviso}>Hay más resultados. Afina la búsqueda.</li>
          )}
        </ul>
      )}
    </div>
  );
}
