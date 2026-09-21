"use client";

import React from "react";
import { TriangleAlert } from "lucide-react";
import styles from "./error-panel.module.css";

type Size = "comfortable" | "compact";

export interface ErrorPanelProps {
  /** Qué falló, en la lengua de quien lo lee. Nunca un código ni un servicio. */
  title: string;
  /**
   * `h1` cuando el panel ES la pantalla —`error.tsx`, `not-found.tsx`—, que es
   * el caso por defecto. `h2` cuando ocupa un bloque dentro de una pantalla que
   * ya tiene su propio `h1`: dos `h1` en un documento dejan a quien navega por
   * encabezados sin saber dónde está.
   */
  titleAs?: "h1" | "h2";
  /**
   * Lo que sigue siendo cierto pese al fallo. Va ANTES de la explicación porque
   * lo primero que necesita saber quien lee es si perdió algo.
   */
  reassurance?: string;
  /** Fila «Qué pasó»: la causa, contada como se le cuenta a una persona. */
  whatHappened: string;
  /** Fila «Qué hacer»: el siguiente paso concreto. No «inténtalo más tarde». */
  whatToDo: string;
  /**
   * Los botones. `ReactNode` y no `{label, onClick}` por un motivo del producto,
   * no de comodidad: en la sección 8 de la dirección 40 la acción principal
   * —«Elegir otro contexto»— **navega**, y navegar es un enlace. Este paquete no
   * conoce el enrutador del consumidor, así que recibe el elemento ya hecho, y
   * `buttonLinkProps()` le da el aspecto correcto sin copiar la hoja del botón.
   * Es la misma decisión que ya está escrita en `Button`.
   */
  actions?: React.ReactNode;
  /**
   * Hora legible —«14:32»— para que quien escriba a soporte pueda situar el
   * suceso. Es lo que **sustituye al `correlationId`**: sirve para lo mismo y no
   * es un identificador interno enseñado a una persona.
   *
   * Si no se pasa, se toma AL PINTAR: es la hora en que la persona vio el fallo,
   * que es la que va a decir por teléfono. El formato por defecto es `es-CL` sin
   * segundos —nadie los recuerda—, heredado del componente al que esto
   * sustituye. Que una pieza del sistema de diseño traiga una plaza dentro no es
   * bonito, y por eso existe esta propiedad: el día que haya una segunda, la
   * salida ya está abierta sin tocar el componente.
   */
  occurredAt?: string;
  size?: Size;
}

/**
 * ErrorPanel — el error que dice qué pasó y qué hacer.
 *
 * ───────────────────────────────────────────────────── ÚSALO CUANDO…
 *
 * · Una acción de la persona no se pudo completar y **hay algo que decidir**:
 *   elegir otro contexto, reintentar, volver. El caso que lo motiva es el
 *   contexto revocado al conmutar (S-003, sección 8 de la dirección 40).
 * · El fallo **ocupa la pantalla** o el bloque principal: la persona no puede
 *   seguir con lo que venía haciendo hasta resolverlo. Es lo que pintan hoy
 *   `error.tsx` y `not-found.tsx`.
 *
 * ───────────────────────────────────────────────── NO LO USES PARA…
 *
 * · Un aviso que no interrumpe → `Alert`. La diferencia no es el tono: es si la
 *   persona tiene que hacer algo antes de continuar.
 * · La validación de un campo → el mensaje de error del propio campo, junto a
 *   él. Un panel al margen obliga a buscar cuál de los doce campos falló.
 * · Una lista vacía → `EmptyState`. Que no haya nada no es que algo fallara, y
 *   confundirlos entrena a la gente a ignorar los errores de verdad.
 * · Confirmar algo irreversible → `Dialog`. Esto informa de lo ya ocurrido.
 *
 * ──────────────────────────────────────────────────────── LA REGLA DURA
 *
 * **Nunca una traza, ni un identificador interno, ni un código sin traducir**
 * (CLAUDE.md § Reglas de producto). Por eso la API no acepta `code`,
 * `correlationId`, `digest` ni `error`: no es que se recomiende no pasarlos — es
 * que no hay dónde. Si lo admitiera, alguien lo pasaría «sólo para depurar» y se
 * quedaría. El porqué técnico va al log del servidor, que es donde sirve.
 *
 * El estado no lo porta sólo el color: además del rojo de feedback hay **barra
 * lateral**, **icono** y las dos etiquetas literales «Qué pasó» y «Qué hacer».
 * En monocromo sigue leyéndose entero.
 *
 * ──────────────────────────────────────────────────────── RESPONSIVE
 *
 * · **1440 / 1024** — panel centrado, ancho máximo `--vt-measure-help`; las dos
 *   filas en rejilla de dos columnas con las etiquetas a la izquierda. Se mide
 *   en `ch` y no en píxeles a propósito: el límite que importa es cuántos
 *   caracteres caben antes de que el ojo pierda el renglón, y eso no cambia con
 *   el ancho de la pantalla sino con el cuerpo de la letra. No hace falta
 *   ningún token nuevo de capa 3.
 * · **390** — las filas pasan a una columna (la etiqueta encima de su texto, que
 *   a 390 es lo único legible), las acciones se apilan a ancho completo y la
 *   hora deja de ir al final de esa fila, donde quedaría colgando sola. Los
 *   objetivos táctiles de ≥44px los pone `Button` vía `--vt-density-control`,
 *   que bajo 767px sube a 44px incluso en compact.
 */
export const ErrorPanel = React.forwardRef<HTMLDivElement, ErrorPanelProps>(
  (
    {
      title,
      titleAs: Titulo = "h1",
      reassurance,
      whatHappened,
      whatToDo,
      actions,
      occurredAt,
      size = "comfortable",
    },
    ref,
  ) => {
    /*
     * `hourCycle: "h23"` explícito, y no es cosmética.
     *
     * Sin él, el ciclo horario lo decide el ICU del entorno: medido aquí mismo,
     * `es-CL` con sólo `hour`/`minute` devuelve «10:29 a. m.» en Node y «10:29»
     * en el navegador. Una hora que cambia de formato según dónde se pinte es
     * justo lo que no sirve para lo único que hace: que una persona la dicte por
     * teléfono y otra la encuentre en los registros. Chile usa 24 horas, así que
     * se dice, en vez de esperar que el entorno acierte.
     *
     * `timeZone` explícito, y por el mismo motivo — 21-09-2026.
     *
     * Sin él, la zona también la decide el entorno, y el panel se pinta DOS
     * veces: en el servidor y al hidratar. Medido en el 404 local: el contenedor
     * (UTC) escribía «13:26» y el navegador (Chile) «10:26». React no puede
     * casar las dos, tira la hidratación y vuelve a renderizar el árbol ENTERO
     * en el cliente, layout raíz incluido; ahí se encuentra el `<script>` de
     * arranque del tema y avisa «Encountered a script tag while rendering React
     * component». Ese aviso de `layout.tsx` era un síntoma: la causa era esta
     * hora. Y en producción pasa igual, porque Vercel también renderiza en UTC.
     *
     * La hora de Chile, y no la del servidor: es la que dicta por teléfono quien
     * vio el fallo, que es para lo único que existe esta línea.
     */
    const hora =
      occurredAt ??
      new Date().toLocaleTimeString("es-CL", {
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
        timeZone: "America/Santiago",
      });

    return (
      <div
        ref={ref}
        /*
         * `role="alert"` y no `role="alertdialog"`: informa de algo que ya pasó
         * y ofrece salidas; no atrapa el foco ni exige respuesta antes de
         * seguir. Atraparlo aquí dejaría sin salida a quien llega con el teclado
         * y sólo quiere volver atrás.
         */
        role="alert"
        className={`${styles.panel} ${styles[`size-${size}`]}`}
        data-vt-density={size === "compact" ? "compact" : undefined}
      >
        <div className={styles.head}>
          <span className={styles.badge} aria-hidden="true">
            <TriangleAlert className={styles.icon} focusable="false" />
          </span>
          <div className={styles.headText}>
            <Titulo className={styles.title}>{title}</Titulo>
            {reassurance && <p className={styles.reassurance}>{reassurance}</p>}
          </div>
        </div>

        {/*
          * `<dl>` y no dos párrafos: «Qué pasó» y «Qué hacer» son términos con
          * su definición, y así un lector de pantalla los anuncia emparejados en
          * vez de leer cuatro bloques sueltos de texto.
          */}
        <dl className={styles.filas}>
          <dt className={styles.etiqueta}>Qué pasó</dt>
          <dd className={styles.texto}>{whatHappened}</dd>
          <dt className={styles.etiqueta}>Qué hacer</dt>
          <dd className={styles.texto}>{whatToDo}</dd>
        </dl>

        <div className={styles.acciones}>
          {actions}
          <p className={styles.hora}>
            Si se repite, escribe a soporte con la hora:{" "}
            {/*
              `suppressHydrationWarning` en esta hoja y sólo en ella: con la zona
              fijada, servidor y navegador sólo discrepan si el minuto cambia entre
              los dos renders, y esa diferencia de un minuto es inevitable. Es el
              caso que React documenta para esta propiedad --una marca de tiempo--,
              y no tapa nada más: el elemento no tiene otro contenido.
            */}
            <time className={styles.horaValor} suppressHydrationWarning>
              {hora}
            </time>
          </p>
        </div>
      </div>
    );
  },
);

ErrorPanel.displayName = "ErrorPanel";
