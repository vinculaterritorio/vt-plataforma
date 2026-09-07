/**
 * Frescura de la información verificada — VT-INT-FUND-002 y VT-AI-GOV-003.
 *
 * «Marcar oportunidades como pendientes de verificación cuando su frescura sea
 * insuficiente» y «señalar cuando información temporal pueda estar
 * desactualizada». Las dos declaraciones decían lo mismo, medido: **la fecha de
 * verificación se guarda y es obligatoria, pero nada calcula ni marca si es
 * vieja**.
 *
 * Una convocatoria con `verified_on` de hace ocho meses se ve exactamente igual
 * que una comprobada ayer. Eso convierte el dato que la migración 0018 llama «lo
 * que separa un dato de un rumor» en un adorno: está, y no dice nada.
 *
 * -------------------------------------------------------------- EL UMBRAL
 *
 * `DIAS_POR_DEFECTO` es un número puesto a mano **y es una decisión de producto
 * que el dueño todavía no ha tomado** —así estaba escrito en la declaración: «falta
 * antes decidir el umbral, que es producto»—. Noventa días es un valor de
 * arranque defendible para convocatorias públicas, no una respuesta: queda
 * anotado en `DECISIONES_PENDIENTES` para que se decida con quien conoce el
 * ritmo real de las fuentes.
 *
 * Lo que NO es una decisión de producto es el mecanismo, y por eso se escribe
 * ahora: cuando el umbral se decida, cambia un número. Sin mecanismo, cambia
 * medio módulo.
 *
 * Se lee del entorno EN CADA LLAMADA y no al importarse, por lo mismo que el
 * límite de peticiones: para que una prueba pueda fijarlo y medir el control en
 * vez de medir su valor por defecto.
 *
 * -------------------------------------------------- POR QUÉ SE CALCULA Y NO SE GUARDA
 *
 * «Estar pendiente de verificación» no es un hecho que ocurra: es el paso del
 * tiempo. Guardarlo en una columna obligaría a un proceso que la actualice, y el
 * día que ese proceso falle el catálogo diría «verificado» por inercia —que es
 * exactamente el defecto que este requisito existe para evitar—. Calculado al
 * leer, no puede quedarse viejo.
 */

const DIAS_POR_DEFECTO = 90;

const MS_POR_DIA = 24 * 60 * 60 * 1000;

export const diasHastaReverificar = (): number => {
  const n = Number(process.env.VT_DIAS_HASTA_REVERIFICAR);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : DIAS_POR_DEFECTO;
};

export interface Frescura {
  /** Días cumplidos desde la última verificación. `null` si no hay fecha. */
  diasDesdeVerificacion: number | null;
  /** Si hay que volver a comprobarla contra la fuente oficial. */
  pendienteDeVerificacion: boolean;
}

/**
 * Todo en UTC, y no es un detalle de estilo: mezclar aritmética en hora local
 * con fechas formateadas en UTC ya rompió una prueba de este repositorio dentro
 * de una ventana horaria concreta —pasaba toda la mañana y fallaba de noche—,
 * que es la peor forma de fallar.
 *
 * Sin fecha de verificación el resultado es «pendiente». Es lo contrario de lo
 * cómodo, y es lo correcto: un dato del que no consta cuándo se comprobó no está
 * fresco, está sin comprobar.
 */
export const frescuraDe = (verificadoEl: unknown, ahora: Date = new Date()): Frescura => {
  if (verificadoEl === null || verificadoEl === undefined || verificadoEl === "") {
    return { diasDesdeVerificacion: null, pendienteDeVerificacion: true };
  }

  const fecha = verificadoEl instanceof Date ? verificadoEl : new Date(String(verificadoEl));
  if (Number.isNaN(fecha.getTime())) {
    return { diasDesdeVerificacion: null, pendienteDeVerificacion: true };
  }

  const dia = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const dias = Math.floor((dia(ahora) - dia(fecha)) / MS_POR_DIA);

  return {
    // Una fecha futura da días negativos y no se disfraza de cero: si el
    // catálogo tiene una verificación del mes que viene, eso es un dato malo y
    // quien lo lea tiene que poder verlo.
    diasDesdeVerificacion: dias,
    pendienteDeVerificacion: dias >= diasHastaReverificar(),
  };
};
