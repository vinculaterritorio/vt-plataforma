import { Injectable, type ArgumentMetadata, type PipeTransform } from "@nestjs/common";
import { validarCuerpo } from "./sanitize";

/**
 * Todo cuerpo JSON que entra a la API pasa por aquí (#219, VT-07).
 *
 * Registrado como `APP_PIPE` en `AppModule`, no con `@UsePipes` por ruta. El
 * pipe anterior colgaba de `POST /needs` y de nada más: el `PATCH` de la misma
 * necesidad guardaba `<img onerror>` en `territory`, y desafíos, proyectos,
 * hitos, entregables, riesgos y reuniones no validaban nada. Una lista de
 * rutas se queda corta el día que alguien añade la siguiente; global, una ruta
 * nueva nace protegida. Es el mismo razonamiento que el interceptor de
 * idempotencia.
 *
 * Sólo mira el cuerpo (`metadata.type === "body"`). Los parámetros de ruta ya
 * se validan como UUID donde importa, y `?q=` del buscador es una consulta, no
 * algo que se guarde: rechazarla le quitaría a alguien la posibilidad de
 * buscar un texto que contiene «<».
 *
 * Corre DESPUÉS del guard de políticas (orden de Nest: guard → interceptor →
 * pipe): quien no tiene permiso recibe 403 antes de que se mire su texto, así
 * que el 400 no sirve de oráculo a quien no podría escribir.
 *
 * No reescribe nada: devuelve el mismo valor o lanza `VT_VALIDATION_FAILED`.
 */
@Injectable()
export class TextoSinMarcasPipe implements PipeTransform {
  transform(value: unknown, metadata: ArgumentMetadata): unknown {
    if (metadata.type === "body") validarCuerpo(value);
    return value;
  }
}
