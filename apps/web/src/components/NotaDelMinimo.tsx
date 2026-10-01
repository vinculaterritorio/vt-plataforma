/**
 * La nota «al menos N caracteres» de un campo con mínimo de contrato (#274, #280).
 *
 * Es la misma forma que ya usan /funding, TrainingGaps y TrainingOffers en sus
 * altas, sacada aquí para las acciones en línea —terminar un convenio,
 * descartar, publicar, registrar un acuerdo— que la repetían cada una a su
 * manera o no la tenían. Tres piezas, y las tres las pone quien la usa:
 *
 *   · el número sale de `@vt/contracts`, el mismo que compara el API;
 *   · el `id` de la nota va en `aria-describedby` del CAMPO y del BOTÓN (#276),
 *     para que el lector de pantalla diga por qué el botón está apagado;
 *   · la nota sólo se pinta mientras falta texto: con el mínimo cumplido no
 *     queda nada que explicar.
 *
 * `avisoDelMinimo` es el texto de la alerta si el envío llega igual (Enter en
 * el campo con el botón apagado, o un envío programático): dice qué hacer y no
 * llama al API.
 *
 * Úsalo cuando el API rechaza el campo por debajo de un mínimo de
 * `minimos.ts`. No lo uses para «obligatorio» a secas: eso es `required` y su
 * asterisco (#223).
 */
import propio from './ChallengeMatching.module.css';

export interface NotaDelMinimoProps {
  id: string;
  minimo: number;
  /** Lo que se podrá hacer al llegar al mínimo: «terminar el convenio». */
  para: string;
}

export function NotaDelMinimo({ id, minimo, para }: NotaDelMinimoProps) {
  return (
    <p id={id} className={propio.meta}>
      Escribe al menos {minimo} caracteres para poder {para}.
    </p>
  );
}

/** «El motivo necesita al menos 10 caracteres. Escríbelo más largo y vuelve a intentarlo.» */
export const avisoDelMinimo = (que: string, minimo: number) =>
  `${que} necesita al menos ${minimo} caracteres. Escríbelo más largo y vuelve a intentarlo.`;

/** Sobre el texto RECORTADO, igual que el API. */
export const esCorto = (texto: string, minimo: number) => texto.trim().length < minimo;
